/**
 * 反向代理下载 REST API —— 挂载于 /api/v1/proxy-download
 *
 * POST   /probe          校验并探测目标地址，签发短时下载凭证并同步下载历史
 * GET    /stream         浏览器原生下载入口（凭证鉴权，服务器边拉边转）
 * GET    /history        下载链接历史（与磁力历史在前端合并展示）
 * DELETE /history/:id    删除单条历史
 * POST   /history/clear  清空历史
 */

const { Router } = require('express');
const { parseUrl, sanitizeExtraHeaders } = require('./urlGuard');
const { probeRemote, streamRemote } = require('./service');
const { issueProxyTicket, consumeProxyTicket } = require('./ticket');
const history = require('./history');

const router = Router();
const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message });
const fail = (res, status, message) => res.status(status).json({ code: status, data: null, message });

function resolveExtraHeaders(url, raw) {
  const parsed = sanitizeExtraHeaders(raw);
  // 可选：服务器配置 GitHub Token 时自动附加给 github.com 请求（不暴露给前端）
  const token = String(process.env.PROXY_DOWNLOAD_GITHUB_TOKEN || '').trim();
  if (token && !parsed.authorization && (url.includes('github.com/') || url.startsWith('https://github.com/'))) {
    parsed.authorization = `Bearer ${token}`;
  }
  return parsed;
}

router.post('/probe', async (req, res) => {
  let url;
  try {
    url = parseUrl(req.body?.url).url.toString();
  } catch (err) {
    return fail(res, 400, err.message);
  }
  let extraHeaders;
  try {
    extraHeaders = resolveExtraHeaders(url, req.body?.extraHeaders);
  } catch (err) {
    return fail(res, 400, err.message);
  }
  try {
    const meta = await probeRemote(url, { extraHeaders });
    if (meta.isHtml) {
      return ok(res, {
        ...meta,
        ticket: null,
        downloadUrl: null,
        expiresAt: null,
      }, '目标返回网页而非文件，请粘贴真实文件直链');
    }
    const record = history.upsertHistory({
      url,
      fileName: meta.fileName,
      size: meta.size,
      mimeType: meta.mimeType,
      status: 'ready',
      mode: meta.multiConnection ? `multi-${meta.connections}` : 'stream',
    });
    const ticket = issueProxyTicket({
      url,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      size: meta.size,
      multiConnection: meta.multiConnection,
      connections: meta.connections,
      extraHeaders,
      historyId: record.id,
    });
    return ok(res, { ...meta, ...ticket, historyId: record.id }, '地址解析成功');
  } catch (err) {
    return fail(res, 400, err?.message || '目标地址探测失败');
  }
});

router.get('/history', (req, res) => ok(res, { list: history.listHistory() }));

router.delete('/history/:id', (req, res) => {
  history.removeHistory(String(req.params.id || ''));
  return ok(res, { ok: true }, '已删除记录');
});

router.post('/history/clear', (req, res) => {
  history.clearHistory();
  return ok(res, { ok: true }, '已清空下载链接历史');
});

router.get('/stream', async (req, res) => {
  const token = String(req.query.ticket || '');
  const entry = consumeProxyTicket(token);
  if (!entry) {
    return fail(res, 401, '下载凭证无效或已过期，请返回页面重新解析地址');
  }
  let finished = false;
  res.once('finish', () => {
    finished = true;
    if (entry.historyId) history.updateStatus(entry.historyId, 'done');
  });
  try {
    await streamRemote(entry.url, res, entry, { extraHeaders: entry.extraHeaders });
  } catch (err) {
    if (entry.historyId) {
      history.updateStatus(entry.historyId, 'error', err?.message || '中转失败');
    }
    if (!res.headersSent && !res.writableEnded) {
      return fail(res, 502, err?.message || '服务器中转下载失败');
    }
    if (!finished && !res.writableEnded) res.destroy();
  }
});

module.exports = router;
