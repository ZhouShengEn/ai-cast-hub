/**
 * 磁力链接下载工具 — 公共种子元数据缓存兜底
 *
 * 部分网络环境会屏蔽 BT 的 UDP（DHT / UDP Tracker）或对端端口不可直连，
 * 导致仅靠 P2P 无法在超时时间内拿到种子元数据。这里在 P2P 之外提供一条
 * 可落地的兜底路径：按 infoHash 从公开的 .torrent 元数据缓存（itorrents）拉取，
 * 并严格校验 bencode 中 info 字典的 SHA-1 必须等于 infoHash，防止内容被替换。
 *
 * 未命中 / 超时 / 校验失败均返回 null，由调用方回退到原始 P2P 流程。
 */

const crypto = require('crypto')

const CACHE_TIMEOUT_MS = Math.min(25000, Math.max(1500, Number(process.env.MAGNET_METADATA_CACHE_TIMEOUT_MS) || 20000))
const ATTEMPT_TIMEOUT_MS = 6500
const ATTEMPTS_PER_URL = 2
const MAX_TORRENT_BYTES = 20 * 1024 * 1024

/** 公共元数据缓存地址（优先直连 itorrents.net，避开 itorrents.org 的两次 301 重定向；.org 作备用） */
function cacheUrls(infoHash) {
  const hash = String(infoHash).toUpperCase()
  return [
    `https://itorrents.net/torrent/${hash}.torrent`,
    `https://itorrents.org/torrent/${hash}.torrent`,
  ]
}

/** 兼容旧引用：主缓存地址 */
function cacheUrl(infoHash) {
  return cacheUrls(infoHash)[0]
}

/** 跳过 bencode 字符串，返回结束偏移（指向字符串内容之后） */
function skipBencodeString(buf, offset) {
  const colon = buf.indexOf(0x3a, offset)
  if (colon === -1) throw new Error('bencode 字符串缺少冒号')
  const lenText = buf.toString('ascii', offset, colon)
  if (!/^\d+$/.test(lenText)) throw new Error('bencode 字符串长度非法')
  const end = colon + 1 + Number(lenText)
  if (end > buf.length) throw new Error('bencode 字符串被截断')
  return end
}

/** 跳过任意 bencode 值，返回结束偏移 */
function skipBencodeValue(buf, offset) {
  if (offset >= buf.length) throw new Error('bencode 数据被截断')
  const c = buf[offset]
  if (c === 0x69) {
    // i<整数>e
    const end = buf.indexOf(0x65, offset + 1)
    if (end === -1) throw new Error('bencode 整数缺少结束符')
    return end + 1
  }
  if (c === 0x6c) {
    // l<值...>e
    let i = offset + 1
    while (i < buf.length && buf[i] !== 0x65) i = skipBencodeValue(buf, i)
    if (i >= buf.length) throw new Error('bencode 列表缺少结束符')
    return i + 1
  }
  if (c === 0x64) {
    // d<键><值>...e
    let i = offset + 1
    while (i < buf.length && buf[i] !== 0x65) {
      i = skipBencodeString(buf, i)
      i = skipBencodeValue(buf, i)
    }
    if (i >= buf.length) throw new Error('bencode 字典缺少结束符')
    return i + 1
  }
  return skipBencodeString(buf, offset)
}

/**
 * 从 .torrent（bencode）中截取 info 字典的原始字节
 * @param {Buffer} buf
 * @returns {Buffer|null}
 */
function extractInfoDictBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0x64) return null
  let i = 1
  while (i < buf.length && buf[i] !== 0x65) {
    const keyEnd = skipBencodeString(buf, i)
    const colon = buf.indexOf(0x3a, i)
    const key = buf.toString('utf8', colon + 1, keyEnd)
    const valStart = keyEnd
    const valEnd = skipBencodeValue(buf, valStart)
    if (key === 'info') return buf.subarray(valStart, valEnd)
    i = valEnd
  }
  return null
}

/** 计算 .torrent 中 info 字典的 SHA-1（即 BT infoHash），并校验与期望一致 */
function verifyTorrentInfoHash(buf, infoHash) {
  try {
    const infoBuf = extractInfoDictBuffer(buf)
    if (!infoBuf || !infoBuf.length) return false
    const digest = crypto.createHash('sha1').update(infoBuf).digest('hex')
    return digest.toLowerCase() === String(infoHash).toLowerCase()
  } catch (_) {
    return false
  }
}

/** 单次拉取某个缓存地址的 .torrent（失败/非 200/体积异常返回 null） */
async function fetchCacheOnce(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(300, timeoutMs))
  if (timer.unref) timer.unref()
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'ai-cast-hub-magnet/1.0', Accept: 'application/x-bittorrent,*/*' },
    })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 100 || buf.length > MAX_TORRENT_BYTES) return null
    return buf
  } catch (_) {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 从公共元数据缓存获取 .torrent 字节
 * 多个缓存地址并行竞争（先返回且校验通过的胜出），任一地址抖动不影响整体耗时；
 * 单轮均失败时在总超时预算内再重试。
 * @param {string} infoHash 40 位十六进制 infoHash
 * @param {number} [timeoutMs]
 * @returns {Promise<Buffer|null>}
 */
async function fetchTorrentFromCache(infoHash, timeoutMs = CACHE_TIMEOUT_MS) {
  if (!/^[0-9a-f]{40}$/i.test(String(infoHash || ''))) return null
  const deadline = Date.now() + Math.max(500, timeoutMs)
  const urls = cacheUrls(infoHash)
  for (let attempt = 0; attempt < ATTEMPTS_PER_URL; attempt++) {
    const remaining = deadline - Date.now()
    if (remaining <= 500) return null
    const perAttempt = Math.min(ATTEMPT_TIMEOUT_MS, remaining)
    const results = await Promise.all(
      urls.map(async (url) => {
        const buf = await fetchCacheOnce(url, perAttempt)
        return buf && verifyTorrentInfoHash(buf, infoHash) ? buf : null
      })
    )
    const hit = results.find(Boolean)
    if (hit) return hit
    if (deadline - Date.now() <= 500) return null
  }
  return null
}

module.exports = {
  CACHE_TIMEOUT_MS,
  cacheUrl,
  cacheUrls,
  extractInfoDictBuffer,
  verifyTorrentInfoHash,
  fetchTorrentFromCache,
}
