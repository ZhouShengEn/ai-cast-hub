/**
 * Markdown On 目录导出：把一个目录（含所有子目录）里的文档按文件夹结构打成压缩包。
 *
 * - collectExportEntries：纯函数，按目录树收集文档并生成压缩包内的相对路径；
 * - buildDirectoryArchive：逐篇生成 PDF / Markdown / Word，按路径写入 zip。
 */
import { buildDocxBytes, buildZip } from './docx'
import { markdownToPdfBytes } from './pdfExport'
import { boardSvg, parseBoard } from './board'
import { renderMermaidSvg } from './mermaidLite'

export const EXPORT_KINDS = {
  pdf: { label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
  md: { label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  word: { label: 'Word', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
}

/** 去掉文件名里不允许的字符，并限制长度 */
export function safeName(name, fallback = '未命名文档') {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  return cleaned.slice(0, 120) || fallback
}

/**
 * 收集需要导出的文档。
 * @param files    [{ id, title, content, folderId }]
 * @param folders  [{ id, name, parentId }]
 * @param scope    'all' 表示整个根目录，否则为某个目录的 id
 * @param current  { id, title, content }，正在编辑且尚未保存的文档，导出时以它为准
 * @param rootName 顶层文件夹名；传入后所有条目都放在这个文件夹下，解压时不会散落一地
 * @returns [{ id, title, content, path }]，目录在前、文件在后，各自按名称排序
 */
export function collectExportEntries({ files = [], folders = [], scope = 'all', current = null, rootName = '' } = {}) {
  const key = (value) => String(value ?? '')
  const folderList = folders.map((f) => ({ ...f, id: key(f.id), parentId: key(f.parentId) }))
  const children = new Map()
  for (const folder of folderList) {
    const parent = folder.parentId
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(folder)
  }
  for (const list of children.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))

  const fileMap = new Map()
  for (const file of files) fileMap.set(key(file.id), { ...file, folderId: key(file.folderId) })
  if (current && fileMap.has(key(current.id))) {
    fileMap.set(key(current.id), { ...fileMap.get(key(current.id)), title: current.title, content: current.content })
  }
  const filesByFolder = new Map()
  const knownFolders = new Set(folderList.map((f) => f.id))
  for (const file of fileMap.values()) {
    // 所属目录已被删除的文档归到根目录，避免导出时丢失
    const folderId = knownFolders.has(file.folderId) ? file.folderId : ''
    if (!filesByFolder.has(folderId)) filesByFolder.set(folderId, [])
    filesByFolder.get(folderId).push(file)
  }
  for (const list of filesByFolder.values()) list.sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? ''), 'zh-Hans-CN'))

  const root = scope === 'all' ? '' : key(scope)
  const entries = []
  const base = rootName ? [safeName(rootName, '目录')] : []
  const walk = (folderId, segments) => {
    const used = new Set()
    for (const folder of children.get(folderId) || []) {
      let name = safeName(folder.name, '未命名目录')
      for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${safeName(folder.name, '未命名目录')} (${n})`
      used.add(name.toLowerCase())
      walk(folder.id, [...segments, name])
    }
    const usedFiles = new Set()
    for (const file of filesByFolder.get(folderId) || []) {
      let stem = safeName(file.title)
      for (let n = 2; usedFiles.has(stem.toLowerCase()); n += 1) stem = `${safeName(file.title)} (${n})`
      usedFiles.add(stem.toLowerCase())
      entries.push({
        id: file.id,
        title: file.title || '未命名文档',
        content: file.content || '',
        path: [...segments, stem].join('/'),
      })
    }
  }
  walk(root, base)
  return entries
}

/** 读取外部图片（markdown 里引用了 http(s) / 相对地址的图片时） */
export async function fetchImageBytes(src) {
  if (!/^https?:\/\//i.test(src) && !src.startsWith('/')) return null
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? window.setTimeout(() => controller.abort(), 8000) : null
  try {
    const res = await fetch(src, { signal: controller?.signal })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8
    const isGif = bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46
    const isWebp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    if (!isPng && !isJpg && !isGif && !isWebp) return null
    return { bytes, kind: isPng ? 'png' : isJpg ? 'jpg' : isGif ? 'gif' : 'webp' }
  } catch (_) {
    return null
  } finally {
    if (timer) window.clearTimeout(timer)
  }
}

const DOCX_BOARD_LANGS = new Set(['aicast-board', 'aicast_board', 'board'])
function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
/** 扫描 Markdown 中的画板代码块（兼容 aicast-board / aicast_board / board 及旧版导出格式） */
export function scanBoardFences(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].trim().match(/^```([\w+-]*)\s*$/)
    if (!fence) continue
    const lang = String(fence[1] || '').toLowerCase()
    const buf = []
    i++
    while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
      buf.push(lines[i])
      i++
    }
    if (!DOCX_BOARD_LANGS.has(lang)) continue
    const json = decodeHtmlEntities(buf.join('\n')).trim()
    let board = null
    try { board = parseBoard(json) } catch (_) { board = null }
    if (!board && !json.trim().startsWith('{')) continue
    blocks.push({ lang, json, board })
  }
  return blocks
}
function pngDimensions(bytes) {
  if (!bytes || bytes.length < 24) return null
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16, false)
  const height = view.getUint32(20, false)
  return width > 0 && height > 0 ? { width, height } : null
}
/**
 * 将 Markdown 中的画板块与文本绘图（mermaid）块逐个栅格化为 PNG（供 Word/PDF 以图片形式嵌入）。
 * 返回数组按代码块出现顺序一一对应（与 docx.js 的 BOARD_FENCE_LANGS 顺序一致），无法解析或栅格化失败时为 null。
 */
export async function rasterizeBoardsInMarkdown(markdown, rasterize = null) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let seq = 0
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].trim().match(/^```([\w+-]*)\s*$/)
    if (!fence) continue
    const lang = String(fence[1] || '').toLowerCase()
    const buf = []
    i++
    while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
      buf.push(lines[i])
      i++
    }
    const isBoard = DOCX_BOARD_LANGS.has(lang)
    const isMermaid = lang === 'mermaid' || lang === 'mmd'
    if (!isBoard && !isMermaid) continue
    const idx = seq++
    if (isMermaid) {
      if (typeof rasterize !== 'function') { out.push(null); continue }
      try {
        const svg = renderMermaidSvg(buf.join('\n'))
        if (!svg) { out.push(null); continue }
        const bytes = await rasterize(svg)
        if (!bytes) { out.push(null); continue }
        const dim = pngDimensions(bytes)
        out.push({ bytes, width: dim?.width || 720, height: dim?.height || 420 })
      } catch (_) {
        out.push(null)
      }
      continue
    }
    const json = decodeHtmlEntities(buf.join('\n')).trim()
    let board = null
    try { board = parseBoard(json) } catch (_) { board = null }
    if (!board && !json.trim().startsWith('{')) { out.push(null); continue }
    if (!board || typeof rasterize !== 'function') { out.push(null); continue }
    try {
      const svg = boardSvg(board, { markerId: `wordboard${idx}`, exactSize: true, scale: 1 })
      const bytes = await rasterize(svg)
      if (!bytes) { out.push(null); continue }
      const dim = pngDimensions(bytes)
      out.push({ bytes, width: dim?.width || 720, height: dim?.height || 420 })
    } catch (_) {
      out.push(null)
    }
  }
  return out
}

/** 画板（SVG）转成 PNG 位图，供 PDF 嵌入 */
export async function rasterizeSvg(svgText, scale = 2) {
  const text = String(svgText || '')
  if (!text.trim()) return null
  const box = /viewBox=["']\s*([\d.\-]+)[\s,]+([\d.\-]+)[\s,]+([\d.\-]+)[\s,]+([\d.\-]+)/i.exec(text)
  const declared = /<svg[^>]*\swidth=["']([\d.]+)(?:px)?["'][^>]*\sheight=["']([\d.]+)(?:px)?["']/i.exec(text)
  let width = box ? Number(box[3]) : declared ? Number(declared[1]) : 0
  let height = box ? Number(box[4]) : declared ? Number(declared[2]) : 0
  if (!(width > 0) || !(height > 0)) {
    width = 800
    height = 450
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('SVG 解析失败'))
      el.src = url
    })
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      width = img.naturalWidth
      height = img.naturalHeight
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return null
    return new Uint8Array(await blob.arrayBuffer())
  } catch (_) {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * 生成目录压缩包。
 * @param entries  collectExportEntries 的返回值
 * @param kind     'pdf' | 'md' | 'word'
 * @param options  { font, onProgress(done, total, title) }，font 为 loadPdfFont() 的结果（导出 PDF 时必需）
 * @returns { Promise<Blob> } application/zip
 */
export async function buildDirectoryArchive(entries, kind, options = {}) {
  const spec = EXPORT_KINDS[kind]
  if (!spec) throw new Error('不支持的导出格式')
  const list = Array.isArray(entries) ? entries : []
  const { font = null, onProgress = null } = options
  const parts = []
  let done = 0
  onProgress?.(0, list.length, '')
  for (const entry of list) {
    const name = `${entry.path}.${spec.ext}`
    if (kind === 'md') {
      const bytes = new TextEncoder().encode(entry.content || '')
      parts.push({ name, data: bytes })
    } else if (kind === 'word') {
      // 画板按图片形式写入 Word（先栅格化为 PNG，再嵌入 OOXML drawing）
      const boardImages = await rasterizeBoardsInMarkdown(entry.content || '', (svg) => rasterizeSvg(svg))
      parts.push({ name, data: buildDocxBytes({ title: entry.title, markdown: entry.content, boardImages }) })
    } else {
      const bytes = await markdownToPdfBytes(entry.content || '', {
        title: entry.title,
        font,
        loadImage: fetchImageBytes,
        rasterize: (svg) => rasterizeSvg(svg),
      })
      parts.push({ name, data: bytes })
    }
    done += 1
    onProgress?.(done, list.length, entry.title)
    // 每篇之间让出一帧，长任务期间界面与进度条保持响应
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return new Blob([buildZip(parts)], { type: 'application/zip' })
}
