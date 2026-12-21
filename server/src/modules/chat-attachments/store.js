/**
 * AI 对话附件 — 数据存储
 *
 * 单文件上限 50MB，文件本体写 server/data/chat-attachments/<uuid>，
 * 元数据存 dataStore（chat.attachments）保证服务端重启后可继续下载。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dataStore } = require('../../config/database');
const { ownerDataDir, cleanupOwnerDir } = require('../../utils/ownerPaths');

const KEY_ATT = 'chat.attachments';
const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'chat-attachments');

/** 当前数据归属的文件目录（登录用户各自独立；无归属时为原始目录） */
function dataDir() {
  return ownerDataDir(DATA_DIR)
}

const ATTACHMENT_LIMIT = 50 * 1024 * 1024;
const ATTACHMENT_LIMIT_LABEL = '50MB';

function ensureDir() {
  if (!fs.existsSync(dataDir())) fs.mkdirSync(dataDir(), { recursive: true });
}

function readAll() {
  const value = dataStore.get(KEY_ATT);
  return Array.isArray(value) ? value : [];
}

function publicAttachment(a) {
  return {
    id: a.id,
    name: a.file_name,
    mimeType: a.mime_type,
    size: a.size,
    url: `/api/v1/chat/attachments/${a.id}`,
    createdAt: a.created_at,
  };
}

/** 流式上传：先确定记录与落盘路径，写完后 commitUpload */
function openUploadStream({ name, mimeType } = {}) {
  ensureDir();
  const record = {
    id: crypto.randomUUID(),
    file_name: String(name || '未命名文件').slice(0, 200),
    mime_type: String(mimeType || 'application/octet-stream').slice(0, 120),
    size: 0,
    created_at: new Date().toISOString(),
  };
  return { record, filePath: path.join(dataDir(), record.id) };
}

function discardUpload(record) {
  try {
    fs.unlinkSync(path.join(dataDir(), record.id));
  } catch (_) {
    /* 已不存在则忽略 */
  }
}

function commitUpload(record) {
  const filePath = path.join(dataDir(), record.id);
  let size = 0;
  try {
    size = fs.statSync(filePath).size;
  } catch (_) {
    return { error: '文件写入失败' };
  }
  if (!size) {
    discardUpload(record);
    return { error: '文件内容为空' };
  }
  record.size = size;
  const list = readAll();
  list.push(record);
  dataStore.set(KEY_ATT, list);
  return { attachment: publicAttachment(record) };
}

function findAttachment(id) {
  return readAll().find((a) => String(a.id) === String(id)) || null;
}

function getFilePath(id) {
  ensureDir();
  const candidate = path.join(dataDir(), path.basename(String(id)));
  return fs.existsSync(candidate) ? candidate : null;
}

/** 删除附件（磁盘文件 + 元数据），返回是否命中 */
function removeAttachment(id) {
  const key = String(id || '');
  if (!key) return false;
  const list = readAll();
  const idx = list.findIndex((a) => String(a.id) === key);
  try {
    fs.unlinkSync(path.join(dataDir(), key));
  } catch (_) {
    /* 文件已不存在时仍然清理元数据 */
  }
  if (idx === -1) return false;
  list.splice(idx, 1);
  dataStore.set(KEY_ATT, list);
  return true;
}

/**
 * 清理孤儿附件：超过 maxAgeMs 的元数据/文件统一删除（未发送、发送失败或异常中断遗留）。
 * 清理磁盘上无元数据记录的半成品文件时同样按 mtime 判断，避免误删进行中的上传。
 * @param {number} [maxAgeMs=6*60*60*1000]
 * @returns {{removed:number, files:number}}
 */
/**
 * 把升级前直接放在基础目录中的文件迁入当前归属的目录（仅由历史数据继承流程调用）。
 * 必须在数据归属上下文内执行。
 */
function adoptLegacyFiles() {
  const target = dataDir()
  if (target === DATA_DIR) return 0
  if (!fs.existsSync(DATA_DIR)) return 0
  fs.mkdirSync(target, { recursive: true })
  let moved = 0
  for (const name of fs.readdirSync(DATA_DIR)) {
    const src = path.join(DATA_DIR, name)
    let st = null
    try { st = fs.statSync(src) } catch (_) { continue }
    if (!st.isFile()) continue
    try {
      fs.renameSync(src, path.join(target, name))
      moved += 1
    } catch (_) {}
  }
  return moved
}

function cleanupOrphans(maxAgeMs = 6 * 60 * 60 * 1000) {
  const now = Date.now();
  const list = readAll();
  const keep = [];
  let removed = 0;
  for (const a of list) {
    const t = Date.parse(a.created_at || '') || 0;
    if (t && now - t > maxAgeMs) {
      try { fs.unlinkSync(path.join(dataDir(), String(a.id))); } catch (_) {}
      removed += 1;
    } else {
      keep.push(a);
    }
  }
  if (removed) dataStore.set(KEY_ATT, keep);
  let files = 0;
  try {
    const ids = new Set(keep.map((a) => String(a.id)));
    for (const name of fs.readdirSync(dataDir())) {
      if (ids.has(name)) continue;
      const fp = path.join(dataDir(), name);
      try {
        const st = fs.statSync(fp);
        if (st.isFile() && now - st.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fp);
          files += 1;
        }
      } catch (_) {}
    }
  } catch (_) {}
  return { removed, files };
}

/** 清理指定账号归属下的全部附件文件（删除账号时调用） */
function cleanupOwnerFiles(owner) {
  return cleanupOwnerDir(DATA_DIR, owner)
}

module.exports = {
  adoptLegacyFiles,
  cleanupOwnerFiles,
  ATTACHMENT_LIMIT,
  ATTACHMENT_LIMIT_LABEL,
  openUploadStream,
  commitUpload,
  discardUpload,
  findAttachment,
  getFilePath,
  publicAttachment,
  removeAttachment,
  cleanupOrphans,
};
