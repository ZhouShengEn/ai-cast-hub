// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  BOARD_SHAPE_GROUPS,
  boardSvg,
  createBoardShape,
  edgeGeometry,
  getShapeMeta,
  layoutBoard,
  normalizeBoard,
  resolveNodeStyle,
  serializeBoard,
  shapeEditorPath,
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
})
