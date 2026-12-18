/**
 * TokenUsage 数据模型 — dataStore 持久化
 *
 * 每次对话调用记录一条用量：设备、会话、模型、输入/输出 token 与人民币成本。
 * 支持按模型聚合、按会话聚合，以及设备级 / 全局汇总。
 */

const db = require('../config/database');
const { dataStore } = db;

const KEY = 'ai.tokenUsage';

function readAll() {
  const value = dataStore.get(KEY);
  return Array.isArray(value) ? value : [];
}

function writeAll(list) {
  dataStore.set(KEY, list);
}

const _idCache = new WeakMap();
function nextId(list) {
  let max = _idCache.get(list);
  if (!Number.isFinite(max)) {
    max = list.reduce((m, item) => Math.max(m, Number(item?.id) || 0), 0);
  }
  const next = max + 1;
  _idCache.set(list, next);
  return next;
}
/** 用量记录保留上限（滚动丢弃最旧数据，防止 store.json 无界膨胀） */
const MAX_USAGE_RECORDS = 50000;

function emptyBucket() {
  return {
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_tokens: 0,
    total_cost: 0,
    request_count: 0,
  };
}

function accumulate(bucket, r) {
  bucket.total_input_tokens += Number(r.input_tokens) || 0;
  bucket.total_output_tokens += Number(r.output_tokens) || 0;
  bucket.total_tokens += (Number(r.input_tokens) || 0) + (Number(r.output_tokens) || 0);
  bucket.total_cost += Number(r.cost) || 0;
  bucket.request_count += 1;
}

function roundCost(v) {
  return Math.round((Number(v) || 0) * 1e6) / 1e6;
}

async function record(deviceId, modelName, provider, inputTokens, outputTokens, extra = {}) {
  const list = readAll();
  const rec = {
    id: nextId(list),
    device_id: deviceId,
    conversation_id: extra.conversationId ?? null,
    model_name: modelName,
    model_provider: provider,
    input_tokens: Number(inputTokens) || 0,
    output_tokens: Number(outputTokens) || 0,
    cost: Number(extra.cost) || 0,
    created_at: new Date().toISOString(),
  };
  list.push(rec);
  if (list.length > MAX_USAGE_RECORDS) {
    const kept = list.slice(list.length - MAX_USAGE_RECORDS);
    writeAll(kept);
    return rec;
  }
  writeAll(list);
  return rec;
}

function _filter(deviceId, startDate, endDate) {
  return readAll().filter((r) => {
    // 登录用户的用量已按用户隔离，不再按设备过滤
    if (deviceId && !(typeof db.isUserScope === 'function' && db.isUserScope()) && r.device_id !== deviceId) return false;
    if (startDate && r.created_at < startDate) return false;
    if (endDate && r.created_at > endDate) return false;
    return true;
  });
}

async function queryByDevice(deviceId, startDate, endDate) {
  return _filter(deviceId, startDate, endDate)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 500);
}

async function aggregateByModel(deviceId, startDate, endDate) {
  const rows = _filter(deviceId, startDate, endDate);
  const map = new Map();
  for (const r of rows) {
    const key = `${r.model_name}|${r.model_provider}`;
    if (!map.has(key)) {
      map.set(key, {
        model_name: r.model_name,
        model_provider: r.model_provider,
        ...emptyBucket(),
      });
    }
    accumulate(map.get(key), r);
  }
  return Array.from(map.values())
    .map((item) => ({ ...item, total_cost: roundCost(item.total_cost) }))
    .sort((a, b) => b.total_tokens - a.total_tokens);
}

/** 按会话聚合（当前设备维度） */
async function aggregateByConversation(deviceId, startDate, endDate) {
  const rows = _filter(deviceId, startDate, endDate);
  const map = new Map();
  for (const r of rows) {
    const key = r.conversation_id == null ? 'unknown' : String(r.conversation_id);
    if (!map.has(key)) {
      map.set(key, {
        conversation_id: r.conversation_id ?? null,
        ...emptyBucket(),
      });
    }
    accumulate(map.get(key), r);
  }
  return Array.from(map.values())
    .map((item) => ({ ...item, total_cost: roundCost(item.total_cost) }))
    .sort((a, b) => b.total_tokens - a.total_tokens);
}

/** 汇总（deviceId 为空时统计全部设备 = 全局） */
async function summary(deviceId, startDate, endDate) {
  const rows = _filter(deviceId, startDate, endDate);
  const bucket = emptyBucket();
  for (const r of rows) accumulate(bucket, r);
  bucket.total_cost = roundCost(bucket.total_cost);
  return bucket;
}

async function aggregateByDevice(startDate, endDate) {
  const rows = _filter(null, startDate, endDate);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.device_id)) {
      map.set(r.device_id, { device_id: r.device_id, ...emptyBucket() });
    }
    accumulate(map.get(r.device_id), r);
  }
  return Array.from(map.values())
    .map((item) => ({ ...item, total_cost: roundCost(item.total_cost) }))
    .sort((a, b) => b.total_tokens - a.total_tokens);
}

module.exports = {
  record,
  queryByDevice,
  aggregateByModel,
  aggregateByConversation,
  aggregateByDevice,
  summary,
};
