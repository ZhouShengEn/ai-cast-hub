<template>
  <div class="relative">
    <!-- 触发按钮 -->
    <button
      ref="triggerRef"
      type="button"
      class="flex items-center gap-2 px-2.5 sm:px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg hover:bg-surface-50 transition-colors max-w-[160px] sm:max-w-[220px] shrink-0"
      :aria-expanded="open"
      aria-haspopup="listbox"
      data-model-trigger
      @click="toggle"
    >
      <span class="truncate">{{ selectedModelLabel }}</span>
      <span class="text-xs text-gray-400 shrink-0">▼</span>
    </button>

    <!-- 二级联动面板（Teleport 到 body + fixed 定位） -->
    <Teleport to="body">
      <div v-if="open" data-model-selector-overlay class="fixed inset-0 z-[60]" @click="close"></div>
      <div
        v-if="open"
        ref="panelRef"
        data-model-selector-panel
        role="listbox"
        aria-label="选择 AI 模型"
        class="fixed z-[70] bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col"
        :style="panelStyle"
        @keydown.esc.stop="close"
      >
        <!-- 面板顶部：操作提示 -->
        <div class="px-3 py-1.5 text-[11px] text-gray-400 border-b border-gray-100 flex items-center justify-between shrink-0">
          <span>① 选择厂商 · ② 选择模型</span>
          <button
            type="button"
            class="inline-flex items-center gap-1 hover:text-primary-600 disabled:opacity-40"
            :disabled="refreshing"
            title="立即刷新模型清单"
            @click.stop="$emit('refresh')"
          >
            <span :class="refreshing ? 'animate-spin inline-block' : ''">⟳</span>{{ refreshing ? '更新中' : '刷新' }}
          </button>
        </div>

        <div v-if="refreshTip" class="px-3 py-1.5 text-[11px] text-amber-600 bg-amber-50 border-b border-amber-100 shrink-0">
          ⚠ {{ refreshTip }}
        </div>

        <div v-if="!providers.length" class="px-4 py-6 text-center text-sm text-gray-400">
          暂无可用厂商
          <div class="mt-1 text-xs">请先在「API Key」中配置厂商密钥</div>
        </div>

        <div v-else class="flex min-h-0 flex-1">
          <!-- 左栏：厂商列表 -->
          <div class="w-[130px] shrink-0 border-r border-gray-100 bg-gray-50/60 overflow-y-auto">
            <button
              v-for="group in providers"
              :key="group.provider"
              type="button"
              data-provider-option
              class="w-full text-left px-3 py-2.5 text-xs flex items-center gap-2 transition-colors border-l-2"
              :class="activeProvider === group.provider
                ? 'bg-white border-l-primary-600 text-primary-700 font-semibold'
                : 'border-l-transparent text-gray-600 hover:bg-white/70'"
              @click="selectProvider(group.provider)"
            >
              <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="group.hasKey ? 'bg-green-400' : 'bg-gray-300'"></span>
              <span class="truncate">{{ group.label }}</span>
            </button>
          </div>

          <!-- 右栏：当前厂商模型列表 -->
          <div class="flex-1 min-w-0 overflow-y-auto overscroll-contain">
            <div class="px-3 py-2 text-xs font-semibold text-gray-500 sticky top-0 bg-white/95 backdrop-blur-sm border-b border-gray-100 flex items-center justify-between z-10">
              <span>{{ activeProviderLabel }}</span>
              <span class="font-normal text-[10px] text-gray-400">{{ activeModels.length }} 个模型</span>
            </div>
            <button
              v-for="model in activeModels"
              :key="model.id"
              type="button"
              role="option"
              :aria-selected="model.id === selectedModel"
              class="w-full text-left px-3 py-2.5 hover:bg-primary-50 transition-colors border-b border-gray-50 last:border-0"
              :class="model.id === selectedModel ? 'bg-primary-50' : ''"
              :title="model.id"
              @click="selectModel(model.id)"
            >
              <div class="flex items-center gap-1.5">
                <span
                  v-if="model.latest"
                  class="shrink-0 px-1.5 py-px text-[10px] font-bold rounded bg-gradient-to-r from-blue-500 to-purple-500 text-white"
                >最新</span>
                <span
                  class="truncate text-sm"
                  :class="model.id === selectedModel ? 'text-primary-700 font-semibold' : 'text-gray-800'"
                >{{ model.label || model.name }}</span>
                <span v-if="model.id === selectedModel" class="ml-auto text-primary-600 shrink-0 text-sm">✓</span>
              </div>
              <div class="mt-0.5 text-[11px] font-normal text-gray-400 truncate font-mono">{{ model.name }}</div>
              <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-gray-400">
                <span v-if="model.releasedAt">📅 {{ model.releasedAt }}</span>
                <span v-if="model.inputPrice != null">入 ${{ formatPrice(model.inputPrice) }}/M</span>
                <span v-if="model.outputPrice != null">出 ${{ formatPrice(model.outputPrice) }}/M</span>
                <span v-if="model.contextWindow">上下文 {{ formatCtx(model.contextWindow) }}</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, reactive, nextTick, onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  models: { type: Array, default: () => [] },
  selectedModel: { type: String, default: 'openai:gpt-6.3' },
  configuredProviders: { type: Array, default: () => [] },
  refreshing: { type: Boolean, default: false },
  refreshTip: { type: String, default: '' },
})

const emit = defineEmits(['select', 'open', 'refresh'])

const open = ref(false)
const triggerRef = ref(null)
const panelRef = ref(null)
const activeProvider = ref('')
const panelStyle = reactive({ top: '0px', left: '0px', bottom: 'auto', width: '520px', maxHeight: '480px' })

const providerLabels = {
  openai: 'OpenAI',
  claude: 'Claude',
  gemini: 'Gemini',
  qwen: '通义千问',
  ernie: '文心一言',
  deepseek: 'DeepSeek',
  glm: '智谱 GLM',
}

const providers = computed(() => {
  const order = Object.keys(providerLabels)
  const present = []
  for (const m of props.models) if (m?.provider && !present.includes(m.provider)) present.push(m.provider)
  const keys = [...order.filter((p) => present.includes(p)), ...present.filter((p) => !order.includes(p))]
  return keys.map((provider) => {
    const models = props.models.filter((m) => (m.provider || '').toLowerCase() === provider.toLowerCase())
    if (!models.length) return null
    return {
      provider,
      label: providerLabels[provider] || provider,
      models,
      hasKey: props.configuredProviders.includes(provider) || models.some((m) => m.configured),
    }
  }).filter(Boolean)
})

const activeProviderLabel = computed(() => providers.value.find((p) => p.provider === activeProvider.value)?.label || '')
const activeModels = computed(() => providers.value.find((p) => p.provider === activeProvider.value)?.models || [])

const selectedModelLabel = computed(() => {
  const found = props.models.find((m) => m.id === props.selectedModel)
  if (found) return found.label || found.name
  if (props.selectedModel?.includes(':')) {
    const [provider, ...rest] = props.selectedModel.split(':')
    return `${providerLabels[provider] || provider} · ${rest.join(':')}`
  }
  return props.selectedModel || '选择模型'
})

function syncActiveProvider() {
  const current = props.selectedModel?.split(':')[0]
  if (current && providers.value.some((p) => p.provider === current)) activeProvider.value = current
  else if (providers.value.length) activeProvider.value = providers.value[0].provider
}

function selectProvider(provider) { activeProvider.value = provider }
function formatPrice(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return n < 1 ? n.toFixed(2) : n.toFixed(1)
}
function formatCtx(v) {
  const n = Number(v) || 0
  return n >= 1000000 ? `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M` : `${Math.round(n / 1000)}K`
}

function updatePosition() {
  const trigger = triggerRef.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(560, Math.max(380, vw - 16))
  let left = rect.right - width
  if (left < 8) left = Math.max(8, Math.min(rect.left, vw - width - 8))
  panelStyle.width = `${Math.round(width)}px`
  panelStyle.left = `${Math.round(left)}px`
  const below = vh - rect.bottom - 8
  const above = rect.top - 8
  if (below >= 280 || below >= above) {
    panelStyle.top = `${Math.round(rect.bottom + 6)}px`
    panelStyle.bottom = 'auto'
    panelStyle.maxHeight = `${Math.round(Math.min(520, Math.max(200, below)))}px`
  } else {
    panelStyle.top = 'auto'
    panelStyle.bottom = `${Math.round(vh - rect.top + 6)}px`
    panelStyle.maxHeight = `${Math.round(Math.min(520, Math.max(200, above)))}px`
  }
}

function addListeners() {
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', onWindowScroll, true)
  document.addEventListener('keydown', onKeydown)
}
function removeListeners() {
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', onWindowScroll, true)
  document.removeEventListener('keydown', onKeydown)
}
function onWindowScroll(event) {
  if (panelRef.value && event.target instanceof Node && panelRef.value.contains(event.target)) return
  updatePosition()
}
function onKeydown(event) { if (event.key === 'Escape') close() }

function toggle() {
  if (open.value) { close(); return }
  syncActiveProvider()
  open.value = true
  emit('open')
  nextTick(() => { updatePosition(); addListeners() })
}
function close() {
  if (!open.value) return
  open.value = false
  removeListeners()
}
function selectModel(modelId) { emit('select', modelId); close() }

watch(() => props.selectedModel, () => { if (open.value) nextTick(updatePosition) })
onBeforeUnmount(removeListeners)
</script>
