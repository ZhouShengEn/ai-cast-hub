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
 * GET    /files/:id/download         下载文件（前端带认证头 fetch 后转 blob）
 */

const { Router } = require('express');
const fs = require('fs');
const path = require('path');
const { Transform } = require('stream');
const { bindOwner } = require('../../config/database');
const store = require('./store');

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

/** 修改会话名称 */
router.put('/conversations/:id', (req, res) => {
  const result = store.updateConversation(req.params.id, req.body?.title);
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

/** 流式上传文件：直接写入磁盘，最大 10GB，支持前端进度条 */
router.post('/files/upload', (req, res) => {
  let name = '未命名文件';
  try {
    const rawName = req.query.name != null
      ? String(req.query.name)
      : decodeURIComponent(String(req.headers['x-file-name'] || ''));
    if (rawName.trim()) name = rawName;
  } catch (_) {
    /* 文件名解码失败时用默认名 */
  }
  const mimeType = String(req.query.mimeType || 'application/octet-stream');
  const conversationId = req.query.conversationId;
  const declared = Number(req.headers['content-length']) || 0;
  if (declared > store.FILE_LIMIT) return fail(res, 413, `文件不能超过 ${store.FILE_LIMIT_LABEL}`);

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

router.get('/files/:id/download', (req, res) => {
  const file = store.findFile(req.params.id);
  const filePath = store.getFilePath(req.params.id);
  if (!file || !filePath) return fail(res, 404, '文件不存在');
  res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
  res.setHeader('Content-Length', file.size);
  res.sendFile(path.resolve(filePath));
});

module.exports = router;
