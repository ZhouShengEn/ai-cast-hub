/**
 * AI 模型目录（集中维护各厂商最新 / 常用模型列表）
 *
 * 所有 Provider、adapter、前端模型下拉框都从这里取数据，避免多处硬编码不同步。
 * 模型标识格式：`{provider}:{modelName}`（例如 `openai:gpt-6.3`）。
 *
 * 每个模型条目支持以下元数据：
 *  - name / label        模型标识与展示名
 *  - releasedAt          发布时间（YYYY-MM）
 *  - inputPrice          输入单价（美元 / 百万 tokens）
 *  - outputPrice         输出单价（美元 / 百万 tokens）
 *  - contextWindow       最大上下文窗口（tokens）
 *  - latest             是否为最新旗舰（前端展示「最新」标签）
 *  - retired             是否已淘汰下线（列表默认不展示）
 */

/** 各厂商分组顺序与展示名称（homepage：开放平台官网，前端配置页可点击跳转） */
const PROVIDERS = [
  { provider: 'openai', label: 'OpenAI', homepage: 'https://platform.openai.com/' },
  { provider: 'claude', label: 'Claude (Anthropic)', homepage: 'https://console.anthropic.com/' },
  { provider: 'gemini', label: 'Gemini (Google)', homepage: 'https://aistudio.google.com/' },
  { provider: 'qwen', label: '通义千问', homepage: 'https://bailian.console.aliyun.com/' },
  { provider: 'ernie', label: '文心一言', homepage: 'https://console.bce.baidu.com/qianfan/' },
  { provider: 'deepseek', label: 'DeepSeek', homepage: 'https://platform.deepseek.com/' },
  { provider: 'glm', label: '智谱 GLM', homepage: 'https://open.bigmodel.cn/' },
];

/**
 * 便捷构造模型条目（统一补全元数据默认值）
 * @param {string} name
 * @param {string} label
 * @param {object} [meta]
 */
function m(name, label, meta = {}) {
  return {
    name,
    label,
    releasedAt: meta.releasedAt || '',
    inputPrice: typeof meta.inputPrice === 'number' ? meta.inputPrice : null,
    outputPrice: typeof meta.outputPrice === 'number' ? meta.outputPrice : null,
    contextWindow: meta.contextWindow || 128000,
    latest: meta.latest === true,
    retired: meta.retired === true,
    alias: meta.alias || '',
  };
}

/**
 * 各厂商模型（按推荐优先级排序，第一项为默认模型；跟随上游持续更新）
 * @type {Record<string, Array<object>>}
 */
const PROVIDER_MODELS = {
  openai: [
    m('gpt-6.3', 'GPT-6.3（旗舰）', { releasedAt: '2026-11', inputPrice: 2.5, outputPrice: 10, contextWindow: 1000000, latest: true }),
    m('gpt-6.3-pro', 'GPT-6.3 Pro', { releasedAt: '2026-11', inputPrice: 15, outputPrice: 60, contextWindow: 1000000, latest: true }),
    m('gpt-6.3-mini', 'GPT-6.3 Mini', { releasedAt: '2026-11', inputPrice: 0.6, outputPrice: 2.4, contextWindow: 400000 }),
    m('gpt-6-astra', 'GPT-6 Astra', { releasedAt: '2026-09', inputPrice: 2.5, outputPrice: 10, contextWindow: 400000, retired: true }),
    m('gpt-5.6-sol', 'GPT-5.6 Sol', { releasedAt: '2026-07', inputPrice: 1.25, outputPrice: 5, contextWindow: 256000 }),
    m('gpt-5.6-terra', 'GPT-5.6 Terra', { releasedAt: '2026-07', inputPrice: 1.25, outputPrice: 5, contextWindow: 256000 }),
    m('gpt-5.6-luna', 'GPT-5.6 Luna', { releasedAt: '2026-07', inputPrice: 0.5, outputPrice: 1.5, contextWindow: 256000 }),
    m('gpt-5', 'GPT-5', { releasedAt: '2025-08', inputPrice: 1.25, outputPrice: 10, contextWindow: 128000 }),
    m('gpt-5-mini', 'GPT-5 mini', { releasedAt: '2025-08', inputPrice: 0.25, outputPrice: 2, contextWindow: 128000 }),
    m('gpt-5-nano', 'GPT-5 nano', { releasedAt: '2025-08', inputPrice: 0.05, outputPrice: 0.4, contextWindow: 128000 }),
    m('gpt-4o', 'GPT-4o', { releasedAt: '2024-05', inputPrice: 2.5, outputPrice: 10, contextWindow: 128000, retired: true }),
    m('gpt-4o-mini', 'GPT-4o mini', { releasedAt: '2024-07', inputPrice: 0.15, outputPrice: 0.6, contextWindow: 128000, retired: true }),
  ],
  claude: [
    m('claude-fable-5-2', 'Claude Fable 5.2', { releasedAt: '2026-10', inputPrice: 5, outputPrice: 25, contextWindow: 1000000, latest: true }),
    m('claude-opus-5-5', 'Claude Opus 5.5', { releasedAt: '2026-09', inputPrice: 5, outputPrice: 25, contextWindow: 200000, latest: true }),
    m('claude-sonnet-5-5', 'Claude Sonnet 5.5', { releasedAt: '2026-09', inputPrice: 3, outputPrice: 15, contextWindow: 200000 }),
    m('claude-haiku-5-5', 'Claude Haiku 5.5', { releasedAt: '2026-09', inputPrice: 1, outputPrice: 5, contextWindow: 200000 }),
    m('claude-opus-5', 'Claude Opus 5', { releasedAt: '2026-05', inputPrice: 5, outputPrice: 25, contextWindow: 200000, retired: true }),
    m('claude-sonnet-5', 'Claude Sonnet 5', { releasedAt: '2026-05', inputPrice: 3, outputPrice: 15, contextWindow: 200000, retired: true }),
    m('claude-haiku-4-5', 'Claude Haiku 4.5', { releasedAt: '2025-10', inputPrice: 1, outputPrice: 5, contextWindow: 200000, retired: true }),
  ],
  gemini: [
    m('gemini-4-argon', 'Gemini 4 Argon', { releasedAt: '2026-11', inputPrice: 2, outputPrice: 12, contextWindow: 2000000, latest: true }),
    m('gemini-4-carbon', 'Gemini 4 Carbon', { releasedAt: '2026-11', inputPrice: 1.25, outputPrice: 8, contextWindow: 2000000, latest: true }),
    m('gemini-4-neon', 'Gemini 4 Neon', { releasedAt: '2026-11', inputPrice: 0.5, outputPrice: 3, contextWindow: 1000000 }),
    m('gemini-3.8-flash', 'Gemini 3.8 Flash', { releasedAt: '2026-08', inputPrice: 0.4, outputPrice: 2.5, contextWindow: 1000000 }),
    m('gemini-3.7-flash', 'Gemini 3.7 Flash', { releasedAt: '2026-06', inputPrice: 0.35, outputPrice: 2, contextWindow: 1000000, retired: true }),
    m('gemini-2.5-pro', 'Gemini 2.5 Pro', { releasedAt: '2025-03', inputPrice: 1.25, outputPrice: 10, contextWindow: 1000000, retired: true }),
  ],
  qwen: [
    m('qwen3.8-max', 'Qwen3.8 Max', { releasedAt: '2026-10', inputPrice: 1.6, outputPrice: 6.4, contextWindow: 256000, latest: true }),
    m('qwen3.8-flash', 'Qwen3.8 Flash', { releasedAt: '2026-10', inputPrice: 0.3, outputPrice: 1.2, contextWindow: 256000, latest: true }),
    m('qwen3.7-max', 'Qwen3.7 Max', { releasedAt: '2026-07', inputPrice: 1.6, outputPrice: 6.4, contextWindow: 256000 }),
    m('qwen3.7-plus', 'Qwen3.7 Plus', { releasedAt: '2026-07', inputPrice: 0.8, outputPrice: 3.2, contextWindow: 256000 }),
    m('qwen3.6-plus', 'Qwen3.6 Plus', { releasedAt: '2026-04', inputPrice: 0.8, outputPrice: 3.2, contextWindow: 256000, retired: true }),
    m('qwen-vl-max', 'Qwen VL Max（视觉）', { releasedAt: '2026-08', inputPrice: 2, outputPrice: 8, contextWindow: 128000 }),
    m('qwen-max', 'Qwen Max', { releasedAt: '2025-09', inputPrice: 1.6, outputPrice: 6.4, contextWindow: 128000, retired: true }),
    m('qwen-plus', 'Qwen Plus', { releasedAt: '2025-09', inputPrice: 0.8, outputPrice: 3.2, contextWindow: 128000, retired: true }),
    m('qwen-turbo', 'Qwen Turbo', { releasedAt: '2025-09', inputPrice: 0.3, outputPrice: 1.2, contextWindow: 128000, retired: true }),
  ],
  ernie: [
    m('ernie-5.5-flash-preview', 'ERNIE 5.5 Flash Preview', { releasedAt: '2026-11', inputPrice: 0.4, outputPrice: 1.2, contextWindow: 256000, latest: true }),
    m('ernie-5.0', 'ERNIE 5.0', { releasedAt: '2026-08', inputPrice: 1.5, outputPrice: 6, contextWindow: 256000, latest: true }),
    m('ernie-light-dt-1.0', 'ERNIE Light DT 1.0', { releasedAt: '2026-09', inputPrice: 0.2, outputPrice: 0.8, contextWindow: 128000 }),
    m('ernie-4.0-8k', 'ERNIE 4.0 8K', { releasedAt: '2024-06', inputPrice: 0.8, outputPrice: 2, contextWindow: 8192, retired: true }),
    m('ernie-speed-8k', 'ERNIE Speed 8K', { releasedAt: '2024-06', inputPrice: 0.08, outputPrice: 0.2, contextWindow: 8192, retired: true }),
  ],
  deepseek: [
    // 模型 id 必须与 DeepSeek 官方 API 接受的名称一致（2026-12 实测 /models 返回）
    m('deepseek-flash', 'DeepSeek V4.1 Flash', { releasedAt: '2026-12', inputPrice: 0.28, outputPrice: 0.42, contextWindow: 1048576, latest: true }),
    m('deepseek-v4-pro', 'DeepSeek V4 Pro', { releasedAt: '2026-12', inputPrice: 0.7, outputPrice: 2.8, contextWindow: 1048576, latest: true }),
    // 历史 id：不再出现在下拉清单，但保留元数据并映射到官方名称，兼容旧对话
    m('deepseek-v4.1-flash', 'DeepSeek V4.1 Flash（旧称）', { releasedAt: '2026-11', inputPrice: 0.28, outputPrice: 0.42, contextWindow: 256000, retired: true, alias: 'deepseek-flash' }),
    m('deepseek-v4.1-pro', 'DeepSeek V4.1 Pro（旧称）', { releasedAt: '2026-11', inputPrice: 0.7, outputPrice: 2.8, contextWindow: 256000, retired: true, alias: 'deepseek-flash' }),
    m('deepseek-v4-flash', 'DeepSeek V4 Flash', { releasedAt: '2026-08', inputPrice: 0.28, outputPrice: 0.42, contextWindow: 256000, retired: true, alias: 'deepseek-flash' }),
    m('deepseek-chat', 'DeepSeek Chat（兼容旧称）', { releasedAt: '2025-01', inputPrice: 0.27, outputPrice: 1.1, contextWindow: 128000, retired: true, alias: 'deepseek-flash' }),
    m('deepseek-reasoner', 'DeepSeek Reasoner（兼容旧称）', { releasedAt: '2025-01', inputPrice: 0.55, outputPrice: 2.2, contextWindow: 128000, retired: true, alias: 'deepseek-v4-pro' }),
  ],
  glm: [
    m('glm-5.4', 'GLM-5.4', { releasedAt: '2026-11', inputPrice: 0.6, outputPrice: 2.4, contextWindow: 256000, latest: true }),
    m('glm-5.3', 'GLM-5.3', { releasedAt: '2026-09', inputPrice: 0.6, outputPrice: 2.4, contextWindow: 256000 }),
    m('glm-5.2', 'GLM-5.2', { releasedAt: '2026-07', inputPrice: 0.5, outputPrice: 2, contextWindow: 200000, retired: true }),
    m('glm-5.1', 'GLM-5.1', { releasedAt: '2026-05', inputPrice: 0.5, outputPrice: 2, contextWindow: 200000, retired: true }),
    m('glm-5', 'GLM-5', { releasedAt: '2026-03', inputPrice: 0.5, outputPrice: 2, contextWindow: 128000, retired: true }),
    m('glm-4.7-flash', 'GLM-4.7 Flash', { releasedAt: '2025-12', inputPrice: 0.1, outputPrice: 0.5, contextWindow: 128000, retired: true }),
  ],
};

/** 各 Provider 展示名称映射 */
const PROVIDER_LABELS = Object.fromEntries(PROVIDERS.map((p) => [p.provider, p.label]));

/** 目录数据版本：前端据此判断是否需要静默刷新（每次模型库升级 +1） */
const CATALOG_VERSION = 3;

/** 取某厂商的模型名列表（默认排除已淘汰） */
function getModelsForProvider(provider, { includeRetired = false } = {}) {
  return (PROVIDER_MODELS[provider] || [])
    .filter((item) => includeRetired || !item.retired)
    .map((item) => item.name);
}

/** 取某厂商默认模型名（列表第一项，排除淘汰） */
function getDefaultModel(provider) {
  const list = (PROVIDER_MODELS[provider] || []).filter((item) => !item.retired);
  return list[0] ? list[0].name : '';
}

/** 取单个模型完整元数据 */
function getModelMeta(provider, modelName) {
  const item = (PROVIDER_MODELS[provider] || []).find((m) => m.name === modelName);
  return item || null;
}

/**
 * 解析模型名：历史 id 通过 alias 映射到上游当前可用的真实名称。
 * 例：deepseek-v4.1-flash → deepseek-flash；未知模型原样返回，由上游判定。
 */
function resolveModelName(provider, modelName) {
  const meta = getModelMeta(provider, modelName);
  return meta?.alias || modelName;
}

/** 是否内置支持的厂商 */
function isKnownProvider(provider) {
  return Object.prototype.hasOwnProperty.call(PROVIDER_MODELS, provider);
}

module.exports = {
  PROVIDERS,
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  CATALOG_VERSION,
  getModelsForProvider,
  getDefaultModel,
  getModelMeta,
  resolveModelName,
  isKnownProvider,
};
