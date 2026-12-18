/**
 * 画板（脑图 / 流程图）
 *
 * 画板数据以 JSON 存放在 Markdown 的 ```aicast-board 代码块中，随文档一起保存：
 *   { v: 1, type: 'mind' | 'flow', nodes: [{ id, label, kind }], edges: [{ from, to, label? }] }
 * 这里只做纯计算：布局、SVG 渲染、解析与序列化，不依赖框架。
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

/** 宽松解析：补齐缺省字段、丢弃悬空连线 */
export function normalizeBoard(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.nodes)) return null
  const nodes = []
  const seen = new Set()
  for (const raw of input.nodes) {
    if (!raw || typeof raw !== 'object') continue
    const id = String(raw.id || newId())
    if (seen.has(id)) continue
    seen.add(id)
    nodes.push({ id, label: String(raw.label ?? '').slice(0, 200), kind: String(raw.kind || 'node') })
  }
  if (!nodes.length) return null
  const edges = []
  const edgeSeen = new Set()
  for (const raw of Array.isArray(input.edges) ? input.edges : []) {
    if (!raw || !seen.has(String(raw.from)) || !seen.has(String(raw.to))) continue
    const key = `${raw.from}>${raw.to}`
    if (edgeSeen.has(key) || String(raw.from) === String(raw.to)) continue
    edgeSeen.add(key)
    edges.push({ from: String(raw.from), to: String(raw.to), label: String(raw.label ?? '').slice(0, 60) })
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

/** ---------- 文本换行与尺寸 ---------- */

function charUnits(ch) {
  return ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56
}
function wrapLabel(label) {
  const text = String(label || '').replace(/\s+/g, ' ').trim() || ' '
  const lines = []
  let current = ''
  let units = 0
  for (const ch of text) {
    const u = charUnits(ch)
    if (units + u > MAX_UNITS && current) {
      lines.push(current)
      current = ''
      units = 0
      if (lines.length === MAX_LINES) break
    }
    current += ch
    units += u
  }
  if (lines.length < MAX_LINES && current) lines.push(current)
  if (lines.length === MAX_LINES) {
    const rest = text.slice(lines.join('').length).trim()
    if (rest) lines[MAX_LINES - 1] = `${lines[MAX_LINES - 1].slice(0, -1)}…`
  }
  return lines.length ? lines : [' ']
}
function textWidth(line) {
  let w = 0
  for (const ch of line) w += charUnits(ch) * FONT
  return w
}
function measure(node) {
  const lines = wrapLabel(node.label)
  const isDiamond = node.kind === 'decision'
  const w = Math.max(isDiamond ? 112 : 76, Math.ceil(Math.max(...lines.map(textWidth)) + PAD_X * 2))
  const h = isDiamond ? Math.max(60, lines.length * LINE + PAD_Y * 2 + 14) : Math.max(40, lines.length * LINE + PAD_Y * 2)
  return { lines, w, h }
}

/** ---------- 自动布局 ---------- */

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

/**
 * 计算每个节点的坐标与尺寸。
 * 脑图：自左向右的树；流程图：自上而下的树。均按子树占位居中对齐。
 */
export function layoutBoard(board) {
  const data = normalizeBoard(board)
  if (!data) return { nodes: [], edges: [], width: 0, height: 0 }
  const byId = new Map(data.nodes.map((n) => [n.id, n]))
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

  // 首次出现的无父节点作为根；多个根依次排列
  let cursor = 0
  for (const root of roots) {
    cursor += place(root.id, 0, cursor)
  }

  const nodes = data.nodes.map((n) => ({ ...metrics.get(n.id), ...byId.get(n.id), depth: depthOf(n.id, data) }))
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  for (const n of nodes) {
    n.x = Math.round(n.x - minX + 24)
    n.y = Math.round(n.y - minY + 24)
  }
  const width = Math.ceil(Math.max(...nodes.map((n) => n.x + n.w)) + 24)
  const height = Math.ceil(Math.max(...nodes.map((n) => n.y + n.h)) + 24)
  return { nodes, edges: data.edges, type: data.type, width, height }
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

/** ---------- SVG 渲染 ---------- */

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]))
}

const shapeOf = (n) => (n.kind === 'decision' ? 'diamond' : n.kind === 'start' || n.kind === 'end' ? 'pill' : n.kind === 'root' ? 'root' : 'rect')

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
  const markerId = `board-arrow-${opts.markerId || 'a'}`
  const scale = opts.scale || 1
  const sizeAttrs = opts.exactSize
    ? `width="${Math.round(layout.width * scale)}" height="${Math.round(layout.height * scale)}"`
    : 'width="100%" preserveAspectRatio="xMidYMin meet"'
  const out = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" ${sizeAttrs} class="board-svg" role="img" data-board-type="${esc(type)}">`,
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.2 9 5 1 8.8" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></marker></defs>`,
    `<rect x="0" y="0" width="${layout.width}" height="${layout.height}" rx="4" fill="#ffffff"></rect>`,
  )

  for (const edge of edges) {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) continue
    let d
    let mx
    let my
    if (type === 'flow') {
      const x1 = from.x + from.w / 2
      const y1 = from.y + from.h
      const x2 = to.x + to.w / 2
      const y2 = to.y
      const dy = Math.max(12, (y2 - y1) / 2)
      d = `M${x1} ${y1} C${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`
      mx = (x1 + x2) / 2
      my = (y1 + y2) / 2
    } else {
      const x1 = from.x + from.w
      const y1 = from.y + from.h / 2
      const x2 = to.x
      const y2 = to.y + to.h / 2
      const dx = Math.max(16, (x2 - x1) / 2)
      d = `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
      mx = (x1 + x2) / 2
      my = (y1 + y2) / 2
    }
    out.push(`<path d="${d}" fill="none" stroke="#94a3b8" stroke-width="1.6" marker-end="url(#${markerId})"></path>`)
    if (edge.label) {
      const w = Math.round(textWidth(edge.label) + 12)
      out.push(
        `<g class="board-edge-label"><rect x="${Math.round(mx - w / 2)}" y="${Math.round(my - 10)}" width="${w}" height="20" rx="6" fill="#f8fafc" stroke="#e2e8f0"></rect>`,
        `<text x="${Math.round(mx)}" y="${Math.round(my + 4.5)}" text-anchor="middle" font-size="11" fill="#64748b">${esc(edge.label)}</text></g>`,
      )
    }
  }

  for (const n of nodes) {
    const color = PALETTE[Math.min(n.depth, PALETTE.length - 1)]
    const shape = shapeOf(n)
    const fill = shape === 'root' ? color : `${color}e6`
    const selected = opts.selectedId && String(opts.selectedId) === String(n.id)
    out.push(`<g class="board-node${selected ? ' is-selected' : ''}" data-node-id="${esc(n.id)}" data-depth="${n.depth}">`)
    if (selected) {
      out.push(`<rect x="${n.x - 5}" y="${n.y - 5}" width="${n.w + 10}" height="${n.h + 10}" rx="14" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4"></rect>`)
    }
    if (shape === 'diamond') {
      const cx = n.x + n.w / 2
      const cy = n.y + n.h / 2
      out.push(`<polygon points="${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}" fill="${fill}" stroke="${color}" stroke-width="1.5"></polygon>`)
    } else {
      out.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${shape === 'pill' ? n.h / 2 : 10}" fill="${fill}" stroke="${color}" stroke-width="1.5"></rect>`)
    }
    const startX = n.x + n.w / 2
    const startY = n.y + n.h / 2 - ((n.lines.length - 1) * LINE) / 2 + 5
    n.lines.forEach((line, index) => {
      out.push(`<text x="${startX}" y="${startY + index * LINE}" text-anchor="middle" font-size="${FONT}" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif" font-weight="${shape === 'root' ? 600 : 500}" fill="#ffffff">${esc(line)}</text>`)
    })
    out.push('</g>')
  }
  out.push('</svg>')
  return out.join('')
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

/** ---------- 结构操作 ---------- */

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
 * @returns {string|null} 建议接下来选中的节点 id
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
