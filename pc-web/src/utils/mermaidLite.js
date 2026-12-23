/**
 * 轻量 Mermaid 渲染器（无外部依赖）：
 * - 支持 sequenceDiagram（participant / actor / -> / ->> / --> / -->> / -x / Note）
 * - 支持 flowchart / graph（TD / TB / LR / RL / BT，节点 [..] (..) {..}，边 --> --- -.-> ==> 及 |label|）
 * 渲染失败返回 null，由调用方回退为源码显示。
 */

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 粗略估算文本宽度（中文按 13px，英文按 7px） */
function textWidth(text, fontSize = 12) {
  let w = 0
  for (const ch of String(text ?? '')) w += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.58
  return w
}

export function isMermaidSource(source) {
  const t = String(source ?? '').trim()
  if (!t) return false
  return /^sequenceDiagram\b/.test(t) || /^(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b/.test(t)
}

/* ------------------------- 时序图 ------------------------- */
function parseSequence(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean)
  let started = false
  const participants = []
  const indexOf = (id) => {
    const found = participants.findIndex((p) => p.id === id)
    if (found >= 0) return found
    participants.push({ id, label: id, actor: false })
    return participants.length - 1
  }
  const items = []
  const msgRe = /^([A-Za-z0-9_$.]+)\s*(-->>|->>|-->|->|-x|--x|-\)|--\))\s*([A-Za-z0-9_$.]+)\s*:\s*(.*)$/
  for (const line of lines) {
    if (!started) {
      if (/^sequenceDiagram\b/.test(line)) started = true
      continue
    }
    let m
    if ((m = line.match(/^(participant|actor)\s+([A-Za-z0-9_$.]+)(?:\s+as\s+(.+))?$/))) {
      const idx = indexOf(m[2])
      participants[idx].actor = m[1] === 'actor'
      if (m[3]) participants[idx].label = m[3].trim()
      continue
    }
    if ((m = line.match(/^Note\s+(over|left of|right of)\s+([A-Za-z0-9_$.]+)(?:\s*,\s*([A-Za-z0-9_$.]+))?\s*:\s*(.*)$/i))) {
      const idx = indexOf(m[2])
      const idx2 = m[3] ? indexOf(m[3]) : idx
      items.push({ type: 'note', pos: m[1].toLowerCase(), from: idx, to: idx2, text: m[4].trim() })
      continue
    }
    if ((m = line.match(msgRe))) {
      items.push({ type: 'msg', from: indexOf(m[1]), to: indexOf(m[3]), arrow: m[2], text: m[4].trim() })
      continue
    }
    if (/^(activate|deactivate|autonumber|loop|alt|else|opt|end|rect|participant)/i.test(line)) continue
  }
  if (!items.length && !participants.length) return null
  return { participants, items }
}

function renderSequence(parsed) {
  const { participants, items } = parsed
  if (!participants.length) return null
  const colW = 150
  const padX = 40
  const boxW = 112
  const boxH = 34
  const topY = 16
  const startY = topY + boxH + 24
  const noteH = 28
  // 计算每条消息/注释的 y
  let y = startY
  const placed = []
  for (const it of items) {
    if (it.type === 'note') {
      placed.push({ ...it, y })
      y += noteH + 18
    } else {
      placed.push({ ...it, y })
      y += 38
    }
  }
  const lifelineEnd = Math.max(y + 8, startY + 60)
  const totalW = padX * 2 + Math.max(1, participants.length - 1) * colW + boxW
  const totalH = lifelineEnd + 14
  const cx = (i) => padX + boxW / 2 + i * colW
  const leftX = (i) => padX + i * colW

  const parts = []
  parts.push(`<defs><marker id="mm-seq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill="#475569"/></marker></defs>`)
  // 生命线
  participants.forEach((p, i) => {
    const x = cx(i)
    parts.push(`<line x1="${x}" y1="${topY + boxH}" x2="${x}" y2="${lifelineEnd}" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/>`)
  })
  // 参与者框
  participants.forEach((p, i) => {
    const x = leftX(i)
    if (p.actor) {
      const cxx = cx(i)
      // 角色小人
      parts.push(`<circle cx="${cxx}" cy="${topY + 8}" r="5" fill="none" stroke="#2563eb" stroke-width="1.4"/>`)
      parts.push(`<path d="M${cxx} ${topY + 13} v9 M${cxx - 6} ${topY + 17} H${cxx + 6} M${cxx} ${topY + 22} L${cxx - 5} ${topY + 30} M${cxx} ${topY + 22} L${cxx + 5} ${topY + 30}" stroke="#2563eb" stroke-width="1.4" fill="none" stroke-linecap="round"/>`)
      parts.push(`<text x="${cxx}" y="${topY + 46}" text-anchor="middle" font-size="12" fill="#1e3a8a">${esc(p.label)}</text>`)
    } else {
      parts.push(`<rect x="${x}" y="${topY}" width="${boxW}" height="${boxH}" rx="5" fill="#dbeafe" stroke="#3b82f6" stroke-width="1.3"/>`)
      parts.push(`<text x="${cx(i)}" y="${topY + boxH / 2 + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="#1e3a8a">${esc(p.label)}</text>`)
    }
  })
  // 消息与注释
  placed.forEach((it) => {
    if (it.type === 'note') {
      let x1, x2
      if (it.pos === 'over') {
        x1 = cx(it.from) - 56
        x2 = cx(it.to) + 56
        if (it.to < it.from) { const t = x1; x1 = cx(it.to) - 56; x2 = cx(it.from) + 56; void t }
      } else if (it.pos === 'left of') {
        const w = Math.max(90, textWidth(it.text, 11) + 20)
        x2 = cx(it.from) - 12
        x1 = x2 - w
      } else {
        const w = Math.max(90, textWidth(it.text, 11) + 20)
        x1 = cx(it.from) + 12
        x2 = x1 + w
      }
      const w = Math.max(80, x2 - x1)
      parts.push(`<rect x="${x1}" y="${it.y - noteH + 6}" width="${w}" height="${noteH}" rx="3" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.1"/>`)
      parts.push(`<text x="${x1 + w / 2}" y="${it.y - noteH + 6 + 18}" text-anchor="middle" font-size="11" fill="#78350f">${esc(it.text)}</text>`)
      return
    }
    const x1 = cx(it.from)
    const x2 = cx(it.to)
    const dashed = it.arrow.startsWith('--')
    const cross = it.arrow.endsWith('x')
    const open = it.arrow.endsWith(')')
    const head = cross ? '' : ' marker-end="url(#mm-seq-arrow)"'
    const arrowHead = cross
      ? `M${x2 - 5} ${it.y - 5} L${x2 + 5} ${it.y + 5} M${x2 + 5} ${it.y - 5} L${x2 - 5} ${it.y + 5}`
      : ''
    if (x1 === x2) {
      // 自调用
      parts.push(`<path d="M${x1} ${it.y - 6} h28 v16 h-28" fill="none" stroke="#475569" stroke-width="1.4"${dashed ? ' stroke-dasharray="4 3"' : ''}${head}/>`)
      parts.push(`<text x="${x1 + 34}" y="${it.y + 2}" font-size="11" fill="#334155">${esc(it.text)}</text>`)
    } else {
      const dir = x2 > x1 ? 1 : -1
      const endX = x2 - dir * (cross || open ? 0 : 1)
      parts.push(`<line x1="${x1}" y1="${it.y}" x2="${endX}" y2="${it.y}" stroke="#475569" stroke-width="1.4"${dashed ? ' stroke-dasharray="5 4"' : ''}${head}/>`)
      if (cross) parts.push(`<path d="${arrowHead}" stroke="#dc2626" stroke-width="1.6" fill="none"/>`)
      const midX = (x1 + x2) / 2
      parts.push(`<text x="${midX}" y="${it.y - 7}" text-anchor="middle" font-size="11" fill="#334155">${esc(it.text)}</text>`)
    }
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" class="md-mermaid-svg" width="${Math.round(totalW)}" height="${Math.round(totalH)}" viewBox="0 0 ${Math.round(totalW)} ${Math.round(totalH)}" font-family="'Microsoft YaHei', 'PingFang SC', Arial, sans-serif"><rect x="0" y="0" width="${Math.round(totalW)}" height="${Math.round(totalH)}" fill="#ffffff"/>${parts.join('')}</svg>`
}

/* ------------------------- 流程图 ------------------------- */
function parseFlowchart(src) {
  const raw = String(src ?? '').replace(/\r\n?/g, '\n')
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return null
  const head = lines[0].match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b(.*)$/)
  if (!head) return null
  const dir = head[1]
  const statements = []
  const pushStmt = (s) => {
    String(s ?? '').split(';').forEach((piece) => {
      const t = piece.trim()
      if (t) statements.push(t)
    })
  }
  if (head[2]) pushStmt(head[2])
  for (let i = 1; i < lines.length; i++) pushStmt(lines[i])

  const nodes = new Map()
  const edges = []
  const nodeRe = /^([A-Za-z0-9_]+)(?:\(\((.*?)\)\)|\(\[(.*?)\]\)|\[(.*?)\]|\((.*?)\)|\{(.*?)\}|>(.*?)\])?/
  const edgeRe = /(?:-->|---|-\.->|==>|--\s*[^\s>][^-]*\s*-->|--|\.\.\.)(?:\|([^|]*)\|)?/
  const ensureNode = (id, label, shape) => {
    if (!nodes.has(id)) nodes.set(id, { id, label: label || id, shape: shape || 'rect' })
    else if (label) { nodes.get(id).label = label; if (shape) nodes.get(id).shape = shape }
  }
  const shapeOf = (m) => {
    if (m[2] !== undefined) return 'circle'
    if (m[3] !== undefined) return 'stadium'
    if (m[4] !== undefined) return 'rect'
    if (m[5] !== undefined) return 'round'
    if (m[6] !== undefined) return 'diamond'
    if (m[7] !== undefined) return 'flag'
    return 'rect'
  }
  const parseNodeToken = (token) => {
    const m = String(token).trim().match(nodeRe)
    if (!m) return null
    const shape = shapeOf(m)
    const label = m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7] ?? ''
    return { id: m[1], label: label.trim().replace(/^"|"$/g, ''), shape }
  }
  for (const stmt of statements) {
    // 拆分链式边：A-->B-->C
    const edgeMatches = []
    let rest = stmt
    let first = null
    // 逐个解析 节点 (边 节点)*
    const tokenRe = /^([A-Za-z0-9_]+(?:\(\(.*?\)\)|\(\[.*?\]\)|\[.*?\]|\(.*?\)|\{.*?\}|>.*?\])?)\s*/
    const edgeOnlyRe = /^(-->|---|-\.->|==>|--\s*[^-]+?\s*-->|--|\.\.\.)\s*(?:\|([^|]*)\|)?\s*/
    let m = rest.match(tokenRe)
    if (!m) continue
    first = parseNodeToken(m[1])
    rest = rest.slice(m[0].length).trim()
    let prev = first
    if (first) { ensureNode(first.id, first.label, first.shape) }
    let guard = 0
    while (prev && rest && guard++ < 100) {
      const em = rest.match(edgeOnlyRe)
      if (!em) break
      rest = rest.slice(em[0].length).trim()
      const nm = rest.match(tokenRe)
      if (!nm) break
      const nextNode = parseNodeToken(nm[1])
      if (!nextNode) break
      ensureNode(nextNode.id, nextNode.label, nextNode.shape)
      const style = em[1]
      edges.push({
        from: prev.id,
        to: nextNode.id,
        label: (em[2] || '').trim(),
        dashed: style.includes('.') || style.startsWith('-.'),
        thick: style.startsWith('=='),
        noArrow: style === '---' || style === '--' || style === '...',
      })
      rest = rest.slice(nm[0].length).trim()
      prev = nextNode
    }
    void edgeMatches
  }
  if (!nodes.size) return null
  return { dir, nodes: [...nodes.values()], edges }
}

function renderFlowchart(parsed) {
  const { dir, nodes, edges } = parsed
  if (!nodes.length) return null
  const horizontal = dir === 'LR' || dir === 'RL'
  const reverse = dir === 'RL' || dir === 'BT'
  const ids = nodes.map((n) => n.id)
  const rank = new Map(ids.map((id) => [id, 0]))
  const incoming = new Map(ids.map((id) => [id, []]))
  edges.forEach((e) => { if (incoming.has(e.to) && incoming.has(e.from)) incoming.get(e.to).push(e.from) })
  // 拓扑迭代求层级（最多 N 轮，防环）
  for (let iter = 0; iter < ids.length; iter++) {
    let changed = false
    edges.forEach((e) => {
      if (!rank.has(e.from) || !rank.has(e.to)) return
      if (e.from === e.to) return
      const want = rank.get(e.from) + 1
      if (want > rank.get(e.to) && want < ids.length) { rank.set(e.to, want); changed = true }
    })
    if (!changed) break
  }
  const layers = new Map()
  nodes.forEach((n) => {
    const r = rank.get(n.id) || 0
    if (!layers.has(r)) layers.set(r, [])
    layers.get(r).push(n)
  })
  const layerKeys = [...layers.keys()].sort((a, b) => a - b)
  const textSize = 12
  const nodeH = 38
  const gapMain = 56
  const gapCross = 28
  const pos = new Map()
  layerKeys.forEach((rk, li) => {
    const items = layers.get(rk)
    items.forEach((n, i) => {
      const w = Math.max(84, Math.min(200, textWidth(n.label, textSize) + 30))
      const h = n.shape === 'diamond' ? Math.max(nodeH, 46) : nodeH
      const crossOffset = (i - (items.length - 1) / 2) * 0
      const cMain = li * 0
      const mainCenter = horizontal
        ? 24 + (layerKeys.slice(0, li).reduce((s, k) => s + Math.max(84, Math.min(200, Math.max(...layers.get(k).map((m) => textWidth(m.label, textSize) + 30)))) + gapMain, 0)) + w / 2
        : 24 + li * (nodeH + gapMain) + 24
      const crossCenter = horizontal
        ? 24 + i * (nodeH + gapCross) + nodeH / 2
        : 24 + i * (130 + gapCross) + 60
      void crossOffset; void cMain
      pos.set(n.id, { x: mainCenter, y: crossCenter, w, h, node: n })
    })
  })
  // 规范化：按层尺寸排布（水平方向为层方向，垂直为同层排列）
  // 重新精确排版
  let mainCursor = 24
  layerKeys.forEach((rk) => {
    const items = layers.get(rk)
    const sizeMain = horizontal
      ? Math.max(...items.map((n) => (n.shape === 'diamond' ? 110 : Math.max(84, Math.min(200, textWidth(n.label, textSize) + 30)))))
      : items.length * 0
    if (horizontal) mainCursor += sizeMain
    items.forEach((n, i) => {
      const w = Math.max(84, Math.min(200, textWidth(n.label, textSize) + 30))
      const h = n.shape === 'diamond' ? Math.max(nodeH, 46) : nodeH
      if (horizontal) {
        const totalCross = items.length * h + (items.length - 1) * gapCross
        pos.set(n.id, { x: mainCursor, y: 24 + (totalCross - (items.length * h + (items.length - 1) * gapCross)) / 2 + i * (h + gapCross) + h / 2, w, h, node: n })
      } else {
        const totalCross = items.length * w + (items.length - 1) * gapCross
        pos.set(n.id, { x: 24 + (items.length * w + (items.length - 1) * gapCross) / 2 - totalCross / 2 + i * (w + gapCross) + w / 2, y: 24 + (i === 0 ? 0 : 0), w, h, node: n })
        // 层方向（竖向）：y 按层累加，x 同层居中
        const layerY = 24 + layerKeys.slice(0, layerKeys.indexOf(rk)).reduce((s, k) => s + (Math.max(...layers.get(k).map((m) => (m.shape === 'diamond' ? 46 : nodeH))) + gapMain), 0)
        pos.get(n.id).y = layerY + h / 2
      }
    })
    if (horizontal) mainCursor += gapMain
  })
  // 反向（RL/BT）镜像坐标
  let maxX = 0, maxY = 0
  pos.forEach((p) => { maxX = Math.max(maxX, p.x + p.w / 2 + 24); maxY = Math.max(maxY, p.y + p.h / 2 + 24) })
  if (reverse) {
    pos.forEach((p) => {
      if (horizontal) p.x = maxX - p.x
      else p.y = maxY - p.y
    })
  }

  const parts = []
  parts.push(`<defs><marker id="mm-flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill="#475569"/></marker></defs>`)
  // 边
  edges.forEach((e) => {
    const a = pos.get(e.from)
    const b = pos.get(e.to)
    if (!a || !b) return
    let d
    if (a === b) {
      d = `M${a.x + a.w / 2} ${a.y - 6} c 36 -22, 36 22, 0 12`
    } else if (Math.abs(a.y - b.y) < 1) {
      // 同行：水平连线
      const dirX = b.x > a.x ? 1 : -1
      d = `M${a.x + dirX * (a.w / 2)} ${a.y} L${b.x - dirX * (b.w / 2)} ${b.y}`
    } else {
      const dirY = b.y > a.y ? 1 : -1
      const y1 = a.y + dirY * (a.h / 2)
      const y2 = b.y - dirY * (b.h / 2)
      const midY = (y1 + y2) / 2
      if (Math.abs(a.x - b.x) < 1) d = `M${a.x} ${y1} L${b.x} ${y2}`
      else d = `M${a.x} ${y1} L${a.x} ${midY} L${b.x} ${midY} L${b.x} ${y2}`
    }
    parts.push(`<path d="${d}" fill="none" stroke="#475569" stroke-width="${e.thick ? 2.2 : 1.4}"${e.dashed ? ' stroke-dasharray="5 4"' : ''}${e.noArrow ? '' : ' marker-end="url(#mm-flow-arrow)"'}/>`)
    if (e.label) {
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2 - 7
      const lw = textWidth(e.label, 11) + 10
      parts.push(`<rect x="${mx - lw / 2}" y="${my - 11}" width="${lw}" height="16" rx="3" fill="#ffffff" opacity="0.92"/>`)
      parts.push(`<text x="${mx}" y="${my + 1}" text-anchor="middle" font-size="11" fill="#334155">${esc(e.label)}</text>`)
    }
  })
  // 节点
  nodes.forEach((n) => {
    const p = pos.get(n.id)
    if (!p) return
    const { x, y, w, h } = p
    const fill = '#eff6ff'
    const stroke = '#3b82f6'
    if (n.shape === 'diamond') {
      parts.push(`<polygon points="${x},${y - h / 2} ${x + w / 2},${y} ${x},${y + h / 2} ${x - w / 2},${y}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`)
    } else if (n.shape === 'circle' || n.shape === 'round') {
      parts.push(`<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(h / 2, 18)}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`)
    } else if (n.shape === 'stadium') {
      parts.push(`<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`)
    } else if (n.shape === 'flag') {
      parts.push(`<polygon points="${x - w / 2 + 10},${y - h / 2} ${x + w / 2},${y - h / 2} ${x + w / 2 - 10},${y + h / 2} ${x - w / 2},${y + h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`)
    } else {
      parts.push(`<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`)
    }
    const lines = String(n.label).split(/<br\s*\/?>|\n/).slice(0, 4)
    lines.forEach((ln, li) => {
      const cy = y - ((lines.length - 1) * 15) / 2 + li * 15 + 4
      parts.push(`<text x="${x}" y="${cy}" text-anchor="middle" font-size="${textSize}" fill="#1e3a8a">${esc(ln)}</text>`)
    })
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" class="md-mermaid-svg" width="${Math.round(maxX)}" height="${Math.round(maxY)}" viewBox="0 0 ${Math.round(maxX)} ${Math.round(maxY)}" font-family="'Microsoft YaHei', 'PingFang SC', Arial, sans-serif"><rect x="0" y="0" width="${Math.round(maxX)}" height="${Math.round(maxY)}" fill="#ffffff"/>${parts.join('')}</svg>`
}

/** 渲染 Mermaid 源码为 SVG 字符串；无法识别或失败时返回 null */
export function renderMermaidSvg(source) {
  try {
    const text = String(source ?? '').trim()
    if (!text) return null
    if (/^sequenceDiagram\b/.test(text)) {
      const parsed = parseSequence(text)
      return parsed ? renderSequence(parsed) : null
    }
    if (/^(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b/.test(text)) {
      const parsed = parseFlowchart(text)
      return parsed ? renderFlowchart(parsed) : null
    }
    return null
  } catch (_) {
    return null
  }
}
