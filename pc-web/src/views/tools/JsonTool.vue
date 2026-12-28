<template>
  <div class="p-4 md:p-6 w-full h-full min-h-0 flex flex-col gap-4 overflow-hidden">
    <!-- ==================== 工具内标签页 ==================== -->
    <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div class="tool-tabs" role="tablist" aria-label="JSON 工具模式">
        <button
          type="button"
          role="tab"
          class="tool-tab"
          :class="{ 'tool-tab-active': activeTab === 'format' }"
          :aria-selected="activeTab === 'format'"
          @click="activeTab = 'format'"
        >
          <span>🧩</span><span>JSON 美化</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tool-tab"
          :class="{ 'tool-tab-active': activeTab === 'compare' }"
          :aria-selected="activeTab === 'compare'"
          @click="activeTab = 'compare'"
        >
          <span>🔍</span><span>文本 / JSON 对比</span>
        </button>
      </div>
      <span class="text-xs text-gray-400">
        {{ activeTab === 'format' ? '实时解析、格式化、转义与强制格式化' : '逐行或结构化对比，不一致标黄、新增 / 多余标红' }}
      </span>
    </div>

    <!-- ==================== 标签页 1：JSON 美化 ==================== -->
    <div v-show="activeTab === 'format'" class="flex flex-col gap-2 flex-1 min-h-0 overflow-hidden">
      <!-- 操作栏（轻量紧凑，优先把纵向空间留给编辑器） -->
      <section class="tool-card json-toolbar shrink-0 relative">
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" class="tool-btn" @click="formatJson">格式化</button>
          <button type="button" class="tool-btn" @click="compressJson">压缩</button>
          <button type="button" class="tool-btn" title="转义为合法的 JSON 字符串字面量" @click="handleEscape">转义</button>
          <button type="button" class="tool-btn" title="把转义字符还原为原始文本" @click="handleUnescape">反转义</button>
          <button type="button" class="tool-btn" @click="expandAll">展开全部</button>
          <button type="button" class="tool-btn" @click="collapseAll">折叠全部</button>
          <button
            type="button"
            class="tool-btn"
            :disabled="!rawInput.trim()"
            title="当 JSON 有语法错误时，尽量按 JSON 样式排版并高亮"
            @click="runForceFormat"
          >
            强制格式化
          </button>
          <button type="button" class="tool-btn" :disabled="!activeParsed.ok" @click="copyFormatted">
            {{ copied ? '已复制 ✓' : '复制结果' }}
          </button>
          <button type="button" class="tool-btn" @click="loadExample">示例</button>
          <button type="button" class="tool-btn" @click="clearAll">清空</button>
          <button
            type="button"
            class="tool-btn ml-auto"
            :class="resultMaximized ? '!border-primary-400 !text-primary-600' : ''"
            :title="resultMaximized ? '退出结果最大化' : '最大化格式化结果区'"
            data-toggle-maximize
            @click="resultMaximized = !resultMaximized"
          >
            {{ resultMaximized ? '⤡ 还原双栏' : '⤢ 结果最大化' }}
          </button>
        </div>

        <!-- 操作反馈：右下角短暂浮层，2.4s 自动消失，不遮挡工具栏按钮 -->
        <div
          v-if="operationMessage"
          class="fixed right-4 bottom-4 z-40 px-3 py-1.5 rounded-lg shadow-lg text-[11px] pointer-events-none"
          :class="operationMessage.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'"
        >
          {{ operationMessage.type === 'error' ? '✗' : '✓' }} {{ operationMessage.text }}
        </div>
      </section>

      <!-- 左右双栏（撑满剩余高度；结果最大化时单栏） -->
      <div
        class="grid gap-2 flex-1 min-h-0 overflow-hidden"
        :class="resultMaximized ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'"
      >
        <!-- 左：输入原文（结果最大化时隐藏） -->
        <section v-show="!resultMaximized" class="tool-card flex flex-col overflow-hidden min-h-0">
          <div class="tool-card-header shrink-0">
            <div class="flex items-center gap-2">
              <h2 class="tool-section-title">输入原文</h2>
              <span class="text-[11px] text-gray-400">实时解析，无需点击</span>
            </div>
            <span
              class="tool-chip"
              :class="
                rawInput.trim()
                  ? activeParsed.ok
                    ? '!border-green-200 !bg-green-50 !text-green-700'
                    : '!border-red-200 !bg-red-50 !text-red-600'
                  : ''
              "
            >
              {{ rawInput.trim() ? (activeParsed.ok ? (escapedParsed.ok ? '✓ 已自动识别转义 JSON' : '✓ 合法 JSON') : '✗ JSON 语法错误') : '等待输入' }}
            </span>
          </div>
          <textarea
            v-model="rawInput"
            spellcheck="false"
            autocomplete="off"
            class="tool-textarea flex-1 min-h-0 overflow-auto"
            :class="rawInput.trim() && !activeParsed.ok ? 'ring-1 ring-inset ring-red-200' : ''"
            placeholder='在此粘贴或输入 JSON，例如：&#10;{"name":"AI Cast Hub","tools":["json","timestamp","text","magnet"],"stars":128}'
          ></textarea>
        </section>

        <!-- 右：结果 -->
        <section class="tool-card flex flex-col overflow-hidden min-h-0">
          <div class="tool-card-header shrink-0">
            <div class="flex items-center gap-2">
              <h2 class="tool-section-title">{{ forcedView ? '强制格式化结果' : (escapedParsed.ok ? '格式化结果（已自动去转义）' : '格式化结果') }}</h2>
              <span v-if="forcedView" class="tool-chip !border-amber-200 !bg-amber-50 !text-amber-700">
                已自动修正 {{ forcedView.fixedCount }} 处
              </span>
              <span v-else-if="escapedParsed.ok" class="tool-chip !border-green-200 !bg-green-50 !text-green-700">
                已识别转义 JSON · 已自动去转义展示
              </span>
              <span v-else-if="activeParsed.ok" class="text-[11px] text-gray-400">{{ treeSummary }}</span>
            </div>
            <div class="flex items-center gap-2">
              <button
                v-if="forcedView"
                type="button"
                class="tool-btn-sm-primary"
                @click="adoptForced"
              >
                使用此结果替换输入
              </button>
              <button
                v-if="forcedView"
                type="button"
                class="tool-btn-sm"
                @click="copyForced"
              >
                {{ copied ? '已复制 ✓' : '复制' }}
              </button>
              <button v-else-if="rawInput.trim() && !activeParsed.ok" type="button" class="tool-btn-sm" @click="runForceFormat">
                强制格式化
              </button>
              <span v-else-if="rawInput.trim() && !activeParsed.ok" class="text-xs text-red-500">请修正左侧语法错误</span>
            </div>
          </div>

          <div class="flex-1 min-h-0 overflow-auto">
            <!-- 空输入 -->
            <div v-if="!rawInput.trim()" class="h-full flex flex-col items-center justify-center text-gray-400 px-6 text-center">
              <span class="text-3xl mb-2">🧩</span>
              <p class="text-sm">在左侧输入 JSON，这里会实时展示格式化后的结构</p>
              <p class="text-xs mt-1 text-gray-400">支持折叠 / 展开节点、一键复制、转义与强制格式化</p>
            </div>

            <!-- 强制格式化结果 -->
            <template v-else-if="forcedView">
              <div class="px-4 pt-3">
                <div class="tool-alert-warn">
                  ⚠ 原内容不是合法 JSON，以下为「强制格式化」结果：尽量保留现有文本并按 JSON 样式高亮，
                  其中<span class="font-medium"> 黄底 </span>为自动补全或修正的字符，问题位置见下方列表。
                </div>
              </div>
              <div class="p-4 font-mono text-[13px] leading-6 text-surface-900">
                <div
                  v-for="row in forcedRows.slice(0, forcedLimit)"
                  :key="`fl-${row.index}`"
                  class="flex items-start"
                  :style="{ paddingLeft: (forcedView.lines[row.index].indent || 0) * 20 + 'px' }"
                >
                  <button
                    v-if="row.info.foldable"
                    type="button"
                    class="shrink-0 w-4 text-center text-gray-400 hover:text-surface-900 select-none"
                    :title="row.collapsed ? '展开节点' : '折叠节点'"
                    :aria-expanded="!row.collapsed"
                    @click="toggleForcedFold(row.index)"
                  >
                    {{ row.collapsed ? '▸' : '▾' }}
                  </button>
                  <span v-else class="shrink-0 w-4"></span>
                  <span class="flex-1 min-w-0 whitespace-pre-wrap break-all">
                    <span
                      v-for="(tok, tokIndex) in forcedView.lines[row.index].tokens"
                      :key="`ft-${row.index}-${tokIndex}`"
                      :class="[forcedTokenClass(tok.cls), tok.fixed ? 'bg-amber-200/80 rounded-[2px]' : '']"
                    >{{ tok.text }}</span>
                    <template v-if="row.collapsed">
                      <span class="text-gray-400"> … </span>
                      <span class="text-gray-500">{{ row.info.closeChar }}</span>
                      <span class="ml-1.5 text-[11px] text-gray-400 font-sans">{{ row.info.innerCount }} 行</span>
                    </template>
                  </span>
                </div>
                <button
                  v-if="forcedRows.length > forcedLimit"
                  type="button"
                  class="mt-2 ml-4 text-xs text-sky-600 hover:text-sky-800"
                  @click="forcedLimit += 300"
                >▸ 显示更多行（剩余 {{ forcedRows.length - forcedLimit }} 行）</button>
              </div>

              <div v-if="forcedView.issues.length" class="mx-4 mb-4 rounded-xl border border-amber-200 bg-amber-50/60 overflow-hidden">
                <div class="px-3 py-2 text-xs font-medium text-amber-800 border-b border-amber-200 flex items-center justify-between">
                  <span>可能的问题位置（{{ forcedView.issues.length }} 处）</span>
                  <span class="font-normal text-amber-700/80">行号 / 列号对应左侧原始输入</span>
                </div>
                <ul class="max-h-44 overflow-auto p-2 space-y-1">
                  <li
                    v-for="(issue, issueIndex) in forcedView.issues"
                    :key="`fi-${issueIndex}`"
                    class="px-2 py-1 rounded-lg bg-white/70 text-xs text-amber-900 font-sans"
                  >
                    <span class="font-mono text-amber-700 mr-1.5">第 {{ issue.line }} 行第 {{ issue.column }} 列</span>
                    {{ issue.message }}
                  </li>
                </ul>
              </div>
              <div v-else class="px-4 pb-4 text-xs text-green-600">未发现需要修正的问题。</div>
            </template>

            <!-- 语法错误 -->
            <div v-else-if="!activeParsed.ok" class="p-4">
              <div class="rounded-xl bg-red-50 border border-red-200 p-4">
                <div class="flex items-center gap-2 text-red-600 font-medium text-sm">
                  <span>✗</span><span>JSON 语法错误</span>
                </div>
                <p class="mt-2 text-sm text-red-700 break-all leading-relaxed">{{ activeParsed.error }}</p>

                <div v-if="errorContext" class="mt-3 p-3 rounded-lg bg-white/80 border border-red-100 font-mono text-[12px] leading-5 text-surface-900 overflow-auto">
                  <div class="text-[11px] text-gray-400 font-sans mb-1">可能的问题位置（第 {{ errorContext.line }} 行第 {{ errorContext.column }} 列附近）</div>
                  <div class="whitespace-pre">{{ errorContext.excerpt }}</div>
                  <div class="whitespace-pre text-red-500">{{ errorContext.caret }}</div>
                </div>

                <p class="mt-3 text-xs text-red-400">
                  常见原因：使用了单引号、最后一项多了逗号或缺少逗号、key 没有加双引号、存在注释或未闭合的括号。
                </p>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" class="tool-btn-warn" @click="runForceFormat">强制格式化</button>
                  <span class="text-xs text-amber-700">或者点击右侧 / 上方的「强制格式化」，先按 JSON 样式高亮展示并标出可能的问题</span>
                </div>
              </div>
            </div>

            <!-- 合法 JSON 树（含自动识别转义 JSON 后去转义展示） -->
            <div v-else class="p-4 font-mono text-[13px] text-surface-900">
              <JsonTreeNode :node="tree" :depth="0" :collapsed="collapsed" @toggle="togglePath" />
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- ==================== 标签页 2：文本 / JSON 对比 ==================== -->
    <div v-show="activeTab === 'compare'" class="flex flex-col gap-4 flex-1 min-h-0 overflow-hidden">
      <section class="tool-card tool-card-pad shrink-0">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="tool-section-title">两段文本 / JSON 对比</h2>
            <p class="text-xs text-gray-500 mt-1">
              两侧都是合法 JSON 时按结构对比，否则按行对比。点击「对比」后：
              <span class="ml-1 px-1.5 py-0.5 rounded bg-yellow-200 text-yellow-900">黄色 = 不一致</span>
              <span class="ml-1 px-1.5 py-0.5 rounded bg-red-200 text-red-800">红色 = 新增 / 多余</span>
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="tool-btn-primary" @click="runCompare">对比</button>
            <button type="button" class="tool-btn" @click="swapCompare">交换 A / B</button>
            <button type="button" class="tool-btn" @click="clearCompare">清空对比</button>
          </div>
        </div>

        <div v-if="diffError" class="mt-3 tool-alert-error">✗ {{ diffError }}</div>
      </section>

      <!-- 左右输入（撑满剩余空间） -->
      <div
        class="grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-0 overflow-hidden"
        :class="diffResult ? 'flex-none h-[220px]' : 'flex-1'"
      >
        <div class="rounded-xl border border-surface-200 overflow-hidden bg-white flex flex-col">
          <div class="flex items-center justify-between px-3 py-2 bg-surface-50 border-b border-surface-100 shrink-0">
            <label class="tool-field-label" for="compare-a">原文 A</label>
            <button type="button" class="tool-btn-ghost" @click="fillAFromInput">用 JSON 美化页的输入填充 A</button>
          </div>
          <textarea
            id="compare-a"
            v-model="compareA"
            spellcheck="false"
            class="tool-textarea flex-1 min-h-0 overflow-auto"
            placeholder="粘贴第一段文本 / JSON"
          ></textarea>
        </div>
        <div class="rounded-xl border border-surface-200 overflow-hidden bg-white flex flex-col">
          <div class="flex items-center justify-between px-3 py-2 bg-surface-50 border-b border-surface-100 shrink-0">
            <label class="tool-field-label" for="compare-b">对比文本 B</label>
            <span class="text-[11px] text-gray-400">支持粘贴任意文本或 JSON</span>
          </div>
          <textarea
            id="compare-b"
            v-model="compareB"
            spellcheck="false"
            class="tool-textarea flex-1 min-h-0 overflow-auto"
            placeholder="粘贴第二段文本 / JSON"
          ></textarea>
        </div>
      </div>

      <!-- 对比结果 -->
      <section v-if="diffResult" class="tool-card flex flex-col flex-1 min-h-0 overflow-hidden">
        <div class="tool-card-header shrink-0">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="tool-chip">对比方式：{{ diffResult.mode === 'json' ? 'JSON 结构化对比' : '文本逐行对比' }}</span>
            <span class="px-2 py-1 rounded-full bg-yellow-100 text-yellow-800 text-xs font-medium">不一致 {{ diffResult.summary.changed }}</span>
            <span class="px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs font-medium">新增 {{ diffResult.summary.added }}</span>
            <span class="px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs font-medium">多余 {{ diffResult.summary.removed }}</span>
            <span v-if="diffResult.note" class="text-gray-400">{{ diffResult.note }}</span>
          </div>
        </div>

        <div
          v-if="diffResult.summary.changed + diffResult.summary.added + diffResult.summary.removed === 0"
          class="m-4 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-700"
        >
          两段内容完全一致，没有差异。
        </div>

        <div v-else class="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0 overflow-hidden">
          <div class="border border-surface-200 rounded-xl overflow-hidden flex flex-col min-h-0">
            <div class="px-3 py-2 bg-surface-50 border-b border-surface-200 text-xs text-gray-500 shrink-0">
              原文 A · <span class="text-red-500">红色为 A 中多余 / 不一致</span>
            </div>
            <div class="flex-1 min-h-0 overflow-auto font-mono text-[12.5px] leading-6 py-1">
              <div v-for="(row, index) in diffResult.left" :key="`left-${index}`" class="flex min-w-max" :class="rowClass(row.type)">
                <span class="shrink-0 w-10 pr-2 text-right text-[11px] leading-6 text-gray-400 select-none border-r border-surface-200">
                  {{ row.no ?? '' }}
                </span>
                <span class="flex-1 px-3 whitespace-pre-wrap break-all">
                  <template v-for="(seg, segIndex) in row.segments" :key="segIndex">
                    <span :class="segmentClass(seg.type)">{{ seg.text || ' ' }}</span>
                  </template>
                </span>
              </div>
            </div>
          </div>

          <div class="border border-surface-200 rounded-xl overflow-hidden flex flex-col min-h-0">
            <div class="px-3 py-2 bg-surface-50 border-b border-surface-200 text-xs text-gray-500 shrink-0">
              对比文本 B · <span class="text-red-500">红色为 B 中新增 / 不一致</span>
            </div>
            <div class="flex-1 min-h-0 overflow-auto font-mono text-[12.5px] leading-6 py-1">
              <div v-for="(row, index) in diffResult.right" :key="`right-${index}`" class="flex min-w-max" :class="rowClass(row.type)">
                <span class="shrink-0 w-10 pr-2 text-right text-[11px] leading-6 text-gray-400 select-none border-r border-surface-200">
                  {{ row.no ?? '' }}
                </span>
                <span class="flex-1 px-3 whitespace-pre-wrap break-all">
                  <template v-for="(seg, segIndex) in row.segments" :key="segIndex">
                    <span :class="segmentClass(seg.type)">{{ seg.text || ' ' }}</span>
                  </template>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, onUnmounted, reactive, ref, watch } from 'vue'
import JsonTreeNode from './JsonTreeNode.vue'
import { copyText } from '../../utils/clipboard'
import {
  buildForcedFoldInfo,
  buildJsonTree,
  collectContainerPaths,
  detectEscapedJson,
  diffInputs,
  escapeJsonText,
  forceFormatJsonText,
  parseJsonText,
  unescapeJsonText,
} from '../../utils/jsonTool'

const showToast = inject('showToast', null)
const toast = (message, type = 'info') => {
  if (typeof showToast === 'function') showToast(message, type)
}

const EXAMPLE_JSON = JSON.stringify(
  {
    name: 'AI Cast Hub',
    version: '1.0.0',
    features: ['投屏', 'AI 对话', '消息', '工具箱'],
    tools: {
      json: { format: true, compare: true, escape: true },
      timestamp: { batch: true, units: ['s', 'ms'] },
      text: { split: ',', affix: ['前缀', '后缀'] },
      magnet: { stream: true, history: true },
    },
    active: true,
    remark: null,
  },
  null,
  2
)

const activeTab = ref('format')
/** 格式化结果最大化（隐藏输入栏，结果区占满，适配大屏查看） */
const resultMaximized = ref(false)
const rawInput = ref('')
/** 折叠的节点路径集合（reactive Set） */
const collapsed = reactive(new Set())
const operationMessage = ref(null)
const copied = ref(false)
let copiedTimer = null
let opMessageTimer = null

/** 强制格式化结果（仅在原内容非法且用户点击后存在） */
const forcedResult = ref(null)

const parsed = computed(() => parseJsonText(rawInput.value))
/** 转义 JSON 字符串自动识别（含合法 JSON 字符串字面量与裸露转义文本） */
const escapedParsed = computed(() => (rawInput.value.trim() ? detectEscapedJson(rawInput.value) : { ok: false }))
/** 当前生效的解析结果：优先展示自动去转义后的 JSON */
const activeParsed = computed(() => {
  if (escapedParsed.value.ok) {
    return {
      ok: true,
      value: escapedParsed.value.value,
      formatted: escapedParsed.value.formatted,
      fromEscaped: true,
    }
  }
  return parsed.value
})
const tree = computed(() => (activeParsed.value.ok ? buildJsonTree(activeParsed.value.value) : null))
const forcedView = computed(() => (activeParsed.value.ok ? null : forcedResult.value))

/** 强制格式化结果折叠信息与可见行 */
const collapsedForced = reactive(new Set())
const forcedLimit = ref(300)
const forcedFoldInfo = computed(() =>
  forcedView.value ? buildForcedFoldInfo(forcedView.value.lines) : []
)
const forcedRows = computed(() => {
  const info = forcedFoldInfo.value
  if (!info.length) return []
  const rows = []
  for (let i = 0; i < info.length; i += 1) {
    let hidden = false
    for (const start of collapsedForced) {
      const closeIndex = info[start]?.closeIndex ?? -1
      if (start < i && i <= closeIndex) {
        hidden = true
        break
      }
    }
    if (hidden) continue
    rows.push({
      index: i,
      info: info[i],
      collapsed: info[i].foldable && collapsedForced.has(i),
    })
  }
  return rows
})

function toggleForcedFold(index) {
  if (collapsedForced.has(index)) collapsedForced.delete(index)
  else collapsedForced.add(index)
}

const treeSummary = computed(() => {
  if (!activeParsed.value.ok) return ''
  const root = activeParsed.value.value
  if (root !== null && typeof root === 'object') {
    const isArray = Array.isArray(root)
    return `${isArray ? '数组' : '对象'} · ${isArray ? root.length : Object.keys(root).length} 项 · ${activeParsed.value.formatted.split('\n').length} 行`
  }
  return `基本类型（${root === null ? 'null' : typeof root}） · 1 行`
})

/** 语法错误附近的上下文片段与指示箭头 */
const errorContext = computed(() => {
  if (activeParsed.value.ok || !parsed.value.error) return null
  const match = /第\s*(\d+)\s*行第\s*(\d+)\s*列/.exec(parsed.value.error)
  if (!match) return null
  const lineNo = Number(match[1])
  const column = Number(match[2])
  const lines = rawInput.value.replace(/\r\n?/g, '\n').split('\n')
  const target = lines[lineNo - 1]
  if (target === undefined) return null
  const maxShow = 120
  const start = Math.max(0, Math.min(column - 1 - 40, Math.max(0, target.length - maxShow)))
  const slice = target.slice(start, start + maxShow)
  const caretOffset = Math.max(0, Math.min(slice.length, column - 1 - start))
  const prefix = start > 0 ? '…' : ''
  return {
    line: lineNo,
    column,
    excerpt: `${prefix}${slice}${start + maxShow < target.length ? '…' : ''}`,
    caret: `${' '.repeat(prefix.length + caretOffset)}^`,
  }
})

watch(rawInput, () => {
  forcedResult.value = null
  collapsedForced.clear()
  forcedLimit.value = 300
})

function forcedTokenClass(cls) {
  switch (cls) {
    case 'key':
      return 'text-sky-700'
    case 'string':
      return 'text-emerald-700'
    case 'number':
      return 'text-amber-600'
    case 'literal':
      return 'text-purple-600'
    case 'punct':
      return 'text-gray-500'
    default:
      return 'text-surface-900'
  }
}

function setOperationMessage(type, text) {
  operationMessage.value = { type, text }
  if (opMessageTimer) clearTimeout(opMessageTimer)
  // 所有操作提示（含「已折叠/展开全部节点」等成功提示）均为短暂浮层，绝不常驻遮挡按钮
  opMessageTimer = setTimeout(() => {
    opMessageTimer = null
    operationMessage.value = null
  }, type === 'error' ? 4000 : 2400)
}
onUnmounted(() => {
  if (opMessageTimer) { clearTimeout(opMessageTimer); opMessageTimer = null }
  if (copiedTimer) { clearTimeout(copiedTimer); copiedTimer = null }
  operationMessage.value = null
})

function togglePath(path) {
  if (collapsed.has(path)) collapsed.delete(path)
  else collapsed.add(path)
}

function expandAll() {
  if (forcedView.value) {
    collapsedForced.clear()
    setOperationMessage('success', '已展开全部节点', false)
    return
  }
  if (!tree.value) {
    setOperationMessage('error', '当前没有可展开的合法 JSON 内容')
    return
  }
  collapsed.clear()
  setOperationMessage('success', '已展开全部节点', false)
}

function collapseAll() {
  if (forcedView.value) {
    collapsedForced.clear()
    forcedFoldInfo.value.forEach((item, index) => {
      if (item.foldable && item.innerCount > 0) collapsedForced.add(index)
    })
    setOperationMessage('success', '已折叠全部节点', false)
    return
  }
  if (!tree.value) {
    setOperationMessage('error', '当前没有可折叠的合法 JSON 内容')
    return
  }
  const paths = collectContainerPaths(tree.value)
  collapsed.clear()
  paths.forEach((path) => collapsed.add(path))
  if (paths.length === 0) {
    setOperationMessage('success', '当前 JSON 没有可折叠的嵌套节点', false)
  } else {
    setOperationMessage('success', `已折叠全部 ${paths.length} 个节点`, false)
  }
}

function formatJson() {
  if (!activeParsed.value.ok) {
    setOperationMessage('error', activeParsed.value.error || '当前内容不是合法 JSON，无法格式化')
    toast?.('当前内容不是合法 JSON，无法格式化', 'error')
    return
  }
  const fromEscaped = escapedParsed.value.ok
  rawInput.value = activeParsed.value.formatted
  collapsed.clear()
  setOperationMessage('success', fromEscaped ? '已自动去转义并按 2 空格缩进格式化' : '已按 2 空格缩进格式化')
  toast?.('已格式化', 'success')
}

function compressJson() {
  if (!activeParsed.value.ok) {
    setOperationMessage('error', activeParsed.value.error || '当前内容不是合法 JSON，无法压缩')
    toast?.('当前内容不是合法 JSON，无法压缩', 'error')
    return
  }
  rawInput.value = JSON.stringify(activeParsed.value.value)
  collapsed.clear()
  setOperationMessage('success', '已压缩为单行 JSON')
  toast?.('已压缩', 'success')
}

function handleEscape() {
  if (!rawInput.value) {
    setOperationMessage('error', '请先在左侧输入需要转义的文本或 JSON')
    return
  }
  rawInput.value = escapeJsonText(rawInput.value)
  collapsed.clear()
  setOperationMessage('success', '已转义为 JSON 字符串字面量（可直接复制或再次反转义）')
  toast?.('已转义', 'success')
}

function handleUnescape() {
  if (!rawInput.value.trim()) {
    setOperationMessage('error', '请先在左侧输入需要反转义的内容')
    return
  }
  const result = unescapeJsonText(rawInput.value)
  if (!result.ok) {
    setOperationMessage('error', result.error)
    toast?.(result.error, 'error')
    return
  }
  rawInput.value = result.text
  collapsed.clear()
  setOperationMessage('success', '已反转义为原始文本')
  toast?.('已反转义', 'success')
}

function runForceFormat() {
  if (!rawInput.value.trim()) {
    setOperationMessage('error', '请先在左侧输入需要格式化的 JSON 文本')
    return
  }
  const res = forceFormatJsonText(rawInput.value)
  if (!res.ok) {
    setOperationMessage('error', res.error || '无法强制格式化当前内容')
    toast?.(res.error || '无法强制格式化当前内容', 'error')
    return
  }
  forcedResult.value = res
  collapsedForced.clear()
  const tail = res.issues.length ? `，发现 ${res.issues.length} 处可能的问题` : ''
  setOperationMessage('success', `已强制格式化${tail}，黄色底纹为自动补全的内容`, false)
  if (activeParsed.value.ok) toast?.('当前 JSON 本身合法，已生成强制格式化预览', 'info')
}

function adoptForced() {
  if (!forcedResult.value) return
  rawInput.value = forcedResult.value.text
  collapsed.clear()
  toast?.('已将强制格式化结果替换为输入', 'success')
}

async function copyForced() {
  if (!forcedResult.value) return
  try {
    await copyText(forcedResult.value.text)
    copied.value = true
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1600)
    toast?.('已复制强制格式化结果', 'success')
  } catch (err) {
    setOperationMessage('error', err.message || '复制失败')
    toast?.(err.message || '复制失败', 'error')
  }
}

async function copyFormatted() {
  if (!activeParsed.value.ok) {
    setOperationMessage('error', '当前内容不是合法 JSON，没有可复制的结果')
    toast?.('当前内容不是合法 JSON，无法复制', 'error')
    return
  }
  try {
    await copyText(activeParsed.value.formatted)
    copied.value = true
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1600)
    toast?.('已复制格式化后的 JSON', 'success')
  } catch (err) {
    setOperationMessage('error', err.message || '复制失败')
    toast?.(err.message || '复制失败', 'error')
  }
}

function loadExample() {
  rawInput.value = EXAMPLE_JSON
  collapsed.clear()
  operationMessage.value = null
}

function clearAll() {
  rawInput.value = ''
  collapsed.clear()
  collapsedForced.clear()
  operationMessage.value = null
  forcedResult.value = null
}

// ============================================================
// 对比
// ============================================================
const compareA = ref('')
const compareB = ref('')
const diffError = ref('')
const diffResult = ref(null)

function fillAFromInput() {
  if (!rawInput.value.trim()) {
    diffError.value = '「JSON 美化」页的输入为空，没有可填充的内容'
    return
  }
  compareA.value = rawInput.value
  diffError.value = ''
}

function swapCompare() {
  const temp = compareA.value
  compareA.value = compareB.value
  compareB.value = temp
  diffResult.value = null
  diffError.value = ''
}

function clearCompare() {
  compareA.value = ''
  compareB.value = ''
  diffResult.value = null
  diffError.value = ''
}

function runCompare() {
  const result = diffInputs(compareA.value, compareB.value)
  if (result.error) {
    diffError.value = result.error
    diffResult.value = null
    toast?.(result.error, 'error')
    return
  }
  diffError.value = ''
  diffResult.value = result
}

function rowClass(type) {
  if (type === 'changed') return 'bg-yellow-50'
  if (type === 'added' || type === 'removed') return 'bg-red-50'
  if (type === 'empty') return 'bg-surface-50'
  return ''
}

function segmentClass(type) {
  if (type === 'changed') return 'bg-yellow-200 text-yellow-900 rounded-[2px]'
  if (type === 'added' || type === 'removed') return 'bg-red-200 text-red-800 rounded-[2px]'
  return ''
}
</script>

<style scoped src="./tools-ui.css"></style>

<style scoped>
/* 顶部工具条轻量紧凑：压缩内边距与按钮尺寸，把纵向空间留给编辑器 */
.json-toolbar {
  padding: 6px 10px;
}
.json-toolbar .tool-btn {
  padding: 3px 9px;
  font-size: 11px;
  line-height: 1.5;
}
</style>
