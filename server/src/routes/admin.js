/**
 * 平台管理员接口 —— 账户列表 / 删除普通账号
 *
 * 挂载于 /api/v1/admin，仅固定管理员账号可访问（全局 requestAuth + requireAdmin 双重校验）。
 *
 * GET    /accounts      账户列表（用户名、密码、创建时间、创建 IP、各模块磁盘占用）
 * DELETE /accounts/:id  删除非管理员账号并彻底清理该账号名下全部数据
 */

const express = require('express');
const requireAdmin = require('../middleware/requireAdmin');
const accountAdmin = require('../services/accountAdmin');

const router = express.Router();
router.use(requireAdmin);

router.get('/accounts', async (req, res, next) => {
  try {
    const list = await accountAdmin.listAccounts();
    res.json({ code: 0, data: { list, total: list.length }, message: 'ok' });
  } catch (err) {
    next(err);
  }
});

router.delete('/accounts/:id', async (req, res, next) => {
  try {
    const result = await accountAdmin.deleteAccount(req.params.id);
    if (!result.ok) {
      return res.status(result.status || 400).json({
        code: result.status || 400,
        data: null,
        message: result.message || '删除失败',
      });
    }
    res.json({
      code: 0,
      data: { deleted: result.deleted, freedBytes: result.freedBytes },
      message: result.message || '账户已删除',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
