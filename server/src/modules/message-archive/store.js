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

const KEY_CONV = 'messageArchive.conversations';
const KEY_MSG = 'messageArchive.messages';
const KEY_FILE = 'messageArchive.files';

const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'message-archive');

/** 单文件上限 10GB（流式上传接口；base64 接口仍受全局 JSON 体积限制） */
const FILE_LIMIT = 10 * 1024 * 1024 * 1024;
const FILE_LIMIT_LABEL = '10GB';
/** 会话默认标题最大长度（超出截断并加省略号） */
const TITLE_MAX_LENGTH = 30;

function read(key) {
  const value = dataStore.get(key);
  return Array.isArray(value) ? value : [];
}
function write(key, list) {
  dataStore.set(key, list);
}
function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0) + 1;
}
function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function publicConv(c) {
  return { id: c.id, title: c.title, createdAt: c.created_at, updatedAt: c.updated_at };
}
function publicMessage(m) {
  const file = m.file_id ? read(KEY_FILE).find((f) => String(f.id) === String(m.file_id)) : null;
  return {
    id: m.id,
    conversationId: m.conversation_id,
    type: m.type,
    content: m.content || '',
    fileId: m.file_id || null,
    fileName: file?.file_name || null,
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
  return read(KEY_MSG)
    .filter((m) => Number(m.conversation_id) === Number(conversationId))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map(publicMessage);
}
function createMessage(conversationId, { type = 'text', content = '', fileId = null } = {}) {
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
  list.push(msg);
  write(KEY_MSG, list);

  // 会话首条消息：若标题仍为默认值，则用首条消息内容作为会话标题
  try {
    const isFirstMessage = list.filter((m) => Number(m.conversation_id) === Number(conversationId)).length === 1;
    if (isFirstMessage) {
      const convs = read(KEY_CONV);
      const conv = convs.find((c) => Number(c.id) === Number(conversationId));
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
  return publicMessage(msg);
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
  const next = list.filter((m) => Number(m.id) !== Number(id));
  if (next.length === list.length) return null;
  write(KEY_MSG, next);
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
  fs.writeFileSync(path.join(DATA_DIR, id), buffer);
  return { file: commitFileRecord({
    id,
    file_name: fileName,
    mime_type: String(mimeType || 'application/octet-stream').slice(0, 120),
    size: buffer.length,
    conversation_id: conversationId != null && conversationId !== '' ? Number(conversationId) : null,
    created_at: new Date().toISOString(),
  }) };
}

function commitFileRecord(record) {
  const list = read(KEY_FILE);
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
  return { record, filePath: path.join(DATA_DIR, record.id) };
}

/** 提交流式上传：写入文件索引，空文件视为失败并清理 */
function commitUpload(record) {
  const filePath = path.join(DATA_DIR, record.id);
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
  return { file: commitFileRecord(record) };
}

/** 清理未完成 / 失败的上传文件 */
function discardUpload(record) {
  try {
    fs.unlinkSync(path.join(DATA_DIR, record.id));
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
      const filePath = path.join(DATA_DIR, f.id);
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
  const candidate = path.join(DATA_DIR, path.basename(String(id)));
  return fs.existsSync(candidate) ? candidate : null;
}

module.exports = {
  listConversations, createConversation, deleteConversation, updateConversation,
  listMessages, createMessage, updateMessage, deleteMessage,
  saveFile, listFiles, findFile, getFilePath, publicFile,
  openUploadStream, commitUpload, discardUpload, clearFiles,
  isDefaultTitle, buildTitleFromMessage,
  FILE_LIMIT, FILE_LIMIT_LABEL,
};
