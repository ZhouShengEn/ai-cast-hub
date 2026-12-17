import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useChatStore } from '../../stores/chat'
import chatApi from '../../api/chat'

describe('聊天消息流稳定性', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('done 与 [DONE] 双事件不会把已生成回复覆盖为空串', () => {
    const store = useChatStore()
    store.activeConversationId = 7
    store.messages = [
      { id: 'u1', role: 'user', content: '问题', createdAt: new Date().toISOString() },
      { id: 'a1', role: 'assistant', content: '', streaming: true, createdAt: new Date().toISOString() },
    ]

    store.appendStreamToken('a1', '第一')
    store.appendStreamToken('a1', '段回复')
    expect(store.messages[1].content).toBe('第一段回复')

    // 后端先发 type=done
    store.finishStream('a1')
    expect(store.messages[1].content).toBe('第一段回复')
    expect(store.messages[1].streaming).toBe(false)

    // 再发 [DONE]：第二次 finishStream 必须幂等
    store.finishStream('a1')
    expect(store.messages[1].content).toBe('第一段回复')
    expect(store.messageCache['7'][1].content).toBe('第一段回复')
  })

  it('切换对话后从缓存恢复完整上下文', () => {
    const store = useChatStore()
    store.messageCache['1'] = [
      { id: 'm1', role: 'user', content: '你好', created_at: '2026-01-01T00:00:00.000Z' },
      { id: 'm2', role: 'assistant', content: '你好呀', created_at: '2026-01-01T00:00:01.000Z' },
    ]
    store.activeConversationId = '1'
    store.messages = []
    // 直接走缓存恢复片段（selectConversation 的同步部分）
    const key = String(store.activeConversationId)
    store.messages = store.messageCache[key].map((m) => store.normalizeMessage(m))
    expect(store.messages).toHaveLength(2)
    expect(store.messages[1].content).toBe('你好呀')
    expect(store.messages[1].createdAt).toBe('2026-01-01T00:00:01.000Z')
  })
})

describe('AI 对话 — Token 消耗与标题管理', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('normalizeMessage 映射后端 token 消耗与人民币金额', () => {
    const store = useChatStore()
    const msg = store.normalizeMessage({
      id: 1,
      role: 'assistant',
      content: '回复',
      input_tokens: 1200,
      output_tokens: 300,
      cost_rmb: 0.0123,
    })
    expect(msg.usage).toEqual({ inputTokens: 1200, outputTokens: 300, totalTokens: 1500, costRmb: 0.0123 })
    expect(store.normalizeMessage({ id: 2, role: 'user', content: '你好' }).usage).toBe(null)
  })

  it('done 事件携带 usage 时写入消息与缓存（且 [DONE] 不清空）', async () => {
    const store = useChatStore()
    store.activeConversationId = 1
    store.conversations = [{ id: 1, title: 't', config: { model: 'openai:gpt-6.3' } }]
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"done","usage":{"inputTokens":1000,"outputTokens":200,"totalTokens":1200,"costRmb":0.05}}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    chatApi.sendMessage = async () => ({ abort: () => {}, stream })
    await store.sendMessage(1, '你好', 'openai:gpt-6.3', {})
    const ai = store.messages.find((m) => m.role === 'assistant')
    expect(ai.usage).toEqual({ inputTokens: 1000, outputTokens: 200, totalTokens: 1200, costRmb: 0.05 })
    const cached = store.messageCache['1'].find((m) => m.role === 'assistant')
    expect(cached.usage.totalTokens).toBe(1200)
  })

  it('renameConversation 调用后端并同步列表标题', async () => {
    const store = useChatStore()
    store.conversations = [{ id: 5, title: '新对话' }]
    chatApi.updateConversationTitle = async (id, title) => ({ id, title })
    await store.renameConversation(5, '  接口排查  ')
    expect(store.conversations[0].title).toBe('接口排查')
    await expect(store.renameConversation(5, '   ')).rejects.toThrow('对话标题不能为空')
  })
})
