/**
 * 项目主导航配置（单一数据源）
 * - MainLayout 侧栏与 DarkroomShell 星链菜单共用，顺序与项目原侧栏完全一致
 * - 仅承载项目已有功能入口；demo 专属模块（交互特效映射 / 内容色兼容）不属于项目导航
 */
export const NAV_ITEMS = [
  { path: '/', label: '首页', icon: '🏠', short: 'HOME', ico: 'home' },
  { path: '/chat', label: 'AI 对话', icon: '🤖', short: 'AI', ico: 'chat' },
  { path: '/cast', label: '投屏接收', icon: '📺', short: 'CAST', ico: 'cast' },
  {
    path: '/message',
    label: '消息',
    icon: '💬',
    short: 'MSG',
    ico: 'msg',
    children: [
      { path: '/message-archive', label: '消息留存', icon: '🗃️', short: 'LOG' },
      { path: '/message', label: 'app 消息', icon: '💬', short: 'APP', hasBadge: true },
    ],
  },
  { path: '/markdown-tool', label: 'Markdown On', icon: '📝', short: 'DOC', ico: 'doc' },
  { path: '/http-tool', label: 'HTTP 调试', icon: '🧪', short: 'HTTP', ico: 'http' },
  {
    path: '/tools',
    label: '工具',
    icon: '🧰',
    short: 'TOOL',
    ico: 'tools',
    children: [
      { path: '/tools/json', label: 'JSON 工具', icon: '🧩', short: 'JSON' },
      { path: '/tools/timestamp', label: '时间戳转换', icon: '🕒', short: 'TIME' },
      { path: '/tools/text', label: '文本处理', icon: '📝', short: 'TEXT' },
      { path: '/tools/magnet', label: '磁力下载', icon: '🧲', short: 'MAG' },
      { path: '/tools/proxy-download', label: '反向代理下载', icon: '⬇️', short: 'PROXY' },
    ],
  },
  { path: '/monitor', label: '服务监控', icon: '🖥️', short: 'MON', ico: 'monitor', monitor: true, adminOnly: true },
]

/** 按权限过滤导航菜单：管理员专属菜单（服务监控）仅管理员可见 */
export function filterNavItems(items, isAdmin) {
  return (items || [])
    .filter((item) => !item.adminOnly || !!isAdmin)
    .map((item) => (item.children
      ? { ...item, children: item.children.filter((child) => !child.adminOnly || !!isAdmin) }
      : item))
}

/** 路由是否激活（与 MainLayout 原 isActive 语义一致） */
export function isNavActive(path, routePath) {
  if (path === '/') return routePath === '/'
  if (path === '/message') return routePath === '/message'
  return routePath === path || routePath.startsWith(path + '/')
}

/** 一级分组是否处于激活态（其下任一子菜单被选中） */
export function isNavGroupActive(item, routePath) {
  return (item.children || []).some((child) => isNavActive(child.path, routePath))
}

/** 当前路由对应的一级菜单项（用于星链高亮与二级菜单） */
export function findActiveNav(items, routePath) {
  return (items || []).find((item) => (
    item.children && item.children.length
      ? isNavGroupActive(item, routePath) || isNavActive(item.path, routePath)
      : isNavActive(item.path, routePath)
  )) || null
}
