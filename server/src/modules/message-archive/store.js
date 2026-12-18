/**
 * 消息留存 — 数据存储
 *
 * 会话、消息、文件元数据存 dataStore（内存 + 防抖落盘）；
 * 文件本体写 server/data/message-archive/<uuid>，避免撑大 store.json。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dataStore } = require('../../config/database');
const { ownerDataDir } = require('../../utils/ownerPaths');

const KEY_CONV = 'messageArchive.conversations';
const KEY_MSG = 'messageArchive.messages';
const KEY_FILE = 'messageArchive.files';

const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'message-archive');

/** 当前数据归属的文件目录（登录用户各自独立；无归属时为原始目录） */
function dataDir() {
  return ownerDataDir(DATA_DIR)
}

/** 单文件上限 10GB（流式上传接口；base64 接口仍受全局 JSON 体积限制） */
const FILE_LIMIT = 10 * 1024 * 1024 * 1024;
const FILE_LIMIT_LABEL = '10GB';
/** 会话默认标题最大长度（超出截断并加省略号） */
const TITLE_MAX_LENGTH = 30
/** 容量上限：避免内存/文件元数据无界增长 */
const MAX_CONVERSATIONS = 1000
const MAX_MESSAGES_PER_CONVERSATION = 5000
const MAX_FILES = 10000;

function read(key) {
  const value = dataStore.get(key);
  return Array.isArray(value) ? value : [];
}
function write(key, list) {
  dataStore.set(key, list);
}
/** 每个列表数组的最大 id 缓存（WeakMap）：避免每次新增都全表扫描 O(n²) */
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
function ensureDir() {
  if (!fs.existsSync(dataDir())) fs.mkdirSync(dataDir(), { recursive: true });
}

function publicConv(c) {
  return { id: c.id, title: c.title, createdAt: c.created_at, updatedAt: c.updated_at };
}
function buildFileMap() {
  const map = new Map();
  for (const f of read(KEY_FILE)) map.set(String(f.id), f);
  return map;
}
function publicMessage(m, fileMap = null) {
  const file = m.file_id
    ? (fileMap ? fileMap.get(String(m.file_id)) : read(KEY_FILE).find((f) => String(f.id) === String(m.file_id)))
    : null;
  return {
    id: m.id,
    conversationId: m.conversation_id,
    type: m.type,
    content: m.content || '',
    fileId: m.file_id || null,
    fileName: file?.file_name || null,
    fileMimeType: file?.mime_type || null,
    fileSize: typeof file?.size === 'number' ? file.size : null,
    fileCleared: m.type === 'file' ? (!file || !!file.cleared_at) : false,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    editedAt: m.edited_at || null,
  };
}
function publicFile(f) {
  return {
    id: f.id,
    name: f.file_name,
    mimeType: f.mime_type,
    size: f.size,
    conversationId: f.conversation_id ?? null,
    createdAt: f.created_at,
    clearedAt: f.cleared_at || null,
  };
}

// ---- 会话 ----
function listConversations() {
  return read(KEY_CONV).slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).map(publicConv);
}
function createConversation(title = '') {
  const list = read(KEY_CONV);
  if (list.length >= MAX_CONVERSATIONS) return null;
  const now = new Date().toISOString();
  const conv = { id: nextId(list), title: String(title || '').trim().slice(0, 80) || '新会话', created_at: now, updated_at: now };
  list.unshift(conv);
  write(KEY_CONV, list);
  return publicConv(conv);
}
function deleteConversation(id) {
  const convs = read(KEY_CONV);
  const next = convs.filter((c) => Number(c.id) !== Number(id));
  if (next.length === convs.length) return null;
  write(KEY_CONV, next);
  const messages = read(KEY_MSG).filter((m) => Number(m.conversation_id) !== Number(id));
  write(KEY_MSG, messages);
  // 同步清理该会话关联的文件元数据与磁盘文件，避免孤儿大文件占盘
  try {
    const files = read(KEY_FILE);
    const keep = [];
    let changed = false;
    for (const f of files) {
      if (Number(f.conversation_id) === Number(id)) {
        try { fs.unlinkSync(path.join(dataDir(), String(f.id))); } catch (_) {}
        changed = true;
      } else {
        keep.push(f);
      }
    }
    if (changed) write(KEY_FILE, keep);
  } catch (_) {}
  return true;
}
/** 修改会话名称 */
function updateConversation(id, title) {
  const list = read(KEY_CONV);
  const conv = list.find((c) => Number(c.id) === Number(id));
  if (!conv) return null;
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return { error: '会话名称不能为空' };
  conv.title = name;
  conv.updated_at = new Date().toISOString();
  write(KEY_CONV, list);
  return publicConv(conv);
}
/** 默认标题（尚未根据首条消息生成标题）：空 / 新会话 / 会话 N */
function isDefaultTitle(title) {
  const t = String(title || '').trim();
  return !t || t === '新会话' || /^会话\s*\d+$/.test(t);
}

function normalizeTitleText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/** 根据首条消息生成会话标题（文字取内容，文件取文件名） */
function buildTitleFromMessage(msg) {
  let raw = '';
  if (msg.type === 'file') {
    const file = msg.file_id ? read(KEY_FILE).find((f) => String(f.id) === String(msg.file_id)) : null;
    raw = file?.file_name ? `文件：${file.file_name}` : (msg.content || '文件');
  } else {
    raw = msg.content || '';
  }
  const clean = normalizeTitleText(raw);
  if (!clean) return '';
  return clean.length > TITLE_MAX_LENGTH ? `${clean.slice(0, TITLE_MAX_LENGTH)}…` : clean;
}

function touchConversation(id) {
  const list = read(KEY_CONV);
  const conv = list.find((c) => Number(c.id) === Number(id));
  if (conv) {
    conv.updated_at = new Date().toISOString();
    write(KEY_CONV, list);
  }
}

// ---- 消息 ----
function listMessages(conversationId) {
  const fileMap = buildFileMap();
  return read(KEY_MSG)
    .filter((m) => Number(m.conversation_id) === Number(conversationId))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((m) => publicMessage(m, fileMap));
}
function createMessage(conversationId, { type = 'text', content = '', fileId = null } = {}) {
  // 会话必须存在，避免写入孤儿消息
  if (!read(KEY_CONV).some((c) => Number(c.id) === Number(conversationId))) return null;
  const list = read(KEY_MSG);
  const now = new Date().toISOString();
  const msg = {
    id: nextId(list),
    conversation_id: Number(conversationId),
    type: type === 'file' ? 'file' : 'text',
    content: String(content || '').slice(0, 20000),
    file_id: fileId || null,
    created_at: now,
    updated_at: now,
  };
  // 单次遍历统计会话已有消息（首条判断 + 超限裁剪），避免多次 filter 的 O(n²) 开销
  const cid = Number(conversationId);
  let existingCount = 0;
  for (const m of list) {
    if (Number(m.conversation_id) === cid) existingCount += 1;
  }
  const isFirstMessage = existingCount === 0;

  list.push(msg);
  // 同一会话保留上限条消息，防止数据无限膨胀（单次过滤保留最新 MAX 条）
  if (existingCount + 1 > MAX_MESSAGES_PER_CONVERSATION) {
    let toDrop = existingCount + 1 - MAX_MESSAGES_PER_CONVERSATION;
    const nextList = [];
    for (const m of list) {
      if (toDrop > 0 && Number(m.conversation_id) === cid) {
        toDrop -= 1;
        continue;
      }
      nextList.push(m);
    }
    list.length = 0;
    list.push(...nextList);
  }
  write(KEY_MSG, list);

  // 会话首条消息：若标题仍为默认值，则用首条消息内容作为会话标题
  try {
    if (isFirstMessage) {
      const convs = read(KEY_CONV);
      const conv = convs.find((c) => Number(c.id) === cid);
      if (conv && isDefaultTitle(conv.title)) {
        const title = buildTitleFromMessage(msg);
        if (title) {
          conv.title = title;
          write(KEY_CONV, convs);
        }
      }
    }
  } catch (_) {
    /* 标题生成失败不影响消息保存 */
  }

  touchConversation(conversationId);
  return publicMessage(msg, buildFileMap());
}
function updateMessage(id, content) {
  const list = read(KEY_MSG);
  const msg = list.find((m) => Number(m.id) === Number(id));
  if (!msg) return null;
  msg.content = String(content || '').slice(0, 20000);
  msg.updated_at = new Date().toISOString();
  msg.edited_at = msg.updated_at;
  write(KEY_MSG, list);
  return publicMessage(msg);
}
function deleteMessage(id) {
  const list = read(KEY_MSG);
  const removed = list.find((m) => Number(m.id) === Number(id));
  const next = list.filter((m) => Number(m.id) !== Number(id));
  if (next.length === list.length) return null;
  write(KEY_MSG, next);
  // 删除文件消息时，如果已无其它消息引用该文件，同步清理磁盘文件与元数据
  if (removed && removed.type === 'file' && removed.file_id) {
    const stillUsed = next.some((m) => m.type === 'file' && String(m.file_id) === String(removed.file_id));
    if (!stillUsed) {
      try { fs.unlinkSync(path.join(dataDir(), String(removed.file_id))); } catch (_) {}
      const files = read(KEY_FILE);
      const keep = files.filter((f) => String(f.id) !== String(removed.file_id));
      if (keep.length !== files.length) write(KEY_FILE, keep);
    }
  }
  return true;
}

// ---- 文件 ----
function saveFile({ name, mimeType, base64, conversationId = null }) {
  const fileName = String(name || '未命名文件').slice(0, 200);
  const buffer = Buffer.from(String(base64 || ''), 'base64');
  if (!buffer.length) return { error: '文件内容为空' };
  if (buffer.length > FILE_LIMIT) return { error: `文件不能超过 ${FILE_LIMIT_LABEL}` };

  ensureDir();
  const id = crypto.randomUUID();
  const rec = {
    id,
    file_name: fileName,
    mime_type: String(mimeType || 'application/octet-stream').slice(0, 120),
    size: buffer.length,
    conversation_id: conversationId != null && conversationId !== '' ? Number(conversationId) : null,
    created_at: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(dataDir(), id), buffer);
  const committed = commitFileRecord(rec);
  if (!committed) {
    try { fs.unlinkSync(path.join(dataDir(), id)); } catch (_) {}
    return { error: `文件数量已达上限（${MAX_FILES} 个），请先清除旧文件` };
  }
  return { file: committed };
}

function commitFileRecord(record) {
  const list = read(KEY_FILE);
  if (list.filter((f) => !f.cleared_at).length >= MAX_FILES) return null;
  list.push(record);
  write(KEY_FILE, list);
  return publicFile(record);
}

/** 流式上传：先确定记录与目标文件路径，写完后调用 commitUpload */
function openUploadStream({ name, mimeType, conversationId = null } = {}) {
  ensureDir();
  const record = {
    id: crypto.randomUUID(),
    file_name: String(name || '未命名文件').slice(0, 200),
    mime_type: String(mimeType || 'application/octet-stream').slice(0, 120),
    size: 0,
    conversation_id: conversationId != null && conversationId !== '' && Number.isFinite(Number(conversationId))
      ? Number(conversationId)
      : null,
    created_at: new Date().toISOString(),
  };
  return { record, filePath: path.join(dataDir(), record.id) };
}

/** 提交流式上传：写入文件索引，空文件视为失败并清理 */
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
  const committed = commitFileRecord(record);
  if (!committed) {
    discardUpload(record);
    return { error: `文件数量已达上限（${MAX_FILES} 个），请先清除旧文件` };
  }
  return { file: committed };
}

/** 清理未完成 / 失败的上传文件 */
function discardUpload(record) {
  try {
    fs.unlinkSync(path.join(dataDir(), record.id));
  } catch (_) {
    /* 已不存在则忽略 */
  }
}
/** 文件列表：传 conversationId 时只返回该会话关联的文件；已清除文件不展示 */
function listFiles(conversationId) {
  let rows = read(KEY_FILE).filter((f) => !f.cleared_at);
  if (conversationId != null && conversationId !== '') {
    rows = rows.filter((f) => Number(f.conversation_id) === Number(conversationId));
  }
  return rows.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(publicFile);
}
/**
 * 清除文件：删除磁盘文件并将文件记录标记 cleared_at（保留元数据供消息显示「已清除」），
 * 文件列表不再返回已清除文件；对应文件消息通过 publicMessage.fileCleared 体现。
 */
function clearFiles(ids = []) {
  const wanted = new Set((Array.isArray(ids) ? ids : [ids]).map((id) => String(id || '')).filter(Boolean));
  const list = read(KEY_FILE);
  const clearedIds = [];
  for (const f of list) {
    if (!wanted.has(String(f.id)) || f.cleared_at) continue;
    try {
      const filePath = path.join(dataDir(), f.id);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (_) {
      /* 磁盘文件已不存在时仍标记为已清除 */
    }
    f.cleared_at = new Date().toISOString();
    clearedIds.push(String(f.id));
  }
  if (clearedIds.length) write(KEY_FILE, list);
  return { cleared: clearedIds.length, ids: clearedIds };
}
function findFile(id) {
  return read(KEY_FILE).find((f) => f.id === String(id)) || null;
}
function getFilePath(id) {
  ensureDir();
  const candidate = path.join(dataDir(), path.basename(String(id)));
  return fs.existsSync(candidate) ? candidate : null;
}

/** 清理没有元数据记录的残留上传文件（进程崩溃/中断上传遗留），按 mtime 超时清理 */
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

function cleanupOrphanFiles(maxAgeMs = 6 * 60 * 60 * 1000) {
  let removed = 0;
  try {
    if (!fs.existsSync(dataDir())) return 0;
    const known = new Set(read(KEY_FILE).map((f) => String(f.id)));
    const now = Date.now();
    for (const name of fs.readdirSync(dataDir())) {
      if (known.has(name)) continue;
      const fp = path.join(dataDir(), name);
      try {
        const st = fs.statSync(fp);
        if (st.isFile() && now - st.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fp);
          removed += 1;
        }
      } catch (_) {}
    }
    // 已清除但仍残留的磁盘文件
    for (const f of read(KEY_FILE)) {
      if (!f.cleared_at) continue;
      try {
        const fp = path.join(dataDir(), String(f.id));
        if (fs.existsSync(fp)) { fs.unlinkSync(fp); removed += 1; }
      } catch (_) {}
    }
  } catch (_) {}
  return removed;
}

module.exports = {
  adoptLegacyFiles,
  listConversations, createConversation, deleteConversation, updateConversation,
  listMessages, createMessage, updateMessage, deleteMessage,
  saveFile, listFiles, findFile, getFilePath, publicFile,
  openUploadStream, commitUpload, discardUpload, clearFiles, cleanupOrphanFiles,
  isDefaultTitle, buildTitleFromMessage,
  FILE_LIMIT, FILE_LIMIT_LABEL,
};
