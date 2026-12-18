/**
 * 对话附件本地预览缓存
 *
 * 服务端在对话完成后会清理上传的附件文件；
 * 当前会话刚发送的图片仍可用本地 objectURL 预览（刷新后不再保留）。
 */

const previewUrlMap = new Map()
/** 缓存上限：超出后淘汰最旧的 objectURL 并 revoke，避免长会话无限占用内存 */
const MAX_PREVIEW_CACHE = 40

export function cacheAttachmentPreview(id, url) {
  if (!id || !url) return
  const key = String(id)
  if (previewUrlMap.has(key)) previewUrlMap.delete(key)
  previewUrlMap.set(key, url)
  while (previewUrlMap.size > MAX_PREVIEW_CACHE) {
    const oldestKey = previewUrlMap.keys().next().value
    const oldUrl = previewUrlMap.get(oldestKey)
    previewUrlMap.delete(oldestKey)
    try { URL.revokeObjectURL(oldUrl) } catch (_) {}
  }
}

export function getCachedAttachmentPreview(id) {
  if (!id) return ''
  const key = String(id)
  const url = previewUrlMap.get(key)
  if (!url) return ''
  // 命中后移到末尾（LRU）
  previewUrlMap.delete(key)
  previewUrlMap.set(key, url)
  return url
}

export function clearAttachmentPreviewCache() {
  for (const url of previewUrlMap.values()) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
  previewUrlMap.clear()
}
