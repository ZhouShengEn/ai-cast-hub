/**
 * 对话背景 + 气泡配色主题：AI 对话与消息留存共用，选择持久化到 localStorage。
 * 每个主题包含背景（css）与气泡配色（user / ai / aiText），切换主题时整体联动。
 */
export const CHAT_BACKGROUNDS = [
  {
    id: 'default', label: '默认云白', dark: false,
    css: 'linear-gradient(180deg, #f5f7fc 0%, #f7f8fc 100%)',
    user: 'linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%)',
    ai: '#f1f5f9', aiText: '#1f2937',
  },
  {
    id: 'azure', label: '云雾蓝', dark: false,
    css: 'linear-gradient(180deg, #eaf2ff 0%, #f6f9ff 55%, #eef6ff 100%)',
    user: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
    ai: '#ffffff', aiText: '#1f2937',
  },
  {
    id: 'sunrise', label: '暖阳米', dark: false,
    css: 'linear-gradient(180deg, #fff7ec 0%, #fffdf8 55%, #fdf6ec 100%)',
    user: 'linear-gradient(135deg, #f97316 0%, #f59e0b 100%)',
    ai: '#fffbeb', aiText: '#44403c',
  },
  {
    id: 'mint', label: '青竹绿', dark: false,
    css: 'linear-gradient(180deg, #effaf3 0%, #f6fdf8 60%, #f0f9f4 100%)',
    user: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    ai: '#f0fdf4', aiText: '#1f2937',
  },
  {
    id: 'violet', label: '薄暮紫', dark: false,
    css: 'linear-gradient(180deg, #f3f0ff 0%, #faf8ff 60%, #f1edff 100%)',
    user: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
    ai: '#faf5ff', aiText: '#2e1065',
  },
  {
    id: 'ink', label: '深空灰', dark: true,
    css: 'linear-gradient(180deg, #232b3b 0%, #1b2231 100%)',
    user: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
    ai: '#374151', aiText: '#e5e7eb',
  },
]

const STORAGE_KEY = 'aicast:chat-background'

export function getChatBackgroundId() {
  try {
    const id = localStorage.getItem(STORAGE_KEY)
    return CHAT_BACKGROUNDS.some((t) => t.id === id) ? id : 'default'
  } catch (_) {
    return 'default'
  }
}

export function setChatBackgroundId(id) {
  try { localStorage.setItem(STORAGE_KEY, id) } catch (_) { /* 忽略 */ }
}

/** 容器样式：背景 + 气泡配色 CSS 变量（气泡元素通过 var() 继承主题） */
export function chatBackgroundStyle(id) {
  const theme = CHAT_BACKGROUNDS.find((t) => t.id === id) || CHAT_BACKGROUNDS[0]
  return {
    background: theme.css,
    '--chat-user-bg': theme.user,
    '--chat-ai-bg': theme.ai,
    '--chat-ai-text': theme.aiText,
  }
}
