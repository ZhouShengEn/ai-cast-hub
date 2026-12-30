<template>
  <Teleport to="body">
    <Transition name="fp-fade">
      <div
        v-if="open"
        class="file-preview-root fixed inset-0 z-[2000] flex flex-col bg-black/75 backdrop-blur-sm"
        data-file-preview
        @click.self="$emit('close')"
      >
        <!-- 顶栏 -->
        <div class="file-preview-bar flex items-center gap-2 px-3 py-2.5 bg-surface-900/95 text-white shrink-0">
          <FileTypeIcon v-if="file" :name="file.name" :mime-type="file.mimeType" size="sm" />
          <div class="flex-1 min-w-0">
            <p class="text-sm truncate" :title="file?.name">{{ file?.name || '预览' }}</p>
            <p class="text-[11px] text-gray-400">{{ sizeLabel }}</p>
          </div>
          <button
            type="button"
            class="w-9 h-9 rounded-lg flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white"
            title="下载"
            aria-label="下载"
            data-file-preview-download
            @click="$emit('download', file)"
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M4.5 19.5h15" />
            </svg>
          </button>
          <button
            type="button"
            class="w-9 h-9 rounded-lg flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white"
            title="关闭"
            aria-label="关闭"
            data-file-preview-close
            @click="$emit('close')"
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <!-- 内容 -->
        <div ref="bodyEl" class="flex-1 min-h-0 overflow-auto p-3 sm:p-6 flex flex-col items-center" @click.self="$emit('close')">
          <div v-if="loading" class="m-auto flex flex-col items-center gap-2 text-gray-300 text-sm">
            <span class="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin"></span>
            正在加载…
          </div>
          <div v-else-if="error" class="m-auto text-center text-gray-200 text-sm">
            <p class="mb-3">{{ error }}</p>
            <button type="button" class="px-4 py-2 rounded-lg bg-white text-surface-800 text-sm" @click="$emit('download', file)">改为下载</button>
          </div>

          <img v-else-if="kind === 'image'" :src="url" :alt="file?.name" class="max-w-full max-h-full rounded-lg shadow-lg object-contain" />
          <video v-else-if="kind === 'video'" :src="url" controls autoplay playsinline class="max-w-full max-h-full rounded-lg bg-black shadow-lg"></video>
          <audio v-else-if="kind === 'audio'" :src="url" controls autoplay class="w-full max-w-xl mt-8"></audio>
          <div v-else-if="kind === 'pdf'" class="w-full max-w-3xl flex flex-col gap-3" data-file-preview-pdf>
            <div v-for="page in pdfPages" :key="page" class="bg-white rounded-lg shadow-lg overflow-hidden">
              <canvas class="block w-full" :data-pdf-page="page"></canvas>
            </div>
            <p v-if="pdfTruncated" class="text-center text-xs text-gray-400">仅展示前 {{ pdfPages.length }} 页</p>
          </div>
          <pre v-else-if="isTextLike" class="w-full max-w-4xl p-4 rounded-xl bg-white text-surface-800 text-[13px] leading-6 whitespace-pre-wrap break-words shadow-lg overflow-hidden" data-file-preview-text>{{ text || officeText }}</pre>
          <div v-else class="m-auto text-center text-gray-200 text-sm">
            <p class="mb-3">该类型暂不支持在线预览</p>
            <button type="button" class="px-4 py-2 rounded-lg bg-white text-surface-800 text-sm" @click="$emit('download', file)">下载文件</button>
          </div>
          <p v-if="textTruncated" class="mt-2 text-[11px] text-gray-400">文件较大，仅展示前 2MB 内容</p>
          <p v-if="officeTruncated" class="mt-2 text-[11px] text-gray-400">内容较多，仅展示前部分文字</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch, nextTick, onUnmounted } from 'vue'
import FileTypeIcon from './FileTypeIcon.vue'
import { getFileTypeInfo, getExtension } from '../../utils/fileType'
import { extractOfficeText } from '../../utils/officePreview'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** { id, name, mimeType, size } */
  file: { type: Object, default: null },
  /** (fileId) => Promise<Blob>，由调用方提供带认证的下载实现 */
  loadFile: { type: Function, required: true },
})
const emit = defineEmits(['close', 'download'])

const TEXT_LIMIT = 2 * 1024 * 1024
const PDF_PAGE_LIMIT = 30

const bodyEl = ref(null)
const loading = ref(false)
const error = ref('')
const url = ref('')
const text = ref('')
const officeText = ref('')
const officeTruncated = ref(false)
const textTruncated = ref(false)
const pdfPages = ref(0)
const pdfTruncated = ref(false)

const kind = computed(() => (props.file ? getFileTypeInfo(props.file.name, props.file.mimeType).key : 'file'))
const TEXT_KINDS = new Set(['text', 'markdown', 'json', 'config', 'code'])
const isTextLike = computed(() => TEXT_KINDS.has(kind.value) || kind.value === 'word' || kind.value === 'excel')
const sizeLabel = computed(() => {
  const n = Number(props.file?.size) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
})

function release() {
  if (url.value) {
    try { URL.revokeObjectURL(url.value) } catch (_) {}
  }
  url.value = ''
  text.value = ''
  officeText.value = ''
  officeTruncated.value = false
  textTruncated.value = false
  pdfPages.value = 0
  pdfTruncated.value = false
}

let loadSeq = 0

/** 用 pdf.js 逐页渲染为 canvas（手机浏览器普遍没有内置 PDF 查看器） */
async function renderPdf(blob) {
  const pdfjs = await import('pdfjs-dist')
  // 使用固定路径的本地 worker（开发态由 Vite 中间件提供，生产态随 dist/pdfjs 发布），
  // 避免打包后的哈希 .mjs 动态导入在部署域名下 404 导致 "Setting up fake worker failed"
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
  }).promise
  pdfTruncated.value = doc.numPages > PDF_PAGE_LIMIT
  pdfPages.value = Math.min(doc.numPages, PDF_PAGE_LIMIT)
  await nextTick()
  const width = Math.max(240, Math.min(900, (bodyEl.value?.clientWidth || window.innerWidth || 600) - 32))
  for (let pageNo = 1; pageNo <= pdfPages.value; pageNo += 1) {
    const canvas = bodyEl.value?.querySelector(`[data-pdf-page="${pageNo}"]`)
    if (!canvas) break
    const page = await doc.getPage(pageNo)
    const scale = width / page.getViewport({ scale: 1 }).width
    const viewport = page.getViewport({ scale })
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.floor(viewport.width * ratio)
    canvas.height = Math.floor(viewport.height * ratio)
    await page.render({ canvasContext: canvas.getContext('2d'), viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise
  }
}

async function load() {
  release()
  const file = props.file
  if (!props.open || !file) return
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const blob = await props.loadFile(file.id)
    if (seq !== loadSeq) return
    if (kind.value === 'word' || kind.value === 'excel') {
      const buf = await blob.arrayBuffer()
      if (seq !== loadSeq) return
      try {
        const result = await extractOfficeText(buf, { name: file.name, ext: getExtension(file.name) })
        if (seq !== loadSeq) return
        officeText.value = result.text || '（未解析到可显示的文字内容）'
        officeTruncated.value = !!result.truncated
      } catch (err) {
        if (seq === loadSeq) error.value = '解析文档失败：' + (err?.message || '未知错误')
      }
    } else if (TEXT_KINDS.has(kind.value)) {
      const buf = await blob.arrayBuffer()
      if (seq !== loadSeq) return
      textTruncated.value = buf.byteLength > TEXT_LIMIT
      text.value = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, TEXT_LIMIT))
    } else {
      url.value = URL.createObjectURL(blob)
      if (kind.value === 'pdf') {
        // 画布只在 loading 结束后才渲染，先切出 loading 再逐页绘制
        loading.value = false
        await nextTick()
        await renderPdf(blob)
      }
    }
  } catch (err) {
    if (seq === loadSeq) error.value = err?.message || '加载失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(() => [props.open, props.file?.id], load)
onUnmounted(release)
</script>

<style scoped>
.fp-fade-enter-active,
.fp-fade-leave-active {
  transition: opacity 0.18s ease;
}
.fp-fade-enter-from,
.fp-fade-leave-to {
  opacity: 0;
}
.file-preview-root {
  height: 100dvh;
  max-height: 100dvh;
}
.file-preview-bar {
  padding-top: calc(10px + env(safe-area-inset-top, 0px));
  padding-left: max(12px, env(safe-area-inset-left, 0px));
  padding-right: max(12px, env(safe-area-inset-right, 0px));
}
@media (max-width: 640px) {
  .file-preview-bar {
    padding-bottom: 10px;
  }
}
</style>
