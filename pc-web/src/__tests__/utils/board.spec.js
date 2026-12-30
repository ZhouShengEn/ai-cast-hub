// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  addBoardNode, boardDescendants, boardParent, boardToMarkdown, boardSvg, createBoard,
  layoutBoard, parseBoard, removeBoardNode, reparentBoardNode, serializeBoard, setBoardType,
} from '../../utils/board'
import { htmlToMarkdown, normalizeImportedMarkdown, renderMarkdown } from '../../utils/markdownTool'

describe('画板数据与结构操作', () => {
  it('新建脑图 / 流程图：根节点与三个子节点', () => {
    const mind = createBoard('mind')
    expect(mind.type).toBe('mind')
    expect(mind.nodes).toHaveLength(4)
    expect(mind.edges).toHaveLength(3)
    expect(mind.nodes[0].kind).toBe('root')
    const flow = createBoard('flow')
    expect(flow.nodes.map((n) => n.kind)).toEqual(['start', 'step', 'decision', 'end'])
  })

  it('增删节点、挂接到其它节点下', () => {
    const board = createBoard('mind')
    const root = board.nodes[0]
    const a = board.nodes[1]
    const b = board.nodes[2]
    const child = addBoardNode(board, a.id, '子项')
    expect(boardParent(board, child)).toBe(a.id)
    const desc = boardDescendants(board, root.id).map(String)
    expect(desc).toContain(String(a.id))
    expect(desc).toContain(String(b.id))
    expect(desc).toContain(String(child))
    // 不能挂到自己的后代或自身
    expect(reparentBoardNode(board, a.id, child)).toBe(false)
    expect(reparentBoardNode(board, a.id, a.id)).toBe(false)
    expect(reparentBoardNode(board, child, b.id)).toBe(true)
    expect(boardParent(board, child)).toBe(b.id)
    // 删除节点只删本身：它的子节点上移一层
    const grandChild = addBoardNode(board, child, '孙节点')
    removeBoardNode(board, child)
    expect(board.nodes.some((n) => n.id === child)).toBe(false)
    expect(boardParent(board, grandChild)).toBe(b.id)
    expect(board.edges.some((e) => e.to === child)).toBe(false)
  })

  it('删除根节点时子节点成为新的根，切换类型同步节点形状', () => {
    const board = createBoard('mind')
    removeBoardNode(board, board.nodes[0].id)
    expect(board.nodes).toHaveLength(3)
    expect(board.nodes.filter((n) => !boardParent(board, n.id))).toHaveLength(3)
    setBoardType(board, 'flow')
    expect(board.type).toBe('flow')
    expect(board.nodes.every((n) => n.kind === 'start')).toBe(true)
  })

  it('解析：非法 JSON 返回 null，悬空连线被丢弃', () => {
    expect(parseBoard('not json')).toBeNull()
    expect(parseBoard('{"nodes":[]}')).toBeNull()
    const board = parseBoard(JSON.stringify({ type: 'flow', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'ghost' }, { from: 'a', to: 'a' }] }))
    expect(board.edges).toHaveLength(0)
    expect(board.type).toBe('flow')
  })

  it('视图状态：解析保留画布平移/手动定位标记，默认画板不产生 view 字段', () => {
    const plain = parseBoard(serializeBoard(createBoard('mind')))
    expect(plain.view).toBeUndefined()
    const withView = parseBoard(JSON.stringify({ ...createBoard('mind'), view: { pinned: true, pan: { x: -48.4, y: 30.2 } } }))
    expect(withView.view).toEqual({ pinned: true, pan: { x: -48.4, y: 30.2 } })
    const zeroPan = parseBoard(JSON.stringify({ ...createBoard('mind'), view: { pan: { x: 0, y: 0 } } }))
    expect(zeroPan.view).toBeUndefined()
  })
})

describe('画板布局与渲染', () => {
  it('布局：节点互不重叠且位于画布内，子节点在父节点右侧（脑图）/下方（流程图）', () => {
    const mind = layoutBoard(createBoard('mind'))
    const [root, ...kids] = mind.nodes
    for (const k of kids) {
      expect(k.x).toBeGreaterThanOrEqual(root.x + root.w)
      expect(k.y).toBeGreaterThanOrEqual(0)
    }
    for (const n of mind.nodes) {
      expect(n.x + n.w).toBeLessThanOrEqual(mind.width)
      expect(n.y + n.h).toBeLessThanOrEqual(mind.height)
    }
    const flow = layoutBoard(createBoard('flow'))
    const flowRoot = flow.nodes[0]
    for (const k of flow.nodes.slice(1)) expect(k.y).toBeGreaterThanOrEqual(flowRoot.y + flowRoot.h)
  })

  it('SVG 包含全部节点与连线，选中节点带高亮', () => {
    const board = createBoard('flow')
    const svg = boardSvg(board, { selectedId: board.nodes[1].id, markerId: 't' })
    expect((svg.match(/class="board-node/g) || []).length).toBe(4)
    expect((svg.match(/marker-end=/g) || []).length).toBe(3)
    expect(svg).toContain('is-selected')
    expect(svg).toContain('<polygon')
    // 标签中的特殊字符被转义
    board.nodes[1].label = '<b>&x</b>'
    expect(boardSvg(board)).not.toContain('<b>&x</b>')
  })

  it('与 Markdown 往返：代码块 → 画板块 → 代码块', () => {
    const board = createBoard('mind', '计划')
    const md = boardToMarkdown(board)
    expect(md.startsWith('```aicast-board\n')).toBe(true)
    const html = renderMarkdown(`# 标题\n\n${md}\n\n正文`)
    expect(html).toContain('class="md-board"')
    expect(html).toContain('<svg')
    expect(html).toContain('<h1 class="md-h md-h1">标题</h1>')
    const back = htmlToMarkdown(html)
    expect(back).toContain('```aicast-board')
    expect(back).toContain('"label":"计划"')
    expect(back).toContain('# 标题')
    expect(back).toContain('正文')
    expect(parseBoard(back.match(/```aicast-board\n(.*)\n```/)[1]).nodes).toHaveLength(4)
    expect(serializeBoard({ nodes: [] })).toBe('')
    // 普通代码块不受影响
    expect(renderMarkdown('```js\nconst a = 1\n```')).toContain('class="md-pre"')
  })

  it('Markdown 导入：识别导出的画板代码格式并还原为画板（兼容旧版 board 语言 / HTML 实体 / HTML 画板块）', () => {
    const board = createBoard('flow', '导入画板')
    const json = serializeBoard(board)
    const canonical = normalizeImportedMarkdown(`# 标题\n\n\`\`\`aicast-board\n${json}\n\`\`\`\n\n正文`)
    expect(canonical).toContain('```aicast-board')
    expect(renderMarkdown(canonical)).toContain('class="md-board"')
    // 旧版使用 board 语言标签
    const legacy = normalizeImportedMarkdown(`前文\n\n\`\`\`board\n${json}\n\`\`\`\n\n后文`)
    expect(legacy).toContain('```aicast-board')
    expect(legacy).toContain('前文')
    expect(legacy).toContain('后文')
    expect(renderMarkdown(legacy)).toContain('class="md-board"')
    // 画板 JSON 被 HTML 实体转义
    const escaped = json.replace(/"/g, '&quot;')
    const decoded = normalizeImportedMarkdown(`\`\`\`aicast-board\n${escaped}\n\`\`\``)
    expect(decoded).toContain('"nodes"')
    expect(renderMarkdown(decoded)).toContain('class="md-board"')
    // 旧版导出的 HTML 画板块
    const htmlBoard = `<div class="md-board" contenteditable="false" data-board="${json.replace(/"/g, '&quot;')}"><svg></svg></div>`
    const fromHtml = normalizeImportedMarkdown(`段落一\n\n${htmlBoard}\n\n段落二`)
    expect(fromHtml).toContain('```aicast-board')
    expect(fromHtml).not.toContain('class="md-board"')
    expect(fromHtml).toContain('段落一')
    expect(fromHtml).toContain('段落二')
    // 普通 json 代码块不会被误判为画板
    const plain = '```json\n{"a":1}\n```'
    expect(normalizeImportedMarkdown(plain)).toBe(plain)
  })
})
