/**
 * 浏览器端 Office 文档全文解析（零第三方依赖）：
 * - docx / xlsx 本质是 ZIP + XML，使用原生 DecompressionStream('deflate-raw') + DOMParser 解析；
 * - csv 直接按 UTF-8 文本读取；
 * - 旧版 .doc / .xls（OLE2 二进制）尽力提取可读文本片段。
 * 供 FilePreviewModal 在线预览 word / docx / excel / pdf 使用。
 */

const DEFLATE_SUPPORTED = typeof DecompressionStream !== 'undefined'

async function inflateRaw(bytes) {
  if (!DEFLATE_SUPPORTED) throw new Error('当前浏览器不支持解压 Office 文档，请改为下载预览')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 解析 ZIP 中央目录，返回 Map<归一化路径, Uint8Array>（未压缩内容） */
export async function readZipEntries(buffer) {
  const data = new Uint8Array(buffer)
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  // 从尾部向前找 End of Central Directory (0x06054b50)
  let eocd = -1
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 Office 文档（缺少 ZIP 目录）')
  const total = dv.getUint16(eocd + 10, true)
  let pos = dv.getUint32(eocd + 16, true)
  const entries = new Map()
  for (let i = 0; i < total; i++) {
    if (pos + 46 > data.length || dv.getUint32(pos, true) !== 0x02014b50) break
    const method = dv.getUint16(pos + 10, true)
    const compSize = dv.getUint32(pos + 20, true)
    const nameLen = dv.getUint16(pos + 28, true)
    const extraLen = dv.getUint16(pos + 30, true)
    const commentLen = dv.getUint16(pos + 32, true)
    const localOff = dv.getUint32(pos + 42, true)
    const name = new TextDecoder('utf-8').decode(data.subarray(pos + 46, pos + 46 + nameLen))
    pos += 46 + nameLen + extraLen + commentLen
    if (localOff + 30 > data.length || dv.getUint32(localOff, true) !== 0x04034b50) continue
    const lNameLen = dv.getUint16(localOff + 26, true)
    const lExtraLen = dv.getUint16(localOff + 28, true)
    const start = localOff + 30 + lNameLen + lExtraLen
    const raw = data.subarray(start, start + compSize)
    let content = raw
    try {
      if (method === 8) content = await inflateRaw(raw)
      else if (method !== 0) continue
    } catch (_) { continue }
    entries.set(name.replace(/^\/+/, ''), content)
  }
  return entries
}

function parseXml(bytes) {
  const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'text/xml')
  return doc
}

function allText(node) {
  let out = ''
  for (const child of node.childNodes) {
    if (child.nodeType === 3) out += child.nodeValue || ''
    else if (child.nodeType === 1) out += allText(child)
  }
  return out
}

/** docx：按段落 / 表格 / 页眉页脚顺序提取全文 */
export function docxXmlToText(xmlDoc) {
  const lines = []
  const body = xmlDoc.getElementsByTagName('w:body')[0] || xmlDoc.documentElement
  const walk = (parent) => {
    for (const el of parent.children) {
      const tag = el.localName || el.nodeName.split(':').pop()
      if (tag === 'p') {
        let line = ''
        const scan = (node) => {
          for (const c of node.childNodes) {
            if (c.nodeType !== 1) continue
            const t = c.localName || c.nodeName.split(':').pop()
            if (t === 't') line += c.textContent || ''
            else if (t === 'tab') line += '\t'
            else if (t === 'br' || t === 'cr') line += '\n'
            else if (t === 'delText') continue
            else scan(c)
          }
        }
        scan(el)
        if (line.trim()) lines.push(line)
      } else if (tag === 'tbl') {
        for (const tr of el.getElementsByTagName('w:tr')) {
          const cells = []
          for (const tc of tr.getElementsByTagName('w:tc')) {
            const txt = [...tc.getElementsByTagName('w:t')].map((n) => n.textContent || '').join('').trim()
            cells.push(txt)
          }
          if (cells.length) lines.push(cells.join('  |  '))
        }
      }
    }
  }
  walk(body)
  return lines.join('\n')
}

/** xlsx：读取共享字符串与每个工作表，输出「工作表名 + 行/列文本」 */
export function xlsxXmlToText(entries) {
  const shared = []
  const ssBytes = entries.get('xl/sharedStrings.xml')
  if (ssBytes) {
    const ssDoc = parseXml(ssBytes)
    for (const si of ssDoc.getElementsByTagName('si')) shared.push(allText(si))
  }
  // 工作表名称映射
  const names = new Map()
  const wbBytes = entries.get('xl/workbook.xml')
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels')
  if (wbBytes && relsBytes) {
    const relMap = new Map()
    const relDoc = parseXml(relsBytes)
    for (const r of relDoc.getElementsByTagName('Relationship')) {
      relMap.set(r.getAttribute('Id'), r.getAttribute('Target'))
    }
    const wbDoc = parseXml(wbBytes)
    for (const sh of wbDoc.getElementsByTagName('sheet')) {
      const target = relMap.get(sh.getAttribute('r:id')) || ''
      const key = target.replace(/^\/?xl\//, '').replace(/^\//, '')
      names.set(key, sh.getAttribute('name') || '工作表')
    }
  }
  const sheetKeys = [...entries.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => Number(a.match(/sheet(\d+)/i)[1]) - Number(b.match(/sheet(\d+)/i)[1]))
  const chunks = []
  for (const key of sheetKeys) {
    const relKey = key.replace(/^xl\//, '')
    const title = names.get(relKey) || names.get(relKey.replace(/worksheets\//, '')) || key.split('/').pop()
    const doc = parseXml(entries.get(key))
    const rows = []
    for (const row of doc.getElementsByTagName('row')) {
      const cells = []
      for (const c of row.getElementsByTagName('c')) {
        const type = c.getAttribute('t') || ''
        let value = ''
        if (type === 's') {
          const v = c.getElementsByTagName('v')[0]
          value = shared[Number(v?.textContent)] || ''
        } else if (type === 'inlineStr') {
          const is = c.getElementsByTagName('is')[0]
          value = is ? allText(is) : ''
        } else {
          const v = c.getElementsByTagName('v')[0]
          value = v?.textContent || ''
        }
        cells.push(String(value).replace(/\t|\r?\n/g, ' '))
      }
      if (cells.some((c) => c.trim())) rows.push(cells.join('\t'))
    }
    chunks.push(`【${title}】\n${rows.join('\n')}`)
  }
  return chunks.join('\n\n')
}

/** 旧版二进制 .doc / .xls：尽力提取可打印文本片段 */
function extractLegacyBinary(buffer) {
  const bytes = new Uint8Array(buffer)
  const decoder = new TextDecoder('utf-16le', { fatal: false })
  const text = decoder.decode(bytes)
  const chunks = text.match(/[\u4e00-\u9fa5A-Za-z0-9，。！？、：；（）()\[\]%._\-\/+\s]{6,}/g) || []
  const lines = chunks.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length >= 6)
  return lines.slice(0, 400).join('\n')
}

/** 根据文件名分派全文提取；返回 { text, truncated, unsupported } */
export async function extractOfficeText(buffer, { name = '', ext = '', limit = 5 * 1024 * 1024 } = {}) {
  const e = String(ext || name.split('.').pop() || '').toLowerCase()
  let text = ''
  if (e === 'csv') {
    text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
  } else if (e === 'docx' || e === 'odt') {
    const entries = await readZipEntries(buffer)
    const main = entries.get('word/document.xml') || entries.get('content.xml')
    if (!main) throw new Error('文档中未找到正文内容')
    text = docxXmlToText(parseXml(main))
    const extra = [...entries.keys()].filter((k) => /^word\/(header|footer|footnotes|endnotes|comments)\d*\.xml$/i.test(k))
    for (const key of extra) {
      const part = docxXmlToText(parseXml(entries.get(key)))
      if (part) text += `\n\n【${key.split('/').pop()}】\n${part}`
    }
  } else if (e === 'xlsx' || e === 'ods') {
    const entries = await readZipEntries(buffer)
    text = xlsxXmlToText(entries)
    if (!text.trim() && entries.get('content.xml')) text = allText(parseXml(entries.get('content.xml')))
  } else if (e === 'doc' || e === 'xls') {
    text = extractLegacyBinary(buffer)
  } else {
    return { text: '', truncated: false, unsupported: true }
  }
  let truncated = false
  if (text.length > limit / 2) {
    text = text.slice(0, Math.floor(limit / 2))
    truncated = true
  }
  return { text, truncated, unsupported: false }
}
