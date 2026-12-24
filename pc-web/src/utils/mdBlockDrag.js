/**
 * Markdown On 文档：行首按钮长按拖拽顶层区块的纯逻辑辅助。
 * 仅按编辑器顶层子元素边界落位（不允许插入文本节点、表格 / 画板 / 文本绘图内部）。
 */

/** 回溯到编辑器直接子块（顶层块）；不在编辑器内返回 null */
export function topLevelBlockIn(editor, node) {
  if (!editor || !node) return null
  let el = node.nodeType === 1 ? node : node.parentElement
  while (el && el.parentElement && el.parentElement !== editor) el = el.parentElement
  return el && el.parentElement === editor ? el : null
}

/** 选区是否覆盖该顶层块（不依赖 intersectsNode，兼容测试环境） */
export function rangeTouchesBlock(range, block) {
  if (!range || !block) return false
  try {
    if (typeof range.intersectsNode === 'function' && range.intersectsNode(block)) return true
  } catch (_) { /* 忽略并走边界比较兜底 */ }
  try {
    const doc = block.ownerDocument
    if (!doc?.createRange) return false
    const blockRange = doc.createRange()
    blockRange.selectNodeContents(block)
    // START_TO_END=1：选区起点在块结束之前；END_TO_START=3：选区终点在块开始之后
    const beforeBlockEnd = range.compareBoundaryPoints(1, blockRange) <= 0
    const afterBlockStart = range.compareBoundaryPoints(3, blockRange) >= 0
    return beforeBlockEnd && afterBlockStart
  } catch (_) {
    return false
  }
}

/**
 * 解析本次拖拽应移动的顶层块：
 * - 编辑器已有非折叠选区（可跨多个块）→ 取选区覆盖的全部顶层块（按文档顺序）
 * - 无选区 → 行首按钮对应的单个顶层块
 */
export function resolveDragBlocks(editor, leadBlock, selectionRange = null) {
  if (!editor) return []
  const blocks = Array.from(editor.children || [])
  if (selectionRange && !selectionRange.collapsed) {
    try {
      const startIn = editor.contains(selectionRange.startContainer)
      const endIn = editor.contains(selectionRange.endContainer)
      if (startIn && endIn) {
        const selected = blocks.filter((block) => rangeTouchesBlock(selectionRange, block))
        if (selected.length) return selected
      }
    } catch (_) { /* 选区异常时回退单块 */ }
  }
  const lead = leadBlock ? topLevelBlockIn(editor, leadBlock) : null
  return lead ? [lead] : []
}

/** 排除被拖拽块后，剩余顶层块的几何布局（按文档顺序） */
export function buildRemainingLayout(editor, movingBlocks) {
  const moving = new Set(movingBlocks || [])
  const remaining = Array.from(editor?.children || []).filter((el) => !moving.has(el))
  return remaining.map((el) => {
    let rect = null
    try { rect = el.getBoundingClientRect?.() || null } catch (_) { rect = null }
    const top = rect && Number.isFinite(rect.top) ? rect.top : 0
    const height = rect && Number.isFinite(rect.height) ? Math.max(0, rect.height) : (rect && Number.isFinite(rect.bottom) ? Math.max(0, rect.bottom - top) : 0)
    const bottom = rect && Number.isFinite(rect.bottom) ? rect.bottom : top + height
    const left = rect && Number.isFinite(rect.left) ? rect.left : 0
    const width = rect && Number.isFinite(rect.width) ? Math.max(0, rect.width) : 0
    return { el, top, bottom, height, left, width }
  })
}

/**
 * 根据指针 Y 计算剩余块之间的落点槽位与指示线位置。
 * 返回 index 为插入到剩余块数组中的位置（0=最前，length=最后）。
 */
export function computeDropSlot(layout, pointerY) {
  const items = layout || []
  const y = Number.isFinite(pointerY) ? pointerY : 0
  if (!items.length) {
    return { index: 0, indicatorTop: null, indicatorLeft: 0, indicatorWidth: 0 }
  }
  let index = 0
  for (const item of items) {
    const mid = item.top + (item.bottom - item.top) / 2
    if (y < mid) break
    index += 1
  }
  if (index === 0) {
    const first = items[0]
    return {
      index: 0,
      indicatorTop: first.top - 2,
      indicatorLeft: first.left,
      indicatorWidth: Math.max(40, first.width),
    }
  }
  if (index >= items.length) {
    const last = items[items.length - 1]
    return {
      index: items.length,
      indicatorTop: last.bottom + 2,
      indicatorLeft: last.left,
      indicatorWidth: Math.max(40, last.width),
    }
  }
  const next = items[index]
  return {
    index,
    indicatorTop: next.top - 2,
    indicatorLeft: next.left,
    indicatorWidth: Math.max(40, next.width),
  }
}

/** 计算落位后的最终顶层顺序及是否真的发生变化（拖回原位/结构不变时 changed=false） */
export function finalOrderForDrop(editor, movingBlocks, slotIndex) {
  const current = Array.from(editor?.children || [])
  const movingSet = new Set(movingBlocks || [])
  const remaining = current.filter((el) => !movingSet.has(el))
  const movingInOrder = current.filter((el) => movingSet.has(el))
  const index = Math.max(0, Math.min(remaining.length, Number(slotIndex) || 0))
  const finalOrder = [...remaining.slice(0, index), ...movingInOrder, ...remaining.slice(index)]
  const changed = finalOrder.length !== current.length || finalOrder.some((el, i) => el !== current[i])
  return { finalOrder, changed, index }
}

/** 执行顶层块移动（仅移动被拖块，保留元素及内部格式/数据），返回是否发生变化 */
export function moveBlocksInEditor(editor, movingBlocks, slotIndex) {
  if (!editor) return { changed: false, moved: [] }
  const { changed } = finalOrderForDrop(editor, movingBlocks, slotIndex)
  if (!changed) return { changed: false, moved: [] }
  const current = Array.from(editor.children || [])
  const movingSet = new Set(movingBlocks || [])
  const remaining = current.filter((el) => !movingSet.has(el))
  const movingInOrder = current.filter((el) => movingSet.has(el))
  const index = Math.max(0, Math.min(remaining.length, Number(slotIndex) || 0))
  const anchor = remaining[index] || null
  for (const el of movingInOrder) {
    if (anchor) editor.insertBefore(el, anchor)
    else editor.appendChild(el)
  }
  return { changed: true, moved: movingInOrder }
}
