/**
 * 反向代理下载 —— 短时下载凭证
 *
 * 浏览器原生下载（<a href download>）无法携带 Authorization 头，
 * 因此由已登录的「解析地址」接口签发一次性 / 短时随机凭证，
 * 再把 /api/v1/proxy-download/stream?ticket=<opaque> 交给浏览器下载管理器。
 *
 * 凭证本身是 144bit 随机数，不包含源站 URL / 签名参数 / token，
 * 避免泄露到浏览器历史、Referer 或日志文件；仅在服务端内存中保存映射，
 * 10 分钟后自动失效（流式下载一旦开始，连接本身不受过期影响）。
 */

const crypto = require('crypto');
const { currentOwner } = require('../../config/database');

const TICKET_TTL_MS = 10 * 60 * 1000;
const TICKETS = new Map();

function prune(now = Date.now()) {
  for (const [token, entry] of TICKETS) {
    if (entry.exp <= now) TICKETS.delete(token);
  }
}

/** 签发短时下载凭证 */
function issueProxyTicket({ url, fileName, mimeType, size, multiConnection, connections, extraHeaders = {}, historyId = null }) {
  const now = Date.now();
  prune(now);
  const token = crypto.randomBytes(18).toString('base64url');
  const owner = String(currentOwner() || '');
  const entry = {
    url: String(url),
    fileName: String(fileName || 'download'),
    mimeType: mimeType || 'application/octet-stream',
    size: Number(size) || 0,
    multiConnection: !!multiConnection,
    connections: Number(connections) || 1,
    // 凭据仅驻留内存并随凭证一次性消费，不写入 store.json / 历史 / 日志
    extraHeaders,
    historyId,
    owner,
    exp: now + TICKET_TTL_MS,
  };
  TICKETS.set(token, entry);
  return {
    ticket: token,
    downloadUrl: `/api/v1/proxy-download/stream?ticket=${encodeURIComponent(token)}`,
    expiresAt: entry.exp,
    ttlMs: TICKET_TTL_MS,
  };
}

/** 校验并取出凭证；可传入 owner 做归属校验（匿名流式请求仅凭不可枚举凭证） */
function verifyProxyTicket(token, owner = null) {
  if (typeof token !== 'string' || !token || token.length > 128) return null;
  prune();
  const entry = TICKETS.get(token);
  if (!entry || entry.exp <= Date.now()) return null;
  if (owner != null && String(entry.owner || '') !== String(owner || '')) return null;
  return entry;
}

/** 一次性消费凭证（避免同一个下载链接被反复触发多路代理消耗带宽） */
function consumeProxyTicket(token) {
  const entry = verifyProxyTicket(token);
  if (entry) TICKETS.delete(token);
  return entry;
}

module.exports = { TICKET_TTL_MS, issueProxyTicket, verifyProxyTicket, consumeProxyTicket };
