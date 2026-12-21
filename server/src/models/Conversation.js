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

/**
 * 取当前归属上下文内的对话集合。
 * - 登录用户：整个命名空间都归该用户，包含历史继承（多设备）的对话；
 * - 设备身份 / 无归属的旧全局数据：按 device_id 区分，每个设备各自独立。
 */
function scopeConversations(all, deviceId) {
  if (typeof db.isUserScope === 'function' && db.isUserScope()) return all;
  return all.filter((c) => c.device_id === deviceId);
}

/** 生成同级不重复的「历史对话」标题 */
function uniqueLegacyTitle(usedTitles) {
  let title = '历史对话';
  let index = 2;
  while (usedTitles.has(title.toLowerCase())) {
    title = `历史对话 ${index}`;
    index += 1;
  }
  usedTitles.add(title.toLowerCase());
  return title;
}

/**
 * 在给定对话集合内修复主对话唯一性（原地修改，返回变更信息）：
 * - 多个 is_primary=true 时，仅保留最早创建的一条（id 兜底），其余降级为非主对话；
 * - 被降级的「主对话」以及历史上残留的非主对话但标题仍为「主对话」的项，
 *   重命名为唯一的历史对话标题（历史对话 / 历史对话 2 …），避免列表出现多个「主对话」；
 * - 没有任何主对话时不做创建，由 ensurePrimary 负责补建。
 *
 * @param {Array<object>} all 当前命名空间全部对话（原地修改）
 * @param {string|null} deviceId 设备身份下的过滤条件；用户归属下传 null 即可
 * @returns {{changed:boolean, primary:object|null, demoted:number}}
 */
function repairPrimaryInList(all, deviceId) {
  const scope = scopeConversations(all, deviceId);
  if (!scope.length) return { changed: false, primary: null, demoted: 0 };

  const primaries = scope.filter((c) => c.is_primary === true);
  const usedTitles = new Set(
    scope.map((c) => String(c.title || '').trim().toLowerCase()).filter(Boolean),
  );
  let changed = false;
  let demoted = 0;
  let primary = null;

  if (primaries.length) {
    primaries.sort((a, b) => {
      const t = String(a.created_at || '').localeCompare(String(b.created_at || ''));
      if (t !== 0) return t;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
    primary = primaries[0];
    if (!String(primary.title || '').trim()) {
      primary.title = '主对话';
      usedTitles.add('主对话');
      changed = true;
    }
    for (const extra of primaries.slice(1)) {
      extra.is_primary = false;
      changed = true;
      demoted += 1;
      const title = String(extra.title || '').trim();
      if (!title || title === '主对话') {
        // 移除旧标题占位后再生成新标题，避免自己占住「历史对话」候选
        extra.title = uniqueLegacyTitle(usedTitles);
      }
    }
  }

  // 清理历史上遗留的非主对话但标题仍为「主对话」的重复项
  for (const c of scope) {
    if (c.is_primary === true) continue;
    if (String(c.title || '').trim() === '主对话') {
      c.title = uniqueLegacyTitle(usedTitles);
      changed = true;
    }
  }

  return { changed, primary, demoted };
}

/** 仅修复指定归属下（当前请求上下文）的主对话唯一性，返回修复统计 */
function repairPrimary(deviceId = null) {
  const all = readAll();
  const result = repairPrimaryInList(all, deviceId);
  if (result.changed) writeAll(all);
  return result;
}

async function create(deviceId, modelProvider, modelName, title = '新对话', config = {}, isPrimary = false) {
  const all = readAll();
  // 唯一性兜底：同一归属下已存在主对话时禁止再创建主对话，避免出现多个「主对话」
  if (isPrimary === true) {
    const existingPrimary = scopeConversations(all, deviceId)
      .find((c) => c.is_primary === true);
    if (existingPrimary) {
      throw new Error('主对话已存在，每个用户仅允许一个主对话');
    }
  }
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
  writeAll([...all, convo]);
  return convo;
}

/**
 * 启动时修复所有历史命名空间的主对话异常：
 * - 用户命名空间（u:）：整个命名空间只保留一条主对话（修复历史继承多设备主对话）；
 * - 设备 / 全局旧数据：按 device_id 分组，每组只保留一条。
 * 幂等，可在每次启动时调用。
 * @returns {{demoted:number, scopes:number}}
 */
function repairAllPrimary() {
  let demoted = 0;
  let scopes = 0;
  const repairInCurrentContext = (all, groupSelector) => {
    // groupSelector 返回分组数组；这里实现与 repairPrimaryInList 相同规则但作用于任意分组
    const groups = groupSelector(all);
    for (const scope of groups) {
      if (!scope.length) continue;
      scopes += 1;
      const primaries = scope.filter((c) => c.is_primary === true);
      const usedTitles = new Set(
        scope.map((c) => String(c.title || '').trim().toLowerCase()).filter(Boolean),
      );
      let changed = false;
      if (primaries.length) {
        primaries.sort((a, b) => {
          const t = String(a.created_at || '').localeCompare(String(b.created_at || ''));
          if (t !== 0) return t;
          return (Number(a.id) || 0) - (Number(b.id) || 0);
        });
        const keep = primaries[0];
        if (!String(keep.title || '').trim()) {
          keep.title = '主对话';
          usedTitles.add('主对话');
          changed = true;
        }
        for (const extra of primaries.slice(1)) {
          extra.is_primary = false;
          demoted += 1;
          changed = true;
          const title = String(extra.title || '').trim();
          if (!title || title === '主对话') extra.title = uniqueLegacyTitle(usedTitles);
        }
      }
      for (const c of scope) {
        if (c.is_primary === true) continue;
        if (String(c.title || '').trim() === '主对话') {
          c.title = uniqueLegacyTitle(usedTitles);
          changed = true;
        }
      }
      if (changed) writeAll(all);
    }
  };

  const owners = typeof db.dataStore.owners === 'function' ? db.dataStore.owners() : [];
  for (const owner of owners) {
    if (typeof db.runAsOwner !== 'function') break;
    db.runAsOwner(owner, () => {
      const all = readAll();
      if (!all.length) return;
      if (String(owner).startsWith('u:')) {
        repairInCurrentContext(all, (list) => [list]);
      } else {
        repairInCurrentContext(all, (list) => {
          const map = new Map();
          for (const c of list) {
            const key = c.device_id == null ? '__none__' : String(c.device_id);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(c);
          }
          return [...map.values()];
        });
      }
    });
  }
  // 无归属的全局旧数据（升级前遗留，可能含多个设备各自主对话）：按 device_id 分组修复
  if (typeof db.runAsOwner === 'function') {
    db.runAsOwner(null, () => {
      const all = readAll();
      if (!all.length) return;
      repairInCurrentContext(all, (list) => {
        const map = new Map();
        for (const c of list) {
          const key = c.device_id == null ? '__none__' : String(c.device_id);
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(c);
        }
        return [...map.values()];
      });
    });
  } else {
    const all = readAll();
    if (all.length) {
      repairInCurrentContext(all, (list) => {
        const map = new Map();
        for (const c of list) {
          const key = c.device_id == null ? '__none__' : String(c.device_id);
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(c);
        }
        return [...map.values()];
      });
    }
  }
  return { demoted, scopes };
}

/** 确保每个用户/设备存在且仅存在一条常驻主对话（发现历史重复会自动修复） */
async function ensurePrimary(deviceId, model = 'openai:gpt-6.3') {
  const all = readAll();
  const repaired = repairPrimaryInList(all, deviceId);
  if (repaired.changed) writeAll(all);
  if (repaired.primary) return repaired.primary;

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
  repairPrimary,
  repairAllPrimary,
  DEFAULT_CONFIG,
  normalizeConfig,
};
