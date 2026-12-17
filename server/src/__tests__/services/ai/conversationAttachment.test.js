/**
 * 对话附件发送给大模型 + 对话完成后清理服务端文件（集成单测）
 */
jest.mock('../../../config/database', () => {
  const mem = new Map()
  return {
    dataStore: {
      get: (k) => mem.get(k),
      set: (k, v) => { mem.set(k, v); return v },
      has: (k) => mem.has(k),
      delete: (k) => mem.delete(k),
      all: () => Object.fromEntries(mem),
      flush: () => {},
      _mem: mem,
    },
  }
})

const fs = require('fs')
const path = require('path')
const { dataStore } = require('../../../config/database')
const store = require('../../../modules/chat-attachments/store')
const adapter = require('../../../services/ai/adapter')
const conversationService = require('../../../services/ai/conversation')

const DATA_DIR = path.join(__dirname, '..', '..', '..', '..', 'data', 'chat-attachments')
const createdIds = []

function put(name, mimeType, buf) {
  const { record, filePath } = store.openUploadStream({ name, mimeType })
  createdIds.push(record.id)
  fs.writeFileSync(filePath, buf)
  const res = store.commitUpload(record)
  if (res.error) throw new Error(res.error)
  return record.id
}

beforeEach(() => {
  dataStore._mem.clear()
  jest.restoreAllMocks()
})

afterAll(() => {
  for (const id of createdIds) {
    try { fs.unlinkSync(path.join(DATA_DIR, id)) } catch (_) {}
  }
})

describe('对话发送附件给大模型并清理服务端文件', () => {
  it('模型收到文件正文与图片 data URL，历史保留原始附件消息，完成后附件被删除', async () => {
    const conv = await conversationService.createConversation('dev_att_1', 'openai:gpt-6.3')
    const txtId = put('report.txt', 'text/plain', Buffer.from('文件正文关键数据 99'))
    const imgId = put('pic.png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 8, 7]))
    const content = `请分析附件\n\n[📎 report.txt](/api/v1/chat/attachments/${txtId})\n\n![pic.png](/api/v1/chat/attachments/${imgId})`

    const captured = []
    jest.spyOn(adapter, 'countTokens').mockResolvedValue(12)
    jest.spyOn(adapter, 'chat').mockImplementation(async function* (messages) {
      captured.push(messages.map((m) => ({ ...m })))
      yield '分析'
      yield '完成'
    })

    const events = []
    for await (const ev of conversationService.sendMessage(conv.id, content, 'openai:gpt-6.3')) events.push(ev)

    expect(captured.length).toBe(1)
    const lastUser = [...captured[0]].reverse().find((m) => m.role === 'user')
    expect(lastUser.content).toContain('请分析附件')
    expect(lastUser.content).toContain('[文件附件：report.txt]')
    expect(lastUser.content).toContain('文件正文关键数据 99')
    expect(lastUser.content).toContain('[图片附件：pic.png（image/png，7 字节）]')
    expect(lastUser.content).toContain('data:image/png;base64,')
    expect(lastUser.content).not.toContain(`/api/v1/chat/attachments/${txtId}`)
    expect(lastUser.content).not.toContain(`/api/v1/chat/attachments/${imgId}`)

    expect(events.some((e) => e.type === 'token' && e.token === '分析')).toBe(true)
    const done = events.find((e) => e.type === 'done')
    expect(done.usage.totalTokens).toBeGreaterThan(0)

    // 对话完成后服务端不保留上传文件与元数据
    expect(store.findAttachment(txtId)).toBeNull()
    expect(store.findAttachment(imgId)).toBeNull()
    expect(fs.existsSync(path.join(DATA_DIR, txtId))).toBe(false)
    expect(fs.existsSync(path.join(DATA_DIR, imgId))).toBe(false)

    // 消息历史仍保留原始附件 Markdown 供前端展示，助手回复已保存
    const history = await conversationService.getHistory(conv.id)
    const userMsg = history.find((m) => m.role === 'user')
    const aiMsg = history.find((m) => m.role === 'assistant')
    expect(userMsg.content).toBe(content)
    expect(aiMsg.content).toBe('分析完成')
  })

  it('模型调用失败时同样清理附件并返回错误事件', async () => {
    const conv = await conversationService.createConversation('dev_att_2', 'openai:gpt-6.3')
    const txtId = put('fail.txt', 'text/plain', Buffer.from('will fail'))
    const content = `[📎 fail.txt](/api/v1/chat/attachments/${txtId})`
    jest.spyOn(adapter, 'countTokens').mockResolvedValue(5)
    jest.spyOn(adapter, 'chat').mockImplementation(async function* () {
      throw new Error('mock provider failure')
    })
    const events = []
    for await (const ev of conversationService.sendMessage(conv.id, content, 'openai:gpt-6.3')) events.push(ev)
    expect(events.some((e) => e.type === 'error')).toBe(true)
    expect(store.findAttachment(txtId)).toBeNull()
    expect(fs.existsSync(path.join(DATA_DIR, txtId))).toBe(false)
  })
})
