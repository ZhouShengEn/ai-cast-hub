/**
 * 对话级配置持久化与 SSE 错误分类单测
 */
const ConversationModel = require('../../../models/Conversation')
const conversationService = require('../../../services/ai/conversation')
const { classifyAiError } = require('../../../services/ai/aiError')

describe('Conversation config 持久化', () => {
  it('新建对话带默认配置，并可指定初始模型与参数', async () => {
    const conv = await ConversationModel.create('dev_cfg_1', 'openai', 'gpt-6.3', '新对话', {
      model: 'openai:gpt-6.3',
      contextWindow: 256000,
      temperature: 0.2,
    })
    expect(conv.config).toEqual({
      model: 'openai:gpt-6.3',
      contextWindow: 256000,
      temperature: 0.2,
    })
  })

  it('updateConfig 做范围裁剪并同步模型字段', async () => {
    const conv = await ConversationModel.create('dev_cfg_2', 'openai', 'gpt-6.3', '新对话')
    const updated = await ConversationModel.updateConfig(conv.id, {
      model: 'deepseek:deepseek-v4.1-flash',
      contextWindow: 99999999,
      temperature: 5,
    })
    expect(updated.config.contextWindow).toBe(10000000)
    expect(updated.config.temperature).toBe(2)
    expect(updated.model_provider).toBe('deepseek')
    expect(updated.model_name).toBe('deepseek-v4.1-flash')
  })

  it('不存在对话时返回 null', async () => {
    expect(await ConversationModel.updateConfig(999999, { temperature: 0.5 })).toBeNull()
  })

  it('service.updateConversationConfig 透传更新结果', async () => {
    const conv = await conversationService.createConversation('dev_cfg_3', 'openai:gpt-6.3', {
      contextWindow: 64000,
      temperature: 0.4,
    })
    const updated = await conversationService.updateConversationConfig(conv.id, { temperature: 1.1 })
    expect(updated.config.contextWindow).toBe(64000)
    expect(updated.config.temperature).toBe(1.1)
  })
})

describe('主对话常驻', () => {
  it('首次列出对话时自动创建主对话，且重复调用不会重复创建', async () => {
    const first = await conversationService.listConversations('dev_primary_1', 20, 0)
    const second = await conversationService.listConversations('dev_primary_1', 20, 0)
    expect(first.total).toBe(1)
    expect(second.total).toBe(1)
    expect(first.list[0].isPrimary).toBe(true)
    expect(first.list[0].title).toBe('主对话')
  })

  it('主对话不允许删除，普通对话可以删除', async () => {
    await conversationService.listConversations('dev_primary_2', 20, 0)
    const primary = (await conversationService.listConversations('dev_primary_2', 20, 0)).list[0]
    const normal = await conversationService.createConversation('dev_primary_2', 'openai:gpt-6.3')
    const blocked = await conversationService.deleteConversation(primary.id)
    expect(blocked.ok).toBe(false)
    expect(blocked.code).toBe(400)
    expect(blocked.message).toContain('主对话')
    expect((await conversationService.deleteConversation(normal.id)).ok).toBe(true)
  })
})

describe('chatSendSchema conversationId 类型兼容', () => {
  const { chatSendSchema } = require('../../../utils/validators')

  it('数字 id 被规整为字符串', () => {
    const parsed = chatSendSchema.parse({ conversationId: 42, content: 'hi', model: 'openai:gpt-6.3' })
    expect(parsed.conversationId).toBe('42')
  })

  it('字符串 id 保持不变', () => {
    const parsed = chatSendSchema.parse({ conversationId: '42', content: 'hi', model: 'openai:gpt-6.3' })
    expect(parsed.conversationId).toBe('42')
  })
})

describe('classifyAiError 错误分类', () => {
  it('鉴权失败归类为 auth', () => {
    const r = classifyAiError({ status: 401, message: 'invalid api key' })
    expect(r.type).toBe('auth')
    expect(r.message).toBeTruthy()
  })

  it('限流归类为 rate_limit', () => {
    expect(classifyAiError({ status: 429, message: 'too many requests' }).type).toBe('rate_limit')
  })

  it('模型不存在归类为 model', () => {
    expect(classifyAiError({ message: 'model not found: gpt-x' }).type).toBe('model')
  })

  it('超时与网络错误分别归类', () => {
    expect(classifyAiError({ message: 'request timeout' }).type).toBe('timeout')
    expect(classifyAiError({ code: 'ECONNRESET', message: 'socket hang up' }).type).toBe('network')
  })

  it('未知错误兜底为 unknown', () => {
    expect(classifyAiError({ message: 'something odd' }).type).toBe('unknown')
  })
})
