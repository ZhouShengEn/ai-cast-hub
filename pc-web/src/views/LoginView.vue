<template>
  <div class="min-h-full flex items-center justify-center p-4 bg-surface-50">
    <div class="w-full max-w-sm">
      <!-- 品牌区 -->
      <div class="text-center mb-6">
        <h1 class="text-2xl font-bold tracking-wide">
          <span class="text-primary-500">AI</span> Cast Hub
        </h1>
        <p class="text-sm text-gray-500 mt-1">登录后使用 AI 对话、消息留存、文档与服务器监控</p>
      </div>

      <div class="rounded-2xl border border-surface-200 bg-white shadow-sm overflow-hidden">
        <!-- 登录 / 注册切换 -->
        <div class="flex border-b border-surface-100" role="tablist">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            class="flex-1 py-3 text-sm font-medium transition-colors"
            :class="mode === tab.id ? 'text-primary-600 border-b-2 border-primary-500 -mb-px' : 'text-gray-500 hover:text-gray-800'"
            :aria-selected="mode === tab.id"
            :data-auth-tab="tab.id"
            @click="switchMode(tab.id)"
          >{{ tab.label }}</button>
        </div>

        <form class="p-5 space-y-4" novalidate @submit.prevent="submit">
          <div>
            <label for="auth-username" class="block text-xs text-gray-500 mb-1">用户名</label>
            <input
              id="auth-username"
              v-model.trim="username"
              type="text"
              autocomplete="username"
              maxlength="32"
              placeholder="3–32 位，中英文、数字、下划线"
              class="w-full px-3 py-2.5 rounded-lg border text-sm outline-none transition-colors focus:border-primary-500"
              :class="fieldError('username') ? 'border-red-400' : 'border-surface-200'"
              data-auth-username
            />
          </div>

          <div>
            <label for="auth-password" class="block text-xs text-gray-500 mb-1">密码</label>
            <div class="relative">
              <input
                id="auth-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                maxlength="72"
                placeholder="至少 6 位"
                class="w-full px-3 py-2.5 pr-14 rounded-lg border text-sm outline-none transition-colors focus:border-primary-500"
                :class="fieldError('password') ? 'border-red-400' : 'border-surface-200'"
                data-auth-password
              />
              <button
                type="button"
                class="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-xs text-gray-400 hover:text-gray-700 rounded"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                @click="showPassword = !showPassword"
              >{{ showPassword ? '隐藏' : '显示' }}</button>
            </div>
          </div>

          <p v-if="error" class="text-xs text-red-500 leading-relaxed" data-auth-error>{{ error }}</p>

          <button
            type="submit"
            class="w-full py-2.5 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            :disabled="loading"
            data-auth-submit
          >{{ loading ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录' }}</button>
        </form>
      </div>

      <p class="text-center text-xs text-gray-400 mt-4">
        登录状态会保存在当前浏览器中，直到你主动退出。
        <router-link to="/" class="text-primary-600 hover:underline ml-1">先去看看投屏与消息</router-link>
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const tabs = [
  { id: 'login', label: '登录' },
  { id: 'register', label: '注册' },
]
const mode = ref('login')
const username = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')

if (route.query.expired === '1') {
  error.value = '登录已失效，请重新登录'
}

function switchMode(id) {
  mode.value = id
  error.value = ''
}

function fieldError(name) {
  if (!error.value || !submitted) return false
  return invalidField === name
}

let submitted = false
let invalidField = ''

async function submit() {
  error.value = ''
  invalidField = ''
  submitted = true

  if (username.value.length < 3 || username.value.length > 32) {
    invalidField = 'username'
    error.value = '用户名需为 3–32 位，仅支持中英文、数字、下划线和短横线'
    return
  }
  if (password.value.length < 6) {
    invalidField = 'password'
    error.value = '密码长度至少 6 位'
    return
  }

  loading.value = true
  try {
    if (mode.value === 'login') {
      await auth.login(username.value, password.value)
    } else {
      await auth.register(username.value, password.value)
    }
    // 回到登录前想访问的页面（仅接受站内路径）
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
    router.replace(redirect)
  } catch (err) {
    error.value = err.message || (mode.value === 'login' ? '登录失败' : '注册失败')
  } finally {
    loading.value = false
  }
}
</script>
