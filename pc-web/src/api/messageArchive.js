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
 * 选择每片的字节数：
 * - 512KB 以内整块发送；
 * - 更大的文件尽量拆成约 32 片（1MB ~ 8MB/16MB），浏览器在上传时每片完成就能推进一次进度，
 *   即使 HTTP/2 下拿不到片内进度事件，进度条也能持续、均匀地前进。
 */
export function pickChunkSize(size) {
  if (size <= 512 * 1024) return Math.max(size, 1)
  const cap = size > 512 * 1024 * 1024 ? 16 * 1024 * 1024 : 8 * 1024 * 1024
  return Math.min(cap, Math.max(1024 * 1024, Math.ceil(size / 32)))
}

const CHUNK_RETRIES = 2

/**
 * 分片上传：文件按偏移逐片发送到 POST /message-archive/files/upload（带 uploadId / offset / total）。
 * 每片落盘后即回报已接收字节数，因此无论 HTTP/1.1 还是 HTTP/2 都有连续、准确的进度；
 * 单片网络失败自动重试，会话过期（409）时自动从头重传一次。
 * @returns {Promise<{file: object}>} 附带 .xhr.abort() 用于中止
 */
export function uploadFileInChunks(file, { conversationId, onProgress } = {}) {
  const total = file?.size || 0
  const chunkSize = pickChunkSize(total)
  let uploadId = newUploadId()
  let offset = 0
  let aborted = false
  let currentXhr = null
  let restarted = false

  const report = (loaded) => {
    const percent = total ? Math.max(0, Math.min(100, Math.floor((loaded / total) * 100))) : 100
    onProgress?.(Math.min(percent, 100), loaded, total)
  }

  // 发送一片：resolve 服务端响应 data（含 file 表示整份文件已完成）
  const sendChunk = (chunk) => new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      name: file?.name || '未命名文件',
      mimeType: file?.type || 'application/octet-stream',
      uploadId,
      offset: String(offset),
      total: String(total),
    })
    if (conversationId != null && conversationId !== '') params.set('conversationId', String(conversationId))
    const xhr = new XMLHttpRequest()
    currentXhr = xhr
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
      if (currentXhr === xhr) currentXhr = null
      fn(value)
    }
    // HTTP/1.1 下片内也会持续上报，叠加起来更丝滑；HTTP/2 下浏览器不上报该事件，靠分片完成推进进度
    xhr.upload.onprogress = (event) => {
      if (aborted || !event.lengthComputable) return
      report(offset + Math.min(event.loaded, chunk.size))
    }
    xhr.onload = () => {
      noteAuthFailure(xhr)
      let body = {}
      try { body = JSON.parse(xhr.responseText || '{}') } catch (_) { body = {} }
      if (xhr.status >= 200 && xhr.status < 300 && body.code === 0) {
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

  const run = async () => {
    if (!total) throw new Error('文件内容为空')
    report(0)
    while (offset < total) {
      const end = Math.min(total, offset + chunkSize)
      const chunk = file.slice(offset, end)
      let retryable = null
      for (let attempt = 0; attempt <= CHUNK_RETRIES; attempt += 1) {
        if (aborted) throw Object.assign(new Error('上传已取消'), { aborted: true })
        try {
          const data = await sendChunk(chunk)
          if (data?.file) {
            report(total)
            return data
          }
          retryable = null
          break
        } catch (err) {
          if (aborted || err.aborted) throw Object.assign(new Error('上传已取消'), { aborted: true })
          // 4xx 中除 409（会话过期/位置不匹配）外均为不可重试错误
          if (err.status === 400 || err.status === 401 || err.status === 403 || err.status === 413) throw err
          retryable = err
          if (err.status === 409) break
          if (attempt >= CHUNK_RETRIES) throw err
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
        }
      }
      if (retryable) {
        // 上传会话已失效（如服务端重启）：换一个新会话从头重传一次
        if (restarted || aborted) throw retryable
        restarted = true
        uploadId = newUploadId()
        offset = 0
        report(0)
        continue
      }
      offset = end
      if (offset < total) report(offset)
    }
    throw new Error('上传未完成')
  }

  const request = run()
  // 暴露中止能力：离开页面或移除发送中的消息时可中断当前分片
  request.xhr = {
    abort: () => {
      aborted = true
      try { currentXhr?.abort() } catch (_) { /* 已结束则忽略 */ }
    },
  }
  return request
}

/** 消息留存 API：会话、消息、文件上传与文件列表 */

/** 消息留存 API：会话、消息、文件上传与文件列表 */
export default {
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

  /** 带认证头下载，返回 Blob（<a download> 无法携带自定义头） */
  async downloadFile(id) {
    const response = await fetch(`/api/v1/message-archive/files/${encodeURIComponent(id)}/download`, {
      headers: authHeaders(),
    })
    noteAuthFailure(response)
    if (!response.ok) throw new Error(`下载失败（HTTP ${response.status}）`)
    return response.blob()
  },
}
