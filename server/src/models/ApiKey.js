/**
 * ApiKey 数据模型 — 基于 dataStore 持久化（server/data/store.json）
 *
 * 同一厂商支持多条 Key：每厂商最多一条 active，其余为备用。
 * 存储键：ai.apiKeys。
 */

const { dataStore } = require('../config/database');

const STORE_KEY = 'ai.apiKeys';

function readAll() {
  const value = dataStore.get(STORE_KEY);
  return Array.isArray(value) ? value : [];
}

function writeAll(list) {
  dataStore.set(STORE_KEY, list);
}

function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item && item.id) || 0), 0) + 1;
}

/**
 * 新增一条 Key。
 * 该厂商尚无生效 Key 时自动设为 active；否则新增的 Key 作为备用。
 */
async function save(provider, encryptedKey, label = '', keyHint = '') {
  const now = new Date().toISOString();
  const list = readAll();
  const hasActive = list.some((item) => item && item.provider === provider && item.is_active === true);
  const record = {
    id: nextId(list),
    provider,
    encrypted_key: encryptedKey,
    key_label: label,
    key_hint: keyHint,
    is_active: !hasActive,
    created_at: now,
    updated_at: now,
  };
  list.push(record);
  writeAll(list);
  return record;
}

/** 兼容旧调用：取当前生效的 Key（没有 active 时回退到最新一条） */
async function findByProvider(provider) {
  const list = readAll().filter((item) => item && item.provider === provider);
  return list.find((item) => item.is_active === true) || list[0] || null;
}

async function findActiveByProvider(provider) {
  return readAll().find((item) => item && item.provider === provider && item.is_active === true) || null;
}

async function listByProvider(provider) {
  return readAll()
    .filter((item) => item && item.provider === provider)
    .sort((a, b) => Number(b.is_active === true) - Number(a.is_active === true)
      || String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
}

/** 切换某厂商的生效 Key，返回新生效记录 */
async function setActive(id) {
  const list = readAll();
  const target = list.find((item) => item && Number(item.id) === Number(id));
  if (!target) return null;
  for (const item of list) {
    if (item && item.provider === target.provider) item.is_active = Number(item.id) === Number(id);
  }
  writeAll(list);
  return target;
}

async function listAll() {
  return readAll()
    .slice()
    .sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
}

async function deleteById(id) {
  const list = readAll();
  const index = list.findIndex((item) => item && Number(item.id) === Number(id));
  if (index === -1) return null;
  const [removed] = list.splice(index, 1);

  // 删除的是生效 Key：自动把同厂商另一条顶上，避免厂商直接失效
  if (removed.is_active) {
    const replacement = list.find((item) => item && item.provider === removed.provider);
    if (replacement) replacement.is_active = true;
  }
  writeAll(list);
  return { ...removed, replacement: list.find((item) => item && item.is_active === true && item.provider === removed.provider) || null };
}

/** 兼容历史数据：每个厂商至少有一条生效 Key */
async function ensureActiveFlags() {
  const list = readAll();
  let changed = false;
  const providers = new Set(list.map((item) => item && item.provider).filter(Boolean));
  for (const provider of providers) {
    if (!list.some((item) => item && item.provider === provider && item.is_active === true)) {
      const target = list.find((item) => item && item.provider === provider);
      if (target) {
        target.is_active = true;
        changed = true;
      }
    }
  }
  if (changed) writeAll(list);
}

/** 修改某条 Key 的备注名称 */
async function updateLabel(id, label = '') {
  const list = readAll();
  const target = list.find((item) => item && Number(item.id) === Number(id));
  if (!target) return null;
  target.key_label = String(label || '').trim().slice(0, 60);
  target.updated_at = new Date().toISOString();
  writeAll(list);
  return target;
}

/** 供测试清空（可选） */
async function clearAll() {
  writeAll([]);
}

module.exports = { save, findByProvider, findActiveByProvider, listByProvider, setActive, updateLabel, listAll, deleteById, ensureActiveFlags, clearAll };
