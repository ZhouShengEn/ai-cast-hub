<template>
  <!-- 上传按钮：渐变圆角方块 + 向上托盘箭头 + 右上角加号角标 -->
  <button
    type="button"
    class="upload-btn group relative shrink-0 w-10 h-10 rounded-xl text-white
           bg-gradient-to-br from-sky-400 via-indigo-400 to-violet-500
           shadow-sm shadow-indigo-200/80
           hover:shadow-md hover:shadow-indigo-300/80 hover:-translate-y-px
           active:translate-y-0 active:scale-95
           transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none
           focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
    :disabled="disabled"
    :aria-label="title || '上传文件'"
    :title="title"
  >
    <span class="absolute inset-0 rounded-xl bg-white/0 group-hover:bg-white/15 transition-colors"></span>
    <svg class="relative w-[22px] h-[22px] mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <!-- 托盘 -->
      <path class="origin-center transition-transform duration-200 group-hover:translate-y-[1px]" d="M4.5 14.5v3.2a2.3 2.3 0 0 0 2.3 2.3h10.4a2.3 2.3 0 0 0 2.3-2.3v-3.2" />
      <!-- 箭头 -->
      <path class="origin-center transition-transform duration-200 group-hover:-translate-y-[2px]" d="M12 15.2V5.2" />
      <path class="origin-center transition-transform duration-200 group-hover:-translate-y-[2px]" d="M7.8 9.2 12 5l4.2 4.2" />
    </svg>
    <!-- 加号角标 -->
    <span class="absolute -top-1 -right-1 w-[15px] h-[15px] rounded-full bg-white text-violet-500 ring-2 ring-white text-[11px] leading-none font-bold flex items-center justify-center shadow-sm">
      <svg class="w-2 h-2" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M6 2.2v7.6M2.2 6h7.6" />
      </svg>
    </span>
  </button>
</template>

<script setup>
defineProps({
  title: { type: String, default: '上传文件' },
  disabled: { type: Boolean, default: false },
})
</script>
