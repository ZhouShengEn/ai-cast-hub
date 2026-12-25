/**
 * Markdown 工具纯函数：安全渲染 + 文件模糊检索
 *
 * 渲染前先做 HTML 转义，不使用 innerHTML 之外的外部依赖，
 * 保证粘贴任意文本都不会执行脚本。
 */

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 解析图片 title 里的样式参数 → 内联 style（w/h/rot/align） */
export function imgStyleAttr(styleText) {
  const params = parseImgParams(styleText)
  const css = []
  if (params.w) css.push(`width:${params.w}px`)
  if (params.h) css.push(`height:${params.h}px`)
  if (params.rot) css.push(`transform:rotate(${params.rot}deg)`)
  if (params.align === 'left') css.push('margin-right:auto')
  else if (params.align === 'right') css.push('margin-left:auto')
  else if (params.align === 'center') css.push('margin-left:auto;margin-right:auto')
  return css.length ? ` style="${css.join(';')}"` : ''
}
/** 解析 title 参数 "w=320 h=180 rot=90 align=center" */
export function parseImgParams(styleText) {
  const out = {}
  const s = String(styleText || '')
  if (!s) return out
  const grab = (re) => {
    const m = s.match(re)
    return m ? m[1] : null
  }
  const w = grab(/(?:^|\s)w=(\d+(?:\.\d+)?)/)
  const h = grab(/(?:^|\s)h=(\d+(?:\.\d+)?)/)
  const rot = grab(/(?:^|\s)rot=(-?\d+(?:\.\d+)?)/)
  const align = grab(/(?:^|\s)align=(left|center|right)/)
  if (w) out.w = Math.max(16, Math.min(4000, Number(w)))
  if (h) out.h = Math.max(16, Math.min(4000, Number(h)))
  if (rot) out.rot = Math.max(-360, Math.min(360, Number(rot)))
  if (align) out.align = align
  return out
}
/** 从 img 元素样式反推 title 参数（用于 Markdown 序列化） */
export function serializeImgParams(img) {
  if (!img || img.nodeType !== 1) return ''
  const style = img.getAttribute('style') || ''
  const num = (prop) => {
    const m = style.match(new RegExp(`${prop}:\\s*(-?\\d+(?:\\.\\d+)?)`))
    return m ? Number(m[1]) : null
  }
  const parts = []
  const w = num('width')
  const h = num('height')
  if (w) parts.push(`w=${Math.round(w)}`)
  if (h) parts.push(`h=${Math.round(h)}`)
  const rotM = style.match(/rotate\((-?\d+(?:\.\d+)?)deg\)/)
  if (rotM) parts.push(`rot=${Number(rotM[1])}`)
  if (/margin-left:\s*auto/.test(style) && /margin-right:\s*auto/.test(style)) parts.push('align=center')
  else if (/margin-right:\s*auto/.test(style)) parts.push('align=left')
  else if (/margin-left:\s*auto/.test(style) && !/margin-right:\s*auto/.test(style)) parts.push('align=right')
  return parts.join(' ')
}

/** 行内元素渲染（输入为已转义文本） */
function renderInline(escaped) {
  const codeSpans = []
  let text = escaped.replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE${codeSpans.length}\u0000`
    codeSpans.push(`<code class="md-code-inline">${code}</code>`)
    return token
  })

  // 图片 / 链接：仅允许 http(s) / data:image / 相对路径，防止 javascript: 协议
  // title 位置携带图片样式参数（w/h/rot/align），导出与预览共用，保证"所见即所得"
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, style) => {
    if (/^\s*javascript:/i.test(url)) return alt
    return `<img class="md-img" src="${url}" alt="${alt}"${imgStyleAttr(style)} />`
  })
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label, url) => {
    if (/^\s*javascript:/i.test(url)) return label
    return `<a class="md-link" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
  })

  text = text
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>')
    .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>')
    .replace(/&lt;ins&gt;([\s\S]*?)&lt;\/ins&gt;/g, '<u>$1</u>')

  return text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)] || '')
}

function isTableSeparator(line) {
  return /^\s*\|?[\s:-]*-[\s|:-]*\|?\s*$/.test(line) && line.includes('-')
}

function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
}

import { BOARD_LANG, boardSvg, parseBoard, serializeBoard } from './board'
import { isMermaidSource, renderMermaidSvg } from './mermaidLite'

const BOARD_FENCE_LANGS = new Set([BOARD_LANG, 'aicast_board', 'board'])
const MERMAID_LANGS = new Set(['mermaid', 'mmd'])
const MERMAID_START_RE = /^(?:sequenceDiagram\b|(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b)/

/** Mermaid 源码 → 左代码右图双栏文本绘图块（顶部支持视图切换与放大；失败返回空串回退源码代码块） */
function mermaidToHtml(source) {
  const src = String(source ?? '').replace(/\r\n?/g, '\n')
  const svg = renderMermaidSvg(src)
  if (!svg) return ''
  return `<div class="md-mermaid" contenteditable="false" data-mermaid="${escapeHtml(src)}" data-view="split">`
    + `<div class="md-mermaid-bar"><span class="md-mermaid-title">文本绘图</span><span class="md-mermaid-lang">Mermaid</span>`
    + `<span class="md-mermaid-views"><button type="button" class="is-active" data-mermaid-view="split" title="展示代码和图表">展示代码和图表</button><button type="button" data-mermaid-view="code" title="仅展示代码">仅展示代码</button><button type="button" data-mermaid-view="chart" title="仅展示图表">仅展示图表</button></span>`
    + `<button type="button" class="md-mermaid-zoom-btn" data-mermaid-zoom title="放大展示">⤢</button></div>`
    + `<div class="md-mermaid-body"><div class="md-mermaid-code"><textarea class="md-mermaid-editor" spellcheck="false" data-mermaid-editor placeholder="输入 Mermaid 代码…">${escapeHtml(src)}</textarea></div><div class="md-mermaid-chart">${svg}</div></div></div>`
}

/** 块级样式属性序列化为 HTML 注释后缀（不破坏其他 Markdown 阅读器） */
function blockAttrSuffix(node) {
  if (!node || node.nodeType !== 1) return ''
  const out = {}
  const fs = node.getAttribute('data-md-font-size')
  if (fs) out.fs = Number(fs)
  const fc = node.getAttribute('data-md-font-color')
  if (fc) out.c = fc
  const al = node.getAttribute('data-md-align')
  if (al) out.a = al
  const ind = node.getAttribute('data-md-indent')
  if (ind) out.i = Number(ind)
  const ff = node.getAttribute('data-md-font-family')
  if (ff) out.f = ff
  return Object.keys(out).length ? ` <!--md${JSON.stringify(out)}-->` : ''
}

/** 解析行尾 <!--md{...}--> 注释 → { text, attrs } */
function parseBlockAttrSuffix(text) {
  const raw = String(text ?? '')
  const m = raw.match(/^(.*?)\s*<!--md(\{[\s\S]*?\})-->\s*$/)
  if (!m) return { text: raw, attrs: null }
  try {
    const attrs = JSON.parse(m[2])
    return { text: m[1], attrs: attrs && typeof attrs === 'object' ? attrs : null }
  } catch (_) {
    return { text: m[1], attrs: null }
  }
}

/** 块级样式属性 → HTML 属性串 */
function blockAttrHtml(attrs, { allowIndent = true } = {}) {
  if (!attrs) return ''
  const styles = []
  const datas = []
  if (attrs.fs) { styles.push(`font-size:${Number(attrs.fs)}px`); datas.push(`data-md-font-size="${Number(attrs.fs)}"`) }
  if (attrs.c) { styles.push(`color:${String(attrs.c).replace(/"/g, '')}`); datas.push(`data-md-font-color="${escapeHtml(attrs.c)}"`) }
  if (attrs.a && ['left', 'center', 'right'].includes(attrs.a)) { styles.push(`text-align:${attrs.a}`); datas.push(`data-md-align="${attrs.a}"`) }
  if (attrs.i && allowIndent) { styles.push(`margin-left:${Number(attrs.i) * 24}px`); datas.push(`data-md-indent="${Number(attrs.i)}"`) }
  if (attrs.f) { styles.push(`font-family:'${String(attrs.f).replace(/['"]/g, '')}'`); datas.push(`data-md-font-family="${escapeHtml(attrs.f)}"`) }
  const out = []
  if (datas.length) out.push(datas.join(' '))
  if (styles.length) out.push(`style="${styles.join(';')}"`)
  return out.length ? ' ' + out.join(' ') : ''
}
function decodeHtmlEntities(text) {
  return String(text ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
function parseBoardFenceInput(text) {
  const raw = decodeHtmlEntities(String(text ?? '')).trim()
  if (!raw) return null
  const board = parseBoard(raw)
  if (board) return board
  // 兼容旧版本：JSON 被二次字符串化后的画板数据
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed === 'string') return parseBoard(parsed)
    if (parsed && Array.isArray(parsed.nodes)) return parseBoard(JSON.stringify(parsed))
  } catch (_) {}
  return null
}
function looksLikeBoardJson(text) {
  const raw = decodeHtmlEntities(String(text ?? '')).trim()
  if (!raw.startsWith('{') || !raw.includes('nodes')) return false
  try {
    const obj = JSON.parse(raw)
    return !!obj && Array.isArray(obj.nodes) && obj.nodes.length > 0
  } catch (_) {
    return false
  }
}
/** 画板代码块 → 不可编辑的画板块（SVG 内联，导出 PDF 时同样保留） */
function boardToHtml(input, index) {
  const board = input && typeof input === 'object' && Array.isArray(input.nodes)
    ? input
    : parseBoardFenceInput(input)
  if (!board) return ''
  return `<div class="md-board" contenteditable="false" data-board="${escapeHtml(serializeBoard(board))}">${boardSvg(board, { markerId: `md${index}`, themed: true })}</div>`
}

/**
 * 规范化导入的 Markdown：
 * - 识别并还原旧版导出格式（HTML 画板块 / board / aicast_board 代码块 / HTML 实体转义的画板 JSON）
 * - 统一输出 ```aicast-board 代码块，其余正文内容保持不变
 */
export function normalizeImportedMarkdown(source) {
  let md = String(source ?? '').replace(/\r\n?/g, '\n').replace(/^\ufeff/, '')
  // 1. 旧版导出可能是 <div class="md-board" data-board="...">...</div>
  if (/\bmd-board\b/i.test(md) && /data-board\s*=/i.test(md)) {
    md = md.replace(/<div\b[^>]*class=["'][^"']*\bmd-board\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, (block) => {
      const attr = block.match(/data-board\s*=\s*(["'])([\s\S]*?)\1/i)
      if (!attr) return block
      const board = parseBoardFenceInput(attr[2])
      if (!board) return block
      return `\n\n\`\`\`${BOARD_LANG}\n${serializeBoard(board)}\n\`\`\`\n\n`
    })
  }
  // 2. 规范化画板代码块
  const lines = md.split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const fence = lines[i].trim().match(/^```([\w+-]*)\s*$/)
    if (!fence) {
      out.push(lines[i])
      i++
      continue
    }
    const lang = String(fence[1] || '').toLowerCase()
    const buf = []
    let j = i + 1
    while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) {
      buf.push(lines[j])
      j++
    }
    const closed = j < lines.length
    const content = buf.join('\n')
    const isBoard = BOARD_FENCE_LANGS.has(lang) || looksLikeBoardJson(content)
    const board = isBoard ? parseBoardFenceInput(content) : null
    if (board) {
      out.push(`\`\`\`${BOARD_LANG}`, serializeBoard(board), '\`\`\`')
    } else {
      for (let k = i; k <= j && k < lines.length; k++) out.push(lines[k])
    }
    i = closed ? j + 1 : j
  }
  return out.join('\n')
}

/**
 * 渲染 Markdown 为 HTML（安全转义）
 * 支持：标题、代码块、引用、有序/无序列表、表格、分割线、行内样式、链接/图片。
 */
export function renderMarkdown(source) {
  const sourceText = String(source ?? '').replace(/\r\n?/g, '\n')
  // 空文档不生成空段落（编辑区会自行补占位段落）
  if (!sourceText) return ''
  const lines = sourceText.split('\n')
  const out = []
  let i = 0
  let boardIndex = 0

  const flushList = (tag, items) => {
    if (!items.length) return
    out.push(`<${tag} class="md-list">${items.map((x) => {
      const p = parseBlockAttrSuffix(x)
      return `<li${blockAttrHtml(p.attrs, { allowIndent: false })}>${renderInline(escapeHtml(p.text))}</li>`
    }).join('')}</${tag}>`)
  }

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // 代码块
    const fence = trimmed.match(/^```([\w+-]*)\s*$/)
    if (fence) {
      const lang = fence[1] || ''
      const buf = []
      i++
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        buf.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      const fenceContent = buf.join('\n')
      if (BOARD_FENCE_LANGS.has(lang.toLowerCase()) || looksLikeBoardJson(fenceContent)) {
        const board = parseBoardFenceInput(fenceContent)
        if (board) {
          out.push(boardToHtml(board, boardIndex++))
          continue
        }
      }
      if (MERMAID_LANGS.has(lang.toLowerCase()) || (isMermaidSource(fenceContent) && MERMAID_START_RE.test(fenceContent.trim()))) {
        const mhtml = mermaidToHtml(fenceContent)
        if (mhtml) {
          out.push(mhtml)
          continue
        }
      }
      out.push(
        `<pre class="md-pre"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(buf.join('\n'))}</code></pre>`
      )
      continue
    }

    if (!trimmed) {
      // 空行：块之间的单个空行仅作为分隔；额外的空行 / 首尾空行还原为空段落
      let run = 0
      while (i < lines.length && !lines[i].trim()) {
        run++
        i++
      }
      const hasPrev = out.length > 0
      const hasNext = i < lines.length
      const empties = hasPrev && hasNext ? Math.max(0, run - 1) : run
      for (let k = 0; k < empties; k++) out.push('<p class="md-p"><br /></p>')
      continue
    }

    // 高亮块（:::highlight ... :::）
    if (/^:::\s*highlight\s*$/i.test(trimmed)) {
      const buf = []
      i++
      while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
        buf.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      const inner = renderMarkdown(buf.join('\n'))
      out.push(`<div class="md-highlight">${inner || '<p><br></p>'}</div>`)
      continue
    }

    // 无围栏 Mermaid（sequenceDiagram / flowchart 起始行及后续连续行）
    if (MERMAID_START_RE.test(trimmed)) {
      const buf = []
      while (i < lines.length && lines[i].trim()) {
        buf.push(lines[i])
        i++
      }
      const mhtml = mermaidToHtml(buf.join('\n'))
      if (mhtml) out.push(mhtml)
      else out.push(`<pre class="md-pre" data-lang="mermaid"><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    // 分割线
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr class="md-hr" />')
      i++
      continue
    }

    // 标题（保留标题行尾部空格）
    const heading = line.match(/^\s*(#{1,6})[ \t]+(.+)$/)
    if (heading) {
      const level = heading[1].length
      const parsed = parseBlockAttrSuffix(heading[2])
      out.push(`<h${level} class="md-h md-h${level}"${blockAttrHtml(parsed.attrs)}>${renderInline(escapeHtml(parsed.text))}</h${level}>`)
      i++
      continue
    }

    // 引用（连续 > 行合并）
    if (/^>\s?/.test(trimmed)) {
      const buf = []
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        buf.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      const parsed = parseBlockAttrSuffix(buf.join(' '))
      out.push(`<blockquote class="md-quote"${blockAttrHtml(parsed.attrs)}>${renderInline(escapeHtml(parsed.text))}</blockquote>`)
      continue
    }

    // 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const head = splitTableRow(trimmed)
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      const thead = `<thead><tr>${head.map((c) => `<th>${renderInline(escapeHtml(c))}</th>`).join('')}</tr></thead>`
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(escapeHtml(c))}</td>`).join('')}</tr>`)
        .join('')}</tbody>`
      out.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`)
      continue
    }

    // 任务列表（- [ ] / - [x]）
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/)
        items.push({ checked: m[1].toLowerCase() === 'x', text: m[2] })
        i++
      }
      out.push(
        `<ul class="md-task-list">${items
          .map((it) => {
            const p = parseBlockAttrSuffix(it.text)
            return `<li class="md-task-item" data-checked="${it.checked}"${blockAttrHtml(p.attrs, { allowIndent: false })}><span class="md-task-box" contenteditable="false">${it.checked ? '☑' : '☐'}</span>${renderInline(escapeHtml(p.text))}</li>`
          })
          .join('')}</ul>`
      )
      continue
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''))
        i++
      }
      flushList('ul', items)
      continue
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''))
        i++
      }
      flushList('ol', items)
      continue
    }

    // 段落：连续非空、非块级起始行合并（保留每行尾部空格）
    const para = [line]
    i++
    while (i < lines.length) {
      const nextLine = lines[i]
      const next = nextLine.trim()
      if (!next) break
      if (/^(#{1,6}\s|>|```|[-*+]\s|\d+\.\s|:::)/.test(next)) break
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(next)) break
      if (next.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break
      para.push(nextLine)
      i++
    }
    const paraParsed = parseBlockAttrSuffix(para.join('\n'))
    out.push(`<p class="md-p"${blockAttrHtml(paraParsed.attrs)}>${renderInline(escapeHtml(paraParsed.text)).replace(/\n/g, '<br />')}</p>`)
  }

  return out.join('\n')
}

/**
 * HTML → Markdown 序列化（供飞书式富文本编辑器保存正文）
 * 支持：标题、段落、列表、引用、代码块、行内样式、链接、图片、表格、分割线。
 * 依赖 DOM（浏览器 / happy-dom），非浏览器环境返回空串。
 */
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR',
])

function serializeChildren(node) {
  let out = ''
  for (const child of Array.from(node.childNodes)) out += serializeNode(child)
  return out
}

function isBlockTagNode(node) {
  if (!node || node.nodeType !== 1) return false
  if (node.classList?.contains('md-board') || node.classList?.contains('md-highlight') || node.classList?.contains('md-doc-table') || node.classList?.contains('md-mermaid')) return true
  return BLOCK_TAGS.has(node.tagName.toUpperCase())
}

function hasBlockChild(node) {
  return Array.from(node.children || []).some((c) => isBlockTagNode(c))
}

function serializeNode(node) {
  if (node.nodeType === 3) return (node.nodeValue || '').replace(/\u00a0/g, ' ')
  if (node.nodeType !== 1) return ''
  const tag = node.tagName.toUpperCase()
  // 画板块：原样写回 aicast-board 代码块
  if (node.classList?.contains('md-board')) {
    const board = node.getAttribute('data-board') || ''
    return board ? `\`\`\`${BOARD_LANG}\n${board.replace(/\s+/g, ' ')}\n\`\`\`` : ''
  }
  // 文本绘图 / Mermaid 图：原样写回 mermaid 代码块（保留源码可再次编辑）
  if (node.classList?.contains('md-mermaid')) {
    const src = (node.getAttribute('data-mermaid') || '').replace(/\r\n?/g, '\n')
    return src ? `\`\`\`mermaid\n${src}\n\`\`\`` : ''
  }
  if (node.classList?.contains('md-highlight')) {
    const inner = serializeBlocks(node)
    return `:::highlight\n${inner}\n:::`
  }
  // 文档表格（与画板同款模型）：从 data-doc-table JSON 输出管道表格
  if (node.classList?.contains('md-doc-table')) {
    const raw = node.getAttribute('data-doc-table') || ''
    let model = null
    try { model = JSON.parse(raw) } catch (_) { model = null }
    const rows = Array.isArray(model?.cells) ? model.cells : []
    if (!rows.length) return ''
    const clean = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
    const head = rows[0] || []
    const headLine = `| ${head.map(clean).join(' | ')} |`
    const sepLine = `| ${head.map(() => '---').join(' | ')} |`
    const bodyLines = rows.slice(1).map((r) => `| ${r.map(clean).join(' | ')} |`)
    return [headLine, sepLine, ...bodyLines].join('\n')
  }

  const heading = tag.match(/^H([1-6])$/)
  if (heading) {
    const text = serializeChildren(node).replace(/^\n+|\n+$/g, '')
    return `${'#'.repeat(Number(heading[1]))} ${text}${blockAttrSuffix(node)}`
  }

  switch (tag) {
    case 'P': {
      const text = serializeChildren(node)
      // 浏览器空段落占位 <p><br></p> 视为空段落
      if (text === '\n') return ''
      return text + blockAttrSuffix(node)
    }
    case 'DIV': {
      if (hasBlockChild(node)) return serializeBlocks(node)
      const text = serializeChildren(node)
      if (text === '\n') return ''
      return text + blockAttrSuffix(node)
    }
    case 'BR':
      return '\n'
    case 'HR':
      return '---'
    case 'STRONG':
    case 'B':
      return `**${serializeChildren(node)}**`
    case 'EM':
    case 'I':
      return `*${serializeChildren(node)}*`
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return `~~${serializeChildren(node)}~~`
    case 'U':
    case 'INS':
      return `<u>${serializeChildren(node)}</u>`
    case 'CODE': {
      if (node.closest && node.closest('pre')) return node.textContent || ''
      return `\`${node.textContent || ''}\``
    }
    case 'PRE': {
      const codeEl = node.querySelector ? node.querySelector('code') : null
      const lang = node.getAttribute('data-lang') || ''
      const code = ((codeEl ? codeEl.textContent : node.textContent) || '').replace(/\n$/, '')
      return `\`\`\`${lang}\n${code}\n\`\`\``
    }
    case 'BLOCKQUOTE': {
      const inner = serializeBlocks(node)
      const suffix = blockAttrSuffix(node)
      return inner.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n') + (suffix ? `\n${suffix.trim()}` : '')
    }
    case 'UL':
    case 'OL': {
      const ordered = tag === 'OL'
      const items = Array.from(node.children).filter((c) => c.tagName.toUpperCase() === 'LI')
      const isTaskList = node.classList?.contains('md-task-list')
        || items.some((li) => li.classList?.contains('md-task-item') || li.hasAttribute?.('data-checked'))
      const lines = items.map((li, index) => {
        if (isTaskList) {
          const checked = li.getAttribute('data-checked') === 'true'
          const text = Array.from(li.childNodes)
            .filter((child) => !(child.nodeType === 1 && child.classList?.contains('md-task-box')))
            .map((child) => serializeNode(child))
            .join('')
            .replace(/^\n+|\n+$/g, '')
          return `- [${checked ? 'x' : ' '}] ${text}`
        }
        const prefix = ordered ? `${index + 1}. ` : '- '
        const text = serializeChildren(li).replace(/^\n+|\n+$/g, '')
        return prefix + text.split('\n').join(`\n${' '.repeat(prefix.length)}`) + blockAttrSuffix(li)
      })
      return lines.join('\n')
    }
    case 'A': {
      const href = node.getAttribute('href') || ''
      const label = serializeChildren(node).trim() || href
      return `[${label}](${href})`
    }
    case 'IMG': {
      const alt = node.getAttribute('alt') || ''
      const src = node.getAttribute('src') || ''
      const params = serializeImgParams(node)
      return params ? `![${alt}](${src} "${params}")` : `![${alt}](${src})`
    }
    case 'TABLE': {
      const rows = Array.from(node.querySelectorAll('tr'))
      if (!rows.length) return ''
      const matrix = rows.map((tr) => Array.from(tr.children)
        .filter((c) => ['TH', 'TD'].includes(c.tagName.toUpperCase()))
        .map((c) => serializeChildren(c).replace(/\s+/g, ' ').trim()))
      if (!matrix.length) return ''
      const head = matrix[0]
      const body = matrix.slice(1)
      const headLine = `| ${head.join(' | ')} |`
      const sepLine = `| ${head.map(() => '---').join(' | ')} |`
      const bodyLines = body.map((r) => `| ${r.join(' | ')} |`)
      return [headLine, sepLine, ...bodyLines].join('\n')
    }
    default:
      return serializeChildren(node)
  }
}

/** 将单段文本按内部空行拆成多个块（保留行内换行与尾部空格） */
function pushMultilineEntries(entries, text) {
  if (!text) {
    entries.push({ empty: true, text: '' })
    return
  }
  const lines = text.split('\n')
  let buf = []
  const flush = () => {
    if (buf.length) {
      entries.push({ empty: false, text: buf.join('\n') })
      buf = []
    }
  }
  for (const ln of lines) {
    if (ln === '') {
      flush()
      entries.push({ empty: true, text: '' })
    } else {
      buf.push(ln)
    }
  }
  flush()
}

function collectBlockEntries(container, entries) {
  let inlineBuf = ''
  const flushInline = () => {
    if (!inlineBuf) return
    const text = inlineBuf
    inlineBuf = ''
    pushMultilineEntries(entries, text)
  }
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const val = (child.nodeValue || '').replace(/\u00a0/g, ' ')
      if (!val.trim()) continue
      inlineBuf += val
      continue
    }
    if (child.nodeType !== 1) continue
    if (isBlockTagNode(child)) {
      flushInline()
      const tag = child.tagName.toUpperCase()
      if (tag === 'DIV' && !child.classList?.contains('md-highlight') && !child.classList?.contains('md-board') && !child.classList?.contains('md-doc-table') && !child.classList?.contains('md-mermaid') && hasBlockChild(child)) {
        collectBlockEntries(child, entries)
        continue
      }
      const text = serializeNode(child)
      if (tag === 'P' || tag === 'DIV') {
        pushMultilineEntries(entries, text)
      } else if (text) {
        entries.push({ empty: false, text: text.replace(/^\n+|\n+$/g, '') })
      }
      continue
    }
    inlineBuf += serializeNode(child)
  }
  flushInline()
}

/** 拼接块：非空块之间一个空行；每个空块额外增加一个空行，实现空段落精确往返 */
function joinBlockEntries(entries) {
  if (!entries.length) return ''
  if (!entries.some((e) => !e.empty)) return '\n'.repeat(Math.max(0, entries.length - 1))
  let out = ''
  let i = 0
  while (i < entries.length && entries[i].empty) {
    out += '\n'
    i++
  }
  out += entries[i].text
  i++
  let pendingEmpty = 0
  for (; i < entries.length; i++) {
    const e = entries[i]
    if (e.empty) {
      pendingEmpty++
      continue
    }
    out += '\n'.repeat(pendingEmpty + 2) + e.text
    pendingEmpty = 0
  }
  if (pendingEmpty) out += '\n'.repeat(pendingEmpty)
  return out
}

function serializeBlocks(container) {
  const entries = []
  collectBlockEntries(container, entries)
  return joinBlockEntries(entries)
}

export function htmlToMarkdown(html) {
  if (typeof document === 'undefined') return ''
  const root = document.createElement('div')
  root.innerHTML = String(html || '')
  // 不做 trim / 空行折叠，保留回车产生的空段落与每行尾部空格
  return serializeBlocks(root)
}

/**
 * 文件模糊检索：标题 + 正文片段，空格分隔多关键词需全部命中。
 * 返回 { id, title, snippet, matched }，snippet 为正文命中附近的纯文本片段。
 */
export function searchFiles(files, keyword) {
  const terms = String(keyword || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const list = Array.isArray(files) ? files : []

  if (!terms.length) {
    return list.map((f) => ({
      id: f.id,
      title: f.title || '',
      snippet: (f.content || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      matched: false,
    }))
  }

  const result = []
  for (const file of list) {
    const title = String(file.title || '')
    const content = String(file.content || '')
    const haystack = `${title}\n${content}`.toLowerCase()
    if (!terms.every((term) => haystack.includes(term))) continue

    const flat = content.replace(/\s+/g, ' ').trim()
    const lower = flat.toLowerCase()
    let pos = -1
    for (const term of terms) {
      pos = lower.indexOf(term)
      if (pos !== -1) break
    }
    const start = pos > 30 ? pos - 20 : 0
    const snippet = `${start > 0 ? '…' : ''}${flat.slice(start, start + 70)}${start + 70 < flat.length ? '…' : ''}`
    result.push({ id: file.id, title, snippet, matched: true })
  }
  return result
}

/**
 * 从粘贴文本中识别标题行与正文：支持 `# 标题`、Setext 标题与首行纯标题
 * （首行为列表/引用/代码块/表格/多级标题/完整句末标点长句时不作为标题）。
 * @param {string} raw 剪贴板纯文本
 * @returns {{title:string, body:string, heading:boolean}|null}
 */
export function extractPastedTitleAndBody(raw) {
  const text = String(raw || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').replace(/^\n+/, '')
  if (!text.trim()) return null
  let m = text.match(/^#\s+(.+?)\s*(?:\n|$)/)
  if (m) {
    const title = m[1].replace(/^#+\s*/, '').trim()
    if (title) return { title, body: text.slice(m[0].length).replace(/^\n+/, ''), heading: true }
  }
  m = text.match(/^([^\n]+)\n\s*=+\s*(?:\n|$)/)
  if (m) {
    const title = m[1].trim()
    if (title) return { title, body: text.slice(m[0].length).replace(/^\n+/, ''), heading: true }
  }
  const lines = text.split('\n')
  const first = (lines[0] || '').trim()
  const hasMore = lines.slice(1).some((l) => l.trim())
  if (!first || !hasMore) return null
  if (/^(?:[-*+]\s|\d+[.)]\s|>\s?|```|~~~|\||#{2,6}\s)/.test(first)) return null
  if (first.length > 100) return null
  if (/[。！？；;]$/.test(first)) return null
  return { title: first, body: lines.slice(1).join('\n').replace(/^\n+/, ''), heading: false }
}
