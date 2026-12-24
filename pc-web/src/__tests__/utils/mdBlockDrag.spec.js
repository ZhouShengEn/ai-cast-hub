// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  buildRemainingLayout,
  computeDropSlot,
  finalOrderForDrop,
  moveBlocksInEditor,
  rangeTouchesBlock,
  resolveDragBlocks,
  topLevelBlockIn,
} from '../../utils/mdBlockDrag'

function makeEditor(html) {
  const ed = document.createElement('div')
  ed.innerHTML = html
  document.body.appendChild(ed)
  return ed
}

function stubRect(el, rect) {
  el.getBoundingClientRect = () => ({
    x: rect.left, y: rect.top, left: rect.left, top: rect.top,
    right: rect.left + rect.width, bottom: rect.top + rect.height,
    width: rect.width, height: rect.height, toJSON() { return this },
  })
}

describe('Markdown On 文档：顶层区块拖拽纯逻辑', () => {
  it('topLevelBlockIn 只返回编辑器直接子块', () => {
    const ed = makeEditor('<p id="p1">A</p><ul id="list"><li id="li1">B</li></ul>')
    const p1 = ed.querySelector('#p1')
    const li1 = ed.querySelector('#li1')
    const list = ed.querySelector('#list')
    expect(topLevelBlockIn(ed, p1)).toBe(p1)
    expect(topLevelBlockIn(ed, li1)).toBe(list)
    expect(topLevelBlockIn(ed, ed)).toBeNull()
    const outside = document.createElement('p')
    expect(topLevelBlockIn(ed, outside)).toBeNull()
  })

  it('rangeTouchesBlock 支持 intersectsNode 与边界比较兜底', () => {
    const ed = makeEditor('<p id="p1">A</p><p id="p2">B</p>')
    const p1 = ed.querySelector('#p1')
    const p2 = ed.querySelector('#p2')
    expect(rangeTouchesBlock({ intersectsNode: (node) => node === p1 }, p1)).toBe(true)
    expect(rangeTouchesBlock({ intersectsNode: () => false }, p2)).toBe(false)
    // 无 intersectsNode 且缺少 createRange 时安全返回 false
    expect(rangeTouchesBlock({}, p1)).toBe(false)
  })

  it('resolveDragBlocks：无选区拖行首对应整块，有选区拖选区覆盖的全部顶层块', () => {
    const ed = makeEditor('<p id="p1">第一段</p><p id="p2">第二段</p><h2 id="h1">标题</h2><ul id="ul"><li>项</li></ul>')
    const p1 = ed.querySelector('#p1')
    const p2 = ed.querySelector('#p2')
    const h1 = ed.querySelector('#h1')
    const ul = ed.querySelector('#ul')
    // 无选区（或折叠选区）→ 仅行首对应顶层块
    expect(resolveDragBlocks(ed, p2, null)).toEqual([p2])
    expect(resolveDragBlocks(ed, ul.querySelector('li'), { collapsed: true })).toEqual([ul])
    // 跨块选区 → 按文档顺序覆盖的全部顶层块
    const range = {
      collapsed: false,
      startContainer: p1.firstChild,
      endContainer: h1.firstChild,
      intersectsNode: (node) => node === p1 || node === p2 || node === h1,
    }
    expect(resolveDragBlocks(ed, p2, range)).toEqual([p1, p2, h1])
    // 选区端点不在编辑器内 → 回退到行首块
    const outside = {
      collapsed: false,
      startContainer: document.createElement('span'),
      endContainer: p2.firstChild,
      intersectsNode: () => true,
    }
    expect(resolveDragBlocks(ed, p1, outside)).toEqual([p1])
  })

  it('buildRemainingLayout 排除被拖块并按文档顺序返回几何', () => {
    const ed = makeEditor('<p id="a">A</p><p id="b">B</p><p id="c">C</p>')
    const [a, b, c] = Array.from(ed.children)
    stubRect(a, { top: 10, left: 20, width: 300, height: 40 })
    stubRect(b, { top: 60, left: 20, width: 300, height: 30 })
    stubRect(c, { top: 100, left: 20, width: 280, height: 50 })
    const layout = buildRemainingLayout(ed, [b])
    expect(layout.map((x) => x.el)).toEqual([a, c])
    expect(layout[0]).toMatchObject({ top: 10, bottom: 50, height: 40, left: 20, width: 300 })
    expect(layout[1]).toMatchObject({ top: 100, bottom: 150, left: 20, width: 280 })
  })

  it('computeDropSlot：最前/中间/最后及空布局', () => {
    const layout = [
      { el: 'a', top: 10, bottom: 50, left: 20, width: 300 },
      { el: 'c', top: 100, bottom: 150, left: 20, width: 280 },
    ]
    expect(computeDropSlot(layout, 5)).toEqual({ index: 0, indicatorTop: 8, indicatorLeft: 20, indicatorWidth: 300 })
    // a 中点 30 之后、c 中点 125 之前 → 落在两块之间（c 上方 -2）
    expect(computeDropSlot(layout, 80)).toEqual({ index: 1, indicatorTop: 98, indicatorLeft: 20, indicatorWidth: 280 })
    expect(computeDropSlot(layout, 200)).toEqual({ index: 2, indicatorTop: 152, indicatorLeft: 20, indicatorWidth: 280 })
    expect(computeDropSlot([], 200)).toEqual({ index: 0, indicatorTop: null, indicatorLeft: 0, indicatorWidth: 0 })
  })

  it('finalOrderForDrop：拖回原位 changed=false，移动后返回新顺序', () => {
    const ed = makeEditor('<p id="a">A</p><p id="b">B</p><p id="c">C</p>')
    const [a, b, c] = Array.from(ed.children)
    // 拖 b（剩余 [a,c]）到 slot 0 → [b,a,c] 变化
    expect(finalOrderForDrop(ed, [b], 0)).toMatchObject({ changed: true, index: 0 })
    expect(finalOrderForDrop(ed, [b], 0).finalOrder).toEqual([b, a, c])
    // 拖 b 回原位（剩余 [a,c] 的 slot 1）→ [a,b,c] 不变
    expect(finalOrderForDrop(ed, [b], 1)).toMatchObject({ changed: false, index: 1 })
    // 多块 [a,b] 拖到剩余 [c] 之后 slot 1 → [c,a,b]
    const multi = finalOrderForDrop(ed, [a, b], 1)
    expect(multi.changed).toBe(true)
    expect(multi.finalOrder).toEqual([c, a, b])
    // 多块拖回原槽 slot 0 → [a,b,c] 不变
    expect(finalOrderForDrop(ed, [a, b], 0).changed).toBe(false)
  })

  it('moveBlocksInEditor：保持元素实例与格式/数据，不重复不丢块；noop 不改 DOM', () => {
    const ed = makeEditor('<p id="a" data-k="1">A</p><table id="t"><tbody><tr><td>T</td></tr></tbody></table><div id="b" class="md-board" data-board="x">B</div>')
    const [a, t, b] = Array.from(ed.children)
    // 拖回原位：不移动、不产生重复
    const noop = moveBlocksInEditor(ed, [t], 1)
    expect(noop.changed).toBe(false)
    expect(Array.from(ed.children)).toEqual([a, t, b])
    // 把 [a,t] 移到 b 之后
    const res = moveBlocksInEditor(ed, [a, t], 1)
    expect(res.changed).toBe(true)
    expect(res.moved).toEqual([a, t])
    expect(Array.from(ed.children)).toEqual([b, a, t])
    // 元素仍是原实例，属性/内部数据完整保留
    expect(ed.children[1]).toBe(a)
    expect(ed.children[2]).toBe(t)
    expect(a.getAttribute('data-k')).toBe('1')
    expect(t.querySelector('td').textContent).toBe('T')
    expect(ed.children[0]).toBe(b)
    expect(b.getAttribute('data-board')).toBe('x')
    // 把 a 拖到最前
    const toTop = moveBlocksInEditor(ed, [a], 0)
    expect(toTop.changed).toBe(true)
    expect(Array.from(ed.children)).toEqual([a, b, t])
  })
})
