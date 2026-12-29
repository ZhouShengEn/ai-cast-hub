import { describe, it, expect } from 'vitest'
import { applyFilesCleared } from '../../utils/archiveFiles.js'

describe('消息留存：文件列表删除后同步消息内文件为已删除', () => {
  it('单文件消息被清除后 files[0].cleared 与 fileCleared 都为 true', () => {
    const messages = [
      { id: 1, type: 'file', fileId: 'f1', fileCleared: false, files: [{ id: 'f1', fileName: 'a.pdf', cleared: false }] },
    ]
    expect(applyFilesCleared(messages, ['f1'])).toBe(true)
    expect(messages[0].files[0].cleared).toBe(true)
    expect(messages[0].fileCleared).toBe(true)
  })

  it('多文件消息只标记命中的文件，全部清除后 fileCleared 才为 true', () => {
    const messages = [
      {
        id: 2,
        type: 'mixed',
        fileId: 'f1',
        fileCleared: false,
        files: [
          { id: 'f1', fileName: 'a.png', cleared: false },
          { id: 'f2', fileName: 'b.txt', cleared: false },
        ],
      },
    ]
    applyFilesCleared(messages, ['f1'])
    expect(messages[0].files.map((f) => f.cleared)).toEqual([true, false])
    expect(messages[0].fileCleared).toBe(false)

    applyFilesCleared(messages, ['f2'])
    expect(messages[0].files.map((f) => f.cleared)).toEqual([true, true])
    expect(messages[0].fileCleared).toBe(true)
  })

  it('兼容仅有 legacy 单文件字段的旧消息，忽略无关消息与无效入参', () => {
    const messages = [
      { id: 3, type: 'file', fileId: 9, fileCleared: false },
      { id: 4, type: 'text', content: 'hi' },
    ]
    expect(applyFilesCleared(messages, [9])).toBe(true)
    expect(messages[0].fileCleared).toBe(true)
    expect(messages[1].fileCleared).toBeUndefined()
    expect(applyFilesCleared(messages, [])).toBe(false)
    expect(applyFilesCleared(null, ['f1'])).toBe(false)
    // 幂等：再次标记不报错且不改变结果
    expect(applyFilesCleared(messages, [9])).toBe(false)
    expect(messages[0].fileCleared).toBe(true)
  })
})
