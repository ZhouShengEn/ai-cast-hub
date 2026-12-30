<template>
  <div class="flex h-full">
    <!-- 左侧对话列表 -->
    <Transition name="slide">
      <ConversationList
        v-if="showSidebar"
        :mobile="isMobile"
        :conversations="store.sortedConversations"
        :active-id="store.activeConversationId"
        :highlight-id="convHighlightId"
        @create="handleCreate"
        @select="handleSelect"
        @delete="handleDelete"
        @rename="handleRename"
        @reorder="handleReorder"
        @collapse="showSidebar = false"
      />
    </Transition>

    <!-- 中间：消息区（手机上与左侧列表二选一显示，各自占满整行） -->
    <div v-show="!isMobile || !showSidebar" class="flex-1 flex flex-col min-w-0">
      <!-- 顶部工具栏：桌面端一行排布；小屏折叠次要参数，优先保证消息区高度 -->
      <div class="chat-toolbar flex flex-wrap items-center gap-x-2 gap-y-1.5 px-2 sm:px-4 py-1.5 sm:py-2 border-b border-gray-100 bg-white shrink-0">
        <div class="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <!-- 对话列表已收起时，在顶部保留展开按钮；收起按钮已移到列表内新建对话旁 -->
          <button
            v-if="!showSidebar"
            class="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-gray-100 text-gray-500 shrink-0"
            title="展开对话列表"
            aria-label="展开对话列表"
            data-toggle-conversations
            @click="showSidebar = true"
          >▸</button>
          <h2 class="text-sm font-semibold text-gray-700 truncate max-w-[84px] sm:max-w-[200px]" data-chat-title>
            {{ store.activeConversation?.title || 'AI 对话' }}
          </h2>
        </div>

        <div class="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
          <ModelSelector
            :models="models"
            :selected-model="store.effectiveModel"
            :configured-providers="configuredProviders"
            :refreshing="modelRefreshing"
            :refresh-tip="modelRefreshTip"
            @select="handleModelSelect"
            @open="handleModelDropdownOpen"
            @refresh="refreshModels"
          />
          <button
            v-if="isMobile"
            type="button"
            class="chat-tools-toggle h-9 px-2.5 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-surface-50 active:bg-surface-100 flex items-center gap-1 shrink-0"
            :aria-expanded="mobileToolsOpen"
            aria-controls="chat-toolbar-more"
            data-toggle-chat-tools
            @click="mobileToolsOpen = !mobileToolsOpen"
          >
            ⚙ {{ mobileToolsOpen ? '收起' : '参数' }}
          </button>
        </div>

        <div
          id="chat-toolbar-more"
          class="chat-toolbar-more flex flex-wrap items-center gap-1.5 min-w-0 w-full sm:w-auto"
          :class="isMobile && !mobileToolsOpen ? 'hidden' : ''"
          data-chat-toolbar-more
        >
          <ChatParams
            :context-window="store.config.contextWindow"
            :max-context="currentModelMaxContext"
            :temperature="store.config.temperature"
            @update:context-window="store.setContextWindow"
            @update:temperature="store.setTemperature"
          />
          <button
            class="flex items-center gap-1.5 px-2.5 py-2 text-sm border border-gray-300 rounded-lg hover:bg-surface-50 transition-colors relative shrink-0"
            title="配置与生效 Key（在配置页选择一条 Key 作为当前生效 Key）"
            data-open-apikey-settings
            @click="showApiSettings = true"
          >
            🔑 <span class="hidden sm:inline">API Key</span>
            <span
              v-if="configuredProviders.length"
              class="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-green-500 text-white text-[10px] font-bold flex items-center justify-center"
            >{{ configuredProviders.length }}</span>
          </button>
          <button
            class="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-gray-100 text-gray-500 relative shrink-0"
            data-toggle-token
            @click="showTokenUsage = !showTokenUsage"
            title="Token 用量"
          >
            📊
          </button>
          <div class="relative shrink-0" data-chat-bg-menu>
            <button
              class="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-gray-100 text-gray-500"
              data-chat-bg-toggle
              title="对话背景"
              @click="bgMenuOpen = !bgMenuOpen"
            >🎨</button>
            <div
              v-if="bgMenuOpen"
              class="absolute right-0 top-10 z-40 w-36 rounded-xl border border-gray-200 bg-white shadow-lg p-1.5"
              data-chat-bg-picker
            >
              <div class="px-2 py-1 text-[10px] text-gray-400">背景与气泡配色</div>
              <button
                v-for="t in CHAT_BACKGROUNDS"
                :key="t.id"
                type="button"
                class="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-50 text-left"
                :class="t.id === bgId ? 'bg-primary-50' : ''"
                :data-chat-bg-option="t.id"
                @click="pickBackground(t.id)"
              >
                <span class="w-4 h-4 rounded border border-gray-200 shrink-0" :style="{ background: t.css }"></span>
                <span class="text-xs text-gray-700">{{ t.label }}</span>
                <span v-if="t.id === bgId" class="ml-auto text-primary-600 text-xs">✓</span>
              </button>
              <div class="mt-1 border-t border-gray-200 pt-1">
                <div class="px-2 py-1 text-[10px] text-gray-400">气泡样式</div>
                <button
                  v-for="b in CHAT_BUBBLE_STYLES"
                  :key="b.id"
                  type="button"
                  class="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-50 text-left"
                  :class="b.id === bubbleStyle ? 'bg-primary-50' : ''"
                  :data-chat-bubble-style="b.id"
                  @click="pickBubbleStyle(b.id)"
                >
                  <span class="w-4 h-4 rounded border border-gray-200 shrink-0" :style="{ background: b.swatch }"></span>
                  <span class="text-xs text-gray-700">{{ b.label }}</span>
                  <span v-if="b.id === bubbleStyle" class="ml-auto text-primary-600 text-xs">✓</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <!-- /chat-toolbar-more 结束位置：上面的背景选择器结构保持不变 -->

      <!-- Token 用量面板（可折叠） -->
      <div v-if="showTokenUsage" class="px-4 py-2 bg-white border-b border-gray-100">
        <TokenUsage :stats="tokenStats" />
      </div>

      <!-- 消息列表 -->
      <div ref="messageContainer" class="flex-1 overflow-y-auto px-4 py-4 chat-bg-layer" :style="chatBgStyle" :data-chat-bg="bgId" :data-chat-dark="chatTheme?.dark ? 'true' : undefined" :data-bubble-style="bubbleStyle">
        <div v-if="store.messages.length === 0 && !store.streaming" class="flex flex-col items-center justify-center h-full" :class="chatTheme?.dark ? 'text-gray-300' : 'text-gray-400'">
          <span class="text-5xl mb-4">💬</span>
          <p class="text-lg font-medium mb-1">开始与 AI 对话</p>
          <p class="text-sm">支持 GPT-6、Claude、Gemini、通义千问、文心、DeepSeek、GLM 等 7 大厂商模型</p>
        </div>

        <div v-else class="space-y-1">
          <ChatMessage
            v-for="msg in store.messages"
            :key="msg.id"
            :role="msg.role"
            :content="msg.content"
            :created-at="msg.createdAt"
            :streaming="msg.streaming || false"
            :error="msg.error || false"
            :usage="msg.usage || null"
          />
        </div>
      </div>

      <!-- 底部输入区 -->
      <div class="px-4 py-3 border-t border-gray-100 bg-white">
        <ChatInput
          ref="chatInputRef"
          :streaming="store.streaming"
          @send="handleSend"
          @stop="handleStop"
        />
      </div>
    </div>

    <ApiKeySettings
      :open="showApiSettings"
      :providers="providers"
      :api-keys="apiKeys"
      @close="showApiSettings = false"
      @changed="handleApiKeysChanged"
    />
  </div>
</template>

<script setup>
import { ref, computed, nextTick, inject, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useChatStore } from '../../stores/chat'
import { useDeviceStore } from '../../stores/device'
import { useUiStore } from '../../stores/ui'
import { CHAT_BACKGROUNDS, CHAT_BUBBLE_STYLES, getChatBackgroundId, setChatBackgroundId, getChatBubbleStyle, setChatBubbleStyle, chatBackgroundStyle, chatBubbleStyleStyle } from '../../utils/chatBackground'
import modelApi from '../../api/model'
import statsApi from '../../api/stats'
import ConversationList from './ConversationList.vue'
import ChatMessage from './ChatMessage.vue'
import ChatInput from './ChatInput.vue'
import ModelSelector from './ModelSelector.vue'
import ChatParams from './ChatParams.vue'
import ApiKeySettings from './ApiKeySettings.vue'
import TokenUsage from './TokenUsage.vue'

const showToast = inject('showToast', () => {})

const route = useRoute()
const router = useRouter()
const store = useChatStore()
const convHighlightId = ref(null)
let convHighlightTimer = 0
function markConvHighlight(id) {
  clearTimeout(convHighlightTimer)
  convHighlightId.value = String(id)
  convHighlightTimer = setTimeout(() => { convHighlightTimer = 0; convHighlightId.value = null }, 2600)
}
/** 消费全局搜索的 ?conv=（可选 hl=chat）：选中对应对话、滚动并高亮，再清掉 query。
 *  等待初始化完成（对话列表异步加载），避免首次进入 /chat 时列表尚未就绪导致定位失败。 */
async function applyRouteQuery() {
  const q = route.query || {}
  const convId = q.conv != null ? String(q.conv) : ''
  if (!convId) return
  try {
    try { await initPromise } catch (_) {}
    let target = store.sortedConversations.find((c) => String(c.id) === convId) || store.conversations.find((c) => String(c.id) === convId)
    if (!target && !store.conversations.length) {
      try {
        await store.fetchConversations()
        target = store.sortedConversations.find((c) => String(c.id) === convId) || store.conversations.find((c) => String(c.id) === convId)
      } catch (_) {}
    }
    if (target) {
      if (String(store.activeConversationId) !== convId) await store.selectConversation(convId)
      markConvHighlight(convId)
      if (isMobile.value) showSidebar.value = false
      await nextTick()
      const row = document.querySelector(`[data-conversation-item="${String(convId).replace(/["\\]/g, '\\$&')}"]`)
      row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    } else {
      showToast('未找到对应对话', 'info')
    }
  } finally {
    if (route.query && Object.keys(route.query).length) {
      router.replace({ path: route.path, query: {} }).catch(() => {})
    }
  }
}
watch(() => [route.query.conv, route.query.hl], () => { applyRouteQuery() })
const deviceStore = useDeviceStore()

// 窄屏（手机）初始不展开会话列表，直接进入聊天区；点左上角 ▸ 再看列表
const ui = useUiStore()
const isMobile = computed(() => (ui.viewportWidth > 0 ? ui.isMobile : window.innerWidth < 768))
const showSidebar = ref(!isMobile.value)
const showTokenUsage = ref(false)
/** 小屏：模型参数/API Key/背景等次要工具默认折叠，点「参数」展开，优先保证消息区可视高度 */
const mobileToolsOpen = ref(false)
const models = ref([])
const providers = ref([])
const apiKeys = ref([])
const showApiSettings = ref(false)

// 对话背景样式（AI 对话 / 消息留存共用主题）
const bgMenuOpen = ref(false)
const bgId = ref(getChatBackgroundId())
const chatTheme = computed(() => CHAT_BACKGROUNDS.find((t) => t.id === bgId.value) || CHAT_BACKGROUNDS[0])
// 气泡样式（深底白字 / 浅底黑字）：独立于背景主题，单独持久化
const bubbleStyle = ref(getChatBubbleStyle())
/** 容器样式 = 背景主题 + 气泡样式，两者互不冲突 */
const chatBgStyle = computed(() => ({ ...chatBackgroundStyle(bgId.value), ...chatBubbleStyleStyle(bubbleStyle.value) }))
function pickBackground(id) {
  bgId.value = id
  setChatBackgroundId(id)
  bgMenuOpen.value = false
}
function pickBubbleStyle(style) {
  bubbleStyle.value = style
  setChatBubbleStyle(style)
}
function onBgDocClick(event) {
  if (!bgMenuOpen.value) return
  if (!event.target?.closest?.('[data-chat-bg-menu]')) bgMenuOpen.value = false
}
onMounted(() => {
  document.addEventListener('click', onBgDocClick)
  applyRouteQuery()
})
onUnmounted(() => {
  clearTimeout(convHighlightTimer)
  document.removeEventListener('click', onBgDocClick)
})

/** 已配置 API Key 的厂商列表（模型下拉框状态点 + 配置按钮角标） */
const configuredProviders = computed(() => {
  const set = new Set()
  for (const key of apiKeys.value) {
    if (key?.provider) set.add(key.provider)
  }
  for (const p of providers.value) {
    if (p?.configured && p.provider) set.add(p.provider)
  }
  return [...set]
})
/** 当前模型厂商下可切换的 API Key（生效 Key 在「API Key 配置」页选择） */
const tokenStats = ref({ summary: {}, global: {}, byModel: [], byConversation: [] })
const messageContainer = ref(null)

/** 模型清单自动更新：每两次点开下拉请求一次；失败静默用缓存 */
const dropdownOpenCount = ref(0)
const modelRefreshing = ref(false)
const modelRefreshTip = ref('')
const CACHE_KEY = 'ai-model-catalog-cache'
const CACHE_VERSION_KEY = 'ai-model-catalog-version'

/** 当前选中模型元数据的上下文上限（供参数配置组件校验） */
const currentModelMaxContext = computed(() => {
  const id = store.effectiveModel
  return (models.value.find((m) => m.id === id) || {}).contextWindow || 128000
})

/** SSE 错误类型 → 明确文案 */
const SSE_ERROR_MESSAGES = {
  auth: 'API Key 鉴权失败，请在「API Key」中检查或更换密钥',
  rate_limit: '请求过于频繁，已被上游限流，请稍后重试',
  model: '所选模型不存在或无权访问（可能已下线），请更换模型',
  timeout: '上游响应超时，请稍后重试或减小上下文窗口',
  network: '网络连接异常，无法访问上游服务，请检查网络',
  stream: '流式输出中断，已生成内容已保留，可重试',
  quota: '上游账户额度不足，请检查余额',
  unknown: '模型服务返回错误',
}

// ======== 初始化 ========

/** 把模型列表写入本地缓存 */
function cacheModels(modelData) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(modelData))
    if (modelData?.version != null) localStorage.setItem(CACHE_VERSION_KEY, String(modelData.version))
  } catch { /* 隐私模式下 localStorage 不可用，忽略 */ }
}

/** 从本地缓存恢复模型列表 */
function loadCachedModels() {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return false
    const data = JSON.parse(raw)
    models.value = Array.isArray(data?.models) ? data.models : (Array.isArray(data) ? data : [])
    providers.value = Array.isArray(data?.providers) ? data.providers : []
    return models.value.length > 0
  } catch { return false }
}

/** 同步模型元数据索引到 store（供参数上限校验） */
function syncModelMetaMap() {
  const map = {}
  for (const m of models.value) {
    if (m?.id) map[m.id] = { contextWindow: m.contextWindow, releasedAt: m.releasedAt, latest: m.latest }
  }
  store.setModelMetaMap(map)
}

/** 加载模型列表和 API Keys */
async function loadModels({ silent = false } = {}) {
  try {
    const [modelData, keyData] = await Promise.all([
      modelApi.getModels(),
      modelApi.getApiKeys(),
    ])
    models.value = Array.isArray(modelData?.models)
      ? modelData.models
      : (Array.isArray(modelData) ? modelData : [])
    providers.value = Array.isArray(modelData?.providers) ? modelData.providers : []
    apiKeys.value = Array.isArray(keyData?.keys) ? keyData.keys : (Array.isArray(keyData) ? keyData : [])
    cacheModels(modelData)
    syncModelMetaMap()
    modelRefreshTip.value = ''
  } catch (err) {
    // 静默兜底：失败时用本地缓存，轻提示不阻塞聊天
    const usedCache = loadCachedModels()
    syncModelMetaMap()
    if (silent) {
      modelRefreshTip.value = usedCache ? '模型列表更新失败，使用缓存数据' : '模型列表更新失败，暂用默认列表'
    } else {
      showToast('加载模型列表失败' + (usedCache ? '，已使用缓存数据' : '') + ': ' + err.message, 'error')
    }
  }
}

/** 主动刷新模型清单（带更新中状态） */
async function refreshModels() {
  if (modelRefreshing.value) return
  modelRefreshing.value = true
  try {
    await loadModels({ silent: true })
  } finally {
    modelRefreshing.value = false
  }
}

/** 每次点开下拉计数：每两次触发一次静默更新 */
function handleModelDropdownOpen() {
  dropdownOpenCount.value += 1
  if (dropdownOpenCount.value % 2 === 0) refreshModels()
}

/** API Key 配置变更后刷新模型列表与配置状态，必要时切到已配置厂商的最新模型 */
async function handleApiKeysChanged() {
  await loadModels()
  const autoModel = pickDefaultModel()
  const currentProvider = String(store.effectiveModel || '').split(':')[0]
  const stillConfigured = apiKeys.value.some((k) => k?.provider === currentProvider)
  if (autoModel && !stillConfigured && store.effectiveModel !== autoModel) {
    store.setModel(autoModel)
    store.persistConfig()
  }
}

/** 加载 Token 统计：当前会话/模型维度 + 当前设备 + 全局汇总 */
async function loadTokenStats() {
  try {
    const data = await statsApi.getTokenStats()
    tokenStats.value = {
      summary: data?.summary || {},
      global: data?.global || {},
      byModel: Array.isArray(data?.byModel) ? data.byModel : [],
      byConversation: Array.isArray(data?.byConversation) ? data.byConversation : [],
    }
  } catch {
    // 静默失败，统计数据不影响核心功能
  }
}

/**
 * 从已配置 API Key 的厂商中挑选最新可用模型。
 * 优先级：有 Key 的厂商中带「最新」标签的模型 → 该厂商第一个模型 → null。
 */
function pickDefaultModel(modelList = models.value, keyList = apiKeys.value) {
  const configured = new Set()
  for (const key of keyList || []) {
    if (key?.provider) configured.add(key.provider)
    if (key?.configured && key?.provider) configured.add(key.provider)
  }
  const candidates = (modelList || []).filter((m) => m?.id && configured.has(m.provider))
  const latest = candidates.find((m) => m.latest === true)
  return latest?.id || candidates[0]?.id || null
}

/** 初始化：加载模型、对话列表、统计；优先进入常驻主对话并自动选好模型 */
async function initialize() {
  await loadModels()
  loadTokenStats()
  try {
    await store.fetchConversations()
    const qConv = route.query.conv != null ? String(route.query.conv) : ''
    const queried = qConv ? store.sortedConversations.find((c) => String(c.id) === qConv) : null
    const primary = store.conversations.find((c) => c.isPrimary || c.is_primary)
    const first = queried || primary || store.sortedConversations[0]
    if (first) await store.selectConversation(first.id)
    const autoModel = pickDefaultModel()
    if (autoModel && store.effectiveModel !== autoModel) {
      store.setModel(autoModel)
      store.persistConfig()
    }
  } catch (err) {
    showToast('加载对话列表失败: ' + err.message, 'error')
  }
}

const initPromise = initialize().catch(() => {})

const chatInputRef = ref(null)

/** 接收由 Markdown On「发送到聊天」传来的段落草稿并预填输入框 */
onMounted(() => {
  try {
    const raw = sessionStorage.getItem('aicast:markdown-chat-draft')
    if (!raw) return
    sessionStorage.removeItem('aicast:markdown-chat-draft')
    const draft = JSON.parse(raw)
    const content = String(draft?.content || '').trim()
    if (!content) return
    nextTick(() => {
      chatInputRef.value?.setText?.(content)
      showToast(draft?.source ? `已载入 Markdown 段落（${draft.source}）` : '已载入 Markdown 段落', 'info')
    })
  } catch (_) {
    /* 草稿解析失败时忽略 */
  }
})

// ======== 操作 ========

/** 新建对话（参数恢复默认） */
async function handleCreate() {
  await store.createConversation()
  showToast('已创建新对话', 'info')
}

/** 修改对话标题 */
async function handleRename(convId, title) {
  try {
    await store.renameConversation(convId, title)
    // 同步刷新 Token 统计里的会话标题
    loadTokenStats()
    showToast('对话标题已更新', 'success')
  } catch (err) {
    showToast('修改标题失败: ' + (err.message || err), 'error')
  }
}

/** 拖拽调整会话顺序（主对话始终第一个，store 内保证并持久化） */
function handleReorder(ids) {
  store.reorderConversations(ids)
}

/** 选择对话 */
async function handleSelect(convId) {
  try {
    await store.selectConversation(convId)
    scrollToBottom()
    // 手机：选中会话后收起列表，把整行留给聊天区
    if (isMobile.value) showSidebar.value = false
  } catch (err) {
    showToast('加载消息失败: ' + err.message, 'error')
  }
}

/** 删除对话 */
async function handleDelete(convId) {
  try {
    await store.deleteConversation(convId)
    showToast('对话已删除', 'success')
  } catch (err) {
    showToast('删除失败: ' + err.message, 'error')
  }
}

/** 发送消息 */
async function handleSend(content) {
  if (store.streaming) return

  // 如果没有选中对话，自动创建
  if (!store.activeConversationId) {
    store.createConversation()
  }

  const convId = store.activeConversationId
  scrollToBottom()

  try {
    await store.sendMessage(convId, content, store.effectiveModel, {
      onToken: () => scrollToBottom(),
      onDone: () => {
        scrollToBottom()
        loadTokenStats()
        store.fetchConversations().catch(() => {})
      },
      onError: () => {
        // 异常已在 store 中写入对话流，不再用 toast 打扰
      },
    })
    store.fetchConversations().catch(() => {})
  } catch (err) {
    // fetch 层错误（网络/HTTP 非 200）同样作为一条对话消息渲染
    const type = err.type || (err.status === 401 ? 'auth' : err.status === 429 ? 'rate_limit' : 'unknown')
    const base = SSE_ERROR_MESSAGES[type] || err.message || '消息发送失败'
    const detail = (type === 'unknown' || type === 'model') && err.detail
      ? `（${String(err.detail).slice(0, 160)}）`
      : ''
    store.appendErrorMessage(base + detail)
  }
}

/** 停止流式输出 */
function handleStop() {
  store.cancelStream()
}

/** 切换模型：同步 store 参数并按新模型上限适配默认值 */
function handleModelSelect(modelId) {
  store.setModel(modelId)
  const meta = models.value.find((m) => m.id === modelId)
  showToast(`已切换模型: ${meta?.label || modelId}（上下文上限 ${meta?.contextWindow || 128000} tokens）`, 'info')
}

/** 滚动到消息底部 */
function scrollToBottom() {
  nextTick(() => {
    if (messageContainer.value) {
      messageContainer.value.scrollTop = messageContainer.value.scrollHeight
    }
  })
}
</script>

<style scoped>
.slide-enter-active,
.slide-leave-active {
  transition: all 0.25s ease;
}
.slide-enter-from,
.slide-leave-to {
  transform: translateX(-100%);
  width: 0;
}
@media (max-width: 767px) {
  .chat-toolbar-more {
    padding-top: 8px;
    border-top: 1px solid #f1f5f9;
    row-gap: 8px;
  }
  .chat-toolbar-more :deep(.temp-control) {
    max-width: 120px;
  }
  .chat-toolbar :deep([data-chat-params]) {
    gap: 8px 12px;
    width: 100%;
  }
}
</style>
