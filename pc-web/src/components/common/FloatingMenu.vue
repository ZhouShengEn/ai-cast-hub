<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="menuEl"
      v-bind="$attrs"
      class="md-floating-menu"
      :class="{ 'is-placed': placed }"
      :style="menuStyle"
      @mousedown.stop
      @click.stop
      @contextmenu.stop
    >
      <slot />
    </div>
  </Teleport>
</template>

<script setup>
/**
 * 浮层菜单：渲染到 body 并用 fixed 定位，避免被父级的 overflow-hidden / 滚动容器裁切，
 * 也不会被后面的兄弟面板（大纲、文件列表等）盖住。展开时自动避开视口边缘，放不下时向上翻转。
 */
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'

defineOptions({ inheritAttrs: false, name: 'FloatingMenu' })

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 触发按钮元素，或返回元素的函数 */
  anchor: { type: [Object, Function], default: null },
  /** 菜单与触发按钮的对齐方式 */
  align: { type: String, default: 'left' }, // left | right
  gap: { type: Number, default: 4 },
})

const emit = defineEmits(['close'])

const menuEl = ref(null)
const placed = ref(false)
const menuStyle = ref({ position: 'fixed', left: '0', top: '0', visibility: 'hidden' })
const MARGIN = 8

function getAnchor() {
  const a = props.anchor
  if (typeof a === 'function') return a()
  return a && a.$el ? a.$el : a
}

function place() {
  const anchor = getAnchor()
  const el = menuEl.value
  if (!anchor || !el) return
  const ar = anchor.getBoundingClientRect()
  // 触发按钮已隐藏（例如文件树行操作栏在鼠标移开后收起）时保持原位，不跳到角落
  if (!ar.width && !ar.height) return
  const rect = el.getBoundingClientRect()
  const vw = window.innerWidth || document.documentElement.clientWidth
  const vh = window.innerHeight || document.documentElement.clientHeight
  let left = props.align === 'right' ? ar.right - rect.width : ar.left
  left = Math.max(MARGIN, Math.min(left, vw - rect.width - MARGIN))
  let top = ar.bottom + props.gap
  if (top + rect.height > vh - MARGIN) {
    const above = ar.top - props.gap - rect.height
    top = above >= MARGIN ? above : Math.max(MARGIN, vh - rect.height - MARGIN)
  }
  menuStyle.value = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    visibility: 'visible',
  }
  placed.value = true
}

function onViewportChange() {
  if (props.open) place()
}
function onKeydown(event) {
  if (event.key === 'Escape' && props.open) emit('close')
}

function bind() {
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('keydown', onKeydown)
}
function unbind() {
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('keydown', onKeydown)
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      placed.value = false
      menuStyle.value = { position: 'fixed', left: '0', top: '0', visibility: 'hidden' }
      bind()
      await nextTick()
      place()
    } else {
      placed.value = false
      unbind()
    }
  },
  { immediate: true },
)

onBeforeUnmount(unbind)
</script>

<style scoped>
.md-floating-menu {
  position: fixed;
  z-index: 120;
  min-width: 156px;
  max-width: min(320px, calc(100vw - 16px));
  max-height: min(360px, calc(100vh - 16px));
  overflow-y: auto;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.06);
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
  transform-origin: top left;
  transition: opacity 0.14s ease, transform 0.14s ease;
}
.md-floating-menu.is-placed {
  opacity: 1;
  transform: none;
}
</style>
