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

/** 字体、文字样式、连线样式选项（编辑器与导出共用） */
export const BOARD_FONT_FAMILIES = [
  { id: 'Microsoft YaHei', label: '微软雅黑' },
  { id: 'PingFang SC', label: '苹方' },
  { id: 'SimSun', label: '宋体' },
  { id: 'SimHei', label: '黑体' },
  { id: 'KaiTi', label: '楷体' },
  { id: 'Arial', label: 'Arial' },
  { id: 'Georgia', label: 'Georgia' },
  { id: 'Courier New', label: 'Courier New' },
]
export const BOARD_LINE_STYLES = [
  { id: 'solid', label: '实线', dash: '', hand: false },
  { id: 'dashed', label: '虚线', dash: '6 4', hand: false },
  { id: 'dotted', label: '点线', dash: '1.5 4', hand: false },
  { id: 'dashdot', label: '点划线', dash: '8 4 1.5 4', hand: false },
  { id: 'hand-solid', label: '实线手绘', dash: '', hand: true },
  { id: 'hand-dashed', label: '虚线手绘', dash: '7 5', hand: true },
]
export const BOARD_TEXT_ALIGNS = [
  { id: 'left', label: '左对齐' },
  { id: 'center', label: '居中' },
  { id: 'right', label: '右对齐' },
]
export const BOARD_TEXT_DIRS = [
  { id: 'horizontal', label: '横排' },
  { id: 'vertical', label: '竖排' },
]
export const DEFAULT_BOARD_SETTINGS = {
  bgColor: '#ffffff',
  grid: false,
  crossLine: true,
  watermark: { enabled: false, text: 'AI Cast Hub', density: 3, depth: 0.07 },
}

/** 仅用四周附属文字描述的图形（汇合点 / 集合点 / 对照 / 排序 / 并行模式等不规则图形）：不在图形中间显示默认文字 */
export const DESC_ONLY_KINDS = ['junction', 'or', 'summing', 'connector', 'offpage', 'loop_limit', 'sort', 'collate', 'parallel']

/** 图形库宫格表格 → 真正可编辑表格的行列数（第三项为是否带表头） */
const TABLE_GRID_KINDS = {
  table_2x2: [2, 2, false],
  table_3x3: [3, 3, false],
  table_4x4: [4, 4, false],
  table_header: [3, 3, true],
}
export function tableGridForKind(kind) {
  return TABLE_GRID_KINDS[shapeKindOf(kind)] || null
}
export function isTableKind(kind) {
  return shapeKindOf(kind) === 'table' || !!tableGridForKind(kind)
}

export function isDescOnlyKind(nodeOrKind) {
  return DESC_ONLY_KINDS.includes(shapeKindOf(nodeOrKind))
}
export const COMPOSITE_KINDS = ['image', 'table', 'gantt', 'swimlane_pool', 'swimlane_v', 'swimlane_h', 'swimlane_table', 'chart_bar', 'chart_line', 'chart_pie', 'chart_hbar', 'chart_bubble', 'chart_funnel']
export const CHART_KINDS = ['chart_bar', 'chart_line', 'chart_pie', 'chart_hbar', 'chart_bubble', 'chart_funnel']
export const CHART_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444']

export function isCompositeKind(nodeOrKind) {
  const kind = typeof nodeOrKind === 'string' ? nodeOrKind : nodeOrKind?.kind
  return COMPOSITE_KINDS.includes(shapeKindOf(kind))
}
export function isSwimlaneKind(nodeOrKind) {
  const kind = typeof nodeOrKind === 'string' ? nodeOrKind : nodeOrKind?.kind
  return ['swimlane_pool', 'swimlane_v', 'swimlane_h', 'swimlane_table'].includes(shapeKindOf(kind))
}
export function normalizeBoardSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const wm = src.watermark && typeof src.watermark === 'object' ? src.watermark : {}
  return {
    bgColor: safeColor(src.bgColor) || DEFAULT_BOARD_SETTINGS.bgColor,
    grid: src.grid === true,
    crossLine: src.crossLine === true,
    watermark: {
      enabled: wm.enabled === true,
      text: String(wm.text ?? DEFAULT_BOARD_SETTINGS.watermark.text).slice(0, 60),
      density: Math.min(6, Math.max(1, Math.round(Number(wm.density ?? DEFAULT_BOARD_SETTINGS.watermark.density) || 3))),
      depth: Math.min(0.3, Math.max(0.02, Math.round(Number(wm.depth ?? DEFAULT_BOARD_SETTINGS.watermark.depth) * 100) / 100 || 0.07)),
    },
  }
}
export function edgeLineStyle(edge) {
  let id = edge?.lineStyle
  if (!BOARD_LINE_STYLES.some((l) => l.id === id)) id = edge?.dashed === true ? 'dashed' : 'solid'
  const style = BOARD_LINE_STYLES.find((l) => l.id === id) || BOARD_LINE_STYLES[0]
  return { ...style }
}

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
      { id: 'text', label: '文本', desc: '纯文本标注，双击即可编辑', w: 150, h: 40 },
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
      { id: 'note', label: '便签', desc: '便签备注（黄色折叠便签）', w: 140, h: 100 },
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
      { id: 'swimlane_v', label: '纵向泳道', desc: '纵向泳道容器（含标题带与多条泳道）', w: 460, h: 280 },
      { id: 'swimlane_h', label: '横向泳道', desc: '横向泳道容器（左侧泳道名 + 多行泳道）', w: 340, h: 160 },
      { id: 'swimlane_table', label: '泳道表格', desc: '纵横向双表头的泳道表格', w: 380, h: 220 },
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
    group: '图表',
    items: [
      { id: 'chart_bar', label: '柱状图', desc: '可编辑分类与数值的柱状图', w: 340, h: 230 },
      { id: 'chart_line', label: '折线图', desc: '可编辑分类与数值的折线图', w: 340, h: 230 },
      { id: 'chart_pie', label: '饼图', desc: '可编辑分类与占比的饼图', w: 320, h: 220 },
      { id: 'chart_hbar', label: '条形图', desc: '可编辑分类与数值的横向条形图', w: 340, h: 230 },
      { id: 'chart_bubble', label: '气泡图', desc: '可编辑三列数据的气泡图', w: 340, h: 230 },
      { id: 'chart_funnel', label: '漏斗图', desc: '可编辑阶段与数值的漏斗图', w: 310, h: 240 },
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
SHAPE_META.image = { id: 'image', label: '图片', desc: '插入图片，支持粘贴、缩放、旋转与连线', w: 240, h: 160 }
SHAPE_META.table = { id: 'table', label: '表格', desc: '可增删行列、编辑单元格的表格', w: 320, h: 180 }
SHAPE_META.root = { id: 'root', label: '主题', desc: '思维导图中心主题', w: 140, h: 52 }
SHAPE_META.node = { id: 'round', label: '分支', desc: '圆角矩形分支', w: 130, h: 56 }
SHAPE_META.step = { id: 'rect', label: '流程', desc: '标准处理步骤', w: 130, h: 60 }
SHAPE_META.end = { id: 'start', label: '结束', desc: '流程终点', w: 132, h: 52 }

export function getShapeMeta(kind) {
  return SHAPE_META[shapeKindOf(kind)] || SHAPE_META.rect
}

/* ---------- 归一化图形路径（0..100 视图，编辑器与图标共用） ---------- */

const CSS_BOX_SHAPES = new Set(['rect', 'round', 'root', 'step', 'start', 'end', 'ellipse', 'circle', 'frame', 'text'])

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
    case 'note': return [P('M2 2 H76 L98 24 V98 H2 Z'), P('M76 2 V24 H98', 'none')]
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
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M2 24 H98 M34 24 V98 M66 24 V98', 'none')]
    case 'swimlane_v':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M2 22 H98 M34 22 V98 M66 22 V98', 'none')]
    case 'swimlane_h':
      return [P('M4 2 H96 Q98 2 98 4 V96 Q98 98 96 98 H4 Q2 98 2 96 V4 Q2 2 4 2 Z'), P('M2 22 H98 M2 48 H98 M2 74 H98', 'none')]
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
    case 'image': return [P('M6 12 H94 V88 H6 Z'), P('M14 76 L38 50 L56 68 L72 54 L88 76', 'none'), P('M68 32 A6 6 0 1 1 67.9 32 Z', 'none')]
    case 'table': return [P('M6 12 H94 V88 H6 Z'), P('M6 37 H94 M6 62 H94 M38 12 V88 M68 12 V88', 'none')]
    case 'chart_bar': return [P('M14 84 H92 M14 84 V14', 'none'), P('M26 48 H38 V84 H26 Z'), P('M45 30 H57 V84 H45 Z'), P('M64 60 H76 V84 H64 Z')]
    case 'chart_line': return [P('M14 84 H92 M14 84 V14', 'none'), P('M22 64 L40 44 L58 56 L82 24', 'none')]
    case 'chart_pie': return [P('M50 50 L50 10 A40 40 0 0 1 90 50 Z'), P('M50 50 L90 50 A40 40 0 0 1 28 78 Z', 'none')]
    case 'chart_hbar': return [P('M14 14 V88 H86', 'none'), P('M18 24 H64 V36 H18 Z'), P('M18 44 H80 V56 H18 Z'), P('M18 64 H50 V76 H18 Z')]
    case 'chart_bubble': return [P('M14 84 H90 M14 84 V14', 'none'), P('M32 58 A10 10 0 1 1 31.9 58 Z'), P('M58 38 A14 14 0 1 1 57.9 38 Z'), P('M76 66 A7 7 0 1 1 75.9 66 Z')]
    case 'chart_funnel': return [P('M8 10 H92 L74 36 V68 L62 90 H38 L26 68 V36 Z')]
    case 'gantt': return [P('M8 12 H92 V88 H8 Z'), P('M8 30 H92 M34 12 V88', 'none'), P('M40 38 H62 V46 H40 Z'), P('M54 54 H82 V62 H54 Z')]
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
  const isComposite = isCompositeKind(shape)
  const isFrame = shape === 'frame' || isSwimlaneKind(shape)
  const isNote = shape === 'note'
  const fill = safeColor(node?.fill) || (isText
    ? 'transparent'
    : isComposite
      ? (shape === 'image' ? 'transparent' : '#ffffff')
      : isSolid
        ? color
        : isFrame
          ? '#f8fafc'
          : isNote
            ? '#fef9c3'
            : '#ffffff')
  const stroke = safeColor(node?.stroke) || (isText
    ? 'transparent'
    : isComposite
      ? (shape === 'image' ? '#cbd5e1' : '#cbd5e1')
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
  const fontFamily = BOARD_FONT_FAMILIES.some((f) => f.id === node?.fontFamily) ? node.fontFamily : ''
  const textBg = safeColor(node?.textBg) || ''
  const textAlign = ['left', 'center', 'right'].includes(node?.textAlign) ? node.textAlign : (shape === 'text' ? 'left' : 'center')
  const textDir = node?.textDir === 'vertical' ? 'vertical' : 'horizontal'
  const lineHeight = Number.isFinite(Number(node?.lineHeight)) ? Math.min(3, Math.max(0.8, Number(node.lineHeight))) : 1.3
  const letterSpacing = Number.isFinite(Number(node?.letterSpacing)) ? Math.min(20, Math.max(-4, Number(node.letterSpacing))) : 0
  const fontWeight = node?.bold === true ? 700 : (node?.bold === false ? 400 : (isSolid || node?.kind === 'root' || isNote ? 600 : 500))
  const italic = node?.italic === true
  const underline = node?.underline === true
  return { shape, fill, stroke, textColor, fontSize, fontWeight, fontFamily, textBg, textAlign, textDir, lineHeight, letterSpacing, italic, underline }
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

/* ---------- 复合图形（表格/图表/甘特图/泳道/图片）数据 ---------- */

function normalizeRatios(rawList, count) {
  let list = Array.isArray(rawList)
    ? rawList.slice(0, count).map((v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0))
    : []
  while (list.length < count) list.push(0)
  for (let i = 0; i < count; i++) if (!list[i]) list[i] = 1
  const sum = list.reduce((a, b) => a + b, 0) || 1
  return list.map((v) => Math.round((v / sum) * 10000) / 10000)
}
export function defaultTable(rows = 3, cols = 3) {
  return {
    rows,
    cols,
    cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => '')),
    colWidths: normalizeRatios([], cols),
    rowHeights: normalizeRatios([], rows),
    header: false,
    merges: [],
    cellStyles: {},
  }
}
/** 归一化单元格样式表（键为 "r-c"） */
export function normalizeCellStyles(raw, rows, cols) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const colorRe = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/i
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = raw[`${r}-${c}`]
      if (!s || typeof s !== 'object') continue
      const o = {}
      if (BOARD_FONT_FAMILIES.some((f) => f.id === s.fontFamily)) o.fontFamily = s.fontFamily
      if (Number.isFinite(Number(s.fontSize))) o.fontSize = Math.min(72, Math.max(8, Math.round(Number(s.fontSize))))
      for (const f of ['bold', 'italic', 'underline', 'strike']) if (s[f] === true) o[f] = true
      if (typeof s.color === 'string' && colorRe.test(s.color)) o.color = s.color
      if (typeof s.bg === 'string' && colorRe.test(s.bg)) o.bg = s.bg
      if (['left', 'center', 'right'].includes(s.align)) o.align = s.align
      if (Object.keys(o).length) out[`${r}-${c}`] = o
    }
  }
  return out
}
function normalizeMerges(raw, rows, cols) {
  const out = []
  for (const item of Array.isArray(raw) ? raw : []) {
    const r = Math.trunc(Number(item?.r))
    const c = Math.trunc(Number(item?.c))
    if (!Number.isFinite(r) || !Number.isFinite(c) || r < 0 || c < 0 || r >= rows || c >= cols) continue
    const rsRaw = Math.trunc(Number(item?.rs))
    const csRaw = Math.trunc(Number(item?.cs))
    const rs = Math.min(Math.max(1, Number.isFinite(rsRaw) ? rsRaw : 1), rows - r)
    const cs = Math.min(Math.max(1, Number.isFinite(csRaw) ? csRaw : 1), cols - c)
    if (rs === 1 && cs === 1) continue
    let overlap = false
    for (const o of out) {
      if (r < o.r + o.rs && r + rs > o.r && c < o.c + o.cs && c + cs > o.c) { overlap = true; break }
    }
    if (!overlap) out.push({ r, c, rs, cs })
  }
  return out
}
export function normalizeTable(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const rows = Math.min(20, Math.max(1, Math.round(Number(src.rows) || 3)))
  const cols = Math.min(12, Math.max(1, Math.round(Number(src.cols) || 3)))
  const cells = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
    const v = Array.isArray(src.cells) && Array.isArray(src.cells[r]) ? src.cells[r][c] : ''
    return String(v ?? '').slice(0, 200)
  }))
  return {
    rows,
    cols,
    cells,
    colWidths: normalizeRatios(src.colWidths, cols),
    rowHeights: normalizeRatios(src.rowHeights, rows),
    header: src.header === true,
    merges: normalizeMerges(src.merges, rows, cols),
    cellStyles: normalizeCellStyles(src.cellStyles, rows, cols),
  }
}
/** 在指定位置插入行（index 为插入到的行号，0 为最前） */
export function tableInsertRow(t, index = 0) {
  const n = normalizeTable(t)
  const at = Math.min(n.rows, Math.max(0, Math.round(Number(index) || 0)))
  n.cells.splice(at, 0, Array.from({ length: n.cols }, () => ''))
  n.rowHeights = normalizeRatios([...n.rowHeights.slice(0, at), 1, ...n.rowHeights.slice(at)], n.rows + 1)
  n.rows += 1
  n.merges = n.merges.map((m) => (m.r >= at ? { ...m, r: m.r + 1 } : m))
  const styles = {}
  for (const [key, val] of Object.entries(n.cellStyles)) {
    const [r, c] = key.split('-').map(Number)
    styles[`${r >= at ? r + 1 : r}-${c}`] = val
  }
  n.cellStyles = styles
  return n
}
/** 在指定位置插入列 */
export function tableInsertCol(t, index = 0) {
  const n = normalizeTable(t)
  const at = Math.min(n.cols, Math.max(0, Math.round(Number(index) || 0)))
  n.cells.forEach((row) => row.splice(at, 0, ''))
  n.colWidths = normalizeRatios([...n.colWidths.slice(0, at), 1, ...n.colWidths.slice(at)], n.cols + 1)
  n.cols += 1
  n.merges = n.merges.map((m) => (m.c >= at ? { ...m, c: m.c + 1 } : m))
  const styles = {}
  for (const [key, val] of Object.entries(n.cellStyles)) {
    const [r, c] = key.split('-').map(Number)
    styles[`${r}-${c >= at ? c + 1 : c}`] = val
  }
  n.cellStyles = styles
  return n
}
/** 均分列宽 */
export function tableEqualizeCols(t, r1 = 0, r2 = 0) {
  const n = normalizeTable(t)
  const cols = n.cols
  n.colWidths = normalizeRatios([], cols)
  return n
}
/** 合并指定矩形区域（可指定 span，兼容旧 merges） */
export function tableMerge(t, r1, c1, r2, c2) {
  const n = normalizeTable(t)
  const rr1 = Math.min(r1, r2), rr2 = Math.max(r1, r2)
  const cc1 = Math.min(c1, c2), cc2 = Math.max(c1, c2)
  const kept = n.merges.filter((m) => !(m.r <= rr2 && m.r + m.rs - 1 >= rr1 && m.c <= cc2 && m.c + m.cs - 1 >= cc1))
  kept.push({ r: rr1, c: cc1, rs: rr2 - rr1 + 1, cs: cc2 - cc1 + 1 })
  n.merges = normalizeMerges(kept, n.rows, n.cols)
  return n
}
/** 拆分指定单元格 */
export function tableSplit(t, r, c) {
  const n = normalizeTable(t)
  n.merges = n.merges.filter((m) => !(r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs))
  return n
}
export function defaultChart(kind = 'chart_bar') {
  const titleMap = {
    chart_bar: '柱状图', chart_line: '折线图', chart_pie: '饼图',
    chart_hbar: '条形图', chart_bubble: '气泡图', chart_funnel: '漏斗图',
  }
  const base = [
    { label: '一月', value: 42, value2: 30 },
    { label: '二月', value: 68, value2: 50 },
    { label: '三月', value: 55, value2: 40 },
    { label: '四月', value: 86, value2: 68 },
  ]
  if (kind === 'chart_funnel') {
    return { title: titleMap[kind], items: [
      { label: '曝光', value: 100, value2: 0 },
      { label: '点击', value: 76, value2: 0 },
      { label: '咨询', value: 48, value2: 0 },
      { label: '成交', value: 28, value2: 0 },
    ] }
  }
  if (kind === 'chart_pie') {
    return { title: titleMap[kind], items: [
      { label: '产品 A', value: 35, value2: 0 }, { label: '产品 B', value: 25, value2: 0 },
      { label: '产品 C', value: 22, value2: 0 }, { label: '其他', value: 18, value2: 0 },
    ] }
  }
  return { title: titleMap[kind] || '图表', items: base.map((x) => ({ ...x })) }
}
export function normalizeChart(raw, kind = 'chart_bar') {
  const def = defaultChart(kind)
  const src = raw && typeof raw === 'object' ? raw : {}
  const items = Array.isArray(src.items) && src.items.length
    ? src.items.slice(0, 16).map((it, i) => ({
      label: String(it?.label ?? `项目 ${i + 1}`).slice(0, 40),
      value: clampNum(Number(it?.value), -1e9, 1e9, 0),
      value2: clampNum(Number(it?.value2), -1e9, 1e9, 0),
    }))
    : def.items
  return { title: String(src.title ?? def.title).slice(0, 60), items }
}
export function defaultGantt() {
  return {
    title: '项目甘特图',
    tasks: [
      { id: 'g1', name: '需求调研', start: 0, duration: 4, progress: 100, color: '#4f46e5' },
      { id: 'g2', name: '方案设计', start: 3, duration: 5, progress: 80, color: '#0ea5e9' },
      { id: 'g3', name: '开发实现', start: 7, duration: 8, progress: 45, color: '#10b981' },
      { id: 'g4', name: '测试上线', start: 14, duration: 4, progress: 10, color: '#f59e0b' },
    ],
  }
}
export function normalizeGantt(raw) {
  const def = defaultGantt()
  const src = raw && typeof raw === 'object' ? raw : {}
  const tasks = Array.isArray(src.tasks) && src.tasks.length
    ? src.tasks.slice(0, 20).map((t, i) => ({
      id: String(t?.id || `g${i + 1}`).slice(0, 40),
      name: String(t?.name ?? `任务 ${i + 1}`).slice(0, 60),
      start: clampNum(Number(t?.start), 0, 52, 0),
      duration: clampNum(Number(t?.duration), 1, 52, 2),
      progress: clampNum(Number(t?.progress), 0, 100, 0),
      color: safeColor(t?.color) || CHART_COLORS[i % CHART_COLORS.length],
    }))
    : def.tasks
  return { title: String(src.title ?? def.title).slice(0, 60), tasks }
}
export function defaultPools(count = 3) {
  return Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `泳池 ${i + 1}`, color: CHART_COLORS[i % CHART_COLORS.length], size: 1 }))
}
export function normalizePools(raw) {
  if (!Array.isArray(raw) || !raw.length) return defaultPools()
  const list = raw.slice(0, 8).map((p, i) => ({
    id: String(p?.id || `p${i + 1}`).slice(0, 40),
    name: String(p?.name ?? `泳池 ${i + 1}`).slice(0, 40),
    color: safeColor(p?.color) || CHART_COLORS[i % CHART_COLORS.length],
    size: Number.isFinite(Number(p?.size)) && Number(p.size) > 0 ? Math.min(10, Math.max(0.1, Math.round(Number(p.size) * 100) / 100)) : 1,
  }))
  const seen = new Set()
  for (const p of list) {
    while (seen.has(p.id)) p.id = `${p.id}_${Math.random().toString(36).slice(2, 5)}`
    seen.add(p.id)
  }
  return list
}
function clampNum(v, min, max, fallback) {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}
function safeImageSrc(v) {
  if (typeof v !== 'string') return ''
  const src = v.trim()
  if (!src || src.length > 8000000) return ''
  if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i.test(src)) return src
  if (/^https?:\/\//i.test(src)) return src
  return ''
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
    if (Number.isFinite(Number(raw.rotation))) {
      const rot = Math.round(Number(raw.rotation) * 10) / 10
      node.rotation = Math.max(-360, Math.min(360, rot))
    }
    if (raw.locked === true) node.locked = true
    if (BOARD_FONT_FAMILIES.some((f) => f.id === raw.fontFamily)) node.fontFamily = raw.fontFamily
    if (raw.bold === true) node.bold = true
    else if (raw.bold === false) node.bold = false
    if (raw.italic === true) node.italic = true
    if (raw.underline === true) node.underline = true
    const textBg = safeColor(raw.textBg)
    if (textBg) node.textBg = textBg
    if (['left', 'center', 'right'].includes(raw.textAlign)) node.textAlign = raw.textAlign
    if (raw.textDir === 'vertical' || raw.textDir === 'horizontal') node.textDir = raw.textDir
    if (Number.isFinite(Number(raw.lineHeight))) node.lineHeight = Math.min(3, Math.max(0.8, Math.round(Number(raw.lineHeight) * 100) / 100))
    if (Number.isFinite(Number(raw.letterSpacing))) node.letterSpacing = Math.min(20, Math.max(-4, Math.round(Number(raw.letterSpacing) * 10) / 10))
    if (BOARD_LINE_STYLES.some((l) => l.id === raw.lineStyle)) node.lineStyle = raw.lineStyle
    // 四周附属描述文字（与图形同层，随图形移动缩放）
    if (raw.desc && typeof raw.desc === 'object' && !Array.isArray(raw.desc)) {
      const d = {}
      for (const side of ['top', 'right', 'bottom', 'left']) {
        const v = raw.desc[side]
        if (typeof v === 'string' && v.trim()) d[side] = v.slice(0, 120)
      }
      if (Object.keys(d).length) node.desc = d
    }
    if (typeof raw.swimlaneTitle === 'string') node.swimlaneTitle = raw.swimlaneTitle.slice(0, 40)
    if (typeof raw.subTitle === 'string') node.subTitle = raw.subTitle.slice(0, 40)
    if (raw.titleHidden === true) node.titleHidden = true
    // 泳道表头高度（可拖拽调整，持久保存）
    if (Number.isFinite(Number(raw.headerH))) node.headerH = Math.max(18, Math.min(400, Math.round(Number(raw.headerH))))
    if (raw.titleLine && typeof raw.titleLine === 'object') {
      const lx1 = Number(raw.titleLine.x1)
      const lx2 = Number(raw.titleLine.x2)
      const ly = Number(raw.titleLine.y)
      const tl = {}
      if (Number.isFinite(lx1)) tl.x1 = Math.min(1, Math.max(0, Math.round(lx1 * 1000) / 1000))
      if (Number.isFinite(lx2)) tl.x2 = Math.min(1, Math.max(0, Math.round(lx2 * 1000) / 1000))
      if (Number.isFinite(ly)) tl.y = Math.max(12, Math.min(100000, Math.round(ly * 100) / 100))
      if (Object.keys(tl).length) node.titleLine = tl
    }
    const shape = shapeKindOf(node)
    // 图形库宫格表格统一转为真正可编辑的 table 节点（无居中默认文字、全部单元格可编辑）
    const grid = tableGridForKind(shape)
    if (grid) {
      node.kind = 'table'
      node.label = ''
      const rawTable = raw.table && typeof raw.table === 'object' ? raw.table : defaultTable(grid[0], grid[1])
      node.table = normalizeTable({ ...rawTable, header: grid[2] || rawTable.header === true })
    }
    // 汇合点 / 集合点等不规则图形：把旧数据的居中 label 迁移到下方附属文字，取消中间文字编辑点
    if (isDescOnlyKind(shape) && node.label && !node.desc?.bottom) {
      node.desc = { ...(node.desc || {}), bottom: node.label }
      node.label = ''
    }
    if (shape === 'image') {
      const src = safeImageSrc(raw.image || raw.src)
      if (src) node.image = src
    } else if (shape === 'table') {
      node.table = normalizeTable(raw.table)
    } else if (CHART_KINDS.includes(shape)) {
      node.chart = normalizeChart(raw.chart, shape)
    } else if (shape === 'gantt') {
      node.gantt = normalizeGantt(raw.gantt)
    } else if (isSwimlaneKind(shape)) {
      node.pools = normalizePools(raw.pools)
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
    if (BOARD_LINE_STYLES.some((l) => l.id === raw.lineStyle)) edge.lineStyle = raw.lineStyle
    else if (raw.dashed === true) edge.lineStyle = 'dashed'
    if (edge.lineStyle && ['dashed', 'dotted', 'dashdot', 'hand-dashed'].includes(edge.lineStyle)) edge.dashed = true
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
  return { v: 1, type: input.type === 'flow' ? 'flow' : 'mind', nodes, edges, settings: normalizeBoardSettings(input.settings) }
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

/* ---------- 复合图形 SVG 渲染（编辑器与导出共用，局部坐标 0..w/0..h） ---------- */

function fitText(text, maxWidth, fontSize = 11) {
  const str = String(text ?? '')
  if (!str) return ''
  const maxUnits = Math.max(1, Math.floor(maxWidth / Math.max(6, fontSize)))
  let units = 0
  let out = ''
  for (const ch of str) {
    const u = ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56
    if (units + u > maxUnits) return out ? `${out}…` : '…'
    out += ch
    units += u
  }
  return out
}
const COMPOSITE_FONT = 'Microsoft YaHei, PingFang SC, Arial, sans-serif'

function tableCompositeSvg(node, style, w, h) {
  const table = normalizeTable(node.table)
  const { rows, cols, cells, colWidths, rowHeights, merges, header } = table
  const colX = [0]
  for (let c = 0; c < cols; c++) colX.push(colX[c] + w * colWidths[c])
  const rowY = [0]
  for (let r = 0; r < rows; r++) rowY.push(rowY[r] + h * rowHeights[r])
  const baseFill = style.fill === 'transparent' ? '#ffffff' : style.fill
  const stroke = style.stroke || '#cbd5e1'
  const parts = [
    `<rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="${esc(baseFill)}" stroke="${esc(stroke)}" stroke-width="1.5"></rect>`,
  ]
  if (header && rows > 0) parts.push(`<rect x="0.75" y="0.75" width="${Math.max(0, w - 1.5)}" height="${Math.max(0, rowY[1] - 0.75)}" fill="#f1f5f9"></rect>`)
  // 网格线：被合并单元格覆盖的内部线段跳过
  const verticalCovered = (boundaryC, rowIndex) => merges.some((m) => rowIndex >= m.r && rowIndex < m.r + m.rs && boundaryC > m.c && boundaryC < m.c + m.cs)
  const horizontalCovered = (boundaryR, colIndex) => merges.some((m) => boundaryR > m.r && boundaryR < m.r + m.rs && colIndex >= m.c && colIndex < m.c + m.cs)
  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      if (verticalCovered(c, r)) continue
      parts.push(`<line x1="${colX[c].toFixed(2)}" y1="${rowY[r].toFixed(2)}" x2="${colX[c].toFixed(2)}" y2="${rowY[r + 1].toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1" opacity="0.75"></line>`)
    }
  }
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (horizontalCovered(r, c)) continue
      parts.push(`<line x1="${colX[c].toFixed(2)}" y1="${rowY[r].toFixed(2)}" x2="${colX[c + 1].toFixed(2)}" y2="${rowY[r].toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1" opacity="0.75"></line>`)
    }
  }
  const covered = new Set()
  for (const m of merges) for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) covered.add(`${r}-${c}`)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (covered.has(`${r}-${c}`)) continue
      const m = merges.find((x) => x.r === r && x.c === c)
      const rs = m ? m.rs : 1
      const cs = m ? m.cs : 1
      const x0 = colX[c]
      const x1 = colX[Math.min(cols, c + cs)]
      const y0 = rowY[r]
      const y1 = rowY[Math.min(rows, r + rs)]
      const cellW = x1 - x0
      const cellH = y1 - y0
      const fs = Math.max(8, Math.min(12, cellH * 0.48, style.fontSize || 12))
      const text = fitText(cells[r]?.[c] ?? '', cellW - 8, fs)
      if (!text) continue
      const isHeader = header && r === 0
      parts.push(`<text x="${(x0 + cellW / 2).toFixed(2)}" y="${(y0 + cellH / 2 + fs * 0.36).toFixed(2)}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" font-weight="${isHeader ? 600 : 400}" fill="#1e293b" style="pointer-events:none">${esc(text)}</text>`)
    }
  }
  return parts.join('')
}

function chartFrameSvg(chart, w, h, topOffset = 24) {
  const left = 34
  const right = 12
  const bottom = 24
  const top = chart.title ? topOffset : 10
  const plotW = Math.max(20, w - left - right)
  const plotH = Math.max(20, h - top - bottom)
  return { left, top, plotW, plotH, right, bottom }
}

function chartTitleSvg(chart, w, y = 16) {
  if (!chart.title) return ''
  return `<text x="${w / 2}" y="${y}" text-anchor="middle" font-size="12" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(chart.title)}</text>`
}

function chartAxesSvg(f) {
  const x0 = f.left
  const y0 = f.top
  const x1 = f.left + f.plotW
  const y1 = f.top + f.plotH
  return `<path d="M${x0} ${y0} V${y1} H${x1}" fill="none" stroke="#94a3b8" stroke-width="1"></path>`
}

function barChartSvg(chart, w, h, horizontal = false) {
  const f = chartFrameSvg(chart, w, h)
  const items = chart.items
  const max = Math.max(1, ...items.map((it) => Math.max(0, it.value)))
  const parts = [chartTitleSvg(chart, w), chartAxesSvg(f)]
  const fs = 10
  if (horizontal) {
    const labelW = 34
    const x0 = f.left + labelW
    const plotW = Math.max(10, f.plotW - labelW - 26)
    const rowH = f.plotH / Math.max(1, items.length)
    items.forEach((it, i) => {
      const bw = Math.max(1, (Math.max(0, it.value) / max) * plotW)
      const bh = Math.min(18, rowH * 0.56)
      const y = f.top + i * rowH + (rowH - bh) / 2
      parts.push(`<rect x="${x0}" y="${y}" width="${bw}" height="${bh}" rx="2" fill="${CHART_COLORS[i % CHART_COLORS.length]}"></rect>`)
      parts.push(`<text x="${x0 - 4}" y="${f.top + i * rowH + rowH / 2 + 3.5}" text-anchor="end" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#475569">${esc(fitText(it.label, labelW - 2, fs))}</text>`)
      parts.push(`<text x="${x0 + bw + 4}" y="${f.top + i * rowH + rowH / 2 + 3.5}" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(String(it.value))}</text>`)
    })
    return parts.join('')
  }
  const slot = f.plotW / Math.max(1, items.length)
  const barW = Math.max(4, slot * 0.52)
  items.forEach((it, i) => {
    const bh = Math.max(1, (Math.max(0, it.value) / max) * f.plotH)
    const x = f.left + i * slot + (slot - barW) / 2
    const y = f.top + f.plotH - bh
    parts.push(`<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="2" fill="${CHART_COLORS[i % CHART_COLORS.length]}"></rect>`)
    parts.push(`<text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(String(it.value))}</text>`)
    parts.push(`<text x="${x + barW / 2}" y="${f.top + f.plotH + 14}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#475569">${esc(fitText(it.label, slot - 2, fs))}</text>`)
  })
  return parts.join('')
}

function lineChartSvg(chart, w, h) {
  const f = chartFrameSvg(chart, w, h)
  const items = chart.items
  const max = Math.max(1, ...items.map((it) => Math.max(0, it.value)))
  const parts = [chartTitleSvg(chart, w), chartAxesSvg(f)]
  const fs = 10
  const slot = f.plotW / Math.max(1, items.length)
  const pts = items.map((it, i) => ({
    x: f.left + slot * i + slot / 2,
    y: f.top + f.plotH - (Math.max(0, it.value) / max) * f.plotH,
    it,
  }))
  if (pts.length > 1) parts.push(`<polyline points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#4f46e5" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>`)
  pts.forEach((p, i) => {
    parts.push(`<circle cx="${p.x}" cy="${p.y}" r="3.2" fill="${CHART_COLORS[i % CHART_COLORS.length]}" stroke="#ffffff" stroke-width="1.5"></circle>`)
    parts.push(`<text x="${p.x}" y="${p.y - 7}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(String(p.it.value))}</text>`)
    parts.push(`<text x="${p.x}" y="${f.top + f.plotH + 14}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#475569">${esc(fitText(p.it.label, slot - 2, fs))}</text>`)
  })
  return parts.join('')
}

function pieChartSvg(chart, w, h) {
  const items = chart.items.map((it) => ({ ...it, value: Math.max(0, it.value) }))
  const total = items.reduce((s, it) => s + it.value, 0) || 1
  const top = chart.title ? 26 : 8
  const plotH = h - top - 8
  const radius = Math.max(12, Math.min(w * 0.22, plotH / 2 - 2))
  const cx = radius + 12
  const cy = top + plotH / 2
  const parts = [chartTitleSvg(chart, w)]
  let angle = -Math.PI / 2
  const cx2 = cx
  const positiveCount = items.filter((it) => it.value > 0).length
  if (positiveCount <= 1) {
    parts.push(`<circle cx="${cx2}" cy="${cy}" r="${radius}" fill="${CHART_COLORS[0]}"></circle>`)
  } else {
    items.forEach((it, i) => {
      if (it.value <= 0) return
      const frac = it.value / total
      const a2 = angle + frac * Math.PI * 2
      const x1 = cx + radius * Math.cos(angle)
      const y1 = cy + radius * Math.sin(angle)
      const x2 = cx + radius * Math.cos(a2)
      const y2 = cy + radius * Math.sin(a2)
      const large = frac > 0.5 ? 1 : 0
      parts.push(`<path d="M${cx} ${cy} L${x1.toFixed(1)} ${y1.toFixed(1)} A${radius} ${radius} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${CHART_COLORS[i % CHART_COLORS.length]}" stroke="#ffffff" stroke-width="1.2"></path>`)
      angle = a2
    })
  }
  const legendX = Math.min(w - 70, cx + radius + 14)
  const rowH = Math.min(18, (h - top - 8) / Math.max(1, items.length))
  const fs = 10
  items.forEach((it, i) => {
    const y = top + 8 + i * rowH
    if (y > h - 4) return
    parts.push(`<rect x="${legendX}" y="${y - 7}" width="9" height="9" rx="2" fill="${CHART_COLORS[i % CHART_COLORS.length]}"></rect>`)
    parts.push(`<text x="${legendX + 13}" y="${y + 1}" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#475569">${esc(fitText(`${it.label} ${Math.round((it.value / total) * 100)}%`, w - legendX - 16, fs))}</text>`)
  })
  return parts.join('')
}

function bubbleChartSvg(chart, w, h) {
  const f = chartFrameSvg(chart, w, h)
  const items = chart.items
  const maxY = Math.max(1, ...items.map((it) => Math.max(0, it.value2 || it.value)))
  const maxR = Math.max(1, ...items.map((it) => Math.max(0, it.value)))
  const parts = [chartTitleSvg(chart, w), chartAxesSvg(f)]
  const fs = 10
  const slot = f.plotW / Math.max(1, items.length)
  items.forEach((it, i) => {
    const v = Math.max(0, it.value2 || it.value)
    const r = Math.max(5, Math.min(24, Math.sqrt(Math.max(0, it.value) / maxR) * Math.min(22, f.plotH * 0.22) + 4))
    const x = f.left + slot * i + slot / 2
    const y = f.top + f.plotH - (v / maxY) * Math.max(10, f.plotH - r * 2) - r
    parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${CHART_COLORS[i % CHART_COLORS.length]}" opacity="0.72" stroke="#ffffff" stroke-width="1"></circle>`)
    parts.push(`<text x="${x}" y="${y + 3}" text-anchor="middle" font-size="${fs}" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#ffffff">${esc(String(it.value))}</text>`)
    parts.push(`<text x="${x}" y="${f.top + f.plotH + 14}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" fill="#475569">${esc(fitText(it.label, slot - 2, fs))}</text>`)
  })
  return parts.join('')
}

function funnelChartSvg(chart, w, h) {
  const items = chart.items
  const top = chart.title ? 26 : 8
  const bottom = 8
  const plotH = Math.max(20, h - top - bottom)
  const max = Math.max(1, ...items.map((it) => Math.max(0, it.value)))
  const maxW = w * 0.82
  const n = Math.max(1, items.length)
  const levelH = plotH / n
  const total = items.reduce((s, it) => s + Math.max(0, it.value), 0) || 1
  const parts = [chartTitleSvg(chart, w)]
  const fracs = items.map((it) => Math.max(0.08, Math.max(0, it.value) / max))
  fracs.push(0.07)
  items.forEach((it, i) => {
    const y1 = top + i * levelH
    const y2 = y1 + levelH
    const w1 = maxW * fracs[i]
    const w2 = maxW * fracs[i + 1]
    const cx = w / 2
    const pts = `${cx - w1 / 2},${y1} ${cx + w1 / 2},${y1} ${cx + w2 / 2},${y2} ${cx - w2 / 2},${y2}`
    parts.push(`<polygon points="${pts}" fill="${CHART_COLORS[i % CHART_COLORS.length]}" opacity="0.88" stroke="#ffffff" stroke-width="1"></polygon>`)
    const fs = Math.min(12, Math.max(8, levelH * 0.36))
    const label = `${it.label} ${it.value} (${Math.round((Math.max(0, it.value) / total) * 100)}%)`
    parts.push(`<text x="${cx}" y="${y1 + levelH / 2 + fs * 0.35}" text-anchor="middle" font-size="${fs}" font-family="${COMPOSITE_FONT}" font-weight="600" fill="#ffffff">${esc(fitText(label, w1 - 12, fs))}</text>`)
  })
  return parts.join('')
}

function ganttCompositeSvg(node, style, w, h) {
  const gantt = normalizeGantt(node.gantt)
  const tasks = gantt.tasks
  const pad = 8
  const titleH = 22
  const leftW = Math.min(Math.max(w * 0.26, 64), 140)
  const headerH = 20
  const plotX = leftW
  const plotW = Math.max(20, w - leftW - pad)
  const top = titleH
  const rowAreaH = Math.max(20, h - top - headerH - pad)
  const rowH = rowAreaH / Math.max(1, tasks.length)
  const total = Math.max(8, ...tasks.map((t) => t.start + t.duration))
  const parts = [
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(style.fill === 'transparent' ? '#ffffff' : style.fill)}" stroke="${esc(style.stroke === 'transparent' ? '#cbd5e1' : style.stroke)}" stroke-width="1.5"></rect>`,
    `<rect x="1" y="1" width="${w - 2}" height="${titleH}" rx="4" fill="#f8fafc"></rect>`,
    `<text x="${w / 2}" y="15.5" text-anchor="middle" font-size="12" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(gantt.title || '甘特图')}</text>`,
    `<rect x="1" y="${top}" width="${leftW}" height="${headerH}" fill="#f1f5f9"></rect>`,
    `<rect x="${plotX}" y="${top}" width="${plotW}" height="${headerH}" fill="#f1f5f9"></rect>`,
    `<line x1="${plotX}" y1="${top}" x2="${plotX}" y2="${h - pad}" stroke="#cbd5e1" stroke-width="1"></line>`,
  ]
  // 时间刻度（5 段）
  const ticks = 4
  for (let i = 0; i <= ticks; i++) {
    const x = plotX + (plotW * i) / ticks
    parts.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${h - pad}" stroke="#e2e8f0" stroke-width="1"></line>`)
    parts.push(`<text x="${x + 2}" y="${top + 13.5}" font-size="9" font-family="${COMPOSITE_FONT}" fill="#64748b">T${Math.round((total * i) / ticks)}</text>`)
  }
  parts.push(`<text x="8" y="${top + 13.5}" font-size="10" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#475569">任务</text>`)
  tasks.forEach((task, i) => {
    const rowTop = top + headerH + i * rowH
    const midY = rowTop + rowH / 2
    parts.push(`<line x1="1" y1="${rowTop + rowH}" x2="${w - pad}" y2="${rowTop + rowH}" stroke="#e2e8f0" stroke-width="1"></line>`)
    parts.push(`<text x="8" y="${midY + 3.5}" font-size="10" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(task.name, leftW - 14, 10))}</text>`)
    const bx = plotX + (Math.min(task.start, total) / total) * plotW
    const bw = Math.max(6, (Math.min(task.duration, total) / total) * plotW)
    const barH = Math.min(16, rowH * 0.52)
    const by = midY - barH / 2
    parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${barH}" rx="3" fill="${esc(task.color)}" opacity="0.9"></rect>`)
    if (task.progress > 0) {
      parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${(bw * Math.min(100, task.progress) / 100).toFixed(1)}" height="${barH}" rx="3" fill="#0f172a" opacity="0.22"></rect>`)
      parts.push(`<text x="${(bx + 4).toFixed(1)}" y="${midY + 3.5}" font-size="9" font-family="${COMPOSITE_FONT}" fill="#ffffff">${Math.round(task.progress)}%</text>`)
    }
  })
  return parts.join('')
}

export function swimlaneLayout(node) {
  const pools = normalizePools(node.pools)
  const h = Number(node.h) || 200
  const w = Number(node.w) || 400
  const kind = shapeKindOf(node)
  const horizontal = kind === 'swimlane_h'
  const tableStyle = kind === 'swimlane_table'
  const total = pools.reduce((s, p) => s + (Number(p.size) || 1), 0) || 1
  const lanes = []
  let acc = 0
  pools.forEach((pool, i) => {
    const frac = (Number(pool.size) || 1) / total
    lanes.push({ index: i, pool, start: acc, end: acc + frac, frac })
    acc += frac
  })
  const title = String(node.swimlaneTitle || '').slice(0, 40)
  const titleHidden = node.titleHidden === true
  const rawLine = node.titleLine && typeof node.titleLine === 'object' ? node.titleLine : {}
  // 主标题带：全宽、紧凑（默认 32px），高度可由底边边界线调整；隐藏时高度为 0
  const defaultY = 32
  let titleBandH = Number(rawLine.y)
  if (!Number.isFinite(titleBandH) || titleBandH <= 0) titleBandH = defaultY
  titleBandH = Math.min(Math.max(26, Math.round(titleBandH)), Math.max(26, Math.round(h * 0.3)))
  if (titleHidden) titleBandH = 0
  let x1 = Number(rawLine.x1)
  let x2 = Number(rawLine.x2)
  if (!Number.isFinite(x1)) x1 = 0
  if (!Number.isFinite(x2)) x2 = 1
  x1 = Math.min(0.99, Math.max(0, x1))
  x2 = Math.min(1, Math.max(0, x2))
  if (x2 - x1 < 0.08) x2 = Math.min(1, x1 + 0.08)
  // 泳道表头高度：持久保存在 node.headerH（可拖拽调整），与均分宽度互不干扰
  let laneHeaderH = horizontal ? 0 : Number(node.headerH)
  if (!Number.isFinite(laneHeaderH) || laneHeaderH <= 0) laneHeaderH = Math.min(28, Math.max(20, Math.round(h * 0.075)))
  laneHeaderH = Math.min(Math.max(18, Math.round(laneHeaderH)), Math.max(18, Math.round(h * 0.4)))
  const labelW = Math.min(110, Math.max(56, Math.round(w * 0.16)))
  const titleBottom = titleBandH
  return {
    pools,
    horizontal,
    tableStyle,
    total,
    lanes,
    title,
    titleHidden,
    titleBandH,
    laneHeaderH,
    line: { x1, x2, y: titleBandH },
    titleBottom,
    bodyTop: titleBandH + laneHeaderH,
    labelW,
  }
}
function swimlaneCompositeSvg(node, style, w, h) {
  const { horizontal, tableStyle, lanes, titleBandH, laneHeaderH, title, labelW, bodyTop } = swimlaneLayout(node)
  const baseFill = style.fill === 'transparent' ? '#ffffff' : style.fill
  const stroke = style.stroke === 'transparent' ? '#94a3b8' : style.stroke
  const parts = [
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="2" fill="${esc(baseFill)}" stroke="${esc(stroke)}" stroke-width="1.5"></rect>`,
  ]
  // 泳池背景色：每条泳道的 color 涂在"表头 + 下方画布"区域，低透明度不盖分割线与文字
  lanes.forEach((lane) => {
    const color = typeof lane.pool.color === 'string' && lane.pool.color ? lane.pool.color : ''
    if (!color || color === 'transparent') return
    if (tableStyle) {
      const x = lane.start * w
      const lw = lane.frac * w
      parts.push(`<rect x="${x.toFixed(2)}" y="${titleBandH.toFixed(2)}" width="${lw.toFixed(2)}" height="${Math.max(0, h - titleBandH).toFixed(2)}" fill="${esc(color)}" opacity="0.1"></rect>`)
    } else if (!horizontal) {
      const x = lane.start * w
      const lw = lane.frac * w
      parts.push(`<rect x="${x.toFixed(2)}" y="${titleBandH.toFixed(2)}" width="${lw.toFixed(2)}" height="${Math.max(0, h - titleBandH).toFixed(2)}" fill="${esc(color)}" opacity="0.1"></rect>`)
    } else {
      const bodyH = Math.max(1, h - bodyTop)
      const rowTop = bodyTop + lane.start * bodyH
      const rowH = lane.frac * bodyH
      parts.push(`<rect x="1" y="${(rowTop + 0.5).toFixed(2)}" width="${Math.max(0, w - 2).toFixed(2)}" height="${Math.max(0, rowH - 1).toFixed(2)}" fill="${esc(color)}" opacity="0.1"></rect>`)
    }
  })
  // 主标题带（ProcessOn/飞书风格）：全宽、白底、无色块，仅一条底部分隔线，标题文字居中
  if (titleBandH > 0 && title) {
    parts.push(`<text x="${w / 2}" y="${titleBandH / 2 + 4}" text-anchor="middle" font-size="12" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(title, w - 24, 12))}</text>`)
    parts.push(`<line x1="0" y1="${titleBandH.toFixed(2)}" x2="${w}" y2="${titleBandH.toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
  }
  if (tableStyle) {
    // 泳道表格：纵向列头（pools 名 + size 分列）+ 横向行头（pools 名均分行）+ 网格内容
    const contentRows = lanes.length
    const bodyH = Math.max(1, h - bodyTop)
    const rowH = bodyH / Math.max(1, contentRows)
    // 列头
    lanes.forEach((lane) => {
      const x = lane.start * w
      const lw = lane.frac * w
      parts.push(`<rect x="${x.toFixed(2)}" y="${titleBandH.toFixed(2)}" width="${lw.toFixed(2)}" height="${laneHeaderH}" fill="#f1f5f9"></rect>`)
      parts.push(`<text x="${(x + lw / 2).toFixed(2)}" y="${(titleBandH + laneHeaderH / 2 + 4).toFixed(2)}" text-anchor="middle" font-size="11" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(lane.pool.name, lw - 10, 11))}</text>`)
      if (lane.index > 0) parts.push(`<line x1="${x.toFixed(2)}" y1="${titleBandH.toFixed(2)}" x2="${x.toFixed(2)}" y2="${h}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
    })
    parts.push(`<line x1="0" y1="${bodyTop.toFixed(2)}" x2="${w}" y2="${bodyTop.toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1.5"></line>`)
    // 行头列 + 行分隔
    for (let i = 0; i <= contentRows; i++) {
      const y = bodyTop + i * rowH
      if (i > 0) parts.push(`<line x1="0" y1="${y.toFixed(2)}" x2="${w}" y2="${y.toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
      if (i < contentRows) {
        const pool = lanes[i].pool
        parts.push(`<rect x="1" y="${(y + 0.5).toFixed(2)}" width="${Math.max(0, labelW - 1).toFixed(2)}" height="${Math.max(0, rowH - 1).toFixed(2)}" fill="#f1f5f9"></rect>`)
        parts.push(`<text x="${(labelW / 2).toFixed(2)}" y="${(y + rowH / 2 + 4).toFixed(2)}" text-anchor="middle" font-size="11" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(pool.name, labelW - 8, 11))}</text>`)
      }
    }
    parts.push(`<line x1="${labelW}" y1="${titleBandH.toFixed(2)}" x2="${labelW}" y2="${h}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
    return parts.join('')
  }
  if (!horizontal) {
    // 纵向泳道：标题下方为泳道名称行，再下方为多条泳道（列）
    if (laneHeaderH > 0) {
      parts.push(`<line x1="0" y1="${bodyTop.toFixed(2)}" x2="${w}" y2="${bodyTop.toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
    }
    lanes.forEach((lane) => {
      const x1 = lane.start * w
      const lw = lane.frac * w
      if (lane.index > 0) parts.push(`<line x1="${x1.toFixed(2)}" y1="${titleBandH.toFixed(2)}" x2="${x1.toFixed(2)}" y2="${h}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
      parts.push(`<text x="${(x1 + lw / 2).toFixed(2)}" y="${(titleBandH + laneHeaderH / 2 + 4).toFixed(2)}" text-anchor="middle" font-size="12" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(lane.pool.name, lw - 10, 12))}</text>`)
    })
  } else {
    // 横向泳道：标题下方为自上而下的多条泳道（行），左侧为泳道名称列
    parts.push(`<line x1="${labelW}" y1="${titleBandH.toFixed(2)}" x2="${labelW}" y2="${h}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
    const bodyH = Math.max(1, h - bodyTop)
    lanes.forEach((lane) => {
      const rowTop = bodyTop + lane.start * bodyH
      const rowH = lane.frac * bodyH
      if (lane.index > 0) parts.push(`<line x1="0" y1="${rowTop.toFixed(2)}" x2="${w}" y2="${rowTop.toFixed(2)}" stroke="${esc(stroke)}" stroke-width="1"></line>`)
      parts.push(`<text x="${(labelW / 2).toFixed(2)}" y="${(rowTop + rowH / 2 + 4).toFixed(2)}" text-anchor="middle" font-size="12" font-weight="600" font-family="${COMPOSITE_FONT}" fill="#334155">${esc(fitText(lane.pool.name, labelW - 8, 12))}</text>`)
    })
  }
  return parts.join('')
}
function imageCompositeSvg(node, style, w, h) {
  const src = safeImageSrc(node.image || node.src)
  const parts = [`<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="3" fill="#f8fafc" stroke="${esc(style.stroke || '#cbd5e1')}" stroke-width="1.2" stroke-dasharray="${src ? '' : '5 4'}"></rect>`]
  if (src) {
    parts.push(`<image href="${esc(src)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"></image>`)
  } else {
    parts.push(`<path d="M${w * 0.2} ${h * 0.72} L${w * 0.4} ${h * 0.46} L${w * 0.56} ${h * 0.62} L${w * 0.7} ${h * 0.52} L${w * 0.82} ${h * 0.72} Z" fill="#cbd5e1"></path>`)
    parts.push(`<circle cx="${w * 0.32}" cy="${h * 0.32}" r="${Math.min(w, h) * 0.07}" fill="#cbd5e1"></circle>`)
    parts.push(`<text x="${w / 2}" y="${h * 0.88}" text-anchor="middle" font-size="11" font-family="${COMPOSITE_FONT}" fill="#94a3b8">双击或粘贴插入图片</text>`)
  }
  return parts.join('')
}

/** 复合图形内部 SVG（局部坐标） */
export function compositeSvgInner(node, style) {
  const kind = shapeKindOf(node)
  if (!isCompositeKind(kind)) return ''
  const st = style || resolveNodeStyle(node)
  const w = Math.max(1, Number(node.w) || 100)
  const h = Math.max(1, Number(node.h) || 60)
  if (kind === 'image') return imageCompositeSvg(node, st, w, h)
  if (kind === 'table') return tableCompositeSvg(node, st, w, h)
  if (kind === 'gantt') return ganttCompositeSvg(node, st, w, h)
  if (isSwimlaneKind(kind)) return swimlaneCompositeSvg(node, st, w, h)
  if (kind === 'chart_bar') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + barChartSvg(chart, w, h)
  }
  if (kind === 'chart_line') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + lineChartSvg(chart, w, h)
  }
  if (kind === 'chart_pie') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + pieChartSvg(chart, w, h)
  }
  if (kind === 'chart_hbar') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + barChartSvg(chart, w, h, true)
  }
  if (kind === 'chart_bubble') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + bubbleChartSvg(chart, w, h)
  }
  if (kind === 'chart_funnel') {
    const chart = normalizeChart(node.chart, kind)
    return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${esc(st.fill === 'transparent' ? '#ffffff' : st.fill)}" stroke="${esc(st.stroke)}" stroke-width="1.2"></rect>` + funnelChartSvg(chart, w, h)
  }
  return ''
}

/* ---------- 连线交叉跨线（桥形跳线） ---------- */

function geoPolyline(geo) {
  const nums = (String(geo.d || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number)
  if (geo.d && geo.d.includes('C') && nums.length >= 8) {
    const p0 = { x: nums[0], y: nums[1] }
    const c1 = { x: nums[2], y: nums[3] }
    const c2 = { x: nums[4], y: nums[5] }
    const p3 = { x: nums[6], y: nums[7] }
    const pts = []
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      const mt = 1 - t
      pts.push({
        x: mt * mt * mt * p0.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p3.x,
        y: mt * mt * mt * p0.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p3.y,
      })
    }
    return pts
  }
  const pts = []
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] })
  return pts
}
function segIntersect(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y }
  const s = { x: d.x - c.x, y: d.y - c.y }
  const denom = r.x * s.y - r.y * s.x
  if (Math.abs(denom) < 1e-6) return null
  const qp = { x: c.x - a.x, y: c.y - a.y }
  const t = (qp.x * s.y - qp.y * s.x) / denom
  const u = (qp.x * r.y - qp.y * r.x) / denom
  if (t < 0.02 || t > 0.98 || u < 0.02 || u > 0.98) return null
  return { t, u, x: a.x + r.x * t, y: a.y + r.y * t, r, s }
}
/**
 * 计算连线交叉点处的跨线桥形元素（编辑器与导出共用）。
 * settings.crossLine 为 true 时：横向连线在交叉处向上拱起跨过竖向连线。
 */
export function computeEdgeBridges(boardData) {
  const src = boardData && Array.isArray(boardData.nodes) ? boardData : layoutBoard(boardData)
  const nodes = src.nodes || []
  const edges = src.edges || []
  if (!nodes.length || edges.length < 2) return []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const items = []
  edges.forEach((edge, idx) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return
    const geo = edgeGeometry(from, to, edge.routing || 'curve')
    const points = geoPolyline(geo)
    if (points.length < 2) return
    items.push({ idx, edge, points, color: safeColor(edge.color) || '#94a3b8' })
  })
  const bg = normalizeBoardSettings(src.settings).bgColor || '#ffffff'
  const bridges = []
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i]
      const B = items[j]
      // 共享端点的连线不在节点附近画跨线
      if (A.edge.from === B.edge.from || A.edge.from === B.edge.to || A.edge.to === B.edge.from || A.edge.to === B.edge.to) continue
      for (let ai = 0; ai + 1 < A.points.length; ai++) {
        for (let bi = 0; bi + 1 < B.points.length; bi++) {
          const hit = segIntersect(A.points[ai], A.points[ai + 1], B.points[bi], B.points[bi + 1])
          if (!hit) continue
          // 交叉点过于靠近节点或折线端点时跳过
          if (hit.t < 0.06 || hit.t > 0.94 || hit.u < 0.06 || hit.u > 0.94) continue
          if (ai === 0 && hit.t < 0.12) continue
          if (ai === A.points.length - 2 && hit.t > 0.88) continue
          if (bi === 0 && hit.u < 0.12) continue
          if (bi === B.points.length - 2 && hit.u > 0.88) continue
          const segA = { x: A.points[ai + 1].x - A.points[ai].x, y: A.points[ai + 1].y - A.points[ai].y }
          const segB = { x: B.points[bi + 1].x - B.points[bi].x, y: B.points[bi + 1].y - B.points[bi].y }
          const lenA = Math.hypot(segA.x, segA.y) || 1
          const lenB = Math.hypot(segB.x, segB.y) || 1
          const horizA = Math.abs(segA.x) / lenA
          const horizB = Math.abs(segB.x) / lenB
          const overIsA = horizA >= horizB
          const overSeg = overIsA ? segA : segB
          const underSeg = overIsA ? segB : segA
          const overColor = overIsA ? A.color : B.color
          const underColor = overIsA ? B.color : A.color
          const to = { x: overSeg.x / (overIsA ? lenA : lenB), y: overSeg.y / (overIsA ? lenA : lenB) }
          const tu = { x: underSeg.x / (overIsA ? lenB : lenA), y: underSeg.y / (overIsA ? lenB : lenA) }
          // 法线统一朝上/左，形成向上拱起的跨线
          let n = { x: -to.y, y: to.x }
          if (Math.abs(to.x) >= Math.abs(to.y)) {
            if (n.y > 0) n = { x: -n.x, y: -n.y }
          } else if (n.x > 0) {
            n = { x: -n.x, y: -n.y }
          }
          const P = { x: hit.x, y: hit.y }
          // 跨线拱桥：加宽跨越跨度并抬高拱顶，控制点向外拉伸，使转折平滑无生硬折角
          const r = 11
          const span = 11
          const join = span + 2
          const p0 = { x: P.x - to.x * span, y: P.y - to.y * span }
          const p2 = { x: P.x + to.x * span, y: P.y + to.y * span }
          const c1 = { x: p0.x + n.x * r * 1.38, y: p0.y + n.y * r * 1.38 }
          const c2 = { x: p2.x + n.x * r * 1.38, y: p2.y + n.y * r * 1.38 }
          const maskR = span + 4
          bridges.push({
            x: P.x,
            y: P.y,
            mask: {
              x1: P.x - to.x * maskR, y1: P.y - to.y * maskR,
              x2: P.x + to.x * maskR, y2: P.y + to.y * maskR,
              color: bg,
            },
            under: {
              x1: P.x - tu.x * join, y1: P.y - tu.y * join,
              x2: P.x + tu.x * join, y2: P.y + tu.y * join,
              color: underColor,
            },
            arc: {
              d: `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)} C${c1.x.toFixed(2)} ${c1.y.toFixed(2)}, ${c2.x.toFixed(2)} ${c2.y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
              color: overColor,
            },
          })
        }
      }
    }
  }
  return bridges.slice(0, 200)
}

/**
 * 生成节点四周附属描述文字的 SVG 片段（与图形同层，位置跟随节点）。
 * top/left 为朝外对齐，bottom/right 为朝外对齐，避免遮挡图形主体。
 */
function nodeDescSvg(n, style, rot, cx, cy) {
  const d = n.desc
  if (!d || typeof d !== 'object') return ''
  const fs = Math.max(10, Math.min(15, Math.round((style.fontSize || 14) * 0.8)))
  const gap = 6
  const parts = []
  const attrs = (anchor) => `text-anchor="${anchor}" font-size="${fs}" font-family="${esc(style.fontFamily || 'Microsoft YaHei, sans-serif')}" fill="#475569" font-weight="500"`
  const emit = (text, x, y, anchor) => {
    if (!text) return
    const t = esc(String(text))
    parts.push(rot ? `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${attrs(anchor)} transform="rotate(${rot} ${cx} ${cy})">${t}</text>` : `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${attrs(anchor)}>${t}</text>`)
  }
  if (d.top) emit(d.top, n.x + n.w / 2, n.y - gap, 'middle')
  if (d.bottom) {
    const lineCount = String(d.bottom).split('\n').length
    emit(d.bottom, n.x + n.w / 2, n.y + n.h + gap + fs * lineCount - 2, 'middle')
  }
  if (d.left) emit(d.left, n.x - gap, n.y + n.h / 2 + fs * 0.34, 'end')
  if (d.right) emit(d.right, n.x + n.w + gap, n.y + n.h / 2 + fs * 0.34, 'start')
  return parts.join('')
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
  const settings = normalizeBoardSettings(board.settings)
  const handFilterId = `${markerBase}-hand`
  if (edges.some((e) => edgeLineStyle(e).hand)) {
    markerDefs.push(`<filter id="${handFilterId}" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="3" result="noise"></feTurbulence><feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap></filter>`)
  }
  if (settings.grid) {
    markerDefs.push(`<pattern id="${markerBase}-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1" fill="#cbd5e1"></circle></pattern>`)
  }
  const out = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" ${sizeAttrs} class="board-svg" role="img" data-board-type="${esc(type)}">`,
    `<defs>${markerDefs.join('')}</defs>`,
    `<rect x="0" y="0" width="${layout.width}" height="${layout.height}" rx="4" fill="${esc(settings.bgColor)}"></rect>`,
  )
  if (settings.grid) out.push(`<rect x="0" y="0" width="${layout.width}" height="${layout.height}" rx="4" fill="url(#${markerBase}-grid)"></rect>`)
  if (settings.watermark.enabled && settings.watermark.text && layout.width > 80 && layout.height > 40) {
    const density = settings.watermark.density
    const depth = settings.watermark.depth
    const cols = density
    const rows = Math.max(2, Math.round(density * (layout.height / Math.max(1, layout.width)) * 1.6))
    const cellW = layout.width / cols
    const cellH = layout.height / rows
    const wmSize = Math.max(12, Math.min(26, Math.round(cellW / Math.max(4, String(settings.watermark.text).length) * 2.2)))
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cellW * (c + 0.5)
        const y = cellH * (r + 0.5)
        out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${wmSize}" font-family="Microsoft YaHei, sans-serif" font-weight="700" fill="#0f172a" opacity="${depth}" transform="rotate(-22 ${x.toFixed(1)} ${y.toFixed(1)})" style="pointer-events:none">${esc(settings.watermark.text)}</text>`)
      }
    }
  }

  for (const edge of edges) {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) continue
    const color = safeColor(edge.color) || '#94a3b8'
    const geo = edgeGeometry(from, to, edge.routing || 'curve')
    const markerId = markerIdByColor.get(color) || markerBase
    const ls = edgeLineStyle(edge)
    const dash = ls.dash ? ` stroke-dasharray="${ls.dash}"` : ''
    const filterAttr = ls.hand ? ` filter="url(#${handFilterId})"` : ''
    const cap = ls.id === 'dotted' ? ' stroke-linecap="round"' : ''
    const startAttr = edge.arrowStart === true ? ` marker-start="url(#${markerId})"` : ''
    const endAttr = edge.arrowEnd === false ? '' : ` marker-end="url(#${markerId})"`
    out.push(`<path d="${geo.d}" fill="none" stroke="${color}" stroke-width="1.6"${dash}${cap}${filterAttr}${startAttr}${endAttr}></path>`)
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

  if (settings.crossLine) {
    const bridges = computeEdgeBridges({ nodes, edges, settings })
    bridges.forEach((b) => {
      out.push(`<line x1="${b.mask.x1.toFixed(2)}" y1="${b.mask.y1.toFixed(2)}" x2="${b.mask.x2.toFixed(2)}" y2="${b.mask.y2.toFixed(2)}" stroke="${esc(b.mask.color)}" stroke-width="7" stroke-linecap="round"></line>`)
      out.push(`<line x1="${b.under.x1.toFixed(2)}" y1="${b.under.y1.toFixed(2)}" x2="${b.under.x2.toFixed(2)}" y2="${b.under.y2.toFixed(2)}" stroke="${esc(b.under.color)}" stroke-width="1.8" stroke-linecap="round"></line>`)
      out.push(`<path d="${b.arc.d}" fill="none" stroke="${esc(b.arc.color)}" stroke-width="1.8" stroke-linecap="round"></path>`)
    })
  }

  for (const n of nodes) {
    const style = resolveNodeStyle(n, { depth: n.depth })
    const shape = shapeKindOf(n)
    const composite = isCompositeKind(shape)
    const selected = opts.selectedId && String(opts.selectedId) === String(n.id)
    out.push(`<g class="board-node${selected ? ' is-selected' : ''}" data-node-id="${esc(n.id)}" data-node-kind="${esc(n.kind)}" data-depth="${n.depth}">`)
    const rot = Number.isFinite(Number(n.rotation)) ? Number(n.rotation) : 0
    const cx = n.x + n.w / 2
    const cy = n.y + n.h / 2
    if (rot) out.push(`<g transform="rotate(${rot} ${cx} ${cy})">`)
    if (selected) {
      out.push(`<rect x="${n.x - 5}" y="${n.y - 5}" width="${n.w + 10}" height="${n.h + 10}" rx="14" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4"></rect>`)
    }
    if (composite) {
      out.push(`<g transform="translate(${n.x} ${n.y})">${compositeSvgInner(n, style)}</g>`)
      if (n.locked) out.push(`<text x="${n.x + n.w - 6}" y="${n.y + 12}" text-anchor="end" font-size="11" fill="#64748b">🔒</text>`)
      out.push(nodeDescSvg(n, style, rot, cx, cy))
      if (rot) out.push('</g>')
      out.push('</g>')
      continue
    }
    out.push(shapePrimitive(n, style))
    const lines = n.lines || wrapLabel(n.label)
    const isTextShape = shape === 'text'
    const lineH = Math.max(12, style.fontSize * style.lineHeight + 2)
    const anchor = style.textAlign === 'left' ? 'start' : style.textAlign === 'right' ? 'end' : 'middle'
    let startX = n.x + n.w / 2
    if (style.textAlign === 'left') startX = isTextShape ? n.x + 8 : n.x + 10
    else if (style.textAlign === 'right') startX = n.x + n.w - 10
    const startY = isTextShape
      ? n.y + 8 + style.fontSize * 0.85
      : n.y + n.h / 2 - ((lines.length - 1) * lineH) / 2 + style.fontSize * 0.34
    if (style.textBg) {
      const maxLineW = Math.max(...lines.map((l) => textWidth(l)))
      const bgW = Math.min(n.w - 2, maxLineW + 10)
      const bgH = lines.length * lineH + 4
      const bgX = style.textAlign === 'left' ? startX - 4 : style.textAlign === 'right' ? startX - bgW + 4 : startX - bgW / 2
      const bgY = (isTextShape ? startY - style.fontSize * 0.85 : n.y + n.h / 2 - bgH / 2 + 2) - 2
      out.push(`<rect x="${bgX}" y="${bgY}" width="${bgW}" height="${bgH}" rx="3" fill="${esc(style.textBg)}"></rect>`)
    }
    const textAttrs = [
      `text-anchor="${anchor}"`,
      `font-size="${style.fontSize}"`,
      `font-family="${esc(style.fontFamily || "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif")}"`,
      `font-weight="${style.fontWeight}"`,
      style.italic ? 'font-style="italic"' : '',
      style.underline ? 'text-decoration="underline"' : '',
      style.letterSpacing ? `letter-spacing="${style.letterSpacing}"` : '',
      `fill="${style.textColor}"`,
    ].filter(Boolean).join(' ')
    lines.forEach((line, index) => {
      if (style.textDir === 'vertical') {
        out.push(`<text x="${startX + index * lineH}" y="${startY}" writing-mode="vertical-rl" ${textAttrs}>${esc(line)}</text>`)
      } else {
        out.push(`<text x="${startX}" y="${startY + index * lineH}" ${textAttrs}>${esc(line)}</text>`)
      }
    })
    if (n.locked) out.push(`<text x="${n.x + n.w - 6}" y="${n.y + 12}" text-anchor="end" font-size="11" fill="#64748b">🔒</text>`)
    out.push(nodeDescSvg(n, style, rot, cx, cy))
    if (rot) out.push('</g>')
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
  const shape = String(kind || 'rect')
  const node = {
    id: newId(),
    kind: shape,
    label: label || meta.label || '节点',
    x: Math.round(x),
    y: Math.round(y),
    w: meta.w || 130,
    h: meta.h || 64,
  }
  const grid = tableGridForKind(shape)
  if (grid) {
    node.kind = 'table'
    node.label = ''
    node.table = normalizeTable({ ...defaultTable(grid[0], grid[1]), header: !!grid[2] })
  } else if (CHART_KINDS.includes(shape)) node.chart = defaultChart(shape)
  else if (shape === 'table') node.table = defaultTable()
  else if (shape === 'gantt') node.gantt = defaultGantt()
  else if (isSwimlaneKind(shape)) node.pools = defaultPools()
  else if (shape === 'note') { node.fill = '#fef9c3'; node.stroke = '#eab308' }
  return node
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
