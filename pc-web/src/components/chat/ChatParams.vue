<template>
  <div class="flex items-center gap-3 flex-wrap" data-chat-params>
    <!-- 上下文窗口 -->
    <div class="flex items-center gap-1.5">
      <span class="text-[11px] text-gray-500 whitespace-nowrap">上下文</span>
      <span class="relative inline-flex group/ctx">
        <span
          class="w-4 h-4 rounded-full border border-gray-300 text-[10px] leading-none flex items-center justify-center text-gray-400 cursor-help select-none"
          data-context-help
          aria-label="上下文参数说明"
        >?</span>
        <span class="param-tip" data-context-help-tip>
          <b>上下文窗口（contextWindow）</b>：单次请求可携带的历史 + 当前内容的 Token 上限。
          越大越能保持长对话记忆与长文档理解，但消耗 Token 更多、首字更慢。
          <br />统一输入框：可直接输入 <b>300K / 600K / 1M</b>，也可输入纯数字（如 300000）；
          超出模型上限会自动钳制到最大可用值。
          <br />适用：300K 适合长文写作 / 多轮问答；600K 适合整份合同或代码库评审；1M 适合超长资料汇总。
        </span>
      </span>
      <div class="relative inline-flex items-center" data-context-unified>
        <input
          ref="contextInputRef"
          type="text"
          inputmode="numeric"
          :value="contextDraft"
          data-context-input
          class="w-[68px] px-1.5 py-1 text-xs border rounded focus:outline-none focus:border-primary-500"
          :class="contextInvalid ? 'border-red-400 bg-red-50' : 'border-gray-300'"
          placeholder="300K"
          aria-label="上下文窗口，可输入 300K、600K、1M 或纯数字"
          :title="`当前 ${formatCtx(contextWindow)}，上限 ${formatCtx(maxContext)}`"
          @focus="contextFocused = true"
          @input="onContextInput"
          @change="commitContextInput"
          @blur="onContextBlur"
          @keydown.enter.prevent="commitContextInput"
        />
        <button
          type="button"
          class="ctx-drop-toggle"
          title="选择常用上下文窗口（300K / 600K / 1M）"
          aria-label="展开上下文窗口常用选项"
          :aria-expanded="contextDropdownOpen"
          data-context-dropdown-toggle
          @mousedown.stop
          @click="toggleContextDropdown"
        >▾</button>
        <div
          v-if="contextDropdownOpen"
          class="ctx-drop-menu"
          data-context-dropdown
          role="listbox"
          aria-label="常用上下文窗口选项"
          @mousedown.stop
        >
          <button
            v-for="opt in CONTEXT_PRESETS"
            :key="opt.value"
            type="button"
            class="ctx-drop-item"
            :class="{
              'is-active': Number(contextWindow) === opt.value,
              'is-disabled': maxContext < opt.value,
            }"
            :disabled="maxContext < opt.value"
            role="option"
            :aria-selected="Number(contextWindow) === opt.value"
            :data-context-option="opt.value"
            @click="chooseContextPreset(opt)"
          >
            <span>{{ opt.label }}（{{ formatTokenCount(opt.value) }} tokens）</span>
          </button>
        </div>
      </div>
      <span class="text-[10px] text-gray-400 whitespace-nowrap">/ {{ formatCtx(maxContext) }}</span>
    </div>

    <!-- 推理强度 -->
    <div class="flex items-center gap-1.5">
      <span class="text-[11px] text-gray-500 whitespace-nowrap">推理强度</span>
      <span class="relative inline-flex group/temp">
        <span
          class="w-4 h-4 rounded-full border border-gray-300 text-[10px] leading-none flex items-center justify-center text-gray-400 cursor-help select-none"
          data-temp-help
          aria-label="推理强度参数说明"
        >?</span>
        <span class="param-tip" data-temp-help-tip>
          <b>推理强度（temperature）</b>：控制输出随机性，取值 0 ~ 2；数值越高越发散、越有创造力。
          <br />适用：低强度（0 ~ 0.4）适合代码、数据抽取与事实问答；中强度（0.5 ~ 1.0）适合日常对话与总结；高强度（1.1 ~ 2.0）适合文案创意与头脑风暴。
        </span>
      </span>
      <div
        class="temp-control"
        :class="{ 'is-active': pulsing }"
        :style="{ '--heat': heat }"
        data-temp-control
        :data-heat="heat.toFixed(2)"
      >
        <span class="temp-glow" aria-hidden="true"></span>
        <input
          type="range"
          :value="temperature"
          min="0"
          max="2"
          step="0.1"
          data-temp-range
          :aria-valuetext="`推理强度 ${Number(temperature).toFixed(1)}`"
          @input="onTempInput"
          @change="onTempInput"
        />
      </div>
      <span class="text-xs font-mono text-gray-600 w-6 text-center" data-temp-value>{{ Number(temperature).toFixed(1) }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({
  contextWindow: { type: Number, default: 128000 },
  maxContext: { type: Number, default: 128000 },
  temperature: { type: Number, default: 0.7 },
})

const emit = defineEmits(['update:contextWindow', 'update:temperature'])

/** 上下文窗口常用建议值（统一输入框的候选提示） */
const CONTEXT_PRESETS = [
  { label: '300K', value: 300000 },
  { label: '600K', value: 600000 },
  { label: '1M', value: 1000000 },
]

/** 统一上下文输入框：展示值（300K / 600K / 1M 或精确数字） */
const contextInputRef = ref(null)
const contextDraft = ref(formatContextValue(props.contextWindow))
const contextFocused = ref(false)
const contextInvalid = ref(false)
const contextDropdownOpen = ref(false)

/** token 数量千分位展示（如 300,000） */
function formatTokenCount(n) {
  return Number(n || 0).toLocaleString('en-US')
}

function toggleContextDropdown() {
  contextDropdownOpen.value = !contextDropdownOpen.value
}

/** 选择下拉预设：回填统一输入框并同步上下文窗口 */
function chooseContextPreset(opt) {
  const val = clampContext(opt.value)
  contextDropdownOpen.value = false
  contextInvalid.value = false
  contextDraft.value = formatContextValue(val)
  emit('update:contextWindow', val)
}

function onDocMouseDown(event) {
  if (!event.target?.closest?.('[data-context-unified]')) contextDropdownOpen.value = false
}
onMounted(() => document.addEventListener('mousedown', onDocMouseDown))

function formatContextValue(v) {
  const n = Number(v) || 0
  if (n >= 1000000 && n % 1000000 === 0) return `${n / 1000000}M`
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}K`
  return String(n)
}

function clampContext(value) {
  let n = Number(value)
  if (!Number.isFinite(n)) n = 1000
  return Math.min(props.maxContext, Math.max(1000, Math.round(n)))
}

/** 解析统一输入：支持 300K / 600K / 1M / 1.5M / 300000 等写法 */
function parseContextInput(raw) {
  const text = String(raw ?? '').trim().replace(/[,_\s]/g, '').toUpperCase()
  const m = text.match(/^(\d+(?:\.\d+)?)([KM]?)$/)
  if (!m) return null
  let n = Number(m[1])
  if (!Number.isFinite(n)) return null
  if (m[2] === 'K') n *= 1000
  else if (m[2] === 'M') n *= 1000000
  return clampContext(n)
}

function onContextInput(event) {
  const raw = event.target.value
  contextDraft.value = raw
  const parsed = parseContextInput(raw)
  contextInvalid.value = !raw.trim() || parsed === null
  if (parsed !== null) emit('update:contextWindow', parsed)
}

function commitContextInput() {
  const parsed = parseContextInput(contextDraft.value)
  if (parsed === null) {
    contextInvalid.value = true
    return
  }
  contextInvalid.value = false
  contextDraft.value = formatContextValue(parsed)
  emit('update:contextWindow', parsed)
}

function onContextBlur() {
  contextFocused.value = false
  if (contextInvalid.value || parseContextInput(contextDraft.value) === null) {
    contextInvalid.value = false
    contextDraft.value = formatContextValue(props.contextWindow)
    return
  }
  commitContextInput()
}

watch(
  () => props.contextWindow,
  (v) => {
    if (!contextFocused.value) contextDraft.value = formatContextValue(v)
  }
)

/** 推理强度归一化热度（0 ~ 1），驱动滑块光效强弱与动画速度 */
const heat = computed(() => {
  const t = Math.min(2, Math.max(0, Number(props.temperature) || 0))
  return t / 2
})

const pulsing = ref(false)
let pulseTimer = null

/** 拖动 / 数值变化时触发一次光效动画，强度越高动画越快、光晕越强 */
function onTempInput(event) {
  const value = Number(event.target.value)
  emit('update:temperature', Number.isFinite(value) ? value : 0)
  pulsing.value = false
  clearTimeout(pulseTimer)
  // 下一帧重新加上类名，保证连续拖动时动画持续重新触发
  const raf = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (fn) => setTimeout(fn, 16)
  raf(() => {
    pulsing.value = true
  })
  pulseTimer = setTimeout(() => { pulsing.value = false }, 460)
  if (pulseTimer?.unref) pulseTimer.unref()
}

onUnmounted(() => {
  clearTimeout(pulseTimer)
  document.removeEventListener('mousedown', onDocMouseDown)
})

function formatCtx(v) {
  const n = Number(v) || 0
  return n >= 1000000
    ? `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M`
    : `${Math.round(n / 1000)}K`
}
</script>

<style scoped>
.param-tip {
  position: absolute;
  left: 0;
  top: calc(100% + 6px);
  z-index: 60;
  width: 250px;
  padding: 8px 10px;
  border-radius: 10px;
  background: #1f2937;
  color: #f9fafb;
  font-size: 11px;
  line-height: 1.55;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.22);
  opacity: 0;
  visibility: hidden;
  transform: translateY(-4px);
  transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s;
  pointer-events: none;
}
.group\/ctx:hover .param-tip,
.group\/ctx:focus-within .param-tip,
.group\/temp:hover .param-tip,
.group\/temp:focus-within .param-tip {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}
.param-tip b {
  color: #ffffff;
  font-weight: 600;
}
.ctx-drop-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 26px;
  margin-left: -1px;
  border: 1px solid var(--line-strong);
  border-left: none;
  border-radius: 0 4px 4px 0;
  background: var(--bg);
  font-size: 10px;
  color: var(--muted);
  cursor: pointer;
}
.ctx-drop-toggle:hover {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.ctx-drop-menu {
  position: absolute;
  left: 0;
  top: calc(100% + 4px);
  z-index: 80;
  min-width: 196px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.16);
}
.ctx-drop-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 11px;
  color: var(--text);
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.ctx-drop-item:hover:not(:disabled) {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.ctx-drop-item.is-active {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  font-weight: 600;
}
.ctx-drop-item.is-disabled,
.ctx-drop-item:disabled {
  color: #cbd5e1;
  cursor: not-allowed;
}

.temp-control {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 0;
}
.temp-control input[type='range'] {
  position: relative;
  z-index: 1;
  width: 92px;
  accent-color: #2563eb;
  cursor: pointer;
  background: transparent;
}
.temp-glow {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 104px;
  height: 18px;
  margin: -9px 0 0 -52px;
  border-radius: 999px;
  background: radial-gradient(
    ellipse at center,
    rgba(37, 99, 235, calc(0.08 + var(--heat, 0) * 0.32)) 0%,
    rgba(37, 99, 235, 0) 70%
  );
  opacity: calc(0.35 + var(--heat, 0) * 0.65);
  pointer-events: none;
  filter: blur(calc(1px + var(--heat, 0) * 3px));
  transition: opacity 0.2s ease, filter 0.2s ease;
}
.temp-control.is-active .temp-glow {
  animation: tempPulse calc(900ms - var(--heat, 0) * 560ms) ease-out infinite;
}
.temp-control.is-active input[type='range'] {
  filter: drop-shadow(0 0 calc(2px + var(--heat, 0) * 7px) rgba(37, 99, 235, calc(0.25 + var(--heat, 0) * 0.65)));
}

@keyframes tempPulse {
  0% {
    transform: scale(calc(0.86 + var(--heat, 0) * 0.12));
    opacity: calc(0.45 + var(--heat, 0) * 0.5);
  }
  55% {
    transform: scale(calc(1.06 + var(--heat, 0) * 0.3));
    opacity: calc(0.2 + var(--heat, 0) * 0.45);
  }
  100% {
    transform: scale(calc(1.14 + var(--heat, 0) * 0.42));
    opacity: 0;
  }
}
</style>
