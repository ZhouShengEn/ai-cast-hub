import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

/** 路由懒加载：各页面视图 */
const HomeView = () => import('../views/HomeView.vue')
const ChatView = () => import('../views/ChatView.vue')
const CastView = () => import('../views/CastView.vue')
const MessageView = () => import('../views/MessageView.vue')

// 服务器运维监控模块（全新独立模块）
const ServerMonitorDashboard = () => import('../views/server-monitor/ServerMonitorDashboard.vue')
const ServerMonitorServices = () => import('../views/server-monitor/ServerMonitorServices.vue')
const ServerMonitorServiceDetail = () => import('../views/server-monitor/ServerMonitorServiceDetail.vue')
const ServerMonitorNginx = () => import('../views/server-monitor/ServerMonitorNginx.vue')
const ServerMonitorAudit = () => import('../views/server-monitor/ServerMonitorAudit.vue')
const ServerMonitorSettings = () => import('../views/server-monitor/ServerMonitorSettings.vue')

// 登录 / 注册（独立全屏页，不显示侧边栏）
const LoginView = () => import('../views/LoginView.vue')
// 无权访问（403）
const ForbiddenView = () => import('../views/ForbiddenView.vue')
// 账户列表（仅管理员）
const AdminAccountsView = () => import('../views/AdminAccountsView.vue')
// HTTP 接口调试工具（独立小工具，记录存浏览器 localStorage）
const HttpToolView = () => import('../views/HttpToolView.vue')
// Markdown On（飞书式文档编辑器，文件与正文持久化在服务端）
const MarkdownTool = () => import('../views/tools/MarkdownTool.vue')

// 工具箱（JSON / 时间戳 / 文本处理 / 磁力下载，各自独立路由，入口在左侧「工具」二级菜单）
const JsonTool = () => import('../views/tools/JsonTool.vue')
const TimestampTool = () => import('../views/tools/TimestampTool.vue')
const TextTool = () => import('../views/tools/TextTool.vue')
const MagnetTool = () => import('../views/tools/MagnetTool.vue')
const ProxyDownloadTool = () => import('../views/tools/ProxyDownloadTool.vue')

const routes = [
  { path: '/',     name: 'Home',     component: HomeView,     meta: { title: '首页 - 设备绑定', public: true } },
  { path: '/chat', name: 'Chat',     component: ChatView,     meta: { title: 'AI 对话' } },
  { path: '/cast', name: 'Cast',     component: CastView,     meta: { title: '投屏接收', public: true } },
  { path: '/message', name: 'Message', component: MessageView, meta: { title: '消息', public: true } },
  { path: '/login', name: 'Login', component: LoginView, meta: { title: '登录', public: true } },
  { path: '/403', name: 'Forbidden', component: ForbiddenView, meta: { title: '无权访问', public: true } },
  { path: '/admin/accounts', name: 'AdminAccounts', component: AdminAccountsView, meta: { title: '账户列表', adminOnly: true } },
  { path: '/message-archive', name: 'MessageArchive', component: () => import('../views/MessageArchiveView.vue'), meta: { title: '消息留存' } },
  { path: '/markdown-tool', name: 'MarkdownTool', component: MarkdownTool, meta: { title: 'Markdown On' } },
  { path: '/http-tool', name: 'HttpTool', component: HttpToolView, meta: { title: 'HTTP 接口调试' } },

  // ---- 工具（左侧「工具」一级菜单下的二级子菜单，每个子项独立路由） ----
  { path: '/tools', redirect: '/tools/json' },
  { path: '/tools/json', name: 'ToolJson', component: JsonTool, meta: { title: 'JSON 工具', public: true } },
  { path: '/tools/timestamp', name: 'ToolTimestamp', component: TimestampTool, meta: { title: '时间戳转换工具', public: true } },
  { path: '/tools/text', name: 'ToolText', component: TextTool, meta: { title: '文本处理工具', public: true } },
  { path: '/tools/magnet', name: 'ToolMagnet', component: MagnetTool, meta: { title: '磁力链接下载' } },
  { path: '/tools/proxy-download', name: 'ToolProxyDownload', component: ProxyDownloadTool, meta: { title: '反向代理下载' } },

  // ---- 服务器运维监控（独立模块） ----
  { path: '/monitor', name: 'MonitorDashboard', component: ServerMonitorDashboard, meta: { title: '服务监控 - 概览', adminOnly: true } },
  { path: '/monitor/services', name: 'MonitorServices', component: ServerMonitorServices, meta: { title: '服务监控 - 服务列表', adminOnly: true } },
  { path: '/monitor/service/:id', name: 'MonitorServiceDetail', component: ServerMonitorServiceDetail, meta: { title: '服务监控 - 服务详情', adminOnly: true } },
  { path: '/monitor/nginx', name: 'MonitorNginx', component: ServerMonitorNginx, meta: { title: '服务监控 - Nginx 管理', adminOnly: true } },
  { path: '/monitor/audit', name: 'MonitorAudit', component: ServerMonitorAudit, meta: { title: '服务监控 - 操作审计', adminOnly: true } },
  { path: '/monitor/settings', name: 'MonitorSettings', component: ServerMonitorSettings, meta: { title: '服务监控 - 设置', adminOnly: true } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

/**
 * 路由守卫：设置页面标题 + 登录校验 + 管理员页面权限校验
 *
 * 首页、投屏接收、App 消息、JSON / 时间戳 / 文本处理工具无需登录；
 * 其余页面（AI 对话、消息留存、Markdown On、HTTP 调试、磁力下载、账户列表、服务监控）必须登录；
 * 服务监控与账户列表仅系统管理员可进入（adminOnly），普通账号直接访问会被重定向到 403。
 */
router.beforeEach(async (to) => {
  document.title = to.meta.title || 'AI Cast Hub'
  const auth = useAuthStore()
  // 旧缓存登录态可能缺少 isAdmin 字段：向后端同步一次最新用户信息
  if (auth.isLoggedIn && (!auth.user || typeof auth.user.isAdmin !== 'boolean')) {
    try { await auth.refreshUser() } catch (_) {}
  }
  if (to.path === '/login') {
    return auth.isLoggedIn && to.query.expired !== '1' ? { path: '/' } : true
  }
  if (!to.meta.public && !auth.isLoggedIn) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (to.meta.adminOnly && !auth.isAdmin) {
    return { path: '/403', query: { from: to.fullPath } }
  }
  return true
})

export default router
