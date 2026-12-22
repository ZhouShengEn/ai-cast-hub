<template>
  <div
    class="flex mb-4"
    :class="role === 'user' ? 'justify-end' : 'justify-start'"
    :data-message-error="error ? 'true' : undefined"
  >
    <!-- AI 头像 -->
    <div v-if="role === 'assistant'" class="w-8 h-8 mr-2 shrink-0">
      <div class="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-sm">
        🤖
      </div>
    </div>

    <!-- 消息气泡 -->
    <div class="max-w-[75%]">
      <div
        class="px-3 py-1.5 rounded-2xl text-sm leading-relaxed"
        :class="bubbleClass"
      >
        <span v-if="error" class="mr-1 font-semibold">⚠</span>
        <!-- 用户消息附件（图片预览 / 文件卡片） -->
        <template v-if="role === 'user'">
          <div v-if="parsedAttachments.length" class="mb-1.5 space-y-1.5" data-msg-attachments>
            <template v-for="att in parsedAttachments" :key="att.id">
              <div v-if="att.isImage" class="relative" data-msg-attachment="image" :data-attachment-id="att.id">
                <img
                  v-if="previewMap[att.id]"
                  :src="previewMap[att.id]"
                  :alt="att.name"
                  class="max-w-[220px] max-h-[180px] rounded-lg object-cover cursor-zoom-in block"
                  data-msg-image-preview-trigger
                  @click="openImagePreview(att)"
                />
                <div v-else class="w-40 h-24 rounded-lg bg-white/15 flex items-center justify-center text-[11px] text-white/80">🖼️ {{ att.name }}</div>
                <div class="text-[10px] text-white/80 mt-0.5 truncate max-w-[220px]">{{ att.name }}</div>
              </div>
              <button
                v-else
                type="button"
                class="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-left max-w-full"
                data-msg-attachment="file"
                :data-attachment-id="att.id"
                :title="'点击下载 ' + att.name"
                @click="downloadAttachment(att)"
              >
                <span class="shrink-0">📎</span>
                <span class="truncate text-xs">{{ att.name }}</span>
              </button>
            </template>
          </div>
          <div v-if="displayContent" class="break-words whitespace-pre-wrap">{{ displayContent }}</div>
        </template>
        <!-- Markdown 渲染区域 -->
        <div v-else-if="role === 'assistant'" v-html="renderedContent" class="break-words"></div>
        <div v-else class="break-words whitespace-pre-wrap">{{ content }}</div>

        <!-- 流式光标 -->
        <span
          v-if="streaming"
          class="inline-block w-2 h-4 bg-current ml-0.5 align-middle stream-cursor"
        ></span>
      </div>

      <!-- 消息时间 -->
      <p class="text-xs text-gray-400 mt-1" :class="role === 'user' ? 'text-right' : 'text-left'">
        {{ formatTime(createdAt) }}
      </p>

      <!-- 本轮消耗：token 数量与折合人民币金额 -->
      <p
        v-if="usage && !streaming"
        class="text-[11px] text-gray-400 mt-0.5"
        :class="role === 'user' ? 'text-right' : 'text-left'"
        data-msg-usage
      >
        本次消耗 {{ formatNum(usage.totalTokens) }} tokens（输入 {{ formatNum(usage.inputTokens) }} / 输出 {{ formatNum(usage.outputTokens) }}）· 约 ¥{{ formatCost(usage.costRmb) }}
      </p>
    </div>

    <!-- User 头像 -->
    <div v-if="role === 'user'" class="w-8 h-8 ml-2 shrink-0">
      <div class="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center text-sm text-white">
        👤
      </div>
    </div>

    <!-- 图片附件放大预览（点击图片仅支持放大预览） -->
    <div
      v-if="imagePreview.open"
      class="fixed inset-0 z-[95] bg-black/80 flex items-center justify-center p-6"
      data-chat-image-preview
      @click.self="closeImagePreview"
    >
      <img
        :src="imagePreview.src"
        :alt="imagePreview.name"
        class="max-w-[90vw] max-h-[85vh] rounded-lg shadow-2xl bg-white block"
        data-chat-image-preview-img
      />
      <button
        type="button"
        class="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/20 text-white text-lg hover:bg-white/35"
        title="关闭预览"
        data-chat-image-preview-close
        @click="closeImagePreview"
      >✕</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import chatApi from '../../api/chat'
import { getCachedAttachmentPreview } from '../../utils/chatAttachments'

const props = defineProps({
  /** 消息角色 */
  role: { type: String, default: 'user', validator: (v) => ['user', 'assistant', 'system'].includes(v) },
  /** 消息内容 */
  content: { type: String, default: '' },
  /** 消息时间 */
  createdAt: { type: String, default: '' },
  /** 是否正在流式输出 */
  streaming: { type: Boolean, default: false },
  /** 是否为异常消息 */
  error: { type: Boolean, default: false },
  /** 本轮 token 消耗：{ inputTokens, outputTokens, totalTokens, costRmb } */
  usage: { type: Object, default: null },
})

/** 组装聊天消息时附加的附件 Markdown 行 */
const ATT_IMAGE_RE = /^!\[([^\]]*)\]\((\/api\/v1\/chat\/attachments\/([^)\s/]+))\)\s*$/
const ATT_FILE_RE = /^\[📎 ([^\]]+)\]\((\/api\/v1\/chat\/attachments\/([^)\s/]+))\)\s*$/

/** 解析用户消息中的附件标记，正文与附件分离展示 */
const parsed = computed(() => {
  if (props.role !== 'user') return { text: props.content || '', attachments: [] }
  const keep = []
  const attachments = []
  for (const line of String(props.content || '').split('\n')) {
    let m = line.match(ATT_IMAGE_RE)
    if (m) {
      attachments.push({ id: m[3], name: m[1] || '图片', url: m[2], isImage: true })
      continue
    }
    m = line.match(ATT_FILE_RE)
    if (m) {
      attachments.push({ id: m[3], name: m[1], url: m[2], isImage: false })
      continue
    }
    keep.push(line)
  }
  return { text: keep.join('\n').trim(), attachments }
})
const parsedAttachments = computed(() => parsed.value.attachments)
const displayContent = computed(() => parsed.value.text)

/** 附件图片缩略图（带认证头拉取后转 objectURL） */
const previewMap = reactive({})
const loadingIds = new Set()
/** 本组件创建的 blob URL（卸载时统一释放，避免长会话内存泄漏） */
const ownedPreviewUrls = new Set()
/** 当前图片放大预览状态 */
const imagePreview = reactive({ open: false, src: '', name: '' })

watch(
  () => parsedAttachments.value.map((a) => a.id).join(','),
  () => {
    for (const att of parsedAttachments.value) {
      if (!att.isImage || previewMap[att.id] || loadingIds.has(att.id)) continue
      // 刚发送的图片优先使用本地预览地址（服务端对话结束后会清理附件内容）
      const cached = getCachedAttachmentPreview(att.id)
      if (cached) {
        previewMap[att.id] = cached
        continue
      }
      loadingIds.add(att.id)
      chatApi.downloadAttachment(att.id)
        .then((blob) => {
          const url = URL.createObjectURL(blob)
          ownedPreviewUrls.add(url)
          previewMap[att.id] = url
        })
        .catch(() => {})
        .finally(() => loadingIds.delete(att.id))
    }
  },
  { immediate: true }
)

/** 点击图片附件：仅放大预览（不触发下载） */
function openImagePreview(att) {
  const src = previewMap[att.id] || getCachedAttachmentPreview(att.id)
  if (!src) return
  imagePreview.src = src
  imagePreview.name = att.name || '图片'
  imagePreview.open = true
}

function closeImagePreview() {
  imagePreview.open = false
  imagePreview.src = ''
  imagePreview.name = ''
}

async function downloadAttachment(att) {
  try {
    const blob = await chatApi.downloadAttachment(att.id)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = att.name || 'attachment'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (_) {
    /* 下载失败静默处理 */
  }
}

onUnmounted(() => {
  closeImagePreview()
  for (const url of ownedPreviewUrls) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
  ownedPreviewUrls.clear()
  for (const key of Object.keys(previewMap)) delete previewMap[key]
})

/** 气泡样式：跟随主题配色（容器上注入的 CSS 变量），留白更紧凑 */
const bubbleClass = computed(() => {
  if (props.error) return 'bg-red-50 text-red-700 border border-red-200 rounded-bl-md'
  return props.role === 'user' ? 'chat-bubble-user rounded-br-md' : 'chat-bubble-ai rounded-bl-md'
})

/**
 * 简单 Markdown 渲染
 *
 * 支持：代码块 (```lang ... ```)、行内代码 (`...`)、
 * 加粗 (**text**)、斜体 (*text*)、无序列表
 */
const renderedContent = computed(() => {
  if (!props.content && props.streaming) return ''
  let html = props.content || ''

  // 转义 HTML
  html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  // 代码块 (```...```)
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, lang, code) => {
    return `<pre class="bg-gray-800 text-gray-100 rounded-lg p-3 my-2 overflow-x-auto text-xs"><code>${code.trim()}</code></pre>`
  })

  // 行内代码 (`...`)
  html = html.replace(/`([^`]+)`/g, '<code class="bg-gray-200 text-pink-600 px-1 py-0.5 rounded text-xs">$1</code>')

  // 加粗 **text**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

  // 斜体 *text*
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>')

  // 换行
  html = html.replace(/\n/g, '<br>')

  return html
})

/** 格式化时间 HH:mm */
function formatTime(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

/** 千分位格式化 token 数量 */
function formatNum(n) {
  return (Number(n) || 0).toLocaleString('en-US')
}

/** 人民币金额：小额保留更多小数位，避免显示为 ¥0.00 */
function formatCost(n) {
  const v = Number(n) || 0
  if (v === 0) return '0.0000'
  if (v < 0.01) return v.toFixed(6)
  return v.toFixed(4)
}
</script>

<style scoped>
.stream-cursor {
  animation: blink 0.8s infinite;
}

@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}

/* 气泡配色跟随主题（容器注入 --chat-*-bg 变量），默认值兜底 */
.chat-bubble-user {
  background: var(--chat-user-bg, linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%));
  color: #ffffff;
}
.chat-bubble-ai {
  background: var(--chat-ai-bg, #f1f5f9);
  color: var(--chat-ai-text, #1f2937);
}
</style>
