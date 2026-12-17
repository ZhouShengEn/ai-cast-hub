/**
 * AI 模型目录与 adapter.getAllModels 单测
 */
const catalog = require('../../../services/ai/modelCatalog')

describe('modelCatalog 模型目录', () => {
  it('内置 7 家厂商且顺序固定', () => {
    expect(catalog.PROVIDERS.map((p) => p.provider)).toEqual([
      'openai',
      'claude',
      'gemini',
      'qwen',
      'ernie',
      'deepseek',
      'glm',
    ])
  })

  it('每家厂商都有模型，默认模型为列表第一项', () => {
    for (const { provider } of catalog.PROVIDERS) {
      const models = catalog.PROVIDER_MODELS[provider]
      expect(Array.isArray(models)).toBe(true)
      expect(models.length).toBeGreaterThan(0)
      expect(models[0].name).toBeTruthy()
      expect(catalog.getDefaultModel(provider)).toBe(models[0].name)
      expect(catalog.getModelsForProvider(provider)).toContain(models[0].name)
    }
  })

  it('模型名无重复，且 getModelsForProvider 返回名称数组', () => {
    for (const { provider } of catalog.PROVIDERS) {
      const names = catalog.getModelsForProvider(provider)
      expect(names.every((n) => typeof n === 'string')).toBe(true)
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('isKnownProvider 仅识别内置厂商', () => {
    expect(catalog.isKnownProvider('openai')).toBe(true)
    expect(catalog.isKnownProvider('deepseek')).toBe(true)
    expect(catalog.isKnownProvider('unknown')).toBe(false)
    expect(catalog.isKnownProvider('')).toBe(false)
  })

  it('默认模型为最新旗舰型号', () => {
    expect(catalog.getDefaultModel('openai')).toBe('gpt-6.3')
    expect(catalog.getDefaultModel('claude')).toBe('claude-fable-5-2')
    expect(catalog.getDefaultModel('deepseek')).toBe('deepseek-flash')
  })

  it('DeepSeek 旧模型名解析为官方 API 可用名称', () => {
    expect(catalog.resolveModelName('deepseek', 'deepseek-v4.1-flash')).toBe('deepseek-flash')
    expect(catalog.resolveModelName('deepseek', 'deepseek-reasoner')).toBe('deepseek-v4-pro')
    expect(catalog.resolveModelName('deepseek', 'deepseek-flash')).toBe('deepseek-flash')
    expect(catalog.resolveModelName('openai', 'gpt-6.3')).toBe('gpt-6.3')
  })

  it('模型元数据完整且淘汰模型带 retired 标记', () => {
    const gpt63 = catalog.getModelMeta('openai', 'gpt-6.3')
    expect(gpt63.latest).toBe(true)
    expect(gpt63.releasedAt).toBe('2026-11')
    expect(gpt63.inputPrice).toBeGreaterThan(0)
    expect(gpt63.contextWindow).toBeGreaterThan(0)
    expect(catalog.getModelMeta('openai', 'gpt-6-astra').retired).toBe(true)
  })
})

describe('adapter.getAllModels 聚合结果', () => {
  const adapter = require('../../../services/ai/adapter')

  it('返回扁平 models 与厂商分组 providers', () => {
    const { models, providers } = adapter.getAllModels()
    expect(Array.isArray(models)).toBe(true)
    expect(providers).toHaveLength(catalog.PROVIDERS.length)
    expect(models.length).toBeGreaterThanOrEqual(25)
  })

  it('每个模型 id 形如 provider:name 且字段完整', () => {
    const { models } = adapter.getAllModels()
    for (const model of models) {
      expect(model.id).toBe(`${model.provider}:${model.name}`)
      expect(typeof model.label).toBe('string')
      expect(typeof model.configured).toBe('boolean')
    }
  })

  it('providers 携带 defaultModel 且形如 provider:name', () => {
    const { providers } = adapter.getAllModels()
    for (const p of providers) {
      expect(p.defaultModel).toBe(`${p.provider}:${catalog.getDefaultModel(p.provider)}`)
      expect(p.label).toBeTruthy()
    }
  })

  it('adapter 透出 isKnownProvider', () => {
    expect(adapter.isKnownProvider('qwen')).toBe(true)
    expect(adapter.isKnownProvider('nope')).toBe(false)
  })
})
