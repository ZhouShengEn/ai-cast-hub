// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  boardNodeHasConnection,
  boardSvg,
  edgeAnchorPoint,
  edgeGeometry,
  lineNodeArrowFlags,
  lineNodeConnectionGeometry,
  lineNodeDashArray,
  lineNodeFreeEndpoints,
  lineNodeHasLink,
  lineNodeRenderGeometry,
  layoutBoard,
  lineNodeToEdge,
  nearestAnchorOnNode,
  normalizeBoard,
  parseBoard,
  serializeBoard,
} from '../../utils/board'

function baseNodes() {
  return [
    { id: 'a', label: 'A', kind: 'rect', x: 100, y: 100, w: 100, h: 60 },
    { id: 'b', label: 'B', kind: 'rect', x: 320, y: 220, w: 80, h: 60 },
  ]
}

describe('画板：独立连接线图形（kind: line）', () => {
  it('normalizeBoard 持久化独立连接线字段，并清理非法 link 目标', () => {
    const raw = {
      v: 1,
      type: 'flow',
      nodes: [
        ...baseNodes(),
        {
          id: 'ln', kind: 'line', label: '关系', x: 0, y: 0, w: 200, h: 20,
          stroke: '#ef4444', lineStyle: 'dashed', uml: 'realize',
          arrowStart: true, arrowEnd: false, routing: 'elbow',
          pathOffset: { x: 12, y: -8 },
          linkFrom: { id: 'a', anchor: { side: 'right', t: 0.25 } },
          linkTo: { id: 'b', anchor: { side: 'left', t: 2 } },
        },
        { id: 'ln2', kind: 'line', label: '坏连接', x: 0, y: 200, w: 120, h: 20, linkFrom: { id: 'missing', anchor: { side: 'top', t: 0.5 } }, linkTo: { id: 'ln', anchor: { side: 'top', t: 0.5 } } },
        { id: 'lane', kind: 'lane_divider_h', x: 0, y: 300, w: 600, h: 20 },
        { id: 'ln3', kind: 'line', x: 0, y: 340, w: 60, h: 20, linkFrom: { id: 'lane', anchor: { side: 'top', t: 0.5 } } },
      ],
      edges: [],
    }
    const norm = normalizeBoard(raw)
    const ln = norm.nodes.find((n) => n.id === 'ln')
    expect(ln.lineStyle).toBe('dashed')
    expect(ln.uml).toBe('realize')
    expect(ln.arrowStart).toBe(true)
    expect(ln.arrowEnd).toBe(false)
    expect(ln.routing).toBe('elbow')
    expect(ln.pathOffset).toEqual({ x: 12, y: -8 })
    expect(ln.linkFrom).toEqual({ id: 'a', anchor: { side: 'right', t: 0.25 } })
    expect(ln.linkTo).toEqual({ id: 'b', anchor: { side: 'left', t: 1 } })
    expect(lineNodeHasLink(ln)).toBe(true)
    // 指向不存在的目标 / 指向 line 自身类图形 / 指向分割线 → 清理
    const ln2 = norm.nodes.find((n) => n.id === 'ln2')
    expect(ln2.linkFrom).toBeUndefined()
    expect(ln2.linkTo).toBeUndefined()
    expect(lineNodeHasLink(ln2)).toBe(false)
    const ln3 = norm.nodes.find((n) => n.id === 'ln3')
    expect(ln3.linkFrom).toBeUndefined()
    // 序列化 → 解析往返保持
    const back = parseBoard(serializeBoard(norm))
    const backLn = back.nodes.find((n) => n.id === 'ln')
    expect(backLn.linkFrom.anchor.side).toBe('right')
    expect(backLn.linkTo.id).toBe('b')
    expect(backLn.arrowStart).toBe(true)
    expect(backLn.arrowEnd).toBe(false)
  })

  it('lineNodeDashArray / lineNodeFreeEndpoints 随线型、UML 与旋转变化', () => {
    expect(lineNodeDashArray({ kind: 'line', lineStyle: 'dashed' })).toBeTruthy()
    expect(lineNodeDashArray({ kind: 'line', uml: 'depend' })).toBeTruthy()
    expect(lineNodeDashArray({ kind: 'line' })).toBeUndefined()
    const free = lineNodeFreeEndpoints({ kind: 'line', x: 100, y: 50, w: 200, h: 20 })
    expect(free.start.x).toBeCloseTo(104, 5)
    expect(free.end.x).toBeCloseTo(296, 5)
    expect(free.start.y).toBeCloseTo(60, 5)
    const rot = lineNodeFreeEndpoints({ kind: 'line', x: 100, y: 50, w: 200, h: 20, rotation: 90 })
    // 旋转 90° 后起点/终点落在中心上下
    expect(rot.start.x).toBeCloseTo(200, 5)
    expect(rot.start.y).toBeLessThan(60)
    expect(rot.end.y).toBeGreaterThan(60)
  })

  it('lineNodeConnectionGeometry：自由/单端/双端不同图形/双端同图形', () => {
    const nodes = baseNodes()
    const free = { id: 'ln', kind: 'line', x: 0, y: 0, w: 100, h: 20 }
    expect(lineNodeConnectionGeometry(free, nodes)).toBeNull()
    // 单端吸附：起点在图形锚点，终点保持自由端点
    const one = { ...free, linkFrom: { id: 'a', anchor: { side: 'right', t: 0.5 } } }
    const geo1 = lineNodeConnectionGeometry(one, nodes)
    expect(geo1.linkedFrom).toBe(true)
    expect(geo1.linkedTo).toBe(false)
    expect(geo1.start.x).toBeCloseTo(200, 5)
    expect(geo1.start.y).toBeCloseTo(130, 5)
    expect(geo1.d.startsWith('M200 130 L')).toBe(true)
    // 反向单端：终点吸附，起点自由
    const oneTo = { ...free, linkTo: { id: 'b', anchor: { side: 'left', t: 0.5 } } }
    const geo1b = lineNodeConnectionGeometry(oneTo, nodes)
    expect(geo1b.linkedFrom).toBe(false)
    expect(geo1b.linkedTo).toBe(true)
    expect(geo1b.end.x).toBeCloseTo(320, 5)
    expect(geo1b.end.y).toBeCloseTo(250, 5)
    // 双端吸附不同图形：委托 edgeGeometry（elbow 正交折线）
    const both = {
      ...free,
      routing: 'elbow',
      linkFrom: { id: 'a', anchor: { side: 'right', t: 0.5 } },
      linkTo: { id: 'b', anchor: { side: 'left', t: 0.5 } },
    }
    const geo2 = lineNodeConnectionGeometry(both, nodes)
    const direct = edgeGeometry(nodes[0], nodes[1], 'elbow', { fromAnchor: both.linkFrom.anchor, toAnchor: both.linkTo.anchor })
    expect(geo2.d).toBe(direct.d)
    expect(geo2.linkedFrom && geo2.linkedTo).toBe(true)
    expect(geo2.sameTarget).toBe(false)
    // 双端吸附同一图形：生成外环回线（三次贝塞尔 C）
    const same = {
      ...free,
      linkFrom: { id: 'a', anchor: { side: 'right', t: 0.3 } },
      linkTo: { id: 'a', anchor: { side: 'top', t: 0.6 } },
    }
    const geo3 = lineNodeConnectionGeometry(same, nodes)
    expect(geo3.sameTarget).toBe(true)
    expect(geo3.d).toContain(' C')
    const anchorFrom = edgeAnchorPoint(nodes[0], same.linkFrom.anchor)
    const anchorTo = edgeAnchorPoint(nodes[0], same.linkTo.anchor)
    expect(geo3.start.x).toBeCloseTo(anchorFrom.x, 5)
    expect(geo3.start.y).toBeCloseTo(anchorFrom.y, 5)
    expect(geo3.end.x).toBeCloseTo(anchorTo.x, 5)
    expect(geo3.end.y).toBeCloseTo(anchorTo.y, 5)
  })

  it('lineNodeToEdge 保留文字/样式/UML/箭头/路由/偏移，双端同图形时不转换', () => {
    const node = {
      id: 'ln', kind: 'line', label: '部署', stroke: '#2563eb', lineStyle: 'dashed',
      uml: 'realize', routing: 'curve', arrowStart: true, arrowEnd: false,
      pathOffset: { x: 4, y: -6 },
      linkFrom: { id: 'a', anchor: { side: 'right', t: 0.2 } },
      linkTo: { id: 'b', anchor: { side: 'bottom', t: 0.8 } },
    }
    const edge = lineNodeToEdge(node)
    expect(edge).toMatchObject({
      from: 'a', to: 'b', label: '部署', color: '#2563eb',
      lineStyle: 'dashed', uml: 'realize', routing: 'curve',
      arrowStart: true, arrowEnd: false,
      fromAnchor: { side: 'right', t: 0.2 },
      toAnchor: { side: 'bottom', t: 0.8 },
      pathOffset: { x: 4, y: -6 },
    })
    expect(lineNodeToEdge({ ...node, linkTo: { id: 'a', anchor: { side: 'top', t: 0.5 } } })).toBeNull()
    expect(lineNodeToEdge({ ...node, linkTo: null })).toBeNull()
  })

  it('nearestAnchorOnNode 落在最近边并限制 t 在 0.02~0.98', () => {
    const a = baseNodes()[0]
    expect(nearestAnchorOnNode(a, { x: 250, y: 130 }).side).toBe('right')
    expect(nearestAnchorOnNode(a, { x: 150, y: 50 }).side).toBe('top')
    expect(nearestAnchorOnNode(a, { x: 150, y: 250 }).side).toBe('bottom')
    expect(nearestAnchorOnNode(a, { x: 20, y: 130 }).side).toBe('left')
    const nearCorner = nearestAnchorOnNode(a, { x: 200, y: 90 })
    expect(nearCorner.t).toBeGreaterThanOrEqual(0.02)
    expect(nearCorner.t).toBeLessThanOrEqual(0.98)
  })

  it('boardNodeHasConnection：普通连线任一端与独立连接线吸附都视为已有连接线', () => {
    const nodes = [...baseNodes(), { id: 'c', kind: 'rect', x: 0, y: 200, w: 100, h: 60 }, { id: 'ln', kind: 'line', x: 0, y: 0, w: 100, h: 20, linkFrom: { id: 'c', anchor: { side: 'top', t: 0.5 } } }]
    const edges = [{ from: 'a', to: 'b' }]
    expect(boardNodeHasConnection(nodes, edges, 'a')).toBe(true)
    expect(boardNodeHasConnection(nodes, edges, 'b')).toBe(true)
    expect(boardNodeHasConnection(nodes, edges, 'c')).toBe(true)
    expect(boardNodeHasConnection(nodes, edges, 'none')).toBe(false)
    // 指向目标端也算
    expect(boardNodeHasConnection(nodes, [], 'a')).toBe(false)
    const nodes2 = [...nodes, { id: 'ln2', kind: 'line', linkTo: { id: 'a', anchor: { side: 'left', t: 0.5 } } }]
    expect(boardNodeHasConnection(nodes2, [], 'a')).toBe(true)
  })

  it('boardSvg 导出独立连接线：箭头/线型/标签与吸附路径正确', () => {
    const freeBoard = normalizeBoard({
      v: 1, type: 'flow',
      nodes: [
        ...baseNodes(),
        {
          id: 'ln', kind: 'line', label: '自由线', x: 120, y: 220, w: 160, h: 20,
          stroke: '#ef4444', lineStyle: 'dashed', arrowStart: true, arrowEnd: false,
        },
      ],
      edges: [],
    })
    const svg = boardSvg(freeBoard, { markerId: 't' })
    expect(svg).toContain('class="board-line-node"')
    expect(svg).toContain('marker-start="url(#board-arrow-t-')
    expect(svg).not.toMatch(/class="board-line-node"[^>]*marker-end/)
    expect(svg).toContain('stroke="#ef4444"')
    expect(svg).toContain('自由线')
    // 双端吸附不同图形 → 导出路径与 edgeGeometry 一致（正交折线）
    const linkedBoard = normalizeBoard({
      v: 1, type: 'flow',
      nodes: [
        ...baseNodes(),
        {
          id: 'ln', kind: 'line', label: '连接线', x: 0, y: 0, w: 200, h: 20,
          routing: 'elbow', arrowStart: true,
          linkFrom: { id: 'a', anchor: { side: 'right', t: 0.5 } },
          linkTo: { id: 'b', anchor: { side: 'left', t: 0.5 } },
        },
      ],
      edges: [],
    })
    const linkedSvg = boardSvg(linkedBoard, { markerId: 't2' })
    const layout = layoutBoard(linkedBoard)
    const geo = edgeGeometry(layout.nodes[0], layout.nodes[1], 'elbow', {
      fromAnchor: layout.nodes[2].linkFrom.anchor,
      toAnchor: layout.nodes[2].linkTo.anchor,
    })
    expect(linkedSvg).toContain(`d="${geo.d}"`)
    expect(linkedSvg).toContain('marker-start="url(#board-arrow-t2-')
  })

  it('普通连线起点箭头：edgeGeometry 起止点落在图形边界且路径由外向内', () => {
    const from = { x: 100, y: 100, w: 100, h: 60 }
    const to = { x: 320, y: 220, w: 80, h: 60 }
    const geo = edgeGeometry(from, to, 'elbow', {})
    expect(geo.x1).toBe(200)
    expect(geo.y1).toBe(130)
    expect(geo.x2).toBe(320)
    expect(geo.y2).toBe(250)
    // 起点先向图形外侧伸出再折回，末段沿水平方向从外部进入目标左边框
    expect(geo.d.startsWith('M200 130 L')).toBe(true)
    const pts = geo.d.match(/-?\d+(\.\d+)?/g).map(Number)
    expect(pts[2]).toBeGreaterThan(200) // 起点外伸
    const n = pts.length
    expect(pts[n - 4]).toBeLessThan(320) // 末段从左侧进入目标
    expect(pts[n - 2]).toBe(320)
    const board = normalizeBoard({
      v: 1, type: 'flow', nodes: [from, to].map((n, i) => ({ id: i ? 'b' : 'a', kind: 'rect', label: i ? 'B' : 'A', ...n })),
      edges: [{ from: 'a', to: 'b', arrowStart: true, arrowEnd: true }],
    })
    const svg = boardSvg(board, { markerId: 'm' })
    const layout = layoutBoard(board)
    const svgGeo = edgeGeometry(layout.nodes[0], layout.nodes[1], 'elbow', {})
    expect(svg).toContain(`d="${svgGeo.d}"`)
    expect((svg.match(/marker-start="url\(#board-arrow-m-/g) || []).length).toBe(1)
    expect((svg.match(/marker-end="url\(#board-arrow-m-/g) || []).length).toBe(1)
    const edgeTag = svg.match(/<path[^>]* d="M124 54 [^>]+>/)?.[0] || ''
    expect(edgeTag).toContain('marker-start=')
    expect(edgeTag).toContain('marker-end=')
  })

  it('lineNodeArrowFlags：默认无箭头；显式 arrowStart/arrowEnd 才显示；UML 旧数据默认终点形态', () => {
    expect(lineNodeArrowFlags(null)).toEqual({ start: false, end: false })
    expect(lineNodeArrowFlags({ kind: 'line' })).toEqual({ start: false, end: false })
    expect(lineNodeArrowFlags({ kind: 'line', arrowStart: true })).toEqual({ start: true, end: false })
    expect(lineNodeArrowFlags({ kind: 'line', arrowEnd: true })).toEqual({ start: false, end: true })
    expect(lineNodeArrowFlags({ kind: 'line', uml: 'inherit' })).toEqual({ start: false, end: true })
    expect(lineNodeArrowFlags({ kind: 'line', uml: 'inherit', arrowEnd: false })).toEqual({ start: false, end: false })
    expect(lineNodeArrowFlags({ kind: 'line', uml: 'realize', arrowStart: true, arrowEnd: false })).toEqual({ start: true, end: false })
  })

  it('lineNodeRenderGeometry：自由线返回直线几何，已吸附端点委托连接几何', () => {
    const nodes = baseNodes()
    const free = { id: 'ln', kind: 'line', x: 100, y: 50, w: 200, h: 20 }
    const geo = lineNodeRenderGeometry(free, nodes)
    expect(geo.free).toBe(true)
    expect(geo.linkedFrom).toBe(false)
    expect(geo.linkedTo).toBe(false)
    expect(geo.d).toBe('M104 60 L296 60')
    const one = { ...free, linkFrom: { id: 'a', anchor: { side: 'right', t: 0.5 } } }
    const geo1 = lineNodeRenderGeometry(one, nodes)
    expect(geo1.free).toBeUndefined()
    expect(geo1.linkedFrom).toBe(true)
    expect(geo1.linkedTo).toBe(false)
    expect(geo1.d.startsWith('M200 130 L')).toBe(true)
    expect(lineNodeRenderGeometry(null, nodes)).toBeNull()
  })

  it('lineNodeToEdge 箭头语义：默认无箭头、显式终点箭头保留、UML 形态不写 arrowEnd', () => {
    const base = {
      id: 'ln', kind: 'line', label: 'L',
      linkFrom: { id: 'a', anchor: { side: 'right', t: 0.5 } },
      linkTo: { id: 'b', anchor: { side: 'left', t: 0.5 } },
    }
    const def = lineNodeToEdge(base)
    expect(def.arrowStart).toBeUndefined()
    expect(def.arrowEnd).toBe(false)
    const explicit = lineNodeToEdge({ ...base, arrowEnd: true })
    expect(explicit.arrowEnd).toBe(true)
    const uml = lineNodeToEdge({ ...base, uml: 'inherit' })
    expect(uml.uml).toBe('inherit')
    // UML 关系由 uml 字段负责终点形态标记，不额外写 arrowEnd
    expect(uml.arrowEnd).toBeUndefined()
    expect(uml.arrowStart).toBeUndefined()
  })

  it('normalizeBoard 保留显式 arrowEnd:true 与默认未设置（undefined）', () => {
    const norm = normalizeBoard({
      v: 1, type: 'flow', edges: [],
      nodes: [
        ...baseNodes(),
        { id: 'l1', kind: 'line', x: 0, y: 0, w: 100, h: 20 },
        { id: 'l2', kind: 'line', x: 0, y: 40, w: 100, h: 20, arrowEnd: true, arrowStart: true },
      ],
    })
    const l1 = norm.nodes.find((n) => n.id === 'l1')
    const l2 = norm.nodes.find((n) => n.id === 'l2')
    expect(l1.arrowEnd).toBeUndefined()
    expect(l1.arrowStart).toBeUndefined()
    expect(l2.arrowEnd).toBe(true)
    expect(l2.arrowStart).toBe(true)
  })

  it('boardSvg 独立连接线：默认无箭头、显式双端箭头、UML 默认终点空心三角 marker', () => {
    const freeBoard = normalizeBoard({
      v: 1, type: 'flow', edges: [],
      nodes: [...baseNodes(), { id: 'ln', kind: 'line', label: '默认线', x: 120, y: 220, w: 160, h: 20, stroke: '#ef4444' }],
    })
    const svgDefault = boardSvg(freeBoard, { markerId: 'd' })
    const pathDefault = svgDefault.match(/<path[^>]*class="board-line-node"[^>]*>/)?.[0] || ''
    expect(pathDefault).toContain('stroke="#ef4444"')
    expect(pathDefault).not.toContain('marker-start=')
    expect(pathDefault).not.toContain('marker-end=')

    const arrowBoard = normalizeBoard({
      v: 1, type: 'flow', edges: [],
      nodes: [...baseNodes(), { id: 'ln', kind: 'line', x: 120, y: 220, w: 160, h: 20, stroke: '#ef4444', arrowStart: true, arrowEnd: true }],
    })
    const svgArrows = boardSvg(arrowBoard, { markerId: 'a' })
    const pathArrows = svgArrows.match(/<path[^>]*class="board-line-node"[^>]*>/)?.[0] || ''
    expect(pathArrows).toContain('marker-start="url(#board-arrow-a-')
    expect(pathArrows).toContain('marker-end="url(#board-arrow-a-')

    const umlBoard = normalizeBoard({
      v: 1, type: 'flow', edges: [],
      nodes: [...baseNodes(), { id: 'ln', kind: 'line', x: 120, y: 220, w: 160, h: 20, stroke: '#2563eb', uml: 'inherit' }],
    })
    const svgUml = boardSvg(umlBoard, { markerId: 'u' })
    const pathUml = svgUml.match(/<path[^>]*class="board-line-node"[^>]*>/)?.[0] || ''
    expect(pathUml).not.toContain('marker-start=')
    expect(pathUml).toMatch(/marker-end="url\(#board-arrow-u-u\d+\)"/)
    expect(svgUml).toMatch(/<marker id="board-arrow-u-u\d+"[^>]*><path d="M1\.5 1\.5 L12 6 L1\.5 10\.5 Z" fill="#ffffff" stroke="#2563eb"/)
  })
})
