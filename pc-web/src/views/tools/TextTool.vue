<template>
  <div class="p-3 md:p-4 w-full h-full min-h-0 flex flex-col gap-2 overflow-hidden">
    <!-- ==================== 操作区：按功能分组收纳，不横向滚动 ==================== -->
    <section class="tool-card text-toolbar shrink-0 relative">
      <div class="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
        <div class="flex items-center gap-2">
          <span class="text-sm leading-none">📝</span>
          <h2 class="tool-section-title">文本操作</h2>
        </div>
        <div class="flex items-center gap-2 min-w-0">
        <span
          v-if="opError || opMessage"
          class="text-[11px] truncate max-w-[300px]"
          :class="opError ? 'text-red-500' : 'text-emerald-600'"
          data-inline-status
        >{{ opError ? '✗ ' + opError : '✓ ' + opMessage }}</span>
        <span
          class="text-toolbar-chain"
          :class="hasResult ? 'is-chained' : ''"
          :title="hasResult
            ? '当前操作基于处理结果（链式处理）；拆行始终基于最新原始文本'
            : '当前操作基于原始文本；拆行始终基于最新原始文本'"
        >{{ hasResult ? '链式·结果' : '基于·原文' }}</span>
        </div>
      </div>

      <div class="text-group-grid">
        <!-- 组 1：拆分规则 -->
        <div class="text-group">
          <div class="text-group-title"><span class="text-group-index">01</span>拆分规则</div>
          <div class="flex items-center gap-1.5">
            <input
              v-model="separator"
              class="tool-input text-toolbar-input tool-input-mono flex-1 min-w-0 text-center"
              placeholder=","
              title="默认英文逗号，支持 \n、\t 这类转义写法"
              aria-label="拆行分隔符"
              @keydown.enter="doSplit"
            />
            <button type="button" class="tool-btn-sm-primary shrink-0" title="按分隔符将文本拆分为多行（始终基于最新原始文本）" @click="doSplit">拆行</button>
          </div>
          <div class="flex items-center gap-2">
            <label class="inline-flex items-center gap-1 text-[11px] text-gray-600 cursor-pointer select-none whitespace-nowrap">
              <input v-model="ignoreEmpty" type="checkbox" class="rounded border-surface-200" />
              忽略空行
            </label>
            <span class="relative inline-flex shrink-0">
              <span
                ref="splitTipAnchor"
                class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gray-200 text-gray-500 text-[10px] font-semibold leading-none cursor-help select-none"
                tabindex="0"
                aria-label="忽略空行示例说明"
                aria-describedby="ignore-empty-tip"
                @mouseenter="showSplitTip"
                @mouseleave="hideSplitTip"
                @focus="showSplitTip"
                @blur="hideSplitTip"
                >?</span
              >
            </span>
          </div>
        </div>

        <!-- 组 2：前后缀 + 大小写 -->
        <div class="text-group">
          <div class="text-group-title"><span class="text-group-index">02</span>前后缀 / 大小写</div>
          <div class="flex flex-wrap items-center gap-1.5">
            <div class="flex items-center gap-1.5 basis-full sm:basis-0 sm:flex-1 min-w-0">
              <input
                v-model="prefix"
                class="tool-input text-toolbar-input flex-1 min-w-0"
                placeholder="每行开头前缀"
                aria-label="每行前缀"
                @keydown.enter="doAddPrefix"
              />
              <button type="button" class="tool-btn-sm shrink-0" @click="doAddPrefix">加前缀</button>
            </div>
            <div class="flex items-center gap-1.5 basis-full sm:basis-0 sm:flex-1 min-w-0">
              <input
                v-model="suffix"
                class="tool-input text-toolbar-input flex-1 min-w-0"
                placeholder="每行结尾后缀"
                aria-label="每行后缀"
                @keydown.enter="doAddSuffix"
              />
              <button type="button" class="tool-btn-sm shrink-0" @click="doAddSuffix">加后缀</button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" class="tool-btn-sm" title="英文字母全部转为大写" @click="doConvertCase('upper')">全部大写</button>
            <button type="button" class="tool-btn-sm" title="英文字母全部转为小写" @click="doConvertCase('lower')">全部小写</button>
            <button type="button" class="tool-btn-sm" title="每个英文单词首字母大写，其余小写" @click="doConvertCase('title')">首字母大写</button>
            <button type="button" class="tool-btn-sm" title="每行 / 每句句首英文字母大写" @click="doConvertCase('sentence')">句首大写</button>
            <button type="button" class="tool-btn-sm" title="统一大小写：大写转小写、小写转大写" @click="doConvertCase('toggle')">大小写互换</button>
          </div>
        </div>

        <!-- 组 3：删除清理 + 正则筛选 -->
        <div class="text-group">
          <div class="text-group-title"><span class="text-group-index">03</span>清理 / 正则筛选</div>
          <div class="flex flex-wrap items-center gap-1">
            <input
              v-model="removeTarget"
              class="tool-input text-toolbar-input flex-1 basis-28 min-w-0"
              placeholder="要删除的文字，如 。、"
              title="按字面内容全部删除，区分大小写"
              aria-label="要去除的文字或字符"
              @keydown.enter="doRemoveLiteral"
            />
            <button type="button" class="tool-btn-sm shrink-0" @click="doRemoveLiteral">去除</button>
            <button type="button" class="tool-btn-sm" @click="doRemoveSpaces">去空格</button>
            <button type="button" class="tool-btn-sm" @click="doRemoveNewlines">去换行</button>
            <button type="button" class="tool-btn-sm" @click="doRemoveEscapes">去转义字符</button>
            <button type="button" class="tool-btn-sm-primary" @click="doCleanAll">一键清理</button>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <input
              v-model="regexPattern"
              class="tool-input text-toolbar-input tool-input-mono flex-1 basis-full sm:basis-0 min-w-0"
              placeholder="正则表达式，如 ^ID-\d+ 或 \w+@\w+"
              title="直接填写正则表达式源码，无需首尾斜杠；也支持 /pattern/flags 写法"
              aria-label="正则表达式"
              @keydown.enter="runRegex('keep')"
            />
            <input
              v-model="regexFlags"
              class="tool-input text-toolbar-input tool-input-mono w-16 shrink-0 text-center"
              placeholder="flags"
              title="正则修饰符，如 i / g / m / s（默认区分大小写）"
              aria-label="正则修饰符"
              @keydown.enter="runRegex('keep')"
            />
            <button type="button" class="tool-btn-sm" title="只保留匹配正则的行" @click="runRegex('keep')">保留匹配行</button>
            <button type="button" class="tool-btn-sm" title="删除匹配正则的行" @click="runRegex('remove')">删除匹配行</button>
            <button type="button" class="tool-btn-sm-primary" title="提取所有匹配到的内容，每项一行" @click="runRegex('extract')">提取匹配项</button>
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

    <!-- 忽略空行示例：teleport 到 body，避免被单行工具条的横向滚动容器裁切 -->
    <Teleport to="body">
      <div
        id="ignore-empty-tip"
        role="tooltip"
        class="split-tip"
        :class="splitTipOpen ? 'is-visible' : ''"
        :style="splitTipStyle"
      >
        示例：输入「苹果,,香蕉」拆行<br />
        勾选：苹果 / 香蕉（空项被忽略）<br />
        不勾选：苹果 /（空行）/ 香蕉
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { copyText } from '../../utils/clipboard'
import {
  addAffix,
  cleanAll,
  convertCase,
  normalizeSeparator,
  regexFilter,
  removeEscapes,
  removeLiteral,
  removeNewlines,
  removeSpaces,
  splitBySeparator,
  textStats,
} from '../../utils/textTool'

// 本页所有状态提示均内联展示并自动消失，不使用全局 Toast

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
const regexPattern = ref('')
const regexFlags = ref('')
const opError = ref('')
const opMessage = ref('')
const resultCopied = ref(false)
let copiedTimer = null
let statusTimer = null
let exampleIndex = 0

// 状态提示内联展示并在数秒后自动消失，不使用 toast / 常驻浮层
watch([opError, opMessage], () => {
  if (!opError.value && !opMessage.value) return
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => {
    opError.value = ''
    opMessage.value = ''
  }, 3200)
})
onUnmounted(() => {
  clearTimeout(statusTimer)
  clearTimeout(copiedTimer)
})

// 「忽略空行」示例浮层：定位到触发元素上方，避免被工具栏滚动容器裁切
const splitTipAnchor = ref(null)
const splitTipOpen = ref(false)
const splitTipStyle = ref({ left: '0px', top: '0px', transform: 'translate(-50%, -100%)' })
function showSplitTip() {
  const el = splitTipAnchor.value
  if (el) {
    const rect = el.getBoundingClientRect()
    const flipBelow = rect.top < 120
    splitTipStyle.value = {
      left: `${rect.left + rect.width / 2}px`,
      top: `${flipBelow ? rect.bottom + 8 : rect.top - 8}px`,
      transform: flipBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
    }
  }
  splitTipOpen.value = true
}
function hideSplitTip() {
  splitTipOpen.value = false
}

const sourceStats = computed(() => textStats(sourceText.value))
const resultStats = computed(() => textStats(resultText.value))

/** 当前操作的输入：优先使用已生成的结果（链式处理），否则使用原始文本 */
function baseText() {
  return hasResult.value ? resultText.value : sourceText.value
}

function fail(message) {
  opError.value = message
  opMessage.value = ''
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
    opError.value = ''
    opMessage.value = '处理结果已复制'
  } catch (err) {
    fail(err.message || '复制失败')
  }
}

// ============================================================
// 1. 按分隔符拆行
// ============================================================
function doSplit() {
  // 拆行始终基于「当前最新原始文本」实时重新处理，不受已有处理结果影响
  const text = sourceText.value
  if (!text || !text.trim()) {
    return fail('请先在左侧输入原始文本')
  }
  const res = splitBySeparator(text, separator.value, { ignoreEmpty: ignoreEmpty.value })
  if (res.error) return fail(res.error)
  if (res.count === 0) return fail('按当前分隔符没有拆分出任何内容，请检查分隔符是否正确')
  const displaySep = normalizeSeparator(separator.value)
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\r/g, '\\r')
  apply(res.text, `已基于最新原始文本按「${displaySep}」拆分为 ${res.count} 行`)
}

// ============================================================
// 5. 英文大小写转换
// ============================================================
function doConvertCase(mode) {
  const text = requireBase()
  if (text === null) return
  const res = convertCase(text, mode)
  if (res.text === text) {
    opError.value = ''
    opMessage.value = `当前文本已是「${res.label}」形式，无需转换`
    return
  }
  apply(res.text, `已完成${res.label}转换（共变更 ${res.changed} 个字符）`)
}

// ============================================================
// 6. 正则匹配筛选
// ============================================================
function runRegex(mode) {
  const text = requireBase()
  if (text === null) return
  const res = regexFilter(text, regexPattern.value, { flags: regexFlags.value, mode })
  if (res.error) return fail(res.error)
  if (mode === 'extract') {
    if (res.count === 0) {
      apply('', '正则未匹配到任何内容，结果为空')
      return
    }
    apply(res.text, `已提取 ${res.count} 处匹配内容（正则：${regexPattern.value}）`)
    return
  }
  if (mode === 'keep') {
    if (res.count === 0) {
      apply('', `没有匹配正则「${regexPattern.value}」的行，结果为空`)
      return
    }
    apply(res.text, `已保留 ${res.count} 行匹配内容（共 ${res.total} 行）`)
    return
  }
  // remove
  if (res.count === 0) {
    opError.value = ''
    opMessage.value = `没有匹配正则「${regexPattern.value}」的行，未做修改`
    return
  }
  apply(res.text, `已删除 ${res.count} 行匹配内容，剩余 ${res.total - res.count} 行`)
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

<style scoped>
/* 顶部文本操作区：功能分组，自动换行，不横向滚动 */
.text-toolbar {
  padding: 4px 10px 8px;
}
.text-group-grid {
  display: grid;
  grid-template-columns: 210px minmax(280px, 1fr) minmax(360px, 1.3fr);
  gap: 8px;
  padding: 0 2px;
}
@media (max-width: 1180px) {
  .text-group-grid {
    grid-template-columns: 210px minmax(280px, 1fr);
  }
  /* 空间不足时「清理 / 正则筛选」整组换到第二行 */
  .text-group-grid > :nth-child(3) {
    grid-column: 1 / -1;
  }
}
@media (max-width: 720px) {
  .text-group-grid {
    grid-template-columns: 1fr;
  }
  .text-group-grid > :nth-child(3) {
    grid-column: auto;
  }
}
.text-group {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px 9px 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg);
}
.text-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
}
.text-group-index {
  color: var(--faint);
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.text-toolbar-chain {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--elev);
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
  white-space: nowrap;
}
.text-toolbar-chain.is-chained {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
/* 输入与按钮统一控件尺寸，保留原文案与 aria-label */
.text-toolbar .text-toolbar-input {
  min-width: 0;
  height: 28px;
  min-height: 28px;
  padding: 2px 8px;
  border-radius: 7px;
  font-size: 11px;
}
.text-toolbar .tool-btn-sm,
.text-toolbar .tool-btn-sm-primary {
  padding: 3px 8px;
  border-radius: 7px;
  font-size: 11px;
  line-height: 1.5;
}
/* 编辑器撑满剩余高度 */
.text-toolbar + .grid {
  min-height: 0;
}
</style>

<style>
/* teleport 到 body 的示例浮层，避免被 scoped 样式影响 */
#ignore-empty-tip.split-tip {
  position: fixed;
  z-index: 9999;
  width: 240px;
  padding: 10px;
  border-radius: 12px;
  background: #0f172a;
  color: #fff;
  font-size: 11px;
  line-height: 1.6;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
}
#ignore-empty-tip.split-tip.is-visible {
  opacity: 1;
}
</style>
