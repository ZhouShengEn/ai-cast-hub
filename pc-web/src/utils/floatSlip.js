/**
 * 悬浮窗特效纯逻辑（贴形光粒子消散 / 四方向收束 / 聚合展示 / 主题矩阵转化）。
 *
 * 第七轮规范：
 * - 悬浮窗无位移动画：面板本体/边框/文字/按钮/装饰线拆解为贴合自身轮廓与内部结构的密集光粒子；
 * - 根据悬浮窗位置选择最近方向（真实侧边栏 + 视口四边），向该方向曲线收束，0.8s 完成；
 * - 散出与聚集严格沿同一贴形轮廓点位与曲线反向进行；
 * - 纯函数无 DOM 依赖，可完整单测。
 */

/** 浮窗消散 / 聚合总时长（0.8s，较上一轮 1s 略加快） */
export const FLOAT_SLIP_OUT_MS = 800
export const FLOAT_SLIP_IN_MS = 800
export const FLOAT_SLIP_MS = 800
/** 消散三段：分解 0.24s / 流动 0.4s / 坍缩 0.16s */
export const FLOAT_DISSOLVE_DECOMPOSE_MS = 240
export const FLOAT_DISSOLVE_FLOW_MS = 400
export const FLOAT_DISSOLVE_COLLAPSE_MS = 160
/** 侧边栏/边缘入口脉冲光环（0.6–0.84s） */
export const FLOAT_PULSE_DELAY_MS = 600
export const FLOAT_PULSE_MS = 240
/** 贴形粒子数量（更多更密；eco 在组件内减半） */
export const FLOAT_SLIP_PARTICLES = 144
/** 主题坞 → 主题矩阵转化粒子数 */
export const FLOAT_MORPH_PARTICLES = 88
/** 单次粒子生成上限（含多窗叠加与外部自定义 count；参数可配置到 2000） */
export const FLOAT_PARTICLE_MAX = 2000
/** 悬浮窗聚合消散样式（单选） */
export const FLOAT_STYLE_IDS = ['stardust', 'smoke', 'data', 'pixel', 'fold', 'beam', 'hologram']
/** 悬浮窗隐藏后，鼠标悬停边缘把手的命中热区外扩像素 */
export const FLOAT_HANDLE_HIT_PAD = 20
/** 边缘把手的可视尺寸（配合 CSS ::before 外扩 10px 命中热区） */
export const FLOAT_HANDLE_SIZES = {
  cmd: { w: 64, h: 14 },
  tm: { w: 70, h: 14 },
  sat: { w: 14, h: 60 },
}
/** 点击外部收起判定延迟（保留常量兼容；当前无悬停/移出自动隐藏） */
export const FLOAT_AUTO_SLIP_DELAY = 280
/** 极淡的落点光环亮度（低亮度主题色） */
export const FLOAT_PULSE_LOW_ALPHA = 0.34

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const round1 = (v) => Math.round(Number(v) * 10) / 10
const validRect = (r) => !!r && Number.isFinite(r.left) && Number.isFinite(r.top) && Number.isFinite(r.width) && Number.isFinite(r.height) && r.width > 0 && r.height > 0
const normRect = (r) => ({
  left: Number(r.left),
  top: Number(r.top),
  width: Number(r.width),
  height: Number(r.height),
  right: Number(r.right != null ? r.right : Number(r.left) + Number(r.width)),
  bottom: Number(r.bottom != null ? r.bottom : Number(r.top) + Number(r.height)),
})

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

/** 在候选侧边栏中选距离最近的一个（保留兼容导出） */
export function pickNearestSidebar(panelRect, sidebars = []) {
  if (!validRect(panelRect)) return null
  const list = (Array.isArray(sidebars) ? sidebars : [])
    .filter((s) => s && (s.side === 'left' || s.side === 'right') && validRect(s.rect))
  let best = null
  for (const s of list) {
    const d = rectDistance(panelRect, s.rect)
    if (!best || d < best.distance - 0.001) {
      best = { id: s.id || s.side, side: s.side, rect: normRect(s.rect), distance: d }
    }
  }
  return best
}

/** 视口四边入口候选（薄条，用于「靠近哪个方向往哪个方向消散」） */
export function viewportCandidates(vw = 1600, vh = 900, strip = 18) {
  const w = Math.max(100, Number(vw) || 1600)
  const h = Math.max(100, Number(vh) || 900)
  const t = Math.max(6, Number(strip) || 18)
  return [
    { id: 'viewport-left', side: 'left', rect: { left: 0, top: 0, right: t, bottom: h, width: t, height: h } },
    { id: 'viewport-right', side: 'right', rect: { left: w - t, top: 0, right: w, bottom: h, width: t, height: h } },
    { id: 'viewport-top', side: 'top', rect: { left: 0, top: 0, right: w, bottom: t, width: w, height: t } },
    { id: 'viewport-bottom', side: 'bottom', rect: { left: 0, top: h - t, right: w, bottom: h, width: w, height: t } },
  ]
}

/**
 * 选择最近消散方向：真实左/右行程侧边栏 + 视口四边共同参选，取欧氏距离最近者。
 * 同距离时优先真实侧边栏（保证有行程侧栏时优先被系统节点回收）。
 */
export function pickNearestExit(panelRect, sidebars = [], vw = 1600, vh = 900) {
  if (!validRect(panelRect)) return null
  const reals = (Array.isArray(sidebars) ? sidebars : [])
    .filter((s) => s && ['left', 'right', 'top', 'bottom'].includes(s.side) && validRect(s.rect))
    .map((s) => ({ id: s.id || s.side, side: s.side, rect: normRect(s.rect), real: true, distance: rectDistance(panelRect, s.rect) }))
  const edges = viewportCandidates(vw, vh).map((s) => ({ ...s, real: false, distance: rectDistance(panelRect, s.rect) }))
  let best = null
  for (const s of [...reals, ...edges]) {
    if (!best || s.distance < best.distance - 0.5 || (Math.abs(s.distance - best.distance) <= 0.5 && s.real && !best.real)) {
      best = s
    }
  }
  return best ? { id: best.id, side: best.side, rect: best.rect, distance: best.distance } : null
}

/** 按方向计算入口落点（旧签名兼容：仅左右时按侧栏左右边，四方向时按所在边） */
export function sidebarEntryPoint(panelRect, sidebar, vy = null) {
  if (!validRect(panelRect) || !sidebar || !validRect(sidebar.rect)) return { x: 0, y: 0 }
  const p = normRect(panelRect)
  const s = normRect(sidebar.rect)
  const cx = vy == null ? p.left + p.width / 2 : vy
  const cy = vy == null ? p.top + p.height / 2 : vy
  if (sidebar.side === 'top') return { x: clamp(cx, s.left + 6, Math.max(s.left + 6, s.right - 6)), y: s.bottom - 2 }
  if (sidebar.side === 'bottom') return { x: clamp(cx, s.left + 6, Math.max(s.left + 6, s.right - 6)), y: s.top + 2 }
  return { x: sidebar.side === 'right' ? s.left + 2 : s.right - 2, y: clamp(cy, s.top + 6, Math.max(s.top + 6, s.bottom - 6)) }
}

/**
 * 严格贴合悬浮窗形状的点位采样：
 * 55% 沿真实圆角矩形外轮廓（按边长比例分布）、30% 沿内部 UI 骨架（输入框/按钮/分隔线）、15% 均匀分布内部。
 * 保证粒子散出与聚集都能还原面板轮廓、边框、文字行与按钮区。
 */
export function shapePoints(panelRect, key = 'sat', count = 96, rnd = createRng(1)) {
  if (!validRect(panelRect)) return []
  const p = normRect(panelRect)
  const n = clamp(Math.round(count), 1, FLOAT_PARTICLE_MAX)
  const radius = Math.min(12, p.height / 3, p.width / 8)
  const perim = 2 * (p.width + p.height)
  const wTop = p.width / perim
  const wSide = p.height / perim
  const out = []
  for (let i = 0; i < n; i++) {
    let x
    let y
    let kind = 'body'
    const r = i / n
    if (r < 0.55) {
      kind = 'border'
      const u = rnd()
      if (u < wTop) {
        x = p.left + (u / wTop) * p.width
        y = rnd() < 0.5 ? p.top : p.bottom
      } else if (u < wTop + wSide) {
        x = rnd() < 0.5 ? p.left : p.right
        y = p.top + ((u - wTop) / wSide) * p.height
      } else if (u < 2 * wTop + wSide) {
        x = p.left + ((u - wTop - wSide) / wTop) * p.width
        y = rnd() < 0.5 ? p.top : p.bottom
      } else {
        x = rnd() < 0.5 ? p.left : p.right
        y = p.top + ((u - 2 * wTop - wSide) / wSide) * p.height
      }
      // 圆角收束：角落附近的点位向内收至圆角弧上
      const nearLeft = x < p.left + radius
      const nearRight = x > p.right - radius
      const nearTop = y < p.top + radius
      const nearBottom = y > p.bottom - radius
      if ((nearLeft || nearRight) && (nearTop || nearBottom)) {
        const ccx = nearLeft ? p.left + radius : p.right - radius
        const ccy = nearTop ? p.top + radius : p.bottom - radius
        const ang = (rnd() * (Math.PI / 2)) + (nearRight ? (nearBottom ? 0 : -Math.PI / 2) : (nearBottom ? Math.PI / 2 : Math.PI))
        x = ccx + Math.cos(ang) * radius
        y = ccy + Math.sin(ang) * radius
      }
    } else if (r < 0.85) {
      kind = 'structure'
      const rows = key === 'tm' ? [0.5] : key === 'cmd' ? [0.24, 0.5, 0.78] : [0.22, 0.5, 0.78]
      const row = rows[Math.floor(rnd() * rows.length)]
      if (key === 'sat' && rnd() < 0.34) {
        // 主题坞三枚按钮的列骨架
        x = p.left + p.width * [0.22, 0.52, 0.82][Math.floor(rnd() * 3)] + (rnd() - 0.5) * 4
        y = p.top + p.height * row + (rnd() - 0.5) * 3
      } else if (key === 'cmd' && rnd() < 0.28) {
        // 顶部胶囊：搜索图标、输入行、专注按钮
        x = p.left + p.width * [0.08, 0.42, 0.86][Math.floor(rnd() * 3)] + (rnd() - 0.5) * 8
        y = p.top + p.height * 0.5 + (rnd() - 0.5) * 5
      } else {
        x = p.left + p.width * (0.06 + rnd() * 0.88)
        y = p.top + p.height * row + (rnd() - 0.5) * 2.5
      }
    } else {
      x = p.left + p.width * (0.04 + rnd() * 0.92)
      y = p.top + p.height * (0.08 + rnd() * 0.84)
    }
    out.push({
      x: round1(clamp(x, p.left, p.right)),
      y: round1(clamp(y, p.top, p.bottom)),
      kind,
    })
  }
  return out
}

/**
 * 生成浮窗消散粒子（reverse=false）或聚合展示粒子（reverse=true）：
 * 起点/终点严格取自贴形点位（像素样式为行列网格），沿贝塞尔曲线双向运动；
 * 各样式（星尘坍缩 / 烟雾吸入 / 数据碎片 / 像素崩解 / 能量折叠 / 光束牵引 / 全息投影回收）
 * 附带各自的几何与时序字段，供绘制层做样式专属动效。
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
  style = 'stardust',
  size = 2.5,
  durationMs = FLOAT_SLIP_MS,
} = {}) {
  if (!validRect(rect)) return []
  const p = normRect(rect)
  const n = clamp(Math.round(Number(count) || FLOAT_SLIP_PARTICLES), 1, FLOAT_PARTICLE_MAX)
  const rnd = createRng(seed)
  const anim = FLOAT_STYLE_IDS.includes(style) ? style : 'stardust'
  const totalMs = clamp(Math.round(Number(durationMs) || FLOAT_SLIP_MS), 300, 4000)
  const sizeScale = clamp((Number.isFinite(Number(size)) ? Number(size) : 2.5) / 2.5, 0.15, 2.2)
  const minDur = Math.round(totalMs * 0.82)

  let points
  if (anim === 'pixel') {
    // 像素崩解：按行列网格采样面板，逐行逐列随机脱落
    const aspect = p.width / Math.max(1, p.height)
    const cols = clamp(Math.round(Math.sqrt(n * aspect)), 1, 80)
    const rows = clamp(Math.ceil(n / cols), 1, 80)
    points = []
    for (let i = 0; i < n; i++) {
      const idx = i % (cols * rows)
      const cx = idx % cols
      const cy = Math.floor(idx / cols)
      points.push({
        x: round1(p.left + ((cx + 0.5) / cols) * p.width),
        y: round1(p.top + ((cy + 0.5) / rows) * p.height),
        kind: 'pixel',
        col: cx, row: cy, cols, rows,
      })
    }
  } else {
    points = shapePoints(p, key, n, rnd)
  }
  const target = pickNearestExit(p, sidebars, vw, vh)
  const side = target ? target.side : 'left'
  const cx = p.left + p.width / 2
  const cy = p.top + p.height / 2
  const rx = Math.max(1, p.width / 2)
  const ry = Math.max(1, p.height / 2)
  // 能量折叠轴：宽面板沿横向中线折叠 / 高面板沿纵向中线折叠 / 近方形沿对角线折叠
  const foldAxis = p.width >= p.height * 1.35 ? 'h' : p.height >= p.width * 1.35 ? 'v' : 'd'
  const diag2 = p.width * p.width + p.height * p.height
  const out = []

  for (let i = 0; i < points.length; i++) {
    const { x, y, kind } = points[i]
    // 1) 终点：最近方向入口，入口沿线按面板所在轴向自然铺开
    const horizontal = side === 'left' || side === 'right'
    const base = horizontal ? cy : cx
    const span = horizontal ? p.height : p.width
    const spread = Math.min(78, Math.max(18, span * 0.32, (horizontal ? target?.rect.height : target?.rect.width || 0) * 0.14))
    const along = clamp(base + (rnd() - 0.5) * 2 * spread,
      horizontal ? (target?.rect.top ?? 0) + 2 : (target?.rect.left ?? 0) + 2,
      horizontal ? Math.max((target?.rect.top ?? 0) + 2, (target?.rect.bottom ?? vh) - 2) : Math.max((target?.rect.left ?? 0) + 2, (target?.rect.right ?? vw) - 2))
    let tx
    let ty
    if (side === 'left') {
      tx = (target?.rect.right ?? 0) - 2 + (rnd() - 0.5) * 4
      ty = along
    } else if (side === 'right') {
      tx = (target?.rect.left ?? vw) + 2 + (rnd() - 0.5) * 4
      ty = along
    } else if (side === 'top') {
      tx = along
      ty = (target?.rect.bottom ?? 0) - 2 + (rnd() - 0.5) * 4
    } else {
      tx = along
      ty = (target?.rect.top ?? vh) + 2 + (rnd() - 0.5) * 4
    }
    tx = round1(clamp(tx, -8, vw + 8))
    ty = round1(clamp(ty, -8, vh + 8))

    // 2) 速度差：中心粒子快、边缘粒子慢；delay + duration <= totalMs
    const radial = clamp(Math.hypot((x - cx) / rx, (y - cy) / ry), 0, 1.45)
    const edge = Math.min(1, radial)
    let duration = Math.round(totalMs * (0.82 + 0.18 * edge) - rnd() * 12)
    duration = clamp(duration, minDur, totalMs - 16)
    let delay = Math.round((rnd() * 14 + edge * 10))
    if (delay + duration > totalMs) delay = Math.max(0, totalMs - duration)

    // 3) 曲线路径与样式专属几何
    const dx = tx - x
    const dy = ty - y
    const len = Math.max(20, Math.hypot(dx, dy))
    const nx = -dy / len
    const ny = dx / len
    let swirl = (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 46) * (0.4 + edge * 0.8)
    let puff = 8 + rnd() * 22
    if (anim === 'smoke') {
      swirl *= 2.1
      puff *= 2.4
    } else if (anim === 'data') {
      swirl *= 0.45
      puff *= 0.5
    } else if (anim === 'beam') {
      swirl *= 0.12
      puff *= 0.15
    } else if (anim === 'pixel') {
      swirl *= 0.6
      puff *= 0.4
    }
    let foldX = 0
    let foldY = 0
    let foldNorm = 0
    if (anim === 'fold') {
      if (foldAxis === 'h') {
        foldX = x
        foldY = cy
        foldNorm = clamp(Math.abs(y - cy) / ry, 0, 1)
      } else if (foldAxis === 'v') {
        foldX = cx
        foldY = y
        foldNorm = clamp(Math.abs(x - cx) / rx, 0, 1)
      } else {
        const t = clamp((((x - p.left) * p.width) + ((y - p.top) * p.height)) / Math.max(1, diag2), 0, 1)
        foldX = p.left + t * p.width
        foldY = p.top + t * p.height
        foldNorm = clamp(Math.hypot(x - foldX, y - foldY) / Math.max(1, Math.hypot(p.width, p.height) / 2), 0, 1)
      }
    }
    let cpx
    let cpy
    if (anim === 'fold') {
      // 能量折叠：先折向折线，再沿折线方向收束进侧边栏
      cpx = round1(clamp(foldX + (tx - foldX) * 0.28, -40, vw + 40))
      cpy = round1(clamp(foldY + (ty - foldY) * 0.28, -40, vh + 40))
    } else {
      cpx = round1(clamp(x + dx * (0.3 + rnd() * 0.14) + nx * swirl + (rnd() - 0.5) * 12, -40, vw + 40))
      cpy = round1(clamp(y + dy * (0.3 + rnd() * 0.14) + ny * swirl - puff, -40, vh + 40))
    }

    const startX = reverse ? tx : x
    const startY = reverse ? ty : y
    const endX = reverse ? x : tx
    const endY = reverse ? y : ty
    const path = `M ${round1(startX)} ${round1(startY)} Q ${cpx} ${cpy} ${round1(endX)} ${round1(endY)}`

    const tr = rnd()
    const tone = anim === 'smoke' ? (tr < 0.2 ? 2 : tr < 0.55 ? 1 : 0) : (tr < 0.075 ? 3 : tr < 0.34 ? 2 : tr < 0.62 ? 1 : 0)
    let sizeVal = tone === 3 ? 1.6 + rnd() * 1.8 : 1.8 + rnd() * 3 + (kind === 'border' && rnd() < 0.1 ? 2.4 : 0)
    if (anim === 'smoke') sizeVal *= 1.75
    if (anim === 'pixel') sizeVal = 1.4 + rnd() * 3.6 * (points[i]?.cols || 12) / 22
    if (anim === 'data') sizeVal = 0.9 + rnd() * 2.2
    if (anim === 'hologram') sizeVal = 1.2 + rnd() * 2.2
    sizeVal *= sizeScale

    // 4) 样式专属时序
    let styleDelay = delay
    let styleDuration = duration
    if (anim === 'pixel') {
      const pt = points[i]
      const rowN = pt ? pt.row / Math.max(1, pt.rows - 1) : rnd()
      const colN = pt ? pt.col / Math.max(1, pt.cols - 1) : rnd()
      const edgeFirst = Math.min(rowN, 1 - rowN, colN, 1 - colN)
      // 消散：边缘先脱落；聚合：边缘最后归位（从中心向外拼回）
      const ord = reverse ? 1 - edgeFirst : edgeFirst
      styleDelay = Math.round(ord * totalMs * 0.26 + rnd() * 20)
      styleDuration = Math.max(120, Math.round(totalMs * (0.74 + 0.2 * edgeFirst)))
    } else if (anim === 'data') {
      styleDelay = Math.round(rnd() * 26)
      styleDuration = clamp(Math.round(totalMs * (0.82 + 0.18 * edge) - rnd() * 14), minDur, totalMs - 16)
    } else if (anim === 'hologram') {
      // 全息回收：从底部开始逐层“关闭投影”；反向自下而上重新投射
      const fromBottom = 1 - (y - p.top) / Math.max(1, p.height)
      styleDelay = Math.round((reverse ? 1 - fromBottom : fromBottom) * totalMs * 0.28 + rnd() * 14)
      styleDuration = Math.max(120, Math.round(totalMs * 0.66 - rnd() * 20))
    } else if (anim === 'fold') {
      // 折叠：外缘先动；展开：外缘最后展开
      const ord = reverse ? foldNorm : 1 - foldNorm
      styleDelay = Math.round(ord * totalMs * 0.18 + rnd() * 14)
      styleDuration = clamp(Math.round(totalMs * (0.84 + 0.12 * foldNorm) - rnd() * 10), minDur, totalMs - 12)
    } else if (anim === 'beam') {
      styleDelay = Math.round(rnd() * 30)
      styleDuration = clamp(Math.round(totalMs * (0.86 + 0.12 * edge) - rnd() * 10), minDur, totalMs - 12)
    } else if (anim === 'smoke') {
      // 烟雾：先原地雾化翻滚，再被气流牵引吸入（中段开始加速收束）
      styleDelay = Math.round(rnd() * 28 + edge * 14)
      styleDuration = clamp(Math.round(totalMs * (0.9 + 0.1 * edge) - rnd() * 10), minDur, totalMs - 12)
    }
    if (styleDelay + styleDuration > totalMs) styleDuration = Math.max(80, totalMs - styleDelay)

    const item = {
      id: `${key}-${reverse ? 'in' : 'out'}-${i}-${Math.round(x * 10)}-${Math.round(y * 10)}`,
      kind,
      tone,
      style: anim,
      x: round1(x),
      y: round1(y),
      ex: round1(tx),
      ey: round1(ty),
      dx: round1(tx - x),
      dy: round1(ty - y),
      cx: cpx,
      cy: cpy,
      path,
      size: round1(Math.max(0.5, sizeVal)),
      delay: styleDelay,
      duration: styleDuration,
      opacity: round1(0.44 + rnd() * 0.48),
      trail: tone === 3 || rnd() < 0.06,
      edge: round1(edge),
      phase: round1(rnd() * 6.28),
      rotSpd: (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.4),
    }
    if (anim === 'data') {
      item.rot = Math.round(rnd() * 360)
      item.glyph = rnd() < 0.28
      item.glyphChar = ['0', '1', '<', '>', '{', '}', '[', ']', '/', '#'][Math.floor(rnd() * 10)]
      // 碎片保留原位结构形态：边框长条 / 文字短横 / 按钮块 / 图标小块
      let fragKind = 'text'
      if (kind === 'border') fragKind = 'edge'
      else if (kind === 'structure') fragKind = (key === 'sat' || key === 'tm') ? (rnd() < 0.4 ? 'button' : 'text') : (rnd() < 0.25 ? 'button' : 'text')
      else fragKind = rnd() < 0.45 ? 'icon' : 'text'
      item.fragKind = fragKind
      if (fragKind === 'edge') { item.fragW = 18 + rnd() * 30; item.fragH = 1.4 + rnd() * 1.2 }
      else if (fragKind === 'button') { item.fragW = 10 + rnd() * 14; item.fragH = 7 + rnd() * 7 }
      else if (fragKind === 'icon') { item.fragW = 6 + rnd() * 6; item.fragH = 6 + rnd() * 6 }
      else { item.fragW = 6 + rnd() * 14; item.fragH = 1.6 + rnd() * 1.8 }
      item.driftX = round1((rnd() - 0.5) * 16)
      item.driftY = round1((rnd() - 0.5) * 12)
      item.rotSpd = (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.6)
      item.trailLen = round1(6 + rnd() * 12)
      const glyphPool = ['0', '1', '<', '>', '{', '}', '[', ']', '/', '#', '=', '+', '*', '$', '%']
      item.glyphStr = glyphPool[Math.floor(rnd() * glyphPool.length)] + glyphPool[Math.floor(rnd() * glyphPool.length)]
    } else if (anim === 'pixel') {
      item.rot = Math.round(rnd() * 360)
      const gridStep = p.width / Math.max(1, points[i]?.cols || 12)
      item.pixSize = round1(Math.max(2.2, clamp(gridStep * 0.8, 3, 14) * (0.82 + rnd() * 0.36) * sizeScale))
      item.col = points[i]?.col || 0
      item.row = points[i]?.row || 0
      item.rotSpd = (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 4)
    } else if (anim === 'fold') {
      item.foldX = round1(foldX)
      item.foldY = round1(foldY)
      item.foldAxis = foldAxis
      item.foldNorm = round1(foldNorm)
      item.coreX = round1(cx)
      item.coreY = round1(cy)
    } else if (anim === 'beam') {
      item.beamX = round1(cx)
      item.beamY = round1(cy)
      item.rotSpd = (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 1.4)
    } else if (anim === 'hologram') {
      item.holo = true
      item.holoY = round1((y - p.top) / Math.max(1, p.height))
      item.rotSpd = (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.2)
      const hk = rnd()
      item.holoKind = hk < 0.6 ? 0 : hk < 0.84 ? 1 : 2
      item.holoGlyph = ['0', '1', '#', '/', '<', '>', ':', ';', '{', '}'][Math.floor(rnd() * 10)]
    } else if (anim === 'smoke') {
      item.puffScale = round1(0.8 + rnd() * 0.9)
      item.rotSpd = (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.8)
      item.rollAmp = round1(5 + rnd() * 16)
      item.turbSeed = round1(rnd() * 6.28)
    }
    out.push(item)
  }
  return out
}

/** 主题坞 ↔ 主题矩阵光粒子转化：两端均贴合各自面板轮廓与内部骨架 */
export function buildTransformParticles({
  fromRect,
  toRect,
  count = FLOAT_MORPH_PARTICLES,
  seed = 3,
} = {}) {
  if (!validRect(fromRect) || !validRect(toRect)) return []
  const f = normRect(fromRect)
  const t = normRect(toRect)
  const n = clamp(Math.round(Number(count) || FLOAT_MORPH_PARTICLES), 1, FLOAT_PARTICLE_MAX)
  const rnd = createRng(seed)
  const fromPoints = shapePoints(f, 'sat', n, rnd)
  const toPoints = shapePoints(t, 'menu', n, rnd)
  const out = []
  for (let i = 0; i < n; i++) {
    const { x: sx, y: sy } = fromPoints[i]
    const { x: tx, y: ty } = toPoints[Math.floor(rnd() * n)]
    const dx = tx - sx
    const dy = ty - sy
    const len = Math.max(20, Math.hypot(dx, dy))
    const nx = -dy / len
    const ny = dx / len
    const swirl = (rnd() - 0.5) * Math.min(100, len * 0.28)
    const cpx = sx + dx * (0.34 + rnd() * 0.1) + nx * swirl
    const cpy = sy + dy * (0.34 + rnd() * 0.1) + ny * swirl - (6 + rnd() * 18)
    const tr = rnd()
    const tone = tr < 0.09 ? 3 : tr < 0.36 ? 2 : tr < 0.64 ? 1 : 0
    const delay = Math.round(rnd() * 30)
    const duration = clamp(Math.round(740 - rnd() * 50), 640, FLOAT_SLIP_MS - delay)
    out.push({
      id: `morph-${i}-${Math.round(sx)}-${Math.round(sy)}`,
      tone,
      x: round1(sx),
      y: round1(sy),
      ex: round1(tx),
      ey: round1(ty),
      dx: round1(tx - sx),
      dy: round1(ty - sy),
      cx: round1(cpx),
      cy: round1(cpy),
      path: `M ${round1(sx)} ${round1(sy)} Q ${round1(cpx)} ${round1(cpy)} ${round1(tx)} ${round1(ty)}`,
      size: round1(tone === 3 ? 1.6 + rnd() * 1.6 : 1.8 + rnd() * 3),
      delay,
      duration,
      opacity: round1(0.42 + rnd() * 0.5),
      trail: tone === 3 || rnd() < 0.06,
    })
  }
  return out
}

/** 将粒子模型转换为 Vue 内联样式（CSS offset-path + 关键帧驱动，transform/opacity 合成） */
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
