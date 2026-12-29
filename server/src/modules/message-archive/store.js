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
const { ownerDataDir, cleanupOwnerDir } = require('../../utils/ownerPaths');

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
  return {
    id: c.id,
    title: c.title,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    pinned: c.pinned === true,
    sortOrder: Number.isFinite(c.sort_order) ? c.sort_order : 0,
  };
}
function buildFileMap() {
  const map = new Map();
  for (const f of read(KEY_FILE)) map.set(String(f.id), f);
  return map;
}
/** 消息引用的文件 id 列表（兼容旧消息的单个 file_id） */
function messageFileIds(m) {
  if (Array.isArray(m?.file_ids)) {
    const ids = m.file_ids.map((id) => String(id || '')).filter(Boolean);
    return ids.length ? [...new Set(ids)] : (m.file_id ? [String(m.file_id)] : []);
  }
  return m?.file_id ? [String(m.file_id)] : [];
}
function fileSummary(id, file) {
  return {
    id,
    fileName: file?.file_name || null,
    mimeType: file?.mime_type || null,
    size: typeof file?.size === 'number' ? file.size : null,
    cleared: !file || !!file.cleared_at,
  };
}
function publicMessage(m, fileMap = null) {
  const map = fileMap || buildFileMap();
  const ids = messageFileIds(m);
  const files = ids.map((id) => fileSummary(id, map.get(id)));
  return {
    id: m.id,
    conversationId: m.conversation_id,
    type: m.type,
    content: m.content || '',
    fileId: m.file_id || null,
    fileIds: ids,
    files,
    // 兼容旧前端的单文件字段
    fileName: files[0]?.fileName || null,
    fileMimeType: files[0]?.mimeType || null,
    fileSize: files[0]?.size ?? null,
    // 消息内的文件全部被清除才视为「已清除」
    fileCleared: m.type === 'file' || m.type === 'mixed' ? files.every((f) => f.cleared) : false,
    quote: m.quote ? { ...m.quote } : null,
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
  const list = read(KEY_CONV).slice();
  const hasOrder = list.some((c) => Number.isFinite(c.sort_order));
  return list.sort((a, b) => {
    // 置顶会话永远在最前
    const pa = a.pinned === true ? 1 : 0;
    const pb = b.pinned === true ? 1 : 0;
    if (pa !== pb) return pb - pa;
    // 手动拖拽过顺序后按 sort_order 升序，否则保持原有按更新时间倒序
    if (hasOrder) {
      const oa = Number.isFinite(a.sort_order) ? a.sort_order : 999999;
      const ob = Number.isFinite(b.sort_order) ? b.sort_order : 999999;
      if (oa !== ob) return oa - ob;
    }
    return String(b.updated_at).localeCompare(String(a.updated_at));
  }).map(publicConv);
}
function createConversation(title = '') {
  const list = read(KEY_CONV);
  if (list.length >= MAX_CONVERSATIONS) return null;
  const now = new Date().toISOString();
  const minOrder = list.reduce((m, c) => (Number.isFinite(c.sort_order) ? Math.min(m, c.sort_order) : m), 1);
  const conv = {
    id: nextId(list),
    title: String(title || '').trim().slice(0, 80) || '新会话',
    created_at: now,
    updated_at: now,
    sort_order: minOrder - 1,
  };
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
/** 修改会话名称 / 置顶状态（兼容旧版传入字符串 title） */
function updateConversation(id, patch) {
  const list = read(KEY_CONV);
  const conv = list.find((c) => Number(c.id) === Number(id));
  if (!conv) return null;
  const data = typeof patch === 'string' ? { title: patch } : (patch || {});
  if (data.title !== undefined) {
    const name = String(data.title).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) return { error: '会话名称不能为空' };
    conv.title = name;
  }
  if (data.pinned !== undefined) conv.pinned = !!data.pinned;
  if (Number.isFinite(data.sortOrder)) conv.sort_order = data.sortOrder;
  conv.updated_at = new Date().toISOString();
  write(KEY_CONV, list);
  return publicConv(conv);
}
/** 按传入顺序持久化会话排序 */
function reorderConversations(ids) {
  if (!Array.isArray(ids)) return null;
  const list = read(KEY_CONV);
  const order = new Map(ids.map((id, i) => [String(id), i]));
  let changed = false;
  for (const c of list) {
    const idx = order.get(String(c.id));
    if (idx !== undefined && c.sort_order !== idx) {
      c.sort_order = idx;
      changed = true;
    }
  }
  if (changed) write(KEY_CONV, list);
  return listConversations();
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
/**
 * 会话内历史搜索：匹配消息文字或消息内文件名（不区分大小写），按时间正序返回
 */
function searchMessages(conversationId, query, limit = 200) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const fileMap = buildFileMap();
  return read(KEY_MSG)
    .filter((m) => Number(m.conversation_id) === Number(conversationId))
    .filter((m) => (
      String(m.content || '').toLowerCase().includes(q)
      || messageFileIds(m).some((id) => String(fileMap.get(id)?.file_name || '').toLowerCase().includes(q))
    ))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(-limit)
    .map((m) => publicMessage(m, fileMap));
}

/** 规范化引用信息：仅允许引用同一会话内存在的消息，保存摘要供展示 */
function buildQuote(conversationId, quote) {
  if (!quote || quote.messageId == null) return null;
  const source = read(KEY_MSG).find((m) => (
    Number(m.id) === Number(quote.messageId) && Number(m.conversation_id) === Number(conversationId)
  ));
  if (!source) return null;
  const fileMap = buildFileMap();
  const fileIds = messageFileIds(source);
  return {
    messageId: source.id,
    type: source.type,
    content: String(source.content || '').slice(0, 200),
    fileName: fileIds.length ? (fileMap.get(fileIds[0])?.file_name || '') : '',
    fileCount: fileIds.length,
  };
}

/**
 * 创建消息：支持「文字 + 多个文件」合并为一条（type=mixed），以及引用其它消息
 */
function createMessage(conversationId, { type = 'text', content = '', fileId = null, fileIds = null, quote = null } = {}) {
  // 会话必须存在，避免写入孤儿消息
  if (!read(KEY_CONV).some((c) => Number(c.id) === Number(conversationId))) return null;
  const list = read(KEY_MSG);
  const now = new Date().toISOString();
  const text = String(content || '').slice(0, 20000);
  const ids = [...new Set([fileId, ...(Array.isArray(fileIds) ? fileIds : [])].map((id) => String(id || '')).filter(Boolean))];
  // 显式 type=file 时 content 仅作附注，不升级为混合消息
  const kind = type === 'file' ? 'file' : ids.length && text ? 'mixed' : ids.length ? 'file' : 'text';
  const msg = {
    id: nextId(list),
    conversation_id: Number(conversationId),
    type: kind,
    content: text,
    file_id: ids[0] || null,
    file_ids: ids,
    quote: buildQuote(conversationId, quote),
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
/** 编辑消息文字（纯文字或「文字 + 文件」消息均可；纯文件消息没有可编辑的文字） */
function updateMessage(id, content) {
  const list = read(KEY_MSG);
  const msg = list.find((m) => Number(m.id) === Number(id));
  if (!msg) return null;
  if (msg.type === 'file') return { error: '文件消息没有可编辑的文字' };
  msg.content = String(content || '').slice(0, 20000);
  // 文字清空后退化为纯文件消息；补上文字后升级为混合消息
  if (messageFileIds(msg).length) msg.type = msg.content ? 'mixed' : 'file';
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
  for (const fileId of messageFileIds(removed)) {
    const stillUsed = next.some((m) => messageFileIds(m).includes(fileId));
    if (!stillUsed) {
      try { fs.unlinkSync(path.join(dataDir(), fileId)); } catch (_) {}
      const files = read(KEY_FILE);
      const keep = files.filter((f) => String(f.id) !== fileId);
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

/** 清理指定账号归属下的全部消息留存文件（删除账号时调用） */
function cleanupOwnerFiles(owner) {
  return cleanupOwnerDir(DATA_DIR, owner)
}

module.exports = {
  adoptLegacyFiles,
  cleanupOwnerFiles,
  listConversations, createConversation, deleteConversation, updateConversation, reorderConversations,
  listMessages, searchMessages, createMessage, updateMessage, deleteMessage,
  saveFile, listFiles, findFile, getFilePath, publicFile,
  openUploadStream, commitUpload, discardUpload, clearFiles, cleanupOrphanFiles,
  isDefaultTitle, buildTitleFromMessage,
  FILE_LIMIT, FILE_LIMIT_LABEL,
};
