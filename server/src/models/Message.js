/**
 * Message 数据模型 — 内存 + 文件持久化
 *
 * 对话上下文必须跨页面刷新与服务端重启保留，
 * 因此复用 config/database 的 dataStore（500ms 防抖落盘）。
 */

const { dataStore } = require('../config/database');

const KEY = 'chat.messages';

/** @returns {Record<string, Array<object>>} */
function readAll() {
  const value = dataStore.get(KEY);
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function writeAll(map) {
  dataStore.set(KEY, map);
}

const _idCache = new WeakMap();
function nextId() {
  const all = readAll();
  let max = _idCache.get(all);
  if (!Number.isFinite(max)) {
    max = 0;
    for (const list of Object.values(all)) {
      if (!Array.isArray(list)) continue;
      for (const msg of list) {
        if (Number(msg?.id) > max) max = Number(msg.id);
      }
    }
  }
  const next = max + 1;
  _idCache.set(all, next);
  return next;
}

/** 单会话消息上限：仅保留最近 N 条，避免 store.json 与内存无界增长 */
const MAX_MESSAGES_PER_CONVERSATION = 5000;

async function create(convId, role, content, modelInfo = {}) {
  const now = new Date().toISOString();
  const { modelName = '', inputTokens = 0, outputTokens = 0, costRmb = 0 } = modelInfo;
  const msg = {
    id: nextId(),
    conversation_id: Number(convId),
    role,
    content,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cost_rmb: costRmb,
    model_name: modelName,
    created_at: now,
  };
  const all = readAll();
  const key = String(convId);
  all[key] = Array.isArray(all[key]) ? all[key] : [];
  all[key].push(msg);
  if (all[key].length > MAX_MESSAGES_PER_CONVERSATION) {
    all[key] = all[key].slice(all[key].length - MAX_MESSAGES_PER_CONVERSATION);
  }
  writeAll(all);
  return msg;
}

async function findByConversation(convId, limit = 20) {
  const list = readAll()[String(convId)];
  if (!Array.isArray(list)) return [];
  const sorted = list.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  return sorted.slice(-limit);
}

async function countByConversation(convId) {
  const list = readAll()[String(convId)];
  return Array.isArray(list) ? list.length : 0;
}

async function deleteByConversation(convId) {
  const all = readAll();
  delete all[String(convId)];
  writeAll(all);
  return 0;
}

module.exports = { create, findByConversation, countByConversation, deleteByConversation };
