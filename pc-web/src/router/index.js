import { createRouter, createWebHistory } from 'vue-router'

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

// HTTP 接口调试工具（独立小工具，记录存浏览器 localStorage）
const HttpToolView = () => import('../views/HttpToolView.vue')
// 设置（快捷键配置等）
const SettingsView = () => import('../views/SettingsView.vue')
// Markdown On（飞书式文档编辑器，文件与正文持久化在服务端）
const MarkdownTool = () => import('../views/tools/MarkdownTool.vue')

// 工具箱（JSON / 时间戳 / 文本处理 / 磁力下载，各自独立路由，入口在左侧「工具」二级菜单）
const JsonTool = () => import('../views/tools/JsonTool.vue')
const TimestampTool = () => import('../views/tools/TimestampTool.vue')
const TextTool = () => import('../views/tools/TextTool.vue')
const MagnetTool = () => import('../views/tools/MagnetTool.vue')

const routes = [
  { path: '/',     name: 'Home',     component: HomeView,     meta: { title: '首页 - 设备绑定' } },
  { path: '/chat', name: 'Chat',     component: ChatView,     meta: { title: 'AI 对话' } },
  { path: '/cast', name: 'Cast',     component: CastView,     meta: { title: '投屏接收' } },
  { path: '/message', name: 'Message', component: MessageView, meta: { title: '消息' } },
  { path: '/message-archive', name: 'MessageArchive', component: () => import('../views/MessageArchiveView.vue'), meta: { title: '消息留存' } },
  { path: '/markdown-tool', name: 'MarkdownTool', component: MarkdownTool, meta: { title: 'Markdown On' } },
  { path: '/http-tool', name: 'HttpTool', component: HttpToolView, meta: { title: 'HTTP 接口调试' } },
  { path: '/settings', name: 'Settings', component: SettingsView, meta: { title: '设置' } },

  // ---- 工具（左侧「工具」一级菜单下的二级子菜单，每个子项独立路由） ----
  { path: '/tools', redirect: '/tools/json' },
  { path: '/tools/json', name: 'ToolJson', component: JsonTool, meta: { title: 'JSON 工具' } },
  { path: '/tools/timestamp', name: 'ToolTimestamp', component: TimestampTool, meta: { title: '时间戳转换工具' } },
  { path: '/tools/text', name: 'ToolText', component: TextTool, meta: { title: '文本处理工具' } },
  { path: '/tools/magnet', name: 'ToolMagnet', component: MagnetTool, meta: { title: '磁力链接下载' } },

  // ---- 服务器运维监控（独立模块） ----
  { path: '/monitor', name: 'MonitorDashboard', component: ServerMonitorDashboard, meta: { title: '服务监控 - 概览' } },
  { path: '/monitor/services', name: 'MonitorServices', component: ServerMonitorServices, meta: { title: '服务监控 - 服务列表' } },
  { path: '/monitor/service/:id', name: 'MonitorServiceDetail', component: ServerMonitorServiceDetail, meta: { title: '服务监控 - 服务详情' } },
  { path: '/monitor/nginx', name: 'MonitorNginx', component: ServerMonitorNginx, meta: { title: '服务监控 - Nginx 管理' } },
  { path: '/monitor/audit', name: 'MonitorAudit', component: ServerMonitorAudit, meta: { title: '服务监控 - 操作审计' } },
  { path: '/monitor/settings', name: 'MonitorSettings', component: ServerMonitorSettings, meta: { title: '服务监控 - 设置' } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

/** 路由守卫：设置页面标题 */
router.beforeEach((to) => {
  document.title = to.meta.title || 'AI Cast Hub'
})

export default router
