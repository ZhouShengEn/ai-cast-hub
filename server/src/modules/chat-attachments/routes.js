/**
 * AI 对话附件路由 — 挂载于 /api/v1/chat/attachments
 *
 * POST /upload  流式上传图片/文件（单文件上限 50MB）
 * GET  /:id     下载/预览附件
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

router.post('/upload', (req, res) => {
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
  const declared = Number(req.headers['content-length']) || 0;
  if (declared > store.ATTACHMENT_LIMIT) {
    return fail(res, 413, `文件不能超过 ${store.ATTACHMENT_LIMIT_LABEL}`);
  }

  const { record, filePath } = store.openUploadStream({ name, mimeType });
  // 1MB 缓冲：减少大文件落盘的系统调用次数
  const out = fs.createWriteStream(filePath, { highWaterMark: 1024 * 1024 });
  let size = 0;
  let done = false;

  const limiter = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      if (size > store.ATTACHMENT_LIMIT) {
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
    store.discardUpload(record);
    if (!res.headersSent) fail(res, status, message);
    try { req.resume(); } catch (_) {}
  };

  limiter.on('error', bindOwner((err) => {
    const tooLarge = err?.code === 'TOO_LARGE';
    abort(tooLarge ? 413 : 500, tooLarge ? `文件不能超过 ${store.ATTACHMENT_LIMIT_LABEL}` : '上传失败：' + (err?.message || '未知错误'));
  }));
  out.on('error', bindOwner((err) => abort(500, '文件写入失败：' + err.message)));
  req.on('error', bindOwner(() => abort(400, '上传已中断')));
  req.on('aborted', bindOwner(() => abort(400, '上传已中断')));
  res.on('close', bindOwner(() => {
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
    ok(res, { attachment: result.attachment }, '附件已上传');
  }));

  req.pipe(limiter).pipe(out);
});

router.get('/:id', (req, res) => {
  const attachment = store.findAttachment(req.params.id);
  const filePath = store.getFilePath(req.params.id);
  if (!attachment || !filePath) return fail(res, 404, '附件不存在');
  const mimeType = String(attachment.mime_type || 'application/octet-stream').trim();
  // 仅光栅图片允许 inline 预览；SVG（可含脚本）与其它类型强制附件下载，防止同源存储型 XSS
  const INLINE_IMAGE_RE = /^image\/(png|jpeg|jpg|gif|webp|bmp|avif)(;|$)/i;
  const isInlineImage = INLINE_IMAGE_RE.test(mimeType);
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.setHeader(
    'Content-Disposition',
    `${isInlineImage ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.file_name)}`
  );
  res.setHeader('Content-Length', attachment.size);
  res.sendFile(path.resolve(filePath));
});

module.exports = router;
