// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  createBoard, defaultTable, boardSvg, edgeGeometry, simplifyOrthogonalPolyline,
  themeBoardFill, themeBoardStroke, themeBoardText, themeBoardRole, themeBoardTextOn,
} from '../../utils/board'
import { renderMarkdown } from '../../utils/markdownTool'

const rect = (id, x, y, w = 100, h = 60) => ({ id, label: id, x, y, w, h })

function segs(points) {
  const out = []
  for (let i = 0; i < points.length - 1; i++) {
    out.push({ dx: Math.abs(points[i + 1].x - points[i].x), dy: Math.abs(points[i + 1].y - points[i].y) })
  }
  return out
}
function expectOrthogonalNoTiny(points, minSeg = 6) {
  for (const s of segs(points)) {
    // 每段必须严格水平或垂直（允许 0.01 浮点误差）
    expect(Math.min(s.dx, s.dy) <= 0.01).toBe(true)
    expect(s.dx + s.dy).toBeGreaterThanOrEqual(minSeg - 0.01)
  }
}

describe('折线连接线自动拉直（simplifyOrthogonalPolyline / edgeGeometry elbow）', () => {
  it('共线拐点合并：同方向冗余点被移除，起点终点保持', () => {
    const out = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }, { x: 90, y: 40 },
    ])
    expect(out).toEqual([
      { x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }, { x: 90, y: 40 },
    ])
    // 重复点去重
    expect(simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 },
    ])).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }])
  })

  it('多段小折去除：小于阈值的台阶被对齐消除且仍保持正交', () => {
    const out = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 4 }, { x: 200, y: 4 }, { x: 200, y: 100 },
    ])
    expectOrthogonalNoTiny(out)
    expect(out).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }])
    // 连续两处微小折段（3px + 4px）一并拉直
    const multi = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 3 }, { x: 104, y: 3 }, { x: 104, y: 100 },
    ])
    expectOrthogonalNoTiny(multi)
    expect(multi).toEqual([{ x: 0, y: 0 }, { x: 104, y: 0 }, { x: 104, y: 100 }])
  })

  it('末段过短时合并且不破坏起点', () => {
    const out = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 104, y: 100 },
    ])
    expect(out[0]).toEqual({ x: 0, y: 0 })
    expectOrthogonalNoTiny(out)
    expect(out).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])
    const vertical = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 0, y: 50 }, { x: 100, y: 50 }, { x: 100, y: 52 },
    ])
    expect(vertical[0]).toEqual({ x: 0, y: 0 })
    expectOrthogonalNoTiny(vertical)
    expect(vertical).toEqual([{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 100, y: 50 }])
  })

  it('非正交微小段贴齐主轴；正常折线（段长足够）原样保留', () => {
    const micro = simplifyOrthogonalPolyline([
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 102, y: 2 }, { x: 102, y: 100 },
    ])
    expectOrthogonalNoTiny(micro)
    expect(micro).toEqual([{ x: 0, y: 0 }, { x: 102, y: 0 }, { x: 102, y: 100 }])
    const normal = [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 200, y: 80 },
    ]
    expect(simplifyOrthogonalPolyline(normal)).toEqual(normal)
    // 少于 3 点直接原样返回
    const two = [{ x: 1, y: 2 }, { x: 8, y: 2 }]
    expect(simplifyOrthogonalPolyline(two)).toEqual(two)
  })

  it('端点几像素内近同轴 → elbow 自动吸附为直线（水平 / 竖直）', () => {
    const a = rect('a', 0, 0)
    const b = rect('b', 240, 2) // 右→左，垂直差 2px
    const geo = edgeGeometry(a, b, 'elbow')
    expect(geo.d).toBe('M100 31 L240 31')
    expect(geo.points).toEqual([{ x: 100, y: 31 }, { x: 240, y: 31 }])
    // 完全同轴（0px）直接走端点原 y
    const exact = edgeGeometry(a, rect('b', 240, 0), 'elbow')
    expect(exact.d).toBe('M100 30 L240 30')
    expect(exact.points).toHaveLength(2)
    // 吸附阈值边界：6px 内拉直，超过阈值仍为折线
    const edgeSnap = edgeGeometry(a, rect('b', 240, 6), 'elbow')
    expect(edgeSnap.points).toHaveLength(2)
    const over = edgeGeometry(a, rect('b', 240, 8), 'elbow')
    expect(over.points.length).toBeGreaterThan(2)
    expectOrthogonalNoTiny(over.points)
    // 竖直方向近同轴
    const v = edgeGeometry(rect('a', 0, 0), rect('b', 2, 200), 'elbow')
    expect(v.d).toBe('M51 60 L51 200')
    expect(v.points).toEqual([{ x: 51, y: 60 }, { x: 51, y: 200 }])
  })

  it('拖拽端点接近同轴实时拉直，拖远后恢复标准折线且无小台阶', () => {
    const a = rect('a', 0, 0)
    // 拖拽过程中 to.y 从 40 → 8 → 2：40 仍是折线，8 保持折线但无微段，2 拉直
    const far = edgeGeometry(a, rect('b', 240, 40), 'elbow')
    expect(far.points.length).toBeGreaterThanOrEqual(4)
    expectOrthogonalNoTiny(far.points)
    expect(far.d).not.toContain(' C')
    const near = edgeGeometry(a, rect('b', 240, 2), 'elbow')
    expect(near.points).toHaveLength(2)
    expect(near.d).toMatch(/^M100 \d+(\.\d+)? L240 \d+(\.\d+)?$/)
    // 松手后保持：重新调用同一参数结果稳定
    expect(edgeGeometry(a, rect('b', 240, 2), 'elbow').d).toBe(near.d)
  })

  it('带 pathOffset 时不强行吸附直线；直线 / 曲线路由不受影响', () => {
    const a = rect('a', 0, 0)
    const b = rect('b', 240, 40)
    const withOffset = edgeGeometry(a, b, 'elbow', { offset: { x: 16, y: 0 } })
    expect(withOffset.points.length).toBeGreaterThan(2)
    expectOrthogonalNoTiny(withOffset.points)
    // 直线路由：无偏移为两点、带偏移为三点，均不含 elbow points
    const straight = edgeGeometry(a, b, 'straight')
    expect(straight.d).toBe('M100 30 L240 70')
    expect(straight.points).toBeUndefined()
    const straightOff = edgeGeometry(a, b, 'straight', { offset: { x: 5, y: 6 } })
    expect(straightOff.d).toBe('M100 30 L175 56 L240 70')
    // 曲线路由保持贝塞尔
    const curve = edgeGeometry(a, b, 'curve')
    expect(curve.d).toContain(' C')
    expect(curve.points).toBeUndefined()
    // 缺省 routing 仍按折线（非曲线），且保持近同轴拉直
    const legacy = edgeGeometry(a, rect('b', 240, 2))
    expect(legacy.d).not.toContain(' C')
    expect(legacy.points).toHaveLength(2)
  })

  it('吸附节点后重算路由仍生效：节点位置改变时近同轴自动拉直', () => {
    const a = rect('a', 0, 0)
    const b = { ...rect('b', 240, 20), _snap: true }
    // 先错位 20px：折线
    expect(edgeGeometry(a, b, 'elbow').points.length).toBeGreaterThan(2)
    // 吸附到与 a 同一水平线（y 偏移 1px）：自动拉直为直线
    const snapped = edgeGeometry(a, { ...b, y: 1 }, 'elbow')
    expect(snapped.points).toHaveLength(2)
    expect(snapped.d).toMatch(/^M100 \d+(\.\d+)? L240 \d+(\.\d+)?$/)
  })
})

describe('画板图形主题适配（boardTheme / themed SVG）', () => {
  it('主题色映射函数：中性默认色 → 主题变量并保留原色回退', () => {
    expect(themeBoardFill('#ffffff')).toBe('var(--dr-b-panel, #ffffff)')
    expect(themeBoardFill('#f8fafc', '#f8fafc')).toBe('var(--dr-b-soft, #f8fafc)')
    expect(themeBoardFill('#f1f5f9')).toBe('var(--dr-b-head, #f1f5f9)')
    expect(themeBoardFill('#fef9c3')).toBe('var(--dr-b-note-fill, #fef9c3)')
    expect(themeBoardFill('transparent')).toBe('transparent')
    expect(themeBoardFill('#22c55e')).toBe('#22c55e') // 显式彩色保留
    expect(themeBoardFill('')).toBe('var(--dr-b-panel, #ffffff)') // 缺省回落

    expect(themeBoardStroke('#cbd5e1')).toBe('var(--dr-b-stroke, #cbd5e1)')
    expect(themeBoardStroke('#94a3b8', '#94a3b8')).toBe('var(--dr-b-stroke-soft, #94a3b8)')
    expect(themeBoardStroke('#e2e8f0')).toBe('var(--dr-b-line, #e2e8f0)')
    expect(themeBoardStroke('#64748b')).toBe('var(--dr-b-muted, #64748b)')
    expect(themeBoardStroke('#1e293b')).toBe('var(--dr-b-text, #1e293b)')
    expect(themeBoardStroke('transparent')).toBe('transparent')
    expect(themeBoardStroke('#ef4444')).toBe('#ef4444')

    expect(themeBoardText('#1e293b')).toBe('var(--dr-b-text, #1e293b)')
    expect(themeBoardText('#475569', '#475569')).toBe('var(--dr-b-muted, #475569)')
    expect(themeBoardText('#ff0000')).toBe('#ff0000')
    expect(themeBoardRole('select', '#f59e0b')).toBe('var(--dr-b-select, #f59e0b)')
    // 文字色随底：中性/透明底适配，显式彩色底保留文字原色
    expect(themeBoardTextOn('#1e293b', '#ffffff')).toBe('var(--dr-b-text, #1e293b)')
    expect(themeBoardTextOn('#1e293b', 'transparent')).toBe('var(--dr-b-text, #1e293b)')
    expect(themeBoardTextOn('#ffffff', '#2563eb')).toBe('#ffffff')
    expect(themeBoardTextOn('#166534', '#22c55e')).toBe('#166534')
  })

  it('默认 boardSvg（plain / 导出）与 themed 关闭时输出完全一致且不含主题变量', () => {
    const flow = createBoard('flow')
    const plain = boardSvg(flow)
    const untyped = boardSvg(flow, { themed: false })
    expect(plain).not.toContain('var(--dr-b-')
    expect(untyped).toBe(plain)
    expect(plain).toContain('fill="#ffffff"')
  })

  it('themed 开启：默认中性填充/描边/文字走主题变量，透明保持透明，显式彩色保留', () => {
    const flow = createBoard('flow')
    const themed = boardSvg(flow, { themed: true })
    expect(themed).toContain('var(--dr-b-panel, #ffffff)')
    expect(themed).toContain('var(--dr-b-text, #1e293b)')
    // 默认白底节点不再输出纯白填充
    expect(themed).not.toContain('fill="#ffffff" stroke=')

    const board = {
      v: 1,
      type: 'free',
      nodes: [
        { id: 'n1', kind: 'round', label: '中性节点', x: 0, y: 0, w: 120, h: 60 },
        { id: 'n2', kind: 'round', label: '彩色节点', x: 200, y: 0, w: 120, h: 60, fill: '#22c55e', stroke: '#ef4444', textColor: '#166534' },
        { id: 'n3', kind: 'note', label: '备注', x: 0, y: 140, w: 120, h: 60 },
        { id: 'n4', kind: 'text', label: '透明文字', x: 200, y: 140, w: 140, h: 40 },
        { id: 'n5', kind: 'round', label: '透明节点', x: 0, y: 240, w: 120, h: 60, fill: 'transparent', stroke: '#22c55e' },
      ],
      edges: [{ from: 'n1', to: 'n2', color: '#f97316' }],
    }
    const svg = boardSvg(board, { themed: true, markerId: 'tt' })
    expect(svg).toContain('fill="var(--dr-b-panel, #ffffff)"')
    expect(svg).toContain('fill="var(--dr-b-note-fill, #fef9c3)"')
    // 显式彩色节点原色保留（填充/描边/文字）
    expect(svg).toContain('fill="#22c55e"')
    expect(svg).toContain('stroke="#ef4444"')
    expect(svg).toContain('fill="#166534"')
    expect(svg).toContain('stroke="#f97316"')
    // 透明填充保持 transparent，不被映射为主题变量
    expect(svg).toContain('fill="transparent"')
    // 纯文字节点不生成背景块
    const textNode = (svg.match(/<g class="board-node" data-node-id="n4"[\s\S]*?<\/g>/) || [''])[0]
    expect(textNode).not.toBe('')
    expect(textNode).not.toContain('<rect')
    expect(textNode).toContain('fill="var(--dr-b-text, #1e293b)"')
    // 非主题模式下同一画板不出现变量
    const plainSvg = boardSvg(board, { markerId: 'tt' })
    expect(plainSvg).not.toContain('var(--dr-b-')
    expect(plainSvg).toContain('fill="#22c55e"')
  })

  it('复合图形（表格 / 泳道 / UML）themed 输出使用主题变量', () => {
    const tableBoard = {
      v: 1,
      type: 'free',
      nodes: [{
        id: 't1', kind: 'table', label: '', x: 0, y: 0, w: 320, h: 180,
        table: { ...defaultTable(2, 2), header: true, cells: [['列A', '列B'], ['1', '2']] },
      }],
      edges: [],
    }
    const tableSvg = boardSvg(tableBoard, { themed: true, markerId: 'tb' })
    expect(tableSvg).toContain('var(--dr-b-head, #f1f5f9)')
    expect(tableSvg).toContain('var(--dr-b-text, #1e293b)')
    expect(tableSvg).toContain('var(--dr-b-panel, #ffffff)')
    expect(boardSvg(tableBoard, { markerId: 'tb' })).not.toContain('var(--dr-b-')

    const umlBoard = {
      v: 1,
      type: 'free',
      nodes: [{
        id: 'u1', kind: 'uml_class', label: '', x: 0, y: 0, w: 220, h: 140,
        uml: { name: 'User', attributes: ['+id: string'], methods: ['+login()'] },
      }],
      edges: [],
    }
    const umlSvg = boardSvg(umlBoard, { themed: true, markerId: 'um' })
    expect(umlSvg).toContain('var(--dr-b-panel, #ffffff)')
    expect(umlSvg).toContain('var(--dr-b-stroke, #cbd5e1)')
    expect(umlSvg).toContain('var(--dr-b-text, #1e293b)')

    const swimlaneBoard = {
      v: 1,
      type: 'free',
      nodes: [{
        id: 's1', kind: 'swimlane_v', label: '', x: 0, y: 0, w: 420, h: 260,
        pools: [{ name: '池A', color: '#2563eb' }, { name: '池B', color: '#16a34a' }],
        swimlaneTitle: '主标题',
      }],
      edges: [],
    }
    const swimSvg = boardSvg(swimlaneBoard, { themed: true, markerId: 'sw' })
    expect(swimSvg).toContain('var(--dr-b-panel, #ffffff)')
    expect(swimSvg).toContain('var(--dr-b-stroke, #cbd5e1)')
    expect(swimSvg).toContain('var(--dr-b-text, #334155)')
    // 泳道池自定义彩色保留
    expect(swimSvg).toContain('fill="#2563eb"')
    expect(boardSvg(swimlaneBoard, { markerId: 'sw' })).not.toContain('var(--dr-b-')
  })

  it('Markdown 内嵌画板代码块走 themed 渲染，plain 下变量回退原色', () => {
    const flow = createBoard('flow')
    const md = '```aicast-board\n' + JSON.stringify(flow) + '\n```'
    const html = renderMarkdown(md)
    expect(html).toContain('class="md-board"')
    expect(html).toContain('var(--dr-b-panel, #ffffff)')
    // 变量均带原色回退，保证 plain 主题与导出环境 100% 原样
    const vars = html.match(/var\(--dr-b-[^)]+\)/g) || []
    expect(vars.length).toBeGreaterThan(0)
    for (const v of vars) expect(v).toMatch(/^var\(--dr-b-[a-z-]+, (#[0-9a-fA-F]{3,8}|transparent)\)$/)
  })
})
