/**
 * 反向代理下载 —— 下载链接历史持久化
 *
 * 与 magnetTool.history 采用相同的 dataStore 归属隔离方式，
 * 前端「下载工具」把两类历史合并展示；仅保存公开字段，
 * 绝不保存 Cookie / Authorization / Token 等凭据。
 */

const crypto = require('crypto');
const { dataStore, currentOwner, runAsOwner } = require('../../config/database');

const KEY = 'proxyDownload.history';
const MAX_HISTORY = 100;
const caches = new Map();
const flushTimers = new Map();

function cacheKey() {
  return currentOwner() || '';
}

function getCache() {
  const key = cacheKey();
  if (!caches.has(key)) {
    const value = dataStore.get(KEY);
    caches.set(key, Array.isArray(value) ? value : []);
  }
  return caches.get(key);
}

function scheduleFlush() {
  const key = cacheKey();
  if (flushTimers.has(key)) return;
  const owner = currentOwner();
  const timer = setTimeout(() => {
    flushTimers.delete(key);
    runAsOwner(owner, () => {
      if (caches.has(key)) dataStore.set(KEY, caches.get(key));
    });
  }, 800);
  if (timer.unref) timer.unref();
  flushTimers.set(key, timer);
}

function flushNow() {
  for (const timer of flushTimers.values()) clearTimeout(timer);
  flushTimers.clear();
  for (const [key, list] of caches) {
    runAsOwner(key || null, () => dataStore.set(KEY, list));
  }
  dataStore.flush();
}

function listHistory() {
  return [...getCache()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function getHistory(id) {
  return getCache().find((item) => item.id === id) || null;
}

/** 同一 URL 只保留一条历史，重复下载时原地更新时间与状态 */
function upsertHistory({ id, url, fileName, size = 0, mimeType = '', status = 'ready', mode = '', error = '' }) {
  const list = getCache();
  const now = Date.now();
  let record = list.find((item) => item.url === url);
  if (!record) {
    record = {
      id: id || crypto.randomUUID(),
      kind: 'url',
      url,
      fileName: fileName || 'download',
      size,
      mimeType,
      status,
      mode,
      error,
      createdAt: now,
      updatedAt: now,
    };
    list.push(record);
    while (list.length > MAX_HISTORY) {
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      list.splice(list.length - 1, 1);
    }
  } else {
    Object.assign(record, {
      fileName: fileName || record.fileName,
      size: size || record.size,
      mimeType: mimeType || record.mimeType,
      status,
      mode: mode || record.mode,
      error,
      updatedAt: now,
    });
  }
  scheduleFlush();
  return { ...record };
}

function updateStatus(id, status, error = '') {
  const record = getCache().find((item) => item.id === id);
  if (!record) return null;
  record.status = status;
  record.error = error;
  record.updatedAt = Date.now();
  scheduleFlush();
  return { ...record };
}

function removeHistory(id) {
  const list = getCache();
  const index = list.findIndex((item) => item.id === id);
  if (index !== -1) {
    list.splice(index, 1);
    scheduleFlush();
  }
}

function clearHistory() {
  caches.set(cacheKey(), []);
  scheduleFlush();
}

function dropOwner(owner) {
  const key = owner || '';
  if (flushTimers.has(key)) {
    clearTimeout(flushTimers.get(key));
    flushTimers.delete(key);
  }
  caches.delete(key);
}

module.exports = {
  KEY,
  MAX_HISTORY,
  listHistory,
  getHistory,
  upsertHistory,
  updateStatus,
  removeHistory,
  clearHistory,
  dropOwner,
  flushNow,
};
