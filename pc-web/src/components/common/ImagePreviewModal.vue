<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[1000] bg-black/80 flex flex-col items-center justify-center p-2 sm:p-6 select-none"
      data-image-preview-modal
      role="dialog"
      aria-modal="true"
      :aria-label="`图片预览：${name || ''}`"
      @pointerdown.capture="onRootPointerDown"
      @pointerup.capture="onRootPointerUp"
      @pointercancel.capture="onRootPointerCancel"
      @click.self="onBackdropClick"
    >
      <!-- 顶部工具栏 -->
      <div
        class="w-full max-w-5xl mb-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-2 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-surface-800/95 text-white shadow-lg shrink-0"
        data-preview-toolbar
        @mousedown.stop
        @pointerdown.stop
      >
        <div class="flex items-center gap-2 min-w-0">
          <span v-if="indexLabel" class="px-1.5 py-0.5 rounded bg-white/10 text-[11px] text-gray-200 shrink-0 tabular-nums" data-preview-index>{{ indexLabel }}</span>
          <span class="text-xs text-gray-300 truncate max-w-[40vw] sm:max-w-xs" :title="name">{{ name || '图片预览' }}</span>
        </div>
        <div class="flex items-center gap-1 flex-wrap">
          <button type="button" class="preview-btn" title="缩小" data-preview-zoom-out @click="stepZoom(-1)">－</button>
          <span class="text-xs text-gray-200 w-12 text-center tabular-nums" data-preview-zoom>{{ Math.round(zoom * 100) }}%</span>
          <button type="button" class="preview-btn" title="放大" data-preview-zoom-in @click="stepZoom(1)">＋</button>
          <span class="w-px h-4 bg-white/20 mx-1"></span>
          <button type="button" class="preview-btn" title="向左旋转 90°" data-preview-rotate-left @click="rotate(-90)">↺</button>
          <button type="button" class="preview-btn" title="向右旋转 90°" data-preview-rotate-right @click="rotate(90)">↻</button>
          <button
            type="button"
            class="preview-btn"
            :class="cropMode ? 'bg-primary-600 text-white' : ''"
            title="裁剪图片"
            data-preview-crop
            :disabled="processing"
            @click="toggleCropMode"
          >✂ 裁剪</button>
          <button
            type="button"
            class="preview-btn"
            title="下载图片"
            data-preview-download
            :disabled="processing || !currentSrc"
            @click="downloadCurrent"
          >⬇ 下载</button>
          <button
            type="button"
            class="preview-btn"
            title="关闭 (Esc)"
            data-preview-close
            @click="close"
          >✕</button>
        </div>
      </div>

      <!-- 图片舞台 -->
      <div
        ref="stageEl"
        class="relative flex-1 w-full max-w-5xl min-h-0 rounded-xl bg-black/40 overflow-hidden flex items-center justify-center"
        :class="cropMode ? 'cursor-crosshair' : (zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default')"
        data-preview-stage
        style="touch-action: none"
        @pointerdown.stop="onStagePointerDown"
      >
        <img
          v-if="currentSrc"
          ref="imgEl"
          :src="currentSrc"
          :alt="name || '图片预览'"
          class="max-w-full max-h-full object-contain will-change-transform select-none"
          :style="imgStyle"
          draggable="false"
          data-preview-img
          @load="onImageLoad"
        />
        <div v-else class="text-xs text-gray-300">图片加载中…</div>

        <!-- 上一张 / 下一张：独立侧边悬浮按钮，不与裁剪/拖拽区域冲突 -->
        <button
          v-if="hasPrev"
          type="button"
          class="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-12 rounded-xl bg-black/60 hover:bg-black/80 text-white text-xl flex items-center justify-center shadow-lg transition-colors"
          title="上一张 (←)"
          data-preview-prev
          @pointerdown.stop
          @mousedown.stop
          @click.stop="emit('prev')"
        >‹</button>
        <button
          v-if="hasNext"
          type="button"
          class="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-12 rounded-xl bg-black/60 hover:bg-black/80 text-white text-xl flex items-center justify-center shadow-lg transition-colors"
          title="下一张 (→)"
          data-preview-next
          @pointerdown.stop
          @mousedown.stop
          @click.stop="emit('next')"
        >›</button>

        <!-- 裁剪选区 -->
        <template v-if="cropMode && imgRect.width > 0">
          <div
            class="absolute border-2 border-primary-500 bg-primary-500/10 pointer-events-none"
            :style="cropBoxStyle"
            data-preview-crop-box
          >
            <span
              v-for="h in 4"
              :key="h"
              class="absolute w-2 h-2 bg-white border border-primary-500 rounded-sm"
              :class="handleClass(h)"
            ></span>
          </div>
          <div
            v-if="cropRect"
            class="absolute px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-white pointer-events-none"
            :style="cropSizeStyle"
            data-preview-crop-size
          >{{ cropPixelLabel }}</div>
        </template>

        <!-- 裁剪确认条 -->
        <div
          v-if="cropMode"
          class="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-800/95 text-white shadow-lg"
          data-preview-crop-bar
          @mousedown.stop
          @pointerdown.stop
        >
          <span class="text-[11px] text-gray-200 hidden sm:inline">拖拽鼠标框选要保留的区域</span>
          <span v-if="cropHint" class="text-[11px] text-amber-300" data-preview-crop-hint>{{ cropHint }}</span>
          <button type="button" class="px-2.5 py-1 rounded-lg text-xs bg-white/10 hover:bg-white/20" data-preview-crop-cancel @click="cancelCrop">取消</button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs bg-primary-600 hover:bg-primary-700 disabled:opacity-40"
            data-preview-crop-confirm
            :disabled="!cropRect || processing"
            @click="confirmCrop"
          >确认裁剪</button>
        </div>

        <!-- 处理中遮罩 -->
        <div v-if="processing" class="absolute inset-0 bg-black/40 flex items-center justify-center text-xs text-white">
          处理中…
        </div>
      </div>

      <p class="mt-1.5 sm:mt-2 text-[10px] sm:text-[11px] text-gray-300 shrink-0 text-center px-2">双指捏合缩放 · 轻点画面关闭 · Ctrl + 滚轮缩放 · 放大后可拖拽平移 · Esc 关闭</p>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onUnmounted, reactive, ref, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  src: { type: String, default: '' },
  name: { type: String, default: '' },
  mimeType: { type: String, default: '' },
  hasPrev: { type: Boolean, default: false },
  hasNext: { type: Boolean, default: false },
  indexLabel: { type: String, default: '' },
})
const emit = defineEmits(['close', 'prev', 'next'])

const stageEl = ref(null)
const imgEl = ref(null)
const currentSrc = ref('')
const zoom = ref(1)
const panX = ref(0)
const panY = ref(0)
const cropMode = ref(false)
const cropRect = ref(null)
const cropHint = ref('')
const processing = ref(false)
const dragging = ref(false)
const imgRect = reactive({ left: 0, top: 0, width: 0, height: 0 })

const MIN_ZOOM = 0.2
const MAX_ZOOM = 8

/** 组件内部生成的 blob URL（关闭/替换时统一回收） */
let ownedUrls = []
let dragState = null
let observer = null
/** 轻点关闭检测状态（触屏轻点画面 / 遮罩关闭；拖动平移、裁剪框选不关闭） */
let tapState = null
/** 多指触控：双指捏合缩放 */
const activePointers = new Map()
let pinchState = null

function trackUrl(url) {
  if (url) ownedUrls.push(url)
  return url
}
function revokeUrl(url) {
  if (!url) return
  try { URL.revokeObjectURL(url) } catch (_) {}
  ownedUrls = ownedUrls.filter((u) => u !== url)
}
function revokeAllOwned() {
  for (const u of ownedUrls) {
    try { URL.revokeObjectURL(u) } catch (_) {}
  }
  ownedUrls = []
}

const imgStyle = computed(() => {
  if (cropMode.value) {
    // 裁剪模式缩放固定 1:1 便于精确框选
    return { transform: 'none' }
  }
  return {
    transform: `translate(${panX.value}px, ${panY.value}px) scale(${zoom.value})`,
    transition: dragging.value ? 'none' : 'transform 0.12s ease-out',
  }
})

const cropBoxStyle = computed(() => {
  if (!cropRect.value) return { display: 'none' }
  const { x, y, w, h } = cropRect.value
  return {
    left: `${imgRect.left + x * imgRect.width}px`,
    top: `${imgRect.top + y * imgRect.height}px`,
    width: `${w * imgRect.width}px`,
    height: `${h * imgRect.height}px`,
  }
})
const cropSizeStyle = computed(() => {
  if (!cropRect.value) return { display: 'none' }
  const { x, y, w, h } = cropRect.value
  const left = imgRect.left + x * imgRect.width
  const top = imgRect.top + y * imgRect.height + h * imgRect.height + 4
  return { left: `${left}px`, top: `${top}px` }
})
const cropPixelLabel = computed(() => {
  if (!cropRect.value || !imgRect.width) return ''
  const nw = imgEl.value?.naturalWidth || imgRect.width
  const nh = imgEl.value?.naturalHeight || imgRect.height
  const w = Math.max(1, Math.round(cropRect.value.w * nw))
  const h = Math.max(1, Math.round(cropRect.value.h * nh))
  return `${w} × ${h}`
})

function handleClass(h) {
  return {
    'left-[-5px] top-[-5px] cursor-nwse-resize': h === 1,
    'right-[-5px] top-[-5px] cursor-nesw-resize': h === 2,
    'left-[-5px] bottom-[-5px] cursor-nesw-resize': h === 3,
    'right-[-5px] bottom-[-5px] cursor-nwse-resize': h === 4,
  }
}

function updateImgRect() {
  const el = imgEl.value
  const stage = stageEl.value
  if (!el || !stage) return
  const ir = el.getBoundingClientRect()
  const sr = stage.getBoundingClientRect()
  imgRect.left = ir.left - sr.left
  imgRect.top = ir.top - sr.top
  imgRect.width = ir.width
  imgRect.height = ir.height
}

function onImageLoad() {
  nextTick(updateImgRect)
}

function resetState() {
  zoom.value = 1
  panX.value = 0
  panY.value = 0
  cropMode.value = false
  cropRect.value = null
  cropHint.value = ''
  processing.value = false
  dragging.value = false
  dragState = null
  tapState = null
  activePointers.clear()
  pinchState = null
}

function initFromProps() {
  revokeAllOwned()
  resetState()
  currentSrc.value = props.src || ''
  nextTick(updateImgRect)
}

watch(
  () => [props.open, props.src],
  ([isOpen]) => {
    if (isOpen) {
      initFromProps()
      bindGlobal()
    } else {
      unbindGlobal()
      revokeAllOwned()
      currentSrc.value = ''
      resetState()
    }
  },
  { immediate: true },
)

function bindGlobal() {
  window.addEventListener('keydown', onWindowKeydown, true)
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false })
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerUp)
  window.addEventListener('resize', updateImgRect)
  nextTick(() => {
    if (stageEl.value && typeof ResizeObserver !== 'undefined') {
      observer?.disconnect()
      observer = new ResizeObserver(() => updateImgRect())
      observer.observe(stageEl.value)
    }
  })
}
function unbindGlobal() {
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  window.removeEventListener('resize', updateImgRect)
  observer?.disconnect()
  observer = null
}

function onWindowKeydown(e) {
  if (!props.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    if (cropMode.value) cancelCrop()
    else close()
    return
  }
  if (!cropMode.value && e.key === 'ArrowLeft' && props.hasPrev) {
    e.preventDefault()
    e.stopPropagation()
    emit('prev')
    return
  }
  if (!cropMode.value && e.key === 'ArrowRight' && props.hasNext) {
    e.preventDefault()
    e.stopPropagation()
    emit('next')
    return
  }
  // Ctrl + +/- 缩放（非必须但便于无鼠标操作）
  if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
    e.preventDefault()
    stepZoom(1)
  } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
    e.preventDefault()
    stepZoom(-1)
  }
}

function onWheel(e) {
  if (!props.open) return
  // 仅 Ctrl + 滚轮触发缩放；普通滚轮不处理，也不阻止页面滚动
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  if (cropMode.value) return
  const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
  setZoom(zoom.value * factor)
}

// wheel 必须使用 passive:false 才能可靠 preventDefault（避免触发浏览器页面缩放）
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      nextTick(() => {
        if (stageEl.value) {
          stageEl.value.addEventListener('wheel', onWheel, { passive: false })
        }
      })
    } else if (stageEl.value) {
      stageEl.value.removeEventListener('wheel', onWheel)
    }
  },
  { immediate: true },
)

function close() {
  emit('close')
}
/** 工具栏 / 裁剪条 / 按钮等交互控件区域，点击不触发「轻点关闭」 */
function isUiTarget(target) {
  return !!target?.closest?.('[data-preview-toolbar], [data-preview-crop-bar], button, input, select, label, a')
}
function onBackdropClick(e) {
  // 鼠标点击遮罩空白处关闭（弹窗内容区域已 stopPropagation）
  if (e.target === e.currentTarget && !cropMode.value) close()
}
function onRootPointerDown(e) {
  if (!props.open) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (isUiTarget(e.target)) return
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (activePointers.size >= 2) {
    tapState = null
    if (!cropMode.value && !processing.value) startPinch()
    return
  }
  tapState = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }
}
function startPinch() {
  const pts = [...activePointers.values()]
  const stage = stageEl.value
  if (pts.length < 2 || !stage) return
  const rect = stage.getBoundingClientRect()
  const a = pts[0]
  const b = pts[1]
  const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  pinchState = {
    startDist: dist,
    startZoom: zoom.value,
    rect,
    cx,
    cy,
    anchorX: ((mid.x - cx) - panX.value) / zoom.value,
    anchorY: ((mid.y - cy) - panY.value) / zoom.value,
  }
  dragging.value = true
  dragState = null
}
function updatePinch() {
  if (!pinchState) return
  const pts = [...activePointers.values()]
  if (pts.length < 2) return
  const [a, b] = pts
  const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const st = pinchState
  const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, st.startZoom * (dist / st.startDist)))
  zoom.value = Math.round(nextZoom * 100) / 100
  if (zoom.value <= 1) {
    panX.value = 0
    panY.value = 0
  } else {
    panX.value = (mid.x - st.cx) - st.anchorX * zoom.value
    panY.value = (mid.y - st.cy) - st.anchorY * zoom.value
  }
}
function endPinch() {
  if (!pinchState) return
  pinchState = null
  if (!dragState) dragging.value = false
}
function onRootPointerUp(e) {
  activePointers.delete(e.pointerId)
  if (pinchState) {
    endPinch()
    return
  }
  if (!tapState || e.pointerId !== tapState.id) return
  const st = tapState
  tapState = null
  if (processing.value || cropMode.value || st.moved) return
  const dx = e.clientX - st.x
  const dy = e.clientY - st.y
  if (Math.hypot(dx, dy) > 10) return
  if (performance.now() - st.t > 600) return
  // 触屏 / 触控笔：轻点画面任意位置（除工具条按钮）直接关闭预览
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    close()
    return
  }
  // 鼠标：点击遮罩空白处关闭（点击图片/舞台不关闭，避免误触）
  if (e.target === e.currentTarget) close()
}
function onRootPointerCancel(e) {
  activePointers.delete(e.pointerId)
  if (pinchState) endPinch()
  tapState = null
}

function setZoom(next) {
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
  zoom.value = Math.round(clamped * 100) / 100
  if (zoom.value <= 1) {
    panX.value = 0
    panY.value = 0
  }
}
function stepZoom(dir) {
  if (cropMode.value) return
  setZoom(zoom.value * (dir > 0 ? 1.2 : 1 / 1.2))
}

async function rotate(delta) {
  if (processing.value || !currentSrc.value) return
  if (cropMode.value) cancelCrop()
  try {
    processing.value = true
    const img = await loadImage(currentSrc.value)
    const canvas = renderToCanvas(img, delta, null)
    const blob = await canvasToBlob(canvas)
    const url = URL.createObjectURL(blob)
    trackUrl(url)
    const prev = currentSrc.value
    currentSrc.value = url
    zoom.value = 1
    panX.value = 0
    panY.value = 0
    if (prev && prev.startsWith('blob:') && prev !== props.src && ownedUrls.includes(prev)) {
      revokeUrl(prev)
    }
    await nextTick()
    updateImgRect()
  } catch (err) {
    console.error('[ImagePreview] 旋转失败:', err)
  } finally {
    processing.value = false
  }
}

// ---------- 拖拽平移 / 裁剪框选（Pointer Events，支持触屏） ----------
function onStagePointerDown(e) {
  if (!props.open) return
  if (isUiTarget(e.target)) return
  if (activePointers.size >= 2 || pinchState) return
  if (cropMode.value) {
    startCropSelection(e)
    return
  }
  if (zoom.value <= 1) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  dragging.value = true
  dragState = {
    mode: 'pan',
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    origPanX: panX.value,
    origPanY: panY.value,
  }
  try { stageEl.value?.setPointerCapture?.(e.pointerId) } catch (_) {}
  if (e.cancelable) e.preventDefault()
}
function onWindowPointerMove(e) {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  if (pinchState) {
    updatePinch()
    if (e.cancelable) e.preventDefault()
    return
  }
  if (tapState && e.pointerId === tapState.id) {
    if (Math.hypot(e.clientX - tapState.x, e.clientY - tapState.y) > 10) tapState.moved = true
  }
  if (!dragState) return
  if (dragState.pointerId != null && e.pointerId !== dragState.pointerId) return
  if (dragState.mode === 'pan') {
    panX.value = dragState.origPanX + (e.clientX - dragState.startX)
    panY.value = dragState.origPanY + (e.clientY - dragState.startY)
    if (e.cancelable) e.preventDefault()
  } else if (dragState.mode === 'crop') {
    updateCropSelection(e)
    if (e.cancelable) e.preventDefault()
  }
}
function onWindowPointerUp(e) {
  activePointers.delete(e.pointerId)
  if (pinchState) {
    endPinch()
    return
  }
  if (!dragState) return
  if (dragState.pointerId != null && e.pointerId !== dragState.pointerId) return
  if (dragState.mode === 'pan') {
    dragging.value = false
    dragState = null
  } else if (dragState.mode === 'crop') {
    dragState = null
    // 选区过小视为误点击，清除重新框选
    if (cropRect.value && (cropRect.value.w < 0.01 || cropRect.value.h < 0.01)) {
      cropRect.value = null
    }
  }
}

// ---------- 裁剪 ----------
function startCropSelection(e) {
  if (processing.value) return
  const rect = getImgRectClient()
  if (!rect) return
  // 仅允许从图片范围内开始框选，避免点空白处误建选区
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return
  const pt = toNormalized(e.clientX, e.clientY, rect)
  if (!pt) return
  dragState = { mode: 'crop', pointerId: e.pointerId, startX: pt.x, startY: pt.y, startClientX: e.clientX, startClientY: e.clientY }
  cropRect.value = { x: pt.x, y: pt.y, w: 0, h: 0 }
  cropHint.value = ''
  if (e.cancelable) e.preventDefault()
}
function getImgRectClient() {
  const el = imgEl.value
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  return r
}
function toNormalized(clientX, clientY, rect) {
  const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
  return { x, y }
}
function updateCropSelection(e) {
  const rect = getImgRectClient()
  if (!rect || !dragState) return
  const pt = toNormalized(e.clientX, e.clientY, rect)
  const x = Math.min(dragState.startX, pt.x)
  const y = Math.min(dragState.startY, pt.y)
  const w = Math.abs(pt.x - dragState.startX)
  const h = Math.abs(pt.y - dragState.startY)
  cropRect.value = { x, y, w, h }
}

function toggleCropMode() {
  if (processing.value) return
  if (cropMode.value) {
    cancelCrop()
    return
  }
  cropHint.value = ''
  zoom.value = 1
  panX.value = 0
  panY.value = 0
  cropMode.value = true
  cropRect.value = null
  nextTick(updateImgRect)
}
function cancelCrop() {
  cropMode.value = false
  cropRect.value = null
  cropHint.value = ''
  dragState = null
  nextTick(updateImgRect)
}

async function confirmCrop() {
  if (!cropRect.value || processing.value) return
  if (cropRect.value.w < 0.01 || cropRect.value.h < 0.01) {
    cropHint.value = '请框选有效区域'
    return
  }
  try {
    processing.value = true
    cropHint.value = ''
    const img = await loadImage(currentSrc.value)
    const canvas = renderToCanvas(img, 0, cropRect.value)
    const blob = await canvasToBlob(canvas)
    const url = URL.createObjectURL(blob)
    trackUrl(url)
    const prev = currentSrc.value
    currentSrc.value = url
    // 回收上一张组件生成的裁剪/旋转中间图
    if (prev && prev.startsWith('blob:') && ownedUrls.includes(prev) && prev !== props.src) {
      revokeUrl(prev)
    }
    cropMode.value = false
    cropRect.value = null
    zoom.value = 1
    panX.value = 0
    panY.value = 0
    await nextTick()
    updateImgRect()
  } catch (err) {
    console.error('[ImagePreview] 裁剪失败:', err)
    cropHint.value = '裁剪失败，请重试'
  } finally {
    processing.value = false
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = src
  })
}

/** 将图片按旋转角度与归一化裁剪区域绘制到 canvas */
function renderToCanvas(img, rot, cropNorm) {
  const deg = ((rot % 360) + 360) % 360
  const swap = deg === 90 || deg === 270
  const fullW = swap ? img.naturalHeight : img.naturalWidth
  const fullH = swap ? img.naturalWidth : img.naturalHeight
  const fullCanvas = document.createElement('canvas')
  fullCanvas.width = Math.max(1, fullW)
  fullCanvas.height = Math.max(1, fullH)
  const ctx = fullCanvas.getContext('2d')
  ctx.save()
  ctx.translate(fullW / 2, fullH / 2)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  ctx.restore()

  if (!cropNorm) return fullCanvas
  const sx = Math.round(cropNorm.x * fullW)
  const sy = Math.round(cropNorm.y * fullH)
  const sw = Math.max(1, Math.round(cropNorm.w * fullW))
  const sh = Math.max(1, Math.round(cropNorm.h * fullH))
  const cropped = document.createElement('canvas')
  cropped.width = sw
  cropped.height = sh
  cropped.getContext('2d').drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh)
  return cropped
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('导出图片失败'))
      }, 'image/png')
    } catch (err) {
      reject(err)
    }
  })
}

async function downloadCurrent() {
  if (!currentSrc.value || processing.value) return
  try {
    processing.value = true
    let blob
    // 裁剪/旋转结果已烘焙进 currentSrc，直接取当前图片字节即可
    if (currentSrc.value.startsWith('blob:')) {
      blob = await (await fetch(currentSrc.value)).blob()
      if (!blob.type && props.mimeType) blob = new Blob([blob], { type: props.mimeType })
    } else {
      const img = await loadImage(currentSrc.value)
      blob = await canvasToBlob(renderToCanvas(img, 0, null))
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = props.name || 'image.png'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  } catch (err) {
    console.error('[ImagePreview] 下载失败:', err)
  } finally {
    processing.value = false
  }
}

onUnmounted(() => {
  unbindGlobal()
  if (stageEl.value) stageEl.value.removeEventListener('wheel', onWheel)
  revokeAllOwned()
})

defineExpose({ close })
</script>

<style scoped>
.preview-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1;
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  transition: background-color 0.15s ease;
}
.preview-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.22);
}
.preview-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
@media (max-width: 640px) {
  .preview-btn {
    min-width: 34px;
    height: 34px;
    padding: 0 7px;
    font-size: 13px;
  }
}
</style>
