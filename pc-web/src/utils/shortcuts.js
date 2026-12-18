/**
 * 全局快捷键配置：定义、解析、校验、冲突检测与持久化
 *
 * 存储：localStorage['aicast:shortcuts'] = { [actionId]: 'Ctrl+Alt+1' }
 * 纯前端实现，无服务端依赖。
 */

export const SHORTCUT_STORAGE_KEY = 'aicast:shortcuts'

/** 可配置快捷键的功能页面 */
export const SHORTCUT_DEFS = [
  { id: 'chat', label: 'AI 对话', path: '/chat', icon: '🤖', description: '打开 AI 对话界面', defaultShortcut: 'Ctrl+Alt+1' },
  { id: 'messageArchive', label: '消息留存', path: '/message-archive', icon: '🗃️', description: '打开消息留存界面', defaultShortcut: 'Ctrl+Alt+2' },
  { id: 'httpTool', label: 'HTTP 调试', path: '/http-tool', icon: '🧪', description: '打开 HTTP 调试界面', defaultShortcut: 'Ctrl+Alt+3' },
  { id: 'jsonTool', label: 'JSON 工具', path: '/tools/json', icon: '🧩', description: '打开 JSON 工具界面', defaultShortcut: 'Ctrl+Alt+4' },
  { id: 'textTool', label: '文本处理', path: '/tools/text', icon: '📝', description: '打开文本处理界面', defaultShortcut: 'Ctrl+Alt+5' },
  { id: 'magnetTool', label: '磁力链接', path: '/tools/magnet', icon: '🧲', description: '打开磁力链接界面', defaultShortcut: 'Ctrl+Alt+6' },
  { id: 'timestampTool', label: '时间戳转换', path: '/tools/timestamp', icon: '🕒', description: '打开时间戳转换界面', defaultShortcut: 'Ctrl+Alt+7' },
]

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta']
const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS'])

/** 录制快捷键时禁用全局触发 */
let _recording = false
export function setShortcutRecording(value) {
  _recording = !!value
}
export function isShortcutRecording() {
  return _recording
}

/** 物理按键 code -> 规范化按键名 */
function keyFromCode(code, key) {
  if (!code && !key) return null
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^Numpad[0-9]$/.test(code)) return `Num${code.slice(6)}`
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  const map = {
    Space: 'Space',
    Enter: 'Enter',
    NumpadEnter: 'Enter',
    Escape: 'Esc',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
  }
  if (map[code]) return map[code]
  if (key && key.length === 1) return key.toUpperCase()
  return null
}

/** 把键盘事件转换为规范组合串（如 "Ctrl+Alt+1"）；只按修饰键返回 null */
export function normalizeEventCombo(event) {
  if (!event) return null
  if (MODIFIER_KEYS.has(event.key)) return null
  const key = keyFromCode(event.code, event.key)
  if (!key || MODIFIER_KEYS.has(key)) return null
  const mods = []
  if (event.ctrlKey || event.metaKey) mods.push('Ctrl')
  if (event.altKey) mods.push('Alt')
  if (event.shiftKey) mods.push('Shift')
  return [...mods, key].join('+')
}

/** 解析组合串为 { ctrl, alt, shift, meta, key } */
export function parseShortcut(combo) {
  if (typeof combo !== 'string' || !combo.trim()) return null
  const parts = combo.split('+').map((p) => p.trim()).filter(Boolean)
  if (!parts.length) return null
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1)
  const parsed = { ctrl: false, alt: false, shift: false, meta: false, key }
  for (const m of mods) {
    const lower = m.toLowerCase()
    if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'command' || lower === 'meta') {
      parsed.ctrl = true
      if (lower === 'meta' || lower === 'cmd' || lower === 'command') parsed.meta = true
    } else if (lower === 'alt' || lower === 'option') parsed.alt = true
    else if (lower === 'shift') parsed.shift = true
    else return null
  }
  if (!key || MODIFIER_KEYS.has(key)) return null
  return parsed
}

/** 组合串是否合法：禁止纯修饰键 / Esc；非 F1-F12 必须带 Ctrl/Alt/Meta 修饰键 */
export function isValidShortcut(combo) {
  const parsed = parseShortcut(combo)
  if (!parsed) return false
  if (parsed.key === 'Esc') return false
  if (/^F([1-9]|1[0-2])$/.test(parsed.key)) return true
  return parsed.ctrl || parsed.alt || parsed.meta
}

/** 规范展示：Ctrl + Alt + 1 */
export function formatShortcut(combo) {
  if (!combo) return ''
  return String(combo).split('+').filter(Boolean).join(' + ')
}

/** 规范化组合串（修饰键顺序统一、去重） */
export function normalizeShortcut(combo) {
  const parsed = parseShortcut(combo)
  if (!parsed) return ''
  const mods = []
  if (parsed.ctrl) mods.push('Ctrl')
  if (parsed.alt) mods.push('Alt')
  if (parsed.shift) mods.push('Shift')
  return [...mods, parsed.key].join('+')
}

/** 默认快捷键表 */
export function getDefaultShortcuts() {
  const map = {}
  for (const def of SHORTCUT_DEFS) map[def.id] = def.defaultShortcut
  return map
}

let _cache = null

/** 读取本地快捷键配置（合并默认值，去重：重复项回退默认值） */
export function loadShortcuts() {
  const defaults = getDefaultShortcuts()
  let stored = {}
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY) || 'null')
      if (raw && typeof raw === 'object') stored = raw
    }
  } catch (_) {
    stored = {}
  }
  const result = {}
  const used = new Set()
  for (const def of SHORTCUT_DEFS) {
    let combo = normalizeShortcut(stored[def.id])
    if (!isValidShortcut(combo) || used.has(combo)) combo = def.defaultShortcut
    // 默认值理论上互不冲突；若被占用则留空避免误触发
    if (used.has(combo)) combo = ''
    result[def.id] = combo
    if (combo) used.add(combo)
  }
  _cache = result
  return { ...result }
}

function persist(map) {
  _cache = { ...map }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(map))
    }
  } catch (_) {
    /* localStorage 不可用时仅内存生效 */
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('aicast:shortcuts-changed', { detail: { ...map } }))
    }
  } catch (_) {}
}

/** 查找与 combo 冲突的功能（excludeId 用于修改自身时排除自己） */
export function findShortcutConflict(combo, excludeId = null, map = null) {
  const normalized = normalizeShortcut(combo)
  if (!normalized) return null
  const shortcuts = map || loadShortcuts()
  for (const def of SHORTCUT_DEFS) {
    if (def.id === excludeId) continue
    if (normalizeShortcut(shortcuts[def.id]) === normalized) return def
  }
  return null
}

/**
 * 保存单个功能快捷键
 * @returns {{ok:true, combo:string}|{ok:false, reason:'invalid'|'conflict', conflict?:object, message:string}}
 */
export function saveShortcut(id, combo) {
  const def = SHORTCUT_DEFS.find((d) => d.id === id)
  if (!def) return { ok: false, reason: 'invalid', message: '未知的功能项' }
  const normalized = normalizeShortcut(combo)
  if (!isValidShortcut(normalized)) {
    return {
      ok: false,
      reason: 'invalid',
      message: '快捷键需包含 Ctrl / Alt 修饰键（F1-F12 除外），Esc 不可用',
    }
  }
  const map = loadShortcuts()
  const conflict = findShortcutConflict(normalized, id, map)
  if (conflict) {
    return {
      ok: false,
      reason: 'conflict',
      conflict,
      message: `快捷键「${formatShortcut(normalized)}」已被「${conflict.label}」占用，请更换`,
    }
  }
  map[id] = normalized
  persist(map)
  return { ok: true, combo: normalized }
}

/** 重置单个功能快捷键为默认 */
export function resetShortcut(id) {
  const def = SHORTCUT_DEFS.find((d) => d.id === id)
  if (!def) return null
  const map = loadShortcuts()
  map[id] = def.defaultShortcut
  persist(map)
  return def.defaultShortcut
}

/** 重置全部快捷键为默认 */
export function resetAllShortcuts() {
  const map = getDefaultShortcuts()
  persist(map)
  return map
}

/** 判断键盘事件是否匹配组合串 */
export function matchShortcut(combo, event) {
  const parsed = parseShortcut(combo)
  if (!parsed || !event) return false
  if (MODIFIER_KEYS.has(event.key)) return false
  const eventKey = keyFromCode(event.code, event.key)
  if (!eventKey || eventKey !== parsed.key) return false
  const evPrimary = !!event.ctrlKey || !!event.metaKey
  if (!!parsed.ctrl !== evPrimary) return false
  if (!!parsed.alt !== !!event.altKey) return false
  if (!!parsed.shift !== !!event.shiftKey) return false
  return true
}

/** 查找事件对应的功能定义（录制中或未匹配返回 null） */
export function findShortcutForEvent(event) {
  if (_recording) return null
  const map = _cache || loadShortcuts()
  for (const def of SHORTCUT_DEFS) {
    const combo = map[def.id]
    if (combo && matchShortcut(combo, event)) return def
  }
  return null
}

/** 展示按键名用于 kbd 显示 */
export function splitShortcut(combo) {
  return String(combo || '').split('+').filter(Boolean)
}

export { MODIFIER_ORDER }
