<template>
  <div class="p-4 md:p-6 w-full space-y-4">
    <!-- ==================== Unix 时间戳定义 ==================== -->
    <section class="tool-card tool-card-pad">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-surface-100">
        <div class="flex items-center gap-2">
          <span class="text-lg">🕒</span>
          <h2 class="tool-section-title">Unix 时间戳定义</h2>
        </div>
        <span class="text-xs text-gray-400">每秒刷新一次 · 当前时区：{{ timezoneLabel }}</span>
      </div>

      <div class="mt-4 space-y-4">
        <!-- 现在的当地时间 -->
        <div class="flex flex-wrap items-center gap-2.5">
          <label class="w-44 shrink-0 text-sm text-gray-600" for="ts-now-date">现在的当地时间为:</label>
          <input
            id="ts-now-date"
            :value="currentDateTime"
            readonly
            class="tool-input tool-input-mono w-full sm:w-[280px] bg-surface-50 text-surface-900"
            aria-label="现在的当地时间"
          />
          <button type="button" class="tool-btn w-[92px]" :class="paused ? '!border-amber-300 !text-amber-700' : ''" @click="togglePause">
            {{ paused ? '▶ 继续' : '⏸ 暂停' }}
          </button>
          <button type="button" class="tool-btn" @click="copyValue(currentDateTime, '当地时间', 'now-date')">
            {{ copiedKey === 'now-date' ? '已复制 ✓' : '复制' }}
          </button>
          <span v-if="paused" class="text-xs text-amber-600">● 已暂停，时间已冻结</span>
        </div>

        <!-- 现在的 Unix 时间戳 -->
        <div class="flex flex-wrap items-center gap-2.5">
          <label class="w-44 shrink-0 text-sm text-gray-600" for="ts-now-seconds">现在的Unix时间戳:</label>
          <div class="flex items-center gap-1.5">
            <input
              id="ts-now-seconds"
              :value="currentSeconds"
              readonly
              class="tool-input tool-input-mono w-[140px] bg-surface-50"
              aria-label="当前 Unix 时间戳（秒）"
            />
            <span class="text-sm text-gray-500">秒</span>
            <button type="button" class="tool-btn-sm" @click="copyValue(String(currentSeconds), '秒级时间戳', 'now-s')">
              {{ copiedKey === 'now-s' ? '已复制 ✓' : '复制' }}
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            <input
              :value="currentMillis"
              readonly
              class="tool-input tool-input-mono w-[176px] bg-surface-50"
              aria-label="当前 Unix 时间戳（毫秒）"
            />
            <span class="text-sm text-gray-500">毫秒</span>
            <button type="button" class="tool-btn-sm" @click="copyValue(String(currentMillis), '毫秒级时间戳', 'now-ms')">
              {{ copiedKey === 'now-ms' ? '已复制 ✓' : '复制' }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 批量转换 ==================== -->
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <!-- Unix 时间戳 → 当地时间 -->
      <section class="tool-card tool-card-pad flex flex-col">
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-surface-100">
          <h2 class="tool-section-title">Unix时间戳 转 当地时间批量转换</h2>
          <span class="tool-chip">时间戳 → 本地时间</span>
        </div>

        <div class="mt-4 flex flex-col sm:flex-row sm:items-start gap-2.5">
          <textarea
            ref="tsInputRef"
            v-model="tsInput"
            rows="1"
            spellcheck="false"
            class="tool-input tool-input-mono flex-1 min-w-0 min-h-[56px] resize-none overflow-y-auto"
            placeholder="输入 Unix 时间戳，如 1797406066790（批量可换行 / 空格 / 逗号分隔）"
            @input="handleInput($event, 'ts')"
            @keydown.ctrl.enter="convertTsToDate"
          ></textarea>
          <select v-model="tsUnit" class="tool-select shrink-0 sm:w-[118px]" aria-label="时间戳单位">
            <option value="ms">毫秒(ms)</option>
            <option value="s">秒(s)</option>
          </select>
          <button type="button" class="tool-btn-primary shrink-0 sm:w-[80px]" @click="convertTsToDate">转换</button>
        </div>

        <div class="mt-2.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
          <textarea
            ref="tsResultRef"
            :value="tsResult"
            rows="1"
            readonly
            spellcheck="false"
            class="tool-input tool-input-mono flex-1 min-w-0 min-h-[56px] bg-surface-50 resize-none overflow-y-auto"
            :class="tsError ? '!border-red-300' : ''"
            placeholder="转换结果：2026-12-16 15:27:46.790"
          ></textarea>
          <button type="button" class="tool-btn shrink-0 sm:w-[80px] sm:h-[40px]" :disabled="!tsResult" @click="copyValue(tsResult, '转换结果', 'ts-result')">
            {{ copiedKey === 'ts-result' ? '已复制 ✓' : '复制' }}
          </button>
        </div>

        <div class="mt-2.5 flex items-center justify-between gap-2">
          <p v-if="tsError" class="text-sm text-red-500">✗ {{ tsError }}</p>
          <p v-else-if="tsResult" class="text-xs text-green-600">✓ 已转换 {{ tsResultCount }} 条，当前显示本地时间（YYYY-MM-DD HH:mm:ss.SSS）</p>
          <p v-else class="text-xs text-gray-400">支持批量转换，结果按输入顺序逐行输出；毫秒单位的结果带 3 位毫秒</p>
          <button type="button" class="tool-btn-ghost shrink-0" @click="fillTimestampExample">填入示例</button>
        </div>
      </section>

      <!-- 当地时间 → Unix 时间戳 -->
      <section class="tool-card tool-card-pad flex flex-col">
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-surface-100">
          <h2 class="tool-section-title">当地时间 转 Unix时间戳批量转换</h2>
          <span class="tool-chip">本地时间 → 时间戳</span>
        </div>

        <div class="mt-4 flex flex-col sm:flex-row sm:items-start gap-2.5">
          <textarea
            ref="dateInputRef"
            v-model="dateInput"
            rows="1"
            spellcheck="false"
            class="tool-input tool-input-mono flex-1 min-w-0 min-h-[56px] resize-none overflow-y-auto"
            placeholder="输入当地时间，如 2026-12-16 15:27:46.790（批量每行一条）"
            @input="handleInput($event, 'date')"
            @keydown.ctrl.enter="convertDateToTimestamp"
          ></textarea>
          <button type="button" class="tool-btn-primary shrink-0 sm:w-[80px]" @click="convertDateToTimestamp">转换</button>
        </div>

        <div class="mt-2.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
          <textarea
            ref="dateResultRef"
            :value="dateResult"
            rows="1"
            readonly
            spellcheck="false"
            class="tool-input tool-input-mono flex-1 min-w-0 min-h-[56px] bg-surface-50 resize-none overflow-y-auto"
            :class="dateError ? '!border-red-300' : ''"
            placeholder="转换结果：1797406066790"
          ></textarea>
          <select v-model="dateUnit" class="tool-select shrink-0 sm:w-[118px]" aria-label="输出时间戳单位">
            <option value="ms">毫秒(ms)</option>
            <option value="s">秒(s)</option>
          </select>
          <button type="button" class="tool-btn shrink-0 sm:w-[80px] sm:h-[40px]" :disabled="!dateResult" @click="copyValue(dateResult, '转换结果', 'date-result')">
            {{ copiedKey === 'date-result' ? '已复制 ✓' : '复制' }}
          </button>
        </div>

        <div class="mt-2.5 flex items-center justify-between gap-2">
          <p v-if="dateError" class="text-sm text-red-500">✗ {{ dateError }}</p>
          <p v-else-if="dateResult" class="text-xs text-green-600">✓ 已转换 {{ dateResultCount }} 条，结果为{{ dateUnit === 'ms' ? '毫秒' : '秒' }}级 Unix 时间戳</p>
          <p v-else class="text-xs text-gray-400">
            支持格式：YYYY-MM-DD HH:mm:ss.SSS / YYYY-MM-DD HH:mm:ss / YYYY-MM-DD（也支持 / 分隔），按本地时区计算
          </p>
          <button type="button" class="tool-btn-ghost shrink-0" @click="fillDateExample">填入当前时间</button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { copyText } from '../../utils/clipboard'
import {
  convertDatesToTimestamps,
  convertTimestampsToDates,
  formatLocalDateTime,
  getTimezoneLabel,
} from '../../utils/timestamp'

const showToast = inject('showToast', null)
const toast = (message, type = 'info') => {
  if (typeof showToast === 'function') showToast(message, type)
}

/** 刷新间隔：每秒刷新一次，避免毫秒位高频跳动 */
const REFRESH_INTERVAL_MS = 1000

// ============================================================
// 实时时钟（暂停 / 继续）
// ============================================================
const now = ref(Date.now())
const paused = ref(false)
const frozenAt = ref(0)
let timer = null

const displayTs = computed(() => (paused.value ? frozenAt.value : now.value))
const currentDateTime = computed(() => formatLocalDateTime(new Date(displayTs.value), false))
const currentSeconds = computed(() => Math.floor(displayTs.value / 1000))
const currentMillis = computed(() => displayTs.value)
const timezoneLabel = getTimezoneLabel()

function startTimer() {
  stopTimer()
  timer = setInterval(() => {
    if (!paused.value) now.value = Date.now()
  }, REFRESH_INTERVAL_MS)
}

function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function togglePause() {
  if (paused.value) {
    paused.value = false
    now.value = Date.now()
    toast?.('已继续计时', 'info')
  } else {
    frozenAt.value = now.value
    paused.value = true
    toast?.('已暂停计时，时间已冻结', 'info')
  }
}

// ============================================================
// 通用：复制反馈 / 输入框自适应高度
// ============================================================
const copiedKey = ref('')
let copiedTimer = null

async function copyValue(value, label, key) {
  const text = String(value ?? '')
  if (!text) {
    toast?.(`${label}为空，没有可复制的内容`, 'error')
    return
  }
  try {
    await copyText(text)
    copiedKey.value = key
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copiedKey.value = ''), 1600)
    toast?.(`${label}已复制`, 'success')
  } catch (err) {
    toast?.(err.message || '复制失败', 'error')
  }
}

function autoGrow(el) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(Math.max(el.scrollHeight, 56), 180)}px`
}

// ============================================================
// 时间戳 → 当地时间
// ============================================================
const tsInputRef = ref(null)
const tsResultRef = ref(null)
const tsInput = ref('')
const tsUnit = ref('ms')
const tsResult = ref('')
const tsError = ref('')
const tsResultCount = ref(0)

function convertTsToDate() {
  const res = convertTimestampsToDates(tsInput.value, tsUnit.value)
  if (!res.ok) {
    tsError.value = res.error
    tsResult.value = ''
    tsResultCount.value = 0
    nextTick(() => autoGrow(tsResultRef.value))
    toast?.(res.error, 'error')
    return
  }
  tsError.value = ''
  tsResult.value = res.text
  tsResultCount.value = res.count
  nextTick(() => autoGrow(tsResultRef.value))
}

function fillTimestampExample() {
  const current = Date.now()
  tsInput.value = `${current - 60 * 1000}\n${current}`
  tsUnit.value = 'ms'
  tsError.value = ''
  nextTick(() => autoGrow(tsInputRef.value))
}

// ============================================================
// 当地时间 → 时间戳
// ============================================================
const dateInputRef = ref(null)
const dateResultRef = ref(null)
const dateInput = ref('')
const dateUnit = ref('ms')
const dateResult = ref('')
const dateError = ref('')
const dateResultCount = ref(0)

function convertDateToTimestamp() {
  const res = convertDatesToTimestamps(dateInput.value, dateUnit.value)
  if (!res.ok) {
    dateError.value = res.error
    dateResult.value = ''
    dateResultCount.value = 0
    nextTick(() => autoGrow(dateResultRef.value))
    toast?.(res.error, 'error')
    return
  }
  dateError.value = ''
  dateResult.value = res.text
  dateResultCount.value = res.count
  nextTick(() => autoGrow(dateResultRef.value))
}

function fillDateExample() {
  const current = new Date()
  dateInput.value = `${formatLocalDateTime(current, true)}\n${formatLocalDateTime(new Date(current.getTime() - 60 * 1000), false)}`
  dateUnit.value = 'ms'
  dateError.value = ''
  nextTick(() => autoGrow(dateInputRef.value))
}

function handleInput(event, type) {
  autoGrow(event.target)
  if (type === 'ts') tsError.value = ''
  else dateError.value = ''
}

onMounted(() => {
  startTimer()
  nextTick(() => {
    autoGrow(tsInputRef.value)
    autoGrow(tsResultRef.value)
    autoGrow(dateInputRef.value)
    autoGrow(dateResultRef.value)
  })
})

onUnmounted(() => {
  stopTimer()
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<style scoped src="./tools-ui.css"></style>
