/**
 * 反向代理下载 —— 目标地址安全检查（SSRF 防护）
 *
 * 服务器代替客户端访问外部地址，必须防止被当作内网探测 / 云元数据访问跳板：
 * 1. 仅允许 http / https，禁止 userinfo 与非常规端口；
 * 2. 先 DNS 解析，逐个校验所有 A / AAAA 记录，命中私网 / 回环 / 链路本地 / 保留段即拒绝；
 * 3. 实际发起连接时直接连已校验的 IP，并通过 Host 头 + TLS SNI 保留原主机名，
 *    避免「校验后 DNS 重绑定」绕过。
 *
 * allowPrivate 仅供本地单测使用，HTTP 路由永远以默认 false 调用。
 */

const dns = require('dns').promises;
const http = require('http');
const https = require('https');
const net = require('net');

const MAX_URL_LEN = 2048;
const DEFAULT_ALLOWED_PORTS = new Set([80, 443]);
const BLOCKED_HOSTS = new Set(['localhost', 'ip6-localhost', 'ip6-loopback']);

const keepAliveHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 16, maxFreeSockets: 4 });
const keepAliveHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 16, maxFreeSockets: 4 });

function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p) || Number(p) > 255)) return null;
  return ((Number(parts[0]) << 24) | (Number(parts[1]) << 16) | (Number(parts[2]) << 8) | Number(parts[3])) >>> 0;
}

function inCidr4(ipInt, base, bits) {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

/** 判断 IP 是否属于不可代理的内网 / 本机 / 保留地址 */
function isBlockedIp(rawIp) {
  let ip = String(rawIp || '').trim().toLowerCase();
  // IPv4-mapped IPv6（::ffff:127.0.0.1）拆出内嵌 IPv4 再判断
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) ip = mapped[1];

  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    if (n === null) return true;
    return (
      inCidr4(n, '0.0.0.0', 8) ||
      inCidr4(n, '10.0.0.0', 8) ||
      inCidr4(n, '100.64.0.0', 10) ||
      inCidr4(n, '127.0.0.0', 8) ||
      inCidr4(n, '169.254.0.0', 16) ||
      inCidr4(n, '172.16.0.0', 12) ||
      inCidr4(n, '192.0.0.0', 24) ||
      inCidr4(n, '192.168.0.0', 16) ||
      inCidr4(n, '198.18.0.0', 15) ||
      inCidr4(n, '224.0.0.0', 4) ||
      inCidr4(n, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    const clean = ip.replace(/^\[|\]$/g, '');
    if (clean === '::' || clean === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(clean)) return true; // fc00::/7 ULA
    if (/^fe[89ab][0-9a-f]:/.test(clean)) return true; // fe80::/10 link-local
    if (/^ff[0-9a-f]{2}:/.test(clean)) return true;     // ff00::/8 multicast
    if (/^2001:0?db8:/.test(clean)) return true;        // 2001:db8::/32 文档段
    return false;
  }
  return true;
}

function allowedPorts() {
  const custom = String(process.env.PROXY_DOWNLOAD_PORTS || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 65535);
  return custom.length ? new Set(custom) : DEFAULT_ALLOWED_PORTS;
}

function parseUrl(raw, { allowPrivate = false } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('请输入要下载的文件地址');
  const trimmed = raw.trim();
  if (trimmed.length > MAX_URL_LEN) throw new Error('地址过长，请确认粘贴的是完整下载链接');
  let url;
  try {
    url = new URL(trimmed);
  } catch (_) {
    throw new Error('地址格式不正确，请粘贴完整的 http:// 或 https:// 链接');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('仅支持 http / https 下载链接');
  }
  if (url.username || url.password) throw new Error('不支持在地址中携带用户名或密码');
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (!allowPrivate && !allowedPorts().has(port)) {
    throw new Error(`不允许访问端口 ${port}，仅开放 80 / 443`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw new Error('地址缺少主机名');
  if (!allowPrivate && (BLOCKED_HOSTS.has(host) || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal'))) {
    throw new Error('不允许代理本机或内网地址');
  }
  if (net.isIP(host)) {
    if (!allowPrivate && isBlockedIp(host)) throw new Error('不允许代理本机或内网地址');
    return { url, host, port, isHttps: url.protocol === 'https:', address: host, family: net.isIP(host) };
  }
  return { url, host, port, isHttps: url.protocol === 'https:', address: null, family: 0 };
}

/** 校验 URL 并解析出已确认安全的真实连接 IP */
async function resolveSafeTarget(raw, options = {}) {
  const { allowPrivate = false } = options;
  const target = parseUrl(raw, { allowPrivate });
  if (!allowPrivate && net.isIP(target.host)) {
    if (isBlockedIp(target.host)) throw new Error('不允许代理本机或内网地址');
    return { ...target, address: target.host, family: net.isIP(target.host) };
  }
  let records;
  try {
    records = await dns.lookup(target.host, { all: true, verbatim: true });
  } catch (_) {
    throw new Error('无法解析目标域名，请检查链接是否正确');
  }
  if (!records || !records.length) throw new Error('无法解析目标域名');
  // 所有解析结果都必须安全，杜绝一条公网 IP 混入内网 IP 的绕过
  if (!allowPrivate && records.some((r) => isBlockedIp(r.address))) {
    throw new Error('目标域名解析到内网 / 保留地址，已拒绝访问');
  }
  const chosen = records.find((r) => r.family === 4) || records[0];
  return { ...target, address: chosen.address, family: chosen.family };
}

/**
 * 向已校验目标发起请求（DNS 重绑定安全）：
 * 直接连目标 IP，Host 头与 TLS SNI 保留原主机名。
 */
async function openRemoteRequest(raw, { method = 'GET', headers = {}, timeoutMs = 20000, allowPrivate = false } = {}) {
  const target = await resolveSafeTarget(raw, { allowPrivate });
  const hostHeader = target.port === (target.isHttps ? 443 : 80)
    ? target.host
    : `${net.isIPv6(target.host) ? `[${target.host}]` : target.host}:${target.port}`;
  const reqHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: '*/*',
    'Accept-Encoding': 'identity',
    ...headers,
    Host: hostHeader,
  };
  const lib = target.isHttps ? https : http;
  const options = {
    hostname: target.address,
    port: target.port,
    path: `${target.url.pathname}${target.url.search}`,
    method,
    headers: reqHeaders,
    agent: target.isHttps ? keepAliveHttpsAgent : keepAliveHttpAgent,
    ...(target.isHttps ? { servername: net.isIPv6(target.host) ? undefined : target.host } : {}),
  };
  return new Promise((resolve, reject) => {
    const req = lib.request(options, (res) => resolve({ req, res, target }));
    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error('源站连接超时'), { code: 'ETIMEDOUT' }));
    });
    req.on('error', reject);
    req.end();
  });
}

/**
 * 规范化用户提供的凭据请求头（仅白名单字段，且总长度受限）。
 * 凭据只保存在内存凭证中、绝不写日志或历史；跨站重定向默认不转发。
 */
const ALLOWED_CREDENTIAL_HEADERS = new Set(['cookie', 'authorization', 'referer', 'x-auth-token']);
function sanitizeExtraHeaders(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  let total = 0;
  for (const [key, value] of Object.entries(raw)) {
    const lower = String(key || '').toLowerCase().trim();
    if (!ALLOWED_CREDENTIAL_HEADERS.has(lower)) continue;
    const text = String(value ?? '').replace(/[\r\n\0]/g, '').trim();
    if (!text) continue;
    total += text.length;
    if (total > 8192) throw new Error('自定义请求头过长');
    out[lower] = text;
  }
  return out;
}

/** 判断凭据是否允许发送到当前跳转目标（同源子域或 GitHub 官方 CDN） */
function credentialScopeAllows(initialHost, targetHost) {
  const a = String(initialHost || '').toLowerCase();
  const b = String(targetHost || '').toLowerCase();
  if (!a || !b || a === b || b.endsWith(`.${a}`)) return true;
  if (a === 'github.com' || a.endsWith('.github.com')) {
    return b === 'githubusercontent.com' || b.endsWith('.githubusercontent.com');
  }
  return false;
}

/** 跟随重定向（每一跳都重新做 SSRF 校验），返回最终响应 */
async function openWithRedirects(raw, {
  method = 'GET', headers = {}, extraHeaders = {}, timeoutMs = 20000,
  maxRedirects = 5, allowPrivate = false,
} = {}) {
  let current = raw;
  const initialHost = parseUrl(raw, { allowPrivate }).host;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const targetHost = parseUrl(current, { allowPrivate }).host;
    const scoped = credentialScopeAllows(initialHost, targetHost) ? extraHeaders : {};
    const opened = await openRemoteRequest(current, {
      method, headers: { ...headers, ...scoped }, timeoutMs, allowPrivate,
    });
    const status = opened.res.statusCode || 0;
    const location = opened.res.headers.location;
    if (status >= 300 && status < 400 && location) {
      opened.res.resume();
      opened.req.destroy();
      if (hop === maxRedirects) throw new Error('源站重定向次数过多');
      current = new URL(location, opened.target.url).toString();
      continue;
    }
    return { ...opened, finalUrl: current };
  }
  throw new Error('源站重定向次数过多');
}

/** 释放 keep-alive 连接池（供测试收尾使用） */
function destroyAgents() {
  keepAliveHttpAgent.destroy();
  keepAliveHttpsAgent.destroy();
}

module.exports = {
  isBlockedIp,
  parseUrl,
  resolveSafeTarget,
  openRemoteRequest,
  openWithRedirects,
  sanitizeExtraHeaders,
  credentialScopeAllows,
  destroyAgents,
  MAX_URL_LEN,
};
