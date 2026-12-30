<template>
  <DarkroomShell :device-status-text="shellDeviceStatus" @plain-tool="onPlainTool">
  <div class="flex h-screen w-full overflow-hidden dr-app">
    <div v-show="isPlain" class="dr-plain-host">
    <!--
      移动端顶部栏：窄屏（≤ 900px，与暗房外壳移动断点一致）显示。
      PC 端不渲染，因此 PC 布局与改造前完全一致。
    -->
    <header
      v-if="narrow"
      class="plain-topbar fixed top-0 inset-x-0 z-30 h-14 flex items-center gap-3 px-4
             bg-surface-800 text-white"
    >
      <button
        type="button"
        class="w-10 h-10 shrink-0 flex items-center justify-center rounded-lg
               hover:bg-white/10 active:bg-white/20 transition-colors"
        :aria-label="ui.isSidebarOpen ? '关闭菜单' : '打开菜单'"
        :aria-expanded="ui.isSidebarOpen"
        aria-controls="app-sidebar"
        @click="ui.toggleSidebar()"
      >
        <!-- 汉堡图标：三条横线，展开时上下两条旋转成 X -->
        <span class="relative block w-5 h-4">
          <span
            class="absolute left-0 top-0 h-0.5 w-5 rounded bg-white
                   transition-all duration-300 ease-in-out"
            :class="ui.isSidebarOpen ? 'rotate-45 translate-y-[7px]' : ''"
          ></span>
          <span
            class="absolute left-0 top-[7px] h-0.5 w-5 rounded bg-white
                   transition-all duration-300 ease-in-out"
            :class="ui.isSidebarOpen ? 'opacity-0' : 'opacity-100'"
          ></span>
          <span
            class="absolute left-0 top-[14px] h-0.5 w-5 rounded bg-white
                   transition-all duration-300 ease-in-out"
            :class="ui.isSidebarOpen ? '-rotate-45 -translate-y-[7px]' : ''"
          ></span>
        </span>
      </button>

      <h1 class="text-base font-bold tracking-wide truncate">
        <span class="text-primary-500">AI</span> Cast Hub
      </h1>
    </header>

    <!--
      遮罩层：仅移动端 + 侧边栏展开时出现。
      点击遮罩收起侧边栏；PC 端因 md:hidden 永不渲染。
    -->
    <Transition name="fade">
      <div
        v-if="narrow && ui.isSidebarOpen"
        class="plain-mask fixed inset-0 z-40 bg-black/50"
        @click="ui.closeSidebar()"
      ></div>
    </Transition>

    <!--
      侧边栏：
      - 移动端：fixed 浮层，覆盖内容、不挤压主区域，z-50 高于遮罩 z-40
      - PC 端（md:）：还原为 static 参与 flex 布局，永久展示
    -->
    <Transition name="slide">
      <aside
        v-if="sidebarShown"
        id="app-sidebar"
        class="plain-drawer bg-surface-800 text-white flex flex-col shrink-0"
        :class="narrow ? 'fixed inset-y-0 left-0 z-50 w-64' : 'static z-auto w-64'"
      >
        <!-- Logo 区域（移动端顶部栏已有标题，这里仅在 PC 显示） -->
        <div v-if="!narrow" class="p-6 border-b border-white/10 flex items-start justify-between gap-2">
          <div>
            <h1 class="text-xl font-bold tracking-wide">
              <span class="text-primary-500">AI</span> Cast Hub
            </h1>
            <p class="text-xs text-gray-400 mt-1">跨设备 AI 协作平台</p>
          </div>
          <!-- PC 端收起按钮 -->
          <button
            type="button"
            class="shrink-0 w-8 h-8 flex items-center justify-center rounded-lg
                   text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
            :aria-label="'收起侧边栏'"
            title="收起侧边栏"
            @click="ui.togglePcSidebar()"
          >
            <!-- 收起图标：向左的双箭头 -->
            <span class="block w-4 h-4 relative">
              <span class="absolute left-0 top-1 h-0.5 w-4 rounded bg-current rotate-45"></span>
              <span class="absolute left-0 bottom-1 h-0.5 w-4 rounded bg-current -rotate-45"></span>
            </span>
          </button>
        </div>

        <!-- 移动端顶部留白，避免菜单被顶部栏压住 -->
        <div v-if="narrow" class="drawer-mobile-head shrink-0 flex items-center justify-between gap-2 px-4 border-b border-white/10">
          <h1 class="text-base font-bold tracking-wide truncate">
            <span class="text-primary-500">AI</span> Cast Hub
          </h1>
          <button
            type="button"
            class="w-10 h-10 shrink-0 flex items-center justify-center rounded-lg text-gray-300 hover:bg-white/10 hover:text-white active:bg-white/20 transition-colors"
            aria-label="关闭菜单"
            @click="ui.closeSidebar()"
          >
            <svg class="w-4 h-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
          </button>
        </div>

        <!-- 导航菜单 -->
        <nav class="flex-1 py-4 overflow-y-auto">
          <ul class="space-y-1 px-3">
          <li v-for="item in visibleNavItems" :key="item.path">
            <!-- 带二级子菜单的一级菜单（工具） -->
            <template v-if="item.children">
              <button
                type="button"
                class="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors relative"
                :class="isGroupActive(item)
                  ? 'bg-white/10 text-white'
                  : 'text-gray-300 hover:bg-white/10 hover:text-white'"
                :aria-expanded="isGroupOpen(item.path)"
                :aria-controls="navGroupId(item.path)"
                @click="toggleGroup(item.path)"
              >
                <span class="text-lg">{{ item.icon }}</span>
                <span class="truncate flex-1 text-left">{{ item.label }}</span>
                <svg
                  class="w-3.5 h-3.5 shrink-0 transition-transform duration-200"
                  :class="isGroupOpen(item.path) ? 'rotate-90' : ''"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M4.5 2.5L8 6l-3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <ul
                v-show="isGroupOpen(item.path)"
                :id="navGroupId(item.path)"
                class="mt-1 space-y-1 pl-4 ml-3 border-l border-white/10"
              >
                <li v-for="child in item.children" :key="child.path">
                  <router-link
                    :to="child.path"
                    class="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors relative"
                    :class="isActive(child.path)
                      ? 'bg-primary-600 text-white font-medium shadow-sm'
                      : 'text-gray-400 hover:bg-white/10 hover:text-white'"
                    :aria-current="isActive(child.path) ? 'page' : undefined"
                    @click="onNavClick"
                  >
                    <span class="text-base leading-none">{{ child.icon }}</span>
                    <span class="truncate">{{ child.label }}</span>
                  </router-link>
                </li>
              </ul>
            </template>

            <!-- 普通一级菜单（原有逻辑不变） -->
            <router-link
              v-else
              :to="item.path"
              class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors relative"
              :class="isActive(item.path)
                ? 'bg-primary-600 text-white'
                : 'text-gray-300 hover:bg-white/10 hover:text-white'"
              @click="onNavClick"
            >
              <span class="text-lg">{{ item.icon }}</span>
              <span class="truncate">{{ item.label }}</span>
              <!-- 消息未读红点 -->
              <span
                v-if="item.hasBadge && messageStore.unreadCount > 0"
                class="absolute top-1 right-2 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center"
              >
                {{ messageStore.unreadCount > 99 ? '99+' : messageStore.unreadCount }}
              </span>
              <!-- 监控 WS 连接状态点 -->
              <span
                v-if="item.monitor && monitorStore.connected"
                class="absolute top-2 right-2 w-2 h-2 rounded-full bg-green-400"
                title="监控实时连接已建立"
              ></span>
              <span
                v-if="item.monitor && !monitorStore.connected"
                class="absolute top-2 right-2 w-2 h-2 rounded-full bg-yellow-400 animate-pulse"
                title="监控连接中/断开"
              ></span>
            </router-link>
          </li>
          </ul>
        </nav>

        <!-- 底部状态 -->
        <div class="p-4 border-t border-white/10">
          <div class="flex items-center gap-2 text-xs text-gray-400">
            <span class="w-2 h-2 rounded-full shrink-0" :class="deviceStatusClass"></span>
            <span class="truncate">{{ deviceStatusText }}</span>
          </div>

          <!-- 账号区：已登录显示用户名与退出；未登录显示登录入口 -->
          <div
            class="mt-3 pt-3 border-t border-white/10 flex items-center gap-2"
            data-account-area
          >
            <template v-if="auth.isLoggedIn">
              <span class="w-8 h-8 shrink-0 rounded-full bg-primary-600 text-white text-sm font-semibold flex items-center justify-center">{{ auth.initial }}</span>
              <!-- 管理员：点击账户名称进入账户列表页；普通账户：纯文本展示，无点击态、不触发请求 -->
              <router-link
                v-if="auth.isAdmin"
                to="/admin/accounts"
                class="flex-1 min-w-0 flex items-center gap-1 rounded-lg px-1.5 py-1 -mx-1 text-sm text-white font-medium cursor-pointer hover:bg-white/10 hover:text-primary-200 transition-colors"
                :title="`${auth.user?.username} · 账户列表`"
                data-account-name
                data-account-link
              >
                <span class="truncate">{{ auth.user?.username }}</span>
                <span class="text-[10px] text-primary-200 shrink-0">▸</span>
              </router-link>
              <span
                v-else
                class="flex-1 min-w-0 truncate text-sm text-white cursor-default select-none"
                :title="auth.user?.username"
                data-account-name
              >{{ auth.user?.username }}</span>
              <button
                type="button"
                class="shrink-0 px-2.5 py-1.5 rounded-lg text-xs text-gray-300 hover:text-white hover:bg-white/10 transition-colors"
                data-logout
                @click="onLogout"
              >退出</button>
            </template>
            <template v-else>
              <span class="flex-1 min-w-0 truncate text-xs text-gray-400">未登录</span>
              <router-link
                to="/login"
                class="shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary-600 text-white hover:bg-primary-700 transition-colors"
                data-login
              >登录</router-link>
            </template>
          </div>
        </div>
      </aside>
    </Transition>

    </div>

    <!--
      主内容区：
      - 移动端：pt-14 给顶部栏让位；min-w-0 + overflow-x-hidden 防止子内容撑出横向滚动条
      - PC 端：保持原有 flex-1 自适应
    -->
    <main
      class="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-surface-50 dr-app-main"
      :class="narrow && isPlain ? 'plain-main w-full pt-14' : ''"
    >
      <div class="dr-page"><slot /></div>
    </main>

    <!-- PC 端折叠状态下的展开浮层按钮（侧边栏收起时出现，支持拖动位置，点击恢复） -->
    <Transition name="fade">
      <button
        v-if="!narrow && ui.pcSidebarCollapsed"
        type="button"
        class="fixed z-40 w-10 h-10 flex items-center justify-center rounded-lg select-none touch-none
               bg-surface-800 text-white shadow-lg hover:bg-surface-700 transition-colors"
        :class="fabDragging ? 'cursor-grabbing' : 'cursor-grab'"
        :style="{ left: fabPos.left + 'px', top: fabPos.top + 'px' }"
        :aria-label="'展开侧边栏'"
        title="展开侧边栏（可拖动）"
        data-sidebar-fab
        @mousedown="onFabMouseDown"
        @click="onFabClick"
      >
        <!-- 汉堡图标 -->
        <span class="block w-5 h-4 relative">
          <span class="absolute left-0 top-0 h-0.5 w-5 rounded bg-current"></span>
          <span class="absolute left-0 top-[7px] h-0.5 w-5 rounded bg-current"></span>
          <span class="absolute left-0 top-[14px] h-0.5 w-5 rounded bg-current"></span>
        </span>
      </button>
    </Transition>
  </div>
  </DarkroomShell>
</template>

<script setup>
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDeviceStore } from '../stores/device'
import { useUiStore } from '../stores/ui'
import { useMessageStore } from '../stores/message'
import { useMonitorStore } from '../stores/monitor'
import { useAuthStore } from '../stores/auth'
import DarkroomShell from '../components/common/DarkroomShell.vue'
import { NAV_ITEMS, filterNavItems, isNavActive, isNavGroupActive } from '../config/nav'
import { useDarkroom } from '../composables/useDarkroom'

const route = useRoute()
const router = useRouter()
const deviceStore = useDeviceStore()
const ui = useUiStore()
const messageStore = useMessageStore()
const monitorStore = useMonitorStore()
const auth = useAuthStore()
const { isPlain, darkroom } = useDarkroom()
/** 窄屏布局断点：与暗房外壳的 max-width:900px 保持一致（覆盖 768–900 的手机/折叠屏） */
const narrow = computed(() => {
  const w = ui.viewportWidth > 0 ? ui.viewportWidth : (typeof window !== 'undefined' ? window.innerWidth : 1280)
  return w <= 900
})
/** 侧边栏是否展示：窄屏走移动端浮层开关，宽屏沿用原 PC 折叠逻辑 */
const sidebarShown = computed(() => (narrow.value ? ui.isSidebarOpen : ui.sidebarVisible))
const shellDeviceStatus = computed(() => deviceConnected.value ? `${deviceStore.pairedDevices.length || 1} 在线` : '等待设备连接')
function onPlainTool(kind) {
  if (kind === 'new') router.push('/markdown-tool')
  else if (kind === 'import' || kind === 'export') router.push('/markdown-tool?tool=' + kind)
}

function onLogout() {
  auth.logout(route.fullPath)
}

/** 设备连接状态由 App.vue 通过 provide 注入，保持原有逻辑不变 */
const deviceConnected = inject('deviceConnected', ref(false))

/** 导航菜单项来自统一配置（与旧侧栏完全一致；DarkroomShell 星链复用同一数据源） */
const navItems = NAV_ITEMS

/** 二级菜单展开状态：页面初始化默认全部收起，只展示一级菜单，点击一级菜单再展开 */
const expandedGroups = ref({})

/** 二级菜单容器 id（按一级菜单路径生成，避免多个分组重复 id） */
function navGroupId(path) {
  return 'nav-group-' + String(path || '').replace(/^\//, '').replace(/\//g, '-')
}

function isGroupOpen(path) {
  return !!expandedGroups.value[path]
}

/** 按权限过滤导航菜单：管理员专属菜单（服务监控）仅管理员可见 */
const visibleNavItems = computed(() => filterNavItems(navItems, auth.isAdmin))


function toggleGroup(path) {
  expandedGroups.value[path] = !expandedGroups.value[path]
}

/** 一级菜单是否处于激活态（其下任一子菜单被选中） */
function isGroupActive(item) {
  return isNavGroupActive(item, route.path)
}

const deviceStatusClass = computed(() =>
  deviceConnected.value ? 'bg-green-400' : 'bg-yellow-400'
)

const deviceStatusText = computed(() =>
  deviceConnected.value ? '设备已连接' : '等待设备连接'
)

/** 判断当前路由是否激活（统一走 nav 配置的匹配语义） */
function isActive(path) {
  return isNavActive(path, route.path)
}

/** 移动端点击导航后自动收起侧边栏 */
function onNavClick() {
  if (narrow.value) {
    ui.closeSidebar()
  }
}

// 路由变化时不自动收起二级菜单：点击二级菜单跳转后保持该分组持续展开（移动端仅收起浮层）
watch(() => route.fullPath, () => {
  if (narrow.value) {
    ui.closeSidebar()
  }
})

// ---------- 侧边栏收起状态下悬浮展开按钮支持鼠标拖动 ----------
const FAB_POS_KEY = 'aicast:sidebar-fab-pos'
function clampFab(left, top) {
  const maxLeft = Math.max(4, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 44)
  const maxTop = Math.max(4, (typeof window !== 'undefined' ? window.innerHeight : 720) - 44)
  return {
    left: Math.round(Math.min(maxLeft, Math.max(4, Number(left) || 0))),
    top: Math.round(Math.min(maxTop, Math.max(4, Number(top) || 0))),
  }
}
function loadFabPos() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAB_POS_KEY) || 'null')
    if (raw && Number.isFinite(Number(raw.left)) && Number.isFinite(Number(raw.top))) {
      return clampFab(Number(raw.left), Number(raw.top))
    }
  } catch (_) {
    /* 忽略本地存储异常 */
  }
  return { left: 12, top: 12 }
}
const fabPos = ref(loadFabPos())
const fabDragging = ref(false)
let fabDragState = null
let fabSuppressClick = false

function onFabMouseDown(event) {
  if (event.button !== 0) return
  event.preventDefault()
  fabDragState = {
    startX: event.clientX,
    startY: event.clientY,
    origLeft: fabPos.value.left,
    origTop: fabPos.value.top,
    moved: false,
  }
  window.addEventListener('mousemove', onFabMouseMove)
  window.addEventListener('mouseup', onFabMouseUp)
}
function onFabMouseMove(event) {
  if (!fabDragState) return
  const dx = event.clientX - fabDragState.startX
  const dy = event.clientY - fabDragState.startY
  if (!fabDragState.moved && Math.abs(dx) + Math.abs(dy) < 4) return
  fabDragState.moved = true
  fabDragging.value = true
  fabPos.value = clampFab(fabDragState.origLeft + dx, fabDragState.origTop + dy)
}
function onFabMouseUp() {
  if (fabDragState?.moved) {
    try { localStorage.setItem(FAB_POS_KEY, JSON.stringify(fabPos.value)) } catch (_) {}
    fabSuppressClick = true
    setTimeout(() => { fabSuppressClick = false }, 80)
  }
  fabDragState = null
  fabDragging.value = false
  window.removeEventListener('mousemove', onFabMouseMove)
  window.removeEventListener('mouseup', onFabMouseUp)
}
function onFabClick() {
  if (fabSuppressClick) return
  ui.togglePcSidebar()
}
onUnmounted(() => {
  window.removeEventListener('mousemove', onFabMouseMove)
  window.removeEventListener('mouseup', onFabMouseUp)
})
</script>

<style scoped>
/* 朴素主题下旧布局容器保持透明，不参与布局盒模型 */
.dr-plain-host { display: contents; }
/* 遮罩淡入淡出 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 侧边栏从左滑入滑出 */
.slide-enter-active,
.slide-leave-active {
  transition: transform 0.3s ease-in-out;
}
.slide-enter-from,
.slide-leave-to {
  transform: translateX(-100%);
}

/* 朴素主题移动端：不透明抽屉 + 遮罩 + 安全区适配，避免菜单透出主内容 */
@media (max-width: 900px) {
  .plain-topbar {
    background-color: #1e293b !important;
    color: #ffffff;
    height: calc(3.5rem + env(safe-area-inset-top, 0px));
    padding-top: env(safe-area-inset-top, 0px);
    box-shadow: 0 2px 12px rgba(15, 23, 42, 0.22);
  }
  .plain-drawer {
    background-color: #1e293b !important;
    color: #ffffff;
    width: 16rem;
    max-width: calc(100vw - 48px);
    z-index: 60 !important;
    border-right: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 12px 0 40px rgba(15, 23, 42, 0.48);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .drawer-mobile-head {
    height: calc(3.5rem + env(safe-area-inset-top, 0px));
    padding-top: env(safe-area-inset-top, 0px);
  }
  .plain-drawer nav {
    padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }
  .plain-mask {
    background-color: rgba(15, 23, 42, 0.55) !important;
    z-index: 55 !important;
  }
  .plain-main {
    padding-top: calc(3.5rem + env(safe-area-inset-top, 0px)) !important;
  }
}

/*
  PC 端侧边栏是静态布局成员，不参与浮层动画。
  这里在 md 断点以上直接关掉过渡，避免缩放窗口跨断点时出现多余的滑入动画。
*/
@media (min-width: 901px) {
  .slide-enter-active,
  .slide-leave-active {
    transition: none !important;
  }
}
</style>
