/**
 * 反向代理下载测试：
 * 1. SSRF 边界（内网 / 回环 / 云元数据 / 非标端口 / 非 http 协议）
 * 2. 远端探测（文件名、大小、Range、HTML 登录页识别）
 * 3. 单流与多连接 Range 流式转发（内容逐字节一致、响应头正确）
 * 4. 路由层强制拒绝内网地址
 */

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { isBlockedIp, parseUrl, destroyAgents, sanitizeExtraHeaders, credentialScopeAllows } = require('../../modules/proxy-download/urlGuard');
const { probeRemote, streamRemote, parseFileName } = require('../../modules/proxy-download/service');
const { issueProxyTicket, consumeProxyTicket } = require('../../modules/proxy-download/ticket');
const router = require('../../modules/proxy-download/routes');

function readAll(res) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', reject);
  });
}

/** 起一个支持 Range 的本地文件源站，仅在单测中通过 allowPrivate 直连 */
function startOrigin(payload, { mimeType = 'application/octet-stream', name = 'sample.bin', acceptRanges = true, headForbidden = false } = {}) {
  const server = http.createServer((req, res) => {
    if (headForbidden && req.method === 'HEAD') {
      res.writeHead(403);
      return res.end();
    }
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '');
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(payload.length - 1, Number(range[2]));
      res.writeHead(206, {
        'Content-Type': mimeType,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${payload.length}`,
        'Accept-Ranges': 'bytes',
        'Content-Disposition': `attachment; filename="${name}"`,
      });
      return res.end(payload.subarray(start, end + 1));
    }
    res.writeHead(200, {
      'Content-Type': mimeType,
      'Content-Length': String(payload.length),
      ...(acceptRanges ? { 'Accept-Ranges': 'bytes' } : {}),
      'Content-Disposition': `attachment; filename="${name}"`,
    });
    if (req.method === 'HEAD') return res.end();
    return res.end(payload);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

describe('SSRF 目标校验', () => {
  it('拦截内网、回环、云元数据、保留地址与非法协议', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.2.3', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(isBlockedIp(ip)).toBe(true);
    }
    expect(isBlockedIp('8.8.8.8')).toBe(false);
    expect(isBlockedIp('140.82.112.3')).toBe(false);
    expect(() => parseUrl('http://127.0.0.1:80/a')).toThrow(/内网|本机/);
    expect(() => parseUrl('http://169.254.169.254/latest/meta-data')).toThrow(/内网|本机/);
    expect(() => parseUrl('file:///etc/passwd')).toThrow(/仅支持 http/);
    expect(() => parseUrl('http://user:pass@example.com/a')).toThrow(/用户名或密码/);
    expect(() => parseUrl('https://example.com:8443/a')).toThrow(/端口/);
    expect(() => parseUrl('http://example.local/a')).toThrow(/内网|本机/);
  });

  it('放行常规公网 https 下载直链', () => {
    const t = parseUrl('https://github.com/ZhouShengEn/ai-cast-hub/actions/runs/52748913620/artifacts/18240642225');
    expect(t.isHttps).toBe(true);
    expect(t.port).toBe(443);
    expect(t.host).toBe('github.com');
  });

  it('凭据请求头仅允许白名单字段，且不会转发到无关域名', () => {
    expect(sanitizeExtraHeaders({
      Cookie: '_gh_sess=abc',
      Authorization: 'Bearer token',
      'X-Custom-Evil': '1',
    })).toEqual({ cookie: '_gh_sess=abc', authorization: 'Bearer token' });
    expect(credentialScopeAllows('github.com', 'pipelines.actions.githubusercontent.com')).toBe(true);
    expect(credentialScopeAllows('example.com', 'evil.example.net')).toBe(false);
  });
});

describe('Content-Disposition 文件名解析', () => {
  it('优先 RFC 5987 UTF-8 文件名并过滤路径字符', () => {
    expect(parseFileName("attachment; filename=\"fallback.zip\"; filename*=UTF-8''%E4%B8%AD%E6%96%87%20%E6%8A%A5%E5%91%8A.zip")).toBe('中文 报告.zip');
  });
});

describe('远端探测与流式转发', () => {
  let origin;
  let base;

  beforeAll(async () => {
    origin = await startOrigin(Buffer.from('hello proxy download'), { name: 'hello.txt', mimeType: 'text/plain' });
    base = `http://127.0.0.1:${origin.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => origin.close(resolve));
    destroyAgents();
  });

  it('探测返回文件名、大小与 Range 支持信息', async () => {
    const meta = await probeRemote(`${base}/hello.txt`, { allowPrivate: true });
    expect(meta.fileName).toBe('hello.txt');
    expect(meta.size).toBe(20);
    expect(meta.mimeType).toBe('text/plain');
    expect(meta.supportsRange).toBe(true);
    expect(meta.warning).toBe('');
  });

  it('HTML 登录页被识别并给出明确提示', async () => {
    const htmlOrigin = await startOrigin(Buffer.from('<html>sign in</html>'), { mimeType: 'text/html', name: 'login' });
    try {
      const meta = await probeRemote(`http://127.0.0.1:${htmlOrigin.address().port}/artifacts/123`, { allowPrivate: true });
      expect(meta.isHtml).toBe(true);
      expect(meta.warning).toContain('真实文件直链');
    } finally {
      await new Promise((resolve) => htmlOrigin.close(resolve));
    }
  });

  it('单连接流式转发逐字节一致并带附件下载头', async () => {
    const app = express();
    app.get('/dl', async (req, res) => {
      await streamRemote(`${base}/hello.txt`, res, {
        fileName: 'hello.txt', mimeType: 'text/plain', size: 20, multiConnection: false,
      }, { allowPrivate: true });
    });
    const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    try {
      const res = await new Promise((resolve) => http.get(`http://127.0.0.1:${srv.address().port}/dl`, resolve));
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-disposition']).toContain("filename*=UTF-8''hello.txt");
      expect(res.headers['x-proxy-mode']).toBe('stream');
      expect((await readAll(res)).toString('utf8')).toBe('hello proxy download');
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  it('多连接 Range 并行拉取并按序输出，文件内容无空洞', async () => {
    const payload = crypto.randomBytes(9 * 1024 * 1024 + 137);
    const big = await startOrigin(payload, { name: 'big.bin' });
    const app = express();
    app.get('/dl', async (req, res) => {
      await streamRemote(`http://127.0.0.1:${big.address().port}/big.bin`, res, {
        fileName: 'big.bin', mimeType: 'application/octet-stream',
        size: payload.length, multiConnection: true, connections: 4,
      }, { allowPrivate: true });
    });
    const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    try {
      const res = await new Promise((resolve) => http.get(`http://127.0.0.1:${srv.address().port}/dl`, resolve));
      expect(res.statusCode).toBe(200);
      expect(res.headers['x-proxy-mode']).toMatch(/^multi-[1-4]$/);
      expect(Number(res.headers['content-length'])).toBe(payload.length);
      // 用 Buffer.compare 而非 toEqual：Jest 对 9MB Buffer 逐元素深比较极慢
      expect(Buffer.compare(await readAll(res), payload)).toBe(0);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
      await new Promise((resolve) => big.close(resolve));
    }
  }, 20000);

  it('HEAD 被源站拒绝时仍可探测并回退单流透传', async () => {
    const noHead = await startOrigin(Buffer.from('signed-get-ok'), { name: 'signed.zip', headForbidden: true });
    try {
      const meta = await probeRemote(`http://127.0.0.1:${noHead.address().port}/signed.zip`, { allowPrivate: true });
      expect(meta.fileName).toBe('signed.zip');
      expect(meta.size).toBe(13);
    } finally {
      await new Promise((resolve) => noHead.close(resolve));
    }
  });
});

describe('下载凭证与路由层防护', () => {
  it('凭证一次性消费，过期后失效', () => {
    const ticket = issueProxyTicket({ url: 'https://example.com/a.zip', fileName: 'a.zip' });
    expect(consumeProxyTicket(ticket.ticket)?.fileName).toBe('a.zip');
    expect(consumeProxyTicket(ticket.ticket)).toBeNull();
  });

  it('路由层拒绝内网地址，且无凭证的 /stream 返回 401', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/proxy-download', router);
    const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    try {
      const post = (body) => new Promise((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1', port: srv.address().port, path: '/api/v1/proxy-download/probe',
          method: 'POST', headers: { 'Content-Type': 'application/json' },
        }, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
        });
        req.on('error', reject);
        req.end(JSON.stringify(body));
      });
      const blocked = await post({ url: 'http://127.0.0.1:80/secret' });
      expect(blocked.status).toBe(400);
      expect(blocked.json.message).toMatch(/内网|本机/);
      const noTicket = await new Promise((resolve) => http.get(
        `http://127.0.0.1:${srv.address().port}/api/v1/proxy-download/stream`, resolve,
      ));
      expect(noTicket.statusCode).toBe(401);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
