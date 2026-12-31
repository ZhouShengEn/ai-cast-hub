/**
 * 消息留存 REST API — 挂载于 /api/v1/message-archive
 *
 * GET    /conversations              会话列表
 * POST   /conversations              新建会话 { title? }
 * DELETE /conversations/:id          删除会话及消息
 * GET    /conversations/:id/messages 消息列表
 * POST   /messages                   发送消息 { conversationId, content, type?, fileId? }
 * PUT    /messages/:id               编辑文字消息 { content }
 * DELETE /messages/:id               删除消息
 * POST   /files                      上传文件（JSON base64，兼容旧版）
 * POST   /files/upload               流式上传文件（最大 10GB，支持进度）
 * GET    /files                      文件列表（可按 conversationId 过滤）
 * GET    /files/:id/download-ticket  换取短时下载票据（供浏览器原生下载使用）
 * GET    /files/:id/download         下载文件（票据或 Bearer 认证，流式直出）
 */

const { Router } = require('express');
const fs = require('fs');
const path = require('path');
const { Transform } = require('stream');
const { bindOwner, currentOwner, runAsOwner } = require('../../config/database');
const store = require('./store');
const { issueDownloadTicket, verifyDownloadTicket } = require('./downloadTicket');

const router = Router();
const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message });
const fail = (res, status, message) => res.status(status).json({ code: status, data: null, message });

router.get('/conversations', (req, res) => ok(res, { list: store.listConversations() }));

router.post('/conversations', (req, res) => {
  const conversation = store.createConversation(req.body?.title);
  if (!conversation) return fail(res, 400, '会话数量已达上限，请先删除旧会话');
  ok(res, { conversation }, '会话已创建');
});

router.delete('/conversations/:id', (req, res) => {
  if (!store.deleteConversation(req.params.id)) return fail(res, 404, '会话不存在');
  ok(res, { ok: true }, '会话已删除');
});

/** 拖拽排序持久化（必须在 /conversations/:id 前注册） */
router.put('/conversations/reorder', (req, res) => {
  const list = store.reorderConversations(req.body?.ids);
  if (!list) return fail(res, 400, '排序参数无效');
  ok(res, { list }, '会话顺序已更新');
});

/** 修改会话名称 / 置顶状态 */
router.put('/conversations/:id', (req, res) => {
  const result = store.updateConversation(req.params.id, req.body);
  if (!result) return fail(res, 404, '会话不存在');
  if (result.error) return fail(res, 400, result.error);
  ok(res, { conversation: result }, '会话名称已更新');
});

router.get('/conversations/:id/messages', (req, res) => {
  ok(res, { list: store.listMessages(req.params.id) });
});

router.post('/messages', (req, res) => {
  const { conversationId, content, type, fileId, fileIds, quote } = req.body || {};
  if (!conversationId) return fail(res, 400, '缺少 conversationId');
  const message = store.createMessage(conversationId, { type, content, fileId, fileIds, quote });
  if (!message) return fail(res, 404, '会话不存在');
  ok(res, { message }, '消息已发送');
});

/** 会话内历史搜索：匹配消息文字与消息内文件名 */
router.get('/conversations/:id/messages/search', (req, res) => {
  ok(res, { list: store.searchMessages(req.params.id, req.query.q) });
});

router.put('/messages/:id', (req, res) => {
  const message = store.updateMessage(req.params.id, req.body?.content);
  if (!message) return fail(res, 404, '消息不存在');
  if (message.error) return fail(res, 400, message.error);
  ok(res, { message }, '消息已更新');
});

router.delete('/messages/:id', (req, res) => {
  if (!store.deleteMessage(req.params.id)) return fail(res, 404, '消息不存在');
  ok(res, { ok: true }, '消息已删除');
});

/* ---------------- 上传公共逻辑 ---------------- */

/** 从查询参数 / 请求头解析上传元信息 */
function parseUploadMeta(req) {
  let name = '未命名文件';
  try {
    const rawName = req.query.name != null
      ? String(req.query.name)
      : decodeURIComponent(String(req.headers['x-file-name'] || ''));
    if (rawName.trim()) name = rawName;
  } catch (_) {
    /* 文件名解码失败时用默认名 */
  }
  return {
    name,
    mimeType: String(req.query.mimeType || 'application/octet-stream'),
    conversationId: req.query.conversationId,
  };
}

/**
 * 分片上传会话：uploadId -> { id, record, filePath, ranges, received, written, total, owner, timer }
 * 支持多片并发、乱序落盘：每片按自己的 offset 定位写入（不依赖上一片的完成确认），
 * 高延迟网络下可同时跑多条 TCP/HTTP2 流，吞吐不再被单片 RTT 串行卡死。
 * 用有序不重叠区间合并追踪覆盖情况，只有 [0, total) 全部覆盖才提交正式文件；
 * 单片失败只需重传该偏移区间，不影响其他并发分片。
 */
const CHUNK_SESSIONS = new Map();
/** 已提交会话的短时记忆：最后一片响应丢失时，finalize 仍能取回已提交的文件，避免整份重传 */
const COMPLETED_UPLOADS = new Map();
const COMPLETED_TTL_MS = 30 * 60 * 1000;
const CHUNK_IDLE_MS = 15 * 60 * 1000;
const CHUNK_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** 合并已覆盖区间 [start, end)，返回是否完整覆盖 [0, session.total) */
function applyCoveredRange(session, start, end) {
  const list = [...session.ranges, [start, end]]
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [s, e] of list) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) {
      if (e > last[1]) last[1] = e;
    } else {
      merged.push([s, e]);
    }
  }
  session.ranges = merged;
  session.written = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
  session.received = merged.length && merged[0][0] === 0 ? merged[0][1] : 0;
  return !!session.total && session.received >= session.total;
}

/** 计算 [0, total) 中尚未覆盖的区间，供客户端按缺口精准补传 */
function missingRanges(session) {
  const missing = [];
  let cursor = 0;
  for (const [s, e] of session.ranges) {
    if (s > cursor) missing.push([cursor, Math.min(s, session.total)]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < session.total) missing.push([cursor, session.total]);
  return missing.filter(([s, e]) => e > s);
}

function dropChunkSession(id, removeFile = true) {
  const session = CHUNK_SESSIONS.get(id);
  if (!session) return;
  CHUNK_SESSIONS.delete(id);
  clearTimeout(session.timer);
  if (removeFile) {
    try { fs.unlinkSync(session.filePath); } catch (_) { /* 已不存在则忽略 */ }
  }
}

function touchChunkSession(session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => dropChunkSession(session.id), CHUNK_IDLE_MS);
  if (typeof session.timer.unref === 'function') session.timer.unref();
}

/** 提交已完整覆盖的分片会话为正式文件 */
function commitChunkSession(session, uploadId, res) {
  session.committing = true;
  CHUNK_SESSIONS.delete(uploadId);
  clearTimeout(session.timer);
  try {
    if (session.total) fs.truncateSync(session.filePath, session.total);
  } catch (_) {
    /* 截断失败时按实际内容提交 */
  }
  const result = store.commitUpload(session.record);
  if (result.error) {
    try { fs.unlinkSync(session.filePath); } catch (_) { /* 已不存在则忽略 */ }
    return fail(res, 400, result.error);
  }
  session.committedFile = result.file;
  const now = Date.now();
  for (const [id, entry] of COMPLETED_UPLOADS) {
    if (entry.exp < now) COMPLETED_UPLOADS.delete(id);
  }
  // 记录已提交结果与归属：最后一片响应丢失、或并发 finalize 到达时可直接返回文件
  COMPLETED_UPLOADS.set(uploadId, {
    file: result.file, owner: session.owner, total: session.total, exp: now + COMPLETED_TTL_MS,
  });
  return ok(res, {
    uploadId,
    file: result.file,
    received: session.total,
    uploaded: session.written,
    total: session.total,
  }, '文件已上传');
}

function handleChunkedUpload(req, res, { name, mimeType, conversationId, declared }) {
  const uploadId = String(req.query.uploadId || '');
  if (!CHUNK_ID_RE.test(uploadId)) return fail(res, 400, '分片上传标识无效');
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const total = Math.max(0, Number(req.query.total) || 0);
  if (total > store.FILE_LIMIT) return fail(res, 413, `文件不能超过 ${store.FILE_LIMIT_LABEL}`);
  const owner = currentOwner();

  let session = CHUNK_SESSIONS.get(uploadId);
  if (!session) {
    // 该 uploadId 已被其他并发分片提交：返回同一文件，避免误判会话过期触发整份重传
    const completed = COMPLETED_UPLOADS.get(uploadId);
    if (completed && completed.exp >= Date.now()
      && String(completed.owner || '') === String(owner || '')) {
      req.resume();
      return ok(res, {
        uploadId,
        file: completed.file,
        received: completed.total,
        uploaded: completed.total,
        total: completed.total,
      }, '文件已上传');
    }
    // 并发分片可能乱序到达：只要声明了有效的文件大小，允许任意偏移先建会话，
    // 后续分片按区间补齐，[0, total) 覆盖完整才提交
    if (offset !== 0 && (!total || total > store.FILE_LIMIT)) {
      return fail(res, 409, '上传会话已过期，请重新发送');
    }
    const { record, filePath } = store.openUploadStream({ name, mimeType, conversationId });
    // 并发分片可能从任意 offset 先到：先创建空文件，让所有分片统一用 r+ 定位写入
    try { fs.closeSync(fs.openSync(filePath, 'a')); } catch (_) { /* 后续 createWriteStream 会报错并走 abort */ }
    session = {
      id: uploadId, record, filePath, ranges: [], received: 0, written: 0,
      total, owner, timer: null, committing: false, committedFile: null,
    };
    CHUNK_SESSIONS.set(uploadId, session);
  }
  if (String(session.owner || '') !== String(owner || '')) return fail(res, 403, '无权继续该上传');
  if (session.total && total !== session.total) return fail(res, 409, '文件声明大小不一致，请重新上传');
  if (declared > 0 && offset + declared > (session.total || store.FILE_LIMIT)) {
    return fail(res, 413, session.total ? '分片超出文件声明大小' : `文件不能超过 ${store.FILE_LIMIT_LABEL}`);
  }

  let written = 0;
  let done = false;
  const limit = session.total || store.FILE_LIMIT;
  // 全部并发分片均按绝对偏移定位写入（r+），互不截断、互不覆盖；
  // 同一分片重试时按相同 offset 覆盖写入，也不会破坏其他分片的内容
  const out = fs.createWriteStream(session.filePath, {
    flags: 'r+',
    start: offset,
    highWaterMark: 2 * 1024 * 1024,
  });
  const limiter = new Transform({
    transform(chunk, _enc, cb) {
      written += chunk.length;
      if (offset + written > limit) {
        const err = new Error('too_large');
        err.code = 'TOO_LARGE';
        cb(err);
        return;
      }
      cb(null, chunk);
    },
  });
  const abort = (status, message) => {
    if (done) return;
    done = true;
    try { req.unpipe(limiter); } catch (_) {}
    try { limiter.destroy(); } catch (_) {}
    try { out.destroy(); } catch (_) {}
    if (!res.headersSent) fail(res, status, message);
    try { req.resume(); } catch (_) {}
  };

  limiter.on('error', bindOwner((err) => {
    const tooLarge = err?.code === 'TOO_LARGE';
    abort(tooLarge ? 413 : 500, tooLarge ? `文件不能超过 ${store.FILE_LIMIT_LABEL}` : '上传失败：' + (err?.message || '未知错误'));
  }));
  out.on('error', bindOwner((err) => abort(500, '文件写入失败：' + err.message)));
  req.on('error', bindOwner(() => abort(400, '上传已中断')));
  req.on('aborted', bindOwner(() => abort(400, '上传已中断')));
  res.on('close', bindOwner(() => {
    // 客户端断开当前分片：保留会话与已落盘内容，等待重试或超时回收
    if (!done && !res.writableEnded) abort(400, '上传已中断');
  }));

  out.on('finish', bindOwner(() => {
    if (done) return;
    done = true;
    const complete = applyCoveredRange(session, offset, offset + written);
    if (session.committing) {
      return ok(res, {
        uploadId, received: session.received, uploaded: session.written,
        total: session.total, file: session.committedFile,
      }, '文件已上传');
    }
    if (!complete) {
      touchChunkSession(session);
      return ok(res, {
        uploadId, received: session.received, uploaded: session.written, total: session.total,
      }, '分片已接收');
    }
    // [0, total) 全部覆盖：按声明大小截断后提交为正式文件
    return commitChunkSession(session, uploadId, res);
  }));

  req.pipe(limiter).pipe(out);
}

/** 所有分片均确认 200 后主动请求服务端提交，避免并发乱序下最后一次提交丢失 */
router.post('/files/upload/finalize', (req, res) => {
  const uploadId = String(req.query.uploadId || '');
  if (!CHUNK_ID_RE.test(uploadId)) return fail(res, 400, '分片上传标识无效');
  const session = CHUNK_SESSIONS.get(uploadId);
  if (!session) {
    // 最后一次分片已触发提交并清理会话：短时记忆内可直接取回同一文件
    const completed = COMPLETED_UPLOADS.get(uploadId);
    if (completed && completed.exp >= Date.now()
      && String(completed.owner || '') === String(currentOwner() || '')) {
      return ok(res, {
        uploadId,
        file: completed.file,
        received: completed.total,
        uploaded: completed.total,
        total: completed.total,
      }, '文件已上传');
    }
    return fail(res, 409, '上传会话已过期，请重新发送');
  }
  if (String(session.owner || '') !== String(currentOwner() || '')) return fail(res, 403, '无权继续该上传');
  if (session.committing) {
    return ok(res, {
      uploadId,
      file: session.committedFile,
      received: session.total,
      uploaded: session.written,
      total: session.total,
    }, '文件已上传');
  }
  if (!session.total || session.received < session.total) {
    return res.status(409).json({
      code: 409,
      data: {
        uploadId,
        received: session.received,
        uploaded: session.written,
        total: session.total,
        missing: missingRanges(session),
      },
      message: '分片尚未传完，请补传缺失区间',
    });
  }
  return commitChunkSession(session, uploadId, res);
});

/** 流式上传文件：直接写入磁盘，最大 10GB，支持前端进度条（带 uploadId 时为分片模式） */
router.post('/files/upload', (req, res) => {
  const { name, mimeType, conversationId } = parseUploadMeta(req);
  const declared = Number(req.headers['content-length']) || 0;
  if (declared > store.FILE_LIMIT) return fail(res, 413, `文件不能超过 ${store.FILE_LIMIT_LABEL}`);
  if (req.query.uploadId != null) {
    return handleChunkedUpload(req, res, { name, mimeType, conversationId, declared });
  }

  const { record, filePath } = store.openUploadStream({ name, mimeType, conversationId });
  // 1MB 缓冲：减少大文件落盘的系统调用次数
  const out = fs.createWriteStream(filePath, { highWaterMark: 1024 * 1024 });
  let size = 0;
  let done = false;
  let aborted = false;
  const limiter = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      if (size > store.FILE_LIMIT) {
        const err = new Error('too_large');
        err.code = 'TOO_LARGE';
        cb(err);
        return;
      }
      cb(null, chunk);
    },
  });

  const cleanup = () => {
    aborted = true;
    try { req.unpipe(limiter); } catch (_) {}
    try { limiter.destroy(); } catch (_) {}
    try { out.destroy(); } catch (_) {}
    store.discardUpload(record);
  };
  const abort = (status, message) => {
    if (done) return;
    done = true;
    cleanup();
    if (!res.headersSent) fail(res, status, message);
    try { req.resume(); } catch (_) {}
  };

  limiter.on('error', bindOwner((err) => {
    const tooLarge = err?.code === 'TOO_LARGE';
    abort(tooLarge ? 413 : 500, tooLarge ? `文件不能超过 ${store.FILE_LIMIT_LABEL}` : '上传失败：' + (err?.message || '未知错误'));
  }));
  out.on('error', bindOwner((err) => abort(500, '文件写入失败：' + err.message)));
  req.on('error', bindOwner(() => abort(400, '上传已中断')));
  req.on('aborted', bindOwner(() => abort(400, '上传已中断')));
  res.on('close', bindOwner(() => {
    // 客户端主动断开（取消上传）时清理半成品
    if (!done && !res.writableEnded) abort(400, '上传已中断');
  }));

  // 归属上下文不会自动延续到流事件回调：所有回调都用 bindOwner 包裹，
  // 否则登录用户的大文件上传会间歇性报「文件写入失败」并把记录写错位置
  out.on('finish', bindOwner(() => {
    if (done) return;
    done = true;
    const result = store.commitUpload(record);
    if (result.error) {
      store.discardUpload(record);
      return fail(res, 400, result.error);
    }
    ok(res, { file: result.file }, '文件已上传');
  }));

  req.pipe(limiter).pipe(out);
});

router.post('/files', (req, res) => {
  const result = store.saveFile({
    name: req.body?.name || req.body?.fileName,
    mimeType: req.body?.mimeType,
    base64: req.body?.contentBase64 || req.body?.base64,
    conversationId: req.body?.conversationId,
  });
  if (result.error) return fail(res, 400, result.error);
  ok(res, { file: result.file }, '文件已保存');
});

router.get('/files', (req, res) => ok(res, { list: store.listFiles(req.query.conversationId) }));

/** 批量清除文件：同步删除服务器磁盘文件，对应消息展示「已清除」 */
router.post('/files/clear', (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length) return fail(res, 400, '请选择要清除的文件');
  const result = store.clearFiles(ids);
  ok(res, result, result.cleared ? `已清除 ${result.cleared} 个文件` : '文件不存在或已清除');
});

/** 单个清除文件 */
router.delete('/files/:id', (req, res) => {
  const result = store.clearFiles([req.params.id]);
  if (!result.cleared) return fail(res, 404, '文件不存在或已清除');
  ok(res, result, '文件已清除');
});

/** 换取短时下载票据：前端拿到 URL 后立刻交给浏览器原生下载，不再全量读入内存 */
router.get('/files/:id/download-ticket', (req, res) => {
  const file = store.findFile(req.params.id);
  const filePath = store.getFilePath(req.params.id);
  if (!file || !filePath) return fail(res, 404, '文件不存在');
  const { ticket, expiresAt, ttlMs } = issueDownloadTicket(req.params.id);
  const url = `/api/v1/message-archive/files/${encodeURIComponent(req.params.id)}/download?ticket=${encodeURIComponent(ticket)}`;
  ok(res, { ticket, url, expiresAt, ttlMs, fileName: file.file_name });
});

function sendArchiveFile(req, res) {
  const file = store.findFile(req.params.id);
  const filePath = store.getFilePath(req.params.id);
  if (!file || !filePath) return fail(res, 404, '文件不存在');
  res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
  res.setHeader('Content-Length', file.size);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Accept-Ranges', 'bytes');
  res.sendFile(path.resolve(filePath));
}

router.get('/files/:id/download', (req, res) => {
  // 浏览器原生下载只带短时票据（无 Authorization 头）：验签并恢复签发票据时的归属
  if (!req.headers.authorization) {
    const payload = verifyDownloadTicket(req.query.ticket, req.params.id);
    if (!payload) return fail(res, 401, '下载链接已失效，请重新点击下载');
    return runAsOwner(payload.owner || null, () => sendArchiveFile(req, res));
  }
  // 兼容旧的带认证头 fetch 下载（图片预览 / 文件预览 / 复制图片）
  return sendArchiveFile(req, res);
});

module.exports = router;
