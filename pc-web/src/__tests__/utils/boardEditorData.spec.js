// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  BOARD_SHAPE_GROUPS,
  BOARD_TEMPLATES,
  boardSvg,
  createBoardShape,
  edgeGeometry,
  getBoardTemplate,
  getShapeMeta,
  layoutBoard,
  normalizeBoard,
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
    expect(groups).toEqual(expect.arrayContaining(['基础图形', '流程图', '泳池/泳道', '甘特图', '表格', '文本标注']))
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
    expect(shapeEditorPaths('note')).toEqual([])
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
    expect(totalPaths).toBeGreaterThan(all.length)
    for (const item of all) expect(svg).toContain(`data-node-kind="${item.id}"`)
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
})
