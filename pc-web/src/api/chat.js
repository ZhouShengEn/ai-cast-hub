import client from './client'

/**
 * 对话 API — 对话列表、消息、SSE 流式发送
 */
export default {
  /** 获取对话列表 */
  async getConversations() {
    return client.get('/chat/conversations', { params: { limit: 50 } })
  },

  /** 创建空对话（立即持久化，返回真实 id） */
  async createConversation({ model, config } = {}) {
    return client.post('/chat/conversations', { model, config })
  },

  /** 更新对话级配置（模型 / 上下文窗口 / 推理强度） */
  async updateConfig(convId, config) {
    return client.put(`/chat/conversation/${convId}/config`, config)
  },

  /** 修改对话标题 */
  async updateConversationTitle(convId, title) {
    return client.put(`/chat/conversation/${convId}`, { title })
  },

  /** 获取某个对话的消息列表 */
  async getMessages(convId) {
    return client.get(`/chat/conversation/${convId}/messages`)
  },

  /** 删除对话 */
  async deleteConversation(convId) {
    return client.delete(`/chat/conversation/${convId}`)
  },

  /** 单文件上限 50MB */
  ATTACHMENT_LIMIT: 50 * 1024 * 1024,

  /**
   * 上传对话附件（文件 / 图片，单文件最大 50MB），XHR 上报进度
   * @returns {Promise<{attachment: {id,name,mimeType,size,url}}>}
   */
  uploadAttachment(file, { onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      const params = new URLSearchParams({
        name: file?.name || '未命名文件',
        mimeType: file?.type || 'application/octet-stream',
      })
      xhr.open('POST', `/api/v1/chat/attachments/upload?${params.toString()}`)
      xhr.setRequestHeader('Content-Type', 'application/octet-stream')
      xhr.setRequestHeader('X-Device-UUID', localStorage.getItem('deviceUuid') || '')
      xhr.setRequestHeader('X-Transfer-Key', localStorage.getItem('transferKey') || '')
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return
        const percent = Math.max(0, Math.min(100, Math.round((event.loaded / event.total) * 100)))
        onProgress?.(percent, event.loaded, event.total)
      }
      xhr.onload = () => {
        try {
          const body = JSON.parse(xhr.responseText || '{}')
          if (xhr.status >= 200 && xhr.status < 300 && body.code === 0) resolve(body.data)
          else reject(new Error(body.message || `上传失败（HTTP ${xhr.status}）`))
        } catch (_) {
          reject(new Error(`上传失败（HTTP ${xhr.status}）`))
        }
      }
      xhr.onerror = () => reject(new Error('网络异常，附件上传失败'))
      xhr.onabort = () => reject(new Error('上传已取消'))
      xhr.send(file)
    })
  },

  /** 带认证头获取附件 Blob（用于图片预览与下载） */
  async downloadAttachment(id) {
    const response = await fetch(`/api/v1/chat/attachments/${encodeURIComponent(id)}`, {
      headers: {
        'X-Device-UUID': localStorage.getItem('deviceUuid') || '',
        'X-Transfer-Key': localStorage.getItem('transferKey') || '',
      },
    })
    if (!response.ok) throw new Error(`附件加载失败（HTTP ${response.status}）`)
    return response.blob()
  },

  /**
   * 发送消息 — 返回 SSE ReadableStream
   *
   * 使用 fetch + ReadableStream 读取 SSE 流式响应，
   * 不使用 axios（axios 不支持流式解析）。
   *
   * @param {string} convId  对话 ID
   * @param {string} content 消息内容
   * @param {string} model   模型 ID，如 'openai:gpt-6.3'
   * @param {object} params  对话级参数 {temperature, contextWindow, maxTokens}
   * @returns {Promise<{ abort: Function, stream: ReadableStream }>}
   */
  async sendMessage(convId, content, model, params = {}) {
    const deviceUuid = localStorage.getItem('deviceUuid') || ''
    const transferKey = localStorage.getItem('transferKey') || ''

    const controller = new AbortController()

    const response = await fetch('/api/v1/chat/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-UUID': deviceUuid,
        'X-Transfer-Key': transferKey,
      },
      body: JSON.stringify({
        // 后端 schema 约定字符串 ID，数值 ID 在此统一转换
        conversationId: convId && !String(convId).startsWith('temp_') ? String(convId) : undefined,
        content,
        model,
        temperature: params.temperature,
        contextWindow: params.contextWindow,
        maxTokens: params.maxTokens,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(text || `HTTP ${response.status}`)
    }

    return {
      abort: () => controller.abort(),
      stream: response.body,
    }
  },
}
