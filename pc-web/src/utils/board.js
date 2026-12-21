/**
 * 画板（类 ProcessOn 多功能绘图）
 *
 * 画板数据以 JSON 存放在 Markdown 的 ```aicast-board 代码块中，随文档一起保存：
 *   {
 *     v: 1, type: 'mind' | 'flow',
 *     nodes: [{ id, label, kind, x?, y?, w?, h?, fill?, stroke?, textColor?, fontSize? }],
 *     edges: [{ from, to, label?, color?, dashed?, routing?, arrowStart?, arrowEnd? }]
 *   }
 * 旧版数据（无 x/y/w/h、仅有 root/node/start/step/decision/end 等 kind）完全兼容：
 * 缺坐标时自动树形布局，打开编辑器后会把布局坐标写回，后续可按自由画布拖拽编辑。
 * 这里只做纯计算：布局、SVG 渲染、结构操作、解析与序列化，不依赖框架。
 */

export const BOARD_LANG = 'aicast-board'
export const BOARD_TYPES = [
  { id: 'mind', label: '脑图' },
  { id: 'flow', label: '流程图' },
]
export const FLOW_KINDS = [
  { id: 'start', label: '开始 / 结束' },
  { id: 'step', label: '步骤' },
  { id: 'decision', label: '判断' },
]

/** 节点配色（按层级循环） */
const PALETTE = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444']

const FONT = 14
const LINE = 20
const PAD_X = 16
const PAD_Y = 10
const GAP = 56
const ROW_GAP = 14
const MAX_UNITS = 12
const MAX_LINES = 4

const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/* ---------- 图形定义（编辑器侧边栏 / 新增默认尺寸） ---------- */

export const BOARD_SHAPE_GROUPS = [
  {
    group: '基础图形',
    items: [
      { id: 'rect', label: '矩形', w: 130, h: 64 },
      { id: 'round', label: '圆角矩形', w: 130, h: 64 },
      { id: 'ellipse', label: '椭圆', w: 130, h: 72 },
      { id: 'circle', label: '圆形', w: 88, h: 88 },
      { id: 'diamond', label: '菱形', w: 128, h: 86 },
      { id: 'parallelogram', label: '平行四边形', w: 136, h: 64 },
      { id: 'trapezoid', label: '梯形', w: 136, h: 64 },
      { id: 'hexagon', label: '六边形', w: 136, h: 64 },
      { id: 'triangle', label: '三角形', w: 112, h: 88 },
      { id: 'frame', label: '容器框', w: 280, h: 176 },
    ],
  },
  {
    group: '流程图',
    items: [
      { id: 'start', label: '开始 / 结束', w: 132, h: 48 },
      { id: 'step', label: '流程', w: 130, h: 60 },
      { id: 'decision', label: '判断', w: 128, h: 86 },
      { id: 'data', label: '数据', w: 136, h: 64 },
      { id: 'document', label: '文档', w: 130, h: 78 },
      { id: 'cylinder', label: '数据库', w: 100, h: 104 },
      { id: 'note', label: '便签', w: 140, h: 90 },
    ],
  },
  {
    group: '文本标注',
    items: [
      { id: 'text', label: '文本', w: 150, h: 40 },
    ],
  },
]

/** 规范形状类型：把旧 kind 映射到新图形 id */
export function shapeKindOf(nodeOrKind) {
  const raw = typeof nodeOrKind === 'string' ? nodeOrKind : nodeOrKind?.kind
  const k = String(raw || 'rect').toLowerCase()
  const alias = {
    node: 'round',
    root: 'root',
    step: 'rect',
    decision: 'diamond',
    pill: 'start',
    end: 'start',
    start: 'start',
    data: 'parallelogram',
    rect: 'rect',
    round: 'round',
    ellipse: 'ellipse',
    circle: 'circle',
    diamond: 'diamond',
    parallelogram: 'parallelogram',
    trapezoid: 'trapezoid',
    hexagon: 'hexagon',
    triangle: 'triangle',
    document: 'document',
    cylinder: 'cylinder',
    frame: 'frame',
    note: 'note',
    text: 'text',
  }
  return alias[k] || 'rect'
}

const SHAPE_META = {}
for (const group of BOARD_SHAPE_GROUPS) {
  for (const item of group.items) SHAPE_META[item.id] = item
}
SHAPE_META.root = { id: 'root', label: '主题', w: 140, h: 52 }
SHAPE_META.node = { id: 'round', label: '分支', w: 130, h: 56 }
SHAPE_META.step = { id: 'rect', label: '流程', w: 130, h: 60 }
SHAPE_META.end = { id: 'start', label: '结束', w: 132, h: 48 }

export function getShapeMeta(kind) {
  return SHAPE_META[shapeKindOf(kind)] || SHAPE_META.rect
}

/** 编辑器内 SVG 特殊图形（0..100 归一化路径）；CSS 盒模型图形返回空串 */
export function shapeEditorPath(nodeOrKind) {
  const shape = shapeKindOf(nodeOrKind)
  switch (shape) {
    case 'diamond':
      return 'M50 1 L99 50 L50 99 L1 50 Z'
    case 'parallelogram':
      return 'M18 2 L99 2 L82 98 L1 98 Z'
    case 'trapezoid':
      return 'M18 2 L82 2 L99 98 L1 98 Z'
    case 'hexagon':
      return 'M24 2 L76 2 L99 50 L76 98 L24 98 L1 50 Z'
    case 'triangle':
      return 'M50 2 L98 98 L2 98 Z'
    case 'document':
      return 'M2 2 H98 V84 C84 98 70 78 50 90 C30 102 16 82 2 92 Z'
    case 'cylinder':
      return 'M2 14 C2 0 98 0 98 14 L98 86 C98 100 2 100 2 86 Z M2 14 C2 28 98 28 98 14'
    default:
      return ''
  }
}

/* ---------- 颜色与样式 ---------- */

const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/i

function safeColor(value) {
  if (typeof value !== 'string') return undefined
  const v = value.trim()
  if (!v || v.length > 40 || !COLOR_RE.test(v)) return undefined
  return v
}

/** 节点实际生效样式（预览导出与编辑器共用，保证外观一致） */
export function resolveNodeStyle(node, opts = {}) {
  const shape = shapeKindOf(node)
  const depth = Number.isFinite(Number(opts.depth)) ? Math.max(0, Number(opts.depth)) : 0
  const color = PALETTE[depth % PALETTE.length]
  const isSolid = shape === 'root' || shape === 'start' || node?.kind === 'root' || node?.kind === 'start' || node?.kind === 'end' || node?.kind === 'pill'
  const isText = shape === 'text'
  const isFrame = shape === 'frame'
  const isNote = shape === 'note'
  const fill = safeColor(node?.fill) || (isText
    ? 'transparent'
    : isSolid
      ? color
      : isFrame
        ? '#f8fafc'
        : isNote
          ? '#fef9c3'
          : '#ffffff')
  const stroke = safeColor(node?.stroke) || (isText
    ? 'transparent'
    : isSolid
      ? color
      : isNote
        ? '#eab308'
        : isFrame
          ? '#94a3b8'
          : color)
  const textColor = safeColor(node?.textColor) || (isSolid ? '#ffffff' : '#1e293b')
  const fontSize = Number.isFinite(Number(node?.fontSize))
    ? Math.min(96, Math.max(8, Math.round(Number(node.fontSize))))
    : FONT
  return { shape, fill, stroke, textColor, fontSize, fontWeight: isSolid || node?.kind === 'root' ? 600 : 500 }
}

/* ---------- 创建 / 规范化 / 解析序列化 ---------- */

export function createBoard(type = 'mind', title = '中心主题') {
  const root = { id: newId(), label: title, kind: type === 'flow' ? 'start' : 'root' }
  const nodes = [root]
  const edges = []
  const labels = type === 'flow' ? ['处理步骤', '判断', '结束'] : ['分支一', '分支二', '分支三']
  labels.forEach((label, index) => {
    const node = { id: newId(), label, kind: type === 'flow' ? (index === 2 ? 'end' : index === 1 ? 'decision' : 'step') : 'node' }
    nodes.push(node)
    edges.push({ from: root.id, to: node.id })
  })
  return { v: 1, type: type === 'flow' ? 'flow' : 'mind', nodes, edges }
}

/** 宽松解析：补齐缺省字段、丢弃悬空连线、保留坐标与样式 */
export function normalizeBoard(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.nodes)) return null
  const nodes = []
  const seen = new Set()
  for (const raw of input.nodes) {
    if (!raw || typeof raw !== 'object') continue
    const id = String(raw.id || newId())
    if (seen.has(id)) continue
    seen.add(id)
    const node = {
      id,
      label: String(raw.label ?? '').slice(0, 500),
      kind: String(raw.kind || 'node').slice(0, 32),
    }
    for (const k of ['x', 'y', 'w', 'h']) {
      const n = Number(raw[k])
      if (Number.isFinite(n)) node[k] = Math.round(n * 100) / 100
    }
    const fill = safeColor(raw.fill)
    const stroke = safeColor(raw.stroke)
    const textColor = safeColor(raw.textColor)
    if (fill) node.fill = fill
    if (stroke) node.stroke = stroke
    if (textColor) node.textColor = textColor
    if (Number.isFinite(Number(raw.fontSize))) {
      node.fontSize = Math.min(96, Math.max(8, Math.round(Number(raw.fontSize))))
    }
    nodes.push(node)
  }
  if (!nodes.length) return null
  const edges = []
  const edgeSeen = new Set()
  for (const raw of Array.isArray(input.edges) ? input.edges : []) {
    if (!raw || !seen.has(String(raw.from)) || !seen.has(String(raw.to))) continue
    const key = `${raw.from}>${raw.to}`
    if (edgeSeen.has(key) || String(raw.from) === String(raw.to)) continue
    edgeSeen.add(key)
    const edge = {
      from: String(raw.from),
      to: String(raw.to),
      label: String(raw.label ?? '').slice(0, 120),
    }
    const color = safeColor(raw.color)
    if (color) edge.color = color
    if (raw.dashed === true) edge.dashed = true
    if (raw.arrowStart === true) edge.arrowStart = true
    if (raw.arrowEnd === false) edge.arrowEnd = false
    if (['straight', 'elbow', 'curve'].includes(raw.routing)) edge.routing = raw.routing
    edges.push(edge)
  }
  return { v: 1, type: input.type === 'flow' ? 'flow' : 'mind', nodes, edges }
}

export function parseBoard(text) {
  try {
    return normalizeBoard(JSON.parse(String(text || '')))
  } catch (_) {
    return null
  }
}

export function serializeBoard(board) {
  const data = normalizeBoard(board)
  return data ? JSON.stringify(data) : ''
}

/** 单行 JSON → Markdown 代码块 */
export function boardToMarkdown(board) {
  const json = serializeBoard(board)
  return json ? `\`\`\`${BOARD_LANG}\n${json}\n\`\`\`` : ''
}

/* ---------- 文本换行与尺寸 ---------- */

function charUnits(ch) {
  return ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56
}
function wrapLabelByUnits(label, maxUnits, maxLines) {
  const text = String(label || '').replace(/\s+/g, ' ').trim() || ' '
  const lines = []
  let current = ''
  let units = 0
  for (const ch of text) {
    const u = charUnits(ch)
    if (units + u > maxUnits && current) {
      lines.push(current)
      current = ''
      units = 0
      if (lines.length === maxLines) break
    }
    current += ch
    units += u
  }
  if (lines.length < maxLines && current) lines.push(current)
  if (lines.length === maxLines) {
    const rest = text.slice(lines.join('').length).trim()
    if (rest) lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`
  }
  return lines.length ? lines : [' ']
}
function wrapLabel(label) {
  return wrapLabelByUnits(label, MAX_UNITS, MAX_LINES)
}
function textWidth(line) {
  let w = 0
  for (const ch of line) w += charUnits(ch) * FONT
  return w
}
function wrapForNode(node, fontSize = FONT) {
  const w = Number.isFinite(Number(node.w)) ? Number(node.w) : 0
  if (w > 40) {
    const units = Math.max(3, Math.floor((w - 20) / fontSize))
    return wrapLabelByUnits(node.label, units, 6)
  }
  return wrapLabel(node.label)
}
function measure(node) {
  const shape = shapeKindOf(node)
  const lines = wrapLabel(node.label)
  const isDiamond = shape === 'diamond'
  const isText = shape === 'text'
  const isCircle = shape === 'circle' || shape === 'ellipse' || shape === 'cylinder'
  const minW = isDiamond ? 112 : isText ? 48 : isCircle ? 84 : 76
  const minH = isDiamond ? 64 : isText ? 28 : shape === 'start' ? 40 : shape === 'cylinder' ? 88 : 40
  const w = Math.max(minW, Math.ceil(Math.max(...lines.map(textWidth)) + (isText ? 12 : PAD_X * 2)))
  const h = Math.max(minH, lines.length * LINE + (isText ? 12 : PAD_Y * 2) + (isDiamond ? 14 : 0))
  return { lines, w, h }
}

/* ---------- 自动布局与坐标解析 ---------- */

function childrenMap(board) {
  const map = new Map()
  for (const edge of board.edges) {
    if (!map.has(edge.from)) map.set(edge.from, [])
    map.get(edge.from).push(edge.to)
  }
  return map
}

function parentsOf(board) {
  const parents = new Set()
  for (const edge of board.edges) parents.add(edge.to)
  return parents
}

export function layoutBoard(board) {
  const data = normalizeBoard(board)
  if (!data) return { nodes: [], edges: [], width: 0, height: 0 }
  const byId = new Map(data.nodes.map((n) => [n.id, n]))
  const explicit = data.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))

  if (explicit) {
    const metrics = new Map()
    const nodes = data.nodes.map((n) => {
      const m = measure(n)
      const w = Number.isFinite(n.w) && n.w > 0 ? Math.max(24, n.w) : m.w
      const h = Number.isFinite(n.h) && n.h > 0 ? Math.max(20, n.h) : m.h
      const lines = wrapForNode(n, Number.isFinite(n.fontSize) ? n.fontSize : FONT)
      const out = { ...n, x: n.x, y: n.y, w, h, lines, depth: depthOf(n.id, data) }
      metrics.set(n.id, out)
      return out
    })
    const minX = Math.min(...nodes.map((n) => n.x))
    const minY = Math.min(...nodes.map((n) => n.y))
    const dx = 24 - minX
    const dy = 24 - minY
    for (const n of nodes) {
      n.x = Math.round(n.x + dx)
      n.y = Math.round(n.y + dy)
    }
    const width = Math.ceil(Math.max(...nodes.map((n) => n.x + n.w)) + 24)
    const height = Math.ceil(Math.max(...nodes.map((n) => n.y + n.h)) + 24)
    return { nodes, edges: data.edges, type: data.type, width, height, explicit: true }
  }

  const kids = childrenMap(data)
  const withParent = parentsOf(data)
  const roots = data.nodes.filter((n) => !withParent.has(n.id))
  const metrics = new Map()
  for (const n of data.nodes) metrics.set(n.id, measure(n))

  // 环路保护：深度超过节点数即视为成环，停止向下
  let budget = data.nodes.length * 2 + 10
  const place = (id, major, minor) => {
    const m = metrics.get(id)
    const sorted = budget > 0 ? (kids.get(id) || []).slice() : []
    if (!sorted.length) {
      if (data.type === 'flow') Object.assign(byId.get(id), { x: minor, y: major, w: m.w, h: m.h })
      else Object.assign(byId.get(id), { x: major, y: minor, w: m.w, h: m.h })
      return (data.type === 'flow' ? m.w : m.h) + ROW_GAP
    }
    let used = 0
    for (const childId of sorted) {
      budget -= 1
      used += place(childId, data.type === 'flow' ? major + m.h + GAP : major + m.w + GAP, minor + used)
    }
    const own = (data.type === 'flow' ? m.w : m.h) + ROW_GAP
    const offset = Math.max(own, used) / 2
    if (data.type === 'flow') Object.assign(byId.get(id), { x: minor + offset - m.w / 2, y: major, w: m.w, h: m.h })
    else Object.assign(byId.get(id), { x: major, y: minor + offset - m.h / 2, w: m.w, h: m.h })
    return Math.max(own, used)
  }

  let cursor = 0
  for (const root of roots) cursor += place(root.id, 0, cursor)

  const nodes = data.nodes.map((n) => ({
    ...metrics.get(n.id),
    ...byId.get(n.id),
    lines: metrics.get(n.id).lines,
    depth: depthOf(n.id, data),
  }))
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  for (const n of nodes) {
    n.x = Math.round(n.x - minX + 24)
    n.y = Math.round(n.y - minY + 24)
  }
  const width = Math.ceil(Math.max(...nodes.map((n) => n.x + n.w)) + 24)
  const height = Math.ceil(Math.max(...nodes.map((n) => n.y + n.h)) + 24)
  return { nodes, edges: data.edges, type: data.type, width, height, explicit: false }
}

function depthOf(id, board) {
  const parent = new Map()
  for (const edge of board.edges) {
    if (!parent.has(edge.to)) parent.set(edge.to, edge.from)
  }
  let depth = 0
  let cur = id
  while (parent.has(cur) && depth < board.nodes.length) {
    cur = parent.get(cur)
    depth += 1
  }
  return depth
}

/* ---------- 连线几何 ---------- */

/** 计算一条连线两端节点边框锚点与路径 */
export function edgeGeometry(from, to, routing = 'curve') {
  const fcx = from.x + from.w / 2
  const fcy = from.y + from.h / 2
  const tcx = to.x + to.w / 2
  const tcy = to.y + to.h / 2
  const dx = tcx - fcx
  const dy = tcy - fcy
  let x1; let y1; let x2; let y2
  if (Math.abs(dx) >= Math.abs(dy)) {
    const sameRow = Math.abs(dy) < (from.h + to.h) / 2
    if (dx >= 0) { x1 = from.x + from.w; x2 = to.x } else { x1 = from.x; x2 = to.x + to.w }
    y1 = sameRow ? fcy : fcy
    y2 = sameRow ? tcy : tcy
  } else {
    if (dy >= 0) { y1 = from.y + from.h; y2 = to.y } else { y1 = from.y; y2 = to.y + to.h }
    x1 = fcx
    x2 = tcx
  }
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  let d
  if (routing === 'straight') {
    d = `M${x1} ${y1} L${x2} ${y2}`
  } else if (routing === 'elbow') {
    if (Math.abs(dx) >= Math.abs(dy)) {
      const midX = (x1 + x2) / 2
      d = `M${x1} ${y1} L${midX} ${y1} L${midX} ${y2} L${x2} ${y2}`
    } else {
      const midY = (y1 + y2) / 2
      d = `M${x1} ${y1} L${x1} ${midY} L${x2} ${midY} L${x2} ${y2}`
    }
  } else if (Math.abs(dx) >= Math.abs(dy)) {
    const cdx = Math.max(16, Math.abs(x2 - x1) / 2) * (dx >= 0 ? 1 : -1)
    d = `M${x1} ${y1} C${x1 + cdx} ${y1}, ${x2 - cdx} ${y2}, ${x2} ${y2}`
  } else {
    const cdy = Math.max(16, Math.abs(y2 - y1) / 2) * (dy >= 0 ? 1 : -1)
    d = `M${x1} ${y1} C${x1} ${y1 + cdy}, ${x2} ${y2 - cdy}, ${x2} ${y2}`
  }
  return { x1, y1, x2, y2, d, mx, my }
}

/* ---------- SVG 渲染（预览 / 导出 PNG / SVG） ---------- */

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function shapePrimitive(n, style) {
  const { x, y, w, h } = n
  const shape = shapeKindOf(n)
  const common = `fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.5" stroke-linejoin="round"`
  const dash = shape === 'frame' ? ' stroke-dasharray="6 4"' : ''
  const cx = x + w / 2
  const cy = y + h / 2
  switch (shape) {
    case 'diamond': {
      const pts = `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`
      return `<polygon points="${pts}" ${common}></polygon>`
    }
    case 'parallelogram': {
      const indent = Math.min(w * 0.18, h * 0.5)
      const pts = `${x + indent},${y} ${x + w},${y} ${x + w - indent},${y + h} ${x},${y + h}`
      return `<polygon points="${pts}" ${common}></polygon>`
    }
    case 'trapezoid': {
      const indent = Math.min(w * 0.18, h * 0.5)
      const pts = `${x + indent},${y} ${x + w - indent},${y} ${x + w},${y + h} ${x},${y + h}`
      return `<polygon points="${pts}" ${common}></polygon>`
    }
    case 'hexagon': {
      const indent = Math.min(w * 0.22, h * 0.5)
      const pts = `${x + indent},${y} ${x + w - indent},${y} ${x + w},${cy} ${x + w - indent},${y + h} ${x + indent},${y + h} ${x},${cy}`
      return `<polygon points="${pts}" ${common}></polygon>`
    }
    case 'triangle': {
      const pts = `${cx},${y} ${x + w},${y + h} ${x},${y + h}`
      return `<polygon points="${pts}" ${common}></polygon>`
    }
    case 'ellipse':
    case 'circle':
      return `<ellipse cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}" ${common}></ellipse>`
    case 'cylinder': {
      const ry = Math.min(h * 0.15, 14)
      const top = y + ry
      const bottom = y + h - ry
      const d = `M${x} ${top} C${x} ${y - ry * 0.3} ${x + w} ${y - ry * 0.3} ${x + w} ${top} L${x + w} ${bottom} C${x + w} ${y + h + ry * 0.3} ${x} ${y + h + ry * 0.3} ${x} ${bottom} Z`
      return `<path d="${d}" ${common}></path><ellipse cx="${cx}" cy="${top}" rx="${w / 2}" ry="${ry}" fill="none" stroke="${style.stroke}" stroke-width="1.5"></ellipse>`
    }
    case 'document': {
      const d = `M${x} ${y} H${x + w} V${y + h * 0.82} C${x + w * 0.84} ${y + h * 0.98}, ${x + w * 0.7} ${y + h * 0.76}, ${x + w * 0.5} ${y + h * 0.88} C${x + w * 0.3} ${y + h}, ${x + w * 0.16} ${y + h * 0.8}, ${x} ${y + h * 0.9} Z`
      return `<path d="${d}" ${common}></path>`
    }
    case 'text':
      return ''
    default: {
      let rx = 6
      if (shape === 'round') rx = 12
      else if (shape === 'root') rx = 12
      else if (shape === 'start') rx = Math.min(24, h / 2)
      else if (shape === 'frame') rx = 6
      else if (shape === 'note') rx = 6
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${common}${dash}></rect>`
    }
  }
}

/**
 * 生成画板 SVG 字符串（节点与连线全部内联属性，可直接导出为图片）。
 * @param {object} board 画板数据
 * @param {{selectedId?:string, markerId?:string, exactSize?:boolean, scale?:number}} [opts]
 */
export function boardSvg(board, opts = {}) {
  const layout = layoutBoard(board)
  if (!layout.nodes.length) return ''
  const { nodes, edges, type } = layout
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const markerBase = `board-arrow-${opts.markerId || 'a'}`
  const scale = opts.scale || 1
  const sizeAttrs = opts.exactSize
    ? `width="${Math.round(layout.width * scale)}" height="${Math.round(layout.height * scale)}"`
    : 'width="100%" preserveAspectRatio="xMidYMin meet"'
  const edgeColors = new Set(['#94a3b8'])
  for (const e of edges) if (safeColor(e.color)) edgeColors.add(safeColor(e.color))
  const markerIdByColor = new Map()
  let markerIdx = 0
  const markerDefs = []
  for (const color of edgeColors) {
    const id = `${markerBase}-${markerIdx++}`
    markerIdByColor.set(color, id)
    markerDefs.push(
      `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.2 9 5 1 8.8" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></marker>`,
    )
  }
  const out = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" ${sizeAttrs} class="board-svg" role="img" data-board-type="${esc(type)}">`,
    `<defs>${markerDefs.join('')}</defs>`,
    `<rect x="0" y="0" width="${layout.width}" height="${layout.height}" rx="4" fill="#ffffff"></rect>`,
  )

  for (const edge of edges) {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) continue
    const color = safeColor(edge.color) || '#94a3b8'
    const geo = edgeGeometry(from, to, edge.routing || 'curve')
    const markerId = markerIdByColor.get(color) || markerBase
    const dash = edge.dashed ? ' stroke-dasharray="6 4"' : ''
    const startAttr = edge.arrowStart === true ? ` marker-start="url(#${markerId})"` : ''
    const endAttr = edge.arrowEnd === false ? '' : ` marker-end="url(#${markerId})"`
    out.push(`<path d="${geo.d}" fill="none" stroke="${color}" stroke-width="1.6"${dash}${startAttr}${endAttr}></path>`)
    if (edge.label) {
      const w = Math.round(textWidth(edge.label) + 12)
      out.push(
        `<g class="board-edge-label"><rect x="${Math.round(geo.mx - w / 2)}" y="${Math.round(geo.my - 10)}" width="${w}" height="20" rx="6" fill="#f8fafc" stroke="#e2e8f0"></rect>`,
        `<text x="${Math.round(geo.mx)}" y="${Math.round(geo.my + 4.5)}" text-anchor="middle" font-size="11" fill="#64748b">${esc(edge.label)}</text></g>`,
      )
    }
  }

  for (const n of nodes) {
    const style = resolveNodeStyle(n, { depth: n.depth })
    const shape = shapeKindOf(n)
    const selected = opts.selectedId && String(opts.selectedId) === String(n.id)
    out.push(`<g class="board-node${selected ? ' is-selected' : ''}" data-node-id="${esc(n.id)}" data-node-kind="${esc(n.kind)}" data-depth="${n.depth}">`)
    if (selected) {
      out.push(`<rect x="${n.x - 5}" y="${n.y - 5}" width="${n.w + 10}" height="${n.h + 10}" rx="14" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4"></rect>`)
    }
    out.push(shapePrimitive(n, style))
    const lines = n.lines || wrapLabel(n.label)
    const isTextShape = shape === 'text'
    const lineH = Math.max(12, style.fontSize * 1.25 + 2)
    const startX = isTextShape ? n.x + 8 : n.x + n.w / 2
    const anchor = isTextShape ? 'start' : 'middle'
    const startY = isTextShape
      ? n.y + 8 + style.fontSize * 0.85
      : n.y + n.h / 2 - ((lines.length - 1) * lineH) / 2 + style.fontSize * 0.34
    lines.forEach((line, index) => {
      out.push(`<text x="${startX}" y="${startY + index * lineH}" text-anchor="${anchor}" font-size="${style.fontSize}" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif" font-weight="${style.fontWeight}" fill="${style.textColor}">${esc(line)}</text>`)
    })
    out.push('</g>')
  }
  out.push('</svg>')
  return out.join('')
}

/** 导出 SVG 文本 */
export function boardToSvgText(board) {
  return boardSvg(board, { exactSize: true, scale: 1, markerId: 'export' })
}

/** 把画板导出为 PNG Blob（浏览器环境） */
export async function boardToPngBlob(board, scale = 2) {
  const svg = boardSvg(board, { exactSize: true, scale, markerId: 'png' })
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('画板渲染失败'))
      el.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片导出失败'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* ---------- 结构操作（兼容旧接口） ---------- */

export function boardChildren(board, id) {
  return board.edges.filter((e) => String(e.from) === String(id)).map((e) => e.to)
}
export function boardParent(board, id) {
  const hit = board.edges.find((e) => String(e.to) === String(id))
  return hit ? hit.from : null
}
export function boardDescendants(board, id) {
  const out = []
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()
    for (const child of boardChildren(board, cur)) {
      if (!out.includes(child) && String(child) !== String(id)) {
        out.push(child)
        stack.push(child)
      }
    }
  }
  return out
}
/** 添加子节点，返回新节点 id */
export function addBoardNode(board, parentId, label = '新节点', kind) {
  const node = { id: newId(), label, kind: kind || (board.type === 'flow' ? 'step' : 'node') }
  board.nodes.push(node)
  board.edges.push({ from: String(parentId), to: node.id, label: '' })
  return node.id
}
/**
 * 删除节点：只删除该节点本身，它的子节点上移一层挂到它的父节点下（根节点被删时子节点成为新的根）。
 */
export function removeBoardNode(board, id) {
  const key = String(id)
  if (!board.nodes.some((n) => String(n.id) === key)) return null
  const parent = boardParent(board, key)
  const children = boardChildren(board, key)
  board.nodes = board.nodes.filter((n) => String(n.id) !== key)
  board.edges = board.edges.filter((e) => String(e.from) !== key && String(e.to) !== key)
  if (parent) {
    for (const child of children) board.edges.push({ from: String(parent), to: String(child), label: '' })
  }
  return children[0] || parent || board.nodes[0]?.id || null
}
/** 把节点（连同其子树）挂到另一个节点下；目标不能是自己的后代或自身 */
export function reparentBoardNode(board, id, newParentId) {
  const target = String(newParentId)
  if (String(id) === target) return false
  if (!board.nodes.some((n) => String(n.id) === target)) return false
  if (boardDescendants(board, id).map(String).includes(target)) return false
  board.edges = board.edges.filter((e) => String(e.to) !== String(id))
  board.edges.push({ from: target, to: String(id), label: '' })
  return true
}
/** 修改画板类型：脑图根节点与流程图形状相互转换 */
export function setBoardType(board, type) {
  const next = type === 'flow' ? 'flow' : 'mind'
  if (board.type === next) return
  board.type = next
  const roots = board.nodes.filter((n) => !boardParent(board, n.id))
  for (const n of board.nodes) {
    if (next === 'flow') n.kind = roots.includes(n) ? 'start' : n.kind === 'decision' ? 'decision' : 'step'
    else n.kind = roots.includes(n) ? 'root' : 'node'
  }
}

/** 创建空白画板节点（编辑器新增图形使用） */
export function createBoardShape(kind, x = 0, y = 0, label = '') {
  const meta = getShapeMeta(kind)
  return {
    id: newId(),
    kind: String(kind || 'rect'),
    label: label || meta.label || '节点',
    x: Math.round(x),
    y: Math.round(y),
    w: meta.w || 130,
    h: meta.h || 64,
  }
}
