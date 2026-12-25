/**
 * 悬浮窗特效纯逻辑（浮窗消散 / 侧边栏回收 / 虚影聚合 / 主题矩阵转化）。
 *
 * 第六轮规范：
 * - 悬浮窗不再位移动画：面板本体/边框/文字/按钮/装饰线拆解为光粒子烟雾（1s）。
 *   0–0.3s 分解为粒子云（轻微扩散 + 烟雾翻滚）；0.3–0.8s 沿曲线路径高速流向最近的侧边栏；
 *   0.8–1s 在侧边栏入口坍缩消失，落点出现低亮度主题色脉冲光环。
 * - 侧边栏悬停虚影 1s 聚合成实体：0–0.25s 粒子聚集 + 呼吸光晕；0.25–0.6s 由虚到实 + 折叠流光；
 *   0.6–1s 稳定，交互解锁。
 * - 主题按钮点击后：光粒子从主题坞转化为主题矩阵列表，反向同理。
 *
 * 本文件只包含可单测的常量与确定性纯函数，无 DOM 依赖。
 */

/** 浮窗消散收束总时长（1s） */
export const FLOAT_SLIP_OUT_MS = 1000
/** 浮窗由光粒子聚合展示时长（1s） */
export const FLOAT_SLIP_IN_MS = 1000
export const FLOAT_SLIP_MS = 1000
/** 消散三段：分解 0.3s / 流动 0.5s / 坍缩 0.2s */
export const FLOAT_DISSOLVE_DECOMPOSE_MS = 300
export const FLOAT_DISSOLVE_FLOW_MS = 500
export const FLOAT_DISSOLVE_COLLAPSE_MS = 200
/** 侧边栏入口脉冲光环（粒子进入时出现，由内向外扩散后消失，约 0.76–1.04s） */
export const FLOAT_PULSE_DELAY_MS = 760
export const FLOAT_PULSE_MS = 280
/** 侧边栏悬停虚影聚合 1s 及阶段节点（0.25s / 0.6s / 1s） */
export const FLOAT_GHOST_MS = 1000
export const FLOAT_GHOST_GATHER_MS = 250
export const FLOAT_GHOST_CLARIFY_MS = 600
/** 粒子数量（大量但不遮挡；eco 档位在组件内减半） */
export const FLOAT_SLIP_PARTICLES = 64
/** 侧边栏悬停虚影粒子数 */
export const FLOAT_GHOST_PARTICLES = 20
/** 主题坞 → 主题矩阵转化粒子数 */
export const FLOAT_MORPH_PARTICLES = 46
/** 悬浮窗隐藏后，鼠标悬停边缘把手的命中热区外扩像素 */
export const FLOAT_HANDLE_HIT_PAD = 12
/** 边缘把手的可视尺寸 */
export const FLOAT_HANDLE_SIZES = {
  cmd: { w: 46, h: 10 },
  tm: { w: 52, h: 10 },
  sat: { w: 10, h: 48 },
}
/** 点击外部收起判定延迟（保留常量兼容；当前无悬停/移出自动隐藏） */
export const FLOAT_AUTO_SLIP_DELAY = 280
/** 极淡的落点光环亮度（低亮度主题色） */
export const FLOAT_PULSE_LOW_ALPHA = 0.34

/** 可复现的伪随机数（mulberry32），用于生成稳定的光粒子分布 */
function createRng(seed) {
  let a = (Number(seed) || 1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function round1(n) {
  return Math.round(n * 10) / 10
}

function validRect(r) {
  return !!(r && Number.isFinite(r.left) && Number.isFinite(r.top) && r.width > 0 && r.height > 0)
}

function normRect(r) {
  const left = Number(r.left) || 0
  const top = Number(r.top) || 0
  const width = Math.max(0, Number(r.width) || 0)
  const height = Math.max(0, Number(r.height) || 0)
  return {
    left,
    top,
    width,
    height,
    right: Number.isFinite(r.right) ? r.right : left + width,
    bottom: Number.isFinite(r.bottom) ? r.bottom : top + height,
  }
}

/**
 * 计算面板到某个侧边栏的欧氏距离（面板中心到侧边栏矩形最近点）。
 * @param {{left:number,top:number,width:number,height:number}} panelRect
 * @param {{left:number,top:number,width:number,height:number}} sideRect
 */
export function rectDistance(panelRect, sideRect) {
  if (!validRect(panelRect) || !validRect(sideRect)) return Infinity
  const p = normRect(panelRect)
  const s = normRect(sideRect)
  const cx = p.left + p.width / 2
  const cy = p.top + p.height / 2
  const nx = clamp(cx, s.left, s.right)
  const ny = clamp(cy, s.top, s.bottom)
  return Math.hypot(cx - nx, cy - ny)
}

/**
 * 在候选侧边栏中选距离最近的一个；左右都存在时取欧氏距离最近的一侧。
 * @param {object} panelRect
 * @param {Array<{id?:string, side:'left'|'right', rect:object}>} sidebars
 * @returns {{id:string, side:'left'|'right', rect:object, distance:number} | null}
 */
export function pickNearestSidebar(panelRect, sidebars = []) {
  if (!validRect(panelRect)) return null
  const list = (Array.isArray(sidebars) ? sidebars : [])
    .filter((s) => s && (s.side === 'left' || s.side === 'right') && validRect(s.rect))
  if (!list.length) return null
  let best = null
  for (const s of list) {
    const d = rectDistance(panelRect, s.rect)
    if (!best || d < best.distance - 0.001) {
      best = { id: s.id || s.side, side: s.side, rect: normRect(s.rect), distance: d }
    }
  }
  return best
}

/** 无侧边栏可用时的兜底收束边（最靠近面板的左右视口边缘） */
function fallbackSidebar(rect, vw, vh) {
  const cx = rect.left + rect.width / 2
  const leftSide = cx <= vw / 2
  const strip = 22
  if (leftSide) {
    return {
      id: 'viewport-left',
      side: 'left',
      rect: { left: -8, top: 0, right: strip, bottom: vh, width: strip + 8, height: vh },
      distance: 0,
    }
  }
  return {
    id: 'viewport-right',
    side: 'right',
    rect: { left: vw - strip, top: 0, right: vw + 8, bottom: vh, width: strip + 8, height: vh },
    distance: 0,
  }
}

/** 面板在指定侧边栏上的入口落点（面向面板一侧的边缘、面板纵向中心附近） */
export function sidebarEntryPoint(panelRect, sidebar, vy = null) {
  if (!validRect(panelRect) || !sidebar || !validRect(sidebar.rect)) return { x: 0, y: 0 }
  const p = normRect(panelRect)
  const s = normRect(sidebar.rect)
  const cy = vy == null ? p.top + p.height / 2 : vy
  const y = clamp(cy, s.top + 6, Math.max(s.top + 6, s.bottom - 6))
  const x = sidebar.side === 'right' ? s.left + 2 : s.right - 2
  return { x, y }
}

/**
 * 生成浮窗消散粒子（mode='out'）或聚合展示粒子（reverse=true）。
 * - 起点贴合悬浮窗轮廓与内部结构（边框/文字行/按钮区）
 * - 终点收束到最近侧边栏入口（sidebars 缺省时兜底到最近视口边缘）
 * - 曲线路径：贝塞尔控制点带烟雾扩散与轻微向上翻滚
 * - 速度差：中心粒子快（duration 短）、边缘粒子慢（duration 长）；delay + duration <= 1000ms
 * - 返回可直接驱动 CSS offset-path 的粒子模型
 */
export function buildSlipParticles({
  key = 'sat',
  rect,
  vw = 1600,
  vh = 900,
  sidebars = [],
  count = FLOAT_SLIP_PARTICLES,
  seed = 1,
  reverse = false,
} = {}) {
  if (!validRect(rect)) return []
  const p = normRect(rect)
  const n = clamp(Math.round(Number(count) || FLOAT_SLIP_PARTICLES), 1, 120)
  const rnd = createRng(seed)
  const target = pickNearestSidebar(p, sidebars) || fallbackSidebar(p, vw, vh)
  const side = target.side
  const baseY = clamp(p.top + p.height / 2, target.rect.top + 6, Math.max(target.rect.top + 6, target.rect.bottom - 6))
  const spreadY = Math.min(78, Math.max(22, target.rect.height * 0.16))
  const cx = p.left + p.width / 2
  const cy = p.top + p.height / 2
  const rx = Math.max(1, p.width / 2)
  const ry = Math.max(1, p.height / 2)
  const out = []

  for (let i = 0; i < n; i++) {
    // 1) 起点：贴近面板轮廓与内部结构
    const r = rnd()
    let x
    let y
    let kind = 'body'
    if (r < 0.42) {
      kind = 'border'
      const sidePick = rnd()
      if (sidePick < 0.42) {
        x = p.left + rnd() * p.width
        y = (rnd() < 0.5 ? p.top : p.top + p.height)
      } else if (sidePick < 0.72) {
        x = (rnd() < 0.5 ? p.left : p.left + p.width)
        y = p.top + rnd() * p.height
      } else {
        // 内部结构线：标题行 / 分隔线 / 按钮行
        x = p.left + p.width * (0.05 + rnd() * 0.9)
        y = p.top + p.height * [0.18, 0.5, 0.82][Math.floor(rnd() * 3)]
      }
    } else if (r < 0.72) {
      kind = 'structure'
      x = p.left + p.width * (0.04 + rnd() * 0.92)
      y = p.top + p.height * (0.1 + rnd() * 0.8)
    } else {
      x = p.left + rnd() * p.width
      y = p.top + rnd() * p.height
    }
    x = clamp(x, p.left, p.left + p.width)
    y = clamp(y, p.top, p.top + p.height)

    // 2) 终点：最近侧边栏入口（沿侧边栏纵向有小幅分布）
    const jitterY = (rnd() - 0.5) * 2 * spreadY
    const ex = target.rect[side === 'right' ? 'left' : 'right'] + (side === 'right' ? 3 : -3) + (rnd() - 0.5) * 4
    const ey = clamp(baseY + jitterY, target.rect.top + 2, Math.max(target.rect.top + 2, target.rect.bottom - 2))

    // 3) 速度差：中心粒子快、边缘粒子慢（归一化径向距离）
    const radial = clamp(Math.hypot((x - cx) / rx, (y - cy) / ry), 0, 1.45)
    const edge = Math.min(1, radial)
    let duration = Math.round(FLOAT_SLIP_OUT_MS * (0.86 + 0.14 * edge) - rnd() * 26)
    duration = clamp(duration, 840, FLOAT_SLIP_OUT_MS)
    let delay = Math.round(rnd() * 26 + edge * 28)
    if (delay + duration > FLOAT_SLIP_OUT_MS) {
      if (delay > FLOAT_SLIP_OUT_MS - 840) delay = Math.max(0, FLOAT_SLIP_OUT_MS - 840)
      duration = Math.max(840, FLOAT_SLIP_OUT_MS - delay)
    }

    // 4) 曲线路径：先轻微扩散 + 烟雾翻滚，再被牵引进侧边栏
    const sx = x
    const sy = y
    const tx = clamp(ex, -20, vw + 20)
    const ty = clamp(ey, -20, vh + 20)
    const dx = tx - sx
    const dy = ty - sy
    const len = Math.max(24, Math.hypot(dx, dy))
    const nx = -dy / len
    const ny = dx / len
    const swirlDir = rnd() < 0.5 ? -1 : 1
    const swirl = swirlDir * (18 + rnd() * 68) * (0.4 + edge * 0.8)
    const puff = 10 + rnd() * 30
    const ctrlX = sx + dx * (0.32 + rnd() * 0.14) + nx * swirl + (rnd() - 0.5) * 18
    const ctrlY = sy + dy * (0.32 + rnd() * 0.14) + ny * swirl - puff
    const cpx = clamp(ctrlX, -60, vw + 60)
    const cpy = clamp(ctrlY, -60, vh + 60)

    const startX = reverse ? tx : sx
    const startY = reverse ? ty : sy
    const endX = reverse ? sx : tx
    const endY = reverse ? sy : ty
    const path = `M ${round1(startX)} ${round1(startY)} Q ${round1(cpx)} ${round1(cpy)} ${round1(endX)} ${round1(endY)}`

    // 5) 配色：0 主题冷青蓝 / 1 冰蓝 / 2 淡紫蓝 / 3 少量鎏金
    const tr = rnd()
    const tone = tr < 0.075 ? 3 : tr < 0.34 ? 2 : tr < 0.62 ? 1 : 0
    const size = tone === 3 ? 1.8 + rnd() * 2 : 2 + rnd() * 3.4 + (rnd() < 0.12 ? 3.2 : 0)
    const opacity = round1(0.42 + rnd() * 0.5)

    out.push({
      id: `${key}-${reverse ? 'in' : 'out'}-${i}-${Math.round(sx * 10)}-${Math.round(sy * 10)}`,
      kind,
      tone,
      x: round1(sx),
      y: round1(sy),
      ex: round1(tx),
      ey: round1(ty),
      dx: round1(tx - sx),
      dy: round1(ty - sy),
      cx: round1(cpx),
      cy: round1(cpy),
      path,
      size: round1(size),
      delay,
      duration,
      opacity,
      trail: tone === 3 || rnd() < 0.22,
      edge: round1(edge),
    })
  }
  return out
}

/**
 * 主题坞 → 主题矩阵列表转化粒子：从 fromRect 表面出发，沿曲线汇入 toRect 轮廓内。
 */
export function buildTransformParticles({
  fromRect,
  toRect,
  count = FLOAT_MORPH_PARTICLES,
  seed = 3,
} = {}) {
  if (!validRect(fromRect) || !validRect(toRect)) return []
  const f = normRect(fromRect)
  const t = normRect(toRect)
  const n = clamp(Math.round(Number(count) || FLOAT_MORPH_PARTICLES), 1, 100)
  const rnd = createRng(seed)
  const out = []
  for (let i = 0; i < n; i++) {
    const sx = f.left + rnd() * f.width
    const sy = f.top + rnd() * f.height
    let tx
    let ty
    const a = rnd()
    if (a < 0.55) {
      // 汇入矩阵轮廓
      const side = rnd()
      if (side < 0.3) { tx = t.left + rnd() * t.width; ty = t.top }
      else if (side < 0.6) { tx = t.left + rnd() * t.width; ty = t.top + t.height }
      else if (side < 0.8) { tx = t.left; ty = t.top + rnd() * t.height }
      else { tx = t.left + t.width; ty = t.top + rnd() * t.height }
    } else {
      tx = t.left + rnd() * t.width
      ty = t.top + rnd() * t.height
    }
    const dx = tx - sx
    const dy = ty - sy
    const len = Math.max(20, Math.hypot(dx, dy))
    const nx = -dy / len
    const ny = dx / len
    const swirl = (rnd() - 0.5) * Math.min(120, len * 0.3)
    const cpx = sx + dx * (0.36 + rnd() * 0.1) + nx * swirl
    const cpy = sy + dy * (0.36 + rnd() * 0.1) + ny * swirl - (8 + rnd() * 22)
    const tr = rnd()
    const tone = tr < 0.09 ? 3 : tr < 0.36 ? 2 : tr < 0.64 ? 1 : 0
    const delay = Math.round(rnd() * 46)
    const duration = clamp(Math.round(920 - rnd() * 70), 840, FLOAT_SLIP_OUT_MS - delay)
    out.push({
      id: `morph-${i}-${Math.round(sx)}-${Math.round(sy)}`,
      tone,
      x: round1(sx),
      y: round1(sy),
      ex: round1(tx),
      ey: round1(ty),
      dx: round1(tx - sx),
      dy: round1(ty - sy),
      path: `M ${round1(sx)} ${round1(sy)} Q ${round1(cpx)} ${round1(cpy)} ${round1(tx)} ${round1(ty)}`,
      size: round1(tone === 3 ? 1.8 + rnd() * 1.8 : 1.8 + rnd() * 3.2),
      delay,
      duration,
      opacity: round1(0.4 + rnd() * 0.5),
      trail: tone === 3 || rnd() < 0.2,
    })
  }
  return out
}

/**
 * 侧边栏悬停虚影聚合粒子：从轮廓外光雾向面板轮廓收束（0–0.25s）。
 */
export function buildGhostAggregateParticles({
  rect,
  count = FLOAT_GHOST_PARTICLES,
  seed = 5,
  pad = 30,
} = {}) {
  if (!validRect(rect)) return []
  const r = normRect(rect)
  const n = clamp(Math.round(Number(count) || FLOAT_GHOST_PARTICLES), 1, 48)
  const rnd = createRng(seed)
  const out = []
  for (let i = 0; i < n; i++) {
    // 外圈起点（模糊光雾）
    const ang = (i / n) * Math.PI * 2 + rnd() * 0.6
    const dist = pad + rnd() * Math.max(18, Math.min(64, Math.max(r.width, r.height) * 0.22))
    const sx = r.left + r.width / 2 + Math.cos(ang) * (r.width / 2 + dist)
    const sy = r.top + r.height / 2 + Math.sin(ang) * (r.height / 2 + dist * 0.7)
    // 终点：面板轮廓
    const edge = rnd()
    let tx
    let ty
    if (edge < 0.45) {
      tx = r.left + rnd() * r.width
      ty = rnd() < 0.5 ? r.top : r.top + r.height
    } else if (edge < 0.8) {
      tx = rnd() < 0.5 ? r.left : r.left + r.width
      ty = r.top + rnd() * r.height
    } else {
      tx = r.left + rnd() * r.width
      ty = r.top + rnd() * r.height
    }
    const mx = (sx + tx) / 2 + (rnd() - 0.5) * 26
    const my = (sy + ty) / 2 + (rnd() - 0.5) * 20
    const tr = rnd()
    const tone = tr < 0.1 ? 3 : tr < 0.38 ? 2 : tr < 0.66 ? 1 : 0
    const delay = Math.round(rnd() * 40)
    const duration = clamp(Math.round(FLOAT_GHOST_GATHER_MS - rnd() * 30), 180, FLOAT_GHOST_GATHER_MS - delay)
    out.push({
      id: `ghost-${i}-${Math.round(sx)}-${Math.round(sy)}`,
      tone,
      x: round1(sx),
      y: round1(sy),
      ex: round1(tx),
      ey: round1(ty),
      dx: round1(tx - sx),
      dy: round1(ty - sy),
      path: `M ${round1(sx)} ${round1(sy)} Q ${round1(mx)} ${round1(my)} ${round1(tx)} ${round1(ty)}`,
      size: round1(1.8 + rnd() * 3),
      delay,
      duration,
      opacity: round1(0.4 + rnd() * 0.5),
      trail: tone === 3 || rnd() < 0.25,
    })
  }
  return out
}

/**
 * 侧边栏虚影聚合阶段：0 聚集(0–250ms) / 1 清晰(250–600ms) / 2 固化(600–1000ms) / 3 稳定解锁
 */
export function ghostStageAt(elapsed = 0) {
  const t = Number(elapsed) || 0
  if (t < 0) return 0
  if (t < FLOAT_GHOST_GATHER_MS) return 0
  if (t < FLOAT_GHOST_CLARIFY_MS) return 1
  if (t < FLOAT_GHOST_MS) return 2
  return 3
}

/** 将粒子模型转换为 Vue 内联样式（CSS offset-path + 关键帧驱动） */
export function particleStyle(p) {
  return {
    width: `${p.size}px`,
    height: `${p.size}px`,
    '--pd': `${p.delay}ms`,
    '--pdur': `${p.duration}ms`,
    '--psize': `${p.size}px`,
    '--po': `${p.opacity ?? 1}`,
    offsetPath: `path("${p.path}")`,
    offsetRotate: '0deg',
  }
}
