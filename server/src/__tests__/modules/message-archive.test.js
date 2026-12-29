/**
 * 消息留存 store 单测
 * 使用内存 dataStore 隔离，避免污染 server/data/store.json；
 * 上传/文件本体测试结束后清理临时落盘文件。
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
const store = require('../../modules/message-archive/store')

const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'message-archive')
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

describe('文件发送限制（10GB）', () => {
  it('上限常量为 10GB 且提示文案一致', () => {
    expect(store.FILE_LIMIT).toBe(10 * 1024 * 1024 * 1024)
    expect(store.FILE_LIMIT_LABEL).toBe('10GB')
  })

  it('流式上传：openUploadStream + commitUpload 写入索引与大小', () => {
    const { record, filePath } = store.openUploadStream({ name: 'big.bin', mimeType: 'application/octet-stream', conversationId: 7 })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.alloc(2048, 1))
    const result = store.commitUpload(record)
    expect(result.file.name).toBe('big.bin')
    expect(result.file.size).toBe(2048)
    expect(result.file.conversationId).toBe(7)
    expect(store.listFiles(7).some((f) => f.id === record.id)).toBe(true)
  })

  it('流式上传空文件返回错误并清理残留文件', () => {
    const { record, filePath } = store.openUploadStream({ name: 'empty.bin' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.alloc(0))
    const result = store.commitUpload(record)
    expect(result.error).toContain('文件内容为空')
    expect(fs.existsSync(filePath)).toBe(false)
  })

  it('discardUpload 清理未完成上传文件', () => {
    const { record, filePath } = store.openUploadStream({ name: 'aborted.bin' })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.from('partial'))
    store.discardUpload(record)
    expect(fs.existsSync(filePath)).toBe(false)
  })
})

describe('会话首条消息自动标题', () => {
  it('默认标题判定：空 / 新会话 / 会话 N 为默认，用户自定义标题不覆盖', () => {
    expect(store.isDefaultTitle('')).toBe(true)
    expect(store.isDefaultTitle('新会话')).toBe(true)
    expect(store.isDefaultTitle('会话 3')).toBe(true)
    expect(store.isDefaultTitle('会议纪要')).toBe(false)
  })

  it('首条文字消息作为会话标题，后续消息不覆盖', () => {
    const conv = store.createConversation('')
    expect(conv.title).toBe('新会话')
    store.createMessage(conv.id, { content: '帮我总结这份季度报告  的重点' })
    let saved = store.listConversations().find((c) => c.id === conv.id)
    expect(saved.title).toBe('帮我总结这份季度报告 的重点')
    store.createMessage(conv.id, { content: '第二条消息' })
    saved = store.listConversations().find((c) => c.id === conv.id)
    expect(saved.title).toBe('帮我总结这份季度报告 的重点')
  })

  it('自定义标题不被首条消息覆盖', () => {
    const conv = store.createConversation('产品评审')
    store.createMessage(conv.id, { content: '首条消息内容' })
    const saved = store.listConversations().find((c) => c.id === conv.id)
    expect(saved.title).toBe('产品评审')
  })

  it('超长首条消息标题截断为 30 字加省略号', () => {
    const conv = store.createConversation('')
    const longText = '这是一段非常非常长的首条消息内容用来验证会话标题截断逻辑是否生效以及省略号是否正确添加'
    store.createMessage(conv.id, { content: longText })
    const saved = store.listConversations().find((c) => c.id === conv.id)
    expect(saved.title.length).toBe(31)
    expect(saved.title.endsWith('…')).toBe(true)
    expect(saved.title.slice(0, -1)).toBe(longText.slice(0, 30))
  })

  it('首条消息为文件时使用「文件：文件名」作为标题', () => {
    const savedFile = store.saveFile({ name: '设计稿.pdf', mimeType: 'application/pdf', base64: Buffer.from('hello').toString('base64') })
    createdIds.push(savedFile.file.id)
    const conv = store.createConversation('')
    store.createMessage(conv.id, { type: 'file', fileId: savedFile.file.id })
    const saved = store.listConversations().find((c) => c.id === conv.id)
    expect(saved.title).toBe('文件：设计稿.pdf')
  })
})

describe('清除文件（同步删除服务器文件并保留「已清除」标记）', () => {
  it('clearFiles 删除磁盘文件并从文件列表过滤，消息标记 fileCleared', () => {
    const conv = store.createConversation('留存清除测试')
    const saved = store.saveFile({ name: '待清除.txt', mimeType: 'text/plain', base64: Buffer.from('hello').toString('base64'), conversationId: conv.id })
    const fileId = saved.file.id
    createdIds.push(fileId)
    const diskPath = path.join(DATA_DIR, fileId)
    expect(fs.existsSync(diskPath)).toBe(true)
    const message = store.createMessage(conv.id, { type: 'file', fileId, content: '待清除.txt' })

    let messages = store.listMessages(conv.id)
    expect(messages[0].fileName).toBe('待清除.txt')
    expect(messages[0].fileSize).toBe(5)
    expect(messages[0].fileCleared).toBe(false)
    expect(store.listFiles(conv.id).some((f) => f.id === fileId)).toBe(true)

    const result = store.clearFiles([fileId])
    expect(result.cleared).toBe(1)
    expect(result.ids).toEqual([fileId])
    expect(fs.existsSync(diskPath)).toBe(false)
    expect(store.listFiles(conv.id).some((f) => f.id === fileId)).toBe(false)
    expect(store.listFiles().some((f) => f.id === fileId)).toBe(false)

    messages = store.listMessages(conv.id)
    const cleared = messages.find((m) => m.id === message.id)
    expect(cleared.fileCleared).toBe(true)
    expect(cleared.files[0].cleared).toBe(true)
    expect(cleared.fileName).toBe('待清除.txt')

    // 重复清除幂等
    expect(store.clearFiles([fileId]).cleared).toBe(0)
    expect(store.clearFiles([]).cleared).toBe(0)
  })

  it('clearFiles 忽略不存在的 id 并只清除命中的文件', () => {
    const a = store.saveFile({ name: 'a.txt', mimeType: 'text/plain', base64: Buffer.from('a').toString('base64') })
    const b = store.saveFile({ name: 'b.txt', mimeType: 'text/plain', base64: Buffer.from('b').toString('base64') })
    createdIds.push(a.file.id, b.file.id)
    const result = store.clearFiles([a.file.id, 'not-exist-id'])
    expect(result.cleared).toBe(1)
    expect(result.ids).toEqual([a.file.id])
    expect(fs.existsSync(path.join(DATA_DIR, a.file.id))).toBe(false)
    expect(fs.existsSync(path.join(DATA_DIR, b.file.id))).toBe(true)
  })

  it('多文件消息只清除部分文件时仅对应文件标记 cleared，全部清除后 fileCleared 才为 true', () => {
    const conv = store.createConversation('多文件清除测试')
    const a = store.saveFile({ name: 'multi-a.txt', mimeType: 'text/plain', base64: Buffer.from('a').toString('base64'), conversationId: conv.id })
    const b = store.saveFile({ name: 'multi-b.txt', mimeType: 'text/plain', base64: Buffer.from('b').toString('base64'), conversationId: conv.id })
    createdIds.push(a.file.id, b.file.id)
    const message = store.createMessage(conv.id, { content: '两个文件', fileIds: [a.file.id, b.file.id] })
    expect(message.type).toBe('mixed')
    expect(message.fileCleared).toBe(false)
    expect(message.files.map((f) => f.cleared)).toEqual([false, false])

    expect(store.clearFiles([a.file.id]).cleared).toBe(1)
    let msg = store.listMessages(conv.id).find((m) => m.id === message.id)
    expect(msg.files.map((f) => f.cleared)).toEqual([true, false])
    expect(msg.fileCleared).toBe(false)

    expect(store.clearFiles([b.file.id]).cleared).toBe(1)
    msg = store.listMessages(conv.id).find((m) => m.id === message.id)
    expect(msg.files.map((f) => f.cleared)).toEqual([true, true])
    expect(msg.fileCleared).toBe(true)
  })
})

describe('合并消息 / 引用 / 会话搜索', () => {
  const upload = (name, convId) => {
    const { record, filePath } = store.openUploadStream({ name, mimeType: 'text/plain', conversationId: convId })
    createdIds.push(record.id)
    fs.writeFileSync(filePath, Buffer.from('x'))
    return store.commitUpload(record).file
  }

  it('文字 + 多个文件合并为一条 mixed 消息，并兼容单文件字段', () => {
    const conv = store.createConversation('')
    const a = upload('a.png', conv.id)
    const b = upload('b.pdf', conv.id)
    const msg = store.createMessage(conv.id, { content: '会议材料', fileIds: [a.id, b.id, a.id] })
    expect(msg.type).toBe('mixed')
    expect(msg.fileIds).toEqual([a.id, b.id])
    expect(msg.files.map((f) => f.fileName)).toEqual(['a.png', 'b.pdf'])
    expect(msg.fileId).toBe(a.id)
    expect(msg.fileCleared).toBe(false)
    expect(msg.quote).toBeNull()
    // 文件优先取内容作为标题
    expect(store.listConversations().find((c) => c.id === conv.id).title).toBe('会议材料')
  })

  it('引用仅接受同会话内存在的消息，并保存摘要', () => {
    const conv = store.createConversation('引用测试')
    const other = store.createConversation('其它会话')
    const target = store.createMessage(conv.id, { content: '被引用的内容' })
    const msg = store.createMessage(conv.id, { content: '回复', quote: { messageId: target.id } })
    expect(msg.quote).toMatchObject({ messageId: target.id, type: 'text', content: '被引用的内容' })
    // 引用其它会话 / 不存在的消息：忽略引用
    expect(store.createMessage(conv.id, { content: 'x', quote: { messageId: 99999 } }).quote).toBeNull()
    const foreign = store.createMessage(other.id, { content: '外部' })
    expect(store.createMessage(conv.id, { content: 'y', quote: { messageId: foreign.id } }).quote).toBeNull()
  })

  it('会话搜索同时匹配消息文字与消息内文件名', () => {
    const conv = store.createConversation('搜索测试')
    const other = store.createConversation('无关会话')
    const file = upload('季度报告.PDF', conv.id)
    store.createMessage(conv.id, { content: '今天讨论 Roadmap', fileIds: [file.id] })
    store.createMessage(conv.id, { content: '第二季度总结' })
    store.createMessage(other.id, { content: 'Roadmap in other conversation' })
    const byText = store.searchMessages(conv.id, 'roadmap')
    expect(byText.map((m) => m.content)).toEqual(['今天讨论 Roadmap'])
    const byFile = store.searchMessages(conv.id, '季度报告')
    expect(byFile.map((m) => m.content)).toEqual(['今天讨论 Roadmap'])
    expect(store.searchMessages(conv.id, '   ')).toEqual([])
    expect(store.searchMessages(conv.id, '不存在的内容')).toEqual([])
  })

  it('编辑混合消息的文字；清空后退化为文件消息，纯文件消息不可编辑', () => {
    const conv = store.createConversation('编辑测试')
    const file = upload('note.txt', conv.id)
    const msg = store.createMessage(conv.id, { content: '原文字', fileIds: [file.id] })
    expect(store.updateMessage(msg.id, '新文字').type).toBe('mixed')
    const emptied = store.updateMessage(msg.id, '')
    expect(emptied.type).toBe('file')
    expect(emptied.editedAt).toBeTruthy()
    expect(store.updateMessage(msg.id, 'error').error).toContain('没有可编辑的文字')
  })

  it('删除合并消息时仅在文件不再被引用时清理文件', () => {
    const conv = store.createConversation('删除合并消息')
    const shared = upload('shared.txt', conv.id)
    const alone = upload('alone.txt', conv.id)
    const first = store.createMessage(conv.id, { fileIds: [shared.id, alone.id] })
    const second = store.createMessage(conv.id, { fileIds: [shared.id] })
    expect(store.deleteMessage(first.id)).toBe(true)
    expect(fs.existsSync(path.join(DATA_DIR, alone.id))).toBe(false)
    expect(fs.existsSync(path.join(DATA_DIR, shared.id))).toBe(true)
    expect(store.deleteMessage(second.id)).toBe(true)
    expect(fs.existsSync(path.join(DATA_DIR, shared.id))).toBe(false)
  })

  it('会话拖拽排序与置顶状态持久化', () => {
    const a = store.createConversation('甲')
    const b = store.createConversation('乙')
    const c = store.createConversation('丙')
    store.reorderConversations([c.id, a.id, b.id])
    expect(store.listConversations().map((x) => x.id)).toEqual([c.id, a.id, b.id])
    expect(store.updateConversation(b.id, { pinned: true }).pinned).toBe(true)
    expect(store.listConversations().map((x) => x.id)).toEqual([b.id, c.id, a.id])
    expect(store.updateConversation(b.id, { pinned: false }).pinned).toBe(false)
    expect(store.listConversations().map((x) => x.id)).toEqual([c.id, a.id, b.id])
    // 兼容旧版字符串标题参数
    expect(store.updateConversation(a.id, '甲改名').title).toBe('甲改名')
  })
})
