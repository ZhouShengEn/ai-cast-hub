<template>
  <aside
    class="relative bg-white border-r border-gray-200 flex flex-col shrink-0 h-full"
    :style="{ width: mobile ? '100%' : width + 'px' }"
    :class="resizing ? 'select-none' : ''"
    data-conv-panel
    :data-conv-width="width"
  >
    <!-- 顶部新建按钮 + 收起对话列表 -->
    <div class="p-3 border-b border-gray-100 flex items-center gap-2">
      <button
        class="flex-1 min-w-0 py-2 px-4 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm font-medium"
        data-create-conversation
        @click="$emit('create')"
      >
        ✨ 新建对话
      </button>
      <button
        type="button"
        class="shrink-0 w-9 h-9 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-primary-600 transition-colors"
        title="收起对话列表"
        aria-label="收起对话列表"
        data-toggle-conversations
        @click="$emit('collapse')"
      >◂</button>
    </div>

    <!-- 对话列表 -->
    <div class="flex-1 overflow-y-auto">
      <div v-if="conversations.length === 0" class="p-6 text-center text-gray-400 text-sm">
        <p class="mb-1">暂无对话</p>
        <p class="text-xs">点击上方按钮开始</p>
      </div>

      <ul class="py-1">
        <li
          v-for="conv in conversations"
          :key="conv.id"
          class="group relative cursor-pointer border-l-2 transition-colors"
          :class="[String(conv.id) === String(activeId)
            ? 'bg-primary-50 border-l-primary-600'
            : 'border-l-transparent hover:bg-surface-50', { 'is-query-hit': highlightId && String(conv.id) === String(highlightId), 'is-dragging': String(dragId) === String(conv.id), 'is-drop-target': String(dropId) === String(conv.id), 'is-primary-conv': isPrimary(conv) }]"
          :data-conversation-item="conv.id"
          :data-primary="isPrimary(conv) ? '1' : '0'"
          @pointerdown="onDragStart($event, conv)"
          @click="suppressClick || editingId === conv.id ? null : $emit('select', conv.id)"
        >
          <div class="px-4 py-3 pr-14">
            <!-- 标题：双击或点击 ✎ 进入内联编辑 -->
            <template v-if="editingId === conv.id">
              <input
                ref="renameInput"
                v-model="draftTitle"
                maxlength="60"
                class="w-full px-1.5 py-0.5 text-sm font-medium text-gray-800 border border-primary-400 rounded outline-none bg-white"
                data-conv-rename-input
                @click.stop
                @keydown.enter.prevent="commitRename(conv)"
                @keydown.esc.prevent="cancelRename"
                @blur="commitRename(conv)"
              />
            </template>
            <p v-else class="text-sm font-medium text-gray-800 truncate" :title="conv.title || '新对话'" @dblclick.stop="startRename(conv)">
              {{ conv.title || '新对话' }}
              <span
                v-if="conv.isPrimary || conv.is_primary"
                class="ml-1.5 text-[10px] font-normal px-1.5 py-0.5 rounded-full bg-surface-100 text-gray-500"
              >主对话</span>
            </p>
            <p class="text-xs text-gray-400 mt-0.5">{{ formatTime(conv.updatedAt || conv.createdAt || conv.updated_at || conv.created_at) }}</p>
          </div>

          <!-- 悬停操作：重命名 / 删除 -->
          <div
            v-if="editingId !== conv.id"
            class="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <button
              type="button"
              class="w-6 h-6 rounded flex items-center justify-center text-gray-500 hover:bg-primary-50 hover:text-primary-600"
              title="修改对话标题"
              :data-rename-conv="conv.id"
              @click.stop="startRename(conv)"
            >✎</button>
            <button
              v-if="!(conv.isPrimary || conv.is_primary)"
              type="button"
              class="w-6 h-6 rounded flex items-center justify-center text-red-500 hover:bg-red-50"
              title="删除对话"
              :data-delete-conv="conv.id"
              @click.stop="showDeleteConfirm(conv)"
            >🗑</button>
          </div>
        </li>
      </ul>
    </div>

    <!-- 拖拽改宽手柄 -->
    <div
      class="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-primary-400/60 transition-colors"
      :class="resizing ? 'bg-primary-500/70' : ''"
      title="拖动调整对话列表宽度"
      data-resize-conv-list
      @mousedown.stop.prevent="startResize"
      @dblclick.stop="width = DEFAULT_WIDTH"
    ></div>

    <!-- 删除确认弹窗 -->
    <Teleport to="body">
      <div
        v-if="deleteTarget"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
        @click.self="deleteTarget = null"
      >
        <div class="bg-white rounded-xl shadow-xl p-6 w-80">
          <h3 class="text-lg font-semibold mb-2">确认删除</h3>
          <p class="text-sm text-gray-500 mb-4">
            确定要删除对话「{{ deleteTarget.title || '新对话' }}」吗？此操作不可撤销。
          </p>
          <div class="flex justify-end gap-3">
            <button
              class="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50"
              @click="deleteTarget = null"
            >
              取消
            </button>
            <button
              class="px-4 py-2 text-sm rounded-lg bg-red-500 text-white hover:bg-red-600"
              data-confirm-delete-conv
              @click="confirmDelete"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </aside>
</template>

<script setup>
import { nextTick, onUnmounted, ref } from 'vue'

const props = defineProps({
  /** 手机等窄屏：列表占满整行（与聊天区二选一显示） */
  mobile: { type: Boolean, default: false },
  /** 对话列表 */
  conversations: { type: Array, default: () => [] },
  /** 当前选中对话 ID */
  activeId: { type: String, default: null },
  /** 从全局搜索跳转时的定位高亮对话 ID */
  highlightId: { type: String, default: null },
})

const emit = defineEmits(['create', 'select', 'delete', 'rename', 'collapse', 'reorder'])

/** 拖拽调整会话位置（主对话固定首位、不参与拖拽） */
const dragId = ref(null)
const dropId = ref(null)
const suppressClick = ref(false)
let convDrag = null
let suppressTimer = 0
const isPrimary = (conv) => !!(conv?.isPrimary || conv?.is_primary)

function cleanupDrag() {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  convDrag = null
  clearTimeout(suppressTimer)
}
function onDragStart(event, conv) {
  if (isPrimary(conv) || event.button !== 0 || editingId.value === conv.id) return
  if (event.target?.closest?.('button, input')) return
  convDrag = { id: String(conv.id), sx: event.clientX, sy: event.clientY, active: false }
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd)
}
function onDragMove(event) {
  if (!convDrag) return
  if (!convDrag.active) {
    if (Math.hypot(event.clientX - convDrag.sx, event.clientY - convDrag.sy) < 5) return
    convDrag.active = true
    dragId.value = convDrag.id
    suppressClick.value = true
  }
  const el = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-conversation-item]')
  const overId = el?.getAttribute('data-conversation-item')
  dropId.value = overId || null
  if (!overId || overId === convDrag.id) return
  const target = props.conversations.find((c) => String(c.id) === String(overId))
  if (!target || isPrimary(target)) return
  const ids = props.conversations.map((c) => String(c.id))
  const from = ids.indexOf(convDrag.id)
  const to = ids.indexOf(String(overId))
  if (from < 0 || to < 0 || from === to) return
  const [moved] = ids.splice(from, 1)
  ids.splice(to, 0, moved)
  emit('reorder', ids)
}
function onDragEnd() {
  cleanupDrag()
  dragId.value = null
  dropId.value = null
  if (suppressClick.value) suppressTimer = setTimeout(() => { suppressClick.value = false }, 160)
}

const DEFAULT_WIDTH = 280
const width = ref(DEFAULT_WIDTH)
const resizing = ref(false)
let startX = 0
let startWidth = DEFAULT_WIDTH

/** 拖拽调整对话列表宽度 */
function startResize(event) {
  resizing.value = true
  startX = event.clientX
  startWidth = width.value
  window.addEventListener('mousemove', onResizeMove)
  window.addEventListener('mouseup', stopResize)
}
function onResizeMove(event) {
  const next = startWidth + (event.clientX - startX)
  width.value = Math.round(Math.max(200, Math.min(480, next)))
}
function stopResize() {
  resizing.value = false
  window.removeEventListener('mousemove', onResizeMove)
  window.removeEventListener('mouseup', stopResize)
}
onUnmounted(() => { stopResize(); cleanupDrag() })

/** 朝内联编辑对话标题 */
const editingId = ref(null)
const draftTitle = ref('')
const renameInput = ref(null)

function startRename(conv) {
  editingId.value = conv.id
  draftTitle.value = conv.title || ''
  nextTick(() => {
    const el = Array.isArray(renameInput.value) ? renameInput.value[0] : renameInput.value
    el?.focus?.()
    el?.select?.()
  })
}
function cancelRename() {
  editingId.value = null
  draftTitle.value = ''
}
function commitRename(conv) {
  if (String(editingId.value) !== String(conv.id)) return
  const name = draftTitle.value.replace(/\s+/g, ' ').trim().slice(0, 60)
  editingId.value = null
  draftTitle.value = ''
  if (!name || name === (conv.title || '')) return
  emit('rename', conv.id, name)
}

/** 待删除的对话 */
const deleteTarget = ref(null)

/** 显示删除确认弹窗 */
function showDeleteConfirm(conv) {
  deleteTarget.value = conv
}

/** 确认删除并发送事件 */
function confirmDelete() {
  if (deleteTarget.value) {
    emit('delete', deleteTarget.value.id)
    deleteTarget.value = null
  }
}

/** 格式化相对时间 */
function formatTime(dateStr) {
  if (!dateStr) return ''
  const now = Date.now()
  const diff = now - new Date(dateStr).getTime()
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (seconds < 60) return '刚刚'
  if (minutes < 60) return `${minutes}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days === 1) return '昨天'
  if (days < 7) return `${days}天前`
  return new Date(dateStr).toLocaleDateString('zh-CN')
}
</script>

<style scoped>
[data-conversation-item] { user-select: none; touch-action: manipulation; }
[data-conversation-item].is-primary-conv { cursor: default; }
[data-conversation-item].is-dragging { opacity: .55; box-shadow: inset 0 0 0 1px #3b82f6; z-index: 2; }
[data-conversation-item].is-drop-target { box-shadow: inset 0 2px 0 #3b82f6; }
</style>
