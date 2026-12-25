<template>
  <div class="p-3 md:p-4 w-full h-full min-h-0 flex flex-col gap-3 overflow-y-auto md:overflow-hidden ts-page">
    <!-- ==================== 当前时间戳 ==================== -->
    <section class="tool-card shrink-0">
      <div class="tool-card-header">
        <div class="flex items-center gap-2">
          <span class="text-base leading-none">🕒</span>
          <h2 class="tool-section-title shrink-0 whitespace-nowrap">当前时间戳</h2>
          <span class="text-[11px] text-gray-400 min-w-0 truncate">{{ timezoneLabel }} · 每秒刷新</span>
          <span v-if="paused" class="text-[11px] text-amber-600">● 已暂停</span>
        </div>
        <button
          type="button"
          class="tool-btn-sm shrink-0"
          :class="paused ? '!border-amber-300 !text-amber-700' : ''"
          @click="togglePause"
        >{{ paused ? '▶ 继续' : '⏸ 暂停' }}</button>
      </div>

      <div class="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <div class="ts-metric">
          <label class="ts-metric-label" for="ts-now-date">当地时间</label>
          <div class="flex items-center gap-1.5">
            <input
              id="ts-now-date"
              :value="currentDateTime"
              readonly
              class="tool-input tool-input-mono ts-metric-input flex-1 min-w-0"
              aria-label="现在的当地时间"
            />
            <button type="button" class="tool-btn-sm shrink-0" @click="copyValue(currentDateTime, '当地时间', 'now-date')">
              {{ copiedKey === 'now-date' ? '已复制' : '复制' }}
            </button>
          </div>
        </div>
        <div class="ts-metric">
          <label class="ts-metric-label" for="ts-now-seconds">Unix 时间戳 · 秒</label>
          <div class="flex items-center gap-1.5">
            <input
              id="ts-now-seconds"
              :value="currentSeconds"
              readonly
              class="tool-input tool-input-mono ts-metric-input flex-1 min-w-0"
              aria-label="当前 Unix 时间戳（秒）"
            />
            <button type="button" class="tool-btn-sm shrink-0" @click="copyValue(String(currentSeconds), '秒级时间戳', 'now-s')">
              {{ copiedKey === 'now-s' ? '已复制' : '复制' }}
            </button>
          </div>
        </div>
        <div class="ts-metric">
          <label class="ts-metric-label">Unix 时间戳 · 毫秒</label>
          <div class="flex items-center gap-1.5">
            <input
              :value="currentMillis"
              readonly
              class="tool-input tool-input-mono ts-metric-input flex-1 min-w-0"
              aria-label="当前 Unix 时间戳（毫秒）"
            />
            <button type="button" class="tool-btn-sm shrink-0" @click="copyValue(String(currentMillis), '毫秒级时间戳', 'now-ms')">
              {{ copiedKey === 'now-ms' ? '已复制' : '复制' }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 批量转换 ==================== -->
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-3 flex-none md:flex-1 md:min-h-0">
      <!-- 时间戳 → 本地时间 -->
      <section class="tool-card flex flex-col overflow-hidden min-h-0">
        <div class="tool-card-header shrink-0">
          <div class="flex items-center gap-2">
            <h2 class="tool-section-title">时间戳转时间 · 批量</h2>
            <span class="tool-chip !py-0.5 !text-[10px]">时间戳 → 本地时间</span>
          </div>
          <button type="button" class="tool-btn-ghost" @click="fillTimestampExample">填入示例</button>
        </div>

        <div class="p-3 flex-1 min-h-0 flex flex-col gap-2.5">
          <div>
            <div class="ts-field-label">输入原文</div>
            <div class="grid grid-cols-[1fr_112px_72px] gap-1.5">
              <textarea
                ref="tsInputRef"
                v-model="tsInput"
                rows="2"
                spellcheck="false"
                class="tool-input tool-input-mono ts-editor"
                placeholder="每行一条时间戳，支持换行 / 空格 / 逗号分隔"
                @input="handleInput($event, 'ts')"
                @keydown.ctrl.enter="convertTsToDate"
              ></textarea>
              <select v-model="tsUnit" class="tool-select ts-control" aria-label="时间戳单位">
                <option value="ms">毫秒(ms)</option>
                <option value="s">秒(s)</option>
              </select>
              <button type="button" class="tool-btn-primary ts-control !px-0" @click="convertTsToDate">转换</button>
            </div>
          </div>

          <div class="flex-1 min-h-0 flex flex-col">
            <div class="ts-field-label">转换结果</div>
            <div class="grid grid-cols-[1fr_72px] gap-1.5 flex-1 min-h-0">
              <textarea
                ref="tsResultRef"
                :value="tsResult"
                rows="2"
                readonly
                spellcheck="false"
                class="tool-input tool-input-mono ts-editor min-h-[140px] md:min-h-0 md:h-full"
                :class="tsError ? '!border-red-300' : 'bg-surface-50'"
                placeholder="转换结果：2026-12-16 15:27:46.790"
              ></textarea>
              <button type="button" class="tool-btn ts-control !px-0" :disabled="!tsResult" @click="copyValue(tsResult, '转换结果', 'ts-result')">
                {{ copiedKey === 'ts-result' ? '已复制' : '复制' }}
              </button>
            </div>
          </div>

          <p class="text-[11px] shrink-0" :class="tsError ? 'text-red-500' : tsResult ? 'text-emerald-600' : 'text-gray-400'">
            {{ tsError ? `✗ ${tsError}` : tsResult ? `✓ 已转换 ${tsResultCount} 条 · YYYY-MM-DD HH:mm:ss.SSS` : '毫秒单位保留 3 位毫秒，结果按输入顺序逐行输出' }}
          </p>
        </div>
      </section>

      <!-- 本地时间 → 时间戳 -->
      <section class="tool-card flex flex-col overflow-hidden min-h-0">
        <div class="tool-card-header shrink-0">
          <div class="flex items-center gap-2">
            <h2 class="tool-section-title">时间转时间戳 · 批量</h2>
            <span class="tool-chip !py-0.5 !text-[10px]">本地时间 → 时间戳</span>
          </div>
          <button type="button" class="tool-btn-ghost" @click="fillDateExample">填入当前时间</button>
        </div>

        <div class="p-3 flex-1 min-h-0 flex flex-col gap-2.5">
          <div>
            <div class="ts-field-label">输入原文</div>
            <div class="grid grid-cols-[1fr_72px] gap-1.5">
              <textarea
                ref="dateInputRef"
                v-model="dateInput"
                rows="2"
                spellcheck="false"
                class="tool-input tool-input-mono ts-editor"
                placeholder="每行一条时间，如 2026-12-16 15:27:46.790"
                @input="handleInput($event, 'date')"
                @keydown.ctrl.enter="convertDateToTimestamp"
              ></textarea>
              <button type="button" class="tool-btn-primary ts-control !px-0" @click="convertDateToTimestamp">转换</button>
            </div>
          </div>

          <div class="flex-1 min-h-0 flex flex-col">
            <div class="ts-field-label">转换结果</div>
            <div class="grid grid-cols-[1fr_112px_72px] gap-1.5 flex-1 min-h-0">
              <textarea
                ref="dateResultRef"
                :value="dateResult"
                rows="2"
                readonly
                spellcheck="false"
                class="tool-input tool-input-mono ts-editor min-h-[140px] md:min-h-0 md:h-full"
                :class="dateError ? '!border-red-300' : 'bg-surface-50'"
                placeholder="转换结果：1797406066790"
              ></textarea>
              <select v-model="dateUnit" class="tool-select ts-control" aria-label="输出时间戳单位">
                <option value="ms">毫秒(ms)</option>
                <option value="s">秒(s)</option>
              </select>
              <button type="button" class="tool-btn ts-control !px-0" :disabled="!dateResult" @click="copyValue(dateResult, '转换结果', 'date-result')">
                {{ copiedKey === 'date-result' ? '已复制' : '复制' }}
              </button>
            </div>
          </div>

          <p class="text-[11px] shrink-0" :class="dateError ? 'text-red-500' : dateResult ? 'text-emerald-600' : 'text-gray-400'">
            {{ dateError ? `✗ ${dateError}` : dateResult ? `✓ 已转换 ${dateResultCount} 条 · ${dateUnit === 'ms' ? '毫秒' : '秒'}级` : '支持 YYYY-MM-DD HH:mm:ss.SSS / HH:mm:ss / YYYY-MM-DD' }}
          </p>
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

<style scoped>
.ts-page {
  max-height: 100vh;
}
.ts-metric {
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg);
}
.ts-metric-label {
  display: block;
  margin-bottom: 5px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
.ts-metric-input {
  width: 100%;
  height: 32px;
  min-height: 32px;
  padding: 2px 9px;
  border-radius: 7px;
  font-size: 12px;
  background: var(--panel);
}
.ts-field-label {
  margin-bottom: 5px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
.ts-editor {
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: 8px;
  line-height: 1.6;
  resize: none;
}
.ts-control {
  height: 40px;
  min-height: 40px;
  border-radius: 8px;
  font-size: 12px;
}
</style>
