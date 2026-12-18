/**
 * 磁力链接下载工具 — 纯函数工具
 *
 * 负责 magnet 链接解析、校验、规范化，以及按文件名推断文件类型。
 * 不依赖 Express / WebTorrent，可单独测试。
 */

/**
 * 默认补充的公共 Tracker：原链接未自带 tr 时帮助发现节点（用户自带的 tr 优先保留）
 * HTTP(S) Tracker 排前面：部分服务器/网络环境会屏蔽 UDP（DHT / UDP Tracker），
 * 走 TCP 的 HTTPS Tracker 仍可发现节点。
 */
const DEFAULT_TRACKERS = [
  // HTTP(S) Tracker：TCP 传输，在屏蔽 UDP 的网络环境中仍可发现节点
  'https://tracker.opentrackr.org:443/announce',
  'http://tracker.opentrackr.org:1337/announce',
  'http://zer0day.ch:1337/announce',
  'https://1337.abcvg.info:443/announce',
  'http://1337.abcvg.info:80/announce',
  'http://t.acg.rip:6699/announce',
  'http://share.camoe.cn:8080/announce',
  'https://tracker.kuroy.me:443/announce',
  'https://tracker.lilithraws.org:443/announce',
  // UDP Tracker：节点发现主力（BEP 15）
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://tracker.dler.org:6969/announce',
  'udp://tracker1.bt.moack.co.kr:80/announce',
  'udp://tracker2.dler.org:80/announce',
  'udp://tracker3.dler.org:2710/announce',
  'udp://tracker4.dler.org:2710/announce',
  'udp://tracker.bittor.pw:1337/announce',
  'udp://tracker.qu.ax:6969/announce',
  'udp://tracker.theoks.net:6969/announce',
  'udp://tracker-udp.gbitt.info:80/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  // WebSocket Tracker：走 TCP/WSS，可发现支持 WebRTC 的对等节点
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.files.fm:7073/announce',
  'wss://tracker.novage.com.ua:443/announce',
]

const HEX40_RE = /^[0-9a-fA-F]{40}$/
const BASE32_RE = /^[A-Z2-7]{32}$/i
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const MAGNET_IN_TEXT_RE = /magnet:\?[^\s"'<>]+/i

/** 从任意文本（例如剪贴板内容）中提取第一条 magnet 链接 */
function extractMagnetFromText(text) {
  const match = String(text || '').match(MAGNET_IN_TEXT_RE)
  return match ? match[0] : null
}

/** 32 位 Base32 特征码 → 40 位小写十六进制 */
function base32ToHex(input) {
  let bits = ''
  for (const ch of String(input).toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(ch)
    if (index === -1) return null
    bits += index.toString(2).padStart(5, '0')
  }
  if (bits.length < 160) return null
  let hex = ''
  for (let i = 0; i + 8 <= 160; i += 8) {
    hex += parseInt(bits.slice(i, i + 8), 2).toString(16).padStart(2, '0')
  }
  return hex.length === 40 ? hex : null
}

/**
 * 解析并校验磁力链接
 *
 * @param {string} raw 用户输入的 magnet 链接
 * @returns {{error:string}|{infoHash:string,name:string,trackers:string[],magnet:string,original:string,displayName:string}}
 */
const MAX_MAGNET_LENGTH = 8192
const MAX_USER_TRACKERS = 20
const MAX_TRACKERS_TOTAL = 40

function parseMagnet(raw) {
  const input = String(raw ?? '').trim()
  if (!input) return { error: '请输入磁力链接' }
  if (input.length > MAX_MAGNET_LENGTH) {
    return { error: `磁力链接过长（最多 ${MAX_MAGNET_LENGTH} 个字符）` }
  }
  if (!/^magnet:\?/i.test(input)) {
    return { error: '无效的磁力链接：链接必须以 magnet:? 开头' }
  }

  const queryIndex = input.indexOf('?')
  let params
  try {
    params = new URLSearchParams(input.slice(queryIndex + 1))
  } catch (_) {
    return { error: '无效的磁力链接：查询参数格式错误' }
  }

  // 解析 xt=urn:btih:<hash>（支持 40 位十六进制与 32 位 Base32）
  let infoHash = null
  for (const xt of params.getAll('xt')) {
    const match = /^urn:btih:([0-9a-z]+)$/i.exec(String(xt).trim())
    if (!match) continue
    const hash = match[1]
    if (HEX40_RE.test(hash)) {
      infoHash = hash.toLowerCase()
      break
    }
    if (BASE32_RE.test(hash)) {
      const hex = base32ToHex(hash)
      if (hex) {
        infoHash = hex
        break
      }
    }
  }

  if (!infoHash) {
    return {
      error: '无效的磁力链接：缺少合法的 xt=urn:btih 特征码（需为 40 位十六进制或 32 位 Base32）',
    }
  }

  const name = (params.get('dn') || '').trim().slice(0, 200)
  const trackers = []
  // 限制用户自带 Tracker 数量与总数量，避免超长列表造成大量连接资源消耗
  const userTrackers = params.getAll('tr').slice(0, MAX_USER_TRACKERS)
  for (const tr of [...userTrackers, ...DEFAULT_TRACKERS]) {
    const value = String(tr || '').trim()
    if (!value || value.length > 512) continue
    if (!/^(https?|udp|wss?):\/\//i.test(value)) continue
    if (!trackers.includes(value)) trackers.push(value)
    if (trackers.length >= MAX_TRACKERS_TOTAL) break
  }

  const parts = [`xt=urn:btih:${infoHash}`]
  if (name) parts.push(`dn=${encodeURIComponent(name)}`)
  trackers.forEach((tr) => parts.push(`tr=${encodeURIComponent(tr)}`))

  return {
    infoHash,
    name,
    trackers,
    magnet: `magnet:?${parts.join('&')}`,
    original: input,
    displayName: name || infoHash.slice(0, 12),
  }
}

/** 视频扩展名 → MIME，用于边下载边播放的 Content-Type */
const MIME_BY_EXT = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ts: 'video/mp2t',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  '3gp': 'video/3gpp',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  srt: 'text/plain; charset=utf-8',
  vtt: 'text/vtt; charset=utf-8',
  ass: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  nfo: 'text/plain; charset=utf-8',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
}

/** 浏览器可原生播放的视频容器（mkv/avi/flv 等通常无法在 <video> 中直接播放） */
const BROWSER_VIDEO_EXTS = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mov'])

/**
 * 根据文件名判断 MIME 与可播放类型
 * @param {string} filename
 * @returns {{mime:string,isVideo:boolean,isAudio:boolean}}
 */
function getFileKind(filename) {
  const base = String(filename || '').split(/[\\/]/).pop() || ''
  const ext = base.includes('.') ? base.split('.').pop().toLowerCase() : ''
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream'
  const isAudio = mime.startsWith('audio/')
  const isVideo = mime.startsWith('video/') && ext !== 'mkv' && ext !== 'avi' && ext !== 'flv' && ext !== 'wmv' && ext !== 'mpg' && ext !== 'mpeg' && ext !== 'ts' && ext !== '3gp'
    ? true
    : BROWSER_VIDEO_EXTS.has(ext)
  return { mime, isVideo, isAudio }
}

module.exports = {
  DEFAULT_TRACKERS,
  extractMagnetFromText,
  base32ToHex,
  parseMagnet,
  getFileKind,
}
