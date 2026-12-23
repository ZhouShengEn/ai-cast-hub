/**
 * Markdown → PDF（纯前端生成：文字可选中、可复制、中文完整显示）
 *
 * - 复用 markdownTool 的渲染结果（HTML），按块级元素排版；
 * - 中文与西文都使用随站点发布的思源黑体子集（public/fonts），只嵌入文档里实际用到的字形，文件很小；
 *   等宽代码使用内置 Courier，代码中的中文回退到思源黑体；
 * - 自己断行：西文按单词、中文按字，并遵循「行首不放收尾标点、行尾不留起始标点」；
 * - 支持：标题（带书签）、段落、行内粗体 / 斜体 / 删除线 / 代码 / 链接、列表与任务列表、引用、
 *   代码块、表格、分割线、图片、画板。
 *
 * 依赖 DOMParser（浏览器 / happy-dom）。
 */
import { renderMarkdown } from './markdownTool'

export const PDF_FONT_URL = '/fonts/NotoSansSC-Regular-chinese-simplified.woff'

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = { top: 64, bottom: 70, left: 68, right: 68 }
const HEADING_SIZES = { 1: 22, 2: 17.5, 3: 14.5, 4: 12.5, 5: 11.5, 6: 10.5 }
const BODY_SIZE = 10.5
const CODE_SIZE = 9
const MONO_FAMILY = 'Courier'
const LATIN_FAMILY = 'Helvetica'

const THEME = {
  text: '#1f2937',
  heading: '#0f172a',
  muted: '#64748b',
  accent: '#2563eb',
  code: '#be185d',
  codeBg: '#f6f8fa',
  border: '#e5e7eb',
  quoteBg: '#f8fafc',
  quoteBar: '#93c5fd',
}

/** 行首禁止出现的收尾标点 / 行尾禁止出现的起始标点 */
const CLOSE_PUNCT = new Set(Array.from('，。、；：！？）〕〉》」』】〗”’…'))
const OPEN_PUNCT = new Set(Array.from('（〔〈《「『【〖“‘'))

function isCjkCode(cp) {
  return (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x2e80 && cp <= 0x9fff) || (cp >= 0xa960 && cp <= 0xa97c)
    || (cp >= 0xac00 && cp <= 0xd7fb) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f)
    || (cp >= 0xff00 && cp <= 0xffef) || cp >= 0x20000
}

/** 把一段文字切成可断行的最小单位 */
export function tokenizeText(text) {
  const atoms = []
  let word = ''
  const flushWord = () => {
    if (word) atoms.push({ text: word, kind: 'word' })
    word = ''
  }
  for (const ch of String(text || '')) {
    if (/\s/.test(ch)) {
      flushWord()
      atoms.push({ text: ch, kind: 'space' })
    } else if (isCjkCode(ch.codePointAt(0))) {
      flushWord()
      atoms.push({ text: ch, kind: CLOSE_PUNCT.has(ch) ? 'close' : OPEN_PUNCT.has(ch) ? 'open' : 'cjk' })
    } else {
      word += ch
    }
  }
  flushWord()
  return atoms
}

/**
 * 把带样式的文字片段排成行。
 * @param runs [{ text, style }]
 * @param measure (text, style) => number
 * @returns [{ atoms: [{ text, style, kind, w }], width }]
 */
export function layoutLines(runs, maxWidth, measure, { preserveSpace = false } = {}) {
  const lines = []
  let line = { atoms: [], width: 0 }
  const push = (atom) => {
    const styled = { ...atom, style: atom.style || {} }
    const w = measure(styled.text, styled.style)
    line.atoms.push({ ...styled, w })
    line.width += w
  }
  const flush = () => {
    // 行尾空格不计入宽度
    while (!preserveSpace && line.atoms.length && line.atoms[line.atoms.length - 1].kind === 'space') {
      line.width -= line.atoms.pop().w
    }
    if (line.atoms.length) lines.push(line)
    line = { atoms: [], width: 0 }
  }

  for (const run of runs || []) {
    for (const atom of tokenizeText(run.text)) {
      const styled = { ...atom, style: run.style }
      if (styled.kind === 'space') {
        if (line.atoms.length || preserveSpace) push(styled)
        continue
      }
      const w = measure(styled.text, styled.style)
      if ((line.width + w <= maxWidth || !line.atoms.length) && w <= maxWidth) {
        push(styled)
        continue
      }
      // 收尾标点不能出现在行首：留在本行行尾（允许略微超宽）
      if (styled.kind === 'close') {
        push(styled)
        continue
      }
      // 起始标点不能留在行尾：带到下一行
      const carried = []
      while (line.atoms.length > 1 && line.atoms[line.atoms.length - 1].kind === 'open') {
        carried.unshift(line.atoms.pop())
      }
      line.width = line.atoms.reduce((sum, a) => sum + a.w, 0)
      // 西文单词整体放不下且比整行还长：按字符硬拆
      if (styled.kind === 'word' && w > maxWidth) {
        let piece = ''
        for (const ch of styled.text) {
          if (piece && line.width + measure(piece + ch, styled.style) > maxWidth) {
            push({ ...styled, text: piece })
            piece = ''
            flush()
          }
          piece += ch
        }
        if (piece) push({ ...styled, text: piece })
        for (const atom of carried) push(atom)
        continue
      }
      flush()
      for (const atom of carried) push(atom)
      push(styled)
    }
  }
  flush()
  return lines
}

/** 解析 data URL 里的图片字节与类型 */
export function parseDataUrl(url) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(String(url || ''))
  if (!m) return null
  const binary = atob(m[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const mime = m[1].toLowerCase()
  const kind = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : null
  return { mime, bytes, kind }
}

const readU32 = (view, offset) => view.getUint32(offset)
const readU16 = (view, offset) => view.getUint16(offset)

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('当前环境不支持 DecompressionStream')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

let sfntCache = { source: null, bytes: null }

/**
 * 把 WOFF 解包成 TTF（sfnt）。
 * fontkit 读取 WOFF 时每访问一次 glyf / hmtx 表都会重新解压整张表，生成 PDF 会慢几十倍；
 * 解包一次后直接按偏移读取，宽度测量与字形子集化都变成常数时间。非 WOFF 输入原样返回。
 */
export async function woffToSfnt(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (sfntCache.source === input) return sfntCache.bytes
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  if (input.length < 44 || readU32(view, 0) !== 0x774f4646) return input
  const numTables = readU16(view, 12)
  const tables = []
  for (let i = 0; i < numTables; i += 1) {
    const at = 44 + i * 20
    const tag = String.fromCharCode(...input.subarray(at, at + 4))
    const offset = readU32(view, at + 4)
    const compLength = readU32(view, at + 8)
    const origLength = readU32(view, at + 12)
    const checksum = readU32(view, at + 16)
    const packed = input.subarray(offset, offset + compLength)
    tables.push({ tag, checksum, data: compLength < origLength ? await inflate(packed) : packed })
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
  const entrySelector = Math.floor(Math.log2(numTables))
  const searchRange = 16 * 2 ** entrySelector
  const headerSize = 12 + 16 * numTables
  let offset = headerSize
  const records = tables.map((table) => {
    const record = { ...table, offset }
    offset += (table.data.length + 3) & ~3
    return record
  })
  const out = new Uint8Array(offset)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, readU32(view, 4))
  outView.setUint16(4, numTables)
  outView.setUint16(6, searchRange)
  outView.setUint16(8, entrySelector)
  outView.setUint16(10, numTables * 16 - searchRange)
  records.forEach((record, i) => {
    const at = 12 + i * 16
    for (let k = 0; k < 4; k += 1) out[at + k] = record.tag.charCodeAt(k)
    outView.setUint32(at + 4, record.checksum)
    outView.setUint32(at + 8, record.offset)
    outView.setUint32(at + 12, record.data.length)
    out.set(record.data, record.offset)
  })
  sfntCache = { source: input, bytes: out }
  return out
}

/** HTML 行内节点 → 带样式的文字片段 */
function inlineRuns(node, base = {}) {
  const out = []
  const walk = (el, style) => {
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) {
        out.push({ text: (child.nodeValue || '').replace(/\u00a0/g, ' '), style })
      } else if (child.nodeType === 1) {
        const tag = child.tagName.toLowerCase()
        if (tag === 'br') {
          out.push({ text: '\n', style })
        } else if (tag === 'img') {
          // 图片不进入文字流：由段落拆分渲染为图像元素，避免输出占位标记
        } else {
          const next = { ...style }
          if (tag === 'strong' || tag === 'b') next.bold = true
          else if (tag === 'em' || tag === 'i') next.italic = true
          else if (tag === 'del' || tag === 's' || tag === 'strike') next.strike = true
          else if (tag === 'code') next.mono = true
          else if (tag === 'a') {
            const href = child.getAttribute('href') || ''
            if (/^https?:\/\//i.test(href)) next.link = href
          }
          walk(child, next)
        }
      }
    }
  }
  walk(node, base)
  return out
}

const isBlank = (runs) => !runs || !runs.some((r) => r.text.trim())

let fontPromise = null
/** 下载并解包随站点发布的中文字体（全程只做一次，失败后允许重试） */
export function loadPdfFont(url = PDF_FONT_URL) {
  if (!fontPromise) {
    fontPromise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`字体下载失败（${res.status}）`)
        return res.arrayBuffer()
      })
      .then((buffer) => woffToSfnt(new Uint8Array(buffer)))
    fontPromise.catch(() => { fontPromise = null })
  }
  return fontPromise
}

/**
 * 生成 PDF。
 * @param markdown 正文
 * @param options
 *   - title       文档标题（写入 PDF 属性）
 *   - font        中文字体字节（Uint8Array / Buffer）
 *   - loadImage   (src) => Promise<{ bytes, kind: 'png' | 'jpg' } | null>，加载非 data URL 的图片
 *   - rasterize   (svgText) => Promise<Uint8Array | null>，把画板 SVG 转成 PNG
 *   - onProgress  (done, total) => void
 * @returns {Promise<Uint8Array>}
 */
export async function markdownToPdfBytes(markdown, options = {}) {
  const { title = '', font, loadImage = null, rasterize = null, onProgress = null, onImageError = null } = options
  if (!font) throw new Error('缺少中文字体数据')
  const { default: PDFDocument } = await import('pdfkit/js/pdfkit.standalone.js')
  const doc = new PDFDocument({
    size: [PAGE_WIDTH, PAGE_HEIGHT],
    margins: MARGIN,
    bufferPages: true,
    info: { Title: title || '未命名文档', Creator: 'AI Cast Hub · Markdown On' },
  })
  const chunks = []
  doc.on('data', (c) => chunks.push(c))
  const ended = new Promise((resolve) => doc.on('end', resolve))

  // ---------- 字体与度量 ----------
  doc.font(await woffToSfnt(font))
  const cjkFont = doc._font
  const CJK = cjkFont.name
  const cjkHas = (cp) => (typeof cjkFont.font?.hasGlyphForCodePoint === 'function' ? cjkFont.font.hasGlyphForCodePoint(cp) : true)
  const sizeOf = (style) => style?.size || BODY_SIZE
  const styleKey = (s) => `${s?.mono ? 'm' : 'n'}|${sizeOf(s)}`
  /** 每个字符应使用的字体；返回 null 表示所有字体都没有这个字形（如表情），跳过 */
  function familyFor(style, ch) {
    const cp = ch.codePointAt(0)
    if (style?.mono) {
      if (cp >= 0x20 && cp <= 0x7e) return MONO_FAMILY
      return cjkHas(cp) ? CJK : null
    }
    if (cjkHas(cp)) return CJK
    if (cp >= 0x20 && cp <= 0xff) return LATIN_FAMILY
    return null
  }
  function segments(text, style) {
    const segs = []
    let cur = null
    for (const ch of String(text)) {
      if (ch === ' ') {
        if (cur) cur.text += ch
        else segs.push((cur = { family: CJK, text: ' ' }))
        continue
      }
      const family = familyFor(style, ch)
      if (!family) continue
      if (!cur || cur.family !== family) {
        cur = { family, text: ch }
        segs.push(cur)
      } else {
        cur.text += ch
      }
    }
    return segs
  }
  /** 单个字形在 1000 单位下的原始宽度（按字体族与字符缓存，避免反复走排版引擎） */
  const advanceCache = new Map()
  function advanceOf(family, ch) {
    const key = `${family}|${ch}`
    let w = advanceCache.get(key)
    if (w == null) {
      if (family === CJK) {
        w = cjkFont.font.glyphForCodePoint(ch.codePointAt(0)).advanceWidth
      } else {
        // 内置的 Courier / Helvetica 是 AFM 标准字体，直接按 1000 单位取字宽
        w = doc.font(family)._font.widthOfString(ch, 1000) || 0
      }
      if (advanceCache.size < 200000) advanceCache.set(key, w)
    }
    return w
  }
  function measure(text, style) {
    let width = 0
    const size = sizeOf(style)
    for (const seg of segments(text, style)) {
      let w = 0
      for (const ch of seg.text) w += advanceOf(seg.family, ch)
      width += (w * size) / 1000
    }
    return width
  }
  const metricCache = new Map()
  function metrics(style) {
    const key = styleKey(style)
    let m = metricCache.get(key)
    if (!m) {
      doc.font(style?.mono ? MONO_FAMILY : CJK).fontSize(sizeOf(style))
      const ascent = (doc._font.ascender / 1000) * sizeOf(style)
      m = { ascent, height: Math.max(doc.currentLineHeight(true), sizeOf(style) * 1.25) }
      metricCache.set(key, m)
    }
    return m
  }
  const lineHeight = (line) => {
    const ascent = Math.max(...line.atoms.map((a) => metrics(a.style).ascent))
    const bottom = Math.max(...line.atoms.map((a) => metrics(a.style).height - metrics(a.style).ascent))
    return { ascent, descent: bottom }
  }
  const heightOf = (lines) => lines.reduce((h, line) => {
    const { ascent, descent } = lineHeight(line)
    return h + ascent + descent
  }, 0)

  const contentWidth = PAGE_WIDTH - MARGIN.left - MARGIN.right
  const pageBottom = PAGE_HEIGHT - MARGIN.bottom
  const contentHeight = pageBottom - MARGIN.top
  const ensure = (height) => {
    if (doc.y + height > pageBottom && doc.y > MARGIN.top + 1) doc.addPage()
  }

  function drawLine(line, x, baseline) {
    const { ascent } = lineHeight(line)
    let cursor = x
    for (const atom of line.atoms) {
      const size = sizeOf(atom.style)
      const color = atom.style.color || (atom.style.link ? THEME.accent : atom.style.muted ? THEME.muted : atom.style.mono ? THEME.code : THEME.text)
      const bold = !!atom.style.bold
      doc.save()
      doc.fillColor(color)
      if (bold) {
        doc.strokeColor(color)
        doc.lineWidth(size * 0.03)
      }
      for (const seg of segments(atom.text, atom.style)) {
        doc.font(seg.family).fontSize(size)
        const segAscent = (doc._font.ascender / 1000) * size
        const segWidth = doc.widthOfString(seg.text)
        drawText(seg.text, cursor, baseline - segAscent, {
          lineBreak: false,
          fill: true,
          stroke: bold,
          oblique: !!atom.style.italic,
          strike: !!atom.style.strike,
          underline: !!atom.style.link,
          link: atom.style.link || undefined,
          // lineBreak:false 时 pdfkit 不会自己算行宽，删除线 / 下划线 / 链接热区都需要它
          textWidth: segWidth,
          wordCount: 1,
        })
        cursor += segWidth
      }
      doc.restore()
    }
  }

  /**
   * 按绝对坐标绘制一段文字，且不改动排版光标。
   * pdfkit 的 doc.text(x, y) 会把 doc.x / doc.y 一并改成传入的坐标，
   * 自行排版时必须隔离这个副作用，否则后续元素的位置会跟着漂移。
   */
  function drawText(text, x, y, options) {
    const cursorX = doc.x
    const cursorY = doc.y
    doc.text(text, x, y, options)
    doc.x = cursorX
    doc.y = cursorY
  }

  /** 当前正在绘制的页（始终是缓冲区里的最后一页） */
  const currentPageIndex = () => {
    const range = doc.bufferedPageRange()
    return range.start + range.count - 1
  }

  /**
   * 排版并绘制行内文字，返回占用高度。
   * paginate：逐行判断分页，放不下的行真正落到新的一页（按页切换绘制），并把 doc.y 更新为最后一页上的结束位置；
   * box：为每一页上的文字段先铺底色（引用块），再绘制文字。
   */
  function drawRuns(runs, x, y, width, { preserveSpace = false, paginate = false, box = null } = {}) {
    const lines = layoutLines(runs, width, measure, { preserveSpace })
    if (!lines.length) return 0
    const padY = box ? box.padY : 0
    const padX = box ? box.padX : 0
    // 第一遍：确定每行所在页与位置、分页点
    const placed = []
    let cursor = y
    let segTop = y - padY
    let page = currentPageIndex()
    for (const line of lines) {
      const { ascent, descent } = lineHeight(line)
      if (paginate && cursor + ascent + descent > pageBottom && cursor > MARGIN.top + 1) {
        if (box) placed.push({ box: [segTop, cursor + padY], page })
        doc.addPage()
        page += 1
        cursor = MARGIN.top + padY
        segTop = MARGIN.top
      }
      placed.push({ line, baseline: cursor + ascent, page })
      cursor += ascent + descent
    }
    if (box) placed.push({ box: [segTop, cursor + padY], page })
    // 第二遍：按页切换，先铺底色再画文字，最后回到最后一页
    for (const item of placed) {
      if (!item.box) continue
      doc.switchToPage(item.page)
      doc.save()
      doc.fillColor(box.fill)
      doc.roundedRect(x - padX, item.box[0], width + padX * 2, item.box[1] - item.box[0], box.radius ?? 6).fill()
      if (box.bar) {
        doc.fillColor(box.bar)
        doc.rect(x - padX, item.box[0] + (box.radius ?? 6) * 0.35, 3, item.box[1] - item.box[0] - (box.radius ?? 6) * 0.7).fill()
      }
      doc.restore()
    }
    for (const item of placed) {
      if (!item.line) continue
      doc.switchToPage(item.page)
      drawLine(item.line, x, item.baseline)
    }
    if (page !== currentPageIndex()) doc.switchToPage(page)
    const end = cursor + (box ? padY : 0)
    if (paginate) doc.y = end
    return end - y
  }

  // ---------- 块级元素 ----------
  const outlineStack = []
  const body = new DOMParser().parseFromString(renderMarkdown(markdown), 'text/html').body
  const blocks = Array.from(body.childNodes).filter((n) => n.nodeType === 1)

  function drawCodeBlock(code) {
    const pad = 10
    const style = { size: CODE_SIZE, mono: true, color: '#1e293b' }
    const lineRuns = String(code || '').replace(/\n$/, '').split('\n').map((text) => ({ text: text || ' ', style }))
    // 源码里的换行必须保留：每一行单独排版，过长的行再折行
    const laid = lineRuns.flatMap((run) => layoutLines([run], contentWidth - pad * 2, measure, { preserveSpace: true }))
    if (!laid.length) return
    const rowH = metrics(style).height
    const boxH = (rows) => rows * rowH + pad * 2
    // 整块放不下当前页、但放得下一整页：另起一页；超过一页的长代码按页分段
    if (doc.y + boxH(laid.length) > pageBottom && boxH(laid.length) <= contentHeight && doc.y > MARGIN.top + 1) doc.addPage()
    else ensure(boxH(Math.min(laid.length, 3)))
    let index = 0
    while (index < laid.length) {
      const fit = Math.max(1, Math.floor((pageBottom - pad - (doc.y + pad)) / rowH))
      const rows = Math.min(fit, laid.length - index)
      doc.save()
      doc.fillColor(THEME.codeBg).strokeColor(THEME.border).lineWidth(0.6)
      doc.roundedRect(MARGIN.left, doc.y, contentWidth, boxH(rows), 6).fillAndStroke()
      doc.restore()
      for (let i = 0; i < rows; i += 1) {
        drawLine(laid[index + i], MARGIN.left + pad, doc.y + pad + i * rowH + metrics(style).ascent)
      }
      doc.y += boxH(rows)
      index += rows
      if (index < laid.length) doc.addPage()
    }
    doc.y += 9
  }

  async function drawImage(src, svgText, params = {}) {
    let payload = null
    try {
      if (svgText) {
        const png = rasterize ? await rasterize(svgText) : null
        if (png) payload = { bytes: png, kind: 'png' }
      } else if (src.startsWith('data:')) {
        const parsed = parseDataUrl(src)
        if (parsed?.kind) payload = { bytes: parsed.bytes, kind: parsed.kind }
      } else if (loadImage) {
        payload = await loadImage(src)
      }
    } catch (_) {
      payload = null
    }
    const maxW = contentWidth
    const maxH = contentHeight * 0.6
    if (!payload) {
      if (typeof onImageError === 'function') { try { onImageError(src) } catch (_) {} }
      // 无法嵌入的图片：友好占位框（不输出源码/编码）
      ensure(44)
      doc.save()
      doc.fillColor('#f1f5f9').strokeColor(THEME.border).lineWidth(0.8)
      doc.roundedRect(MARGIN.left, doc.y, 200, 36, 6).fillAndStroke()
      doc.fillColor(THEME.muted).fontSize(9)
      drawText('（图片未能导出）', MARGIN.left + 10, doc.y + 11, { lineBreak: false })
      doc.restore()
      doc.y += 36 + 9
      return
    }
    try {
      // pdfkit standalone 只接受 Buffer / ArrayBuffer / dataURL 字符串，Uint8Array 会被误当作文件路径
      const raw = payload.bytes instanceof ArrayBuffer
        ? payload.bytes
        : payload.bytes.buffer.slice(payload.bytes.byteOffset || 0, (payload.bytes.byteOffset || 0) + payload.bytes.byteLength)
      const img = doc.openImage(raw)
      let scale = Math.min(maxW / img.width, maxH / img.height, 2)
      let w = img.width * scale
      let h = img.height * scale
      // 编辑器预览里的显式宽高优先，保持比例
      const pw = Number(params.w) || 0
      const ph = Number(params.h) || 0
      if (pw && ph) { w = Math.min(pw, maxW); h = ph }
      else if (pw) { w = Math.min(pw, maxW); h = img.height * (w / img.width) }
      else if (ph) { h = Math.min(ph, maxH); w = img.width * (h / img.height) }
      if (w > maxW) { w = maxW; h = img.height * (w / img.width) }
      const align = params.align || 'center'
      const x = align === 'left' ? MARGIN.left : align === 'right' ? MARGIN.left + contentWidth - w : MARGIN.left + (contentWidth - w) / 2
      ensure(h + 6)
      const rot = Number(params.rot) || 0
      if (rot) {
        // pdfkit rotate 为逆时针正角，浏览器 transform 为顺时针正角，取负保持一致
        doc.save()
        doc.rotate(-rot, { origin: [x + w / 2, doc.y + h / 2] })
        doc.image(img, x, doc.y, { width: w, height: h })
        doc.restore()
      } else {
        doc.image(img, x, doc.y, { width: w, height: h })
      }
      doc.y += h + 9
    } catch (_) {
      if (typeof onImageError === 'function') { try { onImageError(src) } catch (_) {} }
      doc.y += 6
    }
  }

  async function drawTable(table) {
    if (!table) return
    const headRow = table.querySelector('thead tr')
    const rows = [headRow, ...Array.from(table.querySelectorAll('tbody tr'))].filter(Boolean)
    if (!rows.length) return
    const colCount = Math.max(...rows.map((r) => r.children.length))
    if (!colCount) return
    const cellPad = 6
    const cellStyle = { size: 9.5 }
    const headStyle = { size: 9.5, bold: true, color: THEME.heading }
    const cells = rows.map((row, r) => Array.from({ length: colCount }, (_, c) => {
      const cell = row.children[c]
      return cell ? inlineRuns(cell, r === 0 ? headStyle : cellStyle) : []
    }))
    // 列宽：取每列的自然宽度，总宽超出可用宽度时按比例压缩，否则把剩余空间分给各列（上限 2.2 倍）
    const natural = Array.from({ length: colCount }, (_, c) => Math.max(
      20, ...cells.map((row) => row[c].reduce((sum, r) => sum + measure(r.text, r.style), 0))
    ))
    const available = contentWidth - colCount * cellPad * 2
    const total = natural.reduce((a, b) => a + b, 0)
    let widths
    if (total > available) widths = natural.map((w) => (w / total) * available)
    else widths = natural.map((w) => Math.min(w * 2.2, w + (available - total) * (w / total)))
    const slack = available - widths.reduce((a, b) => a + b, 0)
    if (slack > 0) widths[widths.length - 1] += slack

    /** 单元格排版；空单元格补一个只有样式的占位行，保证行高至少一行 */
    const cellLines = (runs, width) => {
      const laid = layoutLines(runs, width, measure)
      return laid.length ? laid : [{ atoms: [{ text: '', style: runs[0]?.style || cellStyle, kind: 'word', w: 0 }], width: 0 }]
    }
    const headLines = cells[0].map((runs, c) => cellLines(runs, widths[c]))
    const rowHeight = (linesPerCell) => Math.max(...linesPerCell.map((lines) => heightOf(lines))) + cellPad * 2
    const headH = rowHeight(headLines)
    ensure(headH + 20)
    const drawHead = () => {
      let x = MARGIN.left
      doc.save()
      doc.fillColor('#f8fafc').strokeColor(THEME.border).lineWidth(0.8)
      doc.roundedRect(MARGIN.left, doc.y, contentWidth, headH, 4).fillAndStroke()
      doc.fillColor(THEME.heading)
      cells[0].forEach((runs, c) => {
        drawRuns(runs, x + cellPad, doc.y + cellPad, widths[c])
        x += widths[c] + cellPad * 2
      })
      doc.restore()
      doc.y += headH
    }
    drawHead()
    doc.save()
    doc.strokeColor(THEME.border).lineWidth(0.5)
    for (let r = 1; r < rows.length; r += 1) {
      const lines = cells[r].map((runs, c) => cellLines(runs, widths[c]))
      const rowH = rowHeight(lines)
      if (doc.y + rowH > pageBottom) {
        doc.restore()
        doc.addPage()
        drawHead()
        doc.save()
        doc.strokeColor(THEME.border).lineWidth(0.5)
      }
      let x = MARGIN.left
      cells[r].forEach((runs, c) => {
        drawRuns(runs, x + cellPad, doc.y + cellPad, widths[c])
        x += widths[c] + cellPad * 2
      })
      doc.y += rowH
      doc.moveTo(MARGIN.left, doc.y).lineTo(MARGIN.left + contentWidth, doc.y).stroke()
    }
    doc.restore()
    doc.y += 9
  }

  for (let index = 0; index < blocks.length; index += 1) {
    const el = blocks[index]
    const tag = el.tagName.toLowerCase()
    const is = (name) => !!el.classList?.contains(name)
    onProgress?.(index, blocks.length)

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1])
      const runs = inlineRuns(el, { size: HEADING_SIZES[level], bold: true, color: THEME.heading })
      const lines = layoutLines(runs, contentWidth, measure)
      const h = heightOf(lines)
      const before = level === 1 ? 20 : level === 2 ? 15 : 11
      // 标题不落在页尾：后面至少留出两行正文
      if (doc.y + before + h + BODY_SIZE * 3 > pageBottom) doc.addPage()
      else doc.y += index === 0 ? 0 : before
      try {
        const parent = level > 1 ? (outlineStack[level - 2] || doc.outline) : doc.outline
        outlineStack[level - 1] = parent.addItem(el.textContent.replace(/\s+/g, ' ').trim() || `标题 ${level}`, { top: doc.y })
        outlineStack.length = level
      } catch (_) {
        /* 书签失败不影响正文 */
      }
      doc.y += drawRuns(runs, MARGIN.left, doc.y, contentWidth) + (level <= 2 ? 8 : 5)
    } else if (tag === 'p') {
      // 段落按图片拆段：图片渲染为图像元素（位置/大小/旋转/对齐跟随预览），文字连续渲染，不输出占位标记
      const images = Array.from(el.querySelectorAll('img'))
      if (images.length) {
        const styleText = (imgEl) => imgEl.getAttribute('style') || ''
        const readPx = (style, prop) => {
          const m = style.match(new RegExp(`${prop}:\\s*(-?\\d+(?:\\.\\d+)?)`))
          return m ? Number(m[1]) : null
        }
        const paramsOf = (imgEl) => {
          const style = styleText(imgEl)
          const params = {}
          const w = readPx(style, 'width')
          const h = readPx(style, 'height')
          const rotM = style.match(/rotate\((-?\d+(?:\.\d+)?)deg\)/)
          if (w) params.w = w
          if (h) params.h = h
          if (rotM) params.rot = Number(rotM[1])
          const ml = /margin-left:\s*auto/.test(style)
          const mr = /margin-right:\s*auto/.test(style)
          if (ml && mr) params.align = 'center'
          else if (mr) params.align = 'left'
          else if (ml) params.align = 'right'
          return params
        }
        // 把段落子节点按 img 切成片段
        const frags = []
        let textFrag = []
        const flushText = () => {
          if (!textFrag.length) return
          const holder = document.createElement('div')
          for (const node of textFrag) holder.appendChild(node)
          frags.push({ type: 'text', holder })
          textFrag = []
        }
        for (const child of Array.from(el.childNodes)) {
          if (child.nodeType === 1 && child.tagName.toLowerCase() === 'img') {
            flushText()
            frags.push({ type: 'img', el: child })
          } else {
            textFrag.push(child.cloneNode(true))
          }
        }
        flushText()
        for (const frag of frags) {
          if (frag.type === 'img') {
            await drawImage(frag.el.getAttribute('src') || '', null, paramsOf(frag.el))
          } else {
            const runs = inlineRuns(frag.holder, { size: BODY_SIZE })
            if (!isBlank(runs)) {
              drawRuns(runs, MARGIN.left, doc.y, contentWidth, { paginate: true })
              doc.y += 7
            }
          }
        }
      } else {
        const runs = inlineRuns(el, { size: BODY_SIZE })
        if (!isBlank(runs)) {
          drawRuns(runs, MARGIN.left, doc.y, contentWidth, { paginate: true })
          doc.y += 7
        }
      }
    } else if (tag === 'ul' || tag === 'ol') {
      const ordered = tag === 'ol'
      const taskList = is('md-task-list')
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li')
      for (let i = 0; i < items.length; i += 1) {
        const checked = items[i].getAttribute('data-checked') === 'true'
        const runs = inlineRuns(items[i], { size: BODY_SIZE }).filter((r) => !/^\s*[☑☐]\s*$/.test(r.text))
        const indent = 20
        const lines = layoutLines(runs, contentWidth - indent, measure)
        const y0 = doc.y
        const boxY = y0 + lineHeight(lines[0] || { atoms: [{ style: {} }] }).ascent - 8
        doc.save()
        if (taskList) {
          doc.lineWidth(1).fillAndStroke(checked ? '#16a34a' : '#ffffff', checked ? '#16a34a' : '#cbd5e1')
          doc.roundedRect(MARGIN.left + 2, boxY, 10, 10, 2).fillAndStroke()
          if (checked) {
            doc.strokeColor('#ffffff').lineWidth(1.5)
            doc.moveTo(MARGIN.left + 4, boxY + 5).lineTo(MARGIN.left + 6, boxY + 7.2).lineTo(MARGIN.left + 10.5, boxY + 2.6).stroke()
          }
        } else {
          const marker = ordered ? `${i + 1}.` : '•'
          doc.font(CJK).fontSize(BODY_SIZE).fillColor(THEME.muted)
          drawText(marker, MARGIN.left + indent - 10 - doc.widthOfString(marker), y0, { lineBreak: false })
        }
        doc.restore()
        drawRuns(runs, MARGIN.left + indent, y0, contentWidth - indent, { paginate: true })
        doc.y += 3
      }
      doc.y += 5
    } else if (tag === 'blockquote') {
      const runs = inlineRuns(el, { size: BODY_SIZE, color: THEME.muted })
      const padX = 14
      const padY = 7
      doc.y += drawRuns(runs, MARGIN.left + padX, doc.y + padY, contentWidth - padX * 2, {
        paginate: true,
        box: { padX, padY, fill: THEME.quoteBg, radius: 6, bar: THEME.quoteBar },
      })
      doc.y += 9
    } else if (tag === 'pre') {
      drawCodeBlock(el.textContent || '')
    } else if (tag === 'hr') {
      ensure(22)
      doc.y += 8
      doc.save()
      doc.strokeColor(THEME.border).lineWidth(0.8)
      doc.moveTo(MARGIN.left, doc.y).lineTo(MARGIN.left + contentWidth, doc.y).stroke()
      doc.restore()
      doc.y += 8
    } else if (tag === 'table') {
      await drawTable(el)
    } else if (is('md-table-wrap')) {
      await drawTable(el.querySelector('table'))
    } else if (is('md-board')) {
      await drawImage('', el.querySelector('svg')?.outerHTML || '')
    } else if (is('md-mermaid')) {
      // 文本绘图（Mermaid）：以渲染后的 SVG 栅格化为图片嵌入 PDF
      const svg = el.querySelector('.md-mermaid-chart svg')?.outerHTML || el.querySelector('svg')?.outerHTML || ''
      if (svg) await drawImage('', svg)
      else {
        const src = el.getAttribute('data-mermaid') || ''
        if (src) drawCodeBlock(src)
      }
    } else if (!isBlank(inlineRuns(el))) {
      drawRuns(inlineRuns(el, { size: BODY_SIZE }), MARGIN.left, doc.y, contentWidth, { paginate: true })
      doc.y += 6
    }
  }
  onProgress?.(blocks.length, blocks.length)

  // ---------- 页脚：页码 ----------
  const range = doc.bufferedPageRange()
  const total = range.count
  for (let i = 0; i < total; i += 1) {
    doc.switchToPage(range.start + i)
    doc.save()
    // 页脚位于下边距之内：必须关闭自动换行，否则 pdfkit 会因为越过正文区底部而新开一页
    const footerY = PAGE_HEIGHT - 40
    doc.font(LATIN_FAMILY).fontSize(8.5).fillColor('#94a3b8')
    const pageLabel = `${i + 1} / ${total}`
    drawText(pageLabel, MARGIN.left + (contentWidth - doc.widthOfString(pageLabel)) / 2, footerY, { lineBreak: false })
    if (title) {
      doc.font(CJK).fontSize(8.5)
      drawText(title, MARGIN.left, footerY, { lineBreak: false })
    }
    doc.restore()
  }
  doc.flushPages()
  doc.end()
  await ended
  const totalBytes = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk), offset)
    offset += chunk.length
  }
  return out
}
