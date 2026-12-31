/**
 * 反向代理下载 —— 远端探测与零缓冲流式转发
 *
 * 工作方式：
 * - 浏览器不直连源站，而是从本站 /stream?ticket=... 下载；
 * - 服务器实时从源站拉取并边收边转发给客户端浏览器（不把整份文件读进内存）；
 * - 当源站支持 Range 且文件较大时，服务器并行开多条 Range 连接，按序写回浏览器，
 *   可显著缓解源站「单连接限速」，同时内存占用被限制在「并发数 × 分段大小」。
 */

const { openWithRedirects, resolveSafeTarget } = require('./urlGuard');

const SEGMENT_SIZE = 4 * 1024 * 1024; // 4MB 分段：兼顾并发度与内存占用
const MIN_MULTI_SIZE = 8 * 1024 * 1024; // 小于 8MB 直接单流透传
const MAX_CONNECTIONS = 8;
const DEFAULT_CONNECTIONS = 4;
const PROBE_TIMEOUT_MS = 12000;
const STREAM_TIMEOUT_MS = 60000; // 空闲超时；有字节流动时不会触发

function normalizeConnections(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_CONNECTIONS;
  return Math.max(1, Math.min(MAX_CONNECTIONS, Math.floor(n)));
}

function decodePercent(str) {
  try { return decodeURIComponent(str); } catch (_) { return str; }
}

/** 解析 Content-Disposition 中的文件名（优先 RFC 5987 filename*，兼容中文） */
function parseFileName(header) {
  if (!header || typeof header !== 'string') return '';
  const star = /filename\*\s*=\s*(?:UTF-8''|utf-8'')?([^;]+)/i.exec(header);
  if (star) return decodePercent(star[1].trim().replace(/^["']|["']$/g, ''));
  const plain = /filename\s*=\s*("[^"]*"|[^;]+)/i.exec(header);
  if (plain) return plain[1].trim().replace(/^["']|["']$/g, '');
  return '';
}

function safeFileName(raw, fallback = 'download') {
  let name = String(raw || '').trim();
  try { name = decodePercent(name); } catch (_) { /* 保留原值 */ }
  // 去掉路径分隔符与控制字符，防止响应头注入
  name = name.replace(/[\\/\r\n\t\0-\x1f\x7f]/g, '_').trim();
  name = name.replace(/^\.+/, '').slice(0, 180);
  return name || fallback;
}

function guessFileName(urlString, disposition, fallback = 'download') {
  const fromHeader = parseFileName(disposition);
  if (fromHeader) return safeFileName(fromHeader, fallback);
  try {
    const pathname = new URL(urlString).pathname;
    const base = decodePercent(pathname.split('/').filter(Boolean).pop() || '');
    if (base && /\.[A-Za-z0-9]{1,8}$/.test(base)) return safeFileName(base, fallback);
  } catch (_) { /* 使用默认名 */ }
  return fallback;
}

function statusMessage(status) {
  if (status === 401 || status === 403) return `源站返回 ${status}：该链接需要登录态或带签名的真实文件直链，可在「高级请求头」填写浏览器 Cookie 后重试`;
  if (status === 404 || status === 410) return `源站返回 ${status}：文件不存在、下载链接已过期，或缺少登录态（浏览器能下载通常是已登录 Cookie 生效，可在「高级请求头」粘贴该站点 Cookie 后重试）`;
  if (status === 429) return '源站返回 429：已被源站限流，请稍后重试';
  return `源站返回 HTTP ${status}，无法下载`;
}

function headerText(headers, key) {
  const v = headers?.[key];
  return Array.isArray(v) ? v.join(', ') : String(v || '');
}

/**
 * 探测远端地址：返回文件名、大小、媒体类型、是否支持 Range 及风险提示。
 * HEAD 被拒绝或缺少长度信息时，自动用 GET Range: bytes=0-0 补齐。
 */
async function probeRemote(rawUrl, { allowPrivate = false, extraHeaders = {} } = {}) {
  await resolveSafeTarget(rawUrl, { allowPrivate });
  let opened = null;
  try {
    opened = await openWithRedirects(rawUrl, {
      method: 'HEAD', timeoutMs: PROBE_TIMEOUT_MS, allowPrivate, extraHeaders,
    });
  } catch (_) {
    opened = null;
  }
  let res = opened?.res;
  let status = res?.statusCode || 0;
  let headers = res?.headers || {};
  if (res) res.resume();
  try { opened?.req.destroy(); } catch (_) {}

  const needGetFallback = !res || status === 405 || status === 501 || status === 403
    || !headers['content-length'] || headerText(headers, 'content-type').includes('text/html');
  if (needGetFallback) {
    try {
      const probe = await openWithRedirects(rawUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        timeoutMs: PROBE_TIMEOUT_MS,
        allowPrivate,
        extraHeaders,
      });
      res = probe.res;
      status = res.statusCode || 0;
      headers = res.headers || {};
      // 只读取响应头，立即结束连接，不把文件内容拉进内存
      res.resume();
      probe.req.destroy();
    } catch (err) {
      if (!res) throw err;
    }
  }

  if (status >= 400) throw new Error(statusMessage(status));
  const mimeType = headerText(headers, 'content-type').split(';')[0].trim() || 'application/octet-stream';
  // GET Range: bytes=0-0 探测时响应头只带首字节长度，需从 Content-Range 取完整文件大小
  const totalFromRange = /\/(\d+)\s*$/.exec(headerText(headers, 'content-range'));
  const contentLength = totalFromRange ? Number(totalFromRange[1]) : Number(headers['content-length']);
  const size = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
  const acceptRanges = headerText(headers, 'accept-ranges').toLowerCase();
  const supportsRange = acceptRanges.includes('bytes') && size > 0;
  const fileName = guessFileName(opened?.finalUrl || rawUrl, headerText(headers, 'content-disposition'));
  const isHtml = mimeType.includes('text/html');

  let warning = '';
  if (isHtml) {
    warning = '目标返回的是网页而非文件。GitHub Actions / 网盘等需要登录态的页面，请先在浏览器点「下载」并复制真实文件直链（带签名参数）再粘贴到这里。';
  } else if (!size) {
    warning = '源站未提供文件大小，将使用单连接边下边转，无法启用多连接加速。';
  }
  const connections = supportsRange && size >= MIN_MULTI_SIZE ? normalizeConnections(process.env.PROXY_DOWNLOAD_CONNECTIONS) : 1;
  return {
    fileName,
    size,
    mimeType,
    supportsRange,
    multiConnection: connections > 1,
    connections,
    warning,
    isHtml,
    finalUrl: opened?.finalUrl || rawUrl,
  };
}

/** 把远端响应头映射为浏览器附件下载响应头 */
function applyDownloadHeaders(res, { fileName, mimeType, size, multiConnection, connections }) {
  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName || 'download')}`);
  if (size > 0) res.setHeader('Content-Length', String(size));
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Proxy-Mode', multiConnection ? `multi-${connections}` : 'stream');
}

/** 读取一个分段响应为 Buffer（分段最大 4MB，内存可控） */
async function readSegment(response, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response) {
    total += chunk.length;
    if (total > maxBytes + 1024) {
      const err = new Error('源站分段超出预期大小');
      err.code = 'SEGMENT_TOO_LARGE';
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

/** 单连接流式透传：源站边产、浏览器边下，服务器不缓存文件内容 */
async function streamSingle(url, res, meta, { allowPrivate, signal, extraHeaders = {} }) {
  const opened = await openWithRedirects(url, {
    method: 'GET',
    timeoutMs: STREAM_TIMEOUT_MS,
    allowPrivate,
    extraHeaders,
  });
  const { req, response } = { req: opened.req, response: opened.res };
  const onClose = () => { try { req.destroy(); } catch (_) {} };
  res.once('close', onClose);
  signal?.addEventListener('abort', onClose, { once: true });
  try {
    const status = response.statusCode || 0;
    if (status >= 400) {
      response.resume();
      if (!res.headersSent) return res.status(502).json({ code: 502, data: null, message: statusMessage(status) });
      return res.destroy();
    }
    const contentType = headerText(response.headers, 'content-type').split(';')[0].trim();
    const contentLength = Number(response.headers['content-length']) || meta.size || 0;
    if (contentType.includes('text/html') && !res.headersSent) {
      response.resume();
      return res.status(502).json({
        code: 502,
        data: null,
        message: '源站返回的是网页而非文件，请粘贴带签名的真实下载直链',
      });
    }
    applyDownloadHeaders(res, {
      fileName: guessFileName(opened.finalUrl, headerText(response.headers, 'content-disposition'), meta.fileName),
      mimeType: contentType && !contentType.includes('text/html') ? contentType : meta.mimeType,
      size: contentLength,
      multiConnection: false,
      connections: 1,
    });
    await new Promise((resolve, reject) => {
      response.on('error', reject);
      res.on('error', reject);
      response.on('aborted', () => reject(new Error('源站连接中断')));
      res.on('close', resolve);
      response.pipe(res);
    });
  } finally {
    res.off('close', onClose);
    signal?.removeEventListener('abort', onClose);
  }
}

/** 多连接 Range 加速：并行从源站拉取分段，按序写入浏览器 */
async function streamMulti(url, res, meta, { allowPrivate, signal, connections, extraHeaders = {} }) {
  const head = await openWithRedirects(url, {
    method: 'HEAD', timeoutMs: PROBE_TIMEOUT_MS, allowPrivate, extraHeaders,
  }).catch(() => null);
  const size = Number(head?.res?.headers?.['content-length']) || meta.size;
  const acceptRanges = headerText(head?.res?.headers, 'accept-ranges').toLowerCase();
  if (head) { head.res.resume(); try { head.req.destroy(); } catch (_) {} }
  if (!size || !(acceptRanges.includes('bytes') || meta.supportsRange)) {
    return streamSingle(url, res, meta, { allowPrivate, signal, extraHeaders });
  }

  const segmentSize = Math.max(SEGMENT_SIZE, Math.ceil(size / 256));
  const segmentCount = Math.ceil(size / segmentSize);
  const workers = Math.min(connections, segmentCount);
  const segments = new Map();
  const activeReqs = new Set();
  let cursor = 0;
  let nextToWrite = 0;
  let failure = null;
  let headersApplied = false;
  let notify = null;
  let signaled = false;

  // 用「状态位 + 等待者」双保险，避免 worker 先完成、writer 后进入等待导致的竞态死锁
  const wake = () => {
    signaled = true;
    if (notify) { const fn = notify; notify = null; fn(); }
  };
  const waitForChange = () => {
    if (signaled || failure) { signaled = false; return Promise.resolve(); }
    return new Promise((resolve) => { notify = resolve; });
  };

  const abortAll = () => {
    for (const r of activeReqs) { try { r.destroy(); } catch (_) {} }
    activeReqs.clear();
    wake();
  };
  const onClose = () => { failure = Object.assign(new Error('下载已取消'), { aborted: true }); abortAll(); };
  res.once('close', onClose);
  signal?.addEventListener('abort', onClose, { once: true });

  const fetchSegment = async (index) => {
    const start = index * segmentSize;
    const end = Math.min(size - 1, start + segmentSize - 1);
    const opened = await openWithRedirects(url, {
      method: 'GET',
      headers: { Range: `bytes=${start}-${end}` },
      timeoutMs: STREAM_TIMEOUT_MS,
      allowPrivate,
      extraHeaders,
    });
    activeReqs.add(opened.req);
    try {
      const status = opened.res.statusCode || 0;
      // 源站忽略 Range 返回 200（整文件）时，放弃多连接，回退单流
      if (status === 200) {
        opened.res.resume();
        throw Object.assign(new Error('源站不支持 Range'), { code: 'RANGE_UNSUPPORTED' });
      }
      if (status !== 206) throw new Error(statusMessage(status));
      const buf = await readSegment(opened.res, end - start + 1);
      if (buf.length !== end - start + 1) throw new Error('源站分段内容不完整');
      segments.set(index, buf);
      wake();
    } finally {
      activeReqs.delete(opened.req);
      try { opened.req.destroy(); } catch (_) {}
    }
  };

  const worker = async () => {
    while (!failure) {
      const index = cursor++;
      if (index >= segmentCount) return;
      try {
        await fetchSegment(index);
      } catch (err) {
        if (!failure) {
          failure = err;
          abortAll();
        }
        return;
      }
    }
  };

  try {
    const pool = Array.from({ length: workers }, () => worker());
    let written = 0;
    while (nextToWrite < segmentCount && !failure) {
      const buf = segments.get(nextToWrite);
      if (!buf) { await waitForChange(); continue; }
      segments.delete(nextToWrite);
      nextToWrite += 1;
      if (!headersApplied) {
        applyDownloadHeaders(res, { ...meta, size, multiConnection: true, connections: workers });
        headersApplied = true;
      }
      if (!res.write(buf)) {
        await new Promise((resolve) => {
          const done = () => { res.off('drain', done); res.off('close', done); resolve(); };
          res.once('drain', done);
          res.once('close', done);
        });
      }
      written += buf.length;
    }
    await Promise.all(pool);
    if (failure) throw failure;
    if (written !== size) throw new Error('转发字节数与源文件不一致');
    res.end();
  } catch (err) {
    if (err?.code === 'RANGE_UNSUPPORTED' && !headersApplied) {
      return streamSingle(url, res, meta, { allowPrivate, signal, extraHeaders });
    }
    if (!res.headersSent) {
      return res.status(502).json({ code: 502, data: null, message: err?.message || '源站中转失败' });
    }
    res.destroy();
  } finally {
    res.off('close', onClose);
    signal?.removeEventListener('abort', onClose);
    abortAll();
  }
}

/**
 * 将远端文件流式转发给浏览器。
 * @returns {Promise<void>}
 */
async function streamRemote(url, res, meta, options = {}) {
  const { allowPrivate = false, extraHeaders = {} } = options;
  await resolveSafeTarget(url, { allowPrivate });
  const controller = new AbortController();
  if (meta.multiConnection && meta.size >= MIN_MULTI_SIZE) {
    return streamMulti(url, res, meta, {
      allowPrivate, signal: controller.signal, connections: normalizeConnections(meta.connections), extraHeaders,
    });
  }
  return streamSingle(url, res, meta, { allowPrivate, signal: controller.signal, extraHeaders });
}

module.exports = {
  probeRemote,
  streamRemote,
  parseFileName,
  safeFileName,
  guessFileName,
  normalizeConnections,
  SEGMENT_SIZE,
  MIN_MULTI_SIZE,
};
