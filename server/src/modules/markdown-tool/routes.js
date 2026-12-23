/**
 * Markdown 在线工具 — REST API
 * 挂载于 /api/v1/markdown-tool，复用全局设备认证。
 *
 * GET    /files            文件列表（含正文）
 * POST   /files            新建文件 { title, content?, folderId? }
 * PUT    /files/:id        保存文件 { title?, content? }
 * DELETE /files/:id        删除文件
 * GET    /folders          目录列表
 * POST   /folders          新建目录 { name, parentId? }
 * PUT    /folders/:id      更新目录 { name?, parentId? }
 * DELETE /folders/:id      删除目录（子目录与文件回退父级）
 * POST   /reorder          同层排序 { kind: 'file'|'folder', ids: [] }
 */

const { Router } = require('express');
const store = require('./store');

const router = Router();

const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message });
const fail = (res, status, message) =>
  res.status(status).json({ code: status, data: null, message });

function failByError(res, error) {
  if (error === '文件不存在' || error === '目录不存在') return fail(res, 404, error);
  return fail(res, 400, error);
}

// ---------- 文件 ----------
router.get('/files', (req, res) => {
  ok(res, { list: store.listFiles() });
});

router.get('/files/:id', (req, res) => {
  const file = store.getFile(req.params.id);
  if (!file) return fail(res, 404, '文件不存在');
  ok(res, { file });
});

router.post('/files', (req, res) => {
  const result = store.createFile(req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { file: result.file }, '文件已创建');
});

router.put('/files/:id', (req, res) => {
  const result = store.updateFile(req.params.id, req.body || {});
  if (result.error) return failByError(res, result.error);
  ok(res, { file: result.file }, '文件已保存');
});

router.delete('/files/:id', (req, res) => {
  const result = store.deleteFile(req.params.id);
  if (result.error) return failByError(res, result.error);
  ok(res, result, '文件已删除');
});

// ---------- 目录 ----------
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

// ---------- 排序 ----------
router.post('/reorder', (req, res) => {
  const body = req.body || {};
  // 目录/文档混排：entries = [{ kind, id, sortOrder }]，两类共享统一排序序号
  if (Array.isArray(body.entries)) {
    const result = store.reorderMixed(body.entries);
    if (result.error) return fail(res, 400, result.error);
    return ok(res, result, '排序已保存');
  }
  const kind = body.kind === 'folder' ? 'folder' : 'file';
  const ids = Array.isArray(body.ids) ? body.ids : body.order;
  if (!Array.isArray(ids)) return fail(res, 400, '排序参数无效');
  const result = store.reorder(kind, ids);
  if (result.error) return fail(res, 400, result.error);
  ok(res, result, '排序已保存');
});

module.exports = router;
