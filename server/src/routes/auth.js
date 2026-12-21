/**
 * 认证路由 —— 注册 / 登录 / 当前用户 / 退出登录
 *
 * 挂载于 /api/v1/auth，全部跳过设备认证与请求归属，自行解析 Bearer Token。
 */

const express = require('express');
const UserModel = require('../models/User');
const { claimLegacyData } = require('../services/legacyClaim');

const router = express.Router();

/** 登录 / 注册的简单限流：同一 IP 每分钟最多 10 次，防止暴力尝试密码 */
const ATTEMPT_LIMIT = 10;
const WINDOW_MS = 60 * 1000;
const attempts = new Map();

function tooManyAttempts(ip) {
  const now = Date.now();
  const record = attempts.get(ip);
  if (!record || record.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  record.count += 1;
  return record.count > ATTEMPT_LIMIT;
}

// 定期清理过期的限流记录，避免 Map 无限增长
setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of attempts) {
    if (record.resetAt <= now) attempts.delete(ip);
  }
}, WINDOW_MS).unref?.();

function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return match ? match[1].trim() : null;
}

function ok(res, data, message = 'ok') {
  return res.json({ code: 0, data, message });
}

function fail(res, status, message) {
  return res.status(status).json({ code: status, data: null, message });
}

router.post('/register', (req, res) => {
  if (tooManyAttempts(req.ip)) return fail(res, 429, '操作过于频繁，请稍后再试');

  const { username, password } = req.body || {};
  const usernameError = UserModel.validateUsername(username);
  if (usernameError) return fail(res, 400, usernameError);
  if (UserModel.isReservedAdminUsername(username)) {
    return fail(res, 403, '该用户名为系统管理员保留，不可注册');
  }
  const passwordError = UserModel.validatePassword(password);
  if (passwordError) return fail(res, 400, passwordError);

  const result = UserModel.create(username, password, { ip: req.ip || req.socket?.remoteAddress || '' });
  if (result.error) return fail(res, 409, result.error);

  // 第一个注册的账号继承升级前已存在的全部业务数据（AI 对话、消息留存、Markdown、HTTP 调试、磁力历史、API Key）
  claimLegacyData(result.user.id);

  const token = UserModel.createSession(result.user.id);
  return ok(res, { token, user: UserModel.publicUser(result.user) }, '注册成功');
});

router.post('/login', (req, res) => {
  if (tooManyAttempts(req.ip)) return fail(res, 429, '操作过于频繁，请稍后再试');

  const { username, password } = req.body || {};
  // 管理员账号登录前同步一次安全配置（确保密码/角色始终与 ADMIN_USERNAME / ADMIN_PASSWORD 一致）
  if (UserModel.isReservedAdminUsername(username)) UserModel.ensureAdmin();
  const user = UserModel.authenticate(username, password, { ip: req.ip || req.socket?.remoteAddress || '' });
  if (!user) return fail(res, 401, '用户名或密码错误');

  const token = UserModel.createSession(user.id);
  return ok(res, { token, user: UserModel.publicUser(user) }, '登录成功');
});

router.get('/me', (req, res) => {
  const found = UserModel.findSession(tokenFromRequest(req));
  if (!found) return fail(res, 401, '未登录或登录已失效');
  return ok(res, { user: UserModel.publicUser(found.user) });
});

router.post('/logout', (req, res) => {
  const token = tokenFromRequest(req);
  if (token) UserModel.deleteSession(token);
  return ok(res, null, '已退出登录');
});

module.exports = router;
