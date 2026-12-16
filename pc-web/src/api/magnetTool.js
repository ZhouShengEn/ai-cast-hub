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

/** 拼接流媒体 / 下载地址（download=true 时以附件形式下载） */
export function getMagnetStreamUrl(id, fileIndex, download = false) {
  return `/api/v1/magnet-tool/stream/${encodeURIComponent(id)}/${fileIndex}${download ? '?download=1' : ''}`
}
