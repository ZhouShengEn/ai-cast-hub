const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`，。！？；：、）】》\uE000-\uF8FF]+/gi
const TRAILING_PUNCTUATION = '.,!?;:，。！？；：、）】》)}]'

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function trimUrlTail(raw) {
  let url = raw
  let tail = ''
  while (url) {
    const mark = url[url.length - 1]
    if (!TRAILING_PUNCTUATION.includes(mark)) break
    if (mark === ')' && (url.match(/\(/g)?.length || 0) >= (url.match(/\)/g)?.length || 0)) break
    if (mark === ']' && (url.match(/\[/g)?.length || 0) >= (url.match(/\]/g)?.length || 0)) break
    if (mark === '}' && (url.match(/\{/g)?.length || 0) >= (url.match(/\}/g)?.length || 0)) break
    url = url.slice(0, -1)
    tail = mark + tail
  }
  return { url, tail }
}

function normalizeUrl(url) {
  return /^www\./i.test(url) ? `https://${url}` : url
}

function decodeHtmlEntities(value) {
  const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
  return String(value ?? '').replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity])
}

/** 为已经转义过的 HTML 文本识别网址，输出可安全用于 v-html 的链接。 */
export function linkifyEscapedHtml(escapedHtml) {
  return String(escapedHtml ?? '').replace(URL_RE, (raw) => {
    const { url, tail } = trimUrlTail(raw)
    if (!url) return raw
    const href = escapeHtml(normalizeUrl(decodeHtmlEntities(url)))
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="chat-link">${url}</a>${tail}`
  })
}

/** 转义普通文本并将 http(s)://、www. 开头的网址转换为新窗口打开的链接。 */
export function linkifyText(value) {
  return linkifyEscapedHtml(escapeHtml(value))
}
