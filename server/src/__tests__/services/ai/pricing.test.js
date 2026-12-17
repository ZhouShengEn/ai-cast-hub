/**
 * 计费工具单测：按模型单价（美元/百万 tokens）× 汇率折算人民币
 */
const { computeCostRmb } = require('../../../services/ai/pricing')

describe('computeCostRmb', () => {
  it('按输入/输出单价分别计算并折算人民币', () => {
    // gpt-6.3: 输入 $2.5/M，输出 $10/M；1M 输入 + 0.5M 输出 = $7.5 × 7.2 = ¥54
    expect(computeCostRmb('openai', 'gpt-6.3', 1000000, 500000)).toBeCloseTo(54, 6)
  })

  it('零 token 或未知模型返回 0', () => {
    expect(computeCostRmb('openai', 'gpt-6.3', 0, 0)).toBe(0)
    expect(computeCostRmb('openai', 'unknown-model', 1000, 1000)).toBe(0)
  })
})
