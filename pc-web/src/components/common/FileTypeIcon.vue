<template>
  <span
    class="inline-flex items-center justify-center rounded-md font-bold tracking-tight select-none shrink-0 shadow-sm"
    :class="[info.bg, info.fg, sizeClass]"
    :title="info.ext ? `${info.ext} 文件` : '文件'"
    :data-file-type="info.key"
  >
    <span :class="badgeTextClass">{{ info.badge }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { getFileTypeInfo } from '../../utils/fileType'

const props = defineProps({
  name: { type: String, default: '' },
  mimeType: { type: String, default: '' },
  size: { type: String, default: 'md' }, // sm | md | lg
})

const info = computed(() => getFileTypeInfo(props.name, props.mimeType))

const sizeClass = computed(() => {
  if (props.size === 'sm') return 'w-7 h-7 text-[9px]'
  if (props.size === 'lg') return 'w-12 h-12 text-xs'
  return 'w-9 h-9 text-[10px]'
})
const badgeTextClass = computed(() => (props.size === 'sm' ? '' : 'px-0.5 leading-none'))
</script>
