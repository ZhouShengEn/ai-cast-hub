/**
 * HTTP 接口调试工具 — REST API 路由
 *
 * 挂载于 /api/v1/http-tool（在 src/routes/index.js 中挂载）。
 * 复用全局 deviceAuth（src/index.js 统一包裹），此处不做账号/权限隔离：
 * 按产品要求全站共享同一份接口列表与请求记录。
 *
 * 约定响应：{ code:0, data, message }，错误 code 非 0。
 *
 * 目录:
 *   GET    /folders           目录列表（扁平，根目录为虚拟目录不入列表）
 *   POST   /folders           新建目录 { name, parentId? }
 *   PUT    /folders/:id       编辑目录 { name?, parentId? }（根目录禁止编辑）
 *   DELETE /folders/:id       删除目录（根目录禁止删除；目录下接口/子目录上移）
 *
 * 接口:
 *   GET    /apis              接口列表
 *   POST   /apis              新增接口 { ..., folderId? }（默认根目录）
 *   PUT    /apis/:id          更新接口（改名/改参数/移动到目录）
 *   DELETE /apis/:id          删除接口
 *   POST   /apis/:id/copy     复制接口 { folderId?, name? }
 *   POST   /apis/:id/move     移动接口 { folderId }
 *   GET    /export            一键导出（目录 + 接口 JSON）
 *   POST   /import            一键导入（导出格式；支持 mode: merge / replace）
 *
 * 请求记录:
 *   GET    /records           请求记录（时间倒序）
 *   POST   /records           追加一条请求记录
 *   DELETE /records/:id       删除单条记录
 *   DELETE /records           清空全部记录
 */

const { Router } = require('express');
const store = require('./store');

const router = Router();

const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message });
const fail = (res, status, message) =>
  res.status(status).json({ code: status, data: null, message });

function failByError(res, error) {
  if (error === '接口不存在' || error === '目录不存在') return fail(res, 404, error);
  if (/根目录/.test(error)) return fail(res, 403, error);
  return fail(res, 400, error);
}

// ============================================================
// 目录
// ============================================================

router.get('/folders', (req, res) => {
  ok(res, { list: store.listFolders() });
});

router.post('/folders', (req, res) => {
  const result = store.createFolder(req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { folder: result.folder }, '目录已创建');
});

router.put('/folders/:id', (req, res) => {
  const result = store.updateFolder(req.params.id, req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { folder: result.folder }, '目录已更新');
});

router.delete('/folders/:id', (req, res) => {
  const result = store.deleteFolder(req.params.id);
  if (result.error) return failByError(res, result.error);
  ok(res, result, '目录已删除');
});

// ============================================================
// 接口列表
// ============================================================

router.get('/apis', (req, res) => {
  ok(res, { list: store.listApis() });
});

router.post('/apis', (req, res) => {
  const result = store.saveApi(req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { api: result.api }, '接口已保存');
});

router.put('/apis/:id', (req, res) => {
  const result = store.saveApi(req.body || {}, req.params.id);
  if (result.error) return failByError(res, result.error);
  ok(res, { api: result.api }, '接口已更新');
});

router.delete('/apis/:id', (req, res) => {
  const result = store.deleteApi(req.params.id);
  if (result.error) return failByError(res, result.error);
  ok(res, {}, '接口已删除');
});

router.post('/apis/:id/copy', (req, res) => {
  const result = store.copyApi(req.params.id, req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { api: result.api }, '接口已复制');
});

router.post('/apis/:id/move', (req, res) => {
  const result = store.moveApi(req.params.id, req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { api: result.api }, '接口已移动');
});

/** 拖拽排序：目录 */
router.post('/folders/:id/reorder', (req, res) => {
  const { parentId = null, beforeId = null } = req.body || {};
  const result = store.reorderFolder(req.params.id, parentId, beforeId);
  if (result.error) return failByError(res, result.error);
  ok(res, { list: result.folders }, '目录顺序已更新');
});

/** 拖拽排序：接口 */
router.post('/apis/:id/reorder', (req, res) => {
  const { folderId = null, beforeId = null } = req.body || {};
  const result = store.reorderApi(req.params.id, folderId, beforeId);
  if (result.error) return failByError(res, result.error);
  ok(res, { list: result.apis }, '接口顺序已更新');
});

// ============================================================
// 一键导出 / 导入
// ============================================================

router.get('/export', (req, res) => {
  ok(res, store.exportData());
});

router.post('/import', (req, res) => {
  const mode = req.query.mode === 'replace' || req.body?.mode === 'replace' ? 'replace' : 'merge';
  const result = store.importData(req.body || {}, { mode });
  if (result.error) return failByError(res, result.error);
  const parts = [`新增目录 ${result.foldersAdded} 个`, `导入接口 ${result.apisAdded} 个`];
  if (result.apisSkipped) parts.push(`跳过重复 ${result.apisSkipped} 个`);
  ok(res, result, `导入完成：${parts.join('，')}`);
});

// ============================================================
// 请求记录
// ============================================================

router.get('/records', (req, res) => {
  // 默认返回摘要（不含大体积 body/responseBody），详情通过 GET /records/:id 懒加载；
  // 兼容旧客户端可通过 ?full=1 取完整列表。
  const full = req.query.full === '1' || req.query.full === 'true';
  ok(res, { list: store.listRecords({ summary: !full }) });
});

router.get('/records/:id', (req, res) => {
  const record = store.getRecord(req.params.id);
  if (!record) return fail(res, 404, '记录不存在');
  ok(res, { record });
});

router.post('/records', (req, res) => {
  const result = store.addRecord(req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { record: result.record }, '记录已保存');
});

router.delete('/records/:id', (req, res) => {
  const result = store.deleteRecord(req.params.id);
  if (result.error) return failByError(res, result.error);
  ok(res, {}, '记录已删除');
});

// 清空全部记录（注意：该路由必须放在 /records/:id 之后，避免 clear 被当成 id）
router.delete('/records', (req, res) => {
  store.clearRecords();
  ok(res, {}, '记录已清空');
});

module.exports = router;
