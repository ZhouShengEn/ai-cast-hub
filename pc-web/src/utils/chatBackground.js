/**
 * 对话背景 + 气泡配色主题：AI 对话与消息留存共用，选择持久化到 localStorage。
 * 每个主题包含背景（css）与气泡配色（user / ai / aiText），切换主题时整体联动。
 * 气泡样式（深底白字 / 浅底黑字）与背景主题相互独立，分别持久化。
 */
export const CHAT_BACKGROUNDS = [
  {
    id: 'default', label: '默认云白', dark: false,
    css: 'linear-gradient(180deg, #f5f7fc 0%, #f7f8fc 100%)',
    user: 'linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%)',
    ai: '#f1f5f9', aiText: '#1f2937',
    tail: '#4479f5',
  },
  {
    id: 'azure', label: '云雾蓝', dark: false,
    css: 'linear-gradient(180deg, #eaf2ff 0%, #f6f9ff 55%, #eef6ff 100%)',
    user: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
    ai: '#ffffff', aiText: '#1f2937',
    tail: '#2563eb',
  },
  {
    id: 'sunrise', label: '暖阳米', dark: false,
    css: 'linear-gradient(180deg, #fff7ec 0%, #fffdf8 55%, #fdf6ec 100%)',
    user: 'linear-gradient(135deg, #f97316 0%, #f59e0b 100%)',
    ai: '#fffbeb', aiText: '#44403c',
    tail: '#f97316',
  },
  {
    id: 'mint', label: '青竹绿', dark: false,
    css: 'linear-gradient(180deg, #effaf3 0%, #f6fdf8 60%, #f0f9f4 100%)',
    user: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    ai: '#f0fdf4', aiText: '#1f2937',
    tail: '#10b981',
  },
  {
    id: 'violet', label: '薄暮紫', dark: false,
    css: 'linear-gradient(180deg, #f3f0ff 0%, #faf8ff 60%, #f1edff 100%)',
    user: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 100%)',
    ai: '#faf5ff', aiText: '#2e1065',
    tail: '#7c3aed',
  },
  {
    id: 'ink', label: '深空灰', dark: true,
    css: 'linear-gradient(180deg, #232b3b 0%, #1b2231 100%)',
    user: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
    ai: '#374151', aiText: '#e5e7eb',
    tail: '#4f46e5',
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

/**
 * 气泡样式（与背景主题互不冲突，可独立切换）：
 * dark=深底白字（深蓝渐变气泡 + 白字），light=浅底黑字（浅色气泡 + 深色文字）。
 * AI 对话与消息留存共用同一组样式。
 */
export const CHAT_BUBBLE_STYLES = [
  { id: 'dark', label: '深底白字', swatch: 'linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%)' },
  { id: 'light', label: '浅底黑字', swatch: '#e2e8f0' },
]

/** 消息留存的气泡样式：theme=浅底黑字（浅色气泡），classic=深底白字（经典蓝底白字） */
export const ARCHIVE_BUBBLE_STYLES = [
  { id: 'theme', label: '浅底黑字', swatch: '#e2e8f0' },
  { id: 'classic', label: '深底白字', swatch: 'linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%)' },
]

const BUBBLE_STYLE_KEY = 'aicast:archive-bubble-style'

export function getArchiveBubbleStyle() {
  try {
    const style = localStorage.getItem(BUBBLE_STYLE_KEY)
    return ARCHIVE_BUBBLE_STYLES.some((b) => b.id === style) ? style : 'theme'
  } catch (_) {
    return 'theme'
  }
}

export function setArchiveBubbleStyle(style) {
  try { localStorage.setItem(BUBBLE_STYLE_KEY, style) } catch (_) { /* 忽略 */ }
}

const CHAT_BUBBLE_KEY = 'aicast:chat-bubble-style'

/** AI 对话的气泡样式，默认深底白字（保持既有蓝色渐变气泡外观） */
export function getChatBubbleStyle() {
  try {
    const style = localStorage.getItem(CHAT_BUBBLE_KEY)
    return CHAT_BUBBLE_STYLES.some((b) => b.id === style) ? style : 'dark'
  } catch (_) {
    return 'dark'
  }
}

export function setChatBubbleStyle(style) {
  try { localStorage.setItem(CHAT_BUBBLE_KEY, style) } catch (_) { /* 忽略 */ }
}

/**
 * 气泡样式的 CSS 变量（注入到消息容器上，与背景主题变量互不冲突）：
 * 深底白字=深蓝渐变气泡白字 / AI 深灰气泡白字；浅底黑字=浅色气泡深色文字。
 */
export function chatBubbleStyleStyle(style) {
  if (style === 'light') {
    return {
      '--chat-user-bg': '#f1f5f9',
      '--chat-user-tail': '#cbd5e1',
      '--chat-user-text': '#1f2937',
      '--chat-user-att-bg': 'rgba(15, 23, 42, 0.06)',
      '--chat-user-att-bg-hover': 'rgba(15, 23, 42, 0.12)',
      '--chat-user-att-text': '#475569',
      '--chat-ai-bg': '#ffffff',
      '--chat-ai-text': '#1f2937',
      '--chat-ai-link': '#2563eb',
    }
  }
  return {
    '--chat-user-bg': 'linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%)',
    '--chat-user-tail': '#4479f5',
    '--chat-user-text': '#ffffff',
    '--chat-user-att-bg': 'rgba(255, 255, 255, 0.15)',
    '--chat-user-att-bg-hover': 'rgba(255, 255, 255, 0.25)',
    '--chat-user-att-text': 'rgba(255, 255, 255, 0.8)',
    '--chat-ai-bg': '#1e293b',
    '--chat-ai-text': '#f8fafc',
    '--chat-ai-link': '#93c5fd',
  }
}

/** 容器样式：背景 + 气泡配色 CSS 变量（气泡元素通过 var() 继承主题） */
export function chatBackgroundStyle(id) {
  const theme = CHAT_BACKGROUNDS.find((t) => t.id === id) || CHAT_BACKGROUNDS[0]
  return {
    background: theme.css,
    '--chat-user-bg': theme.user,
    '--chat-user-tail': theme.tail,
    '--chat-ai-bg': theme.ai,
    '--chat-ai-text': theme.aiText,
  }
}
