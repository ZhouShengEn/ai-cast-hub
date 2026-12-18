// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pickChunkSize, uploadFileInChunks } from '../../api/messageArchive'

/** 可编程的假 XMLHttpRequest：记录每个分片请求，按 handler 决定成功 / 失败 / 中止 */
let requests = []
let handler = null

class FakeXHR {
  constructor() {
    this.upload = {}
    this.status = 0
    this.responseText = ''
    this.headers = {}
    requests.push(this)
  }
  open(method, url) {
    this.method = method
    this.url = url
    const u = new URL(url, 'http://localhost')
    this.params = Object.fromEntries(u.searchParams.entries())
  }
  setRequestHeader(k, v) {
    this.headers[k] = v
  }
  send(body) {
    this.body = body
    this.offset = Number(this.params.offset)
    this.total = Number(this.params.total)
    setTimeout(() => {
      if (this.aborted) return
      const action = (handler ? handler(this) : null) || { ok: true }
      if (action.hold) return // 挂起不响应，等待 abort()
      if (action.abort) {
        this.onabort?.()
        return
      }
      if (action.abortNetwork) {
        this.onerror?.()
        return
      }
      const received = this.offset + body.size
      if (action.restart) {
        this.status = 409
        this.responseText = JSON.stringify({ code: 409, message: '上传会话已过期，请重新发送' })
        this.onload?.()
        return
      }
      if (received >= this.total) {
        this.status = 200
        this.responseText = JSON.stringify({ code: 0, data: { file: { id: `f-${this.params.uploadId}`, size: this.total } } })
      } else {
        this.status = 200
        this.responseText = JSON.stringify({ code: 0, data: { uploadId: this.params.uploadId, received, total: this.total } })
      }
      this.onload?.()
    }, 0)
  }
  abort() {
    this.aborted = true
    this.onabort?.()
  }
}

const makeFile = (size) => new File([new Uint8Array(size)], 'big.bin', { type: 'application/octet-stream' })

describe('分片上传', () => {
  beforeEach(() => {
    requests = []
    handler = null
    vi.stubGlobal('XMLHttpRequest', FakeXHR)
    localStorage.setItem('aicast:token', 'tkn')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('分片大小：小文件整块，大文件拆成多片并限制上限', () => {
    expect(pickChunkSize(300)).toBe(300)
    expect(pickChunkSize(512 * 1024)).toBe(512 * 1024)
    expect(pickChunkSize(30 * 1024 * 1024)).toBe(1024 * 1024)
    expect(pickChunkSize(100 * 1024 * 1024)).toBe(Math.ceil((100 * 1024 * 1024) / 32))
    expect(pickChunkSize(2 * 1024 * 1024 * 1024)).toBe(16 * 1024 * 1024)
  })

  it('按偏移顺序发送分片，进度单调递增并最终返回文件', async () => {
    const size = 5 * 1024 * 1024 // 5 片（每片 1MB）
    const progress = []
    const result = await uploadFileInChunks(makeFile(size), {
      conversationId: 7,
      onProgress: (percent, loaded, total) => progress.push([percent, loaded, total]),
    })
    expect(result.file).toEqual({ id: expect.stringMatching(/^f-u/), size })
    expect(requests.length).toBe(5)
    expect(requests.map((r) => r.offset)).toEqual([0, 1048576, 2097152, 3145728, 4194304])
    expect(requests.every((r) => r.total === size && r.params.conversationId === '7')).toBe(true)
    expect(requests.every((r) => r.headers.Authorization === 'Bearer tkn')).toBe(true)
    expect(requests.every((r) => new Set(requests.map((x) => x.params.uploadId)).size === 1)).toBe(true)
    const percents = progress.map((p) => p[0])
    for (let i = 1; i < percents.length; i += 1) expect(percents[i]).toBeGreaterThanOrEqual(percents[i - 1])
    expect(percents[percents.length - 1]).toBe(100)
    // 每片完成都会推进一次进度，不会从 0 直接跳到 100
    expect(percents.filter((p) => p > 0 && p < 100).length).toBeGreaterThanOrEqual(3)
  })

  it('某个分片网络失败时自动重试同一片', async () => {
    const size = 3 * 1024 * 1024
    let failed = false
    handler = (xhr) => {
      if (xhr.offset === 1048576 && !failed) {
        failed = true
        return { abortNetwork: true }
      }
      return { ok: true }
    }
    const result = await uploadFileInChunks(makeFile(size))
    expect(result.file.size).toBe(size)
    // 3 片 + 1 次重试
    expect(requests.length).toBe(4)
    expect(requests.map((r) => r.offset)).toEqual([0, 1048576, 1048576, 2097152])
    expect(new Set(requests.map((r) => r.params.uploadId)).size).toBe(1)
  })

  it('会话过期（409）时换新会话从头重传一次', async () => {
    const size = 3 * 1024 * 1024
    let expired = false
    handler = (xhr) => {
      if (xhr.offset === 2097152 && !expired) {
        expired = true
        return { restart: true }
      }
      return { ok: true }
    }
    const result = await uploadFileInChunks(makeFile(size))
    expect(result.file.size).toBe(size)
    const ids = requests.map((r) => r.params.uploadId)
    expect(new Set(ids).size).toBe(2)
    expect(requests.map((r) => r.offset)).toEqual([0, 1048576, 2097152, 0, 1048576, 2097152])
  })

  it('abort() 中止当前分片并拒绝', async () => {
    handler = (xhr) => (xhr.offset === 1048576 ? { hold: true } : { ok: true })
    const req = uploadFileInChunks(makeFile(4 * 1024 * 1024))
    setTimeout(() => req.xhr.abort(), 20)
    await expect(req).rejects.toThrow('上传已取消')
    // 只发出了前两片，后续分片不再发送
    expect(requests.map((r) => r.offset)).toEqual([0, 1048576])
  })
})
