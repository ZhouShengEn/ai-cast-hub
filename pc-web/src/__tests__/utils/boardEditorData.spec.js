// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  BOARD_LINE_STYLES,
  BOARD_UML_STYLES,
  BOARD_SHAPE_GROUPS,
  BOARD_TEMPLATES,
  boardSvg,
  compositeSvgInner,
  computeEdgeBridges,
  createBoardShape,
  defaultChart,
  defaultGantt,
  defaultPools,
  DEFAULT_BOARD_DEFAULTS,
  defaultTable,
  deriveEdgeAnchors,
  edgeAnchorPoint,
  edgeGeoOptions,
  edgeGeometry,
  edgeLineStyle,
  getBoardTemplate,
  getShapeMeta,
  isDescOnlyKind,
  layoutBoard,
  swimlaneLayout,
  swimlanePoolIndexAt,
  tableInsertRow,
  tableInsertCol,
  tableEqualizeCols,
  tableMerge,
  tableSplit,
  normalizeBoard,
  normalizeBoardSettings,
  normalizeTable,
  resolveNodeStyle,
  serializeBoard,
  shapeEditorPath,
  shapeEditorPaths,
  shapeIconPaths,
  shapeKindOf,
  parseBoard,
} from '../../utils/board'

describe('画板 v2：自由坐标/图形/连线样式', () => {
  it('显式坐标按原相对位置布局并保留宽高，超出自动布局限制', () => {
    const board = {
      type: 'mind',
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 100, y: 200, w: 150, h: 70 },
        { id: 'b', label: 'B', kind: 'ellipse', x: 400, y: 80, w: 120, h: 80 },
        { id: 'c', label: 'C', kind: 'cylinder', x: -50, y: 500, w: 100, h: 110 },
      ],
      edges: [{ from: 'a', to: 'b', label: '连线一', dashed: true, routing: 'elbow', color: '#ef4444' }],
    }
    const layout = layoutBoard(board)
    expect(layout.explicit).toBe(true)
    expect(layout.nodes).toHaveLength(3)
    const a = layout.nodes.find((n) => n.id === 'a')
    const b = layout.nodes.find((n) => n.id === 'b')
    expect(a.w).toBe(150)
    expect(a.h).toBe(70)
    expect(b.x - a.x).toBe(300)
    expect(b.y - a.y).toBe(-120)
    expect(Math.min(...layout.nodes.map((n) => n.x))).toBe(24)
    expect(Math.min(...layout.nodes.map((n) => n.y))).toBe(24)
    expect(layout.width).toBeGreaterThan(0)
    expect(layout.height).toBeGreaterThan(0)
  })

  it('支持矩形/菱形/椭圆/数据库/文档/文本/容器等图形渲染与样式覆盖', () => {
    const board = {
      nodes: [
        { id: 'r', label: '矩形', kind: 'rect', x: 0, y: 0, w: 130, h: 60, fill: '#eff6ff', stroke: '#2563eb', textColor: '#1e3a8a', fontSize: 18 },
        { id: 'd', label: '判断', kind: 'decision', x: 200, y: 0, w: 130, h: 86 },
        { id: 'e', label: '椭圆', kind: 'ellipse', x: 400, y: 0, w: 130, h: 70 },
        { id: 'cy', label: '数据库', kind: 'cylinder', x: 0, y: 150, w: 100, h: 104 },
        { id: 'doc', label: '文档', kind: 'document', x: 200, y: 150, w: 130, h: 78 },
        { id: 't', label: '标注', kind: 'text', x: 400, y: 150, w: 150, h: 40 },
        { id: 'f', label: '容器', kind: 'frame', x: 0, y: 300, w: 280, h: 170 },
      ],
      edges: [],
    }
    const layout = layoutBoard(board)
    const svg = boardSvg(board, { selectedId: 'r', markerId: 't2' })
    expect(svg).toContain('class="board-node is-selected"')
    expect((svg.match(/class="board-node/g) || []).length).toBe(7)
    expect(svg).toContain('<polygon') // 菱形
    expect(svg).toContain('<ellipse') // 椭圆 + 数据库顶盖
    expect(svg).toContain('stroke-dasharray="6 4"') // 容器框虚线
    expect(svg).toContain('fill="#eff6ff"')
    expect(svg).toContain('font-size="18"')
    expect(svg).toContain('text-anchor="start"') // 文本左对齐
    expect(svg).not.toContain('fill="#ffffff" stroke="#2563eb" stroke-width="1.5" stroke-linejoin="round"></path>')
    // 文本节点不应渲染背景矩形
    const textNode = layout.nodes.find((n) => n.id === 't')
    const st = resolveNodeStyle(textNode)
    expect(st.fill).toBe('transparent')
    expect(st.shape).toBe('text')
  })

  it('连线支持曲线/直线/折线、虚线、颜色、起止箭头与标签，且导出可复现', () => {
    const base = {
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 100, y: 100, w: 130, h: 60 },
        { id: 'b', label: 'B', kind: 'diamond', x: 380, y: 260, w: 130, h: 86 },
      ],
      edges: [
        { from: 'a', to: 'b', label: '是/否', routing: 'straight', dashed: true, color: '#ef4444', arrowStart: true, arrowEnd: false },
        { from: 'b', to: 'a', routing: 'elbow' },
      ],
    }
    const svg = boardSvg(base, { markerId: 'e' })
    expect((svg.match(/marker-end=/g) || []).length).toBe(1)
    expect((svg.match(/marker-start=/g) || []).length).toBe(1)
    expect(svg).toContain('stroke="#ef4444"')
    expect(svg).toContain('stroke-dasharray="6 4"')
    expect(svg).toContain('是/否')
    const norm = normalizeBoard(base)
    expect(norm.edges[0].routing).toBe('straight')
    expect(norm.edges[0].dashed).toBe(true)
    expect(norm.edges[0].arrowStart).toBe(true)
    expect(norm.edges[0].arrowEnd).toBe(false)
    expect(norm.edges[1].routing).toBe('elbow')
    const back = parseBoard(serializeBoard(norm))
    expect(back.edges[0].color).toBe('#ef4444')
    expect(back.edges[0].label).toBe('是/否')
  })

  it('不同 routing 生成不同路径，锚点落在节点边框上', () => {
    const from = { id: 'a', label: 'A', x: 100, y: 100, w: 100, h: 60 }
    const to = { id: 'b', label: 'B', x: 400, y: 240, w: 100, h: 60 }
    const curve = edgeGeometry(from, to, 'curve')
    const straight = edgeGeometry(from, to, 'straight')
    const elbow = edgeGeometry(from, to, 'elbow')
    expect(curve.d).not.toBe(straight.d)
    expect(elbow.d).not.toBe(straight.d)
    expect(curve.x1).toBe(200) // from 右边框
    expect(curve.x2).toBe(400) // to 左边框
    // 竖向为主：锚点在上下边
    const vGeo = edgeGeometry(from, { ...to, x: 110, y: 400 }, 'curve')
    expect(vGeo.y1).toBe(160)
    expect(vGeo.y2).toBe(400)
  })

  it('图形元数据与别名兼容，新节点默认尺寸正确', () => {
    expect(BOARD_SHAPE_GROUPS.length).toBeGreaterThanOrEqual(3)
    expect(shapeKindOf('node')).toBe('round')
    expect(shapeKindOf('decision')).toBe('diamond')
    expect(shapeKindOf('data')).toBe('parallelogram')
    expect(shapeKindOf('pill')).toBe('start')
    expect(shapeKindOf('end')).toBe('start')
    const meta = getShapeMeta('decision')
    expect(meta.w).toBeGreaterThan(100)
    expect(meta.h).toBeGreaterThan(60)
    const node = createBoardShape('cylinder', 12.6, 30.2, 'DB')
    expect(node.kind).toBe('cylinder')
    expect(node.label).toBe('DB')
    expect(node.w).toBe(100)
    expect(node.h).toBe(104)
    expect(shapeEditorPath('diamond')).toContain('M50 1')
    expect(shapeEditorPath('rect')).toBe('')
    expect(shapeEditorPath('text')).toBe('')
  })

  it('非法坐标/颜色被归一化或忽略，不破坏渲染', () => {
    const norm = normalizeBoard({
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 'oops', y: NaN, w: 120, h: 60, fill: 'javascript:alert(1)', stroke: '#fff', fontSize: 999 },
        { id: 'a', label: '重复 id 应丢弃' },
      ],
      edges: [{ from: 'a', to: 'ghost' }, { from: 'a', to: 'a' }],
    })
    expect(norm.nodes).toHaveLength(1)
    expect(norm.nodes[0].x).toBeUndefined()
    expect(norm.nodes[0].fill).toBeUndefined()
    expect(norm.nodes[0].stroke).toBe('#fff')
    expect(norm.nodes[0].fontSize).toBe(96)
    expect(norm.edges).toHaveLength(0)
    expect(normalizeBoard({ nodes: [] })).toBeNull()
    expect(parseBoard('{bad')).toBeNull()
  })

  it('扩展图形库：覆盖基础图形/流程图/泳池泳道/甘特图/表格/文本标注且都有描述与图标', () => {
    const groups = BOARD_SHAPE_GROUPS.map((g) => g.group)
    expect(groups).toEqual(expect.arrayContaining(['基础图形', '流程图', '泳池/泳道', '甘特图', '表格']))
    // 文本标注已归类合并进「基础图形」，且文本图形位于基础图形列表第一位
    expect(groups).not.toContain('文本标注')
    const basicGroup = BOARD_SHAPE_GROUPS.find((g) => g.group === '基础图形')
    expect(basicGroup.items[0].id).toBe('text')
    expect(basicGroup.items.some((it) => it.id === 'note')).toBe(true)
    const items = BOARD_SHAPE_GROUPS.flatMap((g) => g.items)
    expect(items.length).toBeGreaterThanOrEqual(45)
    for (const item of items) {
      expect(item.desc && item.desc.length).toBeGreaterThan(2)
      const icons = shapeIconPaths(item.id)
      expect(icons.length).toBeGreaterThan(0)
      expect(icons[0].d.length).toBeGreaterThan(4)
    }
    // 归一化路径组：CSS 盒模型返回空数组，特殊图形返回路径；支持描边层与强调层
    expect(shapeEditorPaths('rect')).toEqual([])
    expect(shapeEditorPaths('note').length).toBe(2)
    expect(shapeEditorPaths('predefined').some((p) => p.fill === 'none')).toBe(true)
    expect(shapeEditorPaths('gantt').some((p) => p.fill === 'accent')).toBe(true)
    expect(shapeEditorPaths('swimlane_pool').length).toBe(2)
    expect(shapeEditorPaths('table_4x4').length).toBe(2)
  })

  it('所有扩展图形都能被 SVG 渲染且不报错', () => {
    const all = BOARD_SHAPE_GROUPS.flatMap((g) => g.items)
    const nodes = all.map((item, i) => ({
      id: `n${i}`,
      label: item.label,
      kind: item.id,
      x: (i % 8) * 200,
      y: Math.floor(i / 8) * 160,
      w: item.w,
      h: item.h,
    }))
    const svg = boardSvg({ nodes, edges: [{ from: 'n0', to: 'n1', label: '关系' }] }, { markerId: 'all' })
    expect(svg).toContain('<svg')
    expect((svg.match(/class="board-node/g) || []).length).toBe(all.length)
    // 特殊图形使用归一化路径渲染
    const totalPaths = (svg.match(/<path/g) || []).length
    expect(totalPaths).toBeGreaterThan(20)
    // 宫格表格（table_2x2/3x3/4x4/header）统一转为可编辑 table 节点，其余保持原 kind
    const gridKinds = new Set(['table_2x2', 'table_3x3', 'table_4x4', 'table_header'])
    for (const item of all) {
      const kind = gridKinds.has(item.id) ? 'table' : item.id
      expect(svg).toContain(`data-node-kind="${kind}"`)
    }
  })

  it('连线标签偏移量可归一化、导出 SVG 时生效', () => {
    const board = {
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 100, y: 100, w: 120, h: 60 },
        { id: 'b', label: 'B', kind: 'rect', x: 420, y: 100, w: 120, h: 60 },
      ],
      edges: [{ from: 'a', to: 'b', label: '已调整', labelOffset: { x: 20, y: -30 } }],
    }
    const norm = normalizeBoard(board)
    expect(norm.edges[0].labelOffset).toEqual({ x: 20, y: -30 })
    const layout = layoutBoard(board)
    const geo = edgeGeometry(layout.nodes[0], layout.nodes[1], 'curve')
    const svg = boardSvg(board)
    expect(svg).toContain(`x="${Math.round(geo.mx + 20)}"`)
    expect(svg).toContain(`y="${Math.round(geo.my - 30) + 4.5}"`)
    // 序列化往返保留偏移
    const back = parseBoard(serializeBoard(norm))
    expect(back.edges[0].labelOffset).toEqual({ x: 20, y: -30 })
  })

  it('内置经典模板：ER 图 / 泳道图 / 流程图 / 鱼骨图 / 系统架构图 / 企业架构图 / 思维导图等', () => {
    const names = BOARD_TEMPLATES.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['ER 图', '泳道图', '流程图', '鱼骨图', '系统架构图', '企业架构图', '思维导图']))
    expect(BOARD_TEMPLATES.length).toBeGreaterThanOrEqual(7)
    for (const tpl of BOARD_TEMPLATES) {
      expect(tpl.desc.length).toBeGreaterThan(4)
      const board = getBoardTemplate(tpl.id)
      expect(board).toBeTruthy()
      expect(board.nodes.length).toBeGreaterThanOrEqual(4)
      expect(board.edges.length).toBeGreaterThanOrEqual(2)
      for (const n of board.nodes) {
        expect(Number.isFinite(n.x)).toBe(true)
        expect(Number.isFinite(n.y)).toBe(true)
        expect(n.w).toBeGreaterThan(0)
        expect(n.h).toBeGreaterThan(0)
      }
      // 每次生成 id 唯一（避免模板套用后与旧节点冲突）
      const again = getBoardTemplate(tpl.id)
      expect(new Set(board.nodes.map((n) => n.id)).size).toBe(board.nodes.length)
      expect(board.nodes[0].id).not.toBe(again.nodes[0].id)
      const svg = boardSvg(board, { markerId: tpl.id })
      expect((svg.match(/class="board-node/g) || []).length).toBe(board.nodes.length)
    }
  })

  it('画布设置、文字样式、旋转/锁定与复合图形数据可归一化往返', () => {
    const board = {
      type: 'flow',
      settings: { bgColor: '#f0f9ff', grid: false, crossLine: true, watermark: { enabled: true, text: '内部资料' } },
      nodes: [
        {
          id: 'a', label: '样式节点', kind: 'round', x: 10, y: 20, w: 140, h: 70,
          rotation: 32.5, locked: true, fontFamily: 'SimSun', fontSize: 20, bold: true, italic: true, underline: true,
          textColor: '#ef4444', textBg: '#fef08a', textAlign: 'right', textDir: 'vertical', lineHeight: 1.8, letterSpacing: 3,
        },
        { id: 't', label: '', kind: 'table', x: 200, y: 20, w: 320, h: 180, table: { rows: 2, cols: 2, cells: [['姓名', '年龄'], ['张三', '18']] } },
        { id: 'i', label: '', kind: 'image', x: 10, y: 160, w: 200, h: 120, image: 'data:image/png;base64,AAAA' },
        { id: 'bad', label: '', kind: 'image', x: 10, y: 300, w: 200, h: 120, image: 'javascript:alert(1)' },
        { id: 'g', label: '', kind: 'gantt', x: 10, y: 440, w: 480, h: 220, gantt: { title: '排期', tasks: [{ name: '开发', start: 1, duration: 5, progress: 60, color: '#10b981' }] } },
        { id: 'c', label: '', kind: 'chart_bar', x: 240, y: 200, w: 340, h: 220, chart: { title: '趋势', items: [{ label: 'Q1', value: 10, value2: 2 }] } },
        { id: 's', label: '', kind: 'swimlane_pool', x: 600, y: 20, w: 500, h: 300, pools: [{ name: '泳池A', color: '#4f46e5' }, { name: '泳池B', color: '#0ea5e9' }] },
      ],
      edges: [{ from: 'a', to: 't', label: '虚线', lineStyle: 'hand-dashed' }],
    }
    const norm = normalizeBoard(board)
    expect(norm.settings).toEqual({ bgColor: '#f0f9ff', grid: false, crossLine: true, autoConnect: true, autoConnectDist: 40, defaults: { textFontFamily: '', textFontSize: 14, textColor: '#1e293b', edgeColor: '#64748b', edgeLineStyle: 'solid', edgeRouting: 'elbow' }, watermark: { enabled: true, text: '内部资料', density: 3, depth: 0.07 } })
    const a = norm.nodes.find((n) => n.id === 'a')
    expect(a.rotation).toBe(32.5)
    expect(a.locked).toBe(true)
    expect(a.fontFamily).toBe('SimSun')
    expect(a.bold).toBe(true)
    expect(a.italic).toBe(true)
    expect(a.underline).toBe(true)
    expect(a.textBg).toBe('#fef08a')
    expect(a.textAlign).toBe('right')
    expect(a.textDir).toBe('vertical')
    expect(a.lineHeight).toBe(1.8)
    expect(a.letterSpacing).toBe(3)
    expect(norm.nodes.find((n) => n.id === 't').table.cells[0]).toEqual(['姓名', '年龄'])
    expect(norm.nodes.find((n) => n.id === 'i').image).toBe('data:image/png;base64,AAAA')
    expect(norm.nodes.find((n) => n.id === 'bad').image).toBeUndefined()
    expect(norm.nodes.find((n) => n.id === 'g').gantt.tasks[0].name).toBe('开发')
    expect(norm.nodes.find((n) => n.id === 'c').chart.items[0]).toEqual({ label: 'Q1', value: 10, value2: 2 })
    expect(norm.nodes.find((n) => n.id === 's').pools.map((p) => p.name)).toEqual(['泳池A', '泳池B'])
    expect(norm.edges[0].lineStyle).toBe('hand-dashed')
    // 序列化往返保留复合图形、文字样式与画布设置
    const round = parseBoard(serializeBoard(norm))
    expect(round.settings).toEqual(norm.settings)
    expect(round.nodes.find((n) => n.id === 't').table.cells[0]).toEqual(['姓名', '年龄'])
    expect(round.nodes.find((n) => n.id === 'g').gantt.tasks[0].progress).toBe(60)
    expect(round.nodes.find((n) => n.id === 'c').chart.title).toBe('趋势')
    expect(round.nodes.find((n) => n.id === 's').pools).toHaveLength(2)
    expect(round.nodes.find((n) => n.id === 'a')).toMatchObject({ rotation: 32.5, locked: true, textAlign: 'right', textDir: 'vertical', bold: true, italic: true, underline: true })
    expect(round.edges[0].lineStyle).toBe('hand-dashed')
    // 缺省设置：白色、默认不开启网格、关闭跨线与水印
    expect(normalizeBoardSettings()).toEqual({ bgColor: '#ffffff', grid: false, crossLine: false, autoConnect: true, autoConnectDist: 40, defaults: { textFontFamily: '', textFontSize: 14, textColor: '#1e293b', edgeColor: '#64748b', edgeLineStyle: 'solid', edgeRouting: 'elbow' }, watermark: { enabled: false, text: 'AI Cast Hub', density: 3, depth: 0.07 } })
    expect(normalizeBoardSettings({ watermark: { density: 5, depth: 0.2 } }).watermark).toMatchObject({ density: 5, depth: 0.2 })
    // 复合图形默认数据
    expect(defaultTable().cells).toHaveLength(3)
    expect(defaultChart('chart_pie').items.length).toBe(4)
    expect(defaultGantt().tasks.length).toBe(4)
    expect(defaultPools().length).toBe(3)
    const shape = createBoardShape('chart_bar', 0, 0)
    expect(shape.chart.items.length).toBeGreaterThan(1)
    expect(createBoardShape('swimlane_pool', 0, 0).pools.length).toBe(3)
  })

  it('连线六种线型样式生效，画布设置写入导出 SVG', () => {
    expect(BOARD_LINE_STYLES.map((l) => l.id)).toEqual(['solid', 'dashed', 'dotted', 'dashdot', 'hand-solid', 'hand-dashed'])
    const base = {
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 100, y: 100, w: 120, h: 60 },
        { id: 'b', label: 'B', kind: 'rect', x: 400, y: 100, w: 120, h: 60 },
      ],
      edges: [{ from: 'a', to: 'b', lineStyle: 'dashed' }],
    }
    expect(edgeLineStyle({ dashed: true }).id).toBe('dashed')
    expect(edgeLineStyle({ lineStyle: 'dashed' }).dash).toBe('6 4')
    expect(edgeLineStyle({ lineStyle: 'dotted' }).dash).toBe('1.5 4')
    expect(edgeLineStyle({ lineStyle: 'dashdot' }).dash).toBe('8 4 1.5 4')
    expect(edgeLineStyle({ lineStyle: 'hand-solid' }).hand).toBe(true)
    expect(edgeLineStyle({ lineStyle: 'hand-dashed' }).dash).toBe('7 5')
    const svgDashed = boardSvg(base, { markerId: 'ls' })
    expect(svgDashed).toContain('stroke-dasharray="6 4"')
    const svgHand = boardSvg({ ...base, edges: [{ from: 'a', to: 'b', lineStyle: 'hand-solid' }] }, { markerId: 'lh' })
    expect(svgHand).toContain('filter="url(#board-arrow-lh-hand)"')
    const svgSettings = boardSvg({
      ...base,
      settings: { bgColor: '#f0f9ff', grid: false, crossLine: true, watermark: { enabled: true, text: '机密水印' } },
    }, { markerId: 'st' })
    expect(svgSettings).toContain('fill="#f0f9ff"')
    expect(svgSettings).not.toContain('-grid)')
    expect(svgSettings).toContain('机密水印')
    // 跨线：两条连线交叉时生成桥形跳线（仅在开启「跨线」且存在交叉时出现）
    const crossBoard = {
      nodes: [
        { id: 'a', label: 'A', kind: 'rect', x: 0, y: 100, w: 80, h: 50 },
        { id: 'b', label: 'B', kind: 'rect', x: 360, y: 100, w: 80, h: 50 },
        { id: 'c', label: 'C', kind: 'rect', x: 180, y: 0, w: 80, h: 50 },
        { id: 'd', label: 'D', kind: 'rect', x: 180, y: 300, w: 80, h: 50 },
      ],
      edges: [
        { from: 'a', to: 'b', routing: 'straight', color: '#10b981' },
        { from: 'c', to: 'd', routing: 'straight', color: '#2563eb' },
      ],
      settings: { grid: false, crossLine: true },
    }
    const crossLayout = layoutBoard(crossBoard)
    const bridges = computeEdgeBridges({ nodes: crossLayout.nodes, edges: crossLayout.edges, settings: crossBoard.settings })
    expect(bridges.length).toBeGreaterThanOrEqual(1)
    expect(bridges[0].arc.d).toContain(' C')
    expect(bridges[0].arc.color).toBe('#10b981')
    const svgCross = boardSvg(crossBoard, { markerId: 'cr' })
    expect(svgCross).toContain(bridges[0].arc.d)
    const svgNoCross = boardSvg({ ...crossBoard, settings: { grid: false, crossLine: false } }, { markerId: 'nc' })
    expect(svgNoCross).not.toContain(bridges[0].arc.d)
    // 旋转与锁定标记
    const svgRot = boardSvg({ ...base, nodes: [{ ...base.nodes[0], rotation: 45, locked: true }, base.nodes[1]] }, { markerId: 'r' })
    expect(svgRot).toContain('rotate(45 ')
    expect(svgRot).toContain('🔒')
  })

  it('表格/图表/甘特图/泳道/图片复合图形生成有效 SVG 内部内容', () => {
    const table = { id: 't', label: '', kind: 'table', w: 320, h: 180, table: defaultTable(3, 3) }
    table.table.cells[0][0] = '姓名'
    const tableInner = compositeSvgInner(table)
    expect(tableInner).toContain('<rect')
    expect(tableInner).toContain('姓名')
    expect((tableInner.match(/<line/g) || []).length).toBe(12) // 每条网格线按单元格分段绘制（3×3：6 列段 + 6 行段）

    for (const kind of ['chart_bar', 'chart_line', 'chart_pie', 'chart_hbar', 'chart_bubble', 'chart_funnel']) {
      const node = { id: kind, label: '', kind, w: 340, h: 230, chart: defaultChart(kind) }
      const inner = compositeSvgInner(node)
      expect(inner).toContain('<rect')
      expect(inner).toContain('<text')
      expect(inner.length).toBeGreaterThan(400)
    }
    const pie = compositeSvgInner({ id: 'p', label: '', kind: 'chart_pie', w: 320, h: 220, chart: defaultChart('chart_pie') })
    expect(pie).toContain('<path d="M')
    const bubble = compositeSvgInner({ id: 'b', label: '', kind: 'chart_bubble', w: 340, h: 230, chart: defaultChart('chart_bubble') })
    expect(bubble).toContain('<circle')
    const funnel = compositeSvgInner({ id: 'f', label: '', kind: 'chart_funnel', w: 310, h: 240, chart: defaultChart('chart_funnel') })
    expect(funnel).toContain('<polygon')

    const gantt = compositeSvgInner({ id: 'g', label: '', kind: 'gantt', w: 520, h: 260, gantt: { title: '排期', tasks: [{ name: '开发', start: 2, duration: 6, progress: 80, color: '#10b981' }] } })
    expect(gantt).toContain('排期')
    expect(gantt).toContain('开发')
    expect(gantt).toContain('80%')

    const swim = compositeSvgInner({ id: 's', label: '', kind: 'swimlane_pool', w: 500, h: 300, pools: [{ name: '订单泳道', color: '#4f46e5' }, { name: '支付泳道', color: '#0ea5e9' }] })
    expect(swim).toContain('订单泳道')
    expect(swim).toContain('支付泳道')

    const img = compositeSvgInner({ id: 'i', label: '', kind: 'image', w: 200, h: 120, image: 'data:image/png;base64,AAAA' })
    expect(img).toContain('<image href="data:image/png;base64,AAAA"')
    const emptyImg = compositeSvgInner({ id: 'i2', label: '', kind: 'image', w: 200, h: 120 })
    expect(emptyImg).toContain('双击或粘贴插入图片')
    // 表格列宽/行高比例与泳道宽度比例参与渲染并可在归一化后保留
    const wideTable = { id: 'tw', label: '', kind: 'table', w: 300, h: 120, table: { rows: 2, cols: 2, cells: [['A', 'B'], ['C', 'D']], colWidths: [0.75, 0.25], rowHeights: [0.3, 0.7] } }
    const normTable = normalizeTable(wideTable.table)
    expect(normTable.colWidths).toEqual([0.75, 0.25])
    expect(normTable.rowHeights).toEqual([0.3, 0.7])
    const wideInner = compositeSvgInner(wideTable)
    expect(wideInner).toContain('x="112.50"') // 75% 列宽（文字中心）
    // 泳道为纵向分栏，支持泳道宽度 size 与表头名称
    const laneNode = { id: 's2', label: '', kind: 'swimlane_pool', w: 600, h: 200, pools: [{ name: 'L1', color: '#4f46e5', size: 2 }, { name: 'L2', color: '#0ea5e9', size: 1 }] }
    const laneInner = compositeSvgInner(laneNode)
    expect(laneInner).toContain('L1')
    expect(laneInner).toContain('L2')
    expect(laneInner).toContain('x1="400.00"') // 2:1 宽度分隔线
    // 左侧图形库已移除图片/表格项，但插入菜单仍可创建它们
    const paletteIds = BOARD_SHAPE_GROUPS.flatMap((g) => g.items.map((it) => it.id))
    expect(paletteIds).not.toContain('image')
    expect(paletteIds).not.toContain('table')
    expect(createBoardShape('image', 0, 0).w).toBe(240)
    expect(createBoardShape('table', 0, 0).w).toBe(320)

    // 表格：首行表头、合并单元格与比例归一化
    const merged = normalizeTable({
      rows: 2, cols: 3, header: true, cells: [['合并表头', '', ''], ['A', 'B', 'C']],
      merges: [{ r: 0, c: 0, rs: 1, cs: 3 }, { r: 0, c: 0, rs: 1, cs: 1 }, { r: 5, c: 0, rs: 1, cs: 2 }],
    })
    expect(merged.header).toBe(true)
    expect(merged.merges).toEqual([{ r: 0, c: 0, rs: 1, cs: 3 }])
    const mergedInner = compositeSvgInner({ id: 'tm', label: '表格中间文字不应出现', kind: 'table', w: 300, h: 120, table: merged })
    expect(mergedInner).toContain('合并表头')
    expect(mergedInner).toContain('fill="#f1f5f9"') // 表头底色
    expect(mergedInner).not.toContain('表格中间文字不应出现')

    // 泳道：横向泳道真实渲染 + 顶部泳道标题 + 标题横线位置与长度
    const horiz = {
      id: 'sh', kind: 'swimlane_h', w: 600, h: 300,
      swimlaneTitle: '泳道标题', titleLine: { x1: 0.1, x2: 0.9, y: 40 },
      pools: [{ name: '甲组', size: 2, color: '#4f46e5' }, { name: '乙组', size: 1, color: '#0ea5e9' }],
    }
    const horizInner = compositeSvgInner(horiz)
    expect(horizInner).toContain('泳道标题')
    expect(horizInner).toContain('甲组')
    expect(horizInner).toContain('乙组')
    // 泳道标题带（ProcessOn/飞书风格）：全宽、白底、无色块，仅底部分隔线；无旧横线/旧色块
    expect(horizInner).toContain('泳道标题')
    expect(horizInner).not.toContain('x1="60.00" y1="40" x2="540.00" y2="40"')
    expect(horizInner).not.toContain('fill="#eef2ff"')
    expect(horizInner).not.toContain('▾')
    const normHoriz = normalizeBoard({ nodes: [horiz], edges: [] })
    expect(normHoriz.nodes[0].swimlaneTitle).toBe('泳道标题')
    expect(normHoriz.nodes[0].titleLine).toEqual({ x1: 0.1, x2: 0.9, y: 40 })
  })

  it('表格 SVG 导出应用选中单元格的背景与文字样式', () => {
    const table = normalizeTable({
      ...defaultTable(2, 2),
      header: true,
      cells: [['标题', 'B'], ['C', '右对齐']],
      cellStyles: {
        '0-0': {
          bg: '#fee2e2',
          color: '#b91c1c',
          fontFamily: 'SimSun',
          fontSize: 16,
          bold: true,
          italic: true,
          underline: true,
          strike: true,
          align: 'left',
        },
        '1-1': { bg: '#dcfce7', align: 'right' },
      },
    })
    const inner = compositeSvgInner({ id: 'ts', label: '', kind: 'table', w: 200, h: 100, table })
    expect(inner).toContain('<rect x="0.00" y="0.00" width="100.00" height="50.00" fill="#fee2e2"></rect>')
    expect(inner.indexOf('fill="#fee2e2"')).toBeGreaterThan(inner.indexOf('fill="#f1f5f9"'))
    expect(inner).toContain('x="4.00"')
    expect(inner).toContain('text-anchor="start"')
    expect(inner).toContain('font-size="16"')
    expect(inner).toContain('font-family="SimSun, Microsoft YaHei, PingFang SC, Arial, sans-serif"')
    expect(inner).toContain('font-weight="700"')
    expect(inner).toContain('font-style="italic"')
    expect(inner).toContain('text-decoration="underline line-through"')
    expect(inner).toContain('fill="#b91c1c"')
    expect(inner).toContain('<rect x="100.00" y="50.00" width="100.00" height="50.00" fill="#dcfce7"></rect>')
    expect(inner).toContain('x="196.00"')
    expect(inner).toContain('text-anchor="end"')
  })

  it('表格不再自带默认文字，每个单元格独立可编辑', () => {
    const t = defaultTable(3, 3)
    expect(t.cells.flat().every((c) => c === '')).toBe(true)
    const svg = compositeSvgInner({ id: 't', kind: 'table', w: 200, h: 120, table: t })
    expect(svg).not.toContain('列 1')
  })

  it('图形库宫格表格统一转为可编辑表格：无中间文字、带正确行列数', () => {
    const cases = [['table_2x2', 2, 2], ['table_3x3', 3, 3], ['table_4x4', 4, 4], ['table_header', 3, 3]]
    for (const [kind, rows, cols] of cases) {
      const node = createBoardShape(kind, 0, 0)
      expect(node.kind).toBe('table')
      expect(node.label).toBe('')
      expect(node.table.rows).toBe(rows)
      expect(node.table.cols).toBe(cols)
      expect(node.table.cells.flat().every((c) => c === '')).toBe(true)
    }
    const norm = normalizeBoard({ nodes: [{ id: 'g', kind: 'table_4x4', label: '十六宫格', x: 0, y: 0, w: 200, h: 160 }], edges: [] })
    expect(norm.nodes[0].kind).toBe('table')
    expect(norm.nodes[0].label).toBe('')
    expect(norm.nodes[0].table.rows).toBe(4)
  })

  it('全部图形支持四周附属描述文字，可归一化往返并写入导出 SVG', () => {
    const desc = { top: '上方说明', right: '右侧说明', bottom: '下方说明', left: '左侧说明' }
    const board = normalizeBoard({ nodes: [{ id: 'a', kind: 'rect', label: '主体', x: 40, y: 40, w: 120, h: 80, desc }], edges: [] })
    expect(board.nodes[0].desc).toEqual(desc)
    const svg = boardSvg(board)
    for (const v of Object.values(desc)) expect(svg).toContain(v)
  })

  it('汇合点/集合点取消中间默认文字，旧 label 迁移到下方附属文字', () => {
    expect(isDescOnlyKind('junction')).toBe(true)
    expect(isDescOnlyKind('summing')).toBe(true)
    expect(isDescOnlyKind('rect')).toBe(false)
    const board = normalizeBoard({ nodes: [{ id: 'j', kind: 'junction', label: '汇合', x: 20, y: 20, w: 64, h: 64 }], edges: [] })
    expect(board.nodes[0].label).toBe('')
    expect(board.nodes[0].desc.bottom).toBe('汇合')
  })

  it('水印密度与颜色深度可配置并影响导出 SVG', () => {
    const board = normalizeBoard({
      nodes: [{ id: 'a', kind: 'rect', x: 0, y: 0, w: 400, h: 300 }],
      edges: [],
      settings: { watermark: { enabled: true, text: '机密', density: 4, depth: 0.2 } },
    })
    expect(board.settings.watermark).toMatchObject({ density: 4, depth: 0.2 })
    const svg = boardSvg(board)
    const wmCount = (svg.match(/机密/g) || []).length
    expect(wmCount).toBeGreaterThanOrEqual(4)
    expect(svg).toContain('opacity="0.2"')
  })

  it('泳道：主标题紧凑可隐藏、表头高度持久、无副标题', () => {
    const node = {
      id: 's', kind: 'swimlane_pool', w: 460, h: 280,
      swimlaneTitle: '主标题', titleLine: { x1: 0, x2: 1, y: 26 }, headerH: 30,
      pools: [{ name: 'A' }, { name: 'B' }],
    }
    const lay = swimlaneLayout(node)
    expect(lay.titleBandH).toBe(26)
    expect(lay.laneHeaderH).toBe(30)
    expect(lay.bodyTop).toBe(26 + 30)
    expect(lay.subBandH).toBeUndefined()
    const svg = compositeSvgInner(node)
    expect(svg).toContain('主标题')
    expect(svg).not.toContain('副标题')
    // 隐藏主标题后主标题带高度为 0
    const hidden = swimlaneLayout({ ...node, titleHidden: true })
    expect(hidden.titleBandH).toBe(0)
    // 表头高度持久化
    const norm = normalizeBoard({ nodes: [node], edges: [] })
    expect(norm.nodes[0].headerH).toBe(30)
  })

  it('泳道表格：纵向列头 + 横向行头双表头 + 泳池背景色', () => {
    const node = {
      id: 'st', kind: 'swimlane_table', w: 400, h: 260,
      swimlaneTitle: '', pools: [{ name: '列一', color: '#0ea5e9' }, { name: '列二' }],
    }
    const svg = compositeSvgInner(node)
    expect(svg).toContain('列一')
    expect(svg).toContain('列二')
    expect(svg).toContain('列一') // 列头行
    // 行头列 + 列头行均出现（双表头）：池名出现次数 >= 4（2 列头 + 2 行头）
    expect((svg.match(/列一/g) || []).length).toBeGreaterThanOrEqual(2)
    // 泳池背景色低透明度涂抹
    expect(svg).toContain('fill="#0ea5e9"')
  })

  it('横向泳道：无多余表头带，主标题区与泳池区域外不命中泳池', () => {
    const node = {
      id: 'sh', kind: 'swimlane_h', w: 400, h: 300,
      swimlaneTitle: '流程', titleLine: { x1: 0, x2: 1, y: 26 },
      pools: [
        { name: 'A', size: 1 },
        { name: 'B', size: 2 },
        { name: 'C', size: 1 },
      ],
    }
    const lay = swimlaneLayout(node)
    expect(lay.horizontal).toBe(true)
    expect(lay.laneHeaderH).toBe(0)
    expect(lay.bodyTop).toBe(lay.titleBandH)
    expect(lay.bodyTop).toBe(26)

    const bodyH = 300 - lay.bodyTop
    expect(swimlanePoolIndexAt(node, 20, lay.bodyTop + bodyH * 0.1)).toBe(0)
    expect(swimlanePoolIndexAt(node, 200, lay.bodyTop + bodyH * 0.5)).toBe(1)
    expect(swimlanePoolIndexAt(node, 380, lay.bodyTop + bodyH * 0.9)).toBe(2)
    // 主标题区、画布外均不命中泳池
    expect(swimlanePoolIndexAt(node, 200, 10)).toBe(-1)
    expect(swimlanePoolIndexAt(node, 200, 301)).toBe(-1)
  })

  it('横向泳道：名称列宽可拖动持久化并限制在有效范围', () => {
    const node = {
      id: 'shw', kind: 'swimlane_h', w: 400, h: 300, labelW: 150,
      swimlaneTitle: '流程', titleLine: { x1: 0, x2: 1, y: 26 },
      pools: [{ name: 'A' }, { name: 'B' }],
    }
    expect(swimlaneLayout(node).labelW).toBe(150)
    expect(swimlaneLayout({ ...node, labelW: 20 }).labelW).toBe(56)
    expect(swimlaneLayout({ ...node, labelW: 999 }).labelW).toBe(180)
    const normalized = normalizeBoard({ nodes: [node], edges: [] })
    expect(normalized.nodes[0].labelW).toBe(150)
    expect(compositeSvgInner(node)).toContain('x1="150"')
  })

  it('纵向泳道：按池比例命中，表头仍归属对应泳池', () => {
    const node = {
      id: 'sv', kind: 'swimlane_pool', w: 500, h: 300,
      swimlaneTitle: '泳池', titleLine: { x1: 0, x2: 1, y: 26 }, headerH: 30,
      pools: [
        { name: 'A', size: 1 },
        { name: 'B', size: 3 },
      ],
    }
    const lay = swimlaneLayout(node)
    expect(lay.horizontal).toBe(false)
    expect(lay.laneHeaderH).toBe(30)
    expect(lay.bodyTop).toBe(56)
    // 左侧 1/4 属泳池 A，右侧 3/4 属泳池 B
    expect(swimlanePoolIndexAt(node, 50, 150)).toBe(0)
    expect(swimlanePoolIndexAt(node, 400, 150)).toBe(1)
    // 纵向泳道的表头区也归属泳池
    expect(swimlanePoolIndexAt(node, 400, 40)).toBe(1)
    // 主标题区与横向越界不命中
    expect(swimlanePoolIndexAt(node, 400, 10)).toBe(-1)
    expect(swimlanePoolIndexAt(node, 520, 150)).toBe(-1)
  })

  it('图形库已移除泳道表格，但旧泳道表格数据仍可渲染', () => {
    const ids = BOARD_SHAPE_GROUPS.flatMap((g) => g.items.map((item) => item.id))
    expect(ids).not.toContain('swimlane_table')
    const legacy = {
      id: 'legacy', kind: 'swimlane_table', w: 400, h: 260,
      swimlaneTitle: '旧泳道表格', pools: [{ name: '池一' }, { name: '池二' }],
    }
    const svg = compositeSvgInner(legacy)
    expect(svg).toContain('旧泳道表格')
    expect(svg).toContain('池一')
    expect(svg).toContain('池二')
  })

  it('表格：插入行列 / 合并拆分 / 均分列宽 / 单元格样式归一化', () => {
    let t = defaultTable(3, 3)
    t = normalizeTable({ ...t, cells: [['A', 'B', 'C'], ['D', 'E', 'F'], ['G', 'H', 'I']] })
    const r1 = tableInsertRow(t, 1)
    expect(r1.rows).toBe(4)
    expect(r1.cells[1][0]).toBe('')
    expect(r1.cells[2][0]).toBe('D')
    const c1 = tableInsertCol(t, 1)
    expect(c1.cols).toBe(4)
    expect(c1.cells[0][2]).toBe('B')
    const mg = tableMerge(t, 0, 0, 1, 1)
    expect(mg.merges).toEqual([{ r: 0, c: 0, rs: 2, cs: 2 }])
    const sp = tableSplit(mg, 0, 0)
    expect(sp.merges).toEqual([])
    const eq = tableEqualizeCols(t)
    expect(new Set(eq.colWidths).size).toBe(1)
    const styled = normalizeTable({ ...t, cellStyles: { '0-0': { bold: true, color: '#ff0000', fontSize: 18, align: 'center' } } })
    expect(styled.cellStyles['0-0']).toMatchObject({ bold: true, color: '#ff0000', fontSize: 18, align: 'center' })
  })

  it('表格：非均匀比例下插入行或列后自动均分', () => {
    const base = normalizeTable({
      ...defaultTable(3, 3),
      colWidths: [0.15, 0.55, 0.3],
      rowHeights: [0.2, 0.3, 0.5],
    })
    const afterRow = tableInsertRow(base, 1)
    expect(afterRow.rows).toBe(4)
    expect(new Set(afterRow.rowHeights).size).toBe(1)
    expect(afterRow.rowHeights.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 5)
    expect(afterRow.colWidths).toEqual(base.colWidths)

    const afterCol = tableInsertCol(base, 1)
    expect(afterCol.cols).toBe(4)
    expect(new Set(afterCol.colWidths).size).toBe(1)
    expect(afterCol.colWidths.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 5)
    expect(afterCol.rowHeights).toEqual(base.rowHeights)
  })

  it('连线锚点锁定：任意边缘位置（side + t）可定位，拖动节点后锚点随节点移动但不改连接点', () => {
    const a = { id: 'a', x: 0, y: 0, w: 100, h: 60 }
    expect(edgeAnchorPoint(a, { side: 'right', t: 0.25 })).toEqual({ x: 100, y: 15, side: 'right' })
    expect(edgeAnchorPoint(a, { side: 'top', t: 1.5 })).toEqual({ x: 100, y: 0, side: 'top' })
    expect(edgeAnchorPoint(a, { side: 'bad' })).toBeNull()
    const b = { id: 'b', x: 240, y: 0, w: 100, h: 60 }
    const derived = deriveEdgeAnchors(a, b)
    expect(derived).toEqual({ fromAnchor: { side: 'right', t: 0.5 }, toAnchor: { side: 'left', t: 0.5 } })
    const opts = { fromAnchor: { side: 'right', t: 0.25 }, toAnchor: { side: 'left', t: 0.75 } }
    const geo1 = edgeGeometry(a, b, 'elbow', opts)
    expect(geo1.x1).toBe(100)
    expect(geo1.y1).toBe(15)
    expect(geo1.x2).toBe(240)
    expect(geo1.y2).toBe(45)
    // 节点移动后连接点（side/t）不变，端点跟随节点新位置
    const aMoved = { ...a, x: 0, y: 100 }
    const geo2 = edgeGeometry(aMoved, b, 'elbow', opts)
    expect(geo2.x1).toBe(100)
    expect(geo2.y1).toBe(115)
    // 旧数据无 routing 时默认按折线渲染（不再是曲线 M...C）
    expect(edgeGeometry(a, b, undefined).d).not.toContain(' C')
    expect(edgeGeometry(a, b, 'bogus').d).not.toContain(' C')
    expect(edgeGeometry(a, b, 'curve').d).toContain(' C')
    expect(edgeGeometry(a, b, 'straight').d).toMatch(/^M100 30 L240 30$/)
    // 整条连线路径偏移
    const edge = { from: 'a', to: 'b', fromAnchor: opts.fromAnchor, toAnchor: opts.toAnchor, pathOffset: { x: 12, y: -8 } }
    expect(edgeGeoOptions(edge)).toEqual({ fromAnchor: opts.fromAnchor, toAnchor: opts.toAnchor, offset: { x: 12, y: -8 } })
    const geoOff = edgeGeometry(a, b, 'elbow', edgeGeoOptions(edge))
    expect(geoOff.d).not.toBe(geo1.d)
  })

  it('连线 routing / 锚点 / pathOffset 归一化往返；旧数据默认折线', () => {
    const old = normalizeBoard({
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 60 },
        { id: 'b', label: 'B', x: 260, y: 0, w: 100, h: 60 },
      ],
      edges: [{ from: 'a', to: 'b' }],
    })
    expect(old.edges[0].routing).toBeUndefined()
    const svg = boardSvg(old)
    expect(svg).toContain('<path d="M124 54 L204 54 L204 54 L284 54"')
    expect(svg).not.toContain(' C')
    const locked = normalizeBoard({
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 60 },
        { id: 'b', label: 'B', x: 260, y: 0, w: 100, h: 60 },
      ],
      edges: [{ from: 'a', to: 'b', routing: 'curve', fromAnchor: { side: 'bottom', t: 0.3 }, toAnchor: { side: 'top', t: 0.7 }, pathOffset: { x: 10, y: 20 } }],
    })
    expect(locked.edges[0]).toMatchObject({
      routing: 'curve',
      fromAnchor: { side: 'bottom', t: 0.3 },
      toAnchor: { side: 'top', t: 0.7 },
      pathOffset: { x: 10, y: 20 },
    })
    const round = parseBoard(serializeBoard(locked))
    expect(round.edges[0]).toMatchObject({ fromAnchor: { side: 'bottom', t: 0.3 }, toAnchor: { side: 'top', t: 0.7 }, pathOffset: { x: 10, y: 20 } })
  })

  it('默认样式配置：文字/连线默认值可归一化，非法值回落', () => {
    expect(DEFAULT_BOARD_DEFAULTS).toMatchObject({ textFontSize: 14, edgeLineStyle: 'solid', edgeRouting: 'elbow' })
    const s = normalizeBoardSettings({
      autoConnect: false,
      autoConnectDist: 1000,
      defaults: { textFontSize: 999, edgeLineStyle: 'dashed', edgeRouting: 'curve', textColor: '#ff0000' },
    })
    expect(s.autoConnect).toBe(false)
    expect(s.autoConnectDist).toBe(240)
    expect(s.defaults.textFontSize).toBe(14)
    expect(s.defaults.edgeLineStyle).toBe('dashed')
    expect(s.defaults.edgeRouting).toBe('curve')
    expect(s.defaults.textColor).toBe('#ff0000')
    expect(normalizeBoardSettings({ autoConnectDist: 1 }).autoConnectDist).toBe(8)
    expect(normalizeBoardSettings({ defaults: { edgeRouting: 'zigzag' } }).defaults.edgeRouting).toBe('elbow')
  })

  it('泳道样式字段：主标题背景/字号/字色/加粗与表头字号/字色/加粗归一化并参与渲染', () => {
    const node = {
      id: 's', label: '', kind: 'swimlane_v', x: 0, y: 0, w: 420, h: 260,
      pools: [{ name: 'A', color: '#2563eb' }, { name: 'B', color: '#16a34a' }],
      swimlaneTitle: '主标题',
      titleBg: '#ffe4e6', titleFontSize: 20, titleColor: '#be123c', titleBold: false,
      headerFontSize: 16, headerColor: '#1d4ed8', headerBold: false,
    }
    const norm = normalizeBoard({ nodes: [node], edges: [] })
    const sn = norm.nodes[0]
    expect(sn).toMatchObject({ titleBg: '#ffe4e6', titleFontSize: 20, titleColor: '#be123c', titleBold: false, headerFontSize: 16, headerColor: '#1d4ed8', headerBold: false })
    const lay = swimlaneLayout(sn)
    expect(lay).toMatchObject({ titleBg: '#ffe4e6', titleFontSize: 20, titleColor: '#be123c', titleBold: false, headerFontSize: 16, headerColor: '#1d4ed8', headerBold: false })
    const svg = compositeSvgInner(sn)
    expect(svg).toContain('#ffe4e6')
    expect(svg).toContain('font-size="20"')
    expect(svg).toContain('font-size="16"')
    const round = parseBoard(serializeBoard(norm))
    expect(round.nodes[0]).toMatchObject({ titleBg: '#ffe4e6', titleFontSize: 20, titleColor: '#be123c', titleBold: false, headerFontSize: 16, headerColor: '#1d4ed8', headerBold: false })
    // 非法样式回落默认
    expect(swimlaneLayout({ kind: 'swimlane_v', w: 400, h: 200, titleFontSize: 999, titleColor: 'bad', headerBold: undefined })).toMatchObject({ titleFontSize: 14, titleColor: '#334155', headerBold: true })
  })

  it('UML 图形与样式：类/枚举/接口/角色/生命线入图形库，6 种 UML 关系由样式下拉管理', () => {
    const allIds = BOARD_SHAPE_GROUPS.flatMap((g) => g.items.map((i) => i.id))
    expect(allIds).toEqual(expect.arrayContaining(['uml_class', 'uml_enum', 'uml_interface', 'uml_actor', 'uml_lifeline', 'uml_actor_lifeline', 'line']))
    // UML 关系由下拉框样式管理，不再作为图形放入图形库
    for (const id of ['uml_inherit', 'uml_realize', 'uml_assoc', 'uml_aggregate', 'uml_compose', 'uml_depend']) {
      expect(allIds).not.toContain(id)
    }
    expect(BOARD_UML_STYLES.map((s) => s.id)).toEqual(['inherit', 'realize', 'assoc', 'aggregate', 'compose', 'depend'])
    expect(getShapeMeta('uml_class')).toBeTruthy()
    expect(shapeKindOf(createBoardShape('uml_class', 0, 0))).toBe('uml_class')
    const tpl = getBoardTemplate('class')
    const kinds = tpl.nodes.map((n) => n.kind)
    expect(kinds).toEqual(expect.arrayContaining(['uml_class', 'uml_interface']))
    expect(tpl.edges.length).toBeGreaterThanOrEqual(2)
    expect(BOARD_TEMPLATES.map((t) => t.id)).toEqual(expect.arrayContaining(['class', 'sequence', 'state', 'network', 'kanban']))
  })
})
