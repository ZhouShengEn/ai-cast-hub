/**
 * 文件类型识别与差异化图标信息
 *
 * 根据文件名后缀（以及 MIME 兜底）返回类型 key、短标签与配色，
 * 供 FileTypeIcon 组件和文件列表/消息气泡展示差异化文件图标。
 */

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'heic', 'heif', 'ico'])

/** 扩展名 -> 类型定义 */
const EXT_MAP = {
  // PDF
  pdf: { key: 'pdf', badge: 'PDF', bg: 'bg-red-500', fg: 'text-white' },
  // Word
  doc: { key: 'word', badge: 'DOC', bg: 'bg-blue-600', fg: 'text-white' },
  docx: { key: 'word', badge: 'DOC', bg: 'bg-blue-600', fg: 'text-white' },
  odt: { key: 'word', badge: 'DOC', bg: 'bg-blue-600', fg: 'text-white' },
  rtf: { key: 'word', badge: 'DOC', bg: 'bg-blue-600', fg: 'text-white' },
  // Excel
  xls: { key: 'excel', badge: 'XLS', bg: 'bg-emerald-600', fg: 'text-white' },
  xlsx: { key: 'excel', badge: 'XLS', bg: 'bg-emerald-600', fg: 'text-white' },
  ods: { key: 'excel', badge: 'XLS', bg: 'bg-emerald-600', fg: 'text-white' },
  csv: { key: 'excel', badge: 'CSV', bg: 'bg-emerald-600', fg: 'text-white' },
  // PowerPoint
  ppt: { key: 'ppt', badge: 'PPT', bg: 'bg-orange-500', fg: 'text-white' },
  pptx: { key: 'ppt', badge: 'PPT', bg: 'bg-orange-500', fg: 'text-white' },
  odp: { key: 'ppt', badge: 'PPT', bg: 'bg-orange-500', fg: 'text-white' },
  // 图片
  png: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  jpg: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  jpeg: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  gif: { key: 'image', badge: 'GIF', bg: 'bg-violet-500', fg: 'text-white' },
  webp: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  bmp: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  svg: { key: 'image', badge: 'SVG', bg: 'bg-violet-500', fg: 'text-white' },
  avif: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  heic: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  heif: { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' },
  ico: { key: 'image', badge: 'ICO', bg: 'bg-violet-500', fg: 'text-white' },
  // 视频
  mp4: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  mkv: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  mov: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  avi: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  webm: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  flv: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  m4v: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  wmv: { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' },
  // 音频
  mp3: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  wav: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  flac: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  aac: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  ogg: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  m4a: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  wma: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  opus: { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' },
  // 压缩包
  zip: { key: 'archive', badge: 'ZIP', bg: 'bg-amber-600', fg: 'text-white' },
  rar: { key: 'archive', badge: 'RAR', bg: 'bg-amber-600', fg: 'text-white' },
  '7z': { key: 'archive', badge: '7Z', bg: 'bg-amber-600', fg: 'text-white' },
  tar: { key: 'archive', badge: 'TAR', bg: 'bg-amber-600', fg: 'text-white' },
  gz: { key: 'archive', badge: 'GZ', bg: 'bg-amber-600', fg: 'text-white' },
  bz2: { key: 'archive', badge: 'BZ2', bg: 'bg-amber-600', fg: 'text-white' },
  xz: { key: 'archive', badge: 'XZ', bg: 'bg-amber-600', fg: 'text-white' },
  // 文本 / 文档
  txt: { key: 'text', badge: 'TXT', bg: 'bg-slate-500', fg: 'text-white' },
  log: { key: 'text', badge: 'LOG', bg: 'bg-slate-500', fg: 'text-white' },
  md: { key: 'markdown', badge: 'MD', bg: 'bg-sky-600', fg: 'text-white' },
  markdown: { key: 'markdown', badge: 'MD', bg: 'bg-sky-600', fg: 'text-white' },
  // 配置 / 数据
  json: { key: 'json', badge: 'JSON', bg: 'bg-teal-600', fg: 'text-white' },
  xml: { key: 'config', badge: 'XML', bg: 'bg-teal-600', fg: 'text-white' },
  yaml: { key: 'config', badge: 'YML', bg: 'bg-teal-600', fg: 'text-white' },
  yml: { key: 'config', badge: 'YML', bg: 'bg-teal-600', fg: 'text-white' },
  ini: { key: 'config', badge: 'INI', bg: 'bg-teal-600', fg: 'text-white' },
  conf: { key: 'config', badge: 'CFG', bg: 'bg-teal-600', fg: 'text-white' },
  toml: { key: 'config', badge: 'CFG', bg: 'bg-teal-600', fg: 'text-white' },
  env: { key: 'config', badge: 'ENV', bg: 'bg-teal-600', fg: 'text-white' },
  // 代码
  js: { key: 'code', badge: 'JS', bg: 'bg-indigo-600', fg: 'text-white' },
  mjs: { key: 'code', badge: 'JS', bg: 'bg-indigo-600', fg: 'text-white' },
  cjs: { key: 'code', badge: 'JS', bg: 'bg-indigo-600', fg: 'text-white' },
  ts: { key: 'code', badge: 'TS', bg: 'bg-indigo-600', fg: 'text-white' },
  jsx: { key: 'code', badge: 'JSX', bg: 'bg-indigo-600', fg: 'text-white' },
  tsx: { key: 'code', badge: 'TSX', bg: 'bg-indigo-600', fg: 'text-white' },
  vue: { key: 'code', badge: 'VUE', bg: 'bg-indigo-600', fg: 'text-white' },
  html: { key: 'code', badge: 'HTML', bg: 'bg-indigo-600', fg: 'text-white' },
  htm: { key: 'code', badge: 'HTML', bg: 'bg-indigo-600', fg: 'text-white' },
  css: { key: 'code', badge: 'CSS', bg: 'bg-indigo-600', fg: 'text-white' },
  scss: { key: 'code', badge: 'CSS', bg: 'bg-indigo-600', fg: 'text-white' },
  py: { key: 'code', badge: 'PY', bg: 'bg-indigo-600', fg: 'text-white' },
  java: { key: 'code', badge: 'JAVA', bg: 'bg-indigo-600', fg: 'text-white' },
  go: { key: 'code', badge: 'GO', bg: 'bg-indigo-600', fg: 'text-white' },
  rs: { key: 'code', badge: 'RS', bg: 'bg-indigo-600', fg: 'text-white' },
  c: { key: 'code', badge: 'C', bg: 'bg-indigo-600', fg: 'text-white' },
  cpp: { key: 'code', badge: 'CPP', bg: 'bg-indigo-600', fg: 'text-white' },
  h: { key: 'code', badge: 'H', bg: 'bg-indigo-600', fg: 'text-white' },
  kt: { key: 'code', badge: 'KT', bg: 'bg-indigo-600', fg: 'text-white' },
  dart: { key: 'code', badge: 'DART', bg: 'bg-indigo-600', fg: 'text-white' },
  swift: { key: 'code', badge: 'SWIFT', bg: 'bg-indigo-600', fg: 'text-white' },
  sh: { key: 'code', badge: 'SH', bg: 'bg-indigo-600', fg: 'text-white' },
  sql: { key: 'code', badge: 'SQL', bg: 'bg-indigo-600', fg: 'text-white' },
  php: { key: 'code', badge: 'PHP', bg: 'bg-indigo-600', fg: 'text-white' },
  rb: { key: 'code', badge: 'RB', bg: 'bg-indigo-600', fg: 'text-white' },
  // 安装包 / 可执行 / 镜像
  apk: { key: 'android', badge: 'APK', bg: 'bg-green-600', fg: 'text-white' },
  ipa: { key: 'apple', badge: 'IPA', bg: 'bg-gray-600', fg: 'text-white' },
  exe: { key: 'binary', badge: 'EXE', bg: 'bg-gray-700', fg: 'text-white' },
  msi: { key: 'binary', badge: 'MSI', bg: 'bg-gray-700', fg: 'text-white' },
  dmg: { key: 'binary', badge: 'DMG', bg: 'bg-gray-700', fg: 'text-white' },
  pkg: { key: 'binary', badge: 'PKG', bg: 'bg-gray-700', fg: 'text-white' },
  deb: { key: 'binary', badge: 'DEB', bg: 'bg-gray-700', fg: 'text-white' },
  rpm: { key: 'binary', badge: 'RPM', bg: 'bg-gray-700', fg: 'text-white' },
  iso: { key: 'binary', badge: 'ISO', bg: 'bg-gray-700', fg: 'text-white' },
  bin: { key: 'binary', badge: 'BIN', bg: 'bg-gray-700', fg: 'text-white' },
  // 字体 / 设计
  ttf: { key: 'font', badge: 'TTF', bg: 'bg-fuchsia-600', fg: 'text-white' },
  otf: { key: 'font', badge: 'OTF', bg: 'bg-fuchsia-600', fg: 'text-white' },
  woff: { key: 'font', badge: 'WOFF', bg: 'bg-fuchsia-600', fg: 'text-white' },
  woff2: { key: 'font', badge: 'WOFF', bg: 'bg-fuchsia-600', fg: 'text-white' },
  psd: { key: 'design', badge: 'PSD', bg: 'bg-blue-500', fg: 'text-white' },
  ai: { key: 'design', badge: 'AI', bg: 'bg-orange-600', fg: 'text-white' },
  sketch: { key: 'design', badge: 'SK', bg: 'bg-yellow-500', fg: 'text-white' },
}

const DEFAULT_TYPE = { key: 'file', badge: 'FILE', bg: 'bg-slate-500', fg: 'text-white' }

/** 提取扩展名（小写，不含点） */
export function getExtension(name) {
  const base = String(name || '').split(/[\\/]/).pop() || ''
  const idx = base.lastIndexOf('.')
  if (idx <= 0 || idx === base.length - 1) return ''
  return base.slice(idx + 1).toLowerCase()
}

/** 是否图片文件（用于消息内图片预览） */
export function isImageFile(name, mimeType) {
  const mime = String(mimeType || '').toLowerCase()
  if (mime.startsWith('image/')) return true
  return IMAGE_EXTS.has(getExtension(name))
}

/**
 * 获取文件类型信息
 * @param {string} name 文件名
 * @param {string} [mimeType] MIME 类型（无扩展名时兜底）
 * @returns {{key:string,badge:string,bg:string,fg:string,isImage:boolean,ext:string}}
 */
export function getFileTypeInfo(name, mimeType) {
  const ext = getExtension(name)
  let info = EXT_MAP[ext]
  if (!info) {
    const mime = String(mimeType || '').toLowerCase()
    if (mime.startsWith('image/')) info = { key: 'image', badge: 'IMG', bg: 'bg-violet-500', fg: 'text-white' }
    else if (mime.startsWith('video/')) info = { key: 'video', badge: 'VID', bg: 'bg-rose-500', fg: 'text-white' }
    else if (mime.startsWith('audio/')) info = { key: 'audio', badge: 'AUD', bg: 'bg-cyan-600', fg: 'text-white' }
    else if (mime === 'application/pdf') info = { key: 'pdf', badge: 'PDF', bg: 'bg-red-500', fg: 'text-white' }
    else if (mime.startsWith('text/')) info = { key: 'text', badge: 'TXT', bg: 'bg-slate-500', fg: 'text-white' }
    else info = DEFAULT_TYPE
  }
  return {
    ...info,
    ext: ext ? ext.toUpperCase() : '',
    isImage: isImageFile(name, mimeType),
  }
}

export const FILE_TYPE_MAP = EXT_MAP
