/**
 * 对话附件本地预览缓存
 *
 * 服务端在对话完成后会清理上传的附件文件；
 * 当前会话刚发送的图片仍可用本地 objectURL 预览（刷新后不再保留）。
 */

const previewUrlMap = new Map()

export function cacheAttachmentPreview(id, url) {
  if (!id || !url) return
  previewUrlMap.set(String(id), url)
}

export function getCachedAttachmentPreview(id) {
  if (!id) return ''
  return previewUrlMap.get(String(id)) || ''
}

export function clearAttachmentPreviewCache() {
  for (const url of previewUrlMap.values()) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
  previewUrlMap.clear()
}
