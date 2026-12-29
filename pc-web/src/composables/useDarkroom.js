import { reactive, computed, readonly } from 'vue'
import { FX_PARAM_DEFAULTS, FX_EFFECTS, normalizeFxParams, normalizeFxEffect } from '../utils/fxParams'

/**
 * DARKROOM 主题与特效系统（由独立 demo 迁移）。
 * 主题层只定义语义 token；内容层保留用户原色；渲染层做 WCAG 对比度适配。
 */
export const THEMES = [
  { k: 'darkroom', n: '暗房', d: '精密仪器 / 电光青', c: ['#06090f', '#0b111b', '#00f0d4'], tone: 'dark' },
  { k: 'plain', n: '朴素', d: '纯白零装饰 / 目录树菜单', c: ['#ffffff', '#f5f5f5', '#111111'], tone: 'light' },
  { k: 'prism', n: '晶白', d: '白底 / 全特效光晕', c: ['#f7fbff', '#eef6ff', '#0284c7'], tone: 'light' },
  { k: 'aurora', n: '极光', d: '紫青流光 / 星云', c: ['#08061a', '#181438', '#c084fc'], tone: 'dark' },
  { k: 'amber', n: '琥珀', d: '暖金米白 / 焦糖', c: ['#fdf8f0', '#f9efe0', '#d97706'], tone: 'light' },
  { k: 'ocean', n: '海洋', d: '淡蓝潮汐 / 清透水光', c: ['#e9f4fd', '#cde5f6', '#0369a1'], tone: 'light' },
  { k: 'forest', n: '森林', d: '浅绿林光 / 薄荷微岚', c: ['#e9f5ec', '#d3ebd9', '#0b7032'], tone: 'light' },
  { k: 'dusk', n: '暮色', d: '暖橙紫 / 黄昏', c: ['#17101f', '#2c1d3a', '#fb923c'], tone: 'dark' },
  { k: 'cyber', n: '赛博', d: '霓虹洋红 / 扫描线', c: ['#04060c', '#0e1526', '#ff2e97'], tone: 'dark' },
]

/** 主题列表分组：暗色系 / 亮色系（plain 单独置顶，不进入分组网格） */
export function getThemeGroups(themes = THEMES) {
  const list = themes.filter((t) => t.k !== 'plain')
  return [
    { key: 'dark', label: '暗色系 / DARK', items: list.filter((t) => t.tone === 'dark') },
    { key: 'light', label: '亮色系 / LIGHT', items: list.filter((t) => t.tone !== 'dark') },
  ].filter((g) => g.items.length)
}

export const FX_DEFAULTS = {
  trail: true,
  spotlight: true,
  click: true,
  field: true,
  decode: true,
}

export const PERF_LEVELS = {
  ultra: { particles: 40, radius: 130, interval: 72, idle: 560 },
  balanced: { particles: 18, radius: 120, interval: 110, idle: 380 },
  eco: { particles: 0, radius: 0, interval: 200, idle: 0 },
}

export const FLOAT_HIDE_DEFAULT = true
export const STORAGE_KEYS = {
  theme: 'darkroom.theme',
  fx: 'darkroom.fx',
  fxParams: 'darkroom.fxParams',
  perf: 'darkroom.perf',
  hide: 'darkroom.hide',
  panels: 'darkroom.panels',
  float: 'darkroom.float',
  floatStyleOverride: 'darkroom.floatStyleOverride',
  welcome: 'darkroom.welcome',
}
/** 会话级标记：登录提示仅在同一登录会话展示一次（刷新不重复，退出后清理） */
export const SESSION_KEYS = {
  loginHint: 'darkroom.loginHint',
}
/** 主题 token 过渡时长（统一约 0.4s） */
export const THEME_SWITCH_MS = 400
/** 主题切换后中央主题名展示时序（淡入 180 + 停留 500 + 淡出 280 = 960ms） */
export const THEME_TOAST_TIMING = { inMs: 180, holdMs: 500, outMs: 280 }
/** 主题切换 3D 旋转放大脉冲时长：与中央文字展示总时长严格一致（960ms） */
export const THEME_PULSE_MS = THEME_TOAST_TIMING.inMs + THEME_TOAST_TIMING.holdMs + THEME_TOAST_TIMING.outMs
/** 主题卡片悬停蓄满 1s 后，目标主题预览/应用时的转变过渡时长（覆盖层动效） */
export const THEME_SHIFT_MS = 760
/** 主题按钮悬停不再展开菜单；菜单仅点击/键盘打开 */
export const THEME_HOVER = { openDelay: 110, closeDelay: 240 }
/** 主题卡片悬停蓄力“时间虫洞”时长：蓄满 1s 后才演示整站预览 */
export const THEME_WORMHOLE_MS = 1000
/** 悬停裂纹最长生长时长 */
export const CRACK_HOVER_MS = 4200
/** 聚光光斑尺寸（px，较上一轮 320 明显缩小） */
export const SPOTLIGHT_SIZE = 220
/** 引导提示展示时长；引导期间主题按钮保持 5s 后隐入边缘把手 */
export const HINT_DURATION_MS = 5200
export const GUIDE_BUTTON_HOLD_MS = 5000

export function parseColor(c) {
  c = String(c || '').trim()
  if (c.startsWith('#')) {
    let h = c.slice(1)
    if (h.length === 3) h = h.split('').map((x) => x + x).join('')
    const v = parseInt(h, 16)
    if (!Number.isFinite(v)) return [128, 128, 128]
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
  }
  const m = c.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  return m ? [+m[1], +m[2], +m[3]] : [128, 128, 128]
}

export function luminance(c) {
  const [r, g, b] = parseColor(c).map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a, b) {
  const x = luminance(a)
  const y = luminance(b)
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 10) / 10
}

export function mixColor(a, b, t) {
  const A = parseColor(a)
  const B = parseColor(b)
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/** 内容色 × 主题兼容：严格保真 / 跟随语义 / 智能对比度适配 */
export function adaptContentColor(hex, bg, fg, mode = 'smart') {
  const raw = contrastRatio(hex, bg)
  if (mode === 'raw') {
    return { color: hex, text: luminance(hex) > 0.5 ? '#111111' : '#ffffff', ratio: raw, action: '原色保真，不改动', border: hex }
  }
  if (mode === 'semantic') {
    const panel = '#ffffff'
    return { color: panel, text: fg, ratio: contrastRatio(panel, fg), action: '→ var(--panel) / --text', border: 'var(--line-strong)' }
  }
  const dark = luminance(bg) < 0.35
  let out = hex
  let action = '无需调整'
  if (dark && luminance(hex) > 0.72) {
    out = mixColor(hex, bg, 0.36)
    action = '暗色压亮 36% + 描边隔离'
  } else if (!dark && luminance(hex) > 0.72 && raw < 3) {
    let t = 0
    for (let i = 0; i < 8 && contrastRatio(out, bg) < 3.2; i++) { t += 0.1; out = mixColor(hex, fg, t) }
    action = `浅底白块补边 ${Math.round(t * 100)}% + 描边`
  } else if (!dark && luminance(hex) < 0.12) {
    out = mixColor(hex, bg, 0.16)
    action = '浅色柔化 16% 降低压迫'
  } else if (raw < 3.2) {
    let t = 0
    for (let i = 0; i < 8 && contrastRatio(out, bg) < 3.2; i++) { t += 0.1; out = mixColor(hex, fg, t) }
    action = `对比度调和 ${Math.round(t * 100)}%`
  }
  const text = contrastRatio(out, '#111111') >= contrastRatio(out, '#ffffff') ? '#111111' : '#ffffff'
  return { color: out, text, ratio: contrastRatio(out, bg), action, border: 'var(--line-strong)' }
}

export function detectPerfLevel(mode, env = {}) {
  if (mode !== 'auto') return mode
  const cores = env.cores || (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 4) || 4
  const mem = env.mem || (typeof navigator !== 'undefined' ? navigator.deviceMemory : 4) || 4
  const reduced = env.reduced !== undefined ? env.reduced : (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  if (cores <= 2 || mem <= 2 || reduced) return 'eco'
  // 手机/触屏设备：核心数往往很高（8 核）但 GPU / 主线程远弱于桌面，自动档最高只给 balanced，保障页面切换与滚动顺滑
  const coarse = env.mobile !== undefined
    ? env.mobile
    : (typeof window !== 'undefined' && (
      window.innerWidth <= 900 ||
      (typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches))
    ))
  if (coarse) return (cores <= 4 || mem <= 4) ? 'eco' : 'balanced'
  if (cores <= 4 || mem <= 4) return 'balanced'
  return 'ultra'
}

function safeGet(key) {
  try { return localStorage.getItem(key) } catch (_) { return null }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value) } catch (_) {}
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback }
  } catch (_) {
    return { ...fallback }
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch (_) {}
}

/** 首次访问（无主题记录）默认暗房主题；已有记录则按已选主题进入 */
export function resolveInitialTheme(stored) {
  return stored && THEMES.some((t) => t.k === stored) ? stored : 'darkroom'
}

/** 首次访问且尚未关闭过引导时才展示新手提示 */
export function shouldShowWelcome(storedTheme, welcomeSeen) {
  return !storedTheme && !welcomeSeen
}

/* ---------- 会话级登录提示标记（sessionStorage） ---------- */
function safeSessionGet(key) {
  try { return sessionStorage.getItem(key) } catch (_) { return null }
}
function safeSessionSet(key, value) {
  try { sessionStorage.setItem(key, value) } catch (_) {}
}
function safeSessionRemove(key) {
  try { sessionStorage.removeItem(key) } catch (_) {}
}
export function getLoginHintState() {
  return safeSessionGet(SESSION_KEYS.loginHint) || ''
}
export function markLoginHintPending() {
  safeSessionSet(SESSION_KEYS.loginHint, 'pending')
}
export function markLoginHintShown() {
  safeSessionSet(SESSION_KEYS.loginHint, 'shown')
}
export function clearLoginHint() {
  safeSessionRemove(SESSION_KEYS.loginHint)
}
/** 登录提示是否应展示（仅 pending 状态展示一次） */
export function shouldShowLoginHint(state) {
  return state === 'pending'
}

/* ---------- 专注快捷键：F 单键切换（带触发保护） ---------- */
/** 判断事件目标是否为可编辑元素（输入框 / 文本域 / 下拉 / contenteditable） */
export function isEditableTarget(target) {
  if (!target) return false
  const tag = String(target.tagName || '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable === true) return true
  try {
    const attr = target.getAttribute && target.getAttribute('contenteditable')
    if (attr !== null && attr !== undefined && attr !== 'false') return true
  } catch (_) {}
  return false
}

/**
 * 纯函数：判断键盘事件是否应触发专注模式切换
 * 保护：输入框/可编辑元素、搜索展开、菜单/弹窗/画板打开、修饰键、输入法组合、长按重复、plain 主题
 */
export function shouldTriggerFocusShortcut(event, state = {}) {
  if (!event) return false
  if (state.isPlain) return false
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  if (event.repeat) return false
  if (event.isComposing || state.composing) return false
  const key = String(event.key || '').toLowerCase()
  if (key !== 'f') return false
  if (state.editable || isEditableTarget(event.target)) return false
  if (state.searchOpen || state.menuOpen || state.boardOpen || state.dialogOpen) return false
  return true
}

/* ---------- 主题切换中央提示时序（纯函数） ---------- */
export function themeToastTimeline(reduced = false) {
  if (reduced) return { inMs: 100, holdMs: 0, outMs: 100, totalMs: 200, reduced: true }
  const { inMs, holdMs, outMs } = THEME_TOAST_TIMING
  return { inMs, holdMs, outMs, totalMs: inMs + holdMs + outMs, reduced: false }
}

/* ---------- 主题按钮悬停判定（纯函数）：悬停永不展开菜单，仅点击/键盘展开 ---------- */
export function shouldOpenThemeMenuOnHover() { return false }
export function shouldCloseThemeMenuAfterLeave() { return false }

/** 主题卡片悬停蓄力：经过 ms 毫秒且仍停留在同一卡片、菜单打开、未拖拽时才触发整站预览 */
export function shouldPreviewThemeOnHover({ elapsed = 0, stillHovered = false, menuOpen = false, dragging = false, key = '', previewKey = '' } = {}) {
  if (elapsed < THEME_WORMHOLE_MS) return false
  if (!stillHovered || !menuOpen || dragging) return false
  if (!key || previewKey === key) return false
  return true
}

/** 时间虫洞进度 0..1（供卡片特效与测试使用） */
export function wormholeProgress(elapsed = 0) {
  return Math.max(0, Math.min(1, Number(elapsed) / THEME_WORMHOLE_MS))
}

/** 悬停裂纹生长进度 0..1（超过上限保持满幅） */
export function crackGrowProgress(elapsed = 0) {
  return Math.max(0, Math.min(1, Number(elapsed) / CRACK_HOVER_MS))
}

/* ---------- 边缘把手显示条件（纯函数） ---------- */
export function shouldShowEdgeHandle({
  autoHide = false,
  plain = false,
  focus = false,
  routePath = '/',
  width = 0,
  hidden = false,
  slipped = false,
  boardOpen = false,
  guided = false,
} = {}) {
  if (focus) return false
  if ((Number(width) || 0) <= 900) return false
  if (hidden || boardOpen) return false
  // 引导收隐（首访/登录提示后主题按钮 5s 自动隐入边缘）：plain 与首页也显示把手
  if (guided) return !!slipped
  // 朴素主题同样支持主题坞自动隐藏后的边缘把手召回（与其它主题一致）
  if (!autoHide) return false
  if (routePath === '/') return false
  return !!slipped
}

const storedTheme = (() => {
  const v = safeGet(STORAGE_KEYS.theme)
  return v && THEMES.some((t) => t.k === v) ? v : null
})()
const storedWelcomeSeen = safeGet(STORAGE_KEYS.welcome) === '1'
const initialWelcome = shouldShowWelcome(storedTheme, storedWelcomeSeen)

/** 读取特效开关配置：仅保留当前存在的键（自动清理历史遗留键，如已删除的 tilt） */
function readFxConfig() {
  const stored = readJson(STORAGE_KEYS.fx, FX_DEFAULTS)
  const out = {}
  for (const k of Object.keys(FX_DEFAULTS)) out[k] = stored[k] !== undefined ? !!stored[k] : FX_DEFAULTS[k]
  return out
}

/** 读取特效参数配置：全部参数归一化（夹取范围 / 校验枚举），缺省补默认值 */
function readFxParams() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.fxParams)
    return normalizeFxParams(raw ? JSON.parse(raw) : null)
  } catch (_) {
    return normalizeFxParams(null)
  }
}

export const darkroom = reactive({
  themeKey: resolveInitialTheme(storedTheme),
  /** 悬停主题卡片时的临时预览 key（不写入 localStorage，不改变已应用主题） */
  previewKey: null,
  firstVisit: !storedTheme,
  fx: readFxConfig(),
  /** 六类特效参数（立即生效，持久化到 localStorage） */
  fxParams: readFxParams(),
  perfMode: safeGet(STORAGE_KEYS.perf) || 'auto',
  perfLevel: 'balanced',
  railOpen: false,
  hiddenPanels: readJson(STORAGE_KEYS.hide, {}),
  panelPositions: readJson(STORAGE_KEYS.panels, {}),
  floatAutoHide: (() => {
    const cfg = readJson(STORAGE_KEYS.float, { autoHide: FLOAT_HIDE_DEFAULT })
    return cfg.autoHide !== false
  })(),
  themeMenuOpen: false,
  settingsOpen: false,
  userMenuOpen: false,
  managerOpen: false,
  plainExpanded: true,
  focusMode: false,
  boardOpen: false,
  /** 主题切换冷却期：期间暂停高开销绘制（backdrop-filter / 粒子 / 星尘），不丢开关 */
  themeSwitching: false,
  welcomeVisible: initialWelcome,
  welcomeKind: initialWelcome ? 'first-visit' : '',
  perf: { fps: 0, ms: 0, active: '待机', particles: 26 },
})

let themeSwitchTimer = 0
/** 进入主题切换冷却期（约 0.48s 后自动恢复） */
export function beginThemeSwitch() {
  if (typeof document === 'undefined') return
  darkroom.themeSwitching = true
  if (themeSwitchTimer) clearTimeout(themeSwitchTimer)
  themeSwitchTimer = setTimeout(() => {
    themeSwitchTimer = 0
    darkroom.themeSwitching = false
  }, THEME_SWITCH_MS + 80)
}

/** 实际生效的主题 key（预览优先） */
export const effectiveThemeKey = computed(() => darkroom.previewKey || darkroom.themeKey)
export const themeIndex = computed(() => Math.max(0, THEMES.findIndex((t) => t.k === darkroom.themeKey)))
export const currentTheme = computed(() => THEMES[themeIndex.value] || THEMES[0])
export const effectiveTheme = computed(() => THEMES.find((t) => t.k === effectiveThemeKey.value) || THEMES[0])
export const isPlain = computed(() => effectiveThemeKey.value === 'plain')
export const isPreviewing = computed(() => !!darkroom.previewKey && darkroom.previewKey !== darkroom.themeKey)

/**
 * 应用主题
 * @param {string} key 主题 key
 * @param {boolean} announce 是否派发 darkroom:theme-change
 * @param {boolean} persist 是否写入 localStorage（显式选择才持久化）
 */
export function applyTheme(key, announce = false, persist = true) {
  const t = THEMES.find((x) => x.k === key) || THEMES[0]
  darkroom.themeKey = t.k
  darkroom.previewKey = null
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t.k
    beginThemeSwitch()
    if (announce) {
      document.dispatchEvent(new CustomEvent('darkroom:theme-change', { detail: t }))
    }
  }
  if (persist) safeSet(STORAGE_KEYS.theme, t.k)
}

/** 悬停预览：仅实时切换界面主题，不改已应用主题与 localStorage */
export function previewTheme(key) {
  const t = THEMES.find((x) => x.k === key)
  if (!t) return
  if (darkroom.previewKey === t.k && typeof document !== 'undefined' && document.documentElement.dataset.theme === t.k) return
  darkroom.previewKey = t.k
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t.k
    beginThemeSwitch()
  }
}

/** 结束预览：恢复到正式已应用主题 */
export function cancelThemePreview() {
  if (!darkroom.previewKey) return
  darkroom.previewKey = null
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = darkroom.themeKey
    beginThemeSwitch()
  }
}

export function setThemeByIndex(i, announce = true) {
  const idx = ((i % THEMES.length) + THEMES.length) % THEMES.length
  applyTheme(THEMES[idx].k, announce, true)
}

export function toggleFx(key) {
  if (!(key in darkroom.fx)) return
  darkroom.fx[key] = !darkroom.fx[key]
  writeJson(STORAGE_KEYS.fx, darkroom.fx)
}

/**
 * 更新单个特效参数：夹取范围后立即写入响应式状态并持久化。
 * 正在播放的一次性动画（点击 / 解码 / 悬浮窗消散）使用触发时的参数快照，新参数只作用于下一次触发。
 */
export function setFxParam(effect, key, value) {
  const def = FX_EFFECTS.find((e) => e.key === effect)
  if (!def) return
  const current = darkroom.fxParams[effect] || normalizeFxEffect(effect, FX_PARAM_DEFAULTS[effect])
  const patch = { ...current, [key]: value }
  const next = normalizeFxEffect(effect, patch)
  darkroom.fxParams[effect] = next
  writeJson(STORAGE_KEYS.fxParams, darkroom.fxParams)
  // 显式选择悬浮窗样式（含“星尘坍缩”）即覆盖各面板默认样式；恢复默认时清除此标记
  if (effect === 'float' && key === 'style') safeSet(STORAGE_KEYS.floatStyleOverride, '1')
}

/** 恢复某个特效的全部参数为默认值（不影响总开关，也不重置其它特效） */
export function resetFxEffect(effect) {
  if (!FX_PARAM_DEFAULTS[effect]) return
  darkroom.fxParams[effect] = normalizeFxEffect(effect, FX_PARAM_DEFAULTS[effect])
  writeJson(STORAGE_KEYS.fxParams, darkroom.fxParams)
  if (effect === 'float') {
    try { localStorage.removeItem(STORAGE_KEYS.floatStyleOverride) } catch (_) {}
  }
}

export function setPerfMode(mode) {
  darkroom.perfMode = mode
  darkroom.perfLevel = detectPerfLevel(mode)
  darkroom.perf.particles = PERF_LEVELS[darkroom.perfLevel].particles
  safeSet(STORAGE_KEYS.perf, mode)
}

export function togglePanelHidden(key, force) {
  darkroom.hiddenPanels[key] = force !== undefined ? !!force : !darkroom.hiddenPanels[key]
  writeJson(STORAGE_KEYS.hide, darkroom.hiddenPanels)
}

export function savePanelPosition(key, x, y) {
  darkroom.panelPositions[key] = { x: Math.round(x), y: Math.round(y) }
  writeJson(STORAGE_KEYS.panels, darkroom.panelPositions)
}

export function clearPanelPosition(key) {
  if (!darkroom.panelPositions[key]) return
  delete darkroom.panelPositions[key]
  writeJson(STORAGE_KEYS.panels, darkroom.panelPositions)
}

/** 悬浮窗自动隐藏/滑出开关（默认开启，持久化） */
export function setFloatAutoHide(value) {
  darkroom.floatAutoHide = !!value
  writeJson(STORAGE_KEYS.float, { autoHide: darkroom.floatAutoHide })
}
export function toggleFloatAutoHide() {
  setFloatAutoHide(!darkroom.floatAutoHide)
}

/**
 * 关闭引导提示
 * @param {string} kind 'first-visit'（默认，写入永久标记）| 'login'（仅会话级提示，不写永久标记）
 */
export function dismissWelcome(kind) {
  if (!darkroom.welcomeVisible && !darkroom.welcomeKind) return
  const k = kind || darkroom.welcomeKind || 'first-visit'
  darkroom.welcomeVisible = false
  darkroom.welcomeKind = ''
  if (k !== 'login') safeSet(STORAGE_KEYS.welcome, '1')
}

export function setFocusMode(on) {
  darkroom.focusMode = !!on
}

export function setBoardOpen(open) {
  darkroom.boardOpen = !!open
}

export function initDarkroom() {
  // 首次访问不写入 localStorage（保持“仅选择后写入”的语义）
  const t = THEMES.find((x) => x.k === darkroom.themeKey) || THEMES[0]
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t.k
  }
  setPerfMode(darkroom.perfMode)
}

export function useDarkroom() {
  return {
    darkroom,
    THEMES,
    FX_DEFAULTS,
    PERF_LEVELS,
    FLOAT_HIDE_DEFAULT,
    STORAGE_KEYS,
    SESSION_KEYS,
    THEME_SWITCH_MS,
    THEME_TOAST_TIMING,
    THEME_PULSE_MS,
    THEME_SHIFT_MS,
    THEME_HOVER,
    currentTheme,
    effectiveTheme,
    effectiveThemeKey,
    themeIndex,
    isPlain,
    isPreviewing,
    applyTheme,
    previewTheme,
    cancelThemePreview,
    beginThemeSwitch,
    setThemeByIndex,
    toggleFx,
    setFxParam,
    resetFxEffect,
    setPerfMode,
    togglePanelHidden,
    savePanelPosition,
    clearPanelPosition,
    setFloatAutoHide,
    toggleFloatAutoHide,
    dismissWelcome,
    setFocusMode,
    setBoardOpen,
    initDarkroom,
    resolveInitialTheme,
    shouldShowWelcome,
    getLoginHintState,
    markLoginHintPending,
    markLoginHintShown,
    clearLoginHint,
    shouldShowLoginHint,
    shouldTriggerFocusShortcut,
    isEditableTarget,
    themeToastTimeline,
    shouldOpenThemeMenuOnHover,
    shouldCloseThemeMenuAfterLeave,
    shouldShowEdgeHandle,
    getThemeGroups,
    shouldPreviewThemeOnHover,
    wormholeProgress,
    crackGrowProgress,
    adaptContentColor,
    contrastRatio,
    luminance,
    mixColor,
    parseColor,
    detectPerfLevel,
    readonly,
  }
}
