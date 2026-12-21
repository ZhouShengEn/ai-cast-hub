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

/* ---------- 图形定义（编辑器侧边栏 / 新增默认尺寸 / 图形描述） ---------- */

export const BOARD_SHAPE_GROUPS = [
  {
    group: '基础图形',
    items: [
      { id: 'rect', label: '矩形', desc: '基础矩形，常用作文字容器', w: 130, h: 64 },
      { id: 'round', label: '圆角矩形', desc: '圆角矩形，常用于步骤或卡片', w: 130, h: 64 },
      { id: 'ellipse', label: '椭圆', desc: '椭圆，常用于实体或起始节点', w: 130, h: 72 },
      { id: 'circle', label: '圆形', desc: '圆形，常用于连接点或状态', w: 88, h: 88 },
      { id: 'diamond', label: '菱形', desc: '菱形，常用于判断与决策', w: 128, h: 86 },
      { id: 'parallelogram', label: '平行四边形', desc: '平行四边形，常用于输入/输出', w: 136, h: 64 },
      { id: 'trapezoid', label: '梯形', desc: '梯形，常用于手动操作', w: 136, h: 64 },
      { id: 'hexagon', label: '六边形', desc: '六边形，常用于准备或判断', w: 136, h: 64 },
      { id: 'triangle', label: '三角形', desc: '三角形，常用于合并或提取', w: 112, h: 88 },
      { id: 'frame', label: '容器框', desc: '虚线容器框，用于分组与边界', w: 280, h: 176 },
    ],
  },
  {
    group: '流程图',
    items: [
      { id: 'start', label: '开始 / 结束', desc: '流程的起点或终点（终端框）', w: 132, h: 52 },
      { id: 'step', label: '流程', desc: '标准处理步骤 / 操作', w: 130, h: 60 },
      { id: 'decision', label: '判断', desc: '条件判断，可分出多条分支', w: 128, h: 86 },
      { id: 'data', label: '数据', desc: '数据输入 / 输出（平行四边形）', w: 136, h: 64 },
      { id: 'predefined', label: '预定义流程', desc: '预定义流程 / 子程序（双竖线框）', w: 136, h: 64 },
      { id: 'manual_input', label: '手动输入', desc: '手动输入数据（顶部斜边）', w: 136, h: 64 },
      { id: 'manual_op', label: '手动操作', desc: '手动操作步骤（倒梯形）', w: 136, h: 64 },
      { id: 'preparation', label: '准备', desc: '准备步骤（六边形）', w: 136, h: 64 },
      { id: 'document', label: '文档', desc: '文档 / 报告输出', w: 130, h: 78 },
      { id: 'delay', label: '延迟', desc: '延迟 / 等待（D 形）', w: 130, h: 64 },
      { id: 'display', label: '显示', desc: '显示 / 展示（弧边）', w: 136, h: 64 },
      { id: 'cylinder', label: '数据库', desc: '数据库 / 数据存储（圆柱）', w: 100, h: 104 },
      { id: 'internal_storage', label: '内部存储', desc: '内部存储 / 缓存', w: 136, h: 64 },
      { id: 'connector', label: '连接点', desc: '圆形连接点 / 跨页连接', w: 64, h: 64 },
      { id: 'offpage', label: '页外连接点', desc: '页外连接 / 跳转五边形', w: 96, h: 84 },
      { id: 'card', label: '卡片', desc: '卡片 / 打孔卡输入', w: 130, h: 70 },
      { id: 'junction', label: '汇合点', desc: '流程汇合 / 分支节点', w: 64, h: 64 },
      { id: 'or', label: '或节点', desc: '逻辑或（带十字圆）', w: 72, h: 72 },
      { id: 'summing', label: '求和节点', desc: '求和 / 汇合（带叉圆）', w: 72, h: 72 },
      { id: 'sort', label: '排序', desc: '排序（菱形内横线）', w: 128, h: 86 },
      { id: 'merge', label: '合并', desc: '合并（倒三角）', w: 112, h: 84 },
      { id: 'extract', label: '提取', desc: '提取（正三角）', w: 112, h: 84 },
      { id: 'collate', label: '对照', desc: '对照 / 整理（双三角）', w: 130, h: 70 },
      { id: 'loop_limit', label: '循环极限', desc: '循环极限 / 循环边界', w: 84, h: 84 },
      { id: 'parallel', label: '并行模式', desc: '并行处理（双竖条）', w: 130, h: 64 },
      { id: 'punched_tape', label: '纸带', desc: '纸带 / 穿孔纸带输入', w: 136, h: 64 },
    ],
  },
  {
    group: '泳池/泳道',
    items: [
      { id: 'swimlane_pool', label: '泳池', desc: '泳池容器（含标题栏与泳道分隔）', w: 460, h: 280 },
      { id: 'swimlane_v', label: '纵向泳道', desc: '纵向泳道容器', w: 240, h: 320 },
      { id: 'swimlane_h', label: '横向泳道', desc: '横向泳道容器', w: 340, h: 160 },
      { id: 'swimlane_table', label: '泳道表格', desc: '多行多列泳道表格', w: 380, h: 220 },
      { id: 'lane_divider_h', label: '水平分隔线', desc: '泳道水平分隔线', w: 160, h: 18 },
      { id: 'lane_divider_v', label: '垂直分隔线', desc: '泳道垂直分隔线', w: 18, h: 160 },
    ],
  },
  {
    group: '甘特图',
    items: [
      { id: 'gantt', label: '甘特图', desc: '项目进度甘特图（时间轴与任务条）', w: 320, h: 180 },
    ],
  },
  {
    group: '表格',
    items: [
      { id: 'table_2x2', label: '四宫格', desc: '2×2 表格', w: 160, h: 120 },
      { id: 'table_3x3', label: '九宫格', desc: '3×3 表格', w: 180, h: 150 },
      { id: 'table_4x4', label: '十六宫格', desc: '4×4 表格', w: 200, h: 160 },
      { id: 'table_header', label: '带表头表格', desc: '带表头的表格 / 实体', w: 200, h: 150 },
    ],
  },
  {
    group: '文本标注',
    items: [
      { id: 'text', label: '文本', desc: '纯文本标注，双击即可编辑', w: 150, h: 40 },
      { id: 'note', label: '便签', desc: '便签备注（黄色便签）', w: 140, h: 90 },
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
  return alias[k] || k
}

const SHAPE_META = {}
for (const group of BOARD_SHAPE_GROUPS) {
  for (const item of group.items) SHAPE_META[item.id] = item
}
SHAPE_META.root = { id: 'root', label: '主题', desc: '思维导图中心主题', w: 140, h: 52 }
SHAPE_META.node = { id: 'round', label: '分支', desc: '圆角矩形分支', w: 130, h: 56 }
SHAPE_META.step = { id: 'rect', label: '流程', desc: '标准处理步骤', w: 130, h: 60 }
SHAPE_META.end = { id: 'start', label: '结束', desc: '流程终点', w: 132, h: 52 }

export function getShapeMeta(kind) {
  return SHAPE_META[shapeKindOf(kind)] || SHAPE_META.rect
}

/* ---------- 归一化图形路径（0..100 视图，编辑器与图标共用） ---------- */

const CSS_BOX_SHAPES = new Set(['rect', 'round', 'root', 'step', 'start', 'end', 'ellipse', 'circle', 'frame', 'note', 'text'])

const P = (d, fill = 'fill', opacity = 1) => ({ d, fill, opacity })

function diamondPath() { return 'M50 1 L99 50 L50 99 L1 50 Z' }

/** 所有特殊图形（非 CSS 基础盒模型）的归一化路径组；fill: fill | none | accent */
export function shapeEditorPaths(nodeOrKind) {
  const shape = shapeKindOf(nodeOrKind)
  if (CSS_BOX_SHAPES.has(shape)) return []
  switch (shape) {
    case 'diamond': return [P(diamondPath())]
    case 'parallelogram': return [P('M18 2 L99 2 L82 98 L1 98 Z')]
    case 'trapezoid': return [P('M18 2 L82 2 L99 98 L1 98 Z')]
    case 'hexagon':
    case 'preparation': return [P('M24 2 L76 2 L99 50 L76 98 L24 98 L1 50 Z')]
    case 'triangle': return [P('M50 2 L98 98 L2 98 Z')]
    case 'predefined':
      return [P('M8 2 H92 Q98 2 98 8 V92 Q98 98 92 98 H8 Q2 98 2 92 V8 Q2 2 8 2 Z'), P('M15 6 H85 V94 H15 Z', 'none')]
    case 'manual_input': return [P('M2 18 L28 2 L98 2 V98 H2 Z')]
    case 'manual_op': return [P('M18 2 H82 L98 98 H2 Z')]
    case 'delay': return [P('M2 2 H52 C82 2 98 22 98 50 C98 78 82 98 52 98 H2 Z')]
    case 'display': return [P('M2 4 H76 C94 4 94 96 76 96 H2 C16 78 16 22 2 4 Z')]
    case 'document': return [P('M2 2 H98 V84 C84 98 70 78 50 90 C30 102 16 82 2 92 Z')]
    case 'cylinder':
      return [P('M2 14 C2 0 98 0 98 14 L98 86 C98 100 2 100 2 86 Z'), P('M2 14 C2 28 98 28 98 14', 'none')]
    case 'internal_storage':
      return [P('M2 2 H98 V98 H2 Z'), P('M16 2 V98 M16 26 H98', 'none')]
    case 'connector': return [P('M50 2 A48 48 0 1 1 49.9 2 Z')]
    case 'junction': return [P('M50 2 A48 48 0 1 1 49.9 2 Z'), P('M50 20 V80 M20 50 H80', 'none')]
    case 'or': return [P('M50 2 A48 48 0 1 1 49.9 2 Z'), P('M50 8 V92 M8 50 H92', 'none')]
    case 'summing': return [P('M50 2 A48 48 0 1 1 49.9 2 Z'), P('M18 18 L82 82 M82 18 L18 82', 'none')]
    case 'offpage': return [P('M8 2 H92 V64 L50 98 L8 64 Z')]
    case 'card': return [P('M2 2 H78 L98 22 V98 H2 Z'), P('M78 2 V22 H98', 'none')]
    case 'sort': return [P(diamondPath()), P('M2 50 H98', 'none')]
    case 'merge': return [P('M4 2 L50 96 L96 2 Z')]
    case 'extract': return [P('M50 4 L96 96 L4 96 Z')]
    case 'collate': return [P('M2 2 L48 50 L2 98 Z'), P('M98 2 L52 50 L98 98 Z')]
    case 'loop_limit':
      return [P('M50 2 A44 44 0 1 1 49.9 2 Z'), P('M50 46 C50 76 66 90 92 92', 'none')]
    case 'parallel': return [P('M26 4 H40 V96 H26 Z'), P('M60 4 H74 V96 H60 Z')]
    case 'punched_tape': return [P('M2 14 C20 2 34 26 50 14 C66 2 80 26 98 14 V86 C80 98 66 74 50 86 C34 98 20 74 2 86 Z')]
    case 'swimlane_pool':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M24 2 V98 M24 50 H98', 'none')]
    case 'swimlane_v':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M2 20 H98', 'none')]
    case 'swimlane_h':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M24 2 V98', 'none')]
    case 'swimlane_table':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M2 30 H98 M2 60 H98 M34 2 V98 M68 2 V98', 'none')]
    case 'lane_divider_h': return [P('M2 50 H98', 'none')]
    case 'lane_divider_v': return [P('M50 2 V98', 'none')]
    case 'gantt':
      return [
        P('M4 4 H96 Q98 4 98 8 V92 Q98 96 96 96 H4 Q2 96 2 92 V8 Q2 4 4 4 Z'),
        P('M2 22 H98 M22 4 V96 M40 4 V96 M60 4 V96 M80 4 V96', 'none'),
        P('M25 30 H38 V38 H25 Z', 'accent', 0.85),
        P('M30 43 H58 V51 H30 Z', 'accent', 0.65),
        P('M44 56 H78 V64 H44 Z', 'accent', 0.85),
        P('M62 69 H92 V77 H62 Z', 'accent', 0.65),
      ]
    case 'table_2x2':
      return [P('M2 2 H98 V98 H2 Z'), P('M50 2 V98 M2 50 H98', 'none')]
    case 'table_3x3':
      return [P('M2 2 H98 V98 H2 Z'), P('M34 2 V98 M66 2 V98 M2 34 H98 M2 66 H98', 'none')]
    case 'table_4x4':
      return [P('M2 2 H98 V98 H2 Z'), P('M25 2 V98 M50 2 V98 M75 2 V98 M2 25 H98 M2 50 H98 M2 75 H98', 'none')]
    case 'table_header':
      return [
        P('M2 2 H98 V98 H2 Z'),
        P('M2 2 H98 V24 H2 Z', 'accent', 0.18),
        P('M2 24 H98 M34 24 V98 M66 24 V98', 'none'),
      ]
    default: return []
  }
}

/** 兼容旧接口：返回主路径字符串（无特殊路径返回空串） */
export function shapeEditorPath(nodeOrKind) {
  const paths = shapeEditorPaths(nodeOrKind)
  return paths[0]?.d || ''
}

/** 画布图形库 / 悬浮提示用归一化图标路径组（覆盖 CSS 盒模型图形） */
export function shapeIconPaths(nodeOrKind) {
  const shape = shapeKindOf(nodeOrKind)
  const special = shapeEditorPaths(shape)
  if (special.length) return special
  switch (shape) {
    case 'rect':
    case 'step': return [P('M6 8 H94 V92 H6 Z')]
    case 'round':
    case 'root': return [P('M14 8 H86 Q94 8 94 16 V84 Q94 92 86 92 H14 Q6 92 6 84 V16 Q6 8 14 8 Z')]
    case 'ellipse':
    case 'circle': return [P('M4 50 A46 46 0 1 0 96 50 A46 46 0 1 0 4 50 Z')]
    case 'start':
    case 'end': return [P('M24 10 H76 A40 40 0 0 1 76 90 H24 A40 40 0 0 1 24 10 Z')]
    case 'frame': return [P('M8 8 H92 V92 H8 Z')]
    case 'note': return [P('M8 8 H92 V92 H8 Z')]
    case 'text': return [P('M12 20 H88 M50 20 V86', 'none')]
    default: return [P('M6 8 H94 V92 H6 Z')]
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
  const isFrame = shape === 'frame' || shape === 'swimlane_pool' || shape === 'swimlane_v' || shape === 'swimlane_h' || shape === 'swimlane_table'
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
    if (raw.labelOffset && typeof raw.labelOffset === 'object') {
      const lx = Number(raw.labelOffset.x)
      const ly = Number(raw.labelOffset.y)
      if (Number.isFinite(lx) && Number.isFinite(ly)) {
        edge.labelOffset = {
          x: Math.max(-100000, Math.min(100000, Math.round(lx * 100) / 100)),
          y: Math.max(-100000, Math.min(100000, Math.round(ly * 100) / 100)),
        }
      }
    }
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
      // 其余扩展图形（流程图 / 泳道 / 甘特图 / 表格等）使用归一化路径组渲染
      const paths = shapeEditorPaths(shape)
      if (paths.length) {
        const inner = paths.map((p) => {
          const fill = p.fill === 'none' ? 'none' : p.fill === 'accent' ? style.stroke : style.fill
          const opacity = p.opacity < 1 ? ` opacity="${p.opacity}"` : ''
          return `<path d="${p.d}" fill="${fill}"${opacity} stroke="${style.stroke}" stroke-width="1.5" stroke-linejoin="round"${p.fill === 'none' ? ' vector-effect="non-scaling-stroke"' : ''}></path>`
        }).join('')
        return `<g transform="translate(${x} ${y}) scale(${w / 100} ${h / 100})">${inner}</g>`
      }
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
      const off = edge.labelOffset || { x: 0, y: 0 }
      const lx = Math.round(geo.mx + (Number(off.x) || 0))
      const ly = Math.round(geo.my + (Number(off.y) || 0))
      out.push(
        `<g class="board-edge-label"><rect x="${lx - Math.round(w / 2)}" y="${ly - 10}" width="${w}" height="20" rx="6" fill="#f8fafc" stroke="#e2e8f0"></rect>`,
        `<text x="${lx}" y="${ly + 4.5}" text-anchor="middle" font-size="11" fill="#64748b">${esc(edge.label)}</text></g>`,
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

/* ---------- 内置经典画板模板 ---------- */

function createTemplateBuilder(type = 'flow') {
  let seq = 0
  const nodes = []
  const edges = []
  const prefix = `t${type}${Date.now().toString(36).slice(-4)}`
  return {
    add(kind, label, x, y, w, h, extra = {}) {
      const id = `${prefix}_${++seq}`
      nodes.push({ id, kind, label, x, y, w, h, ...extra })
      return id
    },
    link(from, to, label = '', extra = {}) {
      edges.push({ from, to, label, ...extra })
    },
    finish() {
      return normalizeBoard({ v: 1, type, nodes, edges }) || { v: 1, type, nodes, edges }
    },
  }
}

function buildErTemplate() {
  const b = createTemplateBuilder('flow')
  const stu = b.add('rect', '学生', 60, 150, 180, 68, { fill: '#eff6ff', stroke: '#2563eb', textColor: '#1e3a8a', fontSize: 16 })
  const enroll = b.add('diamond', '选课', 330, 138, 140, 92, { fill: '#fff7ed', stroke: '#f59e0b', textColor: '#9a3412' })
  const course = b.add('rect', '课程', 560, 150, 180, 68, { fill: '#ecfdf5', stroke: '#10b981', textColor: '#065f46', fontSize: 16 })
  const name = b.add('ellipse', '姓名', 60, 40, 130, 50, { fill: '#f5f3ff', stroke: '#8b5cf6', textColor: '#5b21b6' })
  const sid = b.add('ellipse', '学号', 220, 40, 130, 50, { fill: '#f5f3ff', stroke: '#8b5cf6', textColor: '#5b21b6' })
  const credit = b.add('ellipse', '学分', 560, 40, 130, 50, { fill: '#f5f3ff', stroke: '#8b5cf6', textColor: '#5b21b6' })
  const teacher = b.add('ellipse', '授课教师', 720, 40, 140, 50, { fill: '#f5f3ff', stroke: '#8b5cf6', textColor: '#5b21b6' })
  const score = b.add('ellipse', '成绩', 330, 330, 140, 54, { fill: '#fef2f2', stroke: '#ef4444', textColor: '#991b1b' })
  b.link(stu, enroll, '1', { routing: 'straight', arrowEnd: false, color: '#64748b' })
  b.link(enroll, course, 'N', { routing: 'straight', arrowEnd: false, color: '#64748b' })
  b.link(sid, stu, '1', { routing: 'straight', arrowEnd: false, color: '#8b5cf6', dashed: true })
  b.link(name, stu, '1', { routing: 'straight', arrowEnd: false, color: '#8b5cf6', dashed: true })
  b.link(credit, course, '1', { routing: 'straight', arrowEnd: false, color: '#8b5cf6', dashed: true })
  b.link(teacher, course, 'N', { routing: 'straight', arrowEnd: false, color: '#8b5cf6', dashed: true })
  b.link(enroll, score, 'M', { routing: 'straight', arrowEnd: false, color: '#ef4444' })
  return b.finish()
}

function buildSwimlaneTemplate() {
  const b = createTemplateBuilder('flow')
  b.add('swimlane_pool', '', 40, 30, 820, 440, { fill: '#f8fafc', stroke: '#94a3b8' })
  b.add('text', '订单处理泳道图', 70, 46, 190, 32, { textColor: '#334155', fontSize: 16 })
  const start = b.add('start', '收到订单', 90, 112, 132, 50, { fill: '#2563eb', stroke: '#1d4ed8' })
  const check = b.add('step', '订单审核', 285, 108, 140, 58, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const decision = b.add('decision', '库存充足？', 485, 94, 144, 88, { fill: '#fef3c7', stroke: '#f59e0b', textColor: '#92400e' })
  const reserve = b.add('step', '锁定库存', 485, 230, 144, 58, { fill: '#dcfce7', stroke: '#16a34a', textColor: '#166534' })
  const ship = b.add('document', '生成发货单', 285, 230, 140, 74, { fill: '#ede9fe', stroke: '#7c3aed', textColor: '#5b21b6' })
  const end = b.add('start', '订单完成', 90, 224, 132, 50, { fill: '#059669', stroke: '#047857' })
  const reject = b.add('step', '缺货通知', 690, 108, 130, 58, { fill: '#fee2e2', stroke: '#ef4444', textColor: '#991b1b' })
  b.link(start, check, '', { routing: 'elbow', color: '#2563eb' })
  b.link(check, decision, '', { routing: 'elbow', color: '#2563eb' })
  b.link(decision, reserve, '是', { routing: 'elbow', color: '#16a34a' })
  b.link(decision, reject, '否', { routing: 'elbow', color: '#ef4444' })
  b.link(reserve, ship, '', { routing: 'elbow', color: '#7c3aed' })
  b.link(ship, end, '', { routing: 'elbow', color: '#059669' })
  b.link(reject, end, '缺货回退', { routing: 'elbow', dashed: true, color: '#ef4444' })
  return b.finish()
}

function buildFlowchartTemplate() {
  const b = createTemplateBuilder('flow')
  const start = b.add('start', '开始', 60, 230, 128, 52, { fill: '#2563eb', stroke: '#1d4ed8' })
  const submit = b.add('step', '提交申请', 250, 224, 144, 62, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const review = b.add('step', '资格审核', 455, 224, 144, 62, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const decision = b.add('decision', '审核通过？', 655, 208, 150, 94, { fill: '#fef3c7', stroke: '#f59e0b', textColor: '#92400e' })
  const supply = b.add('step', '补充资料', 455, 372, 144, 62, { fill: '#fee2e2', stroke: '#ef4444', textColor: '#991b1b' })
  const pay = b.add('step', '缴纳费用', 660, 372, 144, 62, { fill: '#dcfce7', stroke: '#16a34a', textColor: '#166534' })
  const receipt = b.add('document', '开具回执', 865, 216, 144, 78, { fill: '#ede9fe', stroke: '#7c3aed', textColor: '#5b21b6' })
  const end = b.add('start', '结束', 1070, 230, 128, 52, { fill: '#059669', stroke: '#047857' })
  b.link(start, submit, '', { routing: 'elbow', color: '#2563eb' })
  b.link(submit, review, '', { routing: 'elbow', color: '#2563eb' })
  b.link(review, decision, '', { routing: 'elbow', color: '#2563eb' })
  b.link(decision, receipt, '通过', { routing: 'elbow', color: '#16a34a' })
  b.link(decision, supply, '不通过', { routing: 'elbow', color: '#ef4444' })
  b.link(supply, review, '重新提交', { routing: 'elbow', dashed: true, color: '#f59e0b' })
  b.link(decision, pay, '缴费', { routing: 'elbow', color: '#7c3aed' })
  b.link(pay, receipt, '', { routing: 'elbow', color: '#7c3aed' })
  b.link(receipt, end, '', { routing: 'elbow', color: '#059669' })
  return b.finish()
}

function buildFishboneTemplate() {
  const b = createTemplateBuilder('flow')
  const spine = b.add('lane_divider_h', '', 190, 268, 590, 12, { fill: 'transparent', stroke: '#94a3b8' })
  const effect = b.add('round', '问题 / 结果', 830, 224, 180, 96, { fill: '#2563eb', stroke: '#1d4ed8', textColor: '#ffffff', fontSize: 16 })
  b.link(spine, effect, '', { routing: 'straight', color: '#64748b' })
  const boneX = [260, 380, 500, 620]
  const top = [
    ['人员', 130, 76, '#dbeafe', '#2563eb', '#1e3a8a', '培训不足'],
    ['机器', 310, 76, '#ede9fe', '#7c3aed', '#5b21b6', '设备老化'],
    ['材料', 490, 76, '#dcfce7', '#16a34a', '#166534', '来料波动'],
    ['方法', 670, 76, '#fef3c7', '#f59e0b', '#92400e', '工艺缺失'],
  ]
  const bottom = [
    ['环境', 180, 382, '#fee2e2', '#ef4444', '#991b1b', '温湿度变化'],
    ['测量', 360, 382, '#e0f2fe', '#0284c7', '#075985', '校验偏差'],
    ['流程', 540, 382, '#f3e8ff', '#a855f7', '#6b21a8', '审批冗长'],
    ['管理', 720, 382, '#ffedd5', '#ea580c', '#9a3412', '交接不清'],
  ]
  top.forEach(([cat, x, y, fill, stroke, textColor, child], i) => {
    const c = b.add('round', cat, x, y, 130, 54, { fill, stroke, textColor, fontSize: 15 })
    const bone = b.add('connector', '', boneX[i], 262, 20, 20, { fill: 'transparent', stroke: 'transparent' })
    b.link(c, bone, '', { routing: 'straight', arrowEnd: false, color: stroke })
    const childNode = b.add('text', child, x + 10, y - 24, 110, 24, { textColor: '#64748b', fontSize: 11 })
    b.link(childNode, c, '', { routing: 'straight', arrowEnd: false, color: '#cbd5e1', dashed: true })
  })
  bottom.forEach(([cat, x, y, fill, stroke, textColor, child], i) => {
    const c = b.add('round', cat, x, y, 130, 54, { fill, stroke, textColor, fontSize: 15 })
    const bone = b.add('connector', '', boneX[i] + 8, 272, 20, 20, { fill: 'transparent', stroke: 'transparent' })
    b.link(c, bone, '', { routing: 'straight', arrowEnd: false, color: stroke })
    const childNode = b.add('text', child, x + 10, y + 62, 110, 24, { textColor: '#64748b', fontSize: 11 })
    b.link(childNode, c, '', { routing: 'straight', arrowEnd: false, color: '#cbd5e1', dashed: true })
  })
  return b.finish()
}

function buildArchitectureTemplate() {
  const b = createTemplateBuilder('flow')
  const layers = [
    { label: '客户端层', y: 50, h: 96 },
    { label: '接入层', y: 162, h: 84 },
    { label: '应用服务层', y: 262, h: 110 },
    { label: '数据存储层', y: 388, h: 98 },
  ]
  for (const layer of layers) {
    b.add('frame', '', 60, layer.y, 930, layer.h, { fill: '#f8fafc', stroke: '#cbd5e1' })
    b.add('text', layer.label, 76, layer.y + 8, 140, 28, { textColor: '#475569', fontSize: 13 })
  }
  const web = b.add('round', 'Web 浏览器', 160, 78, 160, 52, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const app = b.add('round', '移动 App', 360, 78, 150, 52, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const mini = b.add('round', '小程序', 550, 78, 150, 52, { fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' })
  const gateway = b.add('round', 'API 网关 / Nginx', 350, 178, 210, 52, { fill: '#ede9fe', stroke: '#7c3aed', textColor: '#5b21b6' })
  const userSvc = b.add('round', '用户服务', 140, 290, 150, 54, { fill: '#dcfce7', stroke: '#16a34a', textColor: '#166534' })
  const orderSvc = b.add('round', '订单服务', 320, 290, 150, 54, { fill: '#dcfce7', stroke: '#16a34a', textColor: '#166534' })
  const paySvc = b.add('round', '支付服务', 500, 290, 150, 54, { fill: '#dcfce7', stroke: '#16a34a', textColor: '#166534' })
  const mq = b.add('round', '消息队列 MQ', 700, 290, 170, 54, { fill: '#ffedd5', stroke: '#ea580c', textColor: '#9a3412' })
  const mysql = b.add('cylinder', 'MySQL', 170, 408, 110, 86, { fill: '#fef3c7', stroke: '#d97706', textColor: '#92400e' })
  const redis = b.add('cylinder', 'Redis', 410, 408, 110, 86, { fill: '#ffe4e6', stroke: '#e11d48', textColor: '#9f1239' })
  const oss = b.add('cylinder', '对象存储', 660, 408, 120, 86, { fill: '#ccfbf1', stroke: '#0d9488', textColor: '#115e59' })
  for (const c of [web, app, mini]) b.link(c, gateway, '', { routing: 'elbow', color: '#94a3b8' })
  b.link(gateway, userSvc, '', { routing: 'elbow', color: '#7c3aed' })
  b.link(gateway, orderSvc, '', { routing: 'elbow', color: '#7c3aed' })
  b.link(gateway, paySvc, '', { routing: 'elbow', color: '#7c3aed' })
  b.link(orderSvc, mq, '', { routing: 'elbow', color: '#ea580c' })
  b.link(userSvc, mysql, '', { routing: 'elbow', color: '#d97706' })
  b.link(orderSvc, redis, '', { routing: 'elbow', color: '#e11d48' })
  b.link(paySvc, oss, '', { routing: 'elbow', color: '#0d9488' })
  return b.finish()
}

function buildEnterpriseTemplate() {
  const b = createTemplateBuilder('flow')
  const rows = [
    { label: '业务架构', y: 46, color: '#2563eb', items: ['市场洞察', '产品规划', '销售管理', '客户服务'] },
    { label: '应用架构', y: 156, color: '#7c3aed', items: ['CRM 系统', 'ERP 系统', '供应链平台', '客服中心'] },
    { label: '数据架构', y: 266, color: '#0d9488', items: ['主数据管理', '数据仓库', '指标体系', '数据治理'] },
    { label: '技术架构', y: 376, color: '#ea580c', items: ['云基础设施', '容器平台', 'DevOps', '安全监控'] },
  ]
  const groups = []
  for (const row of rows) {
    b.add('frame', '', 60, row.y, 930, 96, { fill: '#f8fafc', stroke: '#cbd5e1' })
    b.add('text', row.label, 74, row.y + 8, 120, 28, { textColor: '#334155', fontSize: 13 })
    const ids = []
    row.items.forEach((label, idx) => {
      const id = b.add('round', label, 210 + idx * 185, row.y + 34, 160, 48, {
        fill: '#ffffff', stroke: row.color, textColor: '#1e293b',
      })
      ids.push(id)
    })
    groups.push(ids)
  }
  for (let i = 0; i < groups.length - 1; i++) {
    b.link(groups[i][0], groups[i + 1][0], '能力支撑', { routing: 'elbow', color: '#94a3b8' })
    b.link(groups[i][2], groups[i + 1][2], '', { routing: 'elbow', color: '#cbd5e1', dashed: true })
  }
  return b.finish()
}

function buildMindmapTemplate() {
  const b = createTemplateBuilder('mind')
  const root = b.add('root', '中心主题', 430, 272, 180, 70, { fill: '#4f46e5', stroke: '#4338ca', textColor: '#ffffff', fontSize: 18 })
  const branches = [
    { label: '市场调研', x: 120, y: 110, color: '#2563eb', children: ['竞品分析', '用户访谈'] },
    { label: '产品规划', x: 720, y: 110, color: '#16a34a', children: ['需求评审', '版本计划'] },
    { label: '研发交付', x: 120, y: 430, color: '#ea580c', children: ['迭代开发', '质量验收'] },
    { label: '运营增长', x: 720, y: 430, color: '#7c3aed', children: ['内容运营', '渠道推广'] },
    { label: '客户服务', x: 720, y: 272, color: '#e11d48', children: ['售后支持', '满意度回访'] },
  ]
  for (const br of branches) {
    const bNode = b.add('round', br.label, br.x, br.y, 150, 56, { fill: '#ffffff', stroke: br.color, textColor: br.color, fontSize: 15 })
    b.link(root, bNode, '', { routing: 'curve', color: br.color })
    const cy = br.y < 200 ? br.y - 70 : br.y + 86
    br.children.forEach((child, idx) => {
      const cx = br.x + (br.x < 300 ? idx * 165 - 20 : idx * 165 - 115)
      const cNode = b.add('round', child, Math.max(20, cx), cy, 126, 44, { fill: '#f8fafc', stroke: br.color, textColor: '#334155', fontSize: 13 })
      b.link(bNode, cNode, '', { routing: 'curve', color: br.color })
    })
  }
  return b.finish()
}

function buildOrgTemplate() {
  const b = createTemplateBuilder('flow')
  const ceo = b.add('round', '总经理', 430, 56, 170, 60, { fill: '#1d4ed8', stroke: '#1e40af', textColor: '#ffffff', fontSize: 16 })
  const centers = [
    ['技术中心', 140, '#2563eb'],
    ['产品中心', 360, '#7c3aed'],
    ['市场中心', 580, '#16a34a'],
    ['职能中心', 800, '#ea580c'],
  ]
  for (const [label, x, color] of centers) {
    const c = b.add('round', label, x, 190, 150, 54, { fill: '#ffffff', stroke: color, textColor: color })
    b.link(ceo, c, '', { routing: 'elbow', color: '#94a3b8' })
    const sub1 = b.add('round', `${label.slice(0, 2)}一组`, x - 10, 320, 160, 44, { fill: '#f8fafc', stroke: color, textColor: '#334155', fontSize: 12 })
    const sub2 = b.add('round', `${label.slice(0, 2)}二组`, x - 10, 388, 160, 44, { fill: '#f8fafc', stroke: color, textColor: '#334155', fontSize: 12 })
    b.link(c, sub1, '', { routing: 'elbow', color: '#cbd5e1' })
    b.link(c, sub2, '', { routing: 'elbow', color: '#cbd5e1' })
  }
  return b.finish()
}

/** 模板列表（元数据 + 按需生成画板数据，保证每次 id 唯一） */
export const BOARD_TEMPLATES = [
  { id: 'er', name: 'ER 图', icon: '🗂️', desc: '实体-联系模型，包含实体、关系与属性', build: buildErTemplate },
  { id: 'swimlane', name: '泳道图', icon: '🏊', desc: '跨角色流程泳道，展示职责与流转', build: buildSwimlaneTemplate },
  { id: 'flowchart', name: '流程图', icon: '🔀', desc: '经典审批/业务流程图，含判断与回退', build: buildFlowchartTemplate },
  { id: 'fishbone', name: '鱼骨图', icon: '🐟', desc: '因果分析鱼骨图，多维度归因', build: buildFishboneTemplate },
  { id: 'architecture', name: '系统架构图', icon: '🧱', desc: '分层系统架构：客户端/接入/服务/数据', build: buildArchitectureTemplate },
  { id: 'enterprise', name: '企业架构图', icon: '🏢', desc: '业务/应用/数据/技术四层企业架构', build: buildEnterpriseTemplate },
  { id: 'mindmap', name: '思维导图', icon: '🧠', desc: '中心主题与多级分支放射状导图', build: buildMindmapTemplate },
  { id: 'org', name: '组织架构图', icon: '👥', desc: '公司组织层级与部门分组', build: buildOrgTemplate },
]

/** 获取模板画板数据（深拷贝） */
export function getBoardTemplate(id) {
  const tpl = BOARD_TEMPLATES.find((t) => t.id === id) || BOARD_TEMPLATES[0]
  return tpl.build()
}
