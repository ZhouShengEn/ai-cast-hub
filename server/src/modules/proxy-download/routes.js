/**
 * 反向代理下载 REST API —— 挂载于 /api/v1/proxy-download
 *
 * POST /probe   校验并探测目标地址，签发短时下载凭证
 * GET  /stream  浏览器原生下载入口（凭证鉴权，服务器边拉边转）
 */

const { Router } = require('express');
const { parseUrl } = require('./urlGuard');
const { probeRemote, streamRemote } = require('./service');
const { issueProxyTicket, consumeProxyTicket } = require('./ticket');

const router = Router();
const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message });
const fail = (res, status, message) => res.status(status).json({ code: status, data: null, message });

router.post('/probe', async (req, res) => {
  let url;
  try {
    url = parseUrl(req.body?.url).url.toString();
  } catch (err) {
    return fail(res, 400, err.message);
  }
  try {
    const meta = await probeRemote(url);
    if (meta.isHtml) {
      return ok(res, {
        ...meta,
        ticket: null,
        downloadUrl: null,
        expiresAt: null,
      }, '目标返回网页而非文件，请粘贴真实文件直链');
    }
    const ticket = issueProxyTicket({
      url,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      size: meta.size,
      multiConnection: meta.multiConnection,
      connections: meta.connections,
    });
    return ok(res, { ...meta, ...ticket }, '地址解析成功');
  } catch (err) {
    return fail(res, 400, err?.message || '目标地址探测失败');
  }
});

router.get('/stream', async (req, res) => {
  const token = String(req.query.ticket || '');
  const entry = consumeProxyTicket(token);
  if (!entry) {
    return fail(res, 401, '下载凭证无效或已过期，请返回页面重新解析地址');
  }
  try {
    await streamRemote(entry.url, res, entry);
  } catch (err) {
    if (!res.headersSent && !res.writableEnded) {
      return fail(res, 502, err?.message || '服务器中转下载失败');
    }
    if (!res.writableEnded) res.destroy();
  }
});

module.exports = router;
