const MAGNET_IN_TEXT_RE = /magnet:\?[^\s"'<>]+/i
const URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>]+/i

/** 自动识别输入类型：磁力 / 下载链接 / 空 / 无法识别 */
export function detectInputKind(raw) {
  const text = String(raw || '').trim()
  if (!text) return 'empty'
  if (/^magnet:\?/i.test(text) || MAGNET_IN_TEXT_RE.test(text)) return 'magnet'
  if (/^https?:\/\//i.test(text) || URL_IN_TEXT_RE.test(text)) return 'url'
  return 'unknown'
}

/** 从粘贴文本中提取第一条磁力或下载链接 */
export function extractDownloadLink(raw) {
  const text = String(raw || '').trim()
  const magnet = text.match(MAGNET_IN_TEXT_RE)
  if (magnet) return magnet[0]
  const url = text.match(URL_IN_TEXT_RE)
  return url ? url[0] : text
}

/** 解析「Cookie: ... / Authorization: ...」多行高级请求头（白名单字段） */
export function parseExtraHeaders(text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const value = line.slice(idx + 1).trim()
    if (['cookie', 'authorization', 'referer', 'x-auth-token'].includes(key) && value) out[key] = value
  }
  return out
}

export const INPUT_HINTS = {
  empty: '粘贴 magnet:?xt=urn:btih:... 磁力链接，或 https://... 文件下载链接（自动识别）',
  magnet: '已识别为磁力链接：magnet:?xt=urn:btih:...（按 Enter 开始下载）',
  url: '已识别为下载链接：http(s)://...（按 Enter 即刻由服务器中转并触发浏览器下载）',
  unknown: '请输入有效的 magnet: 磁力链接或 http(s):// 下载链接',
}
