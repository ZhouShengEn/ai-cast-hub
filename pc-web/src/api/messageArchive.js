import client from './client'
import { authHeaders, noteAuthFailure } from '../utils/authHeaders'

/** 消息留存 API：会话、消息、文件上传与文件列表 */
export default {
  listConversations() { return client.get('/message-archive/conversations') },
  createConversation(title = '') { return client.post('/message-archive/conversations', { title }) },
  deleteConversation(id) { return client.delete(`/message-archive/conversations/${id}`) },
  /** 重命名会话 */
  renameConversation(id, title) { return client.put(`/message-archive/conversations/${id}`, { title }) },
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
   * 流式上传文件（最大 10GB），通过 XHR 上报上传进度。
   * @returns {Promise<{file: object}>}
   */
  uploadFileStream(file, { conversationId, onProgress } = {}) {
    const xhr = new XMLHttpRequest()
    const params = new URLSearchParams({
        name: file?.name || '未命名文件',
        mimeType: file?.type || 'application/octet-stream',
      })
    if (conversationId != null && conversationId !== '') params.set('conversationId', String(conversationId))
    xhr.open('POST', `/api/v1/message-archive/files/upload?${params.toString()}`)
    // 固定为二进制流，避免被全局 JSON 解析中间件当作 JSON 处理
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    // 已登录时附带登录凭证：消息留存的数据归属到当前用户
    const headers = authHeaders()
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v)
    const request = new Promise((resolve, reject) => {
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return
        const percent = Math.max(0, Math.min(100, Math.round((event.loaded / event.total) * 100)))
        onProgress?.(percent, event.loaded, event.total)
      }
      xhr.onload = () => {
        noteAuthFailure(xhr)
        try {
          const body = JSON.parse(xhr.responseText || '{}')
          if (xhr.status >= 200 && xhr.status < 300 && body.code === 0) resolve(body.data)
          else reject(new Error(body.message || `上传失败（HTTP ${xhr.status}）`))
        } catch (_) {
          reject(new Error(`上传失败（HTTP ${xhr.status}）`))
        }
      }
      xhr.onerror = () => reject(new Error('网络异常，文件上传失败'))
      xhr.onabort = () => reject(new Error('上传已取消'))
      xhr.send(file)
    })
    // 暴露底层请求：离开页面或移除消息时可中止上传
    request.xhr = xhr
    return request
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
