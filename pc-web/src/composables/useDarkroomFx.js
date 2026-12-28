import { watch, onMounted, onUnmounted } from 'vue'
import { darkroom, isPlain, PERF_LEVELS } from './useDarkroom'

/**
 * DARKROOM 六类实时特效引擎（移植自 demo V2 动效引擎）
 * - 鼠标拖尾光束 trail / 悬停聚光虚影 spotlight / 点击效果 click
 * - 粒子信号场 field / 3D 视差倾斜 tilt / 进入解码动效 decode
 * - 受 6 个开关、性能档位、prefers-reduced-motion 控制
 * - 画板编辑器打开（DOM 存在 / 路由在画板内 / 共享状态）时全部暂停并清理相关 DOM
 * - 空闲 0 rAF（按需唤醒），关闭开关立即清除对应 DOM 与监听
 */

const EFFECT_KEYS = ['trail', 'spotlight', 'click', 'field', 'tilt', 'decode']

/** 计算舞台随指针的 3D 视差倾角（度） */
export function computeTiltAngles(x, y, w, h) {
  const rx = ((y / Math.max(1, h)) - 0.5) * -3.4
  const ry = ((x / Math.max(1, w)) - 0.5) * 3.8
  return { rx: Math.round(rx * 100) / 100, ry: Math.round(ry * 100) / 100 }
}

/**
 * 解析当前生效的特效开关（纯函数，便于单测）
 * - plain / 画板打开 / 专注模式 / 页面隐藏 / reduced-motion：全部禁用
 * - eco：关闭连续动画类（trail / field / tilt），保留一次性 CSS 反馈（click / decode）与悬停光斑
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
    return { trail: false, spotlight: false, click: false, field: false, tilt: false, decode: false, active: false }
  }
  const eco = level === 'eco'
  const state = {
    trail: !!fx.trail && !eco,
    spotlight: !!fx.spotlight,
    click: !!fx.click,
    field: !!fx.field && !eco,
    tilt: !!fx.tilt && !eco,
    decode: !!fx.decode,
  }
  state.active = state.trail || state.field || state.tilt
  return state
}

/**
 * 悬停聚光亮起范围（纯配置）：仅顶部搜索胶囊与其下拉、左侧星链菜单栏；
 * 右侧主题按钮坞（.sat-dock）、底部遥测条（.telemetry）以及朴素主题菜单/主题按钮均不展示聚光虚影。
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

export function useDarkroomFx() {
  let started = false
  let destroyed = false

  // DOM refs
  let fieldCanvas = null
  let fieldCtx = null
  let beamCanvas = null
  let beamCtx = null
  let spotlightEl = null
  let stageEl = null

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
  const timers = new Set()
  let reduceMql = null
  let observer = null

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
   * 悬停聚光虚影的独立开关：仅作用于顶部搜索胶囊与左侧菜单栏（SPOTLIGHT_SCOPE 限定）；
   * 主题坞 / 底部遥测不产生聚光，朴素主题整体关闭（isSpotlightAllowed）。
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
    fieldCanvas.style.zIndex = '120'
    fieldCanvas.style.opacity = '.9'
    resizeCanvases()
  }
  function removeField() {
    if (fieldCanvas) fieldCanvas.remove()
    fieldCanvas = null
    fieldCtx = null
    particles = []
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
  }

  function ensureSpotlight() {
    if (spotlightEl && spotlightEl.isConnected) return
    spotlightEl = document.createElement('div')
    spotlightEl.className = 'fx-layer fx-spotlight'
    spotlightEl.setAttribute('data-fx-spotlight', '')
    spotlightEl.setAttribute('aria-hidden', 'true')
    spotlightEl.style.cssText = 'position:fixed;left:0;top:0;width:132px;height:132px;pointer-events:none;z-index:9989;border-radius:50%;opacity:0;will-change:transform,opacity;transition:opacity .16s ease;transform:translate3d(-200px,-200px,0);'
    document.body.appendChild(spotlightEl)
  }
  function hideSpotlight() {
    if (spotlightEl) {
      spotlightEl.style.opacity = '0'
      spotlightEl.style.display = 'none'
    }
  }
  function removeSpotlight() {
    if (spotlightEl) spotlightEl.remove()
    spotlightEl = null
  }

  function clearClickFx() {
    try {
      document.querySelectorAll('.fx-spark, .fx-hit-ring').forEach((n) => n.remove())
    } catch (_) {}
  }

  function clearDecodeFx() {
    try {
      document.querySelectorAll('.fx-decode').forEach((n) => {
        n.classList.remove('fx-decode')
        n.style.animationDelay = ''
      })
    } catch (_) {}
  }

  function resetTilt() {
    lastTiltKey = ''
    if (stageEl) {
      stageEl.classList.remove('fx-tilting')
      stageEl.style.removeProperty('--fx-prx')
      stageEl.style.removeProperty('--fx-pry')
    }
    try {
      document.querySelectorAll('.stage-host.fx-tilting').forEach((n) => n.classList.remove('fx-tilting'))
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
    const cfg = PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced
    const want = cfg.particles || 0
    if (particles.length !== want) {
      particles = Array.from({ length: want }, () => ({
        x: Math.random() * Math.max(1, W),
        y: Math.random() * Math.max(1, H),
        vx: (Math.random() - 0.5) * 0.32,
        vy: (Math.random() - 0.5) * 0.32,
      }))
    } else {
      for (const p of particles) {
        p.x = Math.min(Math.max(p.x, 0), W)
        p.y = Math.min(Math.max(p.y, 0), H)
      }
    }
    darkroom.perf.particles = particles.length
  }

  /* ---------- 绘制 ---------- */
  function drawField(cfg) {
    if (!fieldCtx || !fieldCanvas) return
    const ctx = fieldCtx
    const now = performance.now()
    if (now - cssAt > 1500) {
      cssCache = {
        sig: readCssVar('--signal', '#00f0d4'),
        acc: readCssVar('--accent2', '#3b82f6'),
        ln: readCssVar('--line-strong', 'rgba(143,163,184,.28)'),
      }
      cssAt = now
    }
    const sig = cssCache.sig
    const acc = cssCache.acc
    const ln = cssCache.ln
    const cell = Math.max(1, cfg.radius)
    ctx.clearRect(0, 0, W, H)

    const grid = new Map()
    const EMPTY = []
    const bucket = (cx, cy) => {
      const k = `${cx},${cy}`
      let b = grid.get(k)
      if (!b) { b = []; grid.set(k, b) }
      return b
    }
    const peek = (cx, cy) => grid.get(`${cx},${cy}`) || EMPTY
    for (const p of particles) p._seen = false
    for (const p of particles) {
      const dm = Math.hypot(p.x - mouse.x, p.y - mouse.y)
      if (dm < 110 && dm > 1) {
        p.vx += ((p.x - mouse.x) / dm) * 0.07
        p.vy += ((p.y - mouse.y) / dm) * 0.07
      }
      const sp = Math.hypot(p.vx, p.vy)
      if (sp > 0.55) { p.vx *= 0.55 / sp; p.vy *= 0.55 / sp }
      p.x += p.vx
      p.y += p.vy
      if (p.x < 0 || p.x > W) p.vx *= -1
      if (p.y < 0 || p.y > H) p.vy *= -1
      bucket((p.x / cell) | 0, (p.y / cell) | 0).push(p)
      const g = dm < 220 ? 1 - dm / 220 : 0
      ctx.fillStyle = g > 0.35 ? acc : sig
      ctx.globalAlpha = 0.14 + g * 0.68
      ctx.beginPath()
      ctx.arc(p.x, p.y, g ? 1.9 : 1, 0, 6.3)
      ctx.fill()
      if (g > 0.04) {
        ctx.strokeStyle = sig
        ctx.globalAlpha = g * 0.4
        ctx.lineWidth = 0.65
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(mouse.x, mouse.y)
        ctx.stroke()
      }
    }
    ctx.strokeStyle = ln
    ctx.lineWidth = 0.5
    for (const [k, list] of grid) {
      const [cx, cy] = k.split(',').map(Number)
      const near = [...list, ...peek(cx + 1, cy), ...peek(cx, cy + 1), ...peek(cx + 1, cy + 1), ...peek(cx - 1, cy + 1)]
      for (let i = 0; i < list.length; i++) {
        for (const b of near) {
          if (b === list[i] || b._seen) continue
          const d = Math.hypot(list[i].x - b.x, list[i].y - b.y)
          if (d < cell) {
            ctx.globalAlpha = (1 - d / cell) * 0.26
            ctx.beginPath()
            ctx.moveTo(list[i].x, list[i].y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
      for (const b of list) b._seen = true
    }
    ctx.globalAlpha = 1
  }

  function drawBeam() {
    if (!beamCtx || !beamCanvas) return
    const ctx = beamCtx
    const now = performance.now()
    if (!cssCache.sig) cssCache.sig = readCssVar('--signal', '#00f0d4')
    const sig = cssCache.sig
    ctx.clearRect(0, 0, W, H)
    trail = trail.filter((p) => now - p.t < 230)
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1]
      const b = trail[i]
      const al = (1 - (now - b.t) / 230) * (i / trail.length)
      ctx.strokeStyle = sig
      ctx.globalAlpha = Math.max(0, al * 0.45)
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  let lastTiltAt = 0
  let lastTiltKey = ''
  function applyTilt() {
    if (!stageEl || !stageEl.isConnected) {
      stageEl = document.querySelector('.darkroom-root .stage-host')
    }
    if (!stageEl) return
    // 小屏（≤900px）：关闭 3D 倾斜，避免变换投影导致页面横向 1px 溢出/触屏抖动
    if (typeof window !== 'undefined' && window.innerWidth <= 900) {
      if (stageEl.classList.contains('fx-tilting')) resetTilt()
      return
    }
    // 整页 3D 投影会触发大面积重栅格：balanced/eco 仅在鼠标停稳后做一次轻微倾斜，ultra 保持连续
    const now = performance.now()
    if (darkroom.perfLevel !== 'ultra') {
      if (now - lastMoveAt < 160) {
        if (stageEl.classList.contains('fx-tilting')) resetTilt()
        return
      }
    } else if (trail.length > 1) {
      const a = trail[trail.length - 2]
      const b = trail[trail.length - 1]
      if (Math.hypot(b.x - a.x, b.y - a.y) > 24) return
    }
    if (now - lastTiltAt < 220) return
    const { rx, ry } = computeTiltAngles(mouse.x < 0 ? W / 2 : mouse.x, mouse.y < 0 ? H / 2 : mouse.y, W, H)
    const key = `${Math.round(rx * 2)}:${Math.round(ry * 2)}`
    if (key === lastTiltKey) return
    lastTiltAt = now
    lastTiltKey = key
    stageEl.classList.add('fx-tilting')
    stageEl.style.setProperty('--fx-prx', `${rx}deg`)
    stageEl.style.setProperty('--fx-pry', `${ry}deg`)
  }

  /* ---------- 一次性反馈 ---------- */
  function spawnClick(x, y, eff) {
    if (!eff.click) return
    const ring = document.createElement('div')
    ring.className = 'fx-hit-ring'
    ring.setAttribute('data-fx-click', 'ring')
    ring.style.left = `${x}px`
    ring.style.top = `${y}px`
    document.body.appendChild(ring)
    addTimer(() => ring.remove(), 620)

    const eco = darkroom.perfLevel === 'eco'
    const count = eco ? 4 : 9
    for (let i = 0; i < count; i++) {
      const s = document.createElement('div')
      s.className = 'fx-spark'
      s.setAttribute('data-fx-click', 'spark')
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4
      const d = 20 + Math.random() * 32
      s.style.left = `${x}px`
      s.style.top = `${y}px`
      s.style.setProperty('--fx-dx', `${Math.cos(a) * d}px`)
      s.style.setProperty('--fx-dy', `${Math.sin(a) * d}px`)
      s.style.animationDelay = `${Math.random() * 40}ms`
      document.body.appendChild(s)
      addTimer(() => s.remove(), 560)
    }
  }

  /** 悬停聚光作用域见文件顶部 SPOTLIGHT_SCOPE：仅顶部搜索胶囊与左侧菜单栏 */
  function inSpotlightScope(target) {
    return isSpotlightTarget(target)
  }

  function updateSpotlight(target, x, y, eff) {
    const spot = effectiveSpotlight()
    if (!spot) { hideSpotlight(); return }
    if (!inSpotlightScope(target)) {
      if (spotlightEl && spotlightEl.style.display !== 'none') {
        spotlightEl.style.opacity = '0'
        spotlightEl.style.display = 'none'
      }
      return
    }
    ensureSpotlight()
    if (!spotlightEl) return
    spotlightEl.style.display = 'block'
    spotlightEl.style.transform = `translate3d(${Math.round(x - 66)}px, ${Math.round(y - 66)}px, 0)`
    spotlightEl.style.opacity = '1'
  }

  function decodeNow() {
    const eff = effective()
    if (!eff.decode) return
    const root = document.querySelector('.darkroom-root .dr-page') || document.querySelector('.dr-page')
    if (!root) return
    let targets = [...root.querySelectorAll('h1, h2, .page-title, .view-title, [data-decode-title]')].slice(0, 3)
    if (!targets.length) {
      const first = root.firstElementChild
      if (first) targets = [first]
    }
    if (!targets.length) return
    targets.forEach((el, i) => {
      el.classList.remove('fx-decode')
      // 触发重排以重启动画
      void el.offsetWidth
      el.style.animationDelay = `${i * 55}ms`
      el.classList.add('fx-decode')
      addTimer(() => {
        el.classList.remove('fx-decode')
        el.style.animationDelay = ''
      }, 760 + i * 55)
    })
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
    if (!eff.active || t > until || document.hidden || darkroom.themeSwitching) {
      clearCanvases()
      resetTilt()
      frames = 0
      darkroom.perf.fps = 0
      darkroom.perf.ms = 0
      darkroom.perf.active = '待机'
      return
    }
    const cfg = PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced
    // 悬浮窗贴形粒子消散期间让出主线程，避免背景场/拖尾与粒子层争抢帧预算
    const slipBusy = !!document.querySelector('.slip-fx-canvas')
    if (t - lastDraw >= cfg.interval && !slipBusy) {
      const t0 = performance.now()
      if (eff.field) { ensureField(); drawField(cfg) } else clearCanvas(fieldCtx, fieldCanvas)
      if (eff.trail) { ensureBeam(); drawBeam() } else clearCanvas(beamCtx, beamCanvas)
      if (eff.tilt) applyTilt()
      else resetTilt()
      darkroom.perf.ms = Math.round((performance.now() - t0) * 10) / 10
      darkroom.perf.active = '绘制中'
      darkroom.perf.particles = particles.length
      frames += 1
      lastDraw = t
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
    const key = EFFECT_KEYS.map((k) => (eff[k] ? '1' : '0')).join('') + (eff.active ? 'a' : '-') + (spot ? 's' : '') + darkroom.perfLevel + (isPlain.value ? 'p' : '') + (boardDomOpen || darkroom.boardOpen ? 'b' : '') + (darkroom.focusMode ? 'f' : '')
    if (!force && key === lastEffKey) return
    lastEffKey = key
    const blocked = isPlain.value || boardDomOpen || darkroom.boardOpen || darkroom.focusMode

    // 关闭即清理对应 DOM / 动画
    if (!eff.trail) {
      if (beamCanvas) clearCanvas(beamCtx, beamCanvas)
      trail = []
      if (!eff.trail) removeBeam()
    }
    if (!eff.field) {
      if (fieldCanvas) clearCanvas(fieldCtx, fieldCanvas)
      removeField()
    } else {
      ensureField()
    }
    if (!eff.tilt) resetTilt()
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
      resetTilt()
      clearClickFx()
      clearDecodeFx()
      if (fieldCanvas) { clearCanvas(fieldCtx, fieldCanvas); removeField() }
      if (beamCanvas) { clearCanvas(beamCtx, beamCanvas); removeBeam() }
    } else if (!eff.active) {
      stopRaf()
      clearCanvases()
      resetTilt()
    } else if (eff.field || eff.trail) {
      ensureField()
      ensureBeam()
      wake((PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced).idle || 240)
    }
    if (!eff.field) removeField()
    if (!eff.trail) removeBeam()
  }

  /* ---------- 事件（pointermove 经 rAF 节流，回调内不做强制回流读取） ---------- */
  let lastMoveAt = 0
  function onPointerMove(e) {
    lastMoveAt = performance.now()
    const eff = effective()
    const spot = effectiveSpotlight()
    if (!eff.active && !spot) return
    // 离开悬浮窗/把手范围时立即隐藏聚光（无拖影；不需要等待 rAF 节流）
    if (spot && spotlightEl && spotlightEl.style.display !== 'none' && !inSpotlightScope(e.target)) {
      spotlightEl.style.opacity = '0'
      spotlightEl.style.display = 'none'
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
      trail.push({ x: ev.x, y: ev.y, t: performance.now() })
      if (trail.length > 16) trail.shift()
    } else {
      trail = []
    }
    updateSpotlight(ev.target, ev.x, ev.y, eff)
    if (eff.active) {
      const cfg = PERF_LEVELS[darkroom.perfLevel || 'balanced'] || PERF_LEVELS.balanced
      wake(cfg.idle || 320)
    }
  }

  function onPointerDown(e) {
    if (e.button && e.button !== 0) return
    const eff = effective()
    if (!eff.click) return
    spawnClick(e.clientX, e.clientY, eff)
  }

  function onPointerLeaveWindow() {
    mouse.x = -999
    mouse.y = -999
  }

  function onResize() {
    resizeCanvases()
    if (effective().active) wake(320)
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopRaf()
      clearCanvases()
      resetTilt()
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
    sync(true)
    if (effective().active) wake(600)
  }

  function refreshBoardState() {
    const open = detectBoardDom()
    if (open === boardDomOpen) return
    boardDomOpen = open
    sync(true)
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
      observer = new MutationObserver(() => refreshBoardState())
      observer.observe(document.body, { childList: true })
    } catch (_) { observer = null }
    sync(true)
    // 空闲时不启动常驻 rAF：仅在指针交互后按需唤醒（空置 debugState().raf === 0）
  }

  function stop() {
    stopRaf()
    clearTimers()
    clearCanvases()
    resetTilt()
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
    document.removeEventListener('visibilitychange', onVisibilityChange)
    document.removeEventListener('darkroom:theme-change', onThemeChange)
    try { reduceMql?.removeEventListener?.('change', onReducedChange) } catch (_) {}
    try { observer?.disconnect() } catch (_) {}
    observer = null
    started = false
  }

  /* ---------- 响应式联动 ---------- */
  watch(
    () => [darkroom.fx.trail, darkroom.fx.spotlight, darkroom.fx.click, darkroom.fx.field, darkroom.fx.tilt, darkroom.fx.decode, darkroom.perfLevel, darkroom.perfMode],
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
    debugState: () => ({ ...effective(), particles: particles.length, raf, moveRaf, until, boardDomOpen, focusBlocked: !!darkroom.focusMode, switching: !!darkroom.themeSwitching }),
  }
}
