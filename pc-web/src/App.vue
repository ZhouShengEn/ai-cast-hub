<template>
  <!--
    布局已抽到 MainLayout：PC 保持原有左栏 + 右内容；
    移动端自动切换为顶部汉堡栏 + 浮层侧边栏。
  -->
  <MainLayout>
    <router-view v-slot="{ Component }">
      <transition name="fade" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>
  </MainLayout>

  <!-- 全局 Toast：右下角轻量悬浮提示，不遮挡主内容 -->
  <TransitionGroup
    tag="div"
    name="toast"
    class="fixed bottom-5 right-5 z-[70] flex flex-col items-end gap-2 pointer-events-none"
  >
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="pointer-events-auto flex items-start gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white/95 text-xs text-gray-700 shadow-sm max-w-[calc(100vw-2.5rem)] sm:max-w-xs"
    >
      <span class="mt-1 w-1.5 h-1.5 rounded-full shrink-0" :class="toastDotClass(toast.type)"></span>
      <span class="leading-relaxed break-words">{{ toast.message }}</span>
    </div>
  </TransitionGroup>
</template>

<script setup>
import { ref, provide, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWebSocket } from './composables/useWebSocket'
import { useDeviceStore } from './stores/device'
import { useMessageStore } from './stores/message'
import { useMessageTransfer } from './composables/useMessageTransfer'
import { useUiStore } from './stores/ui'
import { useAntiTheft } from './composables/useAntiTheft'
import MainLayout from './layout/MainLayout.vue'
import { findShortcutForEvent, loadShortcuts } from './utils/shortcuts'

const route = useRoute()
const router = useRouter()
const deviceStore = useDeviceStore()
const messageStore = useMessageStore()
const uiStore = useUiStore()
const { connect: wsConnect, disconnect: wsDisconnect, onMessage, offMessage } = useWebSocket()
const { startListening: startMessageListening, disconnect: disconnectMessageChannel } = useMessageTransfer()

/**
 * 设备连接状态。
 * 通过 provide 注入给 MainLayout 渲染侧边栏底部状态点，保持原有逻辑不变。
 */
const deviceConnected = ref(false)

// 监听路由变化，更新消息页面查看状态
watch(() => route.path, (newPath) => {
  messageStore.setViewing(newPath === '/message')
}, { immediate: false })

// ============================================================
// 全局 WebSocket 连接管理（应用级，不随页面切换断开）
// ============================================================

/** 收到设备绑定通知 */
async function onDeviceBound(msg) {
  console.log('[App] 收到设备绑定通知:', msg)
  const deviceName = msg?.payload?.device?.deviceName || '新设备'
  showToast(`设备「${deviceName}」已连接`, 'success')
  deviceConnected.value = true
  try {
    await deviceStore.fetchDeviceList()
  } catch (_) {}
}

/**
 * 收到自动重连通知（设备重新上线，后端按持久化的绑定关系自动恢复配对）
 *
 * 无需用户任何操作：App 端只要重新连上 WS（已通过传输密钥鉴权），
 * 后端就会向双方推送本事件，Web 端据此把「待重连」改回「在线」。
 */
function onDeviceRebind(msg) {
  const payload = msg?.payload || {}
  console.log('[App] 收到 device_rebind:', payload)
  if (!payload.deviceUuid) return
  deviceStore.applyRebind(payload)
  const name = payload.deviceName || '设备'
  showToast(`「${name}」已重新连接，绑定自动恢复`, 'success')
}

/** 收到设备解绑通知 */
async function onDeviceUnbound(msg) {
  console.log('[App] 收到设备解绑通知:', msg)
  const auto = msg?.payload?.reason === 'auto'
  showToast(auto ? '对方设备离线超过10分钟，已自动解除绑定' : '设备绑定已解除', 'warning')
  try {
    await deviceStore.fetchDeviceList()
    deviceConnected.value = deviceStore.pairedDevices.length > 0
  } catch (_) {}
}

/** 收到设备上下线状态通知 */
function onDeviceStatus(msg) {
  const payload = msg?.payload || {}
  const uuid = payload.deviceUuid
  const online = payload.status === 'online'
  if (!uuid) return
  console.log('[App] 收到设备状态变更:', uuid, payload.status)
  deviceStore.setDeviceOnline(uuid, online)
  const name = deviceStore.pairedDevices.find(
    (d) => (d.uuid || d.id || d.deviceUuid) === uuid,
  )?.name || '设备'
  if (online) {
    showToast(`「${name}」已上线`, 'success')
  } else {
    showToast(`「${name}」已离线`, 'warning')
  }
}

// ============================================================
// 全局快捷键跳转（可在「设置 → 快捷键配置」自定义/重置）
// ============================================================

function isEditableTarget(target) {
  if (!target) return false
  const tag = String(target.tagName || '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return false
}

function onGlobalShortcutKeydown(event) {
  if (event.defaultPrevented || event.isComposing) return
  // 输入框/文本域/可编辑区域中不触发，避免影响正常输入
  if (isEditableTarget(event.target)) return
  // 图片预览弹窗打开时不触发全局跳转
  if (typeof document !== 'undefined' && document.querySelector('[data-image-preview-modal]')) return
  const def = findShortcutForEvent(event)
  if (!def) return
  event.preventDefault()
  event.stopPropagation()
  if (route.path === def.path) return
  router.push(def.path).catch(() => {})
}

onMounted(async () => {
  // 初始化快捷键配置缓存 + 注册全局监听
  loadShortcuts()
  window.addEventListener('keydown', onGlobalShortcutKeydown, true)

  // 确保有 UUID
  if (!localStorage.getItem('deviceUuid')) {
    localStorage.setItem('deviceUuid', crypto.randomUUID())
  }

  // 确保设备已注册
  try {
    await deviceStore.fetchDeviceInfo()
  } catch (err) {
    console.log('[App] 获取设备信息失败，尝试注册:', err.message)
    try {
      const name = `PC-${navigator.platform || 'Web'}`
      await deviceStore.registerDevice(name)
    } catch (_) {}
  }

  // 检查是否有已绑定设备
  try {
    await deviceStore.fetchDeviceList()
    deviceConnected.value = deviceStore.pairedDevices.length > 0
  } catch (_) {}

  // 全局生成连接码（仅一次，切 Tab 不重新生成）
  await deviceStore.generatePairCode()

  // 注册 WS 监听并建立连接（全局唯一）
  onMessage('device_bound', onDeviceBound)
  onMessage('device_unbound', onDeviceUnbound)
  onMessage('device_status', onDeviceStatus)
  onMessage('device_rebind', onDeviceRebind)
  wsConnect()

  // 全局启动消息通道监听（无论是否在消息页面都能收到消息）
  startMessageListening()

  // 全局启用防盗/定位监听（关键修复 P3-3）：
  // 此前 useAntiTheft 仅在 AntiTheftPanel 挂载时才实例化，其 device_location_update
  // 监听器与「配对即请求定位」的 watch 不激活，导致 Web 端必须打开消息/防盗页才能看到
  // 手机定位——表现为「进消息界面才能定位」。这里在 App 启动即实例化，使其全局常驻监听，
  // 手机绑定后立即可见防盗与定位，完全不依赖消息界面。
  useAntiTheft()

  // 注册视口监听：窗口尺寸变化时自动切换 PC / 移动端布局模式
  uiStore.bindViewportListener()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalShortcutKeydown, true)
  offMessage('device_bound', onDeviceBound)
  offMessage('device_unbound', onDeviceUnbound)
  offMessage('device_status', onDeviceStatus)
  offMessage('device_rebind', onDeviceRebind)
  disconnectMessageChannel()
  wsDisconnect()
  uiStore.unbindViewportListener()
})

// ============================================================
// 全局 Toast 通知系统
// ============================================================

/** Toast 消息列表 */
const toasts = ref([])
let toastIdCounter = 0

/** 显示 Toast 通知 */
function showToast(message, type = 'info', duration = 2600) {
  const id = ++toastIdCounter
  toasts.value.push({ id, message, type })
  // 同时最多保留 3 条，避免连续操作堆成一长条
  if (toasts.value.length > 3) toasts.value.splice(0, toasts.value.length - 3)
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }, duration)
}

/** 轻量状态点颜色 */
function toastDotClass(type) {
  const map = {
    success: 'bg-emerald-500',
    error: 'bg-red-500',
    warning: 'bg-amber-500',
    info: 'bg-primary-500',
  }
  return map[type] || map.info
}

// 通过 provide 将 showToast 和 deviceConnected 提供给子组件
provide('showToast', showToast)
provide('deviceConnected', deviceConnected)
</script>

<style scoped>
/* 路由过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Toast 过渡动画 */
.toast-enter-active {
  transition: all 0.3s ease-out;
}
.toast-leave-active {
  transition: all 0.2s ease-in;
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.toast-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
