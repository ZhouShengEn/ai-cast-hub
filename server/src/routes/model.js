/**
 * 模型管理路由
 *
 * GET    /list        — 获取所有可用模型列表 + 厂商配置状态
 * POST   /apikey      — 添加/更新 API Key（持久化到 dataStore，重启保留）
 * GET    /apikeys     — 列出已配置的 Key（不返回加密值）
 * DELETE /apikey/:id  — 删除 API Key
 */

const { Router } = require('express');
const { apiKeySchema } = require('../utils/validators');
const ApiKeyModel = require('../models/ApiKey');
const cryptoService = require('../services/cryptoService');
const adapter = require('../services/ai/adapter');
const catalog = require('../services/ai/modelCatalog');
const logger = require('../utils/logger');

const router = Router();

/** 对外暴露的安全字段（不返回明文/密文 Key，只返回脱敏标识） */
function serializeKey(record, activeIdByProvider) {
  const active = typeof record.is_active === 'boolean'
    ? record.is_active
    : (!activeIdByProvider || activeIdByProvider.get(record.provider) === record.id);
  return {
    id: record.id,
    provider: record.provider,
    label: record.key_label || '',
    keyHint: record.key_hint || '',
    active,
    createdAt: record.created_at || record.updated_at || null,
    updatedAt: record.updated_at || record.created_at || null,
  };
}

/** 生成仅用于展示的脱敏标识，如 sk-****abcd */
function maskApiKey(apiKey) {
  const value = String(apiKey || '').trim();
  if (value.length <= 8) return `${value.slice(0, 2)}****`;
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

/**
 * GET /api/v1/model/list
 * 返回所有可用模型列表与厂商信息
 */
router.get('/catalog-version', (req, res) => {
  res.json({
    code: 0,
    data: { version: catalog.CATALOG_VERSION },
    message: 'ok',
  });
});

router.get('/list', async (req, res, next) => {
  try {
    const { models, providers, version } = adapter.getAllModels();
    // 附带已配置 Key 的标签，便于前端展示
    const keys = await ApiKeyModel.listAll();
    const activeKeys = keys.filter((k) => k.is_active === true);
    const labelMap = new Map(activeKeys.map((k) => [k.provider, k.key_label || '']));
    const hintMap = new Map(activeKeys.map((k) => [k.provider, k.key_hint || '']));
    const activeIdMap = new Map(activeKeys.map((k) => [k.provider, k.id]));
    const enriched = providers.map((p) => ({
      ...p,
      keyLabel: labelMap.get(p.provider) || '',
      keyHint: hintMap.get(p.provider) || '',
      activeKeyId: activeIdMap.get(p.provider) || null,
    }));

    res.json({
      code: 0,
      data: { models, providers: enriched, version },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/model/apikey
 * 添加或更新 API Key
 * Body: { provider, apiKey, label? }
 */
router.post('/apikey', async (req, res, next) => {
  try {
    const { provider, apiKey, label } = apiKeySchema.parse(req.body || {});
    const providerName = String(provider).trim().toLowerCase();

    if (!catalog.isKnownProvider(providerName)) {
      return res.status(400).json({
        code: 400,
        data: null,
        message: `不支持的厂商：${provider}（支持：${catalog.PROVIDERS.map((p) => p.provider).join(' / ')}）`,
      });
    }

    // 加密 API Key
    const encryptedKey = cryptoService.encryptApiKey(apiKey);
    const cleanLabel = typeof label === 'string' ? label.trim().slice(0, 60) : '';

    // 持久化到 dataStore
    const record = await ApiKeyModel.save(providerName, encryptedKey, cleanLabel, maskApiKey(apiKey));

    // 只有新 Key 为生效状态时才热更新 Provider（备用 Key 不覆盖当前会话）
    if (record.is_active === true) adapter.refreshProvider(providerName, apiKey);

    logger.info(`[Model] API Key 已配置: provider=${providerName} label=${cleanLabel}`);

    const serialized = serializeKey(record);
    res.json({
      code: 0,
      data: { ...serialized, key: serialized },
      message: 'API Key 已保存',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/model/apikeys
 * 列出所有已配置的 API Key（不返回加密值）
 */
router.get('/apikeys', async (req, res, next) => {
  try {
    await ApiKeyModel.ensureActiveFlags();
    const keys = await ApiKeyModel.listAll();
    const activeIdMap = new Map(keys.filter((k) => k.is_active === true).map((k) => [k.provider, k.id]));
    res.json({
      code: 0,
      data: { keys: keys.map((k) => serializeKey(k, activeIdMap)) },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/model/apikey/:id/activate
 * 切换某厂商当前生效的 Key（同厂商其余 Key 自动转为备用）
 */
router.put('/apikey/:id/activate', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ code: 400, data: null, message: 'Key ID 格式无效' });
    }
    const activated = await ApiKeyModel.setActive(id);
    if (!activated) {
      return res.status(404).json({ code: 404, data: null, message: 'API Key 不存在' });
    }
    adapter.refreshProvider(
      activated.provider,
      cryptoService.decryptApiKey(activated.encrypted_key)
    );
    logger.info(`[Model] 已切换生效 Key: id=${id} provider=${activated.provider}`);
    res.json({
      code: 0,
      data: { key: serializeKey(activated) },
      message: '已切换当前生效 Key',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/model/apikey/:id
 * 修改 API Key 备注（label）
 * Body: { label }
 */
router.put('/apikey/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ code: 400, data: null, message: 'Key ID 格式无效' });
    }
    const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 60) : '';
    const updated = await ApiKeyModel.updateLabel(id, label);
    if (!updated) {
      return res.status(404).json({ code: 404, data: null, message: 'API Key 不存在' });
    }
    logger.info(`[Model] API Key 备注已更新: id=${id} label=${label}`);
    res.json({
      code: 0,
      data: { key: serializeKey(updated) },
      message: '备注已保存',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/model/apikey/:id
 * 删除 API Key
 */
router.delete('/apikey/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({
        code: 400,
        data: null,
        message: 'Key ID 格式无效',
      });
    }

    const deleted = await ApiKeyModel.deleteById(id);

    if (!deleted) {
      return res.status(404).json({
        code: 404,
        data: null,
        message: 'API Key 不存在',
      });
    }

    // 若删除的是生效 Key，切到备用 Key；无备用则失效 Provider
    const replacement = deleted.replacement;
    if (replacement) {
      adapter.refreshProvider(replacement.provider, cryptoService.decryptApiKey(replacement.encrypted_key));
    } else {
      adapter.removeProvider(deleted.provider);
    }
    logger.info(`[Model] API Key 已删除: id=${id} provider=${deleted.provider}`);

    res.json({
      code: 0,
      data: { replacement: replacement ? serializeKey(replacement) : null },
      message: 'API Key 已删除',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
