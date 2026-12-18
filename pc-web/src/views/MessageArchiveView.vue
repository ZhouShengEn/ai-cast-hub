<template>
  <div class="p-3 md:p-4 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
    <!-- 头部：仅保留标题，操作入口已迁入各面板 -->
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <h1 class="text-lg font-semibold text-surface-900">消息留存</h1>
      <span class="text-[11px] text-gray-400">文字与文件保存在服务端，刷新不丢失</span>
    </div>

    <div ref="columnsEl" class="flex flex-col lg:flex-row gap-2 flex-1 min-h-0 overflow-hidden" :class="resizing ? 'select-none' : ''">
      <!-- 会话列表：折叠后的窄条 -->
      <aside
        v-if="convCollapsed"
        class="w-full lg:w-9 shrink-0 rounded-2xl border border-surface-200 bg-white flex lg:flex-col items-center justify-center gap-1 py-2 cursor-pointer hover:bg-surface-50"
        title="展开会话列表"
        data-expand-conv
        @click="convCollapsed = false"
      >
        <span class="text-xs text-gray-500">▸</span>
        <span class="text-[11px] text-gray-500 lg:[writing-mode:vertical-rl]">会话列表</span>
      </aside>

      <!-- 左侧会话列表 -->
      <aside
        v-else
        class="w-full lg:w-[var(--conv-w)] shrink-0 min-w-0 rounded-2xl border border-surface-200 bg-white flex flex-col overflow-hidden"
        :style="{ '--conv-w': convWidth + 'px' }"
        data-conv-panel
      >
        <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <span class="text-sm font-semibold text-surface-900">会话列表</span>
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-gray-400">{{ conversations.length }} 个会话</span>
            <button
              type="button"
              class="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-surface-100 hover:text-gray-700"
              title="收起会话列表"
              data-collapse-conv
              @click="convCollapsed = true"
            >◂</button>
          </div>
        </div>

        <!-- 新建会话入口（迁移至会话列表区域） -->
        <div class="px-2 pt-2 shrink-0">
          <button
            type="button"
            class="w-full py-1.5 px-2 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-colors"
            data-new-conversation
            @click="createConversation"
          >＋ 新建会话</button>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1" data-archive-conv-list>
          <div
            v-for="conv in conversations"
            :key="conv.id"
            class="group flex items-center gap-1 px-2 py-2 rounded-lg cursor-pointer transition-colors"
            :class="String(conv.id) === String(activeId) ? 'bg-primary-50 ring-1 ring-primary-500' : 'hover:bg-surface-50'"
            :data-conversation-id="conv.id"
            @click="editingConvId === conv.id ? null : openConversation(conv.id)"
          >
            <div class="flex-1 min-w-0">
              <template v-if="editingConvId === conv.id">
                <input
                  ref="convInputEl"
                  v-model="convTitleDraft"
                  maxlength="80"
                  class="w-full px-1.5 py-0.5 text-sm text-gray-800 border border-primary-400 rounded outline-none bg-white"
                  data-archive-conv-input
                  @click.stop
                  @keydown.enter.prevent="submitConvRename(conv)"
                  @keydown.esc.prevent="cancelConvRename"
                  @blur="submitConvRename(conv)"
                />
              </template>
              <template v-else>
                <div class="text-sm text-gray-800 truncate" :title="conv.title" @dblclick.stop="startConvRename(conv)">{{ conv.title }}</div>
                <div class="text-[10px] text-gray-400">{{ formatTime(conv.updatedAt) }}</div>
              </template>
            </div>
            <div v-if="editingConvId !== conv.id" class="shrink-0 hidden group-hover:flex items-center gap-0.5">
              <button
                type="button"
                class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-primary-50"
                :data-rename-archive-conv="conv.id"
                title="编辑会话名称"
                @click.stop="startConvRename(conv)"
              >✎</button>
              <button
                type="button"
                class="w-6 h-6 rounded text-gray-400 hover:text-red-500 hover:bg-red-50"
                :data-delete-conversation="conv.id"
                title="删除会话"
                @click.stop="removeConversation(conv.id)"
              >✕</button>
            </div>
          </div>
          <div v-if="!conversations.length" class="p-6 text-center text-xs text-gray-400">暂无会话，点击上方「新建会话」开始</div>
        </div>
      </aside>

      <div
        v-if="activeId && !convCollapsed"
        class="hidden lg:block w-2 shrink-0 cursor-col-resize rounded-full bg-surface-100 hover:bg-primary-500"
        data-resize-conv
        @mousedown="startResize('conv', $event)"
      ></div>

      <!-- 中间消息区 -->
      <section class="flex-1 min-w-0 flex flex-col rounded-2xl border border-surface-200 bg-white overflow-hidden">
        <div class="px-4 py-2.5 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <h2 class="font-semibold text-surface-900 truncate">{{ activeConversation?.title || '消息对话' }}</h2>
          <span class="text-[11px] text-gray-400 truncate">{{ activeId ? `共 ${messages.length} 条消息` : '' }}</span>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto p-4 space-y-3" data-archive-message-list>
          <div v-if="!messages.length" class="h-full flex flex-col items-center justify-center text-gray-400 gap-1">
            <span class="text-3xl">💬</span>
            <p class="text-sm">暂无消息，输入内容或上传文件开始</p>
          </div>
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="flex justify-end"
            :data-message-id="msg.id"
            @contextmenu.prevent="openMenu($event, msg)"
          >
            <div class="max-w-[80%] min-w-0">
              <div class="px-3 py-2 rounded-2xl rounded-br-md bg-primary-600 text-white text-sm break-words">
                <template v-if="editingId === msg.id">
                  <textarea
                    v-model="editDraft"
                    class="w-64 max-w-full h-20 p-2 rounded-lg text-gray-900 text-sm outline-none"
                    data-edit-input
                    @keydown.ctrl.enter="submitEdit"
                  ></textarea>
                  <div class="flex justify-end gap-2 mt-1">
                    <button type="button" class="text-xs px-2 py-1 rounded bg-white/20" @click="editingId = null">取消</button>
                    <button type="button" class="text-xs px-2 py-1 rounded bg-white text-primary-700" data-confirm-edit @click="submitEdit">保存</button>
                  </div>
                </template>
                <template v-else-if="msg.type === 'file'">
                  <!-- 图片消息：传输成功后直接预览，点击唤起放大弹窗 -->
                  <div v-if="isMsgImage(msg) && !msg.fileCleared" class="space-y-1.5" data-archive-image-message>
                    <img
                      v-if="previewUrls[msg.fileId]"
                      :src="previewUrls[msg.fileId]"
                      :alt="msgFileName(msg)"
                      class="block max-h-64 max-w-full rounded-xl cursor-zoom-in bg-black/10"
                      data-archive-image-preview
                      @click.stop="openImagePreview(msg)"
                    />
                    <div
                      v-else
                      class="w-48 h-28 rounded-xl bg-white/15 flex items-center justify-center text-[11px] text-white/75"
                      data-archive-image-loading
                    >图片加载中…</div>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <FileTypeIcon :name="msgFileName(msg)" :mime-type="msgFileMime(msg)" size="sm" />
                      <span class="truncate text-xs text-white/90" :title="msgFileName(msg)">{{ msgFileName(msg) }}</span>
                      <span class="text-[10px] text-white/70 shrink-0">{{ formatSize(msgFileSize(msg)) }}</span>
                      <button
                        type="button"
                        class="text-[10px] px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/30 shrink-0"
                        :data-download-file="msg.fileId"
                        @click.stop="download(msg.fileId)"
                      >下载</button>
                    </div>
                  </div>
                  <button
                    v-else
                    type="button"
                    class="flex items-center gap-2 text-left disabled:cursor-default"
                    :disabled="msg.fileCleared"
                    :data-download-file="msg.fileId"
                    @click="download(msg.fileId)"
                  >
                    <FileTypeIcon :name="msgFileName(msg)" :mime-type="msgFileMime(msg)" size="sm" />
                    <span class="truncate">{{ msgFileName(msg) }}</span>
                    <span class="text-[10px] text-white/70 shrink-0">{{ formatSize(msgFileSize(msg)) }}</span>
                  </button>
                </template>
                <div v-else class="whitespace-pre-wrap">{{ msg.content }}</div>
              </div>
              <p v-if="msg.type === 'file' && msg.fileCleared" class="text-[10px] text-gray-400 mt-0.5 text-right" data-msg-file-cleared>已清除</p>
              <p class="text-[10px] text-gray-400 mt-1 text-right">
                <span v-if="msg.editedAt" class="mr-1.5 text-amber-600" data-msg-edited>【已编辑】{{ formatTime(msg.editedAt) }}</span>
                <span>{{ formatTime(msg.createdAt) }}</span>
              </p>
            </div>
          </div>

          <!-- 上传中的文件：从选择/粘贴/上传开始即实时展示进度 -->
          <div
            v-for="task in visibleUploadTasks"
            :key="task.tempId"
            class="flex justify-end"
            data-upload-message
            :data-upload-percent="task.percent"
          >
            <div class="max-w-[80%] min-w-[230px]">
              <div class="px-3 py-2 rounded-2xl rounded-br-md bg-primary-600 text-white text-sm">
                <div v-if="task.previewUrl" class="mb-1.5">
                  <img :src="task.previewUrl" :alt="task.name" class="max-h-40 max-w-full rounded-lg opacity-85" />
                </div>
                <div class="flex items-center gap-2">
                  <FileTypeIcon :name="task.name" :mime-type="task.mimeType" size="sm" />
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-xs" :title="task.name">{{ task.name }}</div>
                    <div class="text-[10px] text-white/70">{{ formatSize(task.loaded) }} / {{ formatSize(task.total) }}</div>
                  </div>
                  <span class="text-[11px] font-semibold shrink-0 tabular-nums" data-upload-percent-text>{{ task.percent }}%</span>
                </div>
                <div class="mt-1.5 h-1.5 w-full rounded-full bg-white/25 overflow-hidden" role="progressbar" :aria-valuenow="task.percent" aria-valuemin="0" aria-valuemax="100">
                  <div class="h-full rounded-full bg-white transition-[width] duration-150" :style="{ width: task.percent + '%' }"></div>
                </div>
                <div class="mt-1 text-[10px] text-white/75">{{ task.percent >= 100 ? '上传完成，正在写入会话…' : '正在上传…' }}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- 输入区 -->
        <div class="border-t border-surface-100 p-3 shrink-0" v-if="activeId">
          <!-- 粘贴/待发送附件预览 -->
          <div v-if="pendingFiles.length" class="mb-2 flex flex-wrap gap-2" data-pending-files>
            <div
              v-for="pf in pendingFiles"
              :key="pf.id"
              class="relative flex items-center gap-2 max-w-[230px] pl-1.5 pr-6 py-1.5 rounded-xl border border-surface-200 bg-surface-50"
              data-pending-file
            >
              <img v-if="pf.previewUrl" :src="pf.previewUrl" class="w-8 h-8 rounded-md object-cover shrink-0 bg-white" alt="" />
              <FileTypeIcon v-else :name="pf.file.name" :mime-type="pf.file.type" size="sm" />
              <div class="min-w-0">
                <div class="text-[11px] text-gray-800 truncate" :title="pf.file.name">{{ pf.file.name }}</div>
                <div class="text-[10px] text-gray-400">{{ formatSize(pf.file.size) }}</div>
              </div>
              <button
                type="button"
                class="absolute top-1 right-1 w-4 h-4 rounded-full bg-gray-200 text-gray-600 text-[10px] leading-none hover:bg-red-100 hover:text-red-500"
                title="移除"
                data-pending-remove
                @click="removePendingFile(pf.id)"
              >×</button>
            </div>
          </div>
          <div class="flex items-end gap-2">
            <textarea
              v-model="draft"
              rows="2"
              class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-surface-200 text-sm outline-none focus:border-primary-500 resize-none"
              placeholder="输入消息，可粘贴图片/文件，Ctrl/⌘ + Enter 发送"
              data-archive-input
              @keydown.ctrl.enter.prevent="sendAll"
              @keydown.meta.enter.prevent="sendAll"
            ></textarea>
            <input ref="fileInputEl" type="file" multiple class="hidden" data-archive-file-input @change="uploadFile" />
            <button type="button" class="tool-btn !px-3 shrink-0" title="上传文件（支持多选）" data-upload-trigger @click="fileInputEl?.click()">📎</button>
            <button
              type="button"
              class="tool-btn-sm-primary shrink-0"
              :disabled="sending || (!draft.trim() && !pendingFiles.length)"
              data-archive-send
              @click="sendAll"
            >
              {{ sending ? '发送中…' : '发送' }}
            </button>
          </div>
          <p v-if="status.text" class="mt-1 text-[11px]" :class="status.error ? 'text-red-500' : 'text-emerald-600'">{{ status.text }}</p>
        </div>
      </section>

      <!-- 文件列表：折叠后的窄条 -->
      <aside
        v-if="activeId && filesCollapsed"
        class="w-full lg:w-9 shrink-0 rounded-2xl border border-surface-200 bg-white flex lg:flex-col items-center justify-center gap-1 py-2 cursor-pointer hover:bg-surface-50"
        title="展开文件列表"
        data-expand-files
        @click="filesCollapsed = false"
      >
        <span class="text-xs text-gray-500">◂</span>
        <span class="text-[11px] text-gray-500 lg:[writing-mode:vertical-rl]">文件列表</span>
      </aside>

      <div
        v-if="activeId && !filesCollapsed"
        class="hidden lg:block w-2 shrink-0 cursor-col-resize rounded-full bg-surface-100 hover:bg-primary-500"
        data-resize-files
        @mousedown="startResize('files', $event)"
      ></div>

      <!-- 右侧文件列表（仅当前选中会话关联文件） -->
      <aside
        v-if="activeId && !filesCollapsed"
        class="w-full lg:w-[var(--file-w)] shrink-0 min-w-0 rounded-2xl border border-surface-200 bg-white flex flex-col overflow-hidden"
        :style="{ '--file-w': fileWidth + 'px' }"
        data-files-panel
      >
        <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between gap-2">
          <span class="text-sm font-semibold text-surface-900">文件列表</span>
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-gray-400">{{ files.length }} 个文件</span>
            <button
              type="button"
              class="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-surface-100 hover:text-gray-700"
              title="收起文件列表"
              data-collapse-files
              @click="filesCollapsed = true"
            >▸</button>
          </div>
        </div>
        <!-- 文件筛选：默认仅当前会话，可切换全部会话 -->
        <div class="px-3 py-1.5 border-b border-surface-100 flex items-center gap-2 shrink-0">
          <select
            v-model="fileScope"
            class="flex-1 min-w-0 h-7 px-1.5 text-[11px] border border-surface-200 rounded-lg bg-white text-gray-700 outline-none focus:border-primary-500"
            title="文件筛选范围"
            aria-label="文件筛选范围"
            data-file-filter
            @change="onFileScopeChange"
          >
            <option value="current">仅当前会话文件</option>
            <option value="all">全部会话文件</option>
          </select>
          <span v-if="selectedFileIds.length" class="text-[10px] text-primary-600 shrink-0">已选 {{ selectedFileIds.length }}</span>
        </div>
        <!-- 勾选 / 全选 / 清除 -->
        <div class="px-3 py-1.5 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <label class="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              class="accent-primary-600"
              data-file-check-all
              :checked="allFilesSelected"
              :disabled="!files.length"
              @change="toggleAllFiles"
            />
            全选
          </label>
          <button
            type="button"
            class="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors"
            :class="selectedFileIds.length && !clearing ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-surface-100 text-gray-400 cursor-not-allowed'"
            :disabled="!selectedFileIds.length || clearing"
            data-clear-files
            @click="clearSelectedFiles"
          >{{ clearing ? '清除中…' : (selectedFileIds.length ? '清除所选' : '清除') }}</button>
        </div>
        <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          <div v-if="!files.length" class="p-6 text-center text-xs text-gray-400">{{ fileScope === 'all' ? '全部会话暂无文件' : '当前会话暂无文件' }}</div>
          <div
            v-for="file in files"
            :key="file.id"
            class="flex items-center gap-2 px-2 py-2 rounded-lg min-w-0 transition-colors"
            :class="isFileSelected(file.id) ? 'bg-primary-50' : 'hover:bg-surface-50'"
            :data-file-id="file.id"
          >
            <input
              type="checkbox"
              class="shrink-0 accent-primary-600 cursor-pointer"
              :data-file-check="file.id"
              :checked="isFileSelected(file.id)"
              :aria-label="'选择文件 ' + file.name"
              @change="toggleFileCheck(file.id)"
            />
            <FileTypeIcon :name="file.name" :mime-type="file.mimeType" size="sm" />
            <div class="flex-1 min-w-0">
              <div class="text-xs text-gray-800 truncate" :title="file.name">{{ file.name }}</div>
              <div class="text-[10px] text-gray-400 truncate">
                <template v-if="fileScope === 'all'">{{ conversationName(file.conversationId) }} · </template>{{ formatSize(file.size) }} · {{ formatTime(file.createdAt) }}
              </div>
            </div>
            <button type="button" class="text-[11px] text-primary-600 hover:underline shrink-0" :data-download-browser="file.id" @click="download(file.id)">下载</button>
          </div>
        </div>
      </aside>
    </div>

    <!-- 右键菜单 -->
    <div
      v-if="menu.open"
      class="fixed z-[80] py-1 min-w-[96px] rounded-xl border border-surface-200 bg-white shadow-lg"
      :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
      data-archive-menu
      @click.stop
    >
      <button type="button" class="w-full text-left px-3 py-1.5 text-xs text-gray-700 hover:bg-surface-50" data-menu-edit @click="startEdit">编辑</button>
      <button type="button" class="w-full text-left px-3 py-1.5 text-xs text-red-500 hover:bg-red-50" data-menu-delete @click="removeMessage">删除</button>
    </div>

    <!-- 图片放大预览弹窗（缩放/下载/裁剪/旋转） -->
    <ImagePreviewModal
      :open="previewModal.open"
      :src="previewModal.src"
      :name="previewModal.name"
      :mime-type="previewModal.mimeType"
      @close="closeImagePreview"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import archiveApi from '../api/messageArchive'
import FileTypeIcon from '../components/common/FileTypeIcon.vue'
import ImagePreviewModal from '../components/common/ImagePreviewModal.vue'
import { isImageFile } from '../utils/fileType'

const conversations = ref([])
const activeId = ref(null)
const messages = ref([])
const files = ref([])
/** 文件筛选：current 仅当前会话 / all 全部会话（默认当前会话） */
const fileScope = ref('current')
/** 已勾选待清除的文件 id */
const selectedFileIds = ref([])
const clearing = ref(false)
/** 会话列表 / 文件列表各自独立折叠，默认展开 */
const convCollapsed = ref(false)
const filesCollapsed = ref(false)
const draft = ref('')
const sending = ref(false)
/** 输入框中待发送的粘贴文件（含图片预览） */
const pendingFiles = ref([])
/** 正在上传的文件任务：显示实时进度气泡 */
const uploadTasks = ref([])
/** 图片文件的消息内预览 URL 缓存（fileId -> blob URL） */
const previewUrls = reactive({})
const previewLoading = reactive({})
const previewFailed = reactive({})
/** 图片放大弹窗状态 */
const previewModal = reactive({ open: false, fileId: null, src: '', name: '', mimeType: '' })
const editingId = ref(null)
const editDraft = ref('')
const status = ref({ text: '', error: false })
const menu = ref({ open: false, x: 0, y: 0, message: null })
const fileInputEl = ref(null)
const columnsEl = ref(null)
const convWidth = ref(240)
const fileWidth = ref(260)
const resizing = ref(null)

/** 会话名称编辑状态 */
const editingConvId = ref(null)
const convTitleDraft = ref('')
const convInputEl = ref(null)

let statusTimer = null
function flash(text, error = false) {
  status.value = { text, error }
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => (status.value = { text: '', error: false }), 3200)
}

const activeConversation = computed(() => conversations.value.find((c) => String(c.id) === String(activeId.value)) || null)
const fileById = (id) => files.value.find((f) => f.id === id)
const allFilesSelected = computed(() => files.value.length > 0 && files.value.every((f) => selectedFileIds.value.map(String).includes(String(f.id))))

function msgFileName(msg) {
  return msg?.fileName || fileById(msg?.fileId)?.name || '文件'
}
function msgFileSize(msg) {
  return msg?.fileSize ?? fileById(msg?.fileId)?.size ?? 0
}
function msgFileMime(msg) {
  return msg?.fileMimeType || fileById(msg?.fileId)?.mimeType || ''
}
function isMsgImage(msg) {
  if (!msg || msg.type !== 'file') return false
  return isImageFile(msgFileName(msg), msgFileMime(msg))
}
/** 当前会话正在上传的文件任务 */
const visibleUploadTasks = computed(() =>
  uploadTasks.value.filter((t) => String(t.convId) === String(activeId.value)),
)

/** 为图片消息加载预览（带认证头拉取 Blob 后生成本地 URL） */
async function ensureImagePreview(fileId, name, mimeType) {
  if (!fileId || previewUrls[fileId] || previewLoading[fileId] || previewFailed[fileId]) return
  if (!isImageFile(name, mimeType)) return
  previewLoading[fileId] = true
  try {
    const blob = await archiveApi.downloadFile(fileId)
    if (!previewUrls[fileId]) previewUrls[fileId] = URL.createObjectURL(blob)
  } catch (_) {
    previewFailed[fileId] = true
  } finally {
    delete previewLoading[fileId]
  }
}
function scanImagePreviews() {
  for (const msg of messages.value) {
    if (msg.type === 'file' && !msg.fileCleared && isMsgImage(msg)) {
      ensureImagePreview(msg.fileId, msgFileName(msg), msgFileMime(msg))
    }
  }
}
function revokePreview(fileId) {
  const url = previewUrls[fileId]
  if (url) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
  delete previewUrls[fileId]
  delete previewLoading[fileId]
  delete previewFailed[fileId]
}
function openImagePreview(msg) {
  const fileId = msg?.fileId
  if (!fileId || msg.fileCleared) return
  const src = previewUrls[fileId]
  if (!src) {
    ensureImagePreview(fileId, msgFileName(msg), msgFileMime(msg))
    return
  }
  previewModal.open = true
  previewModal.fileId = fileId
  previewModal.src = src
  previewModal.name = msgFileName(msg)
  previewModal.mimeType = msgFileMime(msg)
}
function closeImagePreview() {
  previewModal.open = false
  previewModal.fileId = null
  previewModal.src = ''
  previewModal.name = ''
  previewModal.mimeType = ''
}
function conversationName(id) {
  if (id == null) return '未归属会话'
  return conversations.value.find((c) => String(c.id) === String(id))?.title || `会话 ${id}`
}
function isFileSelected(id) {
  return selectedFileIds.value.map(String).includes(String(id))
}
function toggleFileCheck(id) {
  const key = String(id)
  if (selectedFileIds.value.map(String).includes(key)) {
    selectedFileIds.value = selectedFileIds.value.filter((x) => String(x) !== key)
  } else {
    selectedFileIds.value = [...selectedFileIds.value, key]
  }
}
function toggleAllFiles() {
  if (allFilesSelected.value) {
    selectedFileIds.value = []
  } else {
    selectedFileIds.value = files.value.map((f) => String(f.id))
  }
}
function onFileScopeChange() {
  selectedFileIds.value = []
  loadFiles()
}
async function clearSelectedFiles() {
  const ids = selectedFileIds.value.map(String)
  if (!ids.length || clearing.value) return
  clearing.value = true
  try {
    const data = await archiveApi.clearFiles(ids)
    const clearedSet = new Set((Array.isArray(data?.ids) && data.ids.length ? data.ids : ids).map(String))
    files.value = files.value.filter((f) => !clearedSet.has(String(f.id)))
    for (const id of clearedSet) revokePreview(id)
    // 当前会话中对应的文件消息标注「已清除」
    messages.value = messages.value.map((m) => (
      m.type === 'file' && clearedSet.has(String(m.fileId)) ? { ...m, fileCleared: true } : m
    ))
    selectedFileIds.value = []
    flash(`已清除 ${clearedSet.size} 个文件`)
    if (fileScope.value === 'all') await loadFiles()
  } catch (err) {
    flash('清除失败：' + err.message, true)
  } finally {
    clearing.value = false
  }
}

async function loadConversations() {
  try {
    const data = await archiveApi.listConversations()
    conversations.value = Array.isArray(data?.list) ? data.list : []
    if (!activeId.value && conversations.value.length) await openConversation(conversations.value[0].id)
  } catch (err) {
    flash('加载会话失败：' + err.message, true)
  }
}

/** 按当前筛选范围加载文件：current 仅当前会话，all 全部会话 */
async function loadFiles() {
  if (!activeId.value) {
    files.value = []
    selectedFileIds.value = []
    return
  }
  try {
    const scopeId = fileScope.value === 'all' ? undefined : activeId.value
    const data = await archiveApi.listFiles(scopeId)
    files.value = Array.isArray(data?.list) ? data.list : []
    const existing = new Set(files.value.map((f) => String(f.id)))
    selectedFileIds.value = selectedFileIds.value.filter((id) => existing.has(String(id)))
  } catch (err) {
    flash('加载文件失败：' + err.message, true)
  }
}

async function openConversation(id) {
  activeId.value = id
  editingId.value = null
  editingConvId.value = null
  selectedFileIds.value = []
  try {
    const [msgData] = await Promise.all([archiveApi.listMessages(id), loadFiles()])
    messages.value = Array.isArray(msgData?.list) ? msgData.list : []
    scanImagePreviews()
  } catch (err) {
    flash('加载消息失败：' + err.message, true)
  }
}

async function createConversation() {
  try {
    // 标题留空使用默认「新会话」，首条消息发送后自动取消息内容作为标题
    const data = await archiveApi.createConversation('')
    conversations.value.unshift(data.conversation)
    await openConversation(data.conversation.id)
    draft.value = ''
    flash('会话已创建')
  } catch (err) {
    flash('创建失败：' + err.message, true)
  }
}

async function removeConversation(id) {
  try {
    await archiveApi.deleteConversation(id)
    conversations.value = conversations.value.filter((c) => String(c.id) !== String(id))
    if (String(activeId.value) === String(id)) {
      activeId.value = null
      messages.value = []
      files.value = []
      if (conversations.value.length) await openConversation(conversations.value[0].id)
    }
    flash('会话已删除')
  } catch (err) {
    flash('删除失败：' + err.message, true)
  }
}

/** 开始编辑会话名称 */
function startConvRename(conv) {
  editingConvId.value = conv.id
  convTitleDraft.value = conv.title || ''
  nextTick(() => {
    const el = Array.isArray(convInputEl.value) ? convInputEl.value[0] : convInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function cancelConvRename() {
  editingConvId.value = null
  convTitleDraft.value = ''
}
/** 保存会话名称（Enter / 失焦触发） */
async function submitConvRename(conv) {
  if (String(editingConvId.value) !== String(conv.id)) return
  const name = convTitleDraft.value.replace(/\s+/g, ' ').trim().slice(0, 80)
  editingConvId.value = null
  convTitleDraft.value = ''
  if (!name || name === conv.title) return
  try {
    const data = await archiveApi.renameConversation(conv.id, name)
    const idx = conversations.value.findIndex((c) => String(c.id) === String(conv.id))
    if (idx !== -1) conversations.value.splice(idx, 1, data?.conversation || { ...conv, title: name })
    flash('会话名称已更新')
  } catch (err) {
    flash('改名失败：' + err.message, true)
  }
}

function formatTimestampForName() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

function extFromMime(mime) {
  const m = String(mime || '').toLowerCase()
  if (m === 'image/jpeg') return 'jpg'
  if (m === 'image/png') return 'png'
  if (m === 'image/gif') return 'gif'
  if (m === 'image/webp') return 'webp'
  if (m === 'image/bmp') return 'bmp'
  if (m === 'image/svg+xml') return 'svg'
  return 'png'
}

/** 添加待发送文件（来自粘贴或选择）到输入框预览区 */
function addPendingFiles(fileList) {
  const list = Array.from(fileList || [])
  if (!list.length) return 0
  let added = 0
  for (const raw of list) {
    if (!raw) continue
    if (raw.size > 10 * 1024 * 1024 * 1024) {
      flash(`「${raw.name || '文件'}」超过 10GB 限制`, true)
      continue
    }
    let file = raw
    const isImg = isImageFile(raw.name, raw.type)
    // 剪贴板粘贴的图片常带默认名 image.png 或空名，生成可辨识名称
    if (!file.name || file.name === 'image.png' || /^blob$/i.test(file.name)) {
      const suffix = isImg ? extFromMime(file.type) : 'bin'
      const base = isImg ? '粘贴图片' : '粘贴文件'
      try {
        file = new File([raw], `${base}-${formatTimestampForName()}.${suffix}`, {
          type: raw.type || (isImg ? 'image/png' : 'application/octet-stream'),
        })
      } catch (_) {
        file = raw
      }
    }
    const previewUrl = isImg ? URL.createObjectURL(file) : ''
    pendingFiles.value.push({
      id: `pf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl,
    })
    added += 1
  }
  if (added) flash(`已添加 ${added} 个文件，点击「发送」即可上传`)
  return added
}

function removePendingFile(id) {
  const idx = pendingFiles.value.findIndex((p) => p.id === id)
  if (idx === -1) return
  const [removed] = pendingFiles.value.splice(idx, 1)
  if (removed?.previewUrl) {
    try { URL.revokeObjectURL(removed.previewUrl) } catch (_) {}
  }
}

/** 全局监听 Ctrl+V：从剪贴板提取图片/文件并放入输入区 */
function onWindowPaste(event) {
  if (!activeId.value) return
  const target = event.target
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && target.dataset?.archiveInput === undefined) {
    // 其它输入框（如重命名输入框）不拦截
    return
  }
  const dt = event.clipboardData
  if (!dt) return
  const files = []
  if (dt.items && dt.items.length) {
    for (const item of dt.items) {
      if (item.kind === 'file') {
        const f = item.getAsFile()
        if (f) files.push(f)
      }
    }
  }
  if (!files.length && dt.files && dt.files.length) {
    for (const f of dt.files) files.push(f)
  }
  if (!files.length) return
  event.preventDefault()
  addPendingFiles(files)
}

/**
 * 上传单个文件并创建文件消息（任务期间在消息列表实时展示进度气泡）
 * @returns {Promise<{ok:boolean, message?:object, transferred?:boolean}>}
 */
async function uploadFileRecord(file, convId, existingPreviewUrl = '') {
  const isImg = isImageFile(file.name, file.type)
  let previewUrl = existingPreviewUrl
  let ownPreview = false
  if (isImg && !previewUrl) {
    previewUrl = URL.createObjectURL(file)
    ownPreview = true
  }
  const task = reactive({
    convId,
    tempId: `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    size: file.size,
    loaded: 0,
    total: file.size,
    percent: 0,
    mimeType: file.type || '',
    previewUrl,
  })
  uploadTasks.value.push(task)
  let transferred = false
  try {
    const uploaded = await archiveApi.uploadFileStream(file, {
      conversationId: convId,
      onProgress: (percent, loaded, total) => {
        task.percent = percent
        task.loaded = loaded
        task.total = total || file.size
      },
    })
    task.percent = 100
    task.loaded = file.size
    task.total = file.size
    const data = await archiveApi.sendMessage({ conversationId: convId, type: 'file', fileId: uploaded.file.id })
    // 图片：本地预览 URL 直接移交为新文件的消息预览，避免再下载一次
    if (isImg && previewUrl) {
      if (previewUrls[uploaded.file.id]) revokePreview(uploaded.file.id)
      previewUrls[uploaded.file.id] = previewUrl
      delete previewFailed[uploaded.file.id]
      transferred = true
      ownPreview = false
    }
    if (String(activeId.value) === String(convId)) {
      messages.value.push(data.message)
    }
    await loadFiles()
    return { ok: true, message: data.message, transferred }
  } catch (err) {
    flash('上传失败：' + err.message, true)
    return { ok: false, transferred: false }
  } finally {
    if (ownPreview && previewUrl) {
      try { URL.revokeObjectURL(previewUrl) } catch (_) {}
    }
    const idx = uploadTasks.value.findIndex((t) => t.tempId === task.tempId)
    if (idx !== -1) uploadTasks.value.splice(idx, 1)
  }
}

/** 发送输入框文本 + 待发送/选择的文件 */
async function sendAll() {
  const convId = activeId.value
  if (!convId || sending.value) return
  const content = draft.value.trim()
  const files = [...pendingFiles.value]
  if (!content && !files.length) return
  sending.value = true
  let uploadedCount = 0
  try {
    // 逐个上传待发送文件（每个文件在列表中实时展示上传进度）
    let pendingChanged = false
    for (const pf of files) {
      const res = await uploadFileRecord(pf.file, convId, pf.previewUrl || '')
      if (!res.ok) {
        // 失败的保留在输入区，便于重试；不再继续后续文件
        break
      }
      // 从待发送区移除；预览 URL 若已移交给消息则不再回收
      const idx = pendingFiles.value.findIndex((x) => x.id === pf.id)
      if (idx !== -1) pendingFiles.value.splice(idx, 1)
      if (pf.previewUrl && !res.transferred) {
        try { URL.revokeObjectURL(pf.previewUrl) } catch (_) {}
      }
      pendingChanged = true
      uploadedCount += 1
    }
    if (pendingChanged) {
      flash(uploadedCount ? `已发送 ${uploadedCount} 个文件` : '')
      await loadConversations()
    }
    // 文本消息在文件之后发送（若存在上传失败的文件则暂不发送文本，保留输入便于重试）
    if (content && (files.length === 0 || uploadedCount === files.length)) {
      try {
        const data = await archiveApi.sendMessage({ conversationId: convId, content, type: 'text' })
        if (String(activeId.value) === String(convId)) messages.value.push(data.message)
        draft.value = ''
        await loadConversations()
      } catch (err) {
        flash('发送失败：' + err.message, true)
      }
    }
  } finally {
    sending.value = false
  }
}

async function uploadFile(event) {
  const files = Array.from(event.target?.files || [])
  const convId = activeId.value
  event.target.value = ''
  if (!files.length || !convId) return
  sending.value = true
  try {
    let uploaded = 0
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024 * 1024) {
        flash(`「${file.name}」超过 10GB 限制`, true)
        continue
      }
      const res = await uploadFileRecord(file, convId, '')
      if (res.ok) uploaded += 1
    }
    if (uploaded) {
      await loadConversations()
      flash(uploaded === 1 ? '文件已上传并保存' : `已上传并保存 ${uploaded} 个文件`)
    }
  } finally {
    sending.value = false
  }
}

async function download(id) {
  try {
    const blob = await archiveApi.downloadFile(id)
    const name = fileById(id)?.name || 'download'
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    flash('已开始下载')
  } catch (err) {
    flash('下载失败：' + err.message, true)
  }
}

function openMenu(event, msg) {
  menu.value = { open: true, x: Math.min(event.clientX, window.innerWidth - 110), y: Math.min(event.clientY, window.innerHeight - 80), message: msg }
}
function closeMenu() { menu.value = { open: false, x: 0, y: 0, message: null } }
function startEdit() {
  const msg = menu.value.message
  closeMenu()
  if (!msg || msg.type !== 'text') {
    flash('仅文字消息支持编辑', true)
    return
  }
  editingId.value = msg.id
  editDraft.value = msg.content
}
async function submitEdit() {
  if (!editingId.value) return
  try {
    const data = await archiveApi.updateMessage(editingId.value, editDraft.value)
    const index = messages.value.findIndex((m) => m.id === data.message.id)
    if (index !== -1) messages.value.splice(index, 1, data.message)
    editingId.value = null
    flash('消息已更新')
  } catch (err) {
    flash('编辑失败：' + err.message, true)
  }
}
async function removeMessage() {
  const msg = menu.value.message
  closeMenu()
  if (!msg) return
  try {
    await archiveApi.deleteMessage(msg.id)
    messages.value = messages.value.filter((m) => m.id !== msg.id)
    flash('消息已删除')
  } catch (err) {
    flash('删除失败：' + err.message, true)
  }
}

function startResize(which, event) {
  resizing.value = which
  event.preventDefault()
  window.addEventListener('mousemove', onResizeMove)
  window.addEventListener('mouseup', stopResize)
}
function onResizeMove(event) {
  const el = columnsEl.value
  if (!el || !resizing.value) return
  const rect = el.getBoundingClientRect()
  if (resizing.value === 'conv') {
    convWidth.value = Math.max(180, Math.min(360, event.clientX - rect.left))
  } else {
    fileWidth.value = Math.max(200, Math.min(420, rect.right - event.clientX))
  }
}
function stopResize() {
  resizing.value = null
  window.removeEventListener('mousemove', onResizeMove)
  window.removeEventListener('mouseup', stopResize)
}
function onGlobalDown(event) {
  if (!event.target?.closest?.('[data-archive-menu]')) closeMenu()
}
function onGlobalKeydown(event) { if (event.key === 'Escape') closeMenu() }

function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

onMounted(() => {
  loadConversations()
  window.addEventListener('mousedown', onGlobalDown)
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('paste', onWindowPaste)
})
onUnmounted(() => {
  stopResize()
  window.removeEventListener('mousedown', onGlobalDown)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('paste', onWindowPaste)
  for (const id of Object.keys(previewUrls)) revokePreview(id)
  for (const pf of pendingFiles.value) {
    if (pf.previewUrl) {
      try { URL.revokeObjectURL(pf.previewUrl) } catch (_) {}
    }
  }
  for (const task of uploadTasks.value) {
    if (task.previewUrl) {
      try { URL.revokeObjectURL(task.previewUrl) } catch (_) {}
    }
  }
})
</script>
