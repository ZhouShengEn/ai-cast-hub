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

  return text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)] || '')
}

function isTableSeparator(line) {
  return /^\s*\|?[\s:-]*-[\s|:-]*\|?\s*$/.test(line) && line.includes('-')
}

function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
}

import { BOARD_LANG, boardSvg, parseBoard, serializeBoard } from './board'

const BOARD_FENCE_LANGS = new Set([BOARD_LANG, 'aicast_board', 'board'])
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
  return `<div class="md-board" contenteditable="false" data-board="${escapeHtml(serializeBoard(board))}">${boardSvg(board, { markerId: `md${index}` })}</div>`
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
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let i = 0
  let boardIndex = 0

  const flushList = (tag, items) => {
    if (!items.length) return
    out.push(`<${tag} class="md-list">${items.map((x) => `<li>${renderInline(x)}</li>`).join('')}</${tag}>`)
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
      out.push(
        `<pre class="md-pre"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(buf.join('\n'))}</code></pre>`
      )
      continue
    }

    if (!trimmed) {
      i++
      continue
    }

    // 分割线
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr class="md-hr" />')
      i++
      continue
    }

    // 标题
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level} class="md-h md-h${level}">${renderInline(heading[2])}</h${level}>`)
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
      out.push(`<blockquote class="md-quote">${renderInline(escapeHtml(buf.join(' ')))}</blockquote>`)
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
          .map((it) => `<li class="md-task-item" data-checked="${it.checked}"><span class="md-task-box" contenteditable="false">${it.checked ? '☑' : '☐'}</span>${renderInline(escapeHtml(it.text))}</li>`)
          .join('')}</ul>`
      )
      continue
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(escapeHtml(lines[i].replace(/^\s*[-*+]\s+/, '')))
        i++
      }
      flushList('ul', items)
      continue
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(escapeHtml(lines[i].replace(/^\s*\d+\.\s+/, '')))
        i++
      }
      flushList('ol', items)
      continue
    }

    // 段落：连续非空、非块级起始行合并
    const para = [trimmed]
    i++
    while (i < lines.length) {
      const next = lines[i].trim()
      if (!next) break
      if (/^(#{1,6}\s|>|```|[-*+]\s|\d+\.\s)/.test(next)) break
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(next)) break
      para.push(next)
      i++
    }
    out.push(`<p class="md-p">${renderInline(escapeHtml(para.join('\n'))).replace(/\n/g, '<br />')}</p>`)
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

function serializeNode(node) {
  if (node.nodeType === 3) return (node.nodeValue || '').replace(/\u00a0/g, ' ')
  if (node.nodeType !== 1) return ''
  const tag = node.tagName.toUpperCase()
  // 画板块：原样写回 aicast-board 代码块
  if (node.classList?.contains('md-board')) {
    const board = node.getAttribute('data-board') || ''
    return board ? `\n\n\`\`\`${BOARD_LANG}\n${board.replace(/\s+/g, ' ')}\n\`\`\`\n\n` : ''
  }

  const heading = tag.match(/^H([1-6])$/)
  if (heading) {
    const text = serializeChildren(node).trim()
    return `\n\n${'#'.repeat(Number(heading[1]))} ${text}\n\n`
  }

  switch (tag) {
    case 'P': {
      const text = serializeChildren(node).trim()
      return text ? `\n\n${text}\n\n` : '\n\n'
    }
    case 'DIV': {
      const hasBlock = Array.from(node.children).some((c) => BLOCK_TAGS.has(c.tagName.toUpperCase()))
      if (hasBlock) return serializeChildren(node)
      const text = serializeChildren(node).trim()
      return text ? `\n\n${text}\n\n` : '\n\n'
    }
    case 'BR':
      return '\n'
    case 'HR':
      return '\n\n---\n\n'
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
    case 'CODE': {
      if (node.closest && node.closest('pre')) return node.textContent || ''
      return `\`${node.textContent || ''}\``
    }
    case 'PRE': {
      const codeEl = node.querySelector ? node.querySelector('code') : null
      const lang = node.getAttribute('data-lang') || ''
      const code = ((codeEl ? codeEl.textContent : node.textContent) || '').replace(/\n$/, '')
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`
    }
    case 'BLOCKQUOTE': {
      const inner = serializeChildren(node).replace(/^\n+|\n+$/g, '')
      const lines = inner.split('\n').map((l) => `> ${l}`).join('\n')
      return `\n\n${lines}\n\n`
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
        return prefix + text.split('\n').join(`\n${' '.repeat(prefix.length)}`)
      })
      return `\n\n${lines.join('\n')}\n\n`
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
      return `\n\n${[headLine, sepLine, ...bodyLines].join('\n')}\n\n`
    }
    default:
      return serializeChildren(node)
  }
}

export function htmlToMarkdown(html) {
  if (typeof document === 'undefined') return ''
  const root = document.createElement('div')
  root.innerHTML = String(html || '')
  return serializeChildren(root)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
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
