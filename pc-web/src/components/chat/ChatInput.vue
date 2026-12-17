<template>
  <div class="flex flex-col gap-2" data-chat-input-wrap>
    <!-- 待发送附件预览 -->
    <div v-if="attachments.length" class="flex flex-wrap items-center gap-2" data-chat-attachments>
      <div
        v-for="att in attachments"
        :key="att.localId"
        class="relative flex items-center gap-2 pl-1.5 pr-6 py-1 rounded-lg border border-gray-200 bg-gray-50 max-w-[228px]"
        :data-chat-attachment="att.localId"
        :data-uploaded="att.uploaded ? 'true' : 'false'"
      >
        <img
          v-if="att.isImage && att.previewUrl"
          :src="att.previewUrl"
          class="w-8 h-8 rounded object-cover shrink-0"
          :alt="att.name"
          data-chat-attachment-thumb
        />
        <span v-else class="text-sm shrink-0">{{ att.isImage ? '🖼️' : '📎' }}</span>
        <div class="min-w-0">
          <div class="text-[11px] text-gray-700 truncate max-w-[140px]" :title="att.name">{{ att.name }}</div>
          <div class="text-[10px] text-gray-400 truncate">
            {{ formatSize(att.size) }} ·
            <span data-chat-attachment-status>{{ att.error || (att.uploaded ? '已上传' : `${att.progress}%`) }}</span>
          </div>
        </div>
        <button
          type="button"
          class="absolute top-0.5 right-1 w-4 h-4 rounded flex items-center justify-center text-[10px] text-gray-400 hover:text-red-500 hover:bg-red-50"
          title="移除附件"
          data-chat-attachment-remove
          @click="removeAttachment(att.localId)"
        >✕</button>
        <span
          v-if="!att.uploaded && !att.error"
          class="absolute left-0 bottom-0 h-0.5 rounded-b bg-primary-500 transition-[width] duration-150"
          :style="{ width: att.progress + '%' }"
        ></span>
      </div>
    </div>

    <!-- 上传错误提示（超 50MB / 为空 / 失败） -->
    <p v-if="uploadError" class="text-[11px] text-red-500" data-chat-upload-error>{{ uploadError }}</p>

    <div class="flex items-end gap-2">
      <!-- 输入框 -->
      <textarea
        ref="inputRef"
        v-model="text"
        class="flex-1 resize-none border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:bg-gray-100 disabled:cursor-not-allowed"
        :class="inputHeight"
        :placeholder="placeholder"
        :disabled="disabled"
        :rows="rows"
        data-chat-input
        @keydown="handleKeydown"
        @paste="handlePaste"
      ></textarea>

      <!-- 上传文件 / 图片 -->
      <input
        ref="fileInputRef"
        type="file"
        multiple
        class="hidden"
        data-chat-file-input
        @change="handleFileSelect"
      />
      <button
        type="button"
        class="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center border border-gray-300 text-gray-500 hover:bg-primary-50 hover:text-primary-600 hover:border-primary-300 transition-colors disabled:opacity-50"
        :disabled="disabled"
        :title="`上传文件 / 图片（单文件最大 50MB）`"
        data-chat-upload
        @click="fileInputRef?.click()"
      >📎</button>

      <!-- 发送/停止按钮 -->
      <button
        class="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center transition-colors"
        :class="buttonClass"
        :disabled="!streaming && !canSend"
        data-chat-send
        @click="handleClick"
        :title="streaming ? '停止生成' : '发送消息'"
      >
        <span v-if="!streaming" class="text-lg">→</span>
        <span v-else class="text-lg">■</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, nextTick } from 'vue'
import chatApi from '../../api/chat'
import { cacheAttachmentPreview } from '../../utils/chatAttachments'

const ATTACHMENT_LIMIT = 50 * 1024 * 1024

const props = defineProps({
  /** 是否正在流式输出 */
  streaming: { type: Boolean, default: false },
  /** 是否禁用 */
  disabled: { type: Boolean, default: false },
  /** 占位文字 */
  placeholder: { type: String, default: '输入消息, Enter 发送, Shift+Enter 换行' },
})

const emit = defineEmits(['send', 'stop'])

const text = ref('')
const inputRef = ref(null)
const fileInputRef = ref(null)
const rows = ref(1)
const attachments = ref([])
const uploadError = ref('')

const inputHeight = computed(() => {
  return rows.value > 1 ? 'min-h-[60px]' : 'h-10'
})

const hasUploading = computed(() => attachments.value.some((a) => !a.uploaded && !a.error && !a.serverId))
const uploadedAttachments = computed(() => attachments.value.filter((a) => a.uploaded && a.serverId))
const canSend = computed(() => {
  if (props.disabled || hasUploading.value) return false
  return !!text.value.trim() || uploadedAttachments.value.length > 0
})

const buttonClass = computed(() => {
  if (props.streaming) {
    return 'bg-red-500 text-white hover:bg-red-600'
  }
  if (!canSend.value) {
    return 'bg-gray-300 text-gray-500 cursor-not-allowed'
  }
  return 'bg-primary-600 text-white hover:bg-primary-700'
})

/** 处理键盘事件 */
function handleKeydown(e) {
  // Shift+Enter 换行（默认行为）
  if (e.key === 'Enter' && e.shiftKey) {
    return
  }
  // Enter 发送
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    sendMessage()
  }
}

/** 粘贴图片/文件：支持直接粘贴截图或文件 */
function handlePaste(e) {
  const files = Array.from(e.clipboardData?.files || [])
  if (!files.length) return
  e.preventDefault()
  addFiles(files)
}

/** 点击按钮 */
function handleClick() {
  if (props.streaming) {
    emit('stop')
    return
  }
  sendMessage()
}

function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function isImageFile(file) {
  return /^image\//i.test(file.type || '') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.name || '')
}

async function handleFileSelect(event) {
  const files = Array.from(event.target?.files || [])
  if (event.target) event.target.value = ''
  if (!files.length) return
  addFiles(files)
}

function addFiles(files) {
  uploadError.value = ''
  const accepted = []
  for (const file of files) {
    if (!file) continue
    if (file.size > ATTACHMENT_LIMIT) {
      uploadError.value = `单文件最大支持 50MB：${file.name}（${formatSize(file.size)}）`
      continue
    }
    if (!file.size) {
      uploadError.value = `文件内容为空：${file.name}`
      continue
    }
    const localId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const image = isImageFile(file)
    const entry = {
      localId,
      name: file.name || '未命名文件',
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      isImage: image,
      previewUrl: image ? URL.createObjectURL(file) : '',
      progress: 0,
      uploaded: false,
      serverId: '',
      url: '',
      error: '',
    }
    attachments.value.push(entry)
    accepted.push({ file, localId })
  }
  for (const { file, localId } of accepted) {
    uploadOne(file, localId)
  }
}

async function uploadOne(file, localId) {
  const target = () => attachments.value.find((a) => a.localId === localId)
  try {
    const data = await chatApi.uploadAttachment(file, {
      onProgress: (percent) => {
        const item = target()
        if (item) item.progress = percent
      },
    })
    const att = data?.attachment
    if (!att?.id) throw new Error('服务端未返回附件信息')
    const item = target()
    if (!item) return
    item.serverId = att.id
    item.url = att.url || `/api/v1/chat/attachments/${att.id}`
    item.progress = 100
    item.uploaded = true
    if (item.previewUrl) cacheAttachmentPreview(att.id, item.previewUrl)
  } catch (err) {
    const item = target()
    if (item) item.error = err?.message || '上传失败'
  }
}

function removeAttachment(localId) {
  const item = attachments.value.find((a) => a.localId === localId)
  if (item?.previewUrl) {
    try { URL.revokeObjectURL(item.previewUrl) } catch (_) {}
  }
  attachments.value = attachments.value.filter((a) => a.localId !== localId)
}

function attachmentMarkdown(att) {
  const url = att.url || `/api/v1/chat/attachments/${att.serverId}`
  const name = String(att.name || '文件').replace(/[\[\]]/g, '')
  return att.isImage ? `![${name}](${url})` : `[📎 ${name}](${url})`
}

/** 发送消息 */
function sendMessage() {
  if (props.disabled || hasUploading.value) return
  const contentText = text.value.trim()
  const uploaded = uploadedAttachments.value
  if (!contentText && !uploaded.length) return
  const fullContent = [
    contentText,
    ...uploaded.map((att) => attachmentMarkdown(att)),
  ].filter(Boolean).join('\n\n')
  emit('send', fullContent)
  text.value = ''
  rows.value = 1
  for (const att of attachments.value) {
    // 已上传图片的本地预览缓存继续供消息气泡使用（服务端对话完成后会清理附件文件）
    if (att.previewUrl && !att.serverId) {
      try { URL.revokeObjectURL(att.previewUrl) } catch (_) {}
    }
  }
  attachments.value = []
  uploadError.value = ''
  // 聚焦输入框
  if (inputRef.value) {
    inputRef.value.focus()
  }
}

/** 写入输入框内容（供从 Markdown 等页面发送到聊天时预填） */
function setText(value) {
  text.value = String(value || '')
  rows.value = Math.min(8, Math.max(1, text.value.split('\n').length))
  nextTick(() => inputRef.value?.focus())
}

/** 暴露聚焦与预填方法 */
defineExpose({ focus: () => inputRef.value?.focus(), setText })
</script>
