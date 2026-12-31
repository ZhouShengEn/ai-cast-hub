/**
 * 请求认证与数据归属中间件
 *
 * 三类接口：
 * 1. 白名单接口（健康检查、设备注册 / 连接码、登录注册、磁力流播放）：不做认证；
 * 2. 公开的设备接口（投屏、App 消息、防盗等）：沿用设备认证（X-Device-UUID），数据不做隔离；
 * 3. 受保护接口（AI 对话、消息留存、Markdown、HTTP 调试、磁力下载、服务监控）：
 *    必须登录，按用户隔离数据。其中 AI 相关接口允许已注册的设备身份访问
 *    （App 端「服务器模式」AI 对话），数据按设备隔离。
 */

const deviceAuth = require('./deviceAuth');
const UserModel = require('../models/User');
const { runAsOwner } = require('../config/database');

/** 完全不认证的路径（精确匹配或其子路径） */
const PUBLIC_PATHS = [
  '/api/v1/health',
  '/api/v1/server/info',
  '/api/v1/device/register',
  '/api/v1/device/bind-by-code',
  '/api/v1/device/pair-code',
  '/api/v1/auth/register',
  '/api/v1/auth/login',
  // 磁力下载的流媒体 / 文件下载接口：<video>/<audio> 标签与下载链接无法携带自定义认证头，
  // 仅放行 GET 流接口（任务 UUID 不可枚举）；任务的创建/查询/删除等仍需登录。
  '/api/v1/magnet-tool/stream',
];

/** 需要登录且按用户隔离数据的接口前缀 */
const PROTECTED_PATHS = [
  '/api/v1/chat',
  '/api/v1/model',
  '/api/v1/stats',
  '/api/v1/message-archive',
  '/api/v1/markdown-tool',
  '/api/v1/http-tool',
  '/api/v1/magnet-tool',
  '/api/v1/server-monitor',
  '/api/v1/admin',
  '/api/v1/proxy-download',
];

/** 仅平台管理员可访问的接口前缀（服务监控 + 账户管理） */
const ADMIN_ONLY_PATHS = ['/api/v1/server-monitor', '/api/v1/admin'];

/** 受保护接口中，允许「仅设备身份」访问的部分（App 端服务器模式 AI 对话） */
const DEVICE_ALLOWED_PATHS = ['/api/v1/chat', '/api/v1/model', '/api/v1/stats'];

function matchesPrefix(path, prefix) {
  return path === prefix || path.startsWith(prefix + '/');
}

function unauthorized(res, message) {
  return res.status(401).json({ code: 401, data: null, message });
}

function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return match ? match[1].trim() : null;
}

/** 导出给前端约定保持一致（也用于单测） */
const authPolicy = { PUBLIC_PATHS, PROTECTED_PATHS, DEVICE_ALLOWED_PATHS, ADMIN_ONLY_PATHS, matchesPrefix };

/** 带短时票据的文件下载：由对应路由自行验签并恢复归属，故在此跳过 Bearer 校验 */
const TICKET_DOWNLOAD_RE = /^\/api\/v1\/message-archive\/files\/[^/]+\/download$/;
const PROXY_STREAM_RE = /^\/api\/v1\/proxy-download\/stream$/;

function requestAuth(req, res, next) {
  if (PUBLIC_PATHS.some((p) => (p === '/api/v1/health' ? req.path === p : matchesPrefix(req.path, p)))) {
    return next();
  }

  if (
    req.method === 'GET'
    && !req.headers.authorization
    && (TICKET_DOWNLOAD_RE.test(req.path) || PROXY_STREAM_RE.test(req.path))
    && typeof req.query.ticket === 'string'
    && req.query.ticket.length > 0
  ) {
    return next();
  }

  const token = tokenFromRequest(req);
  const isProtected = PROTECTED_PATHS.some((p) => matchesPrefix(req.path, p));

  if (token) {
    let found = null;
    try {
      found = UserModel.findSession(token);
    } catch (err) {
      return res.status(500).json({ code: 500, data: null, message: '认证服务异常' });
    }
    if (!found) return unauthorized(res, '登录已失效，请重新登录');
    const isAdmin = UserModel.isAdminUser(found.user);
    req.user = found.user;
    req.token = token;
    req.isAdmin = isAdmin;
    // 管理员专属接口（服务监控 / 账户管理）：普通账号即使已登录也一律拒绝
    if (ADMIN_ONLY_PATHS.some((p) => matchesPrefix(req.path, p)) && !isAdmin) {
      return res.status(403).json({
        code: 403,
        data: null,
        message: '权限不足：仅管理员可访问',
      });
    }
    // 整个请求链路在用户归属下执行：所有数据读写自动隔离到该用户
    return runAsOwner(`u:${found.user.id}`, () => next());
  }

  if (isProtected && !DEVICE_ALLOWED_PATHS.some((p) => matchesPrefix(req.path, p))) {
    return unauthorized(res, '请先登录');
  }

  // 无 token：按设备身份认证
  if (isProtected) {
    // 受保护接口中的 AI 相关部分：设备校验通过后，在「设备归属」下继续，数据按设备隔离
    return deviceAuth(req, res, () => runAsOwner(`d:${req.deviceUuid}`, () => next()));
  }
  return deviceAuth(req, res, next);
}

module.exports = requestAuth;
module.exports.authPolicy = authPolicy;
