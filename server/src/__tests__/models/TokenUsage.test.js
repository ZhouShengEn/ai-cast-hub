/**
 * TokenUsage 聚合单测：按模型 / 按会话 / 设备汇总 / 全局汇总
 */
jest.mock('../../config/database', () => {
  const mem = new Map()
  return {
    dataStore: {
      get: (k) => mem.get(k),
      set: (k, v) => {
        mem.set(k, v)
        return v
      },
      has: (k) => mem.has(k),
      delete: (k) => mem.delete(k),
      all: () => Object.fromEntries(mem),
      flush: () => {},
      _mem: mem,
    },
  }
})

const { dataStore } = require('../../config/database')
const TokenUsage = require('../../models/TokenUsage')

beforeEach(() => {
  dataStore._mem.clear()
})

describe('TokenUsage 多维度聚合', () => {
  async function seed() {
    // 设备 A：会话 1 两次（gpt-6.3），会话 2 一次（deepseek-chat）
    await TokenUsage.record('deviceA', 'gpt-6.3', 'openai', 1000, 200, { conversationId: 1, cost: 0.03 })
    await TokenUsage.record('deviceA', 'gpt-6.3', 'openai', 500, 100, { conversationId: 1, cost: 0.02 })
    await TokenUsage.record('deviceA', 'deepseek-chat', 'deepseek', 300, 50, { conversationId: 2, cost: 0.004 })
    // 设备 B：会话 9 一次
    await TokenUsage.record('deviceB', 'gpt-6.3', 'openai', 2000, 400, { conversationId: 9, cost: 0.06 })
  }

  it('按模型聚合：当前设备独立统计', async () => {
    await seed()
    const rows = await TokenUsage.aggregateByModel('deviceA')
    expect(rows).toHaveLength(2)
    const gpt = rows.find((r) => r.model_name === 'gpt-6.3')
    expect(gpt.total_input_tokens).toBe(1500)
    expect(gpt.total_output_tokens).toBe(300)
    expect(gpt.total_tokens).toBe(1800)
    expect(gpt.request_count).toBe(2)
    expect(gpt.total_cost).toBeCloseTo(0.05, 6)
  })

  it('按会话聚合：同一会话多次调用合并', async () => {
    await seed()
    const rows = await TokenUsage.aggregateByConversation('deviceA')
    expect(rows).toHaveLength(2)
    const conv1 = rows.find((r) => r.conversation_id === 1)
    expect(conv1.total_tokens).toBe(1800)
    expect(conv1.request_count).toBe(2)
    const conv2 = rows.find((r) => r.conversation_id === 2)
    expect(conv2.total_tokens).toBe(350)
  })

  it('设备汇总与全局汇总（所有设备合计）', async () => {
    await seed()
    const device = await TokenUsage.summary('deviceA')
    expect(device.total_tokens).toBe(2150)
    expect(device.request_count).toBe(3)

    const global = await TokenUsage.summary(null)
    expect(global.total_input_tokens).toBe(3800)
    expect(global.total_output_tokens).toBe(750)
    expect(global.total_tokens).toBe(4550)
    expect(global.request_count).toBe(4)
    expect(global.total_cost).toBeCloseTo(0.114, 6)
  })

  it('持久化到 dataStore：重新读取仍保留记录', async () => {
    await seed()
    const stored = dataStore.get('ai.tokenUsage')
    expect(Array.isArray(stored)).toBe(true)
    expect(stored).toHaveLength(4)
    expect(stored[0].conversation_id).toBe(1)
  })
})
