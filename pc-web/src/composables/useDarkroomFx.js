import { watch, onMounted, onUnmounted } from 'vue'
import { darkroom, isPlain, PERF_LEVELS, parseColor } from './useDarkroom'
import { FX_PARAM_DEFAULTS } from '../utils/fxParams'

/**
 * DARKROOM 实时特效引擎（移植自 demo V2 动效引擎，并支持六类特效参数实时配置）
 * - 鼠标拖尾光束 trail / 悬停聚光光斑 spotlight / 点击效果 click
 * - 粒子信号场 field（2 种样式）/ 进入解码动效 decode（逐字乱码解码）/ 悬浮窗聚合消散（参数由 floatSlip 读取）
 * - 受 5 个开关、性能档位、prefers-reduced-motion 控制
 * - 画板编辑器打开 / 专注模式 / 页面隐藏时全部暂停并清理相关 DOM
 * - 空闲 0 rAF（按需唤醒），关闭开关立即清除对应 DOM 与监听
 * - 连续动画读取当前参数实时生效；一次性动画在触发时抓取参数快照，新参数只用于下一次触发
 */

const EFFECT_KEYS = ['trail', 'spotlight', 'click', 'field', 'decode']
const TAU = Math.PI * 2
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a))
const numOr = (v, fallback) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** 粒子信号场内部固定常量（原配置项已精简为固定值） */
const FIELD_LINK_DIST = 110
const FIELD_MOUSE_STRENGTH = 0.55
/** 未与鼠标交互时的环境粒子自然寿命（秒）；「粒子存活时长」专指交互后的持续展示时长 */
const FIELD_NATURAL_LIFE = 7
const FIELD_FADE_OUT_SEC = 0.8
const FIELD_COUNT_MIN = 10
const FIELD_COUNT_MAX = 500
const FIELD_DEFAULT_COUNT = 100
const fieldCountOf = (p) => clamp(Math.round(numOr(p && p.count, FIELD_DEFAULT_COUNT)), FIELD_COUNT_MIN, FIELD_COUNT_MAX)
const fieldStyleOf = (p) => (p && p.style === 'orbit' ? 'orbit' : 'scatter')

/** 点击效果粒子固定缓动（原“阻力衰减”配置项已去除） */
const CLICK_EASING = 'cubic-bezier(.2, .8, .2, 1)'

/** 进入解码动效乱码字符集 */
const DECODE_GLYPHS = '!<>-_\\/[]{}—=+*^?#$%&01ABCDEFXYZｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ'
const DECODE_STYLE_VARS = ['--fx-decode-dur', '--fx-decode-scan-dur']

/** 点击效果“仅按钮”作用域 */
export const CLICK_BUTTON_SCOPE = [
  'button',
  'a[href]',
  '[role="button"]',
  'input[type="button"]',
  'input[type="submit"]',
  'input[type="reset"]',
  '.toggle',
  '.seg button',
  '.spine-btn',
  '.sub-item',
  '.cmd-item',
  '.tm-card',
  '[data-clickable]',
].join(', ')

/** 判断点击目标是否属于按钮类元素（“仅按钮”触发范围） */
export function isClickTarget(target) {
  try {
    return !!(target && typeof target.closest === 'function' && target.closest(CLICK_BUTTON_SCOPE))
  } catch (_) {
    return false
  }
}

/**
 * 解析当前生效的特效开关（纯函数，便于单测）
 * - plain / 画板打开 / 专注模式 / 页面隐藏 / reduced-motion：全部禁用
 * - eco：关闭连续动画类（trail / field），保留一次性 CSS 反馈（click / decode）与悬停光斑
 */
export function resolveFxState({
  fx = {},
  plain = false,
  boardOpen = false,
  focus = false,
  hidden = false,
  reduce = false,
  level = 'balanced',
} = {}) {
  const blocked = !!(plain || boardOpen || focus || hidden || reduce)
  if (blocked) {
    return { trail: false, spotlight: false, click: false, field: false, decode: false, active: false }
  }
  const eco = level === 'eco'
  const state = {
    trail: !!fx.trail && !eco,
    spotlight: !!fx.spotlight,
    click: !!fx.click,
    field: !!fx.field && !eco,
    decode: !!fx.decode,
  }
  state.active = state.trail || state.field
  return state
}

/**
 * 悬停聚光亮起范围（纯配置）：仅顶部搜索胶囊与其下拉、左侧星链菜单栏；
 * 右侧主题按钮坞（.sat-dock）、底部遥测条（.telemetry）以及朴素主题菜单/主题按钮均不展示聚光虚影。
 * 参数“作用范围=全页面”时由引擎内部放宽到整页。
 */
export const SPOTLIGHT_SCOPE = '.cmdbar, .cmd-drop, .spine, .rail-sub, .sub-item'

/** 判断事件目标是否命中聚光作用域（纯 DOM 判断，便于单测） */
export function isSpotlightTarget(target) {
  const inScope = target && target.closest ? target.closest(SPOTLIGHT_SCOPE) : null
  return !!(inScope && !(inScope.closest && inScope.closest('[data-board-editor]')))
}

/** 聚光是否允许生效：朴素主题整体关闭，画板 / 专注 / reduced-motion / 页面隐藏时关闭 */
export function isSpotlightAllowed({
  enabled = true,
  plain = false,
  boardOpen = false,
  focus = false,
  reduce = false,
  hidden = false,
} = {}) {
  return !!enabled && !plain && !boardOpen && !focus && !reduce && !hidden
}

function readCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    return v || fallback
  } catch (_) {
    return fallback
  }
}

function fxParamsOf(key) {
  const raw = darkroom.fxParams && darkroom.fxParams[key]
  return raw && typeof raw === 'object' ? raw : FX_PARAM_DEFAULTS[key]
}

function snapshotParams(key) {
  const src = fxParamsOf(key)
  const out = { ...src }
  if (Array.isArray(out.types)) out.types = out.types.slice()
  return out
}

function cssRgba(color, alpha) {
  const [r, g, b] = parseColor(color)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`
}

export function useDarkroomFx() {
  let started = false
  let destroyed = false

  // DOM refs
  let fieldCanvas = null
  let fieldCtx = null
  let beamCanvas = null
  let beamCtx = null
  let spotlightEl = null
  let spotMaskEl = null

  // 运行态
  let W = 0
  let H = 0
  let particles = []
  const mouse = { x: -999, y: -999 }
  let trail = []
  let raf = 0
  let moveRaf = 0
  let pendingMove = null
  let until = 0
  let lastDraw = 0
  let frames = 0
  let sampleAt = 0
  let lowCount = 0
  let cssCache = {}
  let cssAt = 0
  let reduced = false
  let boardDomOpen = false
  let lastEffKey = ''
  let lastPointerAt = 0
  let fieldMeta = { style: '', count: 0, pulses: [], lastNow: 0, orbitCenters: null, orbitTrail: null, orbitMaxA: 0 }
  let mainRectCache = { rects: null, sig: '', at: 0 }
  let decodeState = null
  let lastSpot = { target: null, x: 0, y: 0 }
  let spotLookSig = ''
  let spotPosSig = ''
  const timers = new Set()
  let reduceMql = null
  let observer = null
  let contentObserver = null
  let contentDirty = true
  const onContentScroll = () => { contentDirty = true }

  /* ---------- 环境检测 ---------- */
  function detectBoardDom() {
    try {
      if (darkroom.boardOpen) return true
      if (typeof location !== 'undefined' && /(^|\/)board(\/|$)/i.test(location.pathname)) return true
      return !!document.querySelector('[data-board-editor]')
    } catch (_) {
      return false
    }
  }

  function effective() {
    const level = darkroom.perfLevel || 'balanced'
    return resolveFxState({
      fx: darkroom.fx,
      plain: isPlain.value,
      boardOpen: boardDomOpen || darkroom.boardOpen,
      focus: darkroom.focusMode,
      hidden: typeof document !== 'undefined' && document.hidden,
      reduce: reduced,
      level,
    })
  }

  /**
   * 悬停聚光虚影的独立开关：默认仅作用于顶部搜索胶囊与左侧菜单栏（SPOTLIGHT_SCOPE 限定），
   * 参数作用范围为“全页面”时由 updateSpotlight 放宽；朴素主题整体关闭（isSpotlightAllowed）。
   */
  function effectiveSpotlight() {
    return isSpotlightAllowed({
      enabled: !!(darkroom.fx && darkroom.fx.spotlight),
      plain: isPlain.value,
      boardOpen: boardDomOpen || darkroom.boardOpen,
      focus: darkroom.focusMode,
      reduce: reduced,
      hidden: typeof document !== 'undefined' && document.hidden,
    })
  }

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id)
      try { fn() } catch (_) {}
    }, ms)
    timers.add(id)
    return id
  }
  function clearTimers() {
    for (const id of timers) clearTimeout(id)
    timers.clear()
  }

  /* ---------- DOM 节点（关闭即移除） ---------- */
  function getDpr() {
    return Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1))
  }

  function ensureCanvas(kind) {
    const canvas = document.createElement('canvas')
    canvas.className = `fx-layer fx-${kind}-canvas`
    canvas.setAttribute('aria-hidden', 'true')
    canvas.setAttribute(`data-fx-${kind}`, '')
    const dpr = getDpr() * (kind === 'field' ? 0.6 : 1)
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr))
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr))
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;display:block;'
    document.body.appendChild(canvas)
    const ctx = (() => {
      try { return canvas.getContext('2d', { alpha: true, desynchronized: true }) } catch (_) { return null }
    })()
    if (ctx) {
      try { ctx.setTransform(dpr, 0, 0, dpr, 0, 0) } catch (_) {}
    }
    return { canvas, ctx }
  }

  function ensureField() {
    if (fieldCanvas && fieldCanvas.isConnected) return
    const { canvas, ctx } = ensureCanvas('field')
    fieldCanvas = canvas
    fieldCtx = ctx
    fieldCanvas.style.opacity = '.9'
    applyFieldScope()
    resizeCanvases()
  }
  function applyFieldScope() {
    if (!fieldCanvas) return
    const scope = fxParamsOf('field').scope
    fieldCanvas.style.zIndex = scope === 'page' ? '9996' : '120'
    mainRectCache = { rects: null, sig: '', at: 0 }
  }
  function removeField() {
    if (fieldCanvas) fieldCanvas.remove()
    fieldCanvas = null
    fieldCtx = null
    particles = []
    fieldMeta = { style: '', count: 0, pulses: [], lastNow: 0, orbitCenters: null, orbitTrail: null, orbitMaxA: 0 }
    mainRectCache = { rects: null, sig: '', at: 0 }
  }

  function ensureBeam() {
    if (beamCanvas && beamCanvas.isConnected) return
    const { canvas, ctx } = ensureCanvas('beam')
    beamCanvas = canvas
    beamCtx = ctx
    beamCanvas.style.zIndex = '9990'
    resizeCanvases()
  }
  function removeBeam() {
    if (beamCanvas) beamCanvas.remove()
    beamCanvas = null
    beamCtx = null
    trail = []
  }

  function ensureSpotlight() {
    if (!spotlightEl || !spotlightEl.isConnected) {
      spotlightEl = document.createElement('div')
      spotlightEl.className = 'fx-layer fx-spotlight'
      spotlightEl.setAttribute('data-fx-spotlight', '')
      spotlightEl.setAttribute('aria-hidden', 'true')
      spotlightEl.style.cssText = 'position:fixed;left:0;top:0;width:132px;height:132px;pointer-events:none;z-index:9990;border-radius:50%;opacity:0;will-change:transform,opacity;transition:opacity .16s ease;transform:translate3d(-200px,-200px,0);'
      document.body.appendChild(spotlightEl)
    }
    if (!spotMaskEl || !spotMaskEl.isConnected) {
      spotMaskEl = document.createElement('div')
      spotMaskEl.className = 'fx-layer fx-spot-mask'
      spotMaskEl.setAttribute('data-fx-spot-mask', '')
      spotMaskEl.setAttribute('aria-hidden', 'true')
      spotMaskEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9989;opacity:0;transition:opacity .18s ease;'
      document.body.appendChild(spotMaskEl)
    }
  }
  function hideSpotlight() {
    if (spotlightEl) {
      spotlightEl.style.opacity = '0'
      spotlightEl.style.display = 'none'
    }
    if (spotMaskEl) spotMaskEl.style.opacity = '0'
  }
  function removeSpotlight() {
    if (spotlightEl) spotlightEl.remove()
    if (spotMaskEl) spotMaskEl.remove()
    spotlightEl = null
    spotMaskEl = null
    lastSpot = { target: null, x: 0, y: 0 }
    spotLookSig = ''
    spotPosSig = ''
  }

  function clearClickFx() {
    try {
      document.querySelectorAll('.fx-spark, .fx-hit-ring, .fx-hit-wave').forEach((n) => n.remove())
    } catch (_) {}
  }

  function restoreDecodeJobs(st) {
    if (!st) return
    for (const job of st.jobs) {
      for (const entry of job.nodes) {
        try { if (entry.node) entry.node.nodeValue = entry.orig } catch (_) {}
      }
      try {
        job.el.classList.remove('fx-decode')
        job.el.style.animationDelay = ''
        for (const k of DECODE_STYLE_VARS) job.el.style.removeProperty(k)
      } catch (_) {}
    }
  }

  function stopDecodeAnimation() {
    const st = decodeState
    if (!st) return
    decodeState = null
    if (st.raf) {
      try { cancelAnimationFrame(st.raf) } catch (_) {}
      st.raf = 0
    }
    if (st.timer) {
      try { clearTimeout(st.timer) } catch (_) {}
      timers.delete(st.timer)
      st.timer = 0
    }
    restoreDecodeJobs(st)
  }

  function clearDecodeFx() {
    stopDecodeAnimation()
    try {
      document.querySelectorAll('.fx-decode').forEach((n) => {
        n.classList.remove('fx-decode')
        n.style.animationDelay = ''
        for (const k of DECODE_STYLE_VARS) n.style.removeProperty(k)
      })
    } catch (_) {}
  }

  function clearCanvases() {
    try {
      clearCanvas(fieldCtx, fieldCanvas)
      clearCanvas(beamCtx, beamCanvas)
    } catch (_) {}
    trail = []
    pendingMove = null
  }

  /* ---------- 尺寸与粒子 ---------- */
  function resizeCanvases() {
    if (typeof window === 'undefined') return
    W = window.innerWidth
    H = window.innerHeight
    const dpr = getDpr()
    for (const [kind, c] of [['field', fieldCanvas], ['beam', beamCanvas]]) {
      if (!c) continue
      const scale = kind === 'field' ? 0.6 : 1
      c.width = Math.max(1, Math.round(W * dpr * scale))
      c.height = Math.max(1, Math.round(H * dpr * scale))
      try {
        const cx = c.getContext('2d')
        if (cx) cx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0)
      } catch (_) {}
    }
    rebuildField()
  }

  /** 合并相交矩形，得到两两不相交的矩形集合（供 evenodd 裁剪挖孔，重叠会导致孔洞被反向填回） */
  function mergeRects(list) {
    const out = []
    for (const r of list) {
      let cur = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      let merged = true
      while (merged) {
        merged = false
        for (let i = 0; i < out.length; i++) {
          const q = out[i]
          if (cur.left < q.right && cur.right > q.left && cur.top < q.bottom && cur.bottom > q.top) {
            cur = {
              left: Math.min(cur.left, q.left),
              top: Math.min(cur.top, q.top),
              right: Math.max(cur.right, q.right),
              bottom: Math.max(cur.bottom, q.bottom),
            }
            cur.width = cur.right - cur.left
            cur.height = cur.bottom - cur.top
            out.splice(i, 1)
            merged = true
            break
          }
        }
      }
      out.push(cur)
    }
    return out
  }

  /**
   * 主体内容展示区域（当前页面里真实可见的内容块：卡片/面板/标题/段落/按钮/输入框/表格/图标/边框等）的并集矩形。
   * “非主体”触发范围 = 整屏减去这些内容块：内容块内部不绘制粒子，内容块之外的空白区域（以及卡片间隙、页面边距）照常绘制并可鼠标交互。
   */
  function contentRects(now) {
    const page = document.querySelector('.dr-page')
    const head = page && page.firstElementChild
    const sig = page ? `${page.scrollTop}|${head ? head.className || '' : ''}|${head ? head.childElementCount : 0}|${W}x${H}` : `none|${W}x${H}`
    if (!contentDirty && mainRectCache.rects && mainRectCache.sig === sig && now - mainRectCache.at < 1200) return mainRectCache.rects
    contentDirty = false
    let rects = []
    try {
      if (page) {
        const vw = Math.max(1, W)
        const vh = Math.max(1, H)
        const TEXT_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LI', 'TD', 'TH', 'LABEL', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'IMG', 'SVG', 'CANVAS', 'PRE', 'BLOCKQUOTE', 'VIDEO', 'A'])
        const raw = []
        const nodes = page.querySelectorAll('*')
        const maxScan = Math.min(nodes.length, 1400)
        const covered = (r) => {
          for (let i = 0; i < raw.length; i++) {
            const q = raw[i]
            if (r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1) return true
          }
          return false
        }
        for (let i = 0; i < maxScan && raw.length < 90; i++) {
          const el = nodes[i]
          const r = el.getBoundingClientRect()
          if (r.width < 3 || r.height < 3) continue
          if (r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) continue
          const rect = {
            left: Math.max(0, r.left),
            top: Math.max(0, r.top),
            right: Math.min(vw, r.right),
            bottom: Math.min(vh, r.bottom),
          }
          rect.width = rect.right - rect.left
          rect.height = rect.bottom - rect.top
          if (rect.width < 3 || rect.height < 3) continue
          // 已被祖先内容块覆盖（如表格单元格、卡片内文字）则跳过，避免大量重复计算
          if (covered(rect)) continue
          let cs = null
          try { cs = getComputedStyle(el) } catch (_) { cs = null }
          if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue
          const bg = cs.backgroundColor || ''
          let bgA = 0
          const m = bg.match(/rgba?\(([^)]+)\)/)
          if (m) {
            const parts = m[1].split(',')
            bgA = parts.length > 3 ? parseFloat(parts[3]) : 1
          } else if (bg.indexOf('color(') === 0) {
            bgA = 1
          }
          const hasBg = bgA > 0.04
          const hasBorder = (parseFloat(cs.borderTopWidth) || 0) > 0 || (parseFloat(cs.borderLeftWidth) || 0) > 0 || (parseFloat(cs.borderBottomWidth) || 0) > 0 || (parseFloat(cs.borderRightWidth) || 0) > 0
          const hasShadow = !!cs.boxShadow && cs.boxShadow !== 'none'
          if (!(hasBg || hasBorder || hasShadow || TEXT_TAGS.has(el.tagName))) continue
          raw.push(rect)
        }
        rects = mergeRects(raw)
      }
    } catch (_) { rects = [] }
    mainRectCache = { rects, sig, at: now }
    return rects
  }

  /** 重新生成当前样式所需的粒子结构（数量、样式或画布尺寸变化时调用） */
  function rebuildField() {
    const p = fxParamsOf('field')
    const style = fieldStyleOf(p)
    const count = fieldCountOf(p)
    const lifeParam = clamp(numOr(p.life, 6), 1, 30)
    const keepStyle = fieldMeta.style === style
    const prev = particles
    fieldMeta.style = style
    fieldMeta.count = count
    fieldMeta.pulses = fieldMeta.pulses || []
    fieldMeta.lastNow = 0
    if (keepStyle && prev.length === count && style === 'scatter') {
      for (const q of prev) {
        q.x = clamp(q.x, 0, W)
        q.y = clamp(q.y, 0, H)
      }
      darkroom.perf.particles = particles.length
      return
    }
    const w = Math.max(1, W)
    const h = Math.max(1, H)
    if (style === 'orbit') {
      const centerCount = w > 900 ? 3 : 2
      const centers = Array.from({ length: centerCount }, (_, i) => ({
        x: w * (centerCount === 2 ? (i === 0 ? 0.32 : 0.68) : (0.22 + i * 0.28)),
        y: h * (0.42 + (i % 2) * 0.18),
        phase: rand(TAU),
      }))
      fieldMeta.orbitCenters = centers
      const maxA = Math.min(260, Math.max(70, w * 0.17))
      fieldMeta.orbitMaxA = maxA
      particles = Array.from({ length: count }, (_, i) => {
        const a = 44 + Math.pow(Math.random(), 0.8) * maxA
        const sizeF = 0.6 + rand(0.7)
        const lifeSeed = 0.8 + rand(0.4)
        return {
          ci: i % centerCount,
          a, b: a * (0.42 + rand(0.45)),
          ang: rand(TAU),
          spd: (0.35 + rand(0.5)) / Math.sqrt(a / 110) * (Math.random() < 0.5 ? 1 : -1),
          ox: 0, oy: 0, dvx: 0, dvy: 0, by: 0,
          sizeF, lifeSeed, phase: rand(TAU),
          age: rand(0, lifeParam * lifeSeed),
        }
      })
      fieldMeta.orbitTrail = particles.map(() => null)
    } else {
      particles = Array.from({ length: count }, () => {
        const sizeF = 0.7 + rand(0.6)
        const lifeSeed = 0.8 + rand(0.4)
        return {
          x: rand(w), y: rand(h),
          vx: rand(-0.32, 0.32), vy: rand(-0.32, 0.32),
          sizeF, lifeSeed, phase: rand(TAU),
          age: rand(0, lifeParam * lifeSeed),
        }
      })
    }
    darkroom.perf.particles = particles.length
  }

  /* ---------- 颜色缓存 ---------- */
  function ensureCss(now) {
    if (now - cssAt > 1500 || !cssCache.sig) {
      const sig = readCssVar('--signal', '#00f0d4')
      const acc = readCssVar('--accent2', '#3b82f6')
      const ln = readCssVar('--line-strong', 'rgba(143,163,184,.28)')
      const bg = readCssVar('--bg', '#06090f')
      const text = readCssVar('--text', '#e8f0f8')
      const [br, bg2, bb] = parseColor(bg)
      // 亮度按 sRGB 感知公式判定：亮色主题必须用深色连线，否则鼠标连线与粒子几乎不可见
      const light = (br * 0.299 + bg2 * 0.587 + bb * 0.114) > 155
      cssCache = { sig, acc, ln, light, strong: light ? text : sig }
      cssAt = now
    }
    return cssCache
  }

  /* ---------- 粒子信号场：散漫粒子 / 引力轨道（2 种样式） ---------- */
  function drawField(cfg, now) {
    if (!fieldCtx || !fieldCanvas) return
    const ctx = fieldCtx
    const colors = ensureCss(now)
    const p = fxParamsOf('field')
    const style = fieldStyleOf(p)
    const count = fieldCountOf(p)
    if (fieldMeta.style !== style || fieldMeta.count !== count) rebuildField()
    ctx.clearRect(0, 0, W, H)
    if (fieldMeta.pulses.length) fieldMeta.pulses = fieldMeta.pulses.filter((q) => now - q.t < 1250)

    // 触发范围“非主体”：只挖掉当前页面主体内容块（卡片/文字/按钮等）区域，内容块之外的空白区域照常绘制粒子（鼠标交互仍生效）
    let clipped = false
    if (p.scope === 'non-main') {
      const rects = contentRects(now)
      if (rects.length) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, 0, W, H)
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i]
          ctx.rect(r.left, r.top, r.width, r.height)
        }
        try { ctx.clip('evenodd') } catch (_) { ctx.clip() }
        clipped = true
      }
    }
    if (style === 'orbit') drawFieldOrbit(ctx, colors, p, now)
    else drawFieldScatter(ctx, colors, p, now)
    if (clipped) ctx.restore()
    ctx.globalAlpha = 1
  }

  function respawnScatterParticle(q, w, h) {
    q.x = rand(w)
    q.y = rand(h)
    q.vx = rand(-0.32, 0.32)
    q.vy = rand(-0.32, 0.32)
    q.phase = rand(TAU)
    q.age = 0
    q.hold = 0
    q.fading = 0
    q.lifeSeed = 0.8 + rand(0.4)
  }

  function particleLifeAlpha(age, life) {
    if (life <= 0) return 1
    const fadeIn = clamp(age / Math.min(0.6, life * 0.25), 0, 1)
    const fadeOut = clamp((life - age) / Math.min(1.4, life * 0.32), 0, 1)
    return Math.min(fadeIn, fadeOut)
  }

  /**
   * 粒子存活时长语义：与鼠标交互过的粒子在 hold 秒内持续展示不消失；
   * 交互保持结束后平滑淡出并重生；未交互粒子按自然寿命循环。
   * 返回值：-1 表示需要重生，否则为当前透明度系数。
   */
  function advanceFieldLife(q, dt, holdSec) {
    if (q.hold > 0) {
      q.hold = Math.max(0, q.hold - dt)
      q.age = Math.min(q.age + dt, 1)
      q.fading = 0
      return clamp(q.age / 0.35, 0, 1)
    }
    if (q.fading > 0) {
      q.fading = Math.max(0, q.fading - dt)
      return q.fading / FIELD_FADE_OUT_SEC
    }
    q.age += dt
    const nat = FIELD_NATURAL_LIFE * (q.lifeSeed || 1)
    if (q.age >= nat) return -1
    return particleLifeAlpha(q.age, nat)
  }

  function drawFieldScatter(ctx, colors, p, now) {
    const sig = colors.sig
    const acc = colors.acc
    const ln = colors.ln
    const speed = clamp(numOr(p.speed, 1), 0.1, 2)
    const linkAlpha = clamp(numOr(p.linkOpacity, 50), 0, 80) / 100 * 0.65
    const mouseR = clamp(numOr(p.mouseRadius, 150), 50, 300)
    const mouseStr = FIELD_MOUSE_STRENGTH
    const repel = p.mouseMode !== 'attract'
    const drift = p.drift || 'random'
    const size = clamp(numOr(p.size, 1.5), 0.5, 4)
    const lifeParam = clamp(numOr(p.life, 10), 1, 30)
    const dt = fieldMeta.lastNow ? Math.min(0.25, Math.max(0, (now - fieldMeta.lastNow) / 1000)) : 0.016
    fieldMeta.lastNow = now
    const cell = Math.max(1, FIELD_LINK_DIST)
    const grid = new Map()
    const EMPTY = []
    // 数值键替代字符串拼接与 split，减少每帧大量临时字符串
    const cellKey = (cx, cy) => (cx + 64) * 4096 + (cy + 64)
    const bucket = (cx, cy) => {
      const k = cellKey(cx, cy)
      let b = grid.get(k)
      if (!b) { b = { cx, cy, list: [] }; grid.set(k, b) }
      return b.list
    }
    const peek = (cx, cy) => grid.get(cellKey(cx, cy))?.list || EMPTY

    if (drift === 'orbit') {
      for (const q of particles) {
        const dxc = W / 2 - q.x
        const dyc = H / 2 - q.y
        q.vx += dxc * 0.00016 * speed
        q.vy += dyc * 0.00016 * speed
        const cosA = Math.cos(0.014 * speed)
        const sinA = Math.sin(0.014 * speed)
        const vx = q.vx * cosA - q.vy * sinA
        q.vy = q.vx * sinA + q.vy * cosA
        q.vx = vx
      }
    }

    for (const q of particles) q._seen = false
    for (const q of particles) {
      const dm = Math.hypot(q.x - mouse.x, q.y - mouse.y)
      const g = dm < mouseR ? 1 - dm / mouseR : 0
      // 鼠标交互中的粒子：刷新 hold，持续展示 life 秒不消失
      if (g > 0) {
        q.hold = Math.max(q.hold || 0, lifeParam)
        q.fading = 0
      }
      const prevHold = q.hold || 0
      const lifeA = advanceFieldLife(q, dt, lifeParam)
      if (lifeA < 0) { respawnScatterParticle(q, W, H); continue }
      if (prevHold > 0 && q.hold === 0 && !q.fading) q.fading = FIELD_FADE_OUT_SEC
      if (dm < mouseR && dm > 1) {
        const f = (repel ? 1 : -1) * mouseStr * 0.14
        q.vx += ((q.x - mouse.x) / dm) * f
        q.vy += ((q.y - mouse.y) / dm) * f
      }
      if (drift === 'up') q.vy -= 0.012 * speed
      else if (drift === 'down') q.vy += 0.012 * speed
      else if (drift === 'random' && Math.random() < 0.015) {
        q.vx += rand(-0.03, 0.03)
        q.vy += rand(-0.03, 0.03)
      }
      const maxSp = 0.55 * Math.max(0.4, speed)
      const sp = Math.hypot(q.vx, q.vy)
      if (sp > maxSp) { q.vx *= maxSp / sp; q.vy *= maxSp / sp }
      q.vx *= 0.996
      q.vy *= 0.996
      q.x += q.vx * speed
      q.y += q.vy * speed
      if (q.x < 0 || q.x > W) q.vx *= -1
      if (q.y < 0 || q.y > H) q.vy *= -1
      q.x = clamp(q.x, 0, W)
      q.y = clamp(q.y, 0, H)
      bucket((q.x / cell) | 0, (q.y / cell) | 0).push(q)
      const boost = g * mouseStr
      const alpha = (0.14 + boost * 0.68) * lifeA
      if (alpha < 0.02) continue
      ctx.fillStyle = boost > 0.35 ? colors.strong : sig
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(q.x, q.y, Math.max(0.4, size * (q.sizeF || 1) * (1 + boost * 0.7)), 0, TAU)
      ctx.fill()
      if (boost > 0.04 && lifeA > 0.1) {
        // 亮色主题用深色文字色绘制鼠标连线并提升透明度，保证连接线清晰可见
        ctx.strokeStyle = colors.strong
        ctx.globalAlpha = boost * (colors.light ? 0.85 : 0.5) * lifeA
        ctx.lineWidth = colors.light ? 1 : 0.65
        ctx.beginPath()
        ctx.moveTo(q.x, q.y)
        ctx.lineTo(mouse.x, mouse.y)
        ctx.stroke()
      }
    }

    // 连线按透明度量化为 4 档后批量 stroke，把每帧上百次描边压到 4 次
    const linkBuckets = [[], [], [], []]
    for (const b of grid.values()) {
      const cx = b.cx
      const cy = b.cy
      const list = b.list
      const near = [...list, ...peek(cx + 1, cy), ...peek(cx, cy + 1), ...peek(cx + 1, cy + 1), ...peek(cx - 1, cy + 1)]
      for (let i = 0; i < list.length; i++) {
        for (const o of near) {
          if (o === list[i] || o._seen) continue
          const d = Math.hypot(list[i].x - o.x, list[i].y - o.y)
          if (d < cell) {
            const ratio = 1 - d / cell
            const bi = Math.min(3, (ratio * 4) | 0)
            linkBuckets[bi].push(list[i].x, list[i].y, o.x, o.y)
          }
        }
      }
      for (const q of list) q._seen = true
    }
    ctx.strokeStyle = colors.light ? colors.strong : ln
    ctx.lineWidth = colors.light ? 0.65 : 0.5
    const linkScale = colors.light ? linkAlpha * 0.5 : linkAlpha
    for (let bi = 0; bi < 4; bi++) {
      const coords = linkBuckets[bi]
      if (!coords.length) continue
      ctx.globalAlpha = ((bi + 0.5) / 4) * linkScale
      ctx.beginPath()
      for (let i = 0; i < coords.length; i += 4) {
        ctx.moveTo(coords[i], coords[i + 1])
        ctx.lineTo(coords[i + 2], coords[i + 3])
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  function drawFieldOrbit(ctx, colors, p, now) {
    const sig = colors.sig
    const acc = colors.acc
    const speed = clamp(numOr(p.speed, 1), 0.1, 2)
    const linkAlpha = clamp(numOr(p.linkOpacity, 50), 0, 80) / 100 * 0.8
    const mouseR = clamp(numOr(p.mouseRadius, 150), 50, 300)
    const mouseStr = FIELD_MOUSE_STRENGTH
    const repel = p.mouseMode !== 'attract'
    const drift = p.drift || 'random'
    const size = clamp(numOr(p.size, 1.5), 0.5, 4)
    const lifeParam = clamp(numOr(p.life, 10), 1, 30)
    const centers = fieldMeta.orbitCenters || [{ x: W / 2, y: H / 2, phase: 0 }]
    const tSec = now / 1000
    const dt = fieldMeta.lastNow ? Math.min(0.25, Math.max(0, (now - fieldMeta.lastNow) / 1000)) : 0.016
    fieldMeta.lastNow = now
    const maxA = fieldMeta.orbitMaxA || Math.min(260, Math.max(70, W * 0.17))

    // 引力中心（轻缓呼吸漂移）
    for (const c of centers) {
      c.x += Math.sin(tSec * 0.25 + (c.phase || 0)) * 0.12 * speed
      c.y += Math.cos(tSec * 0.21 + (c.phase || 0)) * 0.1 * speed
    }

    // 低透明度渐变轨道线
    for (const c of centers) {
      const grad = ctx.createLinearGradient(c.x - 220, c.y - 140, c.x + 220, c.y + 140)
      grad.addColorStop(0, cssRgba(sig, 0.02 + linkAlpha * 0.16))
      grad.addColorStop(0.5, cssRgba(acc, 0.02 + linkAlpha * 0.1))
      grad.addColorStop(1, cssRgba(sig, 0.01))
      ctx.strokeStyle = grad
      ctx.lineWidth = 0.7
      for (const ring of [0.45, 0.72, 1]) {
        const a = 190 * ring
        const b = a * 0.62
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.ellipse(c.x, c.y, a, b, 0, 0, TAU)
        ctx.stroke()
      }
      ctx.fillStyle = sig
      ctx.globalAlpha = 0.5
      ctx.beginPath()
      ctx.arc(c.x, c.y, 2.2, 0, TAU)
      ctx.fill()
    }

    const pulses = fieldMeta.pulses
    const trailBuckets = [[], []]
    for (let i = 0; i < particles.length; i++) {
      const q = particles[i]
      const c = centers[q.ci % centers.length] || centers[0]
      const prevHold = q.hold || 0
      const lifeA = advanceFieldLife(q, dt, lifeParam)
      if (lifeA < 0) {
        q.age = 0; q.hold = 0; q.fading = 0
        q.lifeSeed = 0.8 + rand(0.4)
        q.ang = rand(TAU)
        q.a = 44 + Math.pow(Math.random(), 0.8) * maxA
        q.b = q.a * (0.42 + rand(0.45))
        q.spd = (0.35 + rand(0.5)) / Math.sqrt(q.a / 110) * (Math.random() < 0.5 ? 1 : -1)
        q.ox = 0; q.oy = 0; q.dvx = 0; q.dvy = 0; q.by = 0
        if (fieldMeta.orbitTrail) fieldMeta.orbitTrail[i] = null
        continue
      }
      if (prevHold > 0 && q.hold === 0 && !q.fading) q.fading = FIELD_FADE_OUT_SEC
      // 漂浮方向控制：随机漂浮 / 向上 / 向下 / 环绕（环绕即默认椭圆公转）
      q.ang += q.spd * speed * 0.014
      if (drift === 'random' && Math.random() < 0.02) {
        q.dvx += rand(-0.22, 0.22)
        q.dvy += rand(-0.22, 0.22)
      } else if (drift === 'up') {
        q.by -= 26 * speed * dt
      } else if (drift === 'down') {
        q.by += 26 * speed * dt
      }
      if (drift === 'up' || drift === 'down') {
        if (q.by < -H * 0.55) { q.by += H * 1.1; if (fieldMeta.orbitTrail) fieldMeta.orbitTrail[i] = null }
        else if (q.by > H * 0.55) { q.by -= H * 1.1; if (fieldMeta.orbitTrail) fieldMeta.orbitTrail[i] = null }
      } else if (q.by) {
        q.by *= 0.92
        if (Math.abs(q.by) < 0.5) q.by = 0
      }
      const baseX = c.x + Math.cos(q.ang) * q.a
      const baseY = c.y + Math.sin(q.ang) * q.b + q.by
      // 鼠标引力源 / 斥力源
      if (mouse.x > -400) {
        const dx = baseX + q.ox - mouse.x
        const dy = baseY + q.oy - mouse.y
        const d = Math.hypot(dx, dy)
        if (d < mouseR && d > 1) {
          q.hold = Math.max(q.hold || 0, lifeParam)
          q.fading = 0
          const f = (repel ? 1 : -1) * mouseStr * 0.9 * (1 - d / mouseR)
          q.dvx += (dx / d) * f
          q.dvy += (dy / d) * f
        }
      }
      // 点击引力坍缩 / 爆发
      for (const pu of pulses) {
        const age = (now - pu.t) / 1000
        const dx = baseX + q.ox - pu.x
        const dy = baseY + q.oy - pu.y
        const d = Math.hypot(dx, dy)
        const front = age * 420
        if (Math.abs(d - front) < 46 && d > 1) {
          const f = (repel ? 1 : -1) * 2.6 * (1 - age / 1.25)
          q.dvx += (dx / d) * f
          q.dvy += (dy / d) * f
        }
      }
      q.dvx *= 0.94
      q.dvy *= 0.94
      q.ox = clamp(q.ox + q.dvx, -mouseR * 1.2, mouseR * 1.2)
      q.oy = clamp(q.oy + q.dvy, -mouseR * 1.2, mouseR * 1.2)
      q.ox *= 0.985
      q.oy *= 0.985
      const x = baseX + q.ox
      const y = baseY + q.oy
      const prev = fieldMeta.orbitTrail?.[i]
      if (prev && Math.hypot(prev.x - x, prev.y - y) < 60) {
        trailBuckets[lifeA > 0.55 ? 1 : 0].push(prev.x, prev.y, x, y)
      }
      if (fieldMeta.orbitTrail) fieldMeta.orbitTrail[i] = { x, y }
      const near = mouse.x > -400 ? Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / mouseR) * mouseStr : 0
      if (near > 0.04 && lifeA > 0.1) {
        ctx.strokeStyle = colors.strong
        ctx.globalAlpha = near * (colors.light ? 0.85 : 0.5) * lifeA
        ctx.lineWidth = colors.light ? 1 : 0.65
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(mouse.x, mouse.y)
        ctx.stroke()
      }
      const alpha = (0.38 + near * 0.5 + Math.sin(tSec * 1.4 + q.phase) * 0.08) * lifeA
      if (alpha < 0.02) continue
      ctx.fillStyle = near > 0.25 ? colors.strong : sig
      ctx.globalAlpha = clamp(alpha, 0, 1)
      ctx.beginPath()
      ctx.arc(x, y, Math.max(0.4, size * (q.sizeF || 1) * (1 + near * 0.6)), 0, TAU)
      ctx.fill()
    }
    // 轨道短线按亮度分 2 档批量绘制
    ctx.strokeStyle = sig
    ctx.lineWidth = 0.8
    for (let bi = 0; bi < 2; bi++) {
      const coords = trailBuckets[bi]
      if (!coords.length) continue
      ctx.globalAlpha = bi ? 0.3 : 0.16
      ctx.beginPath()
      for (let i = 0; i < coords.length; i += 4) {
        ctx.moveTo(coords[i], coords[i + 1])
        ctx.lineTo(coords[i + 2], coords[i + 3])
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  /* ---------- 鼠标拖尾光束（细线 / 光带 / 粒子流，每帧 rAF 批量路径绘制） ---------- */
  function smoothTracePath(ctx, pts) {
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y)
      return
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5
      const my = (pts[i].y + pts[i + 1].y) * 0.5
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my)
    }
    const last = pts[pts.length - 1]
    ctx.lineTo(last.x, last.y)
  }

  function makeSmoothPath(pts) {
    if (typeof Path2D === 'undefined') return null
    try {
      const path = new Path2D()
      path.moveTo(pts[0].x, pts[0].y)
      if (pts.length === 2) {
        path.lineTo(pts[1].x, pts[1].y)
        return path
      }
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5
        const my = (pts[i].y + pts[i + 1].y) * 0.5
        path.quadraticCurveTo(pts[i].x, pts[i].y, mx, my)
      }
      const last = pts[pts.length - 1]
      path.lineTo(last.x, last.y)
      return path
    } catch (_) {
      return null
    }
  }

  function beamGradient(ctx, pts, sig, acc, alphaHead) {
    const tail = pts[0]
    const head = pts[pts.length - 1]
    const g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y)
    g.addColorStop(0, cssRgba(sig, 0))
    g.addColorStop(0.55, cssRgba(sig, alphaHead * 0.5))
    g.addColorStop(1, cssRgba(acc, alphaHead))
    return g
  }

  function drawBeam(nowArg) {
    if (!beamCtx || !beamCanvas) return
    const ctx = beamCtx
    const now = nowArg || performance.now()
    const colors = ensureCss(now)
    const sig = colors.sig
    const acc = colors.acc
    const p = fxParamsOf('trail')
    const lifeMs = clamp(numOr(p.life, 0.55), 0.2, 2) * 1000
    const length = clamp(numOr(p.length, 90), 20, 200)
    const style = p.style || 'line'
    ctx.clearRect(0, 0, W, H)
    while (trail.length && now - trail[0].t > lifeMs) trail.shift()
    if (trail.length > 1) {
      let total = 0
      let cut = 0
      for (let i = trail.length - 1; i > 0; i--) {
        total += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y)
        if (total > length) { cut = i; break }
      }
      if (cut > 0) trail.splice(0, cut)
    }
    if (trail.length < 2) return
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (style === 'ribbon') {
      const path = makeSmoothPath(trail)
      const passes = [[9, 0.07], [6, 0.11], [3.4, 0.18], [1.5, 0.36]]
      for (const [w, a] of passes) {
        ctx.strokeStyle = beamGradient(ctx, trail, sig, acc, a)
        ctx.lineWidth = w
        ctx.globalAlpha = 1
        if (path) ctx.stroke(path)
        else { smoothTracePath(ctx, trail); ctx.stroke() }
      }
    } else if (style === 'stream') {
      const dots = Math.max(8, Math.min(64, Math.round(length / 2.6)))
      const n = trail.length
      const nowSec = now / 1000
      // 两段透明度（尾部淡 / 头部亮）× 两色（主题色 / 强调色）批量填充
      for (let band = 0; band < 2; band++) {
        const from = band === 0 ? 0 : Math.ceil(dots * 0.55)
        const to = band === 0 ? Math.ceil(dots * 0.55) : dots
        for (let tone = 0; tone < 2; tone++) {
          ctx.beginPath()
          let has = false
          for (let k = from; k < to; k++) {
            const idx = Math.min(n - 1, Math.round((k / Math.max(1, dots - 1)) * (n - 1)))
            const q = trail[idx]
            const age = clamp(1 - (now - q.t) / lifeMs, 0, 1)
            if (age <= 0.03) continue
            if ((k % 5 === 0) !== (tone === 1)) continue
            const jitter = Math.sin(q.t * 0.02 + k * 1.7) * 2.6 * (1 - age * 0.4)
            const r = Math.max(0.5, 0.7 + (k / dots) * 1.7 + Math.sin(k * 2.1 + nowSec * 6) * 0.25)
            ctx.moveTo(q.x + jitter + r, q.y - jitter * 0.6)
            ctx.arc(q.x + jitter, q.y - jitter * 0.6, r, 0, TAU)
            has = true
          }
          if (!has) continue
          ctx.fillStyle = tone === 1 ? acc : sig
          ctx.globalAlpha = band === 0 ? 0.3 : 0.82
          ctx.fill()
        }
      }
    } else {
      ctx.strokeStyle = beamGradient(ctx, trail, sig, acc, 0.55)
      ctx.lineWidth = 1.4
      ctx.globalAlpha = 1
      smoothTracePath(ctx, trail)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
  }

  /* ---------- 一次性反馈：点击效果（参数快照） ---------- */
  function spawnClick(x, y, params) {
    const p = params || snapshotParams('click')
    const types = Array.isArray(p.types) ? p.types : []
    const duration = clamp(numOr(p.duration, 0.58), 0.3, 1.5)
    const maxR = clamp(numOr(p.ringRadius, 15), 5, 200)
    // 基础光圈直径 22px（半径 11px），按最大半径换算缩放
    const scale = Math.max(0.4, maxR / 11)
    const durMs = Math.round(duration * 1000)

    if (types.includes('ring')) {
      const rings = clamp(Math.round(Number(p.rings) || 1), 1, 3)
      for (let i = 0; i < rings; i++) {
        const ring = document.createElement('div')
        ring.className = 'fx-hit-ring'
        ring.setAttribute('data-fx-click', 'ring')
        ring.style.left = `${x}px`
        ring.style.top = `${y}px`
        ring.style.setProperty('--fx-ring-scale', String(scale * (1 - i * 0.16)))
        ring.style.setProperty('--fx-ring-dur', `${duration}s`)
        ring.style.animationDelay = `${i * 90}ms`
        document.body.appendChild(ring)
        addTimer(() => ring.remove(), durMs + i * 90 + 120)
      }
    }
    if (types.includes('wave')) {
      const wave = document.createElement('div')
      wave.className = 'fx-hit-wave'
      wave.setAttribute('data-fx-click', 'wave')
      wave.style.left = `${x}px`
      wave.style.top = `${y}px`
      wave.style.setProperty('--fx-ring-scale', String(scale * 1.35))
      wave.style.setProperty('--fx-ring-dur', `${(duration * 0.9).toFixed(2)}s`)
      document.body.appendChild(wave)
      addTimer(() => wave.remove(), Math.round(durMs * 0.9) + 120)
    }
    if (types.includes('spark')) {
      const eco = darkroom.perfLevel === 'eco'
      const want = clamp(Math.round(numOr(p.particles, 10)), 0, 120)
      const count = eco ? Math.min(want, 8) : want
      const speed = clamp(numOr(p.particleSpeed, 1.5), 0.5, 3)
      const life = clamp(numOr(p.particleLife, 1), 0.3, 2)
      const easing = CLICK_EASING
      const lifeMs = Math.round(life * 1000)
      // 使用 DocumentFragment 一次性插入全部粒子，高粒子数点击只触发一次布局
      const frag = document.createDocumentFragment()
      const created = []
      for (let i = 0; i < count; i++) {
        const s = document.createElement('div')
        s.className = 'fx-spark'
        s.setAttribute('data-fx-click', 'spark')
        const a = (Math.PI * 2 * i) / Math.max(1, count) + Math.random() * 0.4
        const d = (20 + Math.random() * 32) * speed
        s.style.left = `${x}px`
        s.style.top = `${y}px`
        s.style.setProperty('--fx-dx', `${(Math.cos(a) * d).toFixed(1)}px`)
        s.style.setProperty('--fx-dy', `${(Math.sin(a) * d).toFixed(1)}px`)
        s.style.animationDuration = `${life}s`
        s.style.animationTimingFunction = easing
        const delay = Math.round(Math.random() * Math.min(80, lifeMs * 0.25))
        s.style.animationDelay = `${delay}ms`
        frag.appendChild(s)
        created.push([s, lifeMs + delay + 120])
      }
      document.body.appendChild(frag)
      for (const [node, ttl] of created) addTimer(() => node.remove(), ttl)
    }
  }

  /* ---------- 悬停聚光光斑（半径/强度/羽化/遮罩/范围） ---------- */
  function inSpotlightScope(target, params) {
    const scope = (params || fxParamsOf('spotlight')).scope
    if (scope === 'page') {
      try {
        return !(target && target.closest && target.closest('[data-board-editor]'))
      } catch (_) {
        return true
      }
    }
    return isSpotlightTarget(target)
  }

  function applySpotlightLook(params) {
    if (!spotlightEl) return
    const p = params || fxParamsOf('spotlight')
    const radius = clamp(numOr(p.radius, 80), 80, 400)
    const intensity = clamp(numOr(p.intensity, 25), 0, 100) / 100
    const feather = clamp(numOr(p.feather, 60), 0, 100)
    const colors = ensureCss(performance.now())
    const sig = colors.sig
    const mask = clamp(numOr(p.mask, 0), 0, 80) / 100
    // 相同参数/主题/鼠标位置不重复写 background（radial-gradient 会触发整层重绘）
    const lookSig = `${radius}|${intensity}|${feather}|${mask}|${sig}|${mask > 0 ? Math.round(lastSpot.x) + ',' + Math.round(lastSpot.y) : '0,0'}`
    if (lookSig === spotLookSig) return
    spotLookSig = lookSig
    const size = radius * 2
    const mid = 18 + feather * 0.26
    const edge = 42 + feather * 0.5
    spotlightEl.style.width = `${size}px`
    spotlightEl.style.height = `${size}px`
    spotlightEl.style.filter = `blur(${(0.6 + (100 - feather) / 100).toFixed(2)}px)`
    spotlightEl.style.background = intensity <= 0
      ? 'none'
      : `radial-gradient(circle, ${cssRgba(sig, 0.62 * intensity)} 0%, ${cssRgba(sig, 0.24 * intensity)} ${mid.toFixed(1)}%, ${cssRgba(sig, 0)} ${Math.min(100, edge).toFixed(1)}%)`
    if (spotMaskEl) {
      if (mask <= 0.001 || intensity <= 0) {
        spotMaskEl.style.background = 'none'
      } else {
        const cut = radius * 0.72
        const full = radius * 1.18
        spotMaskEl.style.background = `radial-gradient(circle at ${lastSpot.x}px ${lastSpot.y}px, transparent 0px, transparent ${cut.toFixed(0)}px, rgba(0,0,0,${mask.toFixed(2)}) ${full.toFixed(0)}px)`
      }
    }
  }

  function updateSpotlight(target, x, y, eff) {
    const spot = effectiveSpotlight()
    if (!spot) { hideSpotlight(); return }
    const p = fxParamsOf('spotlight')
    if (!inSpotlightScope(target, p)) {
      if (spotlightEl && spotlightEl.style.display !== 'none') {
        spotlightEl.style.opacity = '0'
        spotlightEl.style.display = 'none'
      }
      if (spotMaskEl) spotMaskEl.style.opacity = '0'
      return
    }
    lastSpot = { target, x, y }
    ensureSpotlight()
    if (!spotlightEl) return
    const radius = clamp(numOr(p.radius, 80), 80, 400)
    const intensity = clamp(numOr(p.intensity, 25), 0, 100)
    const mask = clamp(numOr(p.mask, 0), 0, 80)
    applySpotlightLook(p)
    spotlightEl.style.display = intensity > 0 ? 'block' : 'none'
    const posKey = `${Math.round(x - radius)}|${Math.round(y - radius)}`
    if (posKey !== spotPosSig) {
      spotPosSig = posKey
      const parts = posKey.split('|')
      spotlightEl.style.transform = `translate3d(${parts[0]}px, ${parts[1]}px, 0)`
    }
    spotlightEl.style.opacity = intensity > 0 ? '1' : '0'
    if (spotMaskEl) {
      spotMaskEl.style.opacity = mask > 0 && intensity > 0 ? '1' : '0'
    }
  }

  /* ---------- 进入解码动效（解码时长 / 扫描线速度 / 触发范围）：逐字乱码→逐字还原 ---------- */
  function decodeTargets(root, scope) {
    if (scope === 'all') {
      const sel = 'h1, h2, h3, h4, h5, h6, p, li, blockquote, td, th, .page-title, .view-title, [data-decode-title]'
      const list = [...root.querySelectorAll(sel)].filter((el) => {
        if (!el.textContent || !el.textContent.trim()) return false
        if (el.closest('[data-board-editor], .md-board')) return false
        if (el.querySelector('h1, h2, h3, h4, h5, h6, p, li, blockquote, td, th')) return false
        return true
      })
      return list.slice(0, 36)
    }
    let targets = [...root.querySelectorAll('h1, h2, .page-title, .view-title, [data-decode-title]')].slice(0, 3)
    if (!targets.length) {
      const first = root.firstElementChild
      if (first) targets = [first]
    }
    return targets
  }

  /** 收集元素内所有非空文本节点（保留 <strong>/<a>/<code> 等内联结构，只改文本内容） */
  function decodeTextNodes(el, maxChars = 4000) {
    const out = []
    let total = 0
    try {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null)
      let n
      while ((n = walker.nextNode())) {
        if (!n.nodeValue || !n.nodeValue.trim()) continue
        const len = n.nodeValue.length
        if (total + len > maxChars) break
        total += len
        out.push(n)
      }
    } catch (_) {}
    return out
  }

  function decodeGlyph() {
    return DECODE_GLYPHS[Math.floor(Math.random() * DECODE_GLYPHS.length)]
  }

  /** 生成当前进度下的文本：ord <= p 的字符已还原为原文，其余为随机乱码字符 */
  function buildDecodeText(entry, p, refresh) {
    const orig = entry.orig
    const chars = entry.chars
    const orders = entry.orders
    let out = ''
    for (let i = 0; i < orig.length; i++) {
      const ch = orig[i]
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        out += ch
        continue
      }
      if (p >= orders[i]) {
        out += ch
        chars[i] = ch
        continue
      }
      if (refresh || !chars[i] || chars[i] === ch) chars[i] = decodeGlyph()
      out += chars[i]
    }
    return out
  }

  function finishDecodeState(st) {
    if (!st) return
    if (decodeState === st) decodeState = null
    if (st.raf) {
      try { cancelAnimationFrame(st.raf) } catch (_) {}
      st.raf = 0
    }
    if (st.timer) {
      try { clearTimeout(st.timer) } catch (_) {}
      timers.delete(st.timer)
      st.timer = 0
    }
    restoreDecodeJobs(st)
  }

  let lastDecodeWrite = 0
  function runDecodeFrame(now) {
    const st = decodeState
    if (!st) return
    st.raf = 0
    const elapsed = now - st.start
    const writeNow = now - lastDecodeWrite >= 30
    if (writeNow) lastDecodeWrite = now
    let active = false
    for (const job of st.jobs) {
      const p = clamp((elapsed - job.delayMs) / job.durMs, 0, 1)
      if (p < 1) active = true
      for (const entry of job.nodes) {
        if (!writeNow && p < 1) continue
        const node = entry.node
        if (!node || !node.isConnected) continue
        if (entry.done && p >= 1) continue
        const refresh = now - entry.garbledAt > 48
        if (refresh) entry.garbledAt = now
        const next = buildDecodeText(entry, p, refresh)
        if (node.nodeValue !== next) node.nodeValue = next
        if (p >= 1) entry.done = true
      }
    }
    if (active && elapsed < st.totalMs) {
      st.raf = requestAnimationFrame(runDecodeFrame)
    } else {
      finishDecodeState(st)
    }
  }

  function decodeNow() {
    const eff = effective()
    if (!eff.decode) return
    const root = document.querySelector('.darkroom-root .dr-page') || document.querySelector('.dr-page')
    if (!root) return
    stopDecodeAnimation()
    const p = snapshotParams('decode')
    const duration = clamp(numOr(p.duration, 0.42), 0.3, 5)
    const targets = decodeTargets(root, p.scope === 'all' ? 'all' : 'title')
    if (!targets.length) return
    const durMs = Math.round(duration * 1000)
    const decodeMs = durMs
    // 批量重置 CSS 动画：只触发一次全局强制布局，避免长文页面逐元素 reflow 卡顿
    for (let i = 0; i < targets.length; i++) {
      targets[i].classList.remove('fx-decode')
      targets[i].style.animationDelay = ''
    }
    void document.body.offsetWidth
    // 全局字符预算 + 错峰总时长上限：避免「全部文本 + 5s」时单帧写入过多文本节点造成掉帧
    let budget = 10000
    const delayStep = Math.min(90, Math.round(decodeMs * 0.14), Math.floor(Math.round(decodeMs * 0.35) / Math.max(1, targets.length - 1)))
    const jobs = []
    targets.forEach((el, i) => {
      const cap = Math.max(400, Math.min(4000, Math.floor(budget / Math.max(1, targets.length - i))))
      const textNodes = decodeTextNodes(el, cap)
      if (!textNodes.length) return
      budget -= textNodes.reduce((s, n) => s + n.nodeValue.length, 0)
      const nodes = textNodes.map((node) => {
        const orig = node.nodeValue
        const orders = new Array(orig.length)
        const denom = Math.max(1, orig.length - 1)
        for (let k = 0; k < orig.length; k++) {
          orders[k] = (k / denom) * 0.72 + Math.random() * 0.24
          if (orders[k] > 0.98) orders[k] = 0.98
        }
        return { node, orig, orders, chars: new Array(orig.length).fill(''), garbledAt: 0, done: false }
      })
      const delayMs = i * Math.max(0, delayStep)
      el.style.setProperty('--fx-decode-dur', (decodeMs / 1000).toFixed(3) + 's')
      el.style.setProperty('--fx-decode-scan-dur', (decodeMs / 1000).toFixed(3) + 's')
      el.style.animationDelay = delayMs + 'ms'
      el.classList.add('fx-decode')
      jobs.push({ el, nodes, delayMs, durMs: decodeMs })
    })
    if (!jobs.length) return
    const maxDelay = jobs.reduce((m, j) => Math.max(m, j.delayMs), 0)
    const totalMs = maxDelay + decodeMs + 140
    const st = { jobs, start: performance.now(), totalMs, raf: 0, timer: 0 }
    decodeState = st
    st.timer = addTimer(() => {
      if (decodeState === st) finishDecodeState(st)
    }, totalMs + 60)
    st.raf = requestAnimationFrame(runDecodeFrame)
  }

  /* ---------- rAF 按需唤醒 ---------- */
  function wake(ms) {
    if (darkroom.themeSwitching) return
    const eff = effective()
    if (!eff.active) return
    until = performance.now() + Math.max(ms || 0, 140)
    if (!raf && !destroyed) raf = requestAnimationFrame(tick)
  }

  function tick(t) {
    raf = 0
    const eff = effective()
    const fieldStyle = fieldStyleOf(fxParamsOf('field'))
    // 引力轨道为持续动画（公转/漂浮），保持常驻绘制；散漫粒子仍按需唤醒
    const ambientField = eff.field && fieldStyle === 'orbit'
    const trailLifeMs = clamp(numOr(fxParamsOf('trail').life, 0.55), 0.2, 2) * 1000
    const trailAlive = eff.trail && trail.length > 1 && t - trail[trail.length - 1].t < trailLifeMs + 60
    if (!eff.active || ((t > until) && !ambientField && !trailAlive) || document.hidden || darkroom.themeSwitching) {
      clearCanvases()
      frames = 0
      darkroom.perf.fps = 0
      darkroom.perf.ms = 0
      darkroom.perf.active = '待机'
      return
    }
    const cfg = PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced
    // 帧率采样基于 rAF 回调本身（而非被节流的绘制次数），避免正常节流触发自动降级
    frames += 1
    if (t - sampleAt >= 1000) {
      darkroom.perf.fps = Math.round((frames * 1000) / Math.max(1, t - sampleAt))
      frames = 0
      sampleAt = t
      if (darkroom.perfMode === 'auto' && darkroom.perfLevel !== 'eco') {
        lowCount = darkroom.perf.fps < 32 ? lowCount + 1 : 0
        if (lowCount >= 2) {
          darkroom.perfLevel = darkroom.perfLevel === 'ultra' ? 'balanced' : 'eco'
          lowCount = 0
          darkroom.perf.particles = PERF_LEVELS[darkroom.perfLevel].particles
          resizeCanvases()
        }
      }
    }
    // 悬浮窗贴形粒子消散期间让出主线程，避免背景场/拖尾与粒子层争抢帧预算
    const slipBusy = !!document.querySelector('.slip-fx-canvas')
    const drawFieldNow = eff.field && !slipBusy && t - lastDraw >= cfg.interval
    // 拖尾光束每帧绘制（不再受低帧率节流），保证跟手顺滑
    const drawTrailNow = eff.trail && !slipBusy
    if (drawFieldNow || drawTrailNow) {
      const t0 = performance.now()
      if (eff.field) {
        ensureField()
        if (drawFieldNow) drawField(cfg, t)
      } else clearCanvas(fieldCtx, fieldCanvas)
      if (eff.trail) {
        ensureBeam()
        if (drawTrailNow) drawBeam(t)
      } else clearCanvas(beamCtx, beamCanvas)
      darkroom.perf.ms = Math.round((performance.now() - t0) * 10) / 10
      darkroom.perf.active = '绘制中'
      if (eff.field) darkroom.perf.particles = particles.length
      if (drawFieldNow) lastDraw = t
    }
    if (!destroyed) raf = requestAnimationFrame(tick)
  }

  function clearCanvas(ctx, canvas) {
    try {
      if (ctx && canvas) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.restore()
      }
    } catch (_) {}
  }

  function cancelMoveRaf() {
    if (moveRaf) {
      cancelAnimationFrame(moveRaf)
      moveRaf = 0
    }
    pendingMove = null
  }

  function stopRaf() {
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    cancelMoveRaf()
    frames = 0
    darkroom.perf.fps = 0
    darkroom.perf.ms = 0
    darkroom.perf.active = '待机'
  }

  /* ---------- 状态同步：开关 / 画板 / plain / 专注 / reduced ---------- */
  function sync(force = false) {
    const eff = effective()
    const spot = effectiveSpotlight()
    const key = EFFECT_KEYS.map((k) => (eff[k] ? '1' : '0')).join('') + (eff.active ? 'a' : '-') + (spot ? 's' : '') + darkroom.perfLevel + (isPlain.value ? 'p' : '') + (boardDomOpen || darkroom.boardOpen ? 'b' : '') + (darkroom.focusMode ? 'f' : '') + fxParamsOf('field').scope + fxParamsOf('field').style
    if (!force && key === lastEffKey) return
    lastEffKey = key
    const blocked = isPlain.value || boardDomOpen || darkroom.boardOpen || darkroom.focusMode

    // 关闭即清理对应 DOM / 动画
    if (!eff.trail) {
      if (beamCanvas) clearCanvas(beamCtx, beamCanvas)
      trail = []
      removeBeam()
    }
    if (!eff.field) {
      if (fieldCanvas) clearCanvas(fieldCtx, fieldCanvas)
      removeField()
    } else {
      ensureField()
      applyFieldScope()
    }
    if (!eff.spotlight && !spot) {
      hideSpotlight()
      removeSpotlight()
    } else if (spot && !boardDomOpen && !darkroom.boardOpen && !darkroom.focusMode) {
      ensureSpotlight()
    }
    if (!eff.click) clearClickFx()
    if (!eff.decode) clearDecodeFx()
    if (blocked) {
      stopRaf()
      clearCanvases()
      if (!spot) hideSpotlight()
      clearClickFx()
      clearDecodeFx()
      if (fieldCanvas) { clearCanvas(fieldCtx, fieldCanvas); removeField() }
      if (beamCanvas) { clearCanvas(beamCtx, beamCanvas); removeBeam() }
    } else if (!eff.active) {
      stopRaf()
      clearCanvases()
    } else if (eff.field || eff.trail) {
      ensureField()
      ensureBeam()
      wake((PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced).idle || 240)
    }
    if (!eff.field) removeField()
    if (!eff.trail) removeBeam()
  }

  /* ---------- 事件（pointermove 经 rAF 节流，回调内不做强制回流读取） ---------- */
  function onPointerMove(e) {
    lastPointerAt = performance.now()
    const eff = effective()
    const spot = effectiveSpotlight()
    if (!eff.active && !spot) return
    // 离开聚光范围时立即隐藏（无拖影；不需要等待 rAF 节流）
    const spotParams = fxParamsOf('spotlight')
    if (spot && spotlightEl && spotlightEl.style.display !== 'none' && !inSpotlightScope(e.target, spotParams)) {
      spotlightEl.style.opacity = '0'
      spotlightEl.style.display = 'none'
      if (spotMaskEl) spotMaskEl.style.opacity = '0'
    }
    pendingMove = { x: e.clientX, y: e.clientY, target: e.target }
    if (moveRaf) return
    moveRaf = requestAnimationFrame(processMove)
  }

  function processMove() {
    moveRaf = 0
    const ev = pendingMove
    pendingMove = null
    if (!ev || destroyed) return
    const eff = effective()
    if (!eff.active && !effectiveSpotlight()) return
    mouse.x = ev.x
    mouse.y = ev.y
    if (eff.trail) {
      const now = performance.now()
      const last = trail.length ? trail[trail.length - 1] : null
      // 最小采样距离 1.5px，避免高刷鼠标产生大量重合点拖慢绘制
      if (!last || Math.hypot(ev.x - last.x, ev.y - last.y) >= 1.5 || now - last.t > 40) {
        trail.push({ x: ev.x, y: ev.y, t: now })
      }
      const maxPts = 180
      if (trail.length > maxPts) trail.splice(0, trail.length - maxPts)
    } else {
      trail = []
    }
    updateSpotlight(ev.target, ev.x, ev.y, eff)
    if (eff.active) {
      const cfg = PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced
      const lifeMs = eff.trail ? clamp(numOr(fxParamsOf('trail').life, 0.55), 0.2, 2) * 1000 : 0
      wake(Math.max(cfg.idle || 320, lifeMs + 80))
    }
  }

  function onPointerDown(e) {
    if (e.button && e.button !== 0) return
    const eff = effective()
    // 粒子信号场：引力轨道样式点击触发坍缩/爆发脉冲
    if (eff.field) {
      const style = fieldStyleOf(fxParamsOf('field'))
      if (style === 'orbit') {
        fieldMeta.pulses = fieldMeta.pulses || []
        fieldMeta.pulses.push({ x: e.clientX, y: e.clientY, t: performance.now() })
        wake(900)
      }
    }
    if (!eff.click) return
    const p = snapshotParams('click')
    if (p.scope === 'buttons' && !isClickTarget(e.target)) return
    spawnClick(e.clientX, e.clientY, p)
  }

  function onPointerLeaveWindow() {
    mouse.x = -999
    mouse.y = -999
  }

  function onResize() {
    mainRectCache = { rects: null, sig: '', at: 0 }
    resizeCanvases()
    applyFieldScope()
    if (effective().active) wake(320)
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopRaf()
      clearCanvases()
      hideSpotlight()
      boardDomOpen = detectBoardDom()
      sync(true)
    } else {
      boardDomOpen = detectBoardDom()
      sync(true)
      if (effective().active) wake(300)
    }
  }

  function onReducedChange(e) {
    reduced = !!e.matches
    sync(true)
  }

  function onThemeChange() {
    cssCache = {}
    cssAt = 0
    spotLookSig = ''
    sync(true)
    if (spotlightEl && spotlightEl.style.display !== 'none') applySpotlightLook()
    if (effective().active) wake(600)
  }

  function refreshBoardState() {
    const open = detectBoardDom()
    if (open === boardDomOpen) return
    boardDomOpen = open
    sync(true)
  }

  /** 参数变化：连续动画立即生效（下一帧/下一像素移动），一次性动画只在下一次触发使用 */
  function onParamsChange() {
    const fieldP = fxParamsOf('field')
    if (fieldMeta.style !== fieldStyleOf(fieldP) || fieldMeta.count !== fieldCountOf(fieldP)) rebuildField()
    mainRectCache = { rects: null, sig: '', at: 0 }
    applyFieldScope()
    sync(true)
    if (spotlightEl && spotlightEl.style.display !== 'none') {
      updateSpotlight(lastSpot.target, lastSpot.x, lastSpot.y, effective())
    }
    if (effective().active) wake(700)
  }

  function start() {
    if (started || destroyed) return
    started = true
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    try {
      reduceMql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
      reduced = !!(reduceMql && reduceMql.matches)
      reduceMql?.addEventListener?.('change', onReducedChange)
    } catch (_) { reduced = false }

    boardDomOpen = detectBoardDom()
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    document.addEventListener('pointerleave', onPointerLeaveWindow, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('darkroom:theme-change', onThemeChange)
    try {
      observer = new MutationObserver(() => {
        refreshBoardState()
        contentDirty = true
      })
      observer.observe(document.body, { childList: true })
      if (typeof MutationObserver !== 'undefined' && !contentObserver) {
        // 仅监听子节点增删（不监听 class/style 属性），避免动画期间频繁标记主体矩形失效
        contentObserver = new MutationObserver(() => { contentDirty = true })
        contentObserver.observe(document.body, { childList: true, subtree: true })
      }
    } catch (_) { observer = null; contentObserver = null }
    window.addEventListener('scroll', onContentScroll, { passive: true, capture: true })
    sync(true)
    // 空闲时不启动常驻 rAF：仅在指针交互后按需唤醒（空置 debugState().raf === 0）
  }

  function stop() {
    stopRaf()
    clearTimers()
    clearCanvases()
    clearClickFx()
    clearDecodeFx()
    removeField()
    removeBeam()
    removeSpotlight()
    darkroom.perf.fps = 0
    darkroom.perf.ms = 0
    darkroom.perf.active = '待机'
    darkroom.perf.particles = (PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced).particles
    if (typeof window === 'undefined') return
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('pointerleave', onPointerLeaveWindow)
    window.removeEventListener('resize', onResize)
    window.removeEventListener('scroll', onContentScroll, true)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    document.removeEventListener('darkroom:theme-change', onThemeChange)
    try { reduceMql?.removeEventListener?.('change', onReducedChange) } catch (_) {}
    try { observer?.disconnect() } catch (_) {}
    try { contentObserver?.disconnect() } catch (_) {}
    observer = null
    contentObserver = null
    contentDirty = true
    started = false
  }

  /* ---------- 响应式联动 ---------- */
  watch(
    () => [darkroom.fx.trail, darkroom.fx.spotlight, darkroom.fx.click, darkroom.fx.field, darkroom.fx.decode, darkroom.perfLevel, darkroom.perfMode],
    () => sync(),
  )
  watch(
    () => [isPlain.value, darkroom.themeKey, darkroom.boardOpen, darkroom.focusMode],
    () => {
      boardDomOpen = detectBoardDom()
      sync(true)
    },
  )
  watch(() => darkroom.perfLevel, () => { resizeCanvases() })
  watch(() => darkroom.fxParams, () => onParamsChange(), { deep: true })

  onMounted(start)
  onUnmounted(() => {
    destroyed = true
    stop()
  })

  return {
    start,
    stop,
    wake,
    sync: () => sync(true),
    decodeNow,
    isReduceMotion: () => reduced,
    isBoardBlocked: () => boardDomOpen || darkroom.boardOpen,
    debugState: () => ({
      ...effective(),
      particles: particles.length,
      raf,
      moveRaf,
      until,
      boardDomOpen,
      focusBlocked: !!darkroom.focusMode,
      switching: !!darkroom.themeSwitching,
      fieldStyle: fieldMeta.style,
      fieldScope: fxParamsOf('field').scope,
      fieldLife: numOr(fxParamsOf('field').life, 10),
      fieldSize: numOr(fxParamsOf('field').size, 1.5),
      fieldMouseRadius: numOr(fxParamsOf('field').mouseRadius, 150),
      fieldDrift: fxParamsOf('field').drift,
      decodeActive: !!decodeState,
      fieldContentRects: fxParamsOf('field').scope === 'non-main' ? contentRects(performance.now()) : [],
      perfMs: darkroom.perf.ms,
      perfFps: darkroom.perf.fps,
      perfActive: darkroom.perf.active,
    }),
  }
}
