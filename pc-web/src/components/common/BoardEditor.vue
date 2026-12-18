<template>
  <Teleport to="body">
    <Transition name="board-fade">
      <div
        v-if="open"
        class="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-0 sm:p-6"
        data-board-editor
        @keydown="onDialogKeydown"
        @click.self="$emit('close')"
      >
        <div class="w-full h-full sm:h-[88vh] sm:max-w-5xl flex flex-col bg-white sm:rounded-2xl shadow-2xl overflow-hidden">
          <!-- 顶栏 -->
          <div class="flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-surface-200 bg-white shrink-0">
            <div class="flex items-center gap-1 p-0.5 rounded-xl bg-surface-100" role="tablist" data-board-type-tabs>
              <button
                v-for="t in BOARD_TYPES"
                :key="t.id"
                type="button"
                role="tab"
                class="px-3 py-1.5 rounded-[10px] text-xs transition-colors"
                :class="local.type === t.id ? 'bg-white text-primary-700 font-medium shadow-sm' : 'text-gray-600 hover:text-gray-900'"
                :data-board-type="t.id"
                @click="setType(t.id)"
              >{{ t.label }}</button>
            </div>

            <div class="ml-auto flex items-center gap-1.5">
              <button type="button" class="board-tool-btn" title="下载 PNG 图片" data-board-export @click="exportPng">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M4.5 19.5h15" /></svg>
                <span class="hidden sm:inline">导出图片</span>
              </button>
              <button type="button" class="board-tool-btn" data-board-cancel @click="$emit('close')">取消</button>
              <button type="button" class="board-tool-btn board-tool-primary" data-board-apply @click="apply">
                {{ isEdit ? '保存画板' : '插入画板' }}
              </button>
            </div>
          </div>

          <!-- 节点工具 -->
          <div class="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-surface-100 bg-surface-50 shrink-0" data-board-toolbar>
            <button type="button" class="board-tool-btn" :disabled="!selectedId" title="为选中节点添加子节点（Tab）" data-board-add-child @click="addChild">＋ 子节点</button>
            <button type="button" class="board-tool-btn" :disabled="!selectedId || selectedId === rootId" title="添加同级节点（Enter）" data-board-add-sibling @click="addSibling">＋ 同级</button>
            <button type="button" class="board-tool-btn board-tool-danger" :disabled="!selectedId" title="删除选中节点及其子节点（Delete）" data-board-delete @click="deleteSelected">删除</button>

            <span class="board-tool-sep"></span>

            <label class="flex items-center gap-2 flex-1 basis-64 min-w-0">
              <span class="text-xs text-gray-500 whitespace-nowrap">节点文字</span>
              <input
                ref="labelInput"
                :value="selected?.label || ''"
                :disabled="!selected"
                maxlength="60"
                class="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-surface-200 bg-white text-sm text-gray-800 outline-none focus:border-primary-500 disabled:bg-surface-100 disabled:text-gray-400"
                data-board-label
                @input="onLabelInput"
                @keydown.stop.enter.prevent="addSibling"
              />
            </label>

            <span class="basis-full text-[11px] text-gray-400 order-last">单击选中 · 双击改文字 · 拖动节点到另一节点上可调整层级</span>

            <select
              v-if="local.type === 'flow' && selected"
              :value="selected.kind"
              class="h-8 px-2 rounded-lg border border-surface-200 bg-white text-xs text-gray-700 outline-none focus:border-primary-500"
              title="节点形状"
              aria-label="节点形状"
              data-board-kind
              @change="setKind($event.target.value)"
            >
              <option v-for="k in FLOW_KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
            </select>
          </div>

          <!-- 画布 -->
          <div
            class="flex-1 min-h-0 overflow-auto bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:20px_20px] board-canvas-wrap"
            data-board-canvas
          >
            <div
              v-if="local.nodes.length"
              class="board-canvas min-w-full w-max p-3"
              v-html="svg"
              @click="onCanvasClick"
              @dblclick="onCanvasDblclick"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
              @pointerup="onPointerUp"
              @pointercancel="onPointerUp"
            ></div>
            <div v-else class="h-full flex flex-col items-center justify-center gap-3 text-gray-400 text-sm">
              <span class="text-4xl">🗺️</span>
              <p>画板是空的</p>
              <button type="button" class="board-tool-btn board-tool-primary" data-board-add-root @click="addRoot">添加根节点</button>
            </div>
            <div
              v-if="drag.active"
              class="fixed z-[96] px-2 py-1 rounded-lg bg-surface-900 text-white text-[11px] pointer-events-none"
              :style="{ left: drag.x + 12 + 'px', top: drag.y + 12 + 'px' }"
            >松开即可挂到目标节点下</div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import {
  BOARD_TYPES, FLOW_KINDS, addBoardNode, boardParent, boardSvg, createBoard,
  removeBoardNode, reparentBoardNode, setBoardType, boardToPngBlob,
} from '../../utils/board'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 初始画板数据；为空时按 type 新建 */
  board: { type: Object, default: null },
  /** 编辑已有画板时按钮文案为「保存」 */
  isEdit: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'apply'])

/** 本地草稿：确认前不影响文档 */
const local = reactive({ v: 1, type: 'mind', nodes: [], edges: [] })
const selectedId = ref('')
const labelInput = ref(null)

function reset() {
  const source = props.board && Array.isArray(props.board.nodes) && props.board.nodes.length
    ? props.board
    : createBoard('mind')
  local.type = source.type === 'flow' ? 'flow' : 'mind'
  local.nodes = source.nodes.map((n) => ({ ...n }))
  local.edges = source.edges.map((e) => ({ ...e }))
  selectedId.value = local.nodes[0]?.id || ''
}
watch(() => [props.open, props.board], () => { if (props.open) reset() }, { immediate: true })

const selected = computed(() => local.nodes.find((n) => String(n.id) === String(selectedId.value)) || null)
const rootId = computed(() => local.nodes.find((n) => !boardParent(local, n.id))?.id || '')
const svg = computed(() => boardSvg(local, { selectedId: selectedId.value, markerId: 'editor' }))

function select(id) {
  selectedId.value = String(id || '')
}
function setType(type) {
  setBoardType(local, type)
}
function onLabelInput(event) {
  if (selected.value) selected.value.label = event.target.value
}
function setKind(kind) {
  if (selected.value) selected.value.kind = kind
}

function addChild() {
  const parent = selectedId.value || rootId.value
  if (!parent) {
    addRoot()
    return
  }
  select(addBoardNode(local, parent))
  focusLabel()
}
function addSibling() {
  const parent = selectedId.value ? boardParent(local, selectedId.value) : null
  if (!parent) {
    addChild()
    return
  }
  select(addBoardNode(local, parent))
  focusLabel()
}
function addRoot() {
  const fresh = createBoard(local.type, '中心主题')
  local.nodes = fresh.nodes.slice(0, 1)
  local.edges = []
  select(local.nodes[0].id)
  focusLabel()
}
function deleteSelected() {
  if (!selectedId.value) return
  const next = removeBoardNode(local, selectedId.value)
  select(next || '')
}
function focusLabel() {
  nextTick(() => {
    labelInput.value?.focus()
    labelInput.value?.select()
  })
}

/* ---------------- 画布交互 ---------------- */

const nodeFromEvent = (event) => event.target?.closest?.('[data-node-id]')?.getAttribute('data-node-id') || ''
function onCanvasClick(event) {
  const id = nodeFromEvent(event)
  if (id && !drag.moved) select(id)
}
function onCanvasDblclick(event) {
  const id = nodeFromEvent(event)
  if (!id) return
  select(id)
  focusLabel()
}

/** 拖动节点到另一节点上：调整层级（移动过程中原位置保持高亮） */
const drag = reactive({ id: '', startX: 0, startY: 0, x: 0, y: 0, active: false, moved: false })
function onPointerDown(event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const id = nodeFromEvent(event)
  if (!id) return
  drag.id = id
  drag.startX = event.clientX
  drag.startY = event.clientY
  drag.x = event.clientX
  drag.y = event.clientY
  drag.active = false
  drag.moved = false
}
function onPointerMove(event) {
  if (!drag.id) return
  drag.x = event.clientX
  drag.y = event.clientY
  if (!drag.active && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 8) {
    drag.active = true
    drag.moved = true
    select(drag.id)
    try { event.target.setPointerCapture?.(event.pointerId) } catch (_) {}
  }
  if (drag.active) event.preventDefault()
}
function onPointerUp() {
  if (drag.active) {
    const under = document.elementFromPoint(drag.x, drag.y)
    const target = under?.closest?.('[data-node-id]')?.getAttribute('data-node-id') || ''
    if (target && target !== drag.id && !reparentBoardNode(local, drag.id, target)) {
      // 目标是自己的后代或自身：保持原结构
    }
  }
  // 拖动结束后的 click 不再改变选中
  if (drag.moved) setTimeout(() => { drag.moved = false }, 0)
  drag.id = ''
  drag.active = false
}

/** 键盘：Tab 加子节点、Enter 加同级、Delete 删除（输入框内仅 Enter 生效） */
function onDialogKeydown(event) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
    return
  }
  if (event.key === 'Tab' && !event.isComposing) {
    event.preventDefault()
    addChild()
  } else if (event.key === 'Delete' || event.key === 'Backspace' && event.target?.tagName !== 'INPUT') {
    if (event.target?.tagName === 'INPUT') return
    event.preventDefault()
    deleteSelected()
  }
}

async function exportPng() {
  try {
    const blob = await boardToPngBlob(local, 2)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(local.nodes[0]?.label || '画板').replace(/[\\/:*?"<>|]/g, '_')}.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  } catch (_) {
    /* 导出失败时静默 */
  }
}

function apply() {
  if (!local.nodes.length) {
    emit('close')
    return
  }
  emit('apply', JSON.parse(JSON.stringify(local)))
}
</script>

<style scoped>
.board-tool-btn {
  @apply inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-surface-200 bg-white text-xs text-gray-700 hover:bg-surface-50 hover:border-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white whitespace-nowrap;
}
.board-tool-primary {
  @apply bg-primary-600 border-primary-600 text-white hover:bg-primary-700 hover:border-primary-700;
}
.board-tool-danger {
  @apply text-red-500 hover:bg-red-50 hover:border-red-200;
}
.board-tool-sep {
  @apply inline-block w-px h-5 bg-surface-200;
}
.board-canvas :deep(.board-node) {
  cursor: grab;
  touch-action: none;
}
.board-canvas :deep(.board-node.is-selected) {
  cursor: grabbing;
}
.board-fade-enter-active,
.board-fade-leave-active {
  transition: opacity 0.18s ease;
}
.board-fade-enter-from,
.board-fade-leave-to {
  opacity: 0;
}
</style>
