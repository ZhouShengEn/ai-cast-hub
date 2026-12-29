import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './assets/styles/main.css'
import './assets/styles/components.css'
import './assets/darkroom-palette.css'
import './assets/darkroom-theme.css'
import './assets/darkroom-bridge.css'
import { notifyServerUnavailable } from './composables/useServerUnavailable'

// 原生 fetch（流式对话 / 附件 / 下载 / 磁力流等）绕开 axios，网络层失败时同样触发一次全局提示
if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const rawFetch = window.fetch.bind(window)
  window.fetch = (...args) => rawFetch(...args).catch((err) => {
    const first = args[0]
    const url = String(typeof first === 'string' ? first : (first && first.url) || '')
    if (/^\/api\/|https?:\/\/[^/]+\/api\//.test(url)) notifyServerUnavailable()
    throw err
  })
}

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
