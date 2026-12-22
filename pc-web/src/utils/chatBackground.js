/**
 * 对话背景主题：AI 对话与消息留存共用，选择持久化到 localStorage。
 * 样式为轻量渐变，气泡保持白底，保证可读性。
 */
export const CHAT_BACKGROUNDS = [
  { id: 'default', label: '默认云白', css: 'linear-gradient(180deg, #f5f7fc 0%, #f7f8fc 100%)', dark: false },
  { id: 'azure', label: '云雾蓝', css: 'linear-gradient(180deg, #eaf2ff 0%, #f6f9ff 55%, #eef6ff 100%)', dark: false },
  { id: 'sunrise', label: '暖阳米', css: 'linear-gradient(180deg, #fff7ec 0%, #fffdf8 55%, #fdf6ec 100%)', dark: false },
  { id: 'mint', label: '青竹绿', css: 'linear-gradient(180deg, #effaf3 0%, #f6fdf8 60%, #f0f9f4 100%)', dark: false },
  { id: 'violet', label: '薄暮紫', css: 'linear-gradient(180deg, #f3f0ff 0%, #faf8ff 60%, #f1edff 100%)', dark: false },
  { id: 'ink', label: '深空灰', css: 'linear-gradient(180deg, #232b3b 0%, #1b2231 100%)', dark: true },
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

export function chatBackgroundStyle(id) {
  const theme = CHAT_BACKGROUNDS.find((t) => t.id === id) || CHAT_BACKGROUNDS[0]
  return { background: theme.css }
}
