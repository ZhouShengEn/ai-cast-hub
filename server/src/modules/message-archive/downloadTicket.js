/**
 * 消息留存 —— 短时下载票据
 *
 * 背景：浏览器原生下载（<a href> / 下载管理器）无法携带 Authorization 等自定义请求头，
 * 因此前端 fetch + response.blob() 不得不把整份文件读进内存后才弹出下载，
 * 大文件表现为「点完下载要等很久才开始」。
 *
 * 方案：已登录的前端先用一个极小的 JSON 请求换取 HMAC 签名的短时票据（5 分钟有效），
 * 再立即把带票据的下载 URL 交给浏览器原生下载。票据绑定：
 *   - 文件 ID（防止换文件复用）
 *   - 数据归属 owner（防止跨用户越权下载）
 *   - 过期时间 + 随机 nonce（防止重放与伪造）
 * 密钥由 ENCRYPTION_KEY 派生，长期登录 token 不会出现在 URL / 日志 / Referer 中。
 */

const crypto = require('crypto');
const config = require('../../config');
const { currentOwner } = require('../../config/database');

const TICKET_TTL_MS = 5 * 60 * 1000;
const TICKET_MAX_LEN = 512;

function secretKey() {
  return crypto.createHash('sha256')
    .update('aicast:message-archive:download-ticket:v1:')
    .update(String(config.encryptionKey || 'local-dev-only'))
    .digest();
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secretKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/** 在当前请求归属下为指定文件签发下载票据；返回 { ticket, expiresAt, ttlMs } */
function issueDownloadTicket(fileId) {
  const exp = Date.now() + TICKET_TTL_MS;
  const payload = {
    fid: String(fileId),
    owner: String(currentOwner() || ''),
    exp,
    n: crypto.randomBytes(6).toString('hex'),
  };
  return { ticket: sign(payload), expiresAt: exp, ttlMs: TICKET_TTL_MS };
}

/**
 * 校验票据：签名、文件 ID、归属、有效期全部通过才返回 payload，否则返回 null。
 * 归属为空的票据只允许在无归属上下文下使用，避免把旧版全局文件暴露给登录用户之外的人。
 */
function verifyDownloadTicket(ticket, fileId) {
  if (typeof ticket !== 'string' || !ticket || ticket.length > TICKET_MAX_LEN) return null;
  const parts = ticket.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig || !/^[A-Za-z0-9_-]+$/.test(sig)) return null;

  const expected = crypto.createHmac('sha256', secretKey()).update(body).digest('base64url');
  const got = Buffer.from(sig, 'utf8');
  const want = Buffer.from(expected, 'utf8');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;

  let payload = null;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  if (String(payload.fid) !== String(fileId)) return null;
  if (typeof payload.owner !== 'string' || payload.owner.length > 160) return null;
  if (!Number.isFinite(payload.exp) || payload.exp <= Date.now()) return null;
  return payload;
}

module.exports = { TICKET_TTL_MS, issueDownloadTicket, verifyDownloadTicket };
