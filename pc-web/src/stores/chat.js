import { defineStore } from 'pinia'
import chatApi from '../api/chat'

/** 新建对话时的默认参数（切换模型时会按模型上限重新适配） */
const DEFAULT_CONFIG = {
  contextWindow: 128000,
  temperature: 0.7,
}

const SSE_FALLBACK_MESSAGE = '消息发送失败，请稍后重试'
/** 会话列表拖拽顺序本机持久化（主对话始终固定首位，不写入顺序表） */
const CHAT_ORDER_KEY = 'aicast:chatConversationOrder'

// 配置持久化去重：按对话分别防抖，拖动温度滑块时不产生大量请求（也不把配置写到别的对话）
const configPersistTimers = new Map()
/** 消息缓存最多保留的对话数量（超出淘汰最久未用的缓存，避免内存持续增长） */
const MAX_MESSAGE_CACHE_CONVS = 30

/**
 * 对话状态 Store — 管理对话列表、消息、流式输出、对话级参数
 *
 * 参数（选中模型 / 上下文窗口 / 推理强度）绑定在当前对话的 config 字段上，
 * 新建对话恢复默认值；切换模型时按新模型上限自动校正。
 */
export const useChatStore = defineStore('chat', {
  state: () => ({
    conversations: [],
    activeConversationId: null,
    messages: [],
    /** 按对话 id 缓存消息，切换对话来回时不丢失上下文 */
    messageCache: {},
    streaming: false,
    streamingContent: '',
    /** 当前选中模型（兜底值，实际以 config.model 为准） */
    selectedModel: 'openai:gpt-6.3',
    /** 对话级参数：{ model, contextWindow, temperature } */
    config: { ...DEFAULT_CONFIG },
    /** 模型元数据索引 id -> {contextWindow,...}（ChatPanel 注入，用于参数上限校验） */
    modelMetaMap: {},
    error: null,
    _abortController: null,
    /** 当前流所属对话/消息（切换对话时仍能把 token 写回原对话缓存） */
    _streamConvId: null,
    _streamMsgId: null,
    /** selectConversation 竞态序号 */
    _selectSeq: 0,
  }),

  getters: {
    activeConversation: (state) => {
      if (!state.activeConversationId) return null
      return state.conversations.find((c) => c.id === state.activeConversationId) || null
    },

    /** 当前生效模型：优先对话配置 */
    effectiveModel(state) {
      return state.config.model || state.selectedModel
    },

    sortedConversations: (state) => {
      return [...state.conversations].sort((a, b) => {
        // 主对话永远在第一位
        const pa = a.isPrimary || a.is_primary ? 1 : 0
        const pb = b.isPrimary || b.is_primary ? 1 : 0
        if (pa !== pb) return pb - pa
        // 拖拽调整过顺序时严格按 sortOrder 升序
        const oa = Number.isFinite(a.sortOrder) ? a.sortOrder : 999999
        const ob = Number.isFinite(b.sortOrder) ? b.sortOrder : 999999
        if (oa !== ob) return oa - ob
        // 未排序过按创建时间倒序（新的在前）
        const da = new Date(a.createdAt || a.created_at || a.updatedAt || 0).getTime()
        const db = new Date(b.createdAt || b.created_at || b.updatedAt || 0).getTime()
        return db - da
      })
    },
  },

  actions: {
    setModelMetaMap(map) {
      this.modelMetaMap = map || {}
    },

    /** 获取对话列表（兼容后端 {list} 与直接数组两种结构），并恢复本机拖拽排序 */
    async fetchConversations() {
      this.error = null
      try {
        const data = await chatApi.getConversations()
        const list = Array.isArray(data) ? data : (Array.isArray(data?.list) ? data.list : [])
        let order = []
        try { order = JSON.parse(localStorage.getItem(CHAT_ORDER_KEY) || '[]') } catch (_) { order = [] }
        const index = new Map(order.map((id, i) => [String(id), i]))
        const min = Math.min(0, ...[...index.values()])
        let fallback = min - 1
        this.conversations = list.map((c) => ({
          ...c,
          sortOrder: index.has(String(c.id)) ? index.get(String(c.id)) : fallback--,
        }))
        return this.conversations
      } catch (err) {
        this.error = err.message
        throw err
      }
    },

    /** 拖拽排序：主对话固定首位不可移动，其余按传入顺序持久化 */
    reorderConversations(ids) {
      if (!Array.isArray(ids) || !ids.length) return
      const order = new Map(ids.map((id, i) => [String(id), i]))
      const next = [...this.conversations].sort((a, b) => {
        const pa = a.isPrimary || a.is_primary ? 1 : 0
        const pb = b.isPrimary || b.is_primary ? 1 : 0
        if (pa !== pb) return pb - pa
        const oa = order.has(String(a.id)) ? order.get(String(a.id)) : 999999
        const ob = order.has(String(b.id)) ? order.get(String(b.id)) : 999999
        if (oa !== ob) return oa - ob
        return 0
      })
      next.forEach((c, i) => { if (!(c.isPrimary || c.is_primary)) c.sortOrder = i })
      this.conversations = next
      try {
        localStorage.setItem(CHAT_ORDER_KEY, JSON.stringify(next.filter((c) => !(c.isPrimary || c.is_primary)).map((c) => String(c.id))))
      } catch (_) {}
    },

    /** 统一消息字段：后端为 snake_case，组件使用 camelCase */
    normalizeMessage(msg) {
      const rawUsage = msg.usage || {}
      const inputTokens = Number(msg.input_tokens ?? rawUsage.inputTokens) || 0
      const outputTokens = Number(msg.output_tokens ?? rawUsage.outputTokens) || 0
      const costRmb = Number(msg.cost_rmb ?? rawUsage.costRmb) || 0
      const hasUsage = inputTokens > 0 || outputTokens > 0 || costRmb > 0
      return {
        id: msg.id,
        role: msg.role,
        content: msg.content ?? '',
        createdAt: msg.createdAt || msg.created_at || new Date().toISOString(),
        error: !!msg.error,
        errorType: msg.errorType || '',
        errorDetail: msg.errorDetail || '',
        usage: hasUsage
          ? { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens, costRmb }
          : null,
      }
    },

    /** 修改对话标题（后端持久化，会话列表同步更新） */
    async renameConversation(convId, title) {
      const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 60)
      if (!name) throw new Error('对话标题不能为空')
      const conv = this.conversations.find((c) => String(c.id) === String(convId))
      if (String(convId).startsWith('temp_')) {
        if (conv) conv.title = name
        return conv
      }
      const updated = await chatApi.updateConversationTitle(convId, name)
      if (conv) conv.title = updated?.title || name
      return conv
    },

    /** 把当前消息流同步到该对话的缓存（带上限淘汰，防止历史对话缓存无限堆积） */
    syncMessageCache(convId) {
      if (!convId) return
      const key = String(convId)
      const normalized = this.messages.map((m) => this.normalizeMessage(m))
      // 重新插入保证顺序反映最近使用
      delete this.messageCache[key]
      this.messageCache[key] = normalized
      const keys = Object.keys(this.messageCache)
      if (keys.length > MAX_MESSAGE_CACHE_CONVS) {
        for (const k of keys) {
          if (keys.length <= MAX_MESSAGE_CACHE_CONVS) break
          if (k === key) continue
          delete this.messageCache[k]
          keys.splice(keys.indexOf(k), 1)
        }
      }
    },

    /** 选择对话并加载消息，同时恢复该对话的参数配置（带竞态保护：快速切换时只采用最后一次选择的结果） */
    async selectConversation(convId) {
      this.activeConversationId = convId
      this.error = null
      const key = String(convId)
      const reqToken = (this._selectSeq = (this._selectSeq || 0) + 1)

      // 先用缓存恢复完整上下文，避免切换瞬间空白
      this.messages = Array.isArray(this.messageCache[key])
        ? this.messageCache[key].map((m) => this.normalizeMessage(m))
        : []

      const conv = this.conversations.find((c) => String(c.id) === key)
      this.applyConversationConfig(conv)

      try {
        const data = await chatApi.getMessages(convId)
        // 等待期间用户已切到其它对话：丢弃过期响应，避免把旧对话消息盖到新对话上
        if (reqToken !== this._selectSeq || String(this.activeConversationId) !== key) {
          return this.messages
        }
        const list = Array.isArray(data) ? data : (Array.isArray(data?.messages) ? data.messages : [])
        if (list.length || !this.messages.length) {
          this.messages = list.map((m) => this.normalizeMessage(m))
          this.messageCache[key] = this.messages.map((m) => this.normalizeMessage(m))
        }
        return this.messages
      } catch (err) {
        if (reqToken === this._selectSeq && String(this.activeConversationId) === key) {
          this.error = err.message
        }
        // 接口失败时保留已缓存的上下文，不把已加载的消息清空
        return this.messages
      }
    },

    /** 从对话对象恢复参数配置 */
    applyConversationConfig(conv) {
      const saved = conv?.config || {}
      const model = saved.model || this.selectedModel
      const maxCtx = (this.modelMetaMap[model] || {}).contextWindow || 128000
      const ctx = Number(saved.contextWindow) || DEFAULT_CONFIG.contextWindow
      this.config = {
        model,
        contextWindow: Math.min(maxCtx, Math.max(1000, ctx)),
        temperature: typeof saved.temperature === 'number'
          ? Math.min(2, Math.max(0, saved.temperature))
          : DEFAULT_CONFIG.temperature,
      }
      if (model) this.selectedModel = model
    },

    /** 持久化当前参数到对话对象（本地立即生效，后端异步防抖写入，失败静默兜底） */
    persistConfig() {
      const conv = this.activeConversation
      if (!conv) return
      const config = { ...this.config }
      conv.config = config
      const convId = conv.id
      if (!convId || String(convId).startsWith('temp_')) return

      const key = String(convId)
      if (configPersistTimers.has(key)) clearTimeout(configPersistTimers.get(key))
      configPersistTimers.set(key, setTimeout(async () => {
        configPersistTimers.delete(key)
        try {
          await chatApi.updateConfig(convId, config)
        } catch (_) {
          // 配置同步失败不阻塞聊天，本地配置与对话对象已生效
        }
      }, 200))
    },

    /** 创建新对话（立即调用后端持久化，失败降级为临时对话，不阻塞 UI） */
    async createConversation(model = this.effectiveModel) {
      const tempConv = {
        id: `temp_${Date.now()}`,
        title: '新对话',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        config: { model, ...DEFAULT_CONFIG },
        _creating: true,
        sortOrder: Math.min(0, ...this.conversations.filter((c) => Number.isFinite(c.sortOrder)).map((c) => c.sortOrder)) - 1,
      }
      this.conversations.unshift(tempConv)
      this.activeConversationId = tempConv.id
      this._selectSeq = (this._selectSeq || 0) + 1
      this.messages = []
      this.streamingContent = ''
      this.config = { model, ...DEFAULT_CONFIG }
      this.selectedModel = model

      try {
        const realConv = await chatApi.createConversation({
          model,
          config: { model, ...DEFAULT_CONFIG },
        })
        if (realConv && realConv.id != null) {
          this._replaceTempConversation(tempConv.id, realConv.id, realConv)
          return this.activeConversation
        }
      } catch {
        tempConv._creating = false
      }
      return tempConv
    },

    /** 删除对话 */
    async deleteConversation(convId) {
      this.error = null
      const target = this.conversations.find((c) => String(c.id) === String(convId))
      if (target && (target.isPrimary || target.is_primary)) {
        throw new Error('主对话为常驻会话，不可删除')
      }
      try {
        if (!String(convId).startsWith('temp_')) await chatApi.deleteConversation(convId)
        this.conversations = this.conversations.filter((c) => String(c.id) !== String(convId))
        // 清理该对话的消息缓存与待执行的配置持久化定时器，避免残留占用内存/误写
        delete this.messageCache[String(convId)]
        if (configPersistTimers.has(String(convId))) {
          clearTimeout(configPersistTimers.get(String(convId)))
          configPersistTimers.delete(String(convId))
        }
        if (String(this.activeConversationId) === String(convId)) {
          this.cancelStream()
          this.activeConversationId = null
          this.messages = []
          this.streamingContent = ''
        }
      } catch (err) {
        this.error = err.message
        throw err
      }
    },

    /**
     * 发送消息（SSE 流式响应）
     * onError 回调的 err 携带 type：auth/rate_limit/model/timeout/network/stream/quota/unknown
     */
    async sendMessage(convId, content, model, { onToken, onDone, onError } = {}) {
      // 并发互斥：同一时刻只允许一条流式回复，避免两个流同时写 streamingContent 互相覆盖
      if (this.streaming) {
        const busyErr = new Error('上一条消息仍在生成中，请稍候或先停止生成')
        busyErr.type = 'busy'
        if (onError) onError(busyErr)
        return
      }
      this.error = null
      this.streaming = true
      this.streamingContent = ''
      this._streamConvId = String(convId)
      this._streamMsgId = null

      this.messages.push({
        id: `user_${Date.now()}`,
        role: 'user',
        content,
        createdAt: new Date().toISOString(),
      })
      const aiMsgId = `ai_${Date.now()}`
      this._streamMsgId = aiMsgId
      this.messages.push({
        id: aiMsgId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        streaming: true,
      })
      this.syncMessageCache(convId)

      let activeConvId = convId
      const params = {
        temperature: this.config.temperature,
        contextWindow: this.config.contextWindow,
        maxTokens: Math.min(32768, Math.max(256, Math.round(this.config.contextWindow * 0.25))),
      }

      try {
        const { abort, stream } = await chatApi.sendMessage(activeConvId, content, model, params)
        this._abortController = { abort }

        const reader = stream.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const normalized = buffer.replace(/\r\n/g, '\n')
          const events = normalized.split('\n\n')
          buffer = events.pop() || ''

          for (const eventText of events) {
            const dataLines = eventText.split('\n').filter((l) => l.startsWith('data:'))
            if (!dataLines.length) continue
            const payload = dataLines.map((l) => l.slice(5).trim()).join('\n').trim()
            if (!payload) continue

            if (payload === '[DONE]') {
              this.finishStream(aiMsgId)
              this.persistConfig()
              if (onDone) onDone()
              return
            }

            let parsed
            try {
              parsed = JSON.parse(payload)
            } catch (_) {
              const errObj = new Error(payload.slice(0, 300))
              errObj.type = 'stream'
              throw errObj
            }

            if (parsed.type === 'conversation_created') {
              this._replaceTempConversation(activeConvId, parsed.conversationId)
              activeConvId = parsed.conversationId
              this.syncMessageCache(activeConvId)
              continue
            }
            if (parsed.type === 'done') {
              // 写入本轮 token 消耗与折合人民币金额（供消息下方小字展示）
              if (parsed.usage) {
                const usage = parsed.usage
                const msg = this.messages.find((m) => m.id === aiMsgId)
                const inputTokens = Number(usage.inputTokens) || 0
                const outputTokens = Number(usage.outputTokens) || 0
                if (msg) {
                  msg.usage = {
                    inputTokens,
                    outputTokens,
                    totalTokens: Number(usage.totalTokens) || inputTokens + outputTokens,
                    costRmb: Number(usage.costRmb) || 0,
                  }
                }
              }
              this.finishStream(aiMsgId)
              this.persistConfig()
              if (onDone) onDone()
              continue
            }
            if (parsed.type === 'error') {
              const errObj = new Error(parsed.error || '流式响应错误')
              errObj.type = parsed.errorType || 'unknown'
              errObj.detail = parsed.detail || ''
              throw errObj
            }
            const token = parsed.token || parsed.content || ''
            if (token) {
              this.appendStreamToken(aiMsgId, token)
              if (onToken) onToken(token)
            }
          }
        }

        // 流结束但未收到显式 [DONE]：视为正常完成
        this.finishStream(aiMsgId)
        this.persistConfig()
        if (onDone) onDone()
      } catch (err) {
        if (err.name === 'AbortError') {
          this.finishStream(aiMsgId)
          return
        }
        this.streaming = false
        const msg = this.messages.find((m) => m.id === aiMsgId)
        if (msg) {
          // 异常直接作为对话流中的一条消息展示，不用 toast
          msg.content = err.message || SSE_FALLBACK_MESSAGE
          msg.streaming = false
          msg.error = true
          msg.errorType = err.type || 'unknown'
          msg.errorDetail = err.detail || ''
        } else {
          this.appendErrorMessage(err.message || SSE_FALLBACK_MESSAGE)
        }
        this.error = err.message
        this._streamConvId = null
        this._streamMsgId = null
        if (String(this.activeConversationId) === String(activeConvId)) {
          this.syncMessageCache(activeConvId)
        }
        if (onError) onError(err)
      }
    },

    /** 把异常作为一条对话消息写入消息流（fetch 层失败时使用） */
    appendErrorMessage(text) {
      this.streaming = false
      this.messages.push({
        id: `err_${Date.now()}`,
        role: 'assistant',
        content: text,
        createdAt: new Date().toISOString(),
        error: true,
      })
      this.syncMessageCache(this.activeConversationId)
    },

    cancelStream() {
      if (this._abortController) {
        this._abortController.abort()
        this._abortController = null
      }
      this.streaming = false
    },

    appendStreamToken(msgId, token) {
      this.streamingContent += token
      const streamConv = this._streamConvId || this.activeConversationId
      const isViewingStreamConv = String(this.activeConversationId) === String(streamConv)
      if (isViewingStreamConv) {
        const msg = this.messages.find((m) => m.id === msgId)
        if (msg) msg.content = this.streamingContent
        this.syncMessageCache(streamConv)
      } else {
        // 用户已切到其它对话：只更新流所属对话的缓存，不污染当前视图
        const cached = this.messageCache[String(streamConv)]
        if (Array.isArray(cached)) {
          const hit = cached.find((m) => m.id === msgId)
          if (hit) hit.content = this.streamingContent
        }
      }
    },

    finishStream(msgId) {
      this.streaming = false
      this._abortController = null
      const streamConv = this._streamConvId || this.activeConversationId
      const isViewingStreamConv = String(this.activeConversationId) === String(streamConv)
      if (isViewingStreamConv) {
        const msg = this.messages.find((m) => m.id === msgId)
        // 后端会先发 type=done 再发 [DONE]，两个事件都会走到这里。
        // 第二次调用时 streamingContent 已被清空，必须跳过，否则会把已生成的回复覆盖成空串。
        if (msg && msg.streaming) {
          msg.content = this.streamingContent
          msg.streaming = false
        }
        this.syncMessageCache(streamConv)
      } else {
        const cached = this.messageCache[String(streamConv)]
        if (Array.isArray(cached)) {
          const hit = cached.find((m) => m.id === msgId)
          if (hit) {
            if (hit.streaming) hit.content = this.streamingContent
            hit.streaming = false
          }
        }
      }
      this.streamingContent = ''
      this._streamConvId = null
      this._streamMsgId = null
    },

    _replaceTempConversation(tempId, realId, realConv) {
      // 临时 id 下缓存的消息迁移到真实 id，避免新建对话首条消息丢失
      const cached = this.messageCache[String(tempId)]
      if (cached) {
        this.messageCache[String(realId)] = cached
        delete this.messageCache[String(tempId)]
      }
      const index = this.conversations.findIndex((c) => String(c.id) === String(tempId))
      if (index >= 0) {
        const merged = realConv
          ? { ...this.conversations[index], ...realConv, _creating: false }
          : { ...this.conversations[index], id: realId, _creating: false }
        this.conversations.splice(index, 1, merged)
        this.activeConversationId = realId
      }
    },

    /** 设置当前模型并按模型上限适配上下文 */
    setModel(modelId) {
      this.selectedModel = modelId
      this.config.model = modelId
      const maxCtx = (this.modelMetaMap[modelId] || {}).contextWindow || 128000
      if (this.config.contextWindow > maxCtx) this.config.contextWindow = maxCtx
      this.persistConfig()
    },

    /** 更新上下文窗口（钳制到模型上限） */
    setContextWindow(value) {
      const max = (this.modelMetaMap[this.effectiveModel] || {}).contextWindow || 10000000
      this.config.contextWindow = Math.min(max, Math.max(1000, Math.round(Number(value) || 1000)))
      this.persistConfig()
    },

    /** 更新推理强度 */
    setTemperature(value) {
      this.config.temperature = Math.min(2, Math.max(0, Number(value) || 0))
      this.persistConfig()
    },
  },
})
