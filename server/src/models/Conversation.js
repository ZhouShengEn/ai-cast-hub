/**
 * Conversation 数据模型 — 内存 + 文件持久化
 *
 * 对话列表与参数配置跟随服务端重启保留，复用 config/database 的 dataStore。
 */

const db = require('../config/database');
const { dataStore } = db;

/**
 * 数据是否属于指定设备。
 * 登录用户的数据已按用户整体隔离（含从升级前继承的旧对话），此时不再按设备区分。
 */
function belongsToDevice(convo, deviceId) {
  if (typeof db.isUserScope === 'function' && db.isUserScope()) return true;
  return convo.device_id === deviceId;
}

const KEY = 'chat.conversations';

const DEFAULT_CONFIG = { model: '', contextWindow: 128000, temperature: 0.7 };

function readAll() {
  const value = dataStore.get(KEY);
  return Array.isArray(value) ? value : [];
}

function writeAll(list) {
  dataStore.set(KEY, list);
}

const _idCache = new WeakMap();
function nextId() {
  const all = readAll();
  let max = _idCache.get(all);
  if (!Number.isFinite(max)) {
    max = all.reduce((m, c) => Math.max(m, Number(c?.id) || 0), 0);
  }
  const next = max + 1;
  _idCache.set(all, next);
  return next;
}

function normalizeConfig(input = {}) {
  return {
    model: typeof input.model === 'string' ? input.model : DEFAULT_CONFIG.model,
    contextWindow: Number.isFinite(input.contextWindow)
      ? Math.min(10000000, Math.max(1000, Math.round(input.contextWindow)))
      : DEFAULT_CONFIG.contextWindow,
    temperature: Number.isFinite(input.temperature)
      ? Math.min(2, Math.max(0, input.temperature))
      : DEFAULT_CONFIG.temperature,
  };
}

async function create(deviceId, modelProvider, modelName, title = '新对话', config = {}, isPrimary = false) {
  const now = new Date().toISOString();
  const convo = {
    id: nextId(),
    device_id: deviceId,
    title,
    model_provider: modelProvider,
    model_name: modelName,
    config: normalizeConfig(config),
    is_primary: isPrimary === true,
    created_at: now,
    updated_at: now,
  };
  writeAll([...readAll(), convo]);
  return convo;
}

/** 确保每个设备存在且仅存在一条常驻主对话 */
async function ensurePrimary(deviceId, model = 'openai:gpt-6.3') {
  const existing = readAll()
    .find((c) => belongsToDevice(c, deviceId) && c.is_primary === true);
  if (existing) return existing;
  const colonIdx = model.indexOf(':');
  const provider = colonIdx === -1 ? 'openai' : model.substring(0, colonIdx);
  const modelName = colonIdx === -1 ? model : model.substring(colonIdx + 1);
  return create(
    deviceId,
    provider,
    modelName,
    '主对话',
    { ...DEFAULT_CONFIG, model },
    true
  );
}

async function findById(id) {
  return readAll().find((c) => Number(c.id) === Number(id)) || null;
}

async function findByDevice(deviceId, limit = 20, offset = 0) {
  return readAll()
    .filter((c) => belongsToDevice(c, deviceId))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(offset, offset + limit);
}

async function countByDevice(deviceId) {
  return readAll().filter((c) => belongsToDevice(c, deviceId)).length;
}

async function deleteById(id) {
  const all = readAll();
  const next = all.filter((c) => Number(c.id) !== Number(id));
  if (next.length === all.length) return false;
  writeAll(next);
  return true;
}

async function updateTitle(id, title) {
  const all = readAll();
  const convo = all.find((c) => Number(c.id) === Number(id));
  if (!convo) return false;
  convo.title = title;
  convo.updated_at = new Date().toISOString();
  writeAll(all);
  return true;
}

async function updateConfig(id, config = {}) {
  const all = readAll();
  const convo = all.find((c) => Number(c.id) === Number(id));
  if (!convo) return null;
  convo.config = normalizeConfig({ ...(convo.config || {}), ...config });
  if (convo.config.model) {
    const colonIdx = convo.config.model.indexOf(':');
    convo.model_provider = colonIdx === -1 ? 'openai' : convo.config.model.substring(0, colonIdx);
    convo.model_name = colonIdx === -1 ? convo.config.model : convo.config.model.substring(colonIdx + 1);
  }
  convo.updated_at = new Date().toISOString();
  writeAll(all);
  return convo;
}

module.exports = {
  create,
  findById,
  findByDevice,
  countByDevice,
  deleteById,
  updateTitle,
  updateConfig,
  ensurePrimary,
  DEFAULT_CONFIG,
  normalizeConfig,
};
