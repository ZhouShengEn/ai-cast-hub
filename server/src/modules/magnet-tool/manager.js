/**
 * 磁力链接下载工具 — 下载任务管理器
 *
 * 基于 WebTorrent（服务端下载）：
 *  - createTask：校验链接 → 创建任务 → 拉取种子元数据 → 开始下载
 *  - 元数据超时 / 无节点长期无进度 / 种子错误 → 统一进入 error 失败状态并给出可读原因
 *  - 下载完成后停止做种、保留磁盘文件，后续播放/下载走本地文件流
 *  - 进度与历史由 history.js 持久化（重启后历史仍在，下载中的任务标记为 interrupted）
 *
 * 运行时对象（torrent / 定时器）只存在内存里，不写入历史。
 */

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const logger = require('../../utils/logger')
const history = require('./history')
const { dataStore, currentOwner, runAsOwner } = require('../../config/database')
const metadataCache = require('./metadata')
const { parseMagnet, getFileKind } = require('./magnet')

/** 下载文件根目录（已加入 .gitignore：server/data/） */
const DATA_ROOT = path.join(__dirname, '..', '..', '..', 'data', 'magnet-tool')
const DOWNLOAD_ROOT = path.join(DATA_ROOT, 'downloads')

/** 获取种子元数据超时 / 下载长期无进度判定超时（毫秒），可用环境变量覆盖 */
const METADATA_TIMEOUT_MS = Math.max(3000, Number(process.env.MAGNET_METADATA_TIMEOUT_MS) || 45000)
const STALL_TIMEOUT_MS = Math.max(10000, Number(process.env.MAGNET_STALL_TIMEOUT_MS) || 300000)
const TICK_INTERVAL_MS = 1000
/** 同时活跃下载任务上限，防止单实例创建大量任务耗尽带宽/内存 */
const MAX_ACTIVE_TASKS = Math.max(1, Number(process.env.MAGNET_MAX_ACTIVE_TASKS) || 10)
/** 运行时任务表软上限（超出后移除最旧的终态任务，历史仍保留最近 100 条） */
const MAX_RUNTIME_TASKS = 120
/** 单任务候选节点集合上限，避免 PEX/DHT 发现海量节点导致 Set 无限增长 */
const MAX_PEER_ADDRS = 2000
/** 磁盘水位保护：下载目录所在分区剩余空间低于该值时拒绝新任务 */
const MIN_FREE_DISK_BYTES = Math.max(64 * 1024 * 1024, Number(process.env.MAGNET_MIN_FREE_DISK_MB || 256) * 1024 * 1024)

/** 检查下载目录磁盘剩余空间，不足时抛 507 */
function assertFreeDiskSpace() {
  if (typeof fs.statfsSync !== 'function') return
  try {
    const st = fs.statfsSync(DOWNLOAD_ROOT)
    const free = Number(st.bavail) * Number(st.bsize)
    if (Number.isFinite(free) && free < MIN_FREE_DISK_BYTES) {
      throw httpError(507, `磁盘剩余空间不足（剩余 ${Math.round(free / 1024 / 1024)}MB），请清理后再试`)
    }
  } catch (err) {
    if (err && err.statusCode) throw err
    // statfs 不可用不影响下载
  }
}

/** 清理不属于任何任务的遗留下载目录（历史记录被裁剪/删除后遗留的孤儿目录） */
function pruneOrphanDownloadDirs() {
  try {
    if (!fs.existsSync(DOWNLOAD_ROOT)) return
    const keep = new Set([...tasks.keys()])
    for (const name of fs.readdirSync(DOWNLOAD_ROOT)) {
      if (keep.has(name)) continue
      const full = path.join(DOWNLOAD_ROOT, name)
      try { fs.rmSync(full, { recursive: true, force: true }) } catch (_) {}
    }
  } catch (_) {}
}
/** 无节点 / 获取元数据阶段定期重新向 Tracker 通告，尽快发现新节点 */
const REANNOUNCE_INTERVAL_MS = Math.max(5000, Number(process.env.MAGNET_REANNOUNCE_INTERVAL_MS) || 30000)

/** 补充公共 DHT 引导节点（WebTorrent 内置默认之外，提高被墙 / 丢包环境下的节点发现率） */
const DHT_BOOTSTRAP_NODES = [
  'router.bittorrent.com:6881',
  'router.utorrent.com:6881',
  'dht.transmissionbt.com:6881',
  'dht.libtorrent.org:25401',
  'router.bitcomet.com:6881',
]

const ACTIVE_STATUSES = history.ACTIVE_STATUSES

/** 运行时任务表：id -> task（含 torrent / 定时器 / savePath 等内部字段） */
const tasks = new Map()
let hydrated = false

let clientPromise = null
let ticker = null

// ============================================================
// 基础工具
// ============================================================

function httpError(status, message) {
  const err = new Error(message)
  err.status = status
  return err
}

function clearTimers(task) {
  if (task.metadataTimer) {
    clearTimeout(task.metadataTimer)
    task.metadataTimer = null
  }
}

function isSafeId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(id)
}

function savePathFor(id) {
  return path.join(DOWNLOAD_ROOT, id)
}

/** 任务的所有文件是否已完整存在于本地下载目录（尺寸一致） */
function allFilesOnDisk(task) {
  if (!task || !Array.isArray(task.files) || !task.files.length) return false
  const root = path.resolve(task.savePath || savePathFor(task.id))
  for (const f of task.files) {
    const rel = String((f && f.path) || '')
    if (!rel) return false
    const candidate = path.resolve(root, rel)
    if (candidate !== root && !candidate.startsWith(root + path.sep)) return false
    try {
      const stat = fs.statSync(candidate)
      if (!stat.isFile()) return false
      if (Number(f.length) > 0 && stat.size !== Number(f.length)) return false
    } catch (_) {
      return false
    }
  }
  return true
}

/** 检测本机是否可用 uTP（utp-native 原生模块）：不可用时自动回退为仅 TCP */
let utpSupportPromise = null
async function detectUtpSupport() {
  if (utpSupportPromise) return utpSupportPromise
  utpSupportPromise = import('utp-native')
    .then(() => true)
    .catch(() => false)
  return utpSupportPromise
}

/** 延迟加载 WebTorrent（ESM 包，Node 20/22 均可通过动态 import 引入） */
async function getClient() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const mod = await import('webtorrent')
      const WebTorrent = mod.default || mod
      fs.mkdirSync(DOWNLOAD_ROOT, { recursive: true })
      // 关闭 UPnP / NAT-PMP（Windows 下会调用 wmic）；保留 DHT + Tracker
      // uTP：很多节点（尤其 NAT 后 / 仅 uTP 的节点）只能通过 uTP 连通，检测到原生模块可用时启用
      const utp = await detectUtpSupport()
      const client = new WebTorrent({
        natUpnp: false,
        natPmp: false,
        utp,
        dht: { bootstrap: DHT_BOOTSTRAP_NODES },
      })
      client.on('error', (err) => logger.error(`[Magnet] WebTorrent client error: ${err.message || err}`))
      logger.info(`[Magnet] WebTorrent 客户端已初始化（uTP=${utp ? '启用' : '不可用，仅 TCP'}，DHT=${DHT_BOOTSTRAP_NODES.length} 个引导节点）`)
      return client
    })().catch((err) => {
      clientPromise = null
      throw err
    })
  }
  return clientPromise
}

/** 从 WebTorrent 客户端移除种子（不抛异常） */
function removeTorrent(torrent, destroyStore) {
  if (!torrent) return Promise.resolve()
  return getClient()
    .then(
      (client) =>
        new Promise((resolve) => {
          try {
            client.remove(torrent, { destroyStore: !!destroyStore }, () => resolve())
          } catch (_) {
            resolve()
          }
        })
    )
    .catch(() => {})
}

// ============================================================
// 序列化 / 持久化
// ============================================================

/** 公开字段（返回给前端 / 写入历史） */
function serialize(task) {
  if (task.torrent) syncLive(task)
  return {
    id: task.id,
    magnet: task.magnet,
    infoHash: task.infoHash,
    name: task.name || '',
    status: task.status,
    error: task.error || '',
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    finishedAt: task.finishedAt || null,
    totalLength: task.totalLength || 0,
    downloaded: task.downloaded || 0,
    progress: task.progress || 0,
    downloadSpeed: task.downloadSpeed || 0,
    uploadSpeed: task.uploadSpeed || 0,
    peers: task.peers || 0,
    discoveredPeers: task.discoveredPeers || 0,
    files: (task.files || []).map((f) => ({
      index: f.index,
      name: f.name,
      path: f.path,
      length: f.length || 0,
      downloaded: f.downloaded || 0,
      progress: f.progress || 0,
      mime: f.mime || 'application/octet-stream',
      isVideo: !!f.isVideo,
      isAudio: !!f.isAudio,
    })),
  }
}

function persist(task) {
  // 定时器 / 回调不在原请求上下文内，按任务自身的归属写回，避免串到其他用户
  return runAsOwner(task.owner ?? null, () => history.upsertHistory(serialize(task)))
}

// ============================================================
// 进度同步 / 心跳
// ============================================================

function syncLive(task) {
  const t = task.torrent
  if (!t) return false
  let changed = false
  const total = Number(t.length) || task.totalLength || 0
  const downloaded = Number(t.downloaded) || 0
  const progress = total > 0 ? Math.min(1, Math.max(0, downloaded / total)) : Number(t.progress) || 0

  if (downloaded !== task.lastDownloaded) {
    task.lastDownloaded = downloaded
    task.lastProgressAt = Date.now()
  }
  const next = {
    totalLength: total,
    downloaded,
    progress: Math.max(task.progress || 0, progress),
    downloadSpeed: Number(t.downloadSpeed) || 0,
    uploadSpeed: Number(t.uploadSpeed) || 0,
    peers: Number(t.numPeers) || 0,
  }
  for (const key of Object.keys(next)) {
    if (next[key] !== task[key]) {
      task[key] = next[key]
      changed = true
    }
  }

  if (Array.isArray(t.files) && t.files.length === task.files.length) {
    for (let i = 0; i < t.files.length; i++) {
      const tf = t.files[i]
      const f = task.files[i]
      if (!tf || !f) continue
      const length = Number(tf.length) || f.length || 0
      const fProgress = Number(tf.progress) || 0
      const fDownloaded = typeof tf.downloaded === 'number' ? tf.downloaded : Math.round(fProgress * length)
      if (f.length !== length || f.progress !== fProgress || f.downloaded !== fDownloaded) {
        f.length = length
        f.progress = fProgress
        f.downloaded = fDownloaded
        changed = true
      }
    }
  }
  return changed
}

/** 记录从 Tracker / DHT / PEX 发现的候选节点（即使最终无法建立连接，也便于失败时给出可读诊断） */
function trackDiscoveredPeer(task, peer) {
  const addr =
    typeof peer === 'string'
      ? peer
      : (peer && (peer.addr || peer.remoteAddress || peer.host)) || ''
  if (!addr) return
  if (!task.peerAddrSet) task.peerAddrSet = new Set()
  if (task.peerAddrSet.has(addr)) return
  if (task.peerAddrSet.size >= MAX_PEER_ADDRS) return
  task.peerAddrSet.add(addr)
  task.discoveredPeers = task.peerAddrSet.size
  task.peersDirty = true
}

/** 清理当前没有节点候选时的可读原因 */
function describeNoPeerReason(task) {
  const discovered = Number(task.discoveredPeers) || 0
  if (discovered > 0) {
    return `已发现 ${discovered} 个候选节点但均无法建立连接（节点可能已离线或当前网络无法直连）`
  }
  return 'Tracker / DHT 未发现任何可用节点（公共 BT 网络可能已无做种；若其他客户端能下载，通常因其云端已缓存该资源）'
}

function hasActiveTask() {
  for (const task of tasks.values()) {
    if (ACTIVE_STATUSES.includes(task.status)) return true
  }
  return false
}

function ensureTicker() {
  if (ticker) return
  ticker = setInterval(() => {
    let activeCount = 0
    for (const task of tasks.values()) {
      if (!ACTIVE_STATUSES.includes(task.status)) continue
      activeCount += 1
      if (task.torrent) {
        const changed = syncLive(task)
        // 获取元数据 / 下载中但无节点：定期重新向 Tracker 通告，提高节点发现率
        if (
          task.status === 'metadata' ||
          (task.status === 'downloading' && (Number(task.peers) || 0) === 0)
        ) {
          const now = Date.now()
          if (now - (task.lastAnnounceAt || 0) >= REANNOUNCE_INTERVAL_MS) {
            task.lastAnnounceAt = now
            try {
              const discovery = task.torrent.discovery
              const tracker = discovery && discovery.tracker
              if (tracker && typeof tracker.update === 'function') {
                tracker.update({ numwant: 100 })
              }
              // DHT 启动较慢或首次 bootstrap 失败时，定期重新发起 announce/lookup
              if (discovery && typeof discovery._dhtAnnounce === 'function') {
                discovery._dhtAnnounce()
              }
            } catch (err) {
              logger.debug && logger.debug(`[Magnet] 重新通告 Tracker 失败 ${task.id}: ${err.message}`)
            }
          }
        }
        // 下载中：长期没有任何进度且没有节点 → 判定失败，避免任务永远卡在「下载中」
        if (
          task.status === 'downloading' &&
          Date.now() - (task.lastProgressAt || task.createdAt) > STALL_TIMEOUT_MS
        ) {
          failTask(
            task,
            `下载失败：超过 ${Math.round(STALL_TIMEOUT_MS / 1000)} 秒没有下载进度（${describeNoPeerReason(task)}），请稍后重试或更换资源`
          )
          continue
        }
        if (changed || task.peersDirty) {
          task.peersDirty = false
          task.updatedAt = Date.now()
          persist(task)
        }
      }
    }
    if (activeCount === 0 && ticker) {
      clearInterval(ticker)
      ticker = null
    }
  }, TICK_INTERVAL_MS)
  if (ticker.unref) ticker.unref()
}

// ============================================================
// 任务加载（重启恢复）
// ============================================================

function hydrate() {
  if (hydrated) return
  hydrated = true
  // 逐个归属载入各自的历史；null 表示升级前遗留的全局数据
  for (const owner of [null, ...dataStore.owners()]) {
    runAsOwner(owner, () => hydrateOwner(owner))
  }
  // 清理历史中已不存在任务的遗留下载目录，回收磁盘
  pruneOrphanDownloadDirs()
}

function hydrateOwner(owner) {
  let mutated = false
  const seenHashes = new Set()
  for (const record of history.listHistory()) {
    if (!record || !record.id) continue
    // 同一磁力（infoHash）仅保留最新一条历史；旧重复记录直接清理
    if (record.infoHash) {
      if (seenHashes.has(record.infoHash)) {
        history.removeHistory(record.id)
        mutated = true
        continue
      }
      seenHashes.add(record.infoHash)
    }
    const task = {
      ...record,
      owner,
      error: record.error || '',
      files: Array.isArray(record.files) ? record.files.map((f) => ({ ...f })) : [],
      savePath: savePathFor(record.id),
      torrent: null,
      metadataTimer: null,
      lastDownloaded: record.downloaded || 0,
      lastProgressAt: Date.now(),
      lastAnnounceAt: 0,
      discoveredPeers: Number(record.discoveredPeers) || 0,
      peerAddrSet: new Set(),
      peersDirty: false,
    }
    // 服务重启前仍在下载的任务：运行时已丢失，标记为中断，历史仍保留，可手动重试
    if (ACTIVE_STATUSES.includes(task.status)) {
      task.status = 'interrupted'
      task.error = '服务重启导致下载中断，可点击「重试」继续下载'
      task.downloadSpeed = 0
      task.uploadSpeed = 0
      task.updatedAt = Date.now()
      mutated = true
    }
    tasks.set(task.id, task)
  }
  if (mutated) {
    history.listHistory().forEach((record) => {
      const task = tasks.get(record.id)
      if (task) history.upsertHistory(serialize(task))
    })
  }
}

// ============================================================
// 状态流转
// ============================================================

function failTask(task, message) {
  if (task.status === 'done') return
  clearTimers(task)
  task.addToken = null
  const torrent = task.torrent
  task.torrent = null
  task.status = 'error'
  task.error = message
  task.downloadSpeed = 0
  task.uploadSpeed = 0
  task.finishedAt = Date.now()
  task.updatedAt = Date.now()
  logger.warn(`[Magnet] 任务失败 ${task.id} (${task.infoHash}): ${message}`)
  persist(task)
  // 保留已下载的分片，便于「重试」续传
  removeTorrent(torrent, false)
}

function completeTask(task) {
  if (task.status === 'done') return
  clearTimers(task)
  const torrent = task.torrent
  task.torrent = null
  syncLiveTaskBeforeDone(task)
  task.status = 'done'
  task.error = ''
  task.progress = 1
  task.downloaded = task.totalLength
  task.downloadSpeed = 0
  task.uploadSpeed = 0
  task.finishedAt = Date.now()
  task.updatedAt = Date.now()
  for (const f of task.files) {
    f.progress = 1
    f.downloaded = f.length
  }
  logger.info(`[Magnet] 下载完成 ${task.id} (${task.infoHash}) ${task.name || ''}`)
  persist(task)
  // 停止做种，保留磁盘文件（destroyStore: false）
  removeTorrent(torrent, false)
}

function syncLiveTaskBeforeDone(task) {
  if (!task.torrent) return
  const total = Number(task.torrent.length) || task.totalLength || 0
  task.totalLength = total
  if (!task.totalLength) task.totalLength = task.downloaded || 0
}

/**
 * 添加种子并监听事件
 * @param {object} task 运行时任务
 * @param {object} parsed parseMagnet 的结果
 */
/** 设置「获取元数据超时」定时器 */
function startMetadataTimer(task, torrent) {
  clearTimers(task)
  task.metadataTimer = setTimeout(() => {
    if (task.status === 'metadata' && task.torrent === torrent) {
      failTask(
        task,
        `获取种子元数据超时（${Math.round(METADATA_TIMEOUT_MS / 1000)} 秒）：${describeNoPeerReason(task)}，请检查链接是否正确或稍后重试`
      )
    }
  }, METADATA_TIMEOUT_MS)
  if (task.metadataTimer.unref) task.metadataTimer.unref()
}

/** 绑定种子事件（磁力直连 / 公共缓存种子 共用） */
function bindTorrentEvents(task, torrent, parsed) {
  torrent.on('ready', () => {
    if (task.torrent !== torrent) return
    clearTimers(task)
    if (task.status === 'done') return

    task.status = 'downloading'
    task.error = ''
    task.name = torrent.name || task.name || parsed.name || parsed.infoHash.slice(0, 12)
    task.totalLength = Number(torrent.length) || 0
    task.downloaded = Number(torrent.downloaded) || 0
    task.progress = 0
    task.lastDownloaded = task.downloaded
    task.lastProgressAt = Date.now()
    task.files = (torrent.files || []).map((file, index) => {
      const kind = getFileKind(file.name)
      return {
        index,
        name: file.name,
        path: file.path,
        length: Number(file.length) || 0,
        downloaded: 0,
        progress: 0,
        mime: kind.mime,
        isVideo: kind.isVideo,
        isAudio: kind.isAudio,
      }
    })
    task.updatedAt = Date.now()
    logger.info(`[Magnet] 元数据就绪 ${task.id}: ${task.name} (${task.files.length} 个文件, ${task.totalLength} 字节)`)
    persist(task)
    if (torrent.done) completeTask(task)
  })

  // 高频事件只做轻量同步，落盘由 ticker 每秒统一处理
  torrent.on('download', () => {
    if (task.torrent === torrent) syncLive(task)
  })
  torrent.on('upload', () => {
    if (task.torrent !== torrent) return
    task.uploadSpeed = Number(torrent.uploadSpeed) || 0
  })
  torrent.on('error', (err) => {
    // 只有当前仍绑定在任务上的种子出错才判失败（已暂停 / 已删除 / 已替换的旧种子忽略）
    if (task.torrent !== torrent) return
    failTask(task, `下载失败：${(err && err.message) || err || '未知错误'}`)
  })
  torrent.on('warning', (err) => {
    logger.warn(`[Magnet] torrent warning (${task.id}): ${(err && err.message) || err}`)
  })
  // 记录发现到的候选节点（Tracker / DHT / PEX），用于失败时区分「没找到节点」与「节点连不上」
  torrent.on('peer', (peer) => {
    if (task.torrent !== torrent) return
    trackDiscoveredPeer(task, peer)
  })
  torrent.on('done', () => {
    if (task.torrent !== torrent) return
    completeTask(task)
  })
}

async function addTorrent(task, parsed) {
  // 并发保护：获取客户端 / 替换种子期间任务可能被暂停或删除
  const token = {}
  task.addToken = token
  const isStale = () => task.addToken !== token || tasks.get(task.id) !== task

  let client
  try {
    client = await getClient()
  } catch (err) {
    if (!isStale()) failTask(task, `下载组件初始化失败：${err.message || err}`)
    return
  }
  if (isStale()) return

  try {
    fs.mkdirSync(task.savePath, { recursive: true })
  } catch (err) {
    if (!isStale()) failTask(task, `创建下载目录失败：${err.message}`)
    return
  }

  // 理论上不会有同 infoHash 的活跃任务；若客户端仍残留同一种子，先清理避免重复添加报错
  try {
    const existing = await client.get(parsed.infoHash)
    if (existing) await removeTorrent(existing, false)
  } catch (_) {
    /* client.get 找不到时会抛错，忽略 */
  }
  if (isStale()) return

  // 公共元数据缓存兜底（并行）：P2P 立即启动，缓存返回后若仍无元数据则替换为经 SHA-1 校验的种子文件；
  // 缓存未命中 / 超时不阻塞 P2P 流程，平滑回退到原逻辑
  const cachePromise = metadataCache.fetchTorrentFromCache(parsed.infoHash).catch(() => null)

  let torrent
  try {
    torrent = client.add(parsed.magnet, { path: task.savePath })
  } catch (err) {
    if (!isStale()) failTask(task, `添加下载任务失败：${err.message || err}`)
    return
  }

  task.torrent = torrent
  task.status = 'metadata'
  task.error = ''
  task.finishedAt = null
  task.updatedAt = Date.now()
  task.lastProgressAt = Date.now()
  persist(task)
  ensureTicker()
  startMetadataTimer(task, torrent)
  bindTorrentEvents(task, torrent, parsed)

  cachePromise.then(async (cachedBuffer) => {
    if (!cachedBuffer) return
    if (task.addToken !== token || tasks.get(task.id) !== task) return
    // P2P 已拿到元数据，或任务已进入其它状态：无需使用缓存
    if (task.torrent !== torrent || task.status !== 'metadata') return

    // 先摘除磁力种子（避免同 infoHash 重复添加），再加载完整种子文件
    clearTimers(task)
    task.torrent = null
    await removeTorrent(torrent, false)
    if (task.addToken !== token || tasks.get(task.id) !== task) return
    if (task.torrent || task.status !== 'metadata') return

    let next
    try {
      next = client.add(cachedBuffer, { path: task.savePath, announce: parsed.trackers })
    } catch (err) {
      logger.warn(`[Magnet] 缓存种子加载失败，回退 P2P ${task.id}: ${err.message || err}`)
      try {
        next = client.add(parsed.magnet, { path: task.savePath })
      } catch (err2) {
        failTask(task, `添加下载任务失败：${err2.message || err2}`)
        return
      }
    }
    task.torrent = next
    task.updatedAt = Date.now()
    logger.info(`[Magnet] 元数据缓存命中 ${task.id} (${parsed.infoHash})，直接加载种子文件`)
    persist(task)
    startMetadataTimer(task, next)
    bindTorrentEvents(task, next, parsed)
  })
}

// ============================================================
// 对外 API
// ============================================================

/** 全部任务（按创建时间倒序，含实时进度） */
function listTasks() {
  hydrate()
  const owner = currentOwner()
  return [...tasks.values()]
    .filter((task) => task.owner === owner)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((task) => serialize(task))
}

function getTask(id) {
  hydrate()
  const task = tasks.get(id)
  if (!task || task.owner !== currentOwner()) return null
  return task ? serialize(task) : null
}

/** 内部使用：取运行时任务（含 torrent / savePath / 内部状态） */
/** anyOwner=true 用于免登录的流播放接口（仅凭不可枚举的任务 id 访问） */
function getRuntimeTask(id, anyOwner = false) {
  hydrate()
  if (!isSafeId(id)) return null
  if (!anyOwner) {
    const task = tasks.get(id)
    if (!task || task.owner !== currentOwner()) return null
  }
  return tasks.get(id) || null
}

/** 运行时任务表超过软上限时移除最旧的终态任务（不影响磁盘文件，历史记录仍按自身上限保留） */
function pruneRuntimeTasks() {
  if (tasks.size <= MAX_RUNTIME_TASKS) return
  const terminal = [...tasks.values()]
    .filter((t) => !ACTIVE_STATUSES.includes(t.status))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  while (tasks.size > MAX_RUNTIME_TASKS && terminal.length) {
    const victim = terminal.shift()
    clearTimers(victim)
    tasks.delete(victim.id)
  }
}

/**
 * 创建下载任务
 * @param {string} rawMagnet
 * @returns {Promise<{task:object,reused:boolean}>}
 */
async function createTask(rawMagnet) {
  hydrate()
  const parsed = parseMagnet(rawMagnet)
  if (parsed.error) throw httpError(400, parsed.error)

  const now = Date.now()
  const owner = currentOwner()
  const existing = [...tasks.values()].find((task) => task.owner === owner && task.infoHash === parsed.infoHash)

  // 同一磁力链接（infoHash）只保留一条任务 / 历史记录：复用原记录并把时间更新为最近一次
  if (existing) {
    existing.magnet = parsed.magnet
    existing.createdAt = now
    existing.updatedAt = now

    if (ACTIVE_STATUSES.includes(existing.status)) {
      persist(existing)
      return { task: serialize(existing), reused: true }
    }
    // 已完成，或历史记录未完成但所有文件其实已完整落盘：直接复用本地文件，不重新下载
    if (existing.status === 'done' || allFilesOnDisk(existing)) {
      const total = (existing.files || []).reduce((sum, f) => sum + (Number(f.length) || 0), 0) || existing.totalLength || 0
      existing.status = 'done'
      existing.error = ''
      existing.progress = 1
      existing.totalLength = total
      existing.downloaded = total
      existing.downloadSpeed = 0
      existing.uploadSpeed = 0
      existing.peers = 0
      existing.finishedAt = existing.finishedAt || now
      existing.updatedAt = now
      for (const f of existing.files || []) {
        f.progress = 1
        f.downloaded = f.length
      }
      persist(existing)
      return { task: serialize(existing), reused: true }
    }

    // paused / interrupted / error：在同一条记录上重新开始下载
    clearTimers(existing)
    existing.addToken = null
    existing.status = 'metadata'
    existing.error = ''
    existing.finishedAt = null
    existing.downloadSpeed = 0
    existing.uploadSpeed = 0
    existing.peers = 0
    existing.progress = 0
    existing.downloaded = 0
    existing.files = []
    existing.totalLength = 0
    existing.name = parsed.name || ''
    existing.torrent = null
    existing.lastDownloaded = 0
    existing.lastProgressAt = now
    existing.lastAnnounceAt = 0
    existing.discoveredPeers = 0
    existing.peerAddrSet = new Set()
    existing.peersDirty = false
    persist(existing)
    await addTorrent(existing, parsed)
    return { task: serialize(existing), reused: true }
  }

  const activeCount = [...tasks.values()].filter((t) => ACTIVE_STATUSES.includes(t.status)).length
  if (activeCount >= MAX_ACTIVE_TASKS) {
    throw httpError(429, `同时进行的下载任务过多（最多 ${MAX_ACTIVE_TASKS} 个），请先完成或暂停部分任务`)
  }
  assertFreeDiskSpace()
  pruneRuntimeTasks()
  const id = crypto.randomUUID()
  const task = {
    id,
    magnet: parsed.magnet,
    infoHash: parsed.infoHash,
    owner,
    name: parsed.name || '',
    status: 'metadata',
    error: '',
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    totalLength: 0,
    downloaded: 0,
    progress: 0,
    downloadSpeed: 0,
    uploadSpeed: 0,
    peers: 0,
    files: [],
    savePath: savePathFor(id),
    torrent: null,
    metadataTimer: null,
    lastDownloaded: 0,
    lastProgressAt: now,
    lastAnnounceAt: 0,
    discoveredPeers: 0,
    peerAddrSet: new Set(),
    peersDirty: false,
  }
  tasks.set(id, task)
  persist(task)
  await addTorrent(task, parsed)
  return { task: serialize(task), reused: false }
}

/** 暂停任务（停止网络传输，保留已下载分片） */
async function pauseTask(id) {
  hydrate()
  const task = tasks.get(id)
  if (!task || task.owner !== currentOwner()) throw httpError(404, '任务不存在或已被删除')
  if (!ACTIVE_STATUSES.includes(task.status)) {
    throw httpError(400, task.status === 'done' ? '任务已完成，无需暂停' : '当前任务不在下载中，无需暂停')
  }
  clearTimers(task)
  task.addToken = null
  const torrent = task.torrent
  task.torrent = null
  task.status = 'paused'
  task.downloadSpeed = 0
  task.uploadSpeed = 0
  task.updatedAt = Date.now()
  persist(task)
  await removeTorrent(torrent, false)
  return serialize(task)
}

/** 继续 / 重试任务（paused / interrupted / error 均可） */
async function resumeTask(id) {
  hydrate()
  const task = tasks.get(id)
  if (!task || task.owner !== currentOwner()) throw httpError(404, '任务不存在或已被删除')
  if (ACTIVE_STATUSES.includes(task.status)) return serialize(task)
  if (task.status === 'done') throw httpError(400, '任务已完成，无需继续下载')

  const parsed = parseMagnet(task.magnet)
  if (parsed.error) throw httpError(400, `无法重试：${parsed.error}`)

  task.status = 'metadata'
  task.error = ''
  task.finishedAt = null
  task.downloadSpeed = 0
  task.uploadSpeed = 0
  task.updatedAt = Date.now()
  await addTorrent(task, parsed)
  return serialize(task)
}

/** 删除任务（同时删除已下载文件与历史记录） */
async function deleteTask(id) {
  hydrate()
  const task = tasks.get(id)
  if (!task || task.owner !== currentOwner()) throw httpError(404, '任务不存在或已被删除')
  clearTimers(task)
  task.addToken = null
  const torrent = task.torrent
  task.torrent = null
  tasks.delete(id)
  runAsOwner(task.owner ?? null, () => history.removeHistory(id))
  await removeTorrent(torrent, true)
  // 双保险：清理该任务专属下载目录（只允许位于 DOWNLOAD_ROOT 内）
  try {
    const root = path.resolve(DOWNLOAD_ROOT)
    const target = path.resolve(task.savePath)
    if (target.startsWith(root + path.sep)) {
      fs.rmSync(target, { recursive: true, force: true })
    }
  } catch (err) {
    logger.warn(`[Magnet] 清理下载目录失败 ${task.id}: ${err.message}`)
  }
  return true
}

/** 清空非活动历史记录（只保留正在下载/获取元数据的任务） */
async function clearInactiveTasks() {
  hydrate()
  const ids = [...tasks.values()]
    .filter((task) => !ACTIVE_STATUSES.includes(task.status))
    .map((task) => task.id)
  let removed = 0
  for (const id of ids) {
    try {
      await deleteTask(id)
      removed += 1
    } catch (err) {
      logger.warn(`[Magnet] 清理历史失败 ${id}: ${err.message}`)
    }
  }
  return removed
}

/** 预热 WebTorrent 客户端：服务启动后在后台完成 ESM 加载 / DHT 监听，避免首个任务等待初始化 */
function warmup() {
  getClient().catch((err) => {
    logger.warn(`[Magnet] WebTorrent 预热失败（将在首次任务时重试）: ${err.message || err}`)
  })
}

/** 关闭服务时释放资源并落盘历史 */
async function shutdown() {
  if (ticker) {
    clearInterval(ticker)
    ticker = null
  }
  for (const task of tasks.values()) clearTimers(task)
  try {
    history.flushNow()
  } catch (_) {}
  try {
    const client = clientPromise
      ? await Promise.race([
        clientPromise,
        new Promise((resolve) => setTimeout(() => resolve(null), 1000).unref?.()),
      ])
      : null
    if (client) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 2000)
        if (timer.unref) timer.unref()
        try {
          client.destroy(() => { clearTimeout(timer); resolve() })
        } catch (_) {
          clearTimeout(timer); resolve()
        }
      })
    }
  } catch (_) {}
  clientPromise = null
}

module.exports = {
  METADATA_TIMEOUT_MS,
  STALL_TIMEOUT_MS,
  listTasks,
  getTask,
  getRuntimeTask,
  createTask,
  pauseTask,
  resumeTask,
  deleteTask,
  clearInactiveTasks,
  warmup,
  shutdown,
}
