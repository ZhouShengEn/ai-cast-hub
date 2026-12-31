import client from './client'

/** 反向代理下载 API：探测目标地址并换取短时浏览器下载凭证 */
const proxyDownloadApi = {
  /** POST /proxy-download/probe → { fileName, size, mimeType, multiConnection, connections, warning, isHtml, downloadUrl, ... } */
  probe(url, extraHeaders = {}) {
    return client.post('/proxy-download/probe', { url, extraHeaders })
  },
  /** 下载链接历史（与磁力历史在「下载工具」页合并展示） */
  listHistory() {
    return client.get('/proxy-download/history')
  },
  deleteHistory(id) {
    return client.delete(`/proxy-download/history/${encodeURIComponent(id)}`)
  },
  clearHistory() {
    return client.post('/proxy-download/history/clear')
  },
}

/**
 * 立即把服务器中转地址交给浏览器原生下载：
 * 点击后浏览器下载管理器即刻出现并持续显示进度，不把文件读进前端内存。
 * @returns {HTMLAnchorElement} 触发的锚点（便于单测断言）
 */
export function triggerProxyDownload(downloadUrl, fileName) {
  if (!downloadUrl) throw new Error('缺少有效的下载凭证')
  const a = document.createElement('a')
  a.href = downloadUrl
  if (fileName) a.download = fileName
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  return a
}

export function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (!n) return '未知大小'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1 }
  return `${v.toFixed(i === 0 ? 0 : v < 10 ? 2 : 1)} ${units[i]}`
}

export default proxyDownloadApi
