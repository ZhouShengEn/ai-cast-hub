/**
 * 磁力链接下载工具 — 下载历史持久化
 *
 * 复用 config/database 的 dataStore（防抖落盘到 server/data/store.json），
 * 重启后历史记录自动恢复。只保存可序列化的公开字段，不保存 torrent 运行时对象。
 */

const { dataStore } = require('../../config/database')

const KEY = 'magnetTool.history'

/** 历史记录条数上限，超出时丢弃最旧的终态记录，避免 store.json 无限膨胀 */
const MAX_HISTORY = 100

/** 内存缓存（延迟加载：确保在 initDatabases 之后读取磁盘数据） */
let cache = null
let flushTimer = null

/** 任务状态集合 */
const ACTIVE_STATUSES = ['metadata', 'downloading']
const TERMINAL_STATUSES = ['done', 'error', 'paused', 'interrupted']

function load() {
  const value = dataStore.get(KEY)
  return Array.isArray(value) ? value : []
}

function getCache() {
  if (!cache) cache = load()
  return cache
}

function scheduleFlush() {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    dataStore.set(KEY, getCache())
  }, 800)
  if (flushTimer.unref) flushTimer.unref()
}

/** 立即落盘（关闭服务时调用） */
function flushNow() {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (cache) dataStore.set(KEY, cache)
  dataStore.flush()
}

/** 全部历史（按创建时间倒序） */
function listHistory() {
  return [...getCache()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

function getHistory(id) {
  return getCache().find((item) => item.id === id) || null
}

/**
 * 新增 / 更新一条历史记录
 * 同一磁力链接（infoHash）只保存一条：若已存在其它 id 的同 infoHash 记录，先清理旧记录；
 * 同 id 则原地更新（时间戳随最新一次更新）
 * @param {object} record 已序列化的任务对象
 */
function upsertHistory(record) {
  const list = getCache()
  if (record.infoHash) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].id !== record.id && list[i].infoHash === record.infoHash) list.splice(i, 1)
    }
  }
  const index = list.findIndex((item) => item.id === record.id)
  if (index === -1) {
    list.push(record)
    // 超出上限：优先淘汰最旧的终态记录（不淘汰正在下载的任务）
    while (list.length > MAX_HISTORY) {
      const victim = list
        .filter((item) => TERMINAL_STATUSES.includes(item.status))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0]
      if (!victim) break
      list.splice(list.indexOf(victim), 1)
    }
  } else {
    list[index] = record
  }
  scheduleFlush()
  return record
}

/** 按 infoHash 查询历史记录（同一磁力仅一条） */
function getHistoryByInfoHash(infoHash) {
  if (!infoHash) return null
  return getCache().find((item) => item.infoHash === infoHash) || null
}

function removeHistory(id) {
  const list = getCache()
  const index = list.findIndex((item) => item.id === id)
  if (index !== -1) {
    list.splice(index, 1)
    scheduleFlush()
  }
}

function clearHistory(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return
  const removeSet = new Set(ids)
  const list = getCache()
  for (let i = list.length - 1; i >= 0; i--) {
    if (removeSet.has(list[i].id)) list.splice(i, 1)
  }
  scheduleFlush()
}

module.exports = {
  MAX_HISTORY,
  ACTIVE_STATUSES,
  TERMINAL_STATUSES,
  listHistory,
  getHistory,
  getHistoryByInfoHash,
  upsertHistory,
  removeHistory,
  clearHistory,
  flushNow,
}
