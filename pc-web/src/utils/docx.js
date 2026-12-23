/**
 * Word (.docx) 导入 / 导出工具（零依赖）
 *
 * - 导出：将 Markdown 转成最小可用的 OOXML 包（store 方式 ZIP，无需压缩），
 *   包含 [Content_Types].xml、_rels/.rels、word/document.xml、word/styles.xml。
 * - 导入：读取 .docx 的 word/document.xml（支持 store / deflate-raw 解压），
 *   解析标题、段落、列表、加粗/斜体/删除线/行内代码、表格并转为 Markdown。
 *
 * 依赖浏览器 / Node 22 的 Blob、TextEncoder、DecompressionStream 与 DOMParser。
 */

const XML_NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const XML_NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// ---------------- 通用 ----------------
function xmlEscape(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function encodeUtf8(text) {
  return new TextEncoder().encode(String(text ?? ''))
}

// ---------------- CRC32（ZIP 必需） ----------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

// ---------------- ZIP 写入（STORE） ----------------
export function buildZip(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  const entries = files.map((f) => ({
    nameBytes: encodeUtf8(f.name),
    data: f.data instanceof Uint8Array ? f.data : encodeUtf8(f.data),
  }))
  entries.forEach((entry) => {
    const crc = crc32(entry.data)
    const localHeader = new Uint8Array(30 + entry.nameBytes.length)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true) // version needed
    lv.setUint16(6, 0x0800, true) // UTF-8 flag
    lv.setUint16(8, 0, true) // method store
    lv.setUint16(10, 0, true) // mod time
    lv.setUint16(12, 0x21, true) // mod date (1980-01-01)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, entry.data.length, true)
    lv.setUint32(22, entry.data.length, true)
    lv.setUint16(26, entry.nameBytes.length, true)
    lv.setUint16(28, 0, true)
    localHeader.set(entry.nameBytes, 30)
    localParts.push(localHeader, entry.data)

    const central = new Uint8Array(46 + entry.nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0x21, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, entry.data.length, true)
    cv.setUint32(24, entry.data.length, true)
    cv.setUint16(28, entry.nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    central.set(entry.nameBytes, 46)
    centralParts.push(central)
    offset += localHeader.length + entry.data.length
  })
  const centralSize = centralParts.reduce((n, p) => n + p.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  const total = offset + centralSize + eocd.length
  const out = new Uint8Array(total)
  let pos = 0
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

// ---------------- ZIP 读取 ----------------
async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('当前环境不支持解压 docx')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const buffer = await new Response(stream).arrayBuffer()
  return new Uint8Array(buffer)
}

async function readZipEntry(arrayBuffer, targetName) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // 从尾部查找 EOCD
  const min = Math.max(0, bytes.length - 65557)
  let eocd = -1
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 docx（ZIP）文件')
  const total = view.getUint16(eocd + 10, true)
  let ptr = view.getUint32(eocd + 16, true)
  for (let i = 0; i < total; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)
    const name = new TextDecoder().decode(bytes.slice(ptr + 46, ptr + 46 + nameLen))
    ptr += 46 + nameLen + extraLen + commentLen
    if (name !== targetName) continue
    const lNameLen = view.getUint16(localOffset + 26, true)
    const lExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const raw = bytes.slice(dataStart, dataStart + compSize)
    if (method === 0) return raw
    if (method === 8) return inflateRawBytes(raw)
    throw new Error(`不支持的 docx 压缩方式：${method}`)
  }
  return null
}

/**
 * 读取整个 ZIP 压缩包（支持 store 与 deflate-raw），用于导入 Markdown 目录树压缩包。
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {Promise<Array<{name: string, data: Uint8Array}>>}
 */
export async function readZipEntries(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const min = Math.max(0, bytes.length - 65557)
  let eocd = -1
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 压缩包')
  const total = view.getUint16(eocd + 10, true)
  let ptr = view.getUint32(eocd + 16, true)
  const entries = []
  for (let i = 0; i < total; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)
    const name = new TextDecoder().decode(bytes.slice(ptr + 46, ptr + 46 + nameLen))
    ptr += 46 + nameLen + extraLen + commentLen
    if (name.endsWith('/')) continue
    const lNameLen = view.getUint16(localOffset + 26, true)
    const lExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const raw = bytes.slice(dataStart, dataStart + compSize)
    if (method === 0) entries.push({ name, data: raw })
    else if (method === 8) entries.push({ name, data: await inflateRawBytes(raw) })
  }
  return entries
}

// ---------------- XML 解析辅助 ----------------
function tagLocal(el) {
  return String(el?.tagName || el?.nodeName || '').split(':').pop().toLowerCase()
}

function isTag(el, name) {
  return !!el && el.nodeType === 1 && tagLocal(el) === String(name).toLowerCase()
}

function childEls(node, name) {
  const out = []
  if (!node?.childNodes) return out
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 1 && (!name || isTag(child, name))) out.push(child)
  }
  return out
}

function attrVal(el, name) {
  if (!el) return ''
  return el.getAttribute(`w:${name}`) || el.getAttribute(name) || ''
}

function findFirst(node, name) {
  if (!node) return null
  for (const child of Array.from(node.childNodes || [])) {
    if (child.nodeType !== 1) continue
    if (isTag(child, name)) return child
    const found = findFirst(child, name)
    if (found) return found
  }
  return null
}

function parseXml(xml) {
  const Parser = typeof DOMParser !== 'undefined'
    ? DOMParser
    : (typeof window !== 'undefined' ? window.DOMParser : null)
  if (!Parser) throw new Error('当前环境不支持解析 docx')
  return new Parser().parseFromString(xml, 'application/xml')
}

function runTextMarkdown(runEl) {
  const rPr = childEls(runEl, 'rPr')[0] || null
  const has = (tag) => {
    const el = rPr ? childEls(rPr, tag)[0] : null
    if (!el) return false
    const val = attrVal(el, 'val')
    return !(val === '0' || val === 'false')
  }
  const bold = has('b')
  const italic = has('i')
  const strike = has('strike') || has('dstrike')
  const rFonts = rPr ? childEls(rPr, 'rFonts')[0] : null
  const shd = rPr ? childEls(rPr, 'shd')[0] : null
  const code = (/consolas|menlo/i.test(`${attrVal(rFonts, 'ascii')} ${attrVal(rFonts, 'hAnsi')}`) && /F1F5F9/i.test(attrVal(shd, 'fill')))
  let text = ''
  const walk = (node) => {
    for (const child of Array.from(node.childNodes || [])) {
      if (child.nodeType !== 1) continue
      const tag = tagLocal(child)
      if (tag === 'rpr') continue
      if (tag === 't') text += child.textContent || ''
      else if (tag === 'tab') text += '\t'
      else if (tag === 'br' || tag === 'cr') text += '\n'
      else if (tag === 'instrtext' || tag === 'deltext') {
        if (tag === 'deltext') text += child.textContent || ''
      } else walk(child)
    }
  }
  walk(runEl)
  if (!text) return ''
  if (strike) text = `~~${text}~~`
  if (bold && italic) text = `***${text}***`
  else if (bold) text = `**${text}**`
  else if (italic) text = `*${text}*`
  if (code) text = `\`${text}\``
  return text
}

function collectRuns(node, out = []) {
  for (const child of Array.from(node.childNodes || [])) {
    if (child.nodeType !== 1) continue
    if (isTag(child, 'r')) {
      const md = runTextMarkdown(child)
      if (md) out.push(md)
    } else {
      collectRuns(child, out)
    }
  }
  return out
}

function paragraphStyle(pEl) {
  const pPr = childEls(pEl, 'pPr')[0] || null
  if (!pPr) return ''
  return attrVal(childEls(pPr, 'pStyle')[0], 'val')
}

function collectRawText(node, out = []) {
  for (const child of Array.from(node.childNodes || [])) {
    if (child.nodeType !== 1) continue
    const tag = tagLocal(child)
    if (tag === 'rpr' || tag === 'ppr') continue
    if (tag === 't') out.push(child.textContent || '')
    else if (tag === 'tab') out.push('\t')
    else if (tag === 'br' || tag === 'cr') out.push('\n')
    else collectRawText(child, out)
  }
  return out.join('')
}

function paragraphToMarkdown(pEl) {
  const pPr = childEls(pEl, 'pPr')[0] || null
  let level = 0
  let isList = false
  let style = ''
  if (pPr) {
    const pStyle = childEls(pPr, 'pStyle')[0]
    style = attrVal(pStyle, 'val')
    if (style) {
      let m = style.match(/^heading\s*([1-6])$/i) || style.match(/^标题\s*([1-6])$/)
      if (m) level = Number(m[1])
      else if (/^title$/i.test(style)) level = 1
    }
    const outline = childEls(pPr, 'outlineLvl')[0]
    if (!level && outline) {
      const lvl = Number(attrVal(outline, 'val'))
      if (Number.isFinite(lvl) && lvl >= 0 && lvl <= 5) level = lvl + 1
    }
    const numPr = childEls(pPr, 'numPr')[0]
    if (numPr) {
      const numId = childEls(numPr, 'numId')[0]
      const idVal = attrVal(numId, 'val')
      if (!numId || (idVal !== '0' && idVal !== '')) isList = true
    }
  }
  const text = collectRuns(pEl).join('').trim()
  if (!text) return ''
  if (level) return `${'#'.repeat(level)} ${text}`
  if (/^quote$/i.test(style)) return `> ${text}`
  if (/^listparagraph$/i.test(style) || isList) {
    if (/^☑\s+/.test(text)) return `- [x] ${text.replace(/^☑\s+/, '')}`
    if (/^☐\s+/.test(text)) return `- [ ] ${text.replace(/^☐\s+/, '')}`
    if (/^•\s*/.test(text)) return `- ${text.replace(/^•\s*/, '')}`
    if (/^\d+\.\s/.test(text)) return text
    return isList ? `- ${text}` : text
  }
  return text
}

function tableToMarkdown(tblEl) {
  const rows = childEls(tblEl, 'tr')
  const matrix = rows.map((tr) => childEls(tr, 'tc').map((tc) => {
    const cellLines = []
    const walkParagraphs = (node) => {
      for (const child of Array.from(node.childNodes || [])) {
        if (child.nodeType !== 1) continue
        if (isTag(child, 'p')) {
          const txt = collectRuns(child).join('').trim()
          if (txt) cellLines.push(txt)
        } else if (!isTag(child, 'tcPr')) {
          walkParagraphs(child)
        }
      }
    }
    walkParagraphs(tc)
    return cellLines.join(' ').replace(/\|/g, '\\|')
  }))
  const nonEmpty = matrix.filter((r) => r.some((c) => c !== ''))
  if (!nonEmpty.length) return ''
  const width = Math.max(...nonEmpty.map((r) => r.length))
  const norm = nonEmpty.map((r) => Array.from({ length: width }, (_, i) => r[i] || ''))
  const head = norm[0]
  const body = norm.slice(1)
  const lines = [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ]
  return lines.join('\n')
}

/** 将 word/document.xml 字符串转换为 Markdown */
export function docxXmlToMarkdown(xml) {
  const doc = parseXml(xml)
  const body = findFirst(doc.documentElement || doc, 'body') || doc.documentElement || doc
  const blocks = []
  let codeBuf = []
  const flushCode = () => {
    if (!codeBuf.length) return
    blocks.push('```\n' + codeBuf.join('\n') + '\n```')
    codeBuf = []
  }
  const walk = (node) => {
    for (const child of childEls(node)) {
      const name = tagLocal(child)
      if (name === 'p') {
        if (/^codeblock$/i.test(paragraphStyle(child))) {
          codeBuf.push(collectRawText(child).replace(/\n$/, ''))
          continue
        }
        flushCode()
        const md = paragraphToMarkdown(child)
        if (md) blocks.push(md)
      } else if (name === 'tbl') {
        flushCode()
        const md = tableToMarkdown(child)
        if (md) blocks.push(md)
      } else if (name === 'sdt' || name === 'sdtcontent') {
        walk(child)
      } else if (name === 'sectpr') {
        /* 页面设置忽略 */
      }
    }
  }
  walk(body)
  flushCode()
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 导入 .docx 文件（ArrayBuffer）并转为 Markdown 文本 */
export async function docxToMarkdown(arrayBuffer) {
  const xmlBytes = await readZipEntry(arrayBuffer, 'word/document.xml')
  if (!xmlBytes) throw new Error('docx 中缺少 word/document.xml')
  const xml = new TextDecoder('utf-8').decode(xmlBytes)
  return docxXmlToMarkdown(xml)
}

// ---------------- Markdown → DOCX ----------------
function escapeMdInline(text) {
  return String(text ?? '')
}

function runsXml(text) {
  const source = String(text ?? '')
  if (!source) return ''
  const re = /(\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|`([^`]+)`|\*([^*\n]+)\*)/g
  let out = ''
  let last = 0
  let m
  const pushRun = (content, props = {}) => {
    if (!content) return
    const rPr = []
    if (props.bold) rPr.push('<w:b/>')
    if (props.italic) rPr.push('<w:i/>')
    if (props.strike) rPr.push('<w:strike/>')
    if (props.code) rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/>', '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>')
    const lines = String(content).split('\n')
    const parts = lines.map((line, idx) => `${idx ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`).join('')
    out += `<w:r>${rPr.length ? `<w:rPr>${rPr.join('')}</w:rPr>` : ''}${parts}</w:r>`
  }
  while ((m = re.exec(source))) {
    if (m.index > last) pushRun(source.slice(last, m.index))
    if (m[2] !== undefined) pushRun(m[2], { bold: true, italic: true })
    else if (m[3] !== undefined) pushRun(m[3], { bold: true })
    else if (m[4] !== undefined) pushRun(m[4], { bold: true })
    else if (m[5] !== undefined) pushRun(m[5], { strike: true })
    else if (m[6] !== undefined) pushRun(m[6], { code: true })
    else if (m[7] !== undefined) pushRun(m[7], { italic: true })
    last = m.index + m[0].length
  }
  if (last < source.length) pushRun(source.slice(last))
  return out
}

function paragraphXml(runs, { style = '', align = '', indent = 0, spacingAfter = 120, borderBottom = false, borderLeft = false, shade = '' } = {}) {
  const pPr = []
  if (style) pPr.push(`<w:pStyle w:val="${style}"/>`)
  if (borderBottom) pPr.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="E5E7EB"/></w:pBdr>')
  if (borderLeft) pPr.push('<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="4F46E5"/></w:pBdr>')
  if (shade) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>`)
  if (indent) pPr.push(`<w:ind w:left="${indent}"/>`)
  if (align) pPr.push(`<w:jc w:val="${align}"/>`)
  if (spacingAfter != null) pPr.push(`<w:spacing w:after="${spacingAfter}"/>`)
  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''}${runs || '<w:r><w:t xml:space="preserve"></w:t></w:r>'}</w:p>`
}

function tableXml(rows) {
  if (!rows.length) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const cell = (text, header) => {
    const runs = runsXml(text) || '<w:r><w:t xml:space="preserve"></w:t></w:r>'
    const headerRuns = header ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>` : runs
    return `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr><w:p>${headerRuns}</w:p></w:tc>`
  }
  const rowXml = (row, header) => `<w:tr>${Array.from({ length: width }, (_, i) => cell(row[i] || '', header)).join('')}</w:tr>`
  const borders = '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/></w:tblBorders>'
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${borders}</w:tblPr>${rows.map((r, i) => rowXml(r, i === 0)).join('')}</w:tbl>`
}

function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
}

// ---------------- 画板图片（Word 中以图片形式导出） ----------------
const BOARD_FENCE_LANGS = new Set(['aicast-board', 'aicast_board', 'board', 'mermaid', 'mmd'])
const EMU_PER_PIXEL = 9525
const DOCX_MAX_IMAGE_WIDTH = 5700000
const DOCX_MAX_IMAGE_HEIGHT = 7200000

function pngDimensions(bytes) {
  if (!bytes || bytes.length < 24) return null
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16, false)
  const height = view.getUint32(20, false)
  return width > 0 && height > 0 ? { width, height } : null
}

function boardImagePlan(markdown, boardImages) {
  const plan = []
  if (!Array.isArray(boardImages) || !boardImages.length) return plan
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  let boardIdx = 0
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].trim().match(/^```([\w+-]*)\s*$/)
    if (!fence) continue
    const lang = String(fence[1] || '').toLowerCase()
    i++
    while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) i++
    if (!BOARD_FENCE_LANGS.has(lang)) continue
    const img = boardImages[boardIdx]
    boardIdx += 1
    if (!img) continue
    const bytes = img.bytes instanceof Uint8Array ? img.bytes : new Uint8Array(img.bytes || [])
    const dim = pngDimensions(bytes)
    const width = Number(img.width) || dim?.width || 640
    const height = Number(img.height) || dim?.height || 400
    const n = plan.length + 1
    plan[boardIdx - 1] = {
      rId: `rIdBoard${n}`,
      name: `board${n}.png`,
      mediaName: `word/media/board${n}.png`,
      bytes,
      width,
      height,
    }
  }
  return plan
}

function imageParagraphXml(item, docPrId, params = {}) {
  const cx0 = Math.round((Number(params.w) || item.width) * EMU_PER_PIXEL)
  const cy0 = Math.round((Number(params.h) || item.height) * EMU_PER_PIXEL)
  let scale = 1
  if (cx0 > DOCX_MAX_IMAGE_WIDTH) scale = DOCX_MAX_IMAGE_WIDTH / cx0
  if (cy0 * scale > DOCX_MAX_IMAGE_HEIGHT) scale = DOCX_MAX_IMAGE_HEIGHT / cy0
  const cx = Math.max(1, Math.round(cx0 * scale))
  const cy = Math.max(1, Math.round(cy0 * scale))
  const align = ['left', 'right'].includes(params.align) ? params.align : 'center'
  const rot = Number(params.rot) || 0
  // OOXML 旋转单位 = 1/60000 度，顺时针
  const rotAttr = rot ? ` rot="${Math.round(rot * 60000)}"` : ''
  const ext = `<a:xfrm${rotAttr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`
  return `<w:p><w:pPr><w:jc w:val="${align}"/><w:spacing w:after="140"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="${xmlEscape(item.label || `图片 ${docPrId}`)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${xmlEscape(item.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${item.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr>${ext}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
}

/* ---------- 正文图片（粘贴 / 本地上传 / 远程链接）嵌入计划 ---------- */
const MD_IMG_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g
function parseMdImgParams(text) {
  const out = {}
  const s = String(text || '')
  if (!s) return out
  const w = s.match(/(?:^|\s)w=(\d+(?:\.\d+)?)/); if (w) out.w = Number(w[1])
  const h = s.match(/(?:^|\s)h=(\d+(?:\.\d+)?)/); if (h) out.h = Number(h[1])
  const rot = s.match(/(?:^|\s)rot=(-?\d+(?:\.\d+)?)/); if (rot) out.rot = Number(rot[1])
  const align = s.match(/(?:^|\s)align=(left|center|right)/); if (align) out.align = align[1]
  return out
}

/** 解析 data:image URL 为字节（导出本地上传图片时保证离线可用） */
export function parseImageDataUrl(url) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(String(url || ''))
  if (!m) return null
  const binary = atob(m[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const mime = m[1].toLowerCase()
  const kind = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : null
  return { mime, bytes, kind }
}

function jpgDimensions(bytes) {
  if (!bytes || bytes.length < 8 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i += 1; continue }
    const marker = bytes[i + 1]
    const len = (bytes[i + 2] << 8) | bytes[i + 3]
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] }
    }
    i += 2 + len
  }
  return null
}

/**
 * 收集正文图片嵌入计划：按 markdown 出现顺序去重 src，配对预取的字节。
 * docImages: [{ src, bytes, kind, width?, height? }]（由导出方预取：dataURL 直接解析、远程 fetch、失败占位）
 */
export function docImagePlan(markdown, docImages = []) {
  const bySrc = new Map()
  const provided = new Map()
  for (const img of (Array.isArray(docImages) ? docImages : [])) {
    if (img?.src && img.bytes?.length) provided.set(String(img.src), img)
  }
  const md = String(markdown ?? '').replace(/\r\n?/g, '\n')
  let m
  MD_IMG_RE.lastIndex = 0
  while ((m = MD_IMG_RE.exec(md)) !== null) {
    const src = m[2]
    if (bySrc.has(src) || /^\s*javascript:/i.test(src)) continue
    const providedItem = provided.get(src)
    let bytes = providedItem?.bytes instanceof Uint8Array ? providedItem.bytes : new Uint8Array(providedItem?.bytes || [])
    let kind = providedItem?.kind || null
    if (!bytes.length && src.startsWith('data:')) {
      const parsed = parseImageDataUrl(src)
      if (parsed?.kind) { bytes = parsed.bytes; kind = parsed.kind }
    }
    if (!bytes.length) continue
    if (!kind) kind = (bytes[0] === 0x89 && bytes[1] === 0x50) ? 'png' : (bytes[0] === 0xff && bytes[1] === 0xd8) ? 'jpg' : 'png'
    const dim = kind === 'png' ? pngDimensions(bytes) : kind === 'jpg' ? jpgDimensions(bytes) : null
    const n = bySrc.size + 1
    bySrc.set(src, {
      rId: `rIdImg${n}`,
      name: `img${n}.${kind}`,
      mediaName: `word/media/img${n}.${kind}`,
      bytes,
      kind,
      width: Number(providedItem?.width) || dim?.width || 480,
      height: Number(providedItem?.height) || dim?.height || 320,
      label: m[1] || `图片 ${n}`,
      src,
    })
  }
  return [...bySrc.values()]
}

/** 扫描 markdown 里的图片出现顺序（含行内），standalone 表示该图片独占一行 */
export function scanMarkdownImages(markdown) {
  const out = []
  const md = String(markdown ?? '').replace(/\r\n?/g, '\n')
  for (const line of md.split('\n')) {
    const re = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g
    let m
    while ((m = re.exec(line)) !== null) {
      const rest = (line.slice(0, m.index) + line.slice(m.index + m[0].length)).trim()
      out.push({ src: m[2], alt: m[1], params: parseMdImgParams(m[3]), standalone: rest === '' })
    }
  }
  return out
}

/** 将 Markdown 转为 word/document.xml 段落 XML */
export function markdownToDocxBodyXml(title, markdown, options = {}) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const parts = []
  const plan = Array.isArray(options.boardPlan) ? options.boardPlan : []
  const imgPlan = Array.isArray(options.imgPlan) ? options.imgPlan : []
  const imgBySrc = new Map(imgPlan.map((item) => [item.src, item]))
  let boardIdx = 0
  let docPrSeq = 200
  /** 按 src 取图片条目（同 src 多次出现共用 media，docPrId 全局唯一） */
  const imageItemFor = (src, params, alt) => {
    const base = imgBySrc.get(src)
    if (!base) return null
    docPrSeq += 1
    return { ...base, docPrId: docPrSeq, label: alt || base.label, params }
  }
  /** 渲染一行中的图片与文字片段（图片→图片段落，文字→文本段落），保证图片不输出源码 */
  const renderLineWithImages = (text) => {
    const re = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g
    let last = 0
    let m
    let rendered = false
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        const chunk = text.slice(last, m.index).trim()
        if (chunk) parts.push(paragraphXml(runsXml(chunk)))
      }
      const item = imageItemFor(m[2], parseMdImgParams(m[3]), m[1])
      if (item) {
        parts.push(imageParagraphXml(item, item.docPrId, item.params))
        rendered = true
      } else {
        // 图片未就绪：友好占位段，不输出源码
        parts.push(paragraphXml(runsXml(`[图片：${m[1] || '未命名'}]`), { style: 'Quote' }))
      }
      last = m.index + m[0].length
    }
    if (last < text.length) {
      const chunk = text.slice(last).trim()
      if (chunk) parts.push(paragraphXml(runsXml(chunk)))
    }
    return rendered
  }
  if (title) {
    parts.push(paragraphXml(runsXml(title), { style: 'Title', spacingAfter: 240 }))
  }
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) { i++; continue }

    // 独立成行的图片 → 嵌入式图片段落
    const standaloneImg = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/)
    if (standaloneImg) {
      const item = imageItemFor(standaloneImg[2], parseMdImgParams(standaloneImg[3]), standaloneImg[1])
      if (item) parts.push(imageParagraphXml(item, item.docPrId, item.params))
      else parts.push(paragraphXml(runsXml(`[图片：${standaloneImg[1] || '未命名'}]`), { style: 'Quote' }))
      i++
      continue
    }
    // 行内图片：拆分该行为 图片段落 + 文字段落，绝不输出图片源码
    if (MD_IMG_RE.test(trimmed)) {
      MD_IMG_RE.lastIndex = 0
      renderLineWithImages(trimmed)
      i++
      continue
    }
    MD_IMG_RE.lastIndex = 0

    const fence = trimmed.match(/^```([\w+-]*)\s*$/)
    if (fence) {
      const fenceLang = String(fence[1] || '').toLowerCase()
      i++
      const codeLines = []
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      if (BOARD_FENCE_LANGS.has(fenceLang)) {
        const item = plan[boardIdx]
        boardIdx += 1
        if (item && item.bytes?.length) {
          parts.push(imageParagraphXml(item, boardIdx))
        }
        continue
      }
      for (const codeLine of codeLines) {
        const runs = `<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:rPr><w:t xml:space="preserve">${xmlEscape(codeLine)}</w:t></w:r>`
        parts.push(paragraphXml(runs, { style: 'CodeBlock', shade: 'F8FAFC', spacingAfter: 0 }))
      }
      continue
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      parts.push(paragraphXml(runsXml(heading[2]), { style: `Heading${level}` }))
      i++
      continue
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      parts.push(paragraphXml('', { borderBottom: true }))
      i++
      continue
    }

    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]*-[\s|:-]*\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const rows = [splitTableRow(trimmed)]
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      parts.push(tableXml(rows))
      parts.push(paragraphXml('', { spacingAfter: 60 }))
      continue
    }

    if (/^>\s?/.test(trimmed)) {
      const buf = []
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        buf.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      parts.push(paragraphXml(runsXml(buf.join('\n')), { style: 'Quote', borderLeft: true, indent: 360, shade: 'F8FAFC' }))
      continue
    }

    const task = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/)
    if (task) {
      const checked = task[1].toLowerCase() === 'x'
      parts.push(paragraphXml(runsXml(`${checked ? '☑' : '☐'} ${task[2]}`), { style: 'ListParagraph', indent: 360 }))
      i++
      continue
    }

    const unordered = trimmed.match(/^[-*+]\s+(.*)$/)
    if (unordered) {
      parts.push(paragraphXml(runsXml(`• ${unordered[1]}`), { style: 'ListParagraph', indent: 360 }))
      i++
      continue
    }

    const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/)
    if (ordered) {
      parts.push(paragraphXml(runsXml(`${ordered[1]}. ${ordered[2]}`), { style: 'ListParagraph', indent: 360 }))
      i++
      continue
    }

    // 普通段落：连续非块级行合并为一段（换行用 <w:br/>）
    const para = [trimmed]
    i++
    while (i < lines.length) {
      const next = lines[i].trim()
      if (!next) break
      if (/^(#{1,6}\s|>|```|[-*+]\s|\d+\.\s)/.test(next)) break
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(next)) break
      para.push(next)
      i++
    }
    parts.push(paragraphXml(runsXml(para.join('\n'))))
  }
  if (!parts.length) parts.push(paragraphXml(''))
  return parts.join('')
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${XML_NS_W}">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="48"/></w:rPr></w:style>
  ${[1, 2, 3, 4, 5, 6].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 240 : 160}" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="${Math.max(24, 40 - (n - 1) * 4)}"/></w:rPr></w:style>`).join('\n  ')}
  <w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/><w:color w:val="475569"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/><w:sz w:val="19"/></w:rPr></w:style>
</w:styles>`

/** 导出 docx 二进制内容（Uint8Array） */
export function buildDocxBytes({ title = '', markdown = '', boardImages = [], docImages = [] } = {}) {
  const boardPlan = boardImagePlan(markdown, boardImages)
  const imgPlan = docImagePlan(markdown, docImages)
  const images = [...boardPlan, ...imgPlan].filter((item) => item && item.bytes?.length)
  const extensions = [...new Set(images.map((item) => item.kind || 'png'))]
  const imageDefaults = images.length
    ? `\n  ${extensions.map((ext) => `<Default Extension="${ext === 'jpg' ? 'jpeg' : ext}" ContentType="image/${ext === 'jpg' ? 'jpeg' : ext}"/>`).join('\n  ')}`
    : ''
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${XML_NS_W}" xmlns:r="${XML_NS_R}">
  <w:body>${markdownToDocxBodyXml(title, markdown, { boardPlan, imgPlan })}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>${imageDefaults}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  const imageRels = images.map((item) => `<Relationship Id="${item.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${item.name}"/>`).join('\n  ')
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${imageRels ? `\n  ${imageRels}` : ''}
</Relationships>`
  const files = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/_rels/document.xml.rels', data: docRels },
    { name: 'word/styles.xml', data: STYLES_XML },
    ...images.map((item) => ({ name: item.mediaName, data: item.bytes })),
  ]
  return buildZip(files)
}

/** 导出 docx Blob（浏览器下载用） */
export function buildDocxBlob(options = {}) {
  const bytes = buildDocxBytes(options)
  return new Blob([bytes], { type: DOCX_MIME })
}

export { DOCX_MIME }
