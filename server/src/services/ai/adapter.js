/**
 * 统一 AI 适配器
 *
 * - 根据 model 标识 (格式: {provider}:{modelName}) 路由到对应 Provider
 * - 提供统一的流式/非流式对话接口
 * - 初始化时加载所有可用 Provider 实例
 */

const logger = require('../../utils/logger');
const cryptoService = require('../cryptoService');
// 归属上下文（测试环境可能未提供该能力，此时按无归属处理）
const db = require('../../config/database');
const currentOwner = typeof db.currentOwner === 'function' ? db.currentOwner : () => null;
const ApiKeyModel = require('../../models/ApiKey');
const catalog = require('./modelCatalog');

// Provider 构造器映射
const providerConstructors = {
  openai: require('./providers/openai'),
  claude: require('./providers/claude'),
  gemini: require('./providers/gemini'),
  qwen: require('./providers/qwen'),
  ernie: require('./providers/ernie'),
  deepseek: require('./providers/deepseek'),
  glm: require('./providers/glm'),
};

/**
 * Provider 实例缓存：Map<归属键, Map<provider 名称, 实例>>。
 * 归属键为当前请求的数据归属（登录用户 / 设备），空串表示无归属的全局数据。
 * 不同用户各自配置的 API Key 互不影响。
 */
const providerInstances = new Map();

function instanceKey() {
  return currentOwner() || '';
}

function instancesFor(key) {
  let map = providerInstances.get(key);
  if (!map) {
    map = new Map();
    providerInstances.set(key, map);
  }
  return map;
}

/**
 * 初始化所有 Provider 实例
 * 从数据库加载已配置的 API Key，为每个 provider 创建实例
 * @returns {Promise<void>}
 */
async function initializeProviders() {
  try {
    // 历史数据兼容：确保每个厂商有一条生效 Key
    await ApiKeyModel.ensureActiveFlags();
    // 遍历所有已知 provider，从数据库查询对应的 API Key
    for (const [providerName, Constructor] of Object.entries(providerConstructors)) {
      try {
        const keyRecord = await ApiKeyModel.findByProvider(providerName);
        if (!keyRecord) {
          logger.debug(`[AI Adapter] Provider "${providerName}" 未配置 API Key，将在运行时跳过`);
          continue;
        }
        const decryptedKey = cryptoService.decryptApiKey(keyRecord.encrypted_key);
        const instance = new Constructor({ apiKey: decryptedKey });
        instancesFor('').set(providerName, instance);
        logger.info(`[AI Adapter] Provider "${providerName}" 已初始化`);
      } catch (err) {
        logger.warn(`[AI Adapter] Provider "${providerName}" 初始化失败: ${err.message}`);
      }
    }

    logger.info(`[AI Adapter] 已初始化 ${instancesFor('').size} 个 Provider`);
  } catch (err) {
    logger.warn(`[AI Adapter] 初始化 Providers 失败（可能数据库未就绪）: ${err.message}`);
  }
}

/**
 * 根据 model 标识解析 provider 和 modelName
 * 格式: "openai:gpt-4o" → { provider: "openai", modelName: "gpt-4o" }
 * @param {string} modelId - 模型标识
 * @returns {{ provider: string, modelName: string }}
 */
function parseModelId(modelId) {
  const colonIdx = modelId.indexOf(':');
  if (colonIdx === -1) {
    // 默认当作 openai 处理
    return { provider: 'openai', modelName: modelId };
  }
  return {
    provider: modelId.substring(0, colonIdx),
    modelName: modelId.substring(colonIdx + 1),
  };
}

/**
 * 按 provider 名称获取 Provider 实例
 * @param {string} providerName - Provider 名称
 * @returns {object|null} Provider 实例或 null
 */
function route(providerName) {
  const key = instanceKey();
  const instance = instancesFor(key).get(providerName);
  if (instance) return instance;
  // 设备身份（App 端服务器模式 AI 对话）没有自己的 API Key 时，沿用升级前遗留的全局 Key
  if (key.startsWith('d:')) {
    const fallback = instancesFor('').get(providerName);
    if (fallback) return fallback;
  }
  if (!instance) {
    logger.warn(`[AI Adapter] Provider "${providerName}" 不可用`);
    return null;
  }
  return instance;
}

/**
 * 流式对话（AsyncGenerator）
 * @param {Array<object>} messages - 消息数组 [{role, content}]
 * @param {object} options - { model, max_tokens, temperature }
 * @returns {AsyncGenerator<string>} token 生成器
 */
/** AI 首字/空闲超时与总超时保护（毫秒），可通过环境变量调整 */
const AI_IDLE_TIMEOUT_MS = Math.max(5000, Number(process.env.AI_IDLE_TIMEOUT_MS) || 60000);
const AI_TOTAL_TIMEOUT_MS = Math.max(10000, Number(process.env.AI_TOTAL_TIMEOUT_MS) || 10 * 60 * 1000);

/** 判断错误是否适合在「尚未输出任何 token」时重试 */
function isRetryableAiError(err) {
  if (!err) return false;
  const status = Number(err.status || err.statusCode || (err.response && err.response.status));
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const code = String(err.code || err.name || '');
  return ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_SOCKET', 'APIConnectionError', 'APIConnectionTimeoutError'].includes(code);
}

/**
 * 流式对话（带超时保护 + 首 token 前自动重试一次）
 */
async function* chat(messages, options = {}) {
  const modelId = options.model || 'openai:gpt-6.3';
  const { provider: providerName, modelName } = parseModelId(modelId);

  const provider = await resolveProvider(providerName);
  if (!provider) {
    throw new Error(`Provider "${providerName}" 不可用，请先配置对应的 API Key`);
  }

  const chatOptions = { ...options, model: modelName };
  const callerSignal = options.signal || null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const onCallerAbort = () => controller.abort();
    if (callerSignal) {
      if (callerSignal.aborted) controller.abort();
      else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
    const totalTimer = setTimeout(() => controller.abort(), AI_TOTAL_TIMEOUT_MS);
    if (totalTimer.unref) totalTimer.unref();
    let idleTimer = setTimeout(() => controller.abort(), AI_IDLE_TIMEOUT_MS);
    if (idleTimer.unref) idleTimer.unref();

    let yieldedAny = false;
    try {
      for await (const token of provider.chat(messages, { ...chatOptions, signal: controller.signal })) {
        if (callerSignal && callerSignal.aborted) return;
        yieldedAny = true;
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => controller.abort(), AI_IDLE_TIMEOUT_MS);
        if (idleTimer.unref) idleTimer.unref();
        yield token;
      }
      return;
    } catch (err) {
      if (callerSignal && callerSignal.aborted) return;
      const timedOut = controller.signal.aborted && !(callerSignal && callerSignal.aborted);
      if (timedOut) {
        throw new Error('AI 响应超时，请稍后重试');
      }
      if (!yieldedAny && attempt === 0 && isRetryableAiError(err)) {
        logger.warn(`[AI Adapter] provider=${providerName} 首次请求失败(${err.message})，准备重试一次`);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(totalTimer);
      clearTimeout(idleTimer);
      if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

/**
 * 非流式对话
 * @param {Array<object>} messages - 消息数组
 * @param {object} options - { model, max_tokens, temperature }
 * @returns {Promise<string>} 完整响应内容
 */
async function chatSync(messages, options = {}) {
  const modelId = options.model || 'openai:gpt-6.3';
  const { provider: providerName, modelName } = parseModelId(modelId);

  const provider = await resolveProvider(providerName);
  if (!provider) {
    throw new Error(`Provider "${providerName}" 不可用，请先配置对应的 API Key`);
  }

  const chatOptions = { ...options, model: modelName };
  return provider.chatSync(messages, chatOptions);
}

/**
 * 计数 Token
 * @param {Array<object>} messages - 消息数组
 * @param {string} modelId - 模型标识
 * @returns {Promise<number>} token 数量
 */
async function countTokens(messages, modelId) {
  const { provider: providerName } = parseModelId(modelId);
  const provider = await resolveProvider(providerName);
  if (!provider) {
    // 降级估算
    let totalChars = 0;
    for (const msg of messages) {
      totalChars += (msg.content || '').length;
    }
    return Math.ceil(totalChars / 4);
  }
  return provider.countTokens(messages, modelId);
}

/**
 * 获取当前已配置的所有 Provider 实例
 * @returns {Map<string, object>}
 */
/**
 * 取得当前归属下可用的 Provider 实例；尚未创建时按该归属下已生效的 API Key 懒加载创建。
 * @returns {Promise<object|null>}
 */
async function resolveProvider(providerName) {
  const existing = route(providerName);
  if (existing) return existing;
  const Constructor = providerConstructors[providerName];
  if (!Constructor) return null;
  try {
    const keyRecord = await ApiKeyModel.findActiveByProvider(providerName);
    if (!keyRecord) return null;
    const instance = new Constructor({ apiKey: cryptoService.decryptApiKey(keyRecord.encrypted_key) });
    instancesFor(instanceKey()).set(providerName, instance);
    return instance;
  } catch (err) {
    logger.warn(`[AI Adapter] Provider "${providerName}" 初始化失败: ${err.message}`);
    return null;
  }
}

function getProviderInstances() {
  return instancesFor(instanceKey());
}

/**
 * 动态添加/刷新 Provider 实例（当 API Key 被配置后）
 * @param {string} providerName - Provider 名称
 * @param {string} apiKey - API Key 明文
 */
function refreshProvider(providerName, apiKey) {
  const Constructor = providerConstructors[providerName];
  if (!Constructor) {
    throw new Error(`未知 Provider: ${providerName}`);
  }
  const instance = new Constructor({ apiKey });
  instancesFor(instanceKey()).set(providerName, instance);
  logger.info(`[AI Adapter] Provider "${providerName}" 已刷新`);
}

/**
 * 移除 Provider 实例（当 API Key 被删除时调用）
 * @param {string} providerName - Provider 名称
 */
function removeProvider(providerName) {
  const existed = instancesFor(instanceKey()).delete(providerName);
  if (existed) {
    logger.info(`[AI Adapter] Provider "${providerName}" 已失效`);
  }
}

/**
 * 获取所有可用模型列表（扁平模型数组 + 厂商分组信息）
 * @returns {{models: Array<{id:string,provider:string,name:string,label:string,configured:boolean}>, providers: Array<{provider:string,label:string,configured:boolean,defaultModel:string}>}}
 */
function getAllModels() {
  const models = [];
  const providers = [];
  for (const meta of catalog.PROVIDERS) {
    const configured = providerInstances.has(meta.provider);
    const list = catalog.PROVIDER_MODELS[meta.provider] || [];
    for (const model of list) {
      // 已淘汰模型不进入下拉清单，但保留在目录数据中供版本比对
      if (model.retired) continue;
      models.push({
        id: `${meta.provider}:${model.name}`,
        provider: meta.provider,
        name: model.name,
        label: model.label || model.name,
        configured,
        releasedAt: model.releasedAt || '',
        inputPrice: model.inputPrice,
        outputPrice: model.outputPrice,
        contextWindow: model.contextWindow || 128000,
        latest: model.latest === true,
      });
    }
    providers.push({
      provider: meta.provider,
      label: meta.label,
      homepage: meta.homepage || '',
      configured,
      defaultModel: `${meta.provider}:${catalog.getDefaultModel(meta.provider)}`,
    });
  }
  return { models, providers, version: catalog.CATALOG_VERSION };
}

module.exports = {
  initializeProviders,
  route,
  chat,
  chatSync,
  countTokens,
  getProviderInstances,
  refreshProvider,
  removeProvider,
  getAllModels,
  parseModelId,
  isKnownProvider: catalog.isKnownProvider,
};
