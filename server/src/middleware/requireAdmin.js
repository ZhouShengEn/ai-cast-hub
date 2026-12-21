/**
 * 平台管理员权限中间件
 * 仅允许固定管理员账号访问（基于登录会话 user + isAdminUser 判定）。
 */
const UserModel = require('../models/User');

function requireAdmin(req, res, next) {
  const isAdmin = req.isAdmin === true || UserModel.isAdminUser(req.user);
  if (!isAdmin) {
    return res.status(403).json({
      code: 403,
      data: null,
      message: '权限不足：仅管理员可访问',
    });
  }
  req.isAdmin = true;
  return next();
}

module.exports = requireAdmin;
