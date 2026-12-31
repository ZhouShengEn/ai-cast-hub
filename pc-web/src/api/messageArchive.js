import client from './client'
import { authHeaders, noteAuthFailure } from '../utils/authHeaders'

/** 生成随机的分片上传会话标识 */
function newUploadId() {
  const bytes = new Uint8Array(12)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  return 'u' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * 选择每片的字节数（并发分片模式）：
 * - 1MB 以内整块发送；
 * - 更大的文件按 4MB ~ 16MB 分片，保证有足够片数可供并发流同时传输，
 *   同时每片完成都能推进一次进度（HTTP/2 下不依赖片内进度事件）。
 */
export function pickChunkSize(size) {
  if (size <= 1024 * 1024) return Math.max(size, 1)
  const cap = 16 * 1024 * 1024
  return Math.min(cap, Math.max(4 * 1024 * 1024, Math.ceil(size / 64)))
}

const CHUNK_RETRIES = 2
/** 同时传输的分片数：高延迟链路上吞吐近似线性提升，又不会把移动端内存/连接打满 */
const MAX_PARALLEL = 4

/**
 * 并发分片上传：文件按偏移切分，最多 MAX_PARALLEL 片同时发往
 * POST /message-archive/files/upload（带 uploadId / offset / total）。
 * 服务端按绝对偏移乱序落盘并合并已覆盖区间，全片覆盖后提交正式文件。
 * 单片网络失败只重试该片；会话过期（409）时中止在途请求并换新会话重传一次。
 * @returns {Promise<{file: object}>} 附带 .xhr.abort() 用于中止
 */
export function uploadFileInChunks(file, { conversationId, onProgress } = {}) {
  const total = file?.size || 0
  const chunkSize = pickChunkSize(total)
  let uploadId = newUploadId()
  let aborted = false
  let restarted = false
  let finalized = false
  let finished = false
  const activeXhrs = new Set()
  /** 每片当前已传字节数（offset -> bytes），用于汇总连续、乱序友好的总进度 */
  const chunkProgress = new Map()

  const report = () => {
    let loaded = 0
    for (const bytes of chunkProgress.values()) loaded += bytes
    const safeLoaded = Math.min(loaded, total)
    const percent = total ? Math.max(0, Math.min(100, Math.floor((safeLoaded / total) * 100))) : 100
    onProgress?.(Math.min(percent, 100), safeLoaded, total)
  }

  const abortActive = () => {
    for (const xhr of [...activeXhrs]) {
      try { xhr.abort() } catch (_) { /* 已结束则忽略 */ }
    }
    activeXhrs.clear()
  }

  // 发送单个偏移区间：resolve 服务端响应 data（含 file 表示整份文件已完成）
  const sendChunk = (offset, end) => new Promise((resolve, reject) => {
    const chunk = file.slice(offset, end)
    const params = new URLSearchParams({
      name: file?.name || '未命名文件',
      mimeType: file?.type || 'application/octet-stream',
      uploadId,
      offset: String(offset),
      total: String(total),
    })
    if (conversationId != null && conversationId !== '') params.set('conversationId', String(conversationId))
    const xhr = new XMLHttpRequest()
    activeXhrs.add(xhr)
    xhr.open('POST', `/api/v1/message-archive/files/upload?${params.toString()}`)
    // 固定为二进制流，避免被全局 JSON 解析中间件当作 JSON 处理
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    // 已登录时附带登录凭证：消息留存的数据归属到当前用户
    const headers = authHeaders()
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v)

    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      activeXhrs.delete(xhr)
      fn(value)
    }
    // HTTP/1.1 下片内也会持续上报；HTTP/2 下靠分片完成更新进度
    xhr.upload.onprogress = (event) => {
      if (aborted || !event.lengthComputable) return
      chunkProgress.set(offset, Math.min(event.loaded, chunk.size))
      report()
    }
    xhr.onload = () => {
      noteAuthFailure(xhr)
      let body = {}
      try { body = JSON.parse(xhr.responseText || '{}') } catch (_) { body = {} }
      if (xhr.status >= 200 && xhr.status < 300 && body.code === 0) {
        chunkProgress.set(offset, chunk.size)
        report()
        return finish(resolve, body.data || {})
      }
      const err = new Error(body.message || `上传失败（HTTP ${xhr.status}）`)
      err.status = xhr.status
      finish(reject, err)
    }
    xhr.onerror = () => {
      const err = new Error('网络异常，文件上传失败')
      err.network = true
      finish(reject, err)
    }
    xhr.onabort = () => {
      const err = new Error('上传已取消')
      err.aborted = true
      finish(reject, err)
    }
    xhr.send(chunk)
  })

  // 所有分片确认接收后主动请求服务端提交，避免并发乱序下最后一次提交被漏掉
  const finalizeChunk = () => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    activeXhrs.add(xhr)
    xhr.open('POST', `/api/v1/message-archive/files/upload/finalize?uploadId=${encodeURIComponent(uploadId)}`)
    for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v)
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      activeXhrs.delete(xhr)
      fn(value)
    }
    xhr.onload = () => {
      noteAuthFailure(xhr)
      let body = {}
      try { body = JSON.parse(xhr.responseText || '{}') } catch (_) { body = {} }
      if (xhr.status >= 200 && xhr.status < 300 && body.code === 0) return finish(resolve, body.data || {})
      const err = new Error(body.message || `提交失败（HTTP ${xhr.status}）`)
      err.status = xhr.status
      err.data = body.data
      finish(reject, err)
    }
    xhr.onerror = () => finish(reject, Object.assign(new Error('网络异常，提交失败'), { network: true }))
    xhr.onabort = () => finish(reject, Object.assign(new Error('上传已取消'), { aborted: true }))
    xhr.send()
  })

  const run = async () => {
    if (!total) throw new Error('文件内容为空')
    const offsets = []
    for (let offset = 0; offset < total; offset += chunkSize) offsets.push(offset)

    while (true) {
      chunkProgress.clear()
      finalized = false
      report()
      let cursor = 0
      let restartNeeded = false
      let fatal = null

      const worker = async () => {
        while (!aborted && !finished && !restartNeeded && !fatal) {
          const idx = cursor++
          if (idx >= offsets.length) return
          const offset = offsets[idx]
          const end = Math.min(total, offset + chunkSize)
          let retryable = null
          for (let attempt = 0; attempt <= CHUNK_RETRIES; attempt += 1) {
            if (aborted || finished || restartNeeded) return
            try {
              const data = await sendChunk(offset, end)
              if (data?.file) {
                finished = true
                return data
              }
              retryable = null
              break
            } catch (err) {
              if (aborted || finished || err.aborted) return
              // 4xx 中除 409（会话过期/大小不一致）外均为不可重试错误
              if (err.status === 400 || err.status === 401 || err.status === 403 || err.status === 413) {
                fatal = err
                return
              }
              retryable = err
              if (err.status === 409) { restartNeeded = true; return }
              if (attempt >= CHUNK_RETRIES) { fatal = err; return }
              await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
            }
          }
          if (retryable && !restartNeeded && !fatal) fatal = retryable
        }
      }

      const results = await Promise.all(
        Array.from({ length: Math.min(MAX_PARALLEL, offsets.length) }, () => worker()),
      )
      if (finished) {
        const done = results.find((r) => r && r.file)
        if (done) {
          report()
          onProgress?.(100, total, total)
          return done
        }
      }
      if (aborted) throw Object.assign(new Error('上传已取消'), { aborted: true })
      if (fatal) throw fatal
      if (!finalized && !restartNeeded) {
        finalized = true
        try {
          const data = await finalizeChunk()
          if (data?.file) {
            onProgress?.(100, total, total)
            return data
          }
          fatal = new Error('上传未完成')
        } catch (err) {
          if (err.aborted) throw err
          const missing = err.status === 409 && Array.isArray(err.data?.missing) ? err.data.missing : []
          if (missing.length) {
            // 服务端报告缺失区间：只补传缺口，再提交一次
            try {
              for (const [start, end] of missing) {
                for (let offset = start; offset < end && !aborted; offset += chunkSize) {
                  const data = await sendChunk(offset, Math.min(end, offset + chunkSize))
                  if (data?.file) {
                    onProgress?.(100, total, total)
                    return data
                  }
                }
              }
              if (!aborted) {
                const data = await finalizeChunk()
                if (data?.file) {
                  onProgress?.(100, total, total)
                  return data
                }
              }
              fatal = new Error('上传未完成')
            } catch (retryErr) {
              fatal = retryErr
            }
          } else if (err.status === 409) {
            // 会话已失效：换新 uploadId 重传一次
            restartNeeded = true
          } else {
            fatal = err
          }
        }
      }
      if (fatal) throw fatal
      if (restartNeeded) {
        // 上传会话已失效（如服务端重启）：中止在途分片，换新会话重传一次
        if (restarted) throw new Error('上传会话多次失效，请重新选择文件')
        restarted = true
        abortActive()
        uploadId = newUploadId()
        continue
      }
      throw new Error('上传未完成')
    }
  }

  const request = run()
  // 暴露中止能力：离开页面或移除发送中的消息时可中断全部在途分片
  request.xhr = { abort: () => { aborted = true; abortActive() } }
  return request
}

/** 消息留存 API：会话、消息、文件上传与文件列表 */

/** 消息留存 API：会话、消息、文件上传与文件列表 */
const archiveApi = {
  listConversations() { return client.get('/message-archive/conversations') },
  createConversation(title = '') { return client.post('/message-archive/conversations', { title }) },
  deleteConversation(id) { return client.delete(`/message-archive/conversations/${id}`) },
  /** 重命名会话 */
  renameConversation(id, title) { return client.put(`/message-archive/conversations/${id}`, { title }) },
  /** 置顶 / 取消置顶 */
  setConversationPinned(id, pinned) { return client.put(`/message-archive/conversations/${id}`, { pinned }) },
  /** 拖拽排序持久化 */
  reorderConversations(ids) { return client.put('/message-archive/conversations/reorder', { ids }) },
  listMessages(conversationId) { return client.get(`/message-archive/conversations/${conversationId}/messages`) },
  /** 会话内历史搜索：匹配消息文字与消息内文件名 */
  searchMessages(conversationId, q) {
    return client.get(`/message-archive/conversations/${conversationId}/messages/search`, { params: { q } })
  },
  sendMessage(payload) { return client.post('/message-archive/messages', payload) },
  updateMessage(id, content) { return client.put(`/message-archive/messages/${id}`, { content }) },
  deleteMessage(id) { return client.delete(`/message-archive/messages/${id}`) },
  /** 文件列表：传 conversationId 时只返回该会话关联的文件，不传返回全部会话文件 */
  listFiles(conversationId) {
    return client.get('/message-archive/files', {
      params: conversationId != null && conversationId !== '' ? { conversationId } : {},
    })
  },

  /** 批量清除文件（同步删除服务器磁盘文件） */
  clearFiles(ids) {
    return client.post('/message-archive/files/clear', { ids })
  },

  /** 上传文件（base64，兼容旧接口） */
  uploadFile({ name, mimeType, contentBase64, conversationId }) {
    return client.post('/message-archive/files', { name, mimeType, contentBase64, conversationId })
  },

  /**
   * 上传文件（最大 10GB），分片发送并持续上报进度。
   * @returns {Promise<{file: object}>} 附带 .xhr.abort()
   */
  uploadFileStream(file, options = {}) {
    return uploadFileInChunks(file, options)
  },

  /** 带认证头下载，返回 Blob（供图片 / 视频 / 文档在线预览与剪贴板使用） */
  async downloadFile(id) {
    const response = await fetch(`/api/v1/message-archive/files/${encodeURIComponent(id)}/download`, {
      headers: authHeaders(),
    })
    noteAuthFailure(response)
    if (!response.ok) throw new Error(`下载失败（HTTP ${response.status}）`)
    return response.blob()
  },

  /** 换取短时下载票据地址（浏览器原生下载无法携带 Authorization 头） */
  async getDownloadUrl(id) {
    // client 响应拦截器已解包 { code, data }，这里拿到的是 data 本体
    const res = await client.get(`/message-archive/files/${encodeURIComponent(id)}/download-ticket`)
    const url = res?.url
    if (!url) throw new Error('获取下载链接失败')
    return url
  },
}

/**
 * 立刻交由浏览器原生下载：只换取一个极小的短时票据，不把文件内容读进内存。
 * 点击后浏览器下载管理器即刻出现并持续显示进度 / 支持断点续传。
 */
export async function triggerBrowserDownload(id, fileName) {
  const url = await archiveApi.getDownloadUrl(id)
  const a = document.createElement('a')
  a.href = url
  if (fileName) a.download = fileName
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export default archiveApi
