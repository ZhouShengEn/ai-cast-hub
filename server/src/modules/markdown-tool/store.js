/**
 * Markdown 在线工具 — 数据存储
 *
 * 文件与目录全局共享一份，复用 config/database 的 dataStore（内存 + 500ms 防抖落盘）。
 * 目录为多层级树；文件归属目录（根目录 folderId=null）；支持拖拽排序。
 */

const crypto = require('crypto');
const { dataStore } = require('../../config/database');

const KEY_FILES = 'markdownTool.files';
const KEY_FOLDERS = 'markdownTool.folders';

const TITLE_MAX = 120;
const CONTENT_MAX = 1024 * 1024;
const FOLDER_DEPTH_MAX = 8
/** 全局文档配额：限制文件数与内容总量，避免 store.json 无限膨胀 */
const MAX_FILES = 1000
const MAX_TOTAL_CONTENT = 20 * 1024 * 1024;

function readFiles() {
  const value = dataStore.get(KEY_FILES);
  return Array.isArray(value) ? value : [];
}
function writeFiles(list) { dataStore.set(KEY_FILES, list); }
function readFolders() {
  const value = dataStore.get(KEY_FOLDERS);
  return Array.isArray(value) ? value : [];
}
function writeFolders(list) { dataStore.set(KEY_FOLDERS, list); }

function normalizedTitle(raw, fallback = '') {
  return String(raw ?? '').trim().slice(0, TITLE_MAX) || fallback;
}
function normalizedContent(raw) { return String(raw ?? '').slice(0, CONTENT_MAX); }

function publicFile(file, includeContent = true) {
  const base = {
    id: file.id,
    title: file.title,
    folderId: file.folder_id || null,
    sortOrder: Number(file.sort_order) || 0,
    createdAt: file.created_at,
    updatedAt: file.updated_at,
    size: (file.content || '').length,
  };
  if (includeContent) base.content = file.content;
  return base;
}
function publicFolder(folder) {
  return {
    id: folder.id,
    name: folder.name,
    parentId: folder.parent_id || null,
    sortOrder: Number(folder.sort_order) || 0,
    createdAt: folder.created_at,
    updatedAt: folder.updated_at || folder.created_at,
  };
}

function listFiles() {
  return readFiles()
    .slice()
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
      || String(b.updated_at).localeCompare(String(a.updated_at)))
    .map((f) => publicFile(f, false));
}
function getFile(id) {
  const file = findFile(id);
  return file ? publicFile(file, true) : null;
}
function listFolders() {
  return readFolders()
    .slice()
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
    .map(publicFolder);
}
function findFile(id) { return readFiles().find((f) => f.id === String(id)) || null; }
function findFolder(id) { return readFolders().find((f) => f.id === String(id)) || null; }

function folderDepth(id) {
  let depth = 0;
  let current = findFolder(id);
  const guard = new Set();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    depth += 1;
    current = current.parent_id ? findFolder(current.parent_id) : null;
  }
  return depth;
}
function isDescendant(folderId, ancestorId) {
  let current = findFolder(folderId);
  const guard = new Set();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    if (String(current.id) === String(ancestorId)) return true;
    current = current.parent_id ? findFolder(current.parent_id) : null;
  }
  return false;
}

function createFile(input = {}) {
  const title = normalizedTitle(input.title);
  if (!title) return { error: '文件标题不能为空' };
  const folderId = input.folderId || null;
  if (folderId && !findFolder(folderId)) return { error: '目标目录不存在' };
  if (readFiles().length >= MAX_FILES) return { error: `文档数量已达上限（${MAX_FILES} 个），请先删除旧文档` }
  const totalContent = readFiles().reduce((sum, f) => sum + (f.content || '').length, 0)
  if (totalContent + normalizedContent(input.content).length > MAX_TOTAL_CONTENT) {
    return { error: '文档内容总量已达上限，请清理部分文档后重试' }
  }
  const now = new Date().toISOString();
  const files = readFiles();
  const file = {
    id: crypto.randomUUID(),
    title,
    content: normalizedContent(input.content),
    folder_id: folderId,
    sort_order: files.filter((f) => (f.folder_id || null) === folderId).length,
    created_at: now,
    updated_at: now,
  };
  writeFiles([...files, file]);
  return { file: publicFile(file) };
}

function updateFile(id, input = {}) {
  const files = readFiles();
  const index = files.findIndex((f) => f.id === String(id));
  if (index === -1) return { error: '文件不存在' };
  const next = { ...files[index] };
  if (typeof input.title !== 'undefined') {
    const title = normalizedTitle(input.title);
    if (!title) return { error: '文件标题不能为空' };
    next.title = title;
  }
  if (typeof input.content !== 'undefined') {
    const newContent = normalizedContent(input.content);
    const totalContent = files.reduce((sum, f) => sum + (f.id === next.id ? 0 : (f.content || '').length), 0) + newContent.length;
    if (totalContent > MAX_TOTAL_CONTENT) return { error: '文档内容总量已达上限，请清理部分文档后重试' };
    next.content = newContent;
  }
  if (typeof input.folderId !== 'undefined') {
    const folderId = input.folderId || null;
    if (folderId && !findFolder(folderId)) return { error: '目标目录不存在' };
    next.folder_id = folderId;
  }
  next.updated_at = new Date().toISOString();
  files[index] = next;
  writeFiles(files);
  return { file: publicFile(next) };
}

function deleteFile(id) {
  const files = readFiles();
  const next = files.filter((f) => f.id !== String(id));
  if (next.length === files.length) return { error: '文件不存在' };
  writeFiles(next);
  return { ok: true };
}

function createFolder(input = {}) {
  const name = normalizedTitle(input.name);
  if (!name) return { error: '目录名称不能为空' };
  const parentId = input.parentId || null;
  if (parentId && !findFolder(parentId)) return { error: '父目录不存在' };
  if (parentId && folderDepth(parentId) >= FOLDER_DEPTH_MAX) return { error: '目录层级不能超过 8 层' };
  const folders = readFolders();
  const now = new Date().toISOString();
  const folder = {
    id: crypto.randomUUID(),
    name,
    parent_id: parentId,
    sort_order: folders.filter((f) => (f.parent_id || null) === parentId).length,
    created_at: now,
    updated_at: now,
  };
  writeFolders([...folders, folder]);
  return { folder: publicFolder(folder) };
}

function updateFolder(id, input = {}) {
  const folders = readFolders();
  const index = folders.findIndex((f) => f.id === String(id));
  if (index === -1) return { error: '目录不存在' };
  const next = { ...folders[index] };
  if (typeof input.name !== 'undefined') {
    const name = normalizedTitle(input.name);
    if (!name) return { error: '目录名称不能为空' };
    next.name = name;
  }
  if (typeof input.parentId !== 'undefined') {
    const parentId = input.parentId || null;
    if (parentId === String(id) || isDescendant(parentId, id)) return { error: '不能把目录移动到自身或其子目录下' };
    if (parentId && !findFolder(parentId)) return { error: '父目录不存在' };
    next.parent_id = parentId;
  }
  next.updated_at = new Date().toISOString();
  folders[index] = next;
  writeFolders(folders);
  return { folder: publicFolder(next) };
}

function deleteFolder(id) {
  const folders = readFolders();
  const target = findFolder(id);
  if (!target) return { error: '目录不存在' };
  const parentId = target.parent_id || null;
  // 子目录上移到被删除目录的父级，文件也回到父级，避免孤儿数据
  const nextFolders = folders
    .filter((f) => f.id !== String(id))
    .map((f) => (f.parent_id === String(id) ? { ...f, parent_id: parentId } : f));
  const files = readFiles().map((f) => (f.folder_id === String(id) ? { ...f, folder_id: parentId } : f));
  writeFolders(nextFolders);
  writeFiles(files);
  return { ok: true };
}

/** 按给定 id 顺序重排同层文件 / 目录 */
function reorder(kind, orderedIds) {
  if (!Array.isArray(orderedIds)) return { error: '排序参数无效' };
  const key = kind === 'folder' ? KEY_FOLDERS : KEY_FILES;
  const list = kind === 'folder' ? readFolders() : readFiles();
  const indexById = new Map(orderedIds.map((id, i) => [String(id), i]));
  const next = list.map((item) => ({
    ...item,
    sort_order: indexById.has(String(item.id)) ? indexById.get(String(item.id)) : Number(item.sort_order) || 0,
  }));
  dataStore.set(key, next);
  return { ok: true };
}

/**
 * 目录与文档同层混排：按传入的显式 sortOrder 同时写两类集合，
 * 保证跨类型共享同一排序序号（拖到目录下方不会跳回最上、目录也不会沉底）。
 * entries: [{ kind: 'folder'|'file', id, sortOrder }]
 */
function reorderMixed(entries) {
  if (!Array.isArray(entries)) return { error: '排序参数无效' };
  const maps = { folder: new Map(), file: new Map() };
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const kind = entry.kind === 'folder' ? 'folder' : 'file';
    const id = String(entry.id ?? '');
    const order = Number(entry.sortOrder);
    if (!id || !Number.isFinite(order)) continue;
    maps[kind].set(id, order);
  }
  for (const kind of ['folder', 'file']) {
    const orders = maps[kind];
    if (!orders.size) continue;
    const list = kind === 'folder' ? readFolders() : readFiles();
    const next = list.map((item) => ({
      ...item,
      sort_order: orders.has(String(item.id)) ? orders.get(String(item.id)) : Number(item.sort_order) || 0,
    }));
    dataStore.set(kind === 'folder' ? KEY_FOLDERS : KEY_FILES, next);
  }
  return { ok: true };
}

module.exports = {
  listFiles, listFolders, findFile, getFile, findFolder,
  createFile, updateFile, deleteFile,
  createFolder, updateFolder, deleteFolder,
  reorder, reorderMixed,
};
