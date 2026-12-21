/**
 * 数据库配置（已移除 MySQL 依赖）
 *
 * 所有业务数据保存在「内存 + 文件」：
 *  - 内存为主，提供低延迟读写；
 *  - 通过 dataStore 按需落盘到 server/data/store.json，重启后自动恢复；
 *  - 设备配对等核心数据由各自 model 独立持久化（如 models/Device.js -> device-store.json）。
 *
 * 不再依赖任何外部数据库进程（MySQL / PostgreSQL 等），部署更简单、零外部依赖。
 */

const fs = require('fs');
const path = require('path');

/** 数据根目录：server/data */
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

/** 内存数据（含 dataStore 的全部键值） */
let _store = loadStore();

function loadStore() {
  if (!fs.existsSync(STORE_FILE)) return {};
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    // 文件损坏时保留现场副本便于人工恢复，避免静默覆盖丢失全部数据
    try {
      const backup = `${STORE_FILE}.corrupt-${Date.now()}`;
      fs.renameSync(STORE_FILE, backup);
      console.error(`[DB] store.json 解析失败，已备份为 ${backup}: ${err.message}`);
    } catch (_) {
      console.error(`[DB] store.json 解析失败: ${err.message}`);
    }
    return {};
  }
}

let _saveTimer = null;
let _flushing = false;
let _dirty = false;
let _closed = false;

/** 立即落盘（同步，用于关闭时）：临时文件 + rename，避免写入中断留下半截 JSON */
function flushStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(_store, null, 2));
    fs.renameSync(tmp, STORE_FILE);
  } catch (e) {
    console.error(`[DB] 数据持久化失败: ${e.message}`);
  }
}

/** 异步落盘（不阻塞事件循环），多次写入合并为最新快照 */
async function flushStoreAsync() {
  if (_flushing) return;
  _flushing = true;
  try {
    while (_dirty && !_closed) {
      _dirty = false;
      if (!fs.existsSync(DATA_DIR)) await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${STORE_FILE}.tmp`;
      const payload = JSON.stringify(_store, null, 2);
      await fs.promises.writeFile(tmp, payload);
      if (_closed) {
        try { await fs.promises.unlink(tmp); } catch (_) {}
        break;
      }
      await fs.promises.rename(tmp, STORE_FILE);
    }
  } catch (e) {
    console.error(`[DB] 数据持久化失败: ${e.message}`);
  } finally {
    _flushing = false;
  }
}

/** 防抖落盘，避免高频写入 */
function scheduleFlush() {
  _dirty = true;
  if (_saveTimer || _flushing || _closed) return;
  _saveTimer = setTimeout(() => {
    _saveTimer = null;
    flushStoreAsync();
  }, 500);
  if (_saveTimer.unref) _saveTimer.unref();
}

/**
 * 请求归属（数据隔离）
 *
 * 每个受保护接口在处理期间处于某个「归属」之下：
 *   - 已登录用户：`u:<userId>`，读写各自独立的命名空间；
 *   - 仅设备身份访问 AI 相关接口（App 端）：`d:<deviceUuid>`；
 *   - 无归属（启动阶段、公开接口）：读写历史遗留的全局键值。
 *
 * 归属通过 AsyncLocalStorage 在整个请求调用链内传播，业务模块的读写代码无需逐层传参。
 */
const { AsyncLocalStorage } = require('async_hooks');
const ownerContext = new AsyncLocalStorage();

/** store.json 中存放各归属命名空间的保留键 */
const NS_KEY = '__ns';

/** 归属标识中允许出现的字符（用于拼接到文件路径） */
const OWNER_SAFE_RE = /^[A-Za-z0-9:_-]{1,160}$/;

function currentOwner() {
  const store = ownerContext.getStore();
  return store ? store.owner : null;
}

/**
 * 把回调绑定到「创建它时」的数据归属。
 * 流 / 定时器等异步资源触发的事件回调不一定延续请求的归属上下文
 * （例如上传请求的 finish 事件），在回调里读写数据前必须用本函数包裹，
 * 否则文件会写错目录、记录会落到全局命名空间。
 */
function bindOwner(fn) {
  const store = ownerContext.getStore();
  if (!store) return fn;
  return (...args) => ownerContext.run(store, fn, ...args);
}

/** 在指定归属下执行 fn（fn 内部发起的所有同步/异步读写都归属到该命名空间） */
function runAsOwner(owner, fn) {
  // owner 为 null 表示回到「无归属」的全局键值（用于启动阶段的遗留数据）
  const id = owner == null ? null : String(owner);
  return ownerContext.run({ owner: id }, fn);
}

/** 当前请求是否处于「登录用户」归属下（此时数据已按用户隔离，无需再按设备过滤） */
function isUserScope() {
  const owner = currentOwner();
  return !!owner && String(owner).startsWith('u:');
}

/**
 * 归属标识 → 可用作目录名/Map 键的安全字符串
 * （`u:<id>` / `d:<uuid>` 中的冒号在 Windows 文件名里非法，统一替换为 `-`）
 */
function encodeOwner(owner) {
  const s = String(owner || '');
  if (!OWNER_SAFE_RE.test(s)) throw new Error('非法的数据归属标识');
  return s.replace(/:/g, '-');
}

/** 取得（必要时创建）某归属的命名空间对象 */
function ownerBucket(owner, create = false) {
  if (!_store[NS_KEY] || typeof _store[NS_KEY] !== 'object') {
    if (!create) return null;
    _store[NS_KEY] = {};
  }
  if (!_store[NS_KEY][owner] && create) {
    _store[NS_KEY][owner] = {};
  }
  return _store[NS_KEY][owner] || null;
}

/** 当前请求的命名空间；无归属时返回 null（走全局键值） */
function scopedBucket(create = false) {
  const owner = currentOwner();
  return owner ? ownerBucket(owner, create) : null;
}

/** 全部已有的归属标识 */
function listOwners() {
  return _store[NS_KEY] && typeof _store[NS_KEY] === 'object' ? Object.keys(_store[NS_KEY]) : [];
}

/**
 * 文件 / 内存 通用键值存储。
 * 业务模块可 `require('../config/database').dataStore` 持久化任意 JSON 数据。
 * 在请求归属内调用时，读写自动隔离到该归属的命名空间；否则读写全局键值。
 */
const dataStore = {
  get(key) {
    // 处于某个归属（用户/设备）下时，只读写该归属自己的命名空间：
    // 新归属尚未创建数据时应视为空，绝不能回退到全局旧数据（否则新用户会读到/复制历史全局数据）。
    const owner = currentOwner();
    if (!owner) return _store[key];
    const bucket = ownerBucket(owner, false);
    return bucket ? bucket[key] : undefined;
  },
  set(key, value) {
    const owner = currentOwner();
    if (!owner) {
      _store[key] = value;
    } else {
      const bucket = ownerBucket(owner, true);
      bucket[key] = value;
    }
    scheduleFlush();
    return value;
  },
  has(key) {
    const owner = currentOwner();
    if (!owner) return Object.prototype.hasOwnProperty.call(_store, key);
    const bucket = ownerBucket(owner, false);
    return !!bucket && Object.prototype.hasOwnProperty.call(bucket, key);
  },
  delete(key) {
    const owner = currentOwner();
    if (!owner) {
      delete _store[key];
    } else {
      const bucket = ownerBucket(owner, false);
      if (bucket) delete bucket[key];
    }
    scheduleFlush();
  },
  all() {
    const owner = currentOwner();
    if (!owner) return { ..._store };
    const bucket = ownerBucket(owner, false);
    return bucket ? { ...bucket } : {};
  },
  /**
   * 不受请求归属影响的全局读写（仅用于账号、会话等系统级数据）。
   * 普通业务数据请勿使用，否则会破坏数据隔离。
   */
  global: {
    get(key) { return _store[key]; },
    set(key, value) { _store[key] = value; scheduleFlush(); return value; },
    has(key) { return Object.prototype.hasOwnProperty.call(_store, key); },
    delete(key) { delete _store[key]; scheduleFlush(); },
    keys() {
      return Object.keys(_store).filter((k) => k !== NS_KEY && !k.startsWith('auth.'));
    },
  },
  owners: listOwners,
  flush: flushStore,
};

/**
 * 删除某个数据归属的整个命名空间（管理员删除账号时彻底清理该用户全部 dataStore 数据）。
 * @param {string} owner - 归属标识，如 `u:<userId>`
 * @returns {boolean} 是否命中了已有命名空间
 */
function removeOwnerNamespace(owner) {
  if (!owner || !_store[NS_KEY] || typeof _store[NS_KEY] !== 'object') return false;
  if (!Object.prototype.hasOwnProperty.call(_store[NS_KEY], owner)) return false;
  delete _store[NS_KEY][owner];
  scheduleFlush();
  return true;
}

/**
 * 初始化存储（幂等）。这里只确保数据目录存在并载入磁盘数据。
 * @returns {Promise<boolean>}
 */
async function initDatabases() {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch (_) {
      /* 忽略，落盘时会再尝试 */
    }
  }
  _store = loadStore();
  console.log('[DB] ✅ 使用文件/内存存储（server/data），不依赖外部数据库');
  return true;
}

/**
 * 关闭存储：立即落盘。
 * @returns {Promise<void>}
 */
async function closeDatabases() {
  _closed = true;
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
  }
  flushStore();
  console.log('[DB] 数据已落盘');
}

module.exports = {
  initDatabases,
  closeDatabases,
  dataStore,
  currentOwner,
  isUserScope,
  bindOwner,
  runAsOwner,
  encodeOwner,
  removeOwnerNamespace,
};
