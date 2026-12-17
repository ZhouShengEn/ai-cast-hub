/**
 * AI 对话附件 store 单测（单文件上限 50MB）
 * 使用内存 dataStore 隔离，避免污染 server/data/store.json；
 * 落盘文件测试结束后清理临时文件。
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

const fs = require('fs')
const path = require('path')
const { dataStore } = require('../../config/database')
const store = require('../../modules/chat-attachments/store')

const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'chat-attachments')
const createdIds = []

beforeEach(() => {
  dataStore._mem.clear()
})

afterAll(() => {
  for (const id of createdIds) {
    try {
      fs.unlinkSync(path.join(DATA_DIR, id))
    } catch (_) {
      /* 已清理则忽略 */
    }
  }
})

describe('附件上限（50MB）', () => {
  it('上限常量为 50MB 且提示文案一致', () => {
    expect(store.ATTACHMENT_LIMIT).toBe(50 * 1024 * 1024)
    expect(store.ATTACHMENT_LIMIT_LABEL).toBe('50MB')
  })
})

describe('流式上传与元数据', () => {
  it('openUploadStream + commitUpload 写入索引并返回可访问 url', () => {
    const { record, filePath } = store.openUploadStream({ name: '图片.png', mimeType: 'image/png' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.alloc(1024, 7))
    const result = store.commitUpload(record)
    expect(result.error).toBeUndefined()
    expect(result.attachment.name).toBe('图片.png')
    expect(result.attachment.mimeType).toBe('image/png')
    expect(result.attachment.size).toBe(1024)
    expect(result.attachment.url).toBe(`/api/v1/chat/attachments/${record.id}`)
    expect(store.findAttachment(record.id)?.file_name).toBe('图片.png')
    expect(store.getFilePath(record.id)).toBe(filePath)
  })

  it('空文件提交返回错误并清理残留文件', () => {
    const { record, filePath } = store.openUploadStream({ name: 'empty.txt' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.alloc(0))
    const result = store.commitUpload(record)
    expect(result.error).toContain('文件内容为空')
    expect(fs.existsSync(filePath)).toBe(false)
    expect(store.findAttachment(record.id)).toBeNull()
  })

  it('discardUpload 清理未完成上传文件', () => {
    const { record, filePath } = store.openUploadStream({ name: 'aborted.bin' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.from('partial'))
    store.discardUpload(record)
    expect(fs.existsSync(filePath)).toBe(false)
  })

  it('findAttachment / getFilePath 对不存在的 id 返回空', () => {
    expect(store.findAttachment('not-exist')).toBeNull()
    expect(store.getFilePath('not-exist')).toBeNull()
  })
})


describe('附件清理（对话完成后不保留服务端文件）', () => {
  it('removeAttachment 删除磁盘文件与元数据', () => {
    const { record, filePath } = store.openUploadStream({ name: 'cleanup.txt', mimeType: 'text/plain' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.from('hello'))
    const result = store.commitUpload(record)
    expect(result.error).toBeUndefined()
    expect(store.findAttachment(record.id)).not.toBeNull()
    expect(fs.existsSync(filePath)).toBe(true)
    expect(store.removeAttachment(record.id)).toBe(true)
    expect(store.findAttachment(record.id)).toBeNull()
    expect(fs.existsSync(filePath)).toBe(false)
    expect(store.removeAttachment(record.id)).toBe(false)
    expect(store.removeAttachment('')).toBe(false)
  })
})

describe('附件内容发送给大模型（materializeContent / cleanupAttachments）', () => {
  const prompt = require('../../modules/chat-attachments/prompt')

  function put(name, mimeType, buf) {
    const { record, filePath } = store.openUploadStream({ name, mimeType })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, buf)
    const res = store.commitUpload(record)
    expect(res.error).toBeUndefined()
    return record.id
  }

  it('文本文件读取内容拼入模型输入，图片转为 data URL', () => {
    const txtId = put('notes.md', 'text/markdown', Buffer.from('# 标题\n关键内容 42'))
    const imgId = put('shot.png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]))
    const content = [
      '请阅读以下附件并总结',
      '',
      `[📎 notes.md](/api/v1/chat/attachments/${txtId})`,
      '',
      `![shot.png](/api/v1/chat/attachments/${imgId})`,
    ].join('\n')
    const out = prompt.materializeContent(content)
    expect(out.attachmentIds).toEqual([txtId, imgId])
    expect(out.modelContent).toContain('请阅读以下附件并总结')
    expect(out.modelContent).toContain('[文件附件：notes.md]')
    expect(out.modelContent).toContain('# 标题\n关键内容 42')
    expect(out.modelContent).toContain('[图片附件：shot.png（image/png，7 字节）]')
    expect(out.modelContent).toContain('data:image/png;base64,')
    expect(out.attachments).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: txtId, found: true, name: 'notes.md', mimeType: 'text/markdown' }),
      expect.objectContaining({ id: imgId, found: true, name: 'shot.png', mimeType: 'image/png' }),
    ]))
    // 原始附件 Markdown 行不再发给模型
    expect(out.modelContent).not.toContain(`/api/v1/chat/attachments/${txtId}`)
    expect(out.modelContent).not.toContain(`/api/v1/chat/attachments/${imgId}`)
  })

  it('未声明 MIME 的文本按内容探测为文本，二进制输出占位说明', () => {
    const txtId = put('readme', 'application/octet-stream', Buffer.from('plain text content 123'))
    const binId = put('data.bin', 'application/octet-stream', Buffer.from([0, 1, 2, 3, 0, 255]))
    const content = `[📎 readme](/api/v1/chat/attachments/${txtId})\n[📎 data.bin](/api/v1/chat/attachments/${binId})`
    const out = prompt.materializeContent(content)
    expect(out.modelContent).toContain('[文件附件：readme]\nplain text content 123')
    expect(out.modelContent).toContain('[二进制附件：data.bin（application/octet-stream，6 字节）]')
  })

  it('附件不存在时标注不可用，cleanupAttachments 清理已处理附件', () => {
    const id = put('temp.txt', 'text/plain', Buffer.from('temporary'))
    const content = `内容\n[📎 temp.txt](/api/v1/chat/attachments/${id})\n![missing.png](/api/v1/chat/attachments/missing-id-123)`
    const out = prompt.materializeContent(content)
    expect(out.attachmentIds).toEqual([id, 'missing-id-123'])
    expect(out.modelContent).toContain('[附件不可用：missing-id-123]')
    const removed = prompt.cleanupAttachments(out.attachmentIds)
    expect(removed).toEqual([id])
    expect(store.findAttachment(id)).toBeNull()
    expect(store.getFilePath(id)).toBeNull()
  })
})
