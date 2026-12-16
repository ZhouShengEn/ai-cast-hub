<template>
  <div class="p-4 md:p-6 w-full min-h-screen flex flex-col gap-4">
    <!-- ==================== 操作区：三组功能分块 ==================== -->
    <section class="tool-card tool-card-pad shrink-0">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-lg">📝</span>
          <h2 class="tool-section-title">文本操作</h2>
        </div>
        <span class="text-xs text-gray-500">
          当前操作基于：<span class="font-medium" :class="hasResult ? 'text-primary-600' : 'text-surface-900'">{{ hasResult ? '处理结果' : '原始文本' }}</span>
        </span>
      </div>

      <div v-if="opError" class="mt-3 tool-alert-error">✗ {{ opError }}</div>
      <div v-else-if="opMessage" class="mt-3 tool-alert-success">✓ {{ opMessage }}</div>

      <div class="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <!-- 分组 1：拆分换行 -->
        <div class="rounded-xl border border-surface-100 bg-surface-50/70 p-4 flex flex-col">
          <div class="flex items-center gap-2">
            <span class="w-1 h-4 rounded-full bg-primary-500"></span>
            <h3 class="text-sm font-semibold text-surface-900">拆分换行</h3>
          </div>
          <div class="mt-3.5 flex items-center gap-2">
            <input
              v-model="separator"
              class="tool-input tool-input-mono flex-1 min-w-0 text-center"
              placeholder=","
              title="默认英文逗号，支持 \n、\t 这类转义写法"
              aria-label="拆行分隔符"
              @keydown.enter="doSplit"
            />
            <button type="button" class="tool-btn-primary shrink-0 px-3" title="按分隔符将文本拆分为多行" @click="doSplit">拆行</button>
          </div>
          <div class="mt-3 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <label class="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none whitespace-nowrap">
                <input v-model="ignoreEmpty" type="checkbox" class="rounded border-surface-200" />
                忽略空行
              </label>
              <span class="relative inline-flex group shrink-0">
                <span
                  class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gray-200 text-gray-500 text-[10px] font-semibold leading-none cursor-help select-none"
                  tabindex="0"
                  aria-label="忽略空行示例说明"
                  aria-describedby="ignore-empty-tip"
                  >?</span
                >
                <span
                  id="ignore-empty-tip"
                  role="tooltip"
                  class="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-0 bottom-full mb-2 w-60 p-2.5 rounded-xl bg-surface-900 text-white text-[11px] leading-relaxed shadow-lg z-30"
                >
                  示例：输入「苹果,,香蕉」拆行<br />
                  勾选：苹果 / 香蕉（空项被忽略）<br />
                  不勾选：苹果 /（空行）/ 香蕉
                </span>
              </span>
            </div>
            <span class="text-[11px] text-gray-400 truncate">默认 ,；支持 \n \t</span>
          </div>
        </div>

        <!-- 分组 2：前后缀 -->
        <div class="rounded-xl border border-surface-100 bg-surface-50/70 p-4 flex flex-col">
          <div class="flex items-center gap-2">
            <span class="w-1 h-4 rounded-full bg-amber-500"></span>
            <h3 class="text-sm font-semibold text-surface-900">前后缀</h3>
          </div>
          <div class="mt-3.5 space-y-2.5">
            <div class="flex items-center gap-2">
              <input
                v-model="prefix"
                class="tool-input flex-1 min-w-0"
                placeholder="每行开头前缀"
                aria-label="每行前缀"
                @keydown.enter="doAddPrefix"
              />
              <button type="button" class="tool-btn shrink-0" @click="doAddPrefix">加前缀</button>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model="suffix"
                class="tool-input flex-1 min-w-0"
                placeholder="每行结尾后缀"
                aria-label="每行后缀"
                @keydown.enter="doAddSuffix"
              />
              <button type="button" class="tool-btn shrink-0" @click="doAddSuffix">加后缀</button>
            </div>
          </div>
        </div>

        <!-- 分组 3：删除清理 -->
        <div class="rounded-xl border border-surface-100 bg-surface-50/70 p-4 flex flex-col">
          <div class="flex items-center gap-2">
            <span class="w-1 h-4 rounded-full bg-red-400"></span>
            <h3 class="text-sm font-semibold text-surface-900">删除清理</h3>
          </div>
          <div class="mt-3.5 flex items-center gap-2">
            <input
              v-model="removeTarget"
              class="tool-input flex-1 min-w-0"
              placeholder="要删除的文字，如 。、"
              title="按字面内容全部删除，区分大小写"
              aria-label="要去除的文字或字符"
              @keydown.enter="doRemoveLiteral"
            />
            <button type="button" class="tool-btn shrink-0" @click="doRemoveLiteral">去除</button>
          </div>
          <div class="mt-4 pt-3.5 border-t border-surface-200/60">
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" class="tool-btn-sm" @click="doRemoveSpaces">去空格</button>
              <button type="button" class="tool-btn-sm" @click="doRemoveNewlines">去换行</button>
              <button type="button" class="tool-btn-sm" @click="doRemoveEscapes">去转义字符</button>
              <button type="button" class="tool-btn-sm-primary" @click="doCleanAll">一键清理</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 左右双栏：原始文本 / 处理结果（撑满剩余空间） ==================== -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-[340px]">
      <!-- 原始文本 -->
      <section class="tool-card flex flex-col overflow-hidden">
        <div class="tool-card-header shrink-0">
          <div class="flex items-center gap-2">
            <h2 class="tool-section-title">原始文本</h2>
            <span class="text-[11px] text-gray-400">{{ sourceStats.lines }} 行 · {{ sourceStats.chars }} 字符</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" class="tool-btn-sm" @click="loadExample">示例</button>
            <button type="button" class="tool-btn-sm" @click="clearSource">清空</button>
          </div>
        </div>
        <textarea
          v-model="sourceText"
          spellcheck="false"
          class="tool-textarea flex-1 min-h-[300px]"
          placeholder="在此输入或粘贴要处理的文本，例如：&#10;苹果,香蕉,橘子,葡萄"
        ></textarea>
      </section>

      <!-- 处理结果 -->
      <section class="tool-card flex flex-col overflow-hidden">
        <div class="tool-card-header shrink-0">
          <div class="flex items-center gap-2">
            <h2 class="tool-section-title">处理结果</h2>
            <span class="text-[11px]" :class="hasResult ? 'text-green-600' : 'text-gray-400'">
              {{ hasResult ? '已生成，可继续编辑或处理' : '尚未处理' }}
            </span>
            <span class="text-[11px] text-gray-400">{{ resultStats.lines }} 行 · {{ resultStats.chars }} 字符</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" class="tool-btn-sm" :disabled="!hasResult" @click="resetToSource">重置为原文</button>
            <button type="button" class="tool-btn-sm-primary" :disabled="!resultText" @click="copyResult">
              {{ resultCopied ? '已复制 ✓' : '复制结果' }}
            </button>
          </div>
        </div>
        <textarea
          v-model="resultText"
          spellcheck="false"
          class="tool-textarea flex-1 min-h-[300px]"
          :class="hasResult ? '' : 'bg-surface-50/50'"
          placeholder="处理结果会显示在这里，可直接手动编辑"
          @input="onResultInput"
        ></textarea>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue'
import { copyText } from '../../utils/clipboard'
import {
  addAffix,
  cleanAll,
  normalizeSeparator,
  removeEscapes,
  removeLiteral,
  removeNewlines,
  removeSpaces,
  splitBySeparator,
  textStats,
} from '../../utils/textTool'

const showToast = inject('showToast', null)
const toast = (message, type = 'info') => {
  if (typeof showToast === 'function') showToast(message, type)
}

const EXAMPLES = [
  '苹果, 香蕉, 橘子, 葡萄',
  'alpha,beta,gamma,delta',
  'ID-001,ID-002,ID-003',
]

const sourceText = ref(EXAMPLES[0])
const resultText = ref('')
const hasResult = ref(false)
const separator = ref(',')
const ignoreEmpty = ref(true)
const prefix = ref('')
const suffix = ref('')
const removeTarget = ref('')
const opError = ref('')
const opMessage = ref('')
const resultCopied = ref(false)
let copiedTimer = null
let exampleIndex = 0

const sourceStats = computed(() => textStats(sourceText.value))
const resultStats = computed(() => textStats(resultText.value))

/** 当前操作的输入：优先使用已生成的结果（链式处理），否则使用原始文本 */
function baseText() {
  return hasResult.value ? resultText.value : sourceText.value
}

function fail(message) {
  opError.value = message
  opMessage.value = ''
  toast?.(message, 'error')
}

function apply(text, message) {
  resultText.value = text
  hasResult.value = true
  opError.value = ''
  opMessage.value = message
}

function requireBase() {
  const text = baseText()
  if (!text) {
    fail('请先在左侧输入原始文本')
    return null
  }
  return text
}

function loadExample() {
  exampleIndex = (exampleIndex + 1) % EXAMPLES.length
  sourceText.value = EXAMPLES[exampleIndex]
  resetToSource()
  opError.value = ''
  opMessage.value = ''
}

function clearSource() {
  sourceText.value = ''
  resetToSource()
  opError.value = ''
  opMessage.value = ''
}

function resetToSource() {
  resultText.value = ''
  hasResult.value = false
  resultCopied.value = false
  opError.value = ''
  opMessage.value = ''
}

function onResultInput() {
  // 用户手动编辑结果后，视为已生成结果
  if (resultText.value !== '') hasResult.value = true
}

async function copyResult() {
  if (!resultText.value) {
    fail('处理结果为空，没有可复制的内容')
    return
  }
  try {
    await copyText(resultText.value)
    resultCopied.value = true
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (resultCopied.value = false), 1600)
    toast?.('处理结果已复制', 'success')
  } catch (err) {
    fail(err.message || '复制失败')
  }
}

// ============================================================
// 1. 按分隔符拆行
// ============================================================
function doSplit() {
  const text = requireBase()
  if (text === null) return
  const res = splitBySeparator(text, separator.value, { ignoreEmpty: ignoreEmpty.value })
  if (res.error) return fail(res.error)
  if (res.count === 0) return fail('按当前分隔符没有拆分出任何内容，请检查分隔符是否正确')
  const displaySep = normalizeSeparator(separator.value)
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\r/g, '\\r')
  apply(res.text, `已按「${displaySep}」拆分为 ${res.count} 行`)
}

// ============================================================
// 2. 批量添加前缀 / 后缀
// ============================================================
function doAddPrefix() {
  if (!prefix.value) return fail('请先填写要添加到每行开头的前缀内容')
  const text = requireBase()
  if (text === null) return
  const res = addAffix(text, prefix.value, '')
  if (res.error) return fail(res.error)
  apply(res.text, `已为 ${res.count} 行的开头添加前缀「${prefix.value}」`)
}

function doAddSuffix() {
  if (!suffix.value) return fail('请先填写要添加到每行结尾的后缀内容')
  const text = requireBase()
  if (text === null) return
  const res = addAffix(text, '', suffix.value)
  if (res.error) return fail(res.error)
  apply(res.text, `已为 ${res.count} 行的结尾添加后缀「${suffix.value}」`)
}

// ============================================================
// 3. 去除指定文字 / 字符
// ============================================================
function doRemoveLiteral() {
  if (!removeTarget.value) return fail('请先填写要去除的文字或字符')
  const text = requireBase()
  if (text === null) return
  const res = removeLiteral(text, removeTarget.value)
  if (res.error) return fail(res.error)
  if (res.count === 0) {
    opError.value = ''
    opMessage.value = `当前文本中没有找到「${removeTarget.value}」，未做修改`
    return
  }
  apply(res.text, `已去除「${removeTarget.value}」共 ${res.count} 处（减少 ${res.count * removeTarget.value.length} 个字符）`)
}

// ============================================================
// 4. 清理
// ============================================================
function applyRemoval(transform, label) {
  const text = requireBase()
  if (text === null) return
  const next = transform(text)
  if (next === text) {
    opError.value = ''
    opMessage.value = `当前文本中没有可去除的${label}`
    return
  }
  const removed = text.length - next.length
  apply(next, `已去除${label}（共减少 ${removed} 个字符）`)
}

function doRemoveSpaces() {
  applyRemoval(removeSpaces, '空格')
}

function doRemoveNewlines() {
  applyRemoval(removeNewlines, '换行')
}

function doRemoveEscapes() {
  applyRemoval(removeEscapes, '转义字符')
}

function doCleanAll() {
  applyRemoval(cleanAll, '空格、换行和转义字符')
}
</script>

<style scoped src="./tools-ui.css"></style>
