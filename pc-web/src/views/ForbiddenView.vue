<template>
  <div class="h-full min-h-full flex items-center justify-center p-6" data-forbidden-page>
    <div class="w-full max-w-md rounded-2xl border border-surface-200 bg-white p-8 text-center shadow-sm">
      <div class="mx-auto w-14 h-14 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center text-2xl">🔒</div>
      <h1 class="mt-4 text-xl font-bold text-surface-900">无权访问</h1>
      <p class="mt-2 text-sm text-gray-500 leading-relaxed">
        当前账号没有访问该页面的权限{{ fromPath ? `（${fromPath}）` : '' }}，仅系统管理员可访问。
      </p>
      <div class="mt-6 flex items-center justify-center gap-2">
        <router-link
          to="/"
          class="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors"
          data-forbidden-home
        >返回首页</router-link>
        <button
          type="button"
          class="px-4 py-2 rounded-lg border border-surface-200 text-gray-600 text-sm hover:bg-surface-50 transition-colors"
          @click="goBack"
        >返回上一页</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const fromPath = computed(() => (typeof route.query.from === 'string' ? route.query.from : ''))

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}
</script>
