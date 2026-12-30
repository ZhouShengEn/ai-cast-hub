// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pickChunkSize, triggerBrowserDownload, uploadFileInChunks } from '../../api/messageArchive'
import client from '../../api/client'

vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }))

/** 可编程的假 XMLHttpRequest：按已覆盖区间判定服务端何时返回最终 file */
let requests = []
let handler = null
let sessions = new Map()

function coveredComplete(session, total) {
  const ranges = session.ranges.slice().sort((a, b) => a[0] - b[0])
  let end = 0
  for (const [s, e] of ranges) {
    if (s > end) return false
    end = Math.max(end, e)
  }
  return end >= total
}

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
      if (action.restart) {
        this.status = 409
        this.responseText = JSON.stringify({ code: 409, message: '上传会话已过期，请重新发送' })
        this.onload?.()
        return
      }
      const id = this.params.uploadId
      if (!sessions.has(id)) sessions.set(id, { ranges: [] })
      const session = sessions.get(id)
      session.ranges.push([this.offset, this.offset + body.size])
      const done = coveredComplete(session, this.total)
      if (done) {
        this.status = 200
        this.responseText = JSON.stringify({ code: 0, data: { file: { id: `f-${id}`, size: this.total } } })
      } else {
        this.status = 200
        this.responseText = JSON.stringify({ code: 0, data: { uploadId: id, total: this.total } })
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

describe('分片上传（并发乱序）', () => {
  beforeEach(() => {
    requests = []
    sessions = new Map()
    handler = null
    vi.stubGlobal('XMLHttpRequest', FakeXHR)
    localStorage.setItem('aicast:token', 'tkn')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    client.get.mockReset()
  })

  it('分片大小：小文件整块，大文件按 4MB~16MB 保证可并发片数', () => {
    expect(pickChunkSize(300)).toBe(300)
    expect(pickChunkSize(512 * 1024)).toBe(512 * 1024)
    expect(pickChunkSize(30 * 1024 * 1024)).toBe(4 * 1024 * 1024)
    expect(pickChunkSize(100 * 1024 * 1024)).toBe(4 * 1024 * 1024)
    expect(pickChunkSize(2 * 1024 * 1024 * 1024)).toBe(16 * 1024 * 1024)
  })

  it('最多 4 片并发发送，乱序完成也能推进进度并最终返回文件', async () => {
    const size = 16 * 1024 * 1024 // 4 片 × 4MB，全部同时发出
    const progress = []
    const result = await uploadFileInChunks(makeFile(size), {
      conversationId: 7,
      onProgress: (percent, loaded, total) => progress.push([percent, loaded, total]),
    })
    expect(result.file).toEqual({ id: expect.stringMatching(/^f-u/), size })
    expect(requests.length).toBe(4)
    expect(requests.map((r) => r.offset)).toEqual([0, 4194304, 8388608, 12582912])
    expect(requests.every((r) => r.total === size && r.params.conversationId === '7')).toBe(true)
    expect(requests.every((r) => r.headers.Authorization === 'Bearer tkn')).toBe(true)
    expect(new Set(requests.map((x) => x.params.uploadId)).size).toBe(1)
    const percents = progress.map((p) => p[0])
    for (let i = 1; i < percents.length; i += 1) expect(percents[i]).toBeGreaterThanOrEqual(percents[i - 1])
    expect(percents[percents.length - 1]).toBe(100)
    expect(percents.filter((p) => p > 0 && p < 100).length).toBeGreaterThanOrEqual(3)
  })

  it('单个分片网络失败时只重试该片，不影响其他并发分片', async () => {
    const size = 12 * 1024 * 1024
    let failed = false
    handler = (xhr) => {
      if (xhr.offset === 4194304 && !failed) {
        failed = true
        return { abortNetwork: true }
      }
      return { ok: true }
    }
    const result = await uploadFileInChunks(makeFile(size))
    expect(result.file.size).toBe(size)
    expect(requests.length).toBe(4)
    expect(requests.map((r) => r.offset)).toEqual([0, 4194304, 8388608, 4194304])
    expect(new Set(requests.map((r) => r.params.uploadId)).size).toBe(1)
  })

  it('会话过期（409）时中止在途分片并换新会话重传一次', async () => {
    const size = 12 * 1024 * 1024
    let expired = false
    handler = (xhr) => {
      if (xhr.offset === 8388608 && !expired) {
        expired = true
        return { restart: true }
      }
      return { ok: true }
    }
    const result = await uploadFileInChunks(makeFile(size))
    expect(result.file.size).toBe(size)
    const ids = requests.map((r) => r.params.uploadId)
    expect(new Set(ids).size).toBe(2)
    expect(requests.map((r) => r.offset)).toEqual([0, 4194304, 8388608, 0, 4194304, 8388608])
  })

  it('abort() 中止全部在途分片并拒绝', async () => {
    handler = (xhr) => (xhr.offset === 4194304 ? { hold: true } : { ok: true })
    const req = uploadFileInChunks(makeFile(16 * 1024 * 1024))
    setTimeout(() => req.xhr.abort(), 20)
    await expect(req).rejects.toThrow('上传已取消')
    expect(requests.map((r) => r.offset)).toEqual([0, 4194304, 8388608, 12582912])
    expect(requests.every((r) => r.aborted || r.status === 200)).toBe(true)
  })
})

describe('浏览器原生即时下载', () => {
  it('只换取短时票据后立刻触发 <a download>，不读取整份文件 Blob', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    // client 响应拦截器已解包，直接返回 data 本体
    client.get.mockResolvedValue({ url: '/api/v1/message-archive/files/f1/download?ticket=abc', fileName: '报告.pdf' })

    await triggerBrowserDownload('f1', '报告.pdf')

    expect(client.get).toHaveBeenCalledWith('/message-archive/files/f1/download-ticket')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(clickSpy).toHaveBeenCalledTimes(1)
    clickSpy.mockRestore()
    fetchSpy.mockRestore()
  })
})
