/**
 * HTTP 接口调试工具 — 数据存储
 *
 * 存储策略（与 App 端刻意区分）：
 *  - Web 端：接口列表 + 目录 + 请求记录 **统一存放在服务端**，全局共享一份数据
 *    （按产品要求不做登录/账号隔离，任何客户端读到的都是同一份）。
 *  - App 端：只存手机本地数据库，不上传（见 flutter-app 的 local_storage.dart）。
 *
 * 持久化复用 config/database 的 dataStore：内存为主 + 500ms 防抖落盘到
 * server/data/store.json，重启后自动恢复，无需任何外部数据库。
 *
 * 目录规则：
 *  - 根目录是虚拟目录（id = null），始终存在，禁止删除 / 编辑；
 *  - 所有接口默认归属根目录（folderId = null）；
 *  - 目录支持嵌套（parentId 指向父目录，null 表示直接位于根目录下）。
 */

const crypto = require('crypto');
const { dataStore } = require('../../config/database');

/** dataStore 中的键名 */
const KEY_APIS = 'httpTool.apis';
const KEY_FOLDERS = 'httpTool.folders';
const KEY_RECORDS = 'httpTool.records';

/** 请求记录条数上限（超出丢弃最旧的），避免 store.json 无限膨胀 */
const RECORD_LIMIT = 300;
/** 目录名称 / 层级限制 */
const FOLDER_NAME_MAX = 60;
const FOLDER_DEPTH_MAX = 8;

/** 支持的请求方法 */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];

/** 单次请求体 / 响应体最大保存长度（超出截断），防止把 store.json 写爆 */
const MAX_BODY_CHARS = 200 * 1024;
/** 导入数量上限，防止恶意/异常大文件拖垮内存与 store.json */
const MAX_IMPORT_FOLDERS = 1000;
const MAX_IMPORT_APIS = 5000;
/** URL 长度上限 */
const MAX_URL_CHARS = 4096;

// ============================================================
// 通用工具
// ============================================================

function readList(key) {
  const value = dataStore.get(key);
  return Array.isArray(value) ? value : [];
}

function writeList(key, list) {
  dataStore.set(key, list);
  return list;
}

/** 归一化请求头为 [{key,value}]，并丢弃非法项 */
function normalizeHeaders(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .map((h) => ({
      key: typeof h?.key === 'string' ? h.key.slice(0, 200) : '',
      value: typeof h?.value === 'string' ? h.value.slice(0, 2000) : '',
    }));
}

function normalizeMethod(method) {
  const upper = String(method || 'GET').toUpperCase();
  return METHODS.includes(upper) ? upper : 'GET';
}

/** 归一化键值对表格（Query Params / Cookies / form-urlencoded） */
function normalizePairs(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      key: typeof p.key === 'string' ? p.key.slice(0, 200) : '',
      value: typeof p.value === 'string' ? p.value.slice(0, 2000) : '',
      disabled: p.disabled === true,
    }));
}

/** 归一化表单字段（含文件字段名，不持久化文件内容本体） */
function normalizeFormData(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      key: typeof p.key === 'string' ? p.key.slice(0, 200) : '',
      value: typeof p.value === 'string' ? p.value.slice(0, 2000) : '',
      type: p.type === 'file' ? 'file' : 'text',
      fileName: typeof p.fileName === 'string' ? p.fileName.slice(0, 200) : '',
    }));
}

/** 归一化请求体模式 */
function normalizeBodyMode(raw) {
  return ['raw', 'form', 'binary'].includes(raw) ? raw : 'raw';
}

function normalizeSortOrder(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(1000000, Math.max(-1000000, Math.round(n))) : 0;
}

function normalizeTimeoutSec(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 10;
  return Math.min(Math.max(Math.round(n), 1), 300);
}

/** 超长文本截断（保留尾部提示，便于看出是被截断的） */
function truncateBody(text) {
  const s = typeof text === 'string' ? text : '';
  if (s.length <= MAX_BODY_CHARS) return s;
  return `${s.slice(0, MAX_BODY_CHARS)}\n\n…（响应体超过 ${Math.round(MAX_BODY_CHARS / 1024)}KB，已截断）`;
}

/** 根据 URL 生成默认接口名 */
function defaultName(method, url) {
  try {
    const u = new URL(url);
    return `${method} ${u.pathname}`;
  } catch (_) {
    return `${method} ${url || ''}`.trim();
  }
}

function trimText(value, max) {
  const s = typeof value === 'string' ? value.trim() : '';
  return s.slice(0, max);
}

/** 目录是否存在（根目录视为存在，用 null 表示） */
function folderExists(folders, folderId) {
  if (folderId === null || folderId === undefined || folderId === '' || folderId === 'root') return true;
  return folders.some((f) => f.id === folderId);
}

/** 归一化目录归属：非法 / 不存在的目录一律回落到根目录（null） */
function normalizeFolderId(rawFolderId, folders) {
  if (rawFolderId === null || rawFolderId === undefined || rawFolderId === '' || rawFolderId === 'root') {
    return null;
  }
  if (typeof rawFolderId === 'string' && folders.some((f) => f.id === rawFolderId)) {
    return rawFolderId;
  }
  return null;
}

// ============================================================
// 目录
// ============================================================

/** 全部目录（扁平列表，带 parentId；根目录为虚拟节点不在此列表中） */
function listFolders() {
  const raw = readList(KEY_FOLDERS);
  return raw
    .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
    .map((f) => ({
      id: f.id,
      name: f.name,
      parentId: f.parentId || null,
      createdAt: f.createdAt || new Date().toISOString(),
      updatedAt: f.updatedAt || f.createdAt || new Date().toISOString(),
    }));
}

/** 判断 targetParentId 是否位于 folderId 的子树内（含自身），避免目录循环嵌套 */
function isDescendant(folders, folderId, targetParentId) {
  let current = targetParentId;
  let guard = 0;
  while (current && guard < FOLDER_DEPTH_MAX + 2) {
    if (current === folderId) return true;
    const node = folders.find((f) => f.id === current);
    current = node ? node.parentId : null;
    guard += 1;
  }
  return false;
}

function folderDepth(folders, parentId) {
  let depth = 0;
  let current = parentId;
  while (current && depth <= FOLDER_DEPTH_MAX + 1) {
    const node = folders.find((f) => f.id === current);
    current = node ? node.parentId : null;
    depth += 1;
  }
  return depth;
}

/**
 * 新建目录
 * @param {{name?:string,parentId?:string|null}} payload
 * @returns {{folder:object}|{error:string}}
 */
function createFolder(payload = {}) {
  const name = trimText(payload.name, FOLDER_NAME_MAX);
  if (!name) return { error: '目录名称不能为空' };

  const folders = listFolders();
  const parentId = normalizeFolderId(payload.parentId, folders);
  if (payload.parentId && payload.parentId !== 'root' && !folders.some((f) => f.id === payload.parentId)) {
    return { error: '父目录不存在' };
  }
  if (folderDepth(folders, parentId) >= FOLDER_DEPTH_MAX) {
    return { error: `目录嵌套层级不能超过 ${FOLDER_DEPTH_MAX} 层` };
  }
  const duplicate = folders.some(
    (f) => (f.parentId || null) === parentId && f.name.toLowerCase() === name.toLowerCase()
  );
  if (duplicate) return { error: '同级目录下已存在同名目录' };

  const now = new Date().toISOString();
  const folder = {
    id: crypto.randomUUID(),
    name,
    parentId,
    sortOrder: folders.filter((f) => (f.parentId || null) === parentId).length,
    createdAt: now,
    updatedAt: now,
  };
  folders.push(folder);
  writeList(KEY_FOLDERS, folders);
  return { folder };
}

/**
 * 编辑目录（重命名 / 移动父目录）
 * 根目录为虚拟目录，禁止编辑。
 * @param {string} id
 * @param {{name?:string,parentId?:string|null}} payload
 * @returns {{folder:object}|{error:string}}
 */
function updateFolder(id, payload = {}) {
  if (!id || id === 'root') return { error: '根目录禁止编辑' };
  const folders = listFolders();
  const index = folders.findIndex((f) => f.id === id);
  if (index === -1) return { error: '目录不存在' };

  const prev = folders[index];
  let nextName = prev.name;
  if (payload.name !== undefined) {
    nextName = trimText(payload.name, FOLDER_NAME_MAX);
    if (!nextName) return { error: '目录名称不能为空' };
  }

  let nextParentId = prev.parentId || null;
  if (payload.parentId !== undefined) {
    const target = payload.parentId === null || payload.parentId === 'root' || payload.parentId === '' ? null : payload.parentId;
    if (target && !folders.some((f) => f.id === target)) return { error: '父目录不存在' };
    if (target && isDescendant(folders, id, target)) return { error: '不能把目录移动到自身或其子目录下' };
    if (folderDepth(folders, target) >= FOLDER_DEPTH_MAX) {
      return { error: `目录嵌套层级不能超过 ${FOLDER_DEPTH_MAX} 层` };
    }
    nextParentId = target;
  }

  const duplicate = folders.some(
    (f) => f.id !== id && (f.parentId || null) === nextParentId && f.name.toLowerCase() === nextName.toLowerCase()
  );
  if (duplicate) return { error: '同级目录下已存在同名目录' };

  const folder = { ...prev, name: nextName, parentId: nextParentId, updatedAt: new Date().toISOString() };
  folders.splice(index, 1, folder);
  writeList(KEY_FOLDERS, folders);
  return { folder };
}

/**
 * 删除目录
 * 根目录禁止删除；删除后目录下的接口与子目录上移到父目录（不会删除任何接口）。
 * @param {string} id
 * @returns {{ok:true,movedApis:number,movedFolders:number}|{error:string}}
 */
function deleteFolder(id) {
  if (!id || id === 'root') return { error: '根目录禁止删除' };
  const folders = listFolders();
  const target = folders.find((f) => f.id === id);
  if (!target) return { error: '目录不存在' };

  const parentId = target.parentId || null;
  let movedFolders = 0;
  const nextFolders = [];
  for (const folder of folders) {
    if (folder.id === id) continue;
    if (folder.parentId === id) {
      nextFolders.push({ ...folder, parentId, updatedAt: new Date().toISOString() });
      movedFolders += 1;
    } else {
      nextFolders.push(folder);
    }
  }
  writeList(KEY_FOLDERS, nextFolders);

  const apis = readList(KEY_APIS);
  let movedApis = 0;
  const nextApis = apis.map((api) => {
    if (api.folderId !== id) return api;
    movedApis += 1;
    return { ...api, folderId: parentId, updatedAt: new Date().toISOString() };
  });
  if (movedApis > 0) writeList(KEY_APIS, nextApis);
  return { ok: true, movedApis, movedFolders };
}

// ============================================================
// 接口列表
// ============================================================

/** 全部接口（按更新时间倒序；兼容旧数据：无 folderId 一律归入根目录） */
function listApis() {
  return readList(KEY_APIS).map((api) => ({
    ...api,
    folderId: api.folderId || null,
    bodyMode: normalizeBodyMode(api.bodyMode),
    queryParams: normalizePairs(api.queryParams),
    cookies: normalizePairs(api.cookies),
    formData: normalizeFormData(api.formData),
    binaryName: typeof api.binaryName === 'string' ? api.binaryName : '',
    responseExample: typeof api.responseExample === 'string' ? api.responseExample : '',
    sortOrder: normalizeSortOrder(api.sortOrder),
  }));
}

/**
 * 新增或更新接口
 *
 * 更新语义是「部分更新」：未出现在 payload 里的字段沿用原值。
 * 这样「只改名字」的重命名操作不必回传 url/headers/body，
 * 否则前端每次都得提交完整对象，容易漏字段。
 *
 * @param {object} payload 请求体
 * @param {string} [id] 传入则更新，否则新增
 * @returns {{api:object}|{error:string}}
 */
function saveApi(payload = {}, id) {
  const apis = listApis();
  const folders = listFolders();
  const now = new Date().toISOString();

  // ---- 更新 ----
  if (id) {
    const index = apis.findIndex((a) => a.id === id);
    if (index === -1) return { error: '接口不存在' };
    const prev = apis[index];

    const url = (typeof payload.url === 'string' && payload.url.trim() ? payload.url.trim() : prev.url || '').slice(0, MAX_URL_CHARS);
    if (!url) return { error: 'URL 不能为空' };

    const method = payload.method ? normalizeMethod(payload.method) : prev.method;
    const name =
      (typeof payload.name === 'string' && payload.name.trim()) ||
      prev.name ||
      defaultName(method, url);

    const record = {
      ...prev,
      name,
      method,
      url,
      folderId:
        payload.folderId === undefined ? prev.folderId || null : normalizeFolderId(payload.folderId, folders),
      headers: payload.headers === undefined ? prev.headers : normalizeHeaders(payload.headers),
      body: typeof payload.body === 'string' ? truncateBody(payload.body) : prev.body || '',
      bodyMode: payload.bodyMode === undefined
        ? normalizeBodyMode(prev.bodyMode)
        : normalizeBodyMode(payload.bodyMode),
      queryParams: payload.queryParams === undefined
        ? normalizePairs(prev.queryParams)
        : normalizePairs(payload.queryParams),
      cookies: payload.cookies === undefined
        ? normalizePairs(prev.cookies)
        : normalizePairs(payload.cookies),
      formData: payload.formData === undefined
        ? normalizeFormData(prev.formData)
        : normalizeFormData(payload.formData),
      binaryName: payload.binaryName === undefined
        ? prev.binaryName || ''
        : String(payload.binaryName).slice(0, 200),
      responseExample: payload.responseExample === undefined
        ? prev.responseExample || ''
        : truncateBody(payload.responseExample),
      sortOrder: payload.sortOrder === undefined
        ? normalizeSortOrder(prev.sortOrder)
        : normalizeSortOrder(payload.sortOrder),
      timeoutSec:
        payload.timeoutSec === undefined
          ? prev.timeoutSec
          : normalizeTimeoutSec(payload.timeoutSec),
      updatedAt: now,
    };

    // 最近更新的排最前
    apis.splice(index, 1);
    apis.unshift(record);
    writeList(KEY_APIS, apis);
    return { api: record };
  }

  // ---- 新增 ----
  const url = (typeof payload.url === 'string' ? payload.url.trim() : '').slice(0, MAX_URL_CHARS);
  if (!url) return { error: 'URL 不能为空' };

  const method = normalizeMethod(payload.method);
  const folderId = normalizeFolderId(payload.folderId, folders);
  const record = {
    id: crypto.randomUUID(),
    name:
      (typeof payload.name === 'string' && payload.name.trim()) || defaultName(method, url),
    method,
    url,
    folderId,
    headers: normalizeHeaders(payload.headers),
    body: typeof payload.body === 'string' ? truncateBody(payload.body) : '',
    bodyMode: normalizeBodyMode(payload.bodyMode),
    queryParams: normalizePairs(payload.queryParams),
    cookies: normalizePairs(payload.cookies),
    formData: normalizeFormData(payload.formData),
    binaryName: typeof payload.binaryName === 'string' ? payload.binaryName.slice(0, 200) : '',
    responseExample: typeof payload.responseExample === 'string'
      ? truncateBody(payload.responseExample)
      : '',
    sortOrder: payload.sortOrder === undefined
      ? apis.filter((a) => (a.folderId || null) === folderId).length
      : normalizeSortOrder(payload.sortOrder),
    timeoutSec: normalizeTimeoutSec(payload.timeoutSec),
    createdAt: now,
    updatedAt: now,
  };

  apis.unshift(record);
  writeList(KEY_APIS, apis);
  return { api: record };
}

/** 删除接口 */
function deleteApi(id) {
  const apis = listApis();
  const next = apis.filter((a) => a.id !== id);
  if (next.length === apis.length) return { error: '接口不存在' };
  writeList(KEY_APIS, next);
  return { ok: true };
}

/**
 * 复制接口（可指定目标目录，默认沿用原目录）
 * @param {string} id
 * @param {{folderId?:string|null,name?:string}} [options]
 * @returns {{api:object}|{error:string}}
 */
function copyApi(id, options = {}) {
  const apis = listApis();
  const folders = listFolders();
  const source = apis.find((a) => a.id === id);
  if (!source) return { error: '接口不存在' };

  const now = new Date().toISOString();
  const baseName = trimText(options.name, 120) || `${source.name} 副本`;
  const folderId =
    options.folderId === undefined ? source.folderId || null : normalizeFolderId(options.folderId, folders);

  const copy = {
    ...source,
    id: crypto.randomUUID(),
    name: baseName,
    folderId,
    headers: normalizeHeaders(source.headers),
    createdAt: now,
    updatedAt: now,
  };
  apis.unshift(copy);
  writeList(KEY_APIS, apis);
  return { api: copy };
}

/**
 * 移动接口到指定目录（folderId 为 null / 'root' 表示根目录）
 * @param {string} id
 * @param {{folderId?:string|null}} payload
 * @returns {{api:object}|{error:string}}
 */
function moveApi(id, payload = {}) {
  const apis = listApis();
  const folders = listFolders();
  const index = apis.findIndex((a) => a.id === id);
  if (index === -1) return { error: '接口不存在' };

  const raw = payload.folderId;
  if (raw && raw !== 'root' && !folders.some((f) => f.id === raw)) {
    return { error: '目标目录不存在' };
  }
  const folderId = normalizeFolderId(raw, folders);
  const record = { ...apis[index], folderId, updatedAt: new Date().toISOString() };
  apis.splice(index, 1);
  apis.unshift(record);
  writeList(KEY_APIS, apis);
  return { api: record };
}

/**
 * 目录拖拽排序：把 grabbedId 放到 targetId 之前/之后，或成为其子目录。
 * @param {string} grabbedId 被拖动的目录
 * @param {string|null} targetParentId 目标父目录（null=根目录）
 * @param {string|null} beforeId 插入到该目录之前（null=追加到末尾）
 * @returns {{folders:Array}|{error:string}}
 */
function reorderFolder(grabbedId, targetParentId, beforeId = null) {
  const folders = listFolders();
  const index = folders.findIndex((f) => f.id === grabbedId);
  if (index === -1) return { error: '目录不存在' };
  const parent = targetParentId === null || targetParentId === 'root'
    ? null
    : (folders.some((f) => f.id === targetParentId) ? targetParentId : null);
  if (parent && isDescendant(folders, grabbedId, parent)) {
    return { error: '不能把目录移动到自身或其子目录下' };
  }
  if (parent && folderDepth(folders, parent) >= FOLDER_DEPTH_MAX) {
    return { error: `目录嵌套层级不能超过 ${FOLDER_DEPTH_MAX} 层` };
  }
  const grabbed = { ...folders[index], parentId: parent, updatedAt: new Date().toISOString() };
  const rest = folders.filter((f) => f.id !== grabbedId);
  // 目标同级列表（排除自身），计算插入位置
  const siblings = rest.filter((f) => (f.parentId || null) === parent);
  let insertAt = siblings.length;
  if (beforeId && beforeId !== grabbedId) {
    const beforeIdx = siblings.findIndex((f) => f.id === beforeId);
    if (beforeIdx >= 0) insertAt = beforeIdx;
  }
  // 重建 sortOrder：目标父目录下按当前顺序（含插入位）重新编号
  const orderedIds = siblings.map((f) => f.id);
  orderedIds.splice(insertAt, 0, grabbedId);
  const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
  const next = rest.map((f) => {
    if ((f.parentId || null) === parent && orderMap.has(f.id)) {
      return { ...f, sortOrder: orderMap.get(f.id) };
    }
    return f;
  });
  next.push({ ...grabbed, sortOrder: orderMap.get(grabbedId) });
  writeList(KEY_FOLDERS, next);
  return { folders: listFolders() };
}

/**
 * 接口拖拽排序：把 grabbedId 移动到目标目录，并插入到 beforeId 之前。
 * @param {string} grabbedId
 * @param {string|null} targetFolderId
 * @param {string|null} beforeApiId
 * @returns {{apis:Array}|{error:string}}
 */
function reorderApi(grabbedId, targetFolderId, beforeApiId = null) {
  const apis = listApis();
  const folders = listFolders();
  const index = apis.findIndex((a) => a.id === grabbedId);
  if (index === -1) return { error: '接口不存在' };
  const folderId = normalizeFolderId(targetFolderId, folders);
  const grabbed = { ...apis[index], folderId, updatedAt: new Date().toISOString() };
  const rest = apis.filter((a) => a.id !== grabbedId);
  const siblings = rest.filter((a) => (a.folderId || null) === folderId)
    .sort((a, b) => normalizeSortOrder(a.sortOrder) - normalizeSortOrder(b.sortOrder));
  let insertAt = siblings.length;
  if (beforeApiId && beforeApiId !== grabbedId) {
    const beforeIdx = siblings.findIndex((a) => a.id === beforeApiId);
    if (beforeIdx >= 0) insertAt = beforeIdx;
  }
  const orderedIds = siblings.map((a) => a.id);
  orderedIds.splice(insertAt, 0, grabbedId);
  const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
  const next = rest.map((a) => {
    if ((a.folderId || null) === folderId && orderMap.has(a.id)) {
      return { ...a, sortOrder: orderMap.get(a.id) };
    }
    return a;
  });
  next.push({ ...grabbed, sortOrder: orderMap.get(grabbedId) });
  writeList(KEY_APIS, next);
  return { apis: listApis() };
}

// ============================================================
// 一键导出 / 一键导入
// ============================================================

/** 导出接口与目录（不包含请求记录） */
function exportData() {
  return {
    format: 'ai-cast-hub.http-tool',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders: listFolders(),
    apis: listApis(),
  };
}

/** 按父目录优先排序，保证导入时父目录先创建 */
function sortFoldersByParent(folders) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const visited = new Set();
  const result = [];
  const visit = (folder, stack) => {
    if (visited.has(folder.id)) return;
    if (stack.has(folder.id)) return; // 循环保护
    const parent = folder.parentId ? byId.get(folder.parentId) : null;
    if (parent && parent.id !== folder.id) {
      stack.add(folder.id);
      visit(parent, stack);
      stack.delete(folder.id);
      if (visited.has(folder.id)) return;
    }
    visited.add(folder.id);
    result.push(folder);
  };
  for (const folder of folders) visit(folder, new Set());
  return result;
}

/**
 * 导入接口与目录
 * 默认 merge：目录按「同级同名复用 / 否则新建」，接口按新 id 追加，重复接口（同目录同方法同 URL 同名）跳过。
 * mode = 'replace'：清空已有目录与接口后再导入。
 *
 * @param {object} payload 导出格式数据（也兼容直接传接口数组）
 * @param {{mode?:'merge'|'replace'}} [options]
 * @returns {{ok:true,foldersAdded:number,apisAdded:number,apisSkipped:number}|{error:string}}
 */
function importData(payload = {}, options = {}) {
  const source = Array.isArray(payload) ? { apis: payload, folders: [] } : payload || {};
  const rawFolders = Array.isArray(source.folders) ? source.folders : [];
  const rawApis = Array.isArray(source.apis) ? source.apis : [];
  if (!rawFolders.length && !rawApis.length) {
    return { error: '导入内容为空：未找到接口或目录数据' };
  }
  if (rawFolders.length > MAX_IMPORT_FOLDERS) {
    return { error: `目录数量超过导入上限（最多 ${MAX_IMPORT_FOLDERS} 个）` };
  }
  if (rawApis.length > MAX_IMPORT_APIS) {
    return { error: `接口数量超过导入上限（最多 ${MAX_IMPORT_APIS} 个）` };
  }

  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  let folders = mode === 'replace' ? [] : listFolders();
  let apis = mode === 'replace' ? [] : listApis();

  const now = new Date().toISOString();
  let foldersAdded = 0;
  let apisAdded = 0;
  let apisSkipped = 0;

  // ---- 目录：映射旧 id → 新 id ----
  const oldFolders = rawFolders
    .filter((f) => f && typeof f === 'object')
    .map((f, index) => ({
      id: typeof f.id === 'string' && f.id ? f.id : `__tmp_${index}`,
      name: trimText(f.name, FOLDER_NAME_MAX),
      parentId: typeof f.parentId === 'string' && f.parentId ? f.parentId : null,
    }))
    .filter((f) => f.name);

  // 同级同名目录索引：避免每个目录都线性扫描已有列表
  const folderIndex = new Map();
  const folderKey = (parentId, name) => `${parentId || ''}\u0000${String(name).toLowerCase()}`;
  for (const f of folders) {
    const key = folderKey(f.parentId || null, f.name || '');
    if (!folderIndex.has(key)) folderIndex.set(key, f);
  }

  const folderIdMap = new Map();
  for (const oldFolder of sortFoldersByParent(oldFolders)) {
    if (isDescendant(oldFolders, oldFolder.id, oldFolder.parentId)) continue;
    const mappedParent = oldFolder.parentId ? folderIdMap.get(oldFolder.parentId) || null : null;
    const key = folderKey(mappedParent, oldFolder.name);
    const existing = folderIndex.get(key);
    if (existing) {
      folderIdMap.set(oldFolder.id, existing.id);
      continue;
    }
    if (folderDepth(folders, mappedParent) >= FOLDER_DEPTH_MAX) continue;
    const created = {
      id: crypto.randomUUID(),
      name: oldFolder.name,
      parentId: mappedParent,
      sortOrder: normalizeSortOrder(oldFolder.sortOrder),
      createdAt: now,
      updatedAt: now,
    };
    folders.push(created);
    folderIndex.set(key, created);
    folderIdMap.set(oldFolder.id, created.id);
    foldersAdded += 1;
  }

  // ---- 接口：用 Set 做 O(1) 查重，并缓存目录 id 校验结果 ----
  const apiKey = (fid, method, url, name) => `${fid || ''}\u0000${method}\u0000${url}\u0000${name}`;
  const existingKeys = new Set(
    apis.map((a) => apiKey(a.folderId || null, a.method, a.url, a.name || ''))
  );
  const knownFolderIds = new Set(folders.map((f) => f.id));
  const createdApis = [];
  for (const raw of rawApis) {
    if (!raw || typeof raw !== 'object') continue;
    const url = (typeof raw.url === 'string' ? raw.url.trim() : '').slice(0, MAX_URL_CHARS);
    if (!url) {
      apisSkipped += 1;
      continue;
    }
    const method = normalizeMethod(raw.method);
    const name = trimText(raw.name, 120) || defaultName(method, url);
    let folderId = null;
    if (raw.folderId) {
      folderId = folderIdMap.get(raw.folderId)
        || (knownFolderIds.has(raw.folderId) ? raw.folderId : null);
    }
    const key = apiKey(folderId, method, url, name);
    if (existingKeys.has(key)) {
      apisSkipped += 1;
      continue;
    }
    existingKeys.add(key);
    const api = {
      id: crypto.randomUUID(),
      name,
      method,
      url,
      folderId,
      headers: normalizeHeaders(raw.headers),
      body: typeof raw.body === 'string' ? truncateBody(raw.body) : '',
      bodyMode: normalizeBodyMode(raw.bodyMode),
      queryParams: normalizePairs(raw.queryParams),
      cookies: normalizePairs(raw.cookies),
      formData: normalizeFormData(raw.formData),
      binaryName: typeof raw.binaryName === 'string' ? raw.binaryName.slice(0, 200) : '',
      responseExample: typeof raw.responseExample === 'string' ? truncateBody(raw.responseExample) : '',
      sortOrder: normalizeSortOrder(raw.sortOrder),
      timeoutSec: normalizeTimeoutSec(raw.timeoutSec),
      createdAt: now,
      updatedAt: now,
    };
    createdApis.push(api);
    apisAdded += 1;
  }
  apis = [...createdApis.reverse(), ...apis];

  writeList(KEY_FOLDERS, folders);
  writeList(KEY_APIS, apis);
  return { ok: true, foldersAdded, apisAdded, apisSkipped };
}

// ============================================================
// 请求记录（始终按时间倒序存储，读取即得倒序）
// ============================================================

/**
 * 请求记录列表
 * @param {{summary?: boolean}} [options] - summary=true 时省略体积较大的请求体/响应体（列表默认），详情走 getRecord
 */
function listRecords(options = {}) {
  const records = readList(KEY_RECORDS);
  if (!options.summary) return records;
  return records.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const { body, responseBody, ...rest } = r;
    return {
      ...rest,
      body: '',
      responseBody: '',
      hasBody: typeof body === 'string' && body.length > 0,
      hasResponseBody: typeof responseBody === 'string' && responseBody.length > 0,
    };
  });
}

/** 获取单条请求记录详情（含 body / responseBody） */
function getRecord(id) {
  const record = readList(KEY_RECORDS).find((r) => r && r.id === id);
  return record || null;
}

/** 追加一条请求记录 */
function addRecord(payload = {}) {
  const url = (typeof payload.url === 'string' ? payload.url.trim() : '').slice(0, MAX_URL_CHARS);
  if (!url) return { error: 'URL 不能为空' };

  const method = normalizeMethod(payload.method);
  const record = {
    id: crypto.randomUUID(),
    name:
      (typeof payload.name === 'string' && payload.name.trim()) || defaultName(method, url),
    method,
    url,
    headers: normalizeHeaders(payload.headers),
    body: typeof payload.body === 'string' ? truncateBody(payload.body) : '',
    timeoutSec: normalizeTimeoutSec(payload.timeoutSec),
    // 响应信息
    status: Number.isInteger(payload.status) ? payload.status : null,
    statusText: typeof payload.statusText === 'string' ? payload.statusText : '',
    duration: Number.isFinite(Number(payload.duration)) ? Number(payload.duration) : 0,
    responseHeaders: normalizeHeaders(payload.responseHeaders),
    responseBody: truncateBody(payload.responseBody),
    error: typeof payload.error === 'string' && payload.error ? payload.error.slice(0, 2000) : null,
    createdAt: new Date().toISOString(),
  };

  const records = listRecords();
  records.unshift(record);
  writeList(KEY_RECORDS, records.slice(0, RECORD_LIMIT));
  return { record };
}

function deleteRecord(id) {
  const records = listRecords();
  const next = records.filter((r) => r.id !== id);
  if (next.length === records.length) return { error: '记录不存在' };
  writeList(KEY_RECORDS, next);
  return { ok: true };
}

function clearRecords() {
  writeList(KEY_RECORDS, []);
  return { ok: true };
}

module.exports = {
  KEY_APIS,
  KEY_FOLDERS,
  KEY_RECORDS,
  METHODS,
  RECORD_LIMIT,
  FOLDER_NAME_MAX,
  FOLDER_DEPTH_MAX,
  listFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  listApis,
  saveApi,
  deleteApi,
  copyApi,
  moveApi,
  reorderFolder,
  reorderApi,
  exportData,
  importData,
  listRecords,
  getRecord,
  addRecord,
  deleteRecord,
  clearRecords,
};
