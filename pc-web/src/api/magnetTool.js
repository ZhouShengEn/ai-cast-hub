import client from './client'

/**
 * 磁力链接下载工具 API
 * 常规接口走统一 client（自动带设备认证头、解包 data）；
 * 流媒体地址供 <video>/<audio>/下载链接直接使用（服务端已对 /stream/** GET 放行）。
 */

export function createMagnetTask(magnet) {
  return client.post('/magnet-tool/tasks', { magnet })
}

export function listMagnetTasks() {
  return client.get('/magnet-tool/tasks')
}

export function getMagnetTask(id) {
  return client.get(`/magnet-tool/tasks/${encodeURIComponent(id)}`)
}

export function pauseMagnetTask(id) {
  return client.post(`/magnet-tool/tasks/${encodeURIComponent(id)}/pause`, {})
}

export function resumeMagnetTask(id) {
  return client.post(`/magnet-tool/tasks/${encodeURIComponent(id)}/resume`, {})
}

export function deleteMagnetTask(id) {
  return client.delete(`/magnet-tool/tasks/${encodeURIComponent(id)}`)
}

export function clearMagnetHistory() {
  return client.post('/magnet-tool/history/clear', {})
}

/**
 * 流媒体 / 文件下载直连源：
 * 开发环境 Vite 代理转发大文件流时，客户端中断（关闭下载 / 取消请求）会触发其
 * http-proxy 的未捕获异常导致 dev server 退出；因此开发环境直连后端端口
 * （后端流接口已放行并带 CORS 头），生产环境仍走同源 nginx 反代。
 */
function streamOrigin() {
  try {
    if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined' && window.location) {
      const { protocol, hostname } = window.location
      if (hostname && (protocol === 'http:' || protocol === 'https:')) {
        return `${protocol}//${hostname}:3000`
      }
    }
  } catch (_) {
    /* 非浏览器环境回退同源 */
  }
  return ''
}

/** 拼接流媒体 / 下载地址（download=true 时以附件形式下载） */
export function getMagnetStreamUrl(id, fileIndex, download = false) {
  const base = streamOrigin()
  return `${base}/api/v1/magnet-tool/stream/${encodeURIComponent(id)}/${fileIndex}${download ? '?download=1' : ''}`
}
