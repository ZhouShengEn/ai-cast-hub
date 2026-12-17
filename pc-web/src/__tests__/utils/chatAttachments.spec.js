import { describe, it, expect, beforeEach } from 'vitest'
import { cacheAttachmentPreview, getCachedAttachmentPreview, clearAttachmentPreviewCache } from '../../utils/chatAttachments'

describe('聊天附件本地预览缓存', () => {
  beforeEach(() => clearAttachmentPreviewCache())
  it('上传后缓存预览 URL，可按附件 id 取回', () => {
    cacheAttachmentPreview('att-1', 'blob:preview-1')
    expect(getCachedAttachmentPreview('att-1')).toBe('blob:preview-1')
    expect(getCachedAttachmentPreview('att-2')).toBe('')
  })
  it('清理缓存后不再返回旧 URL', () => {
    cacheAttachmentPreview('att-1', 'blob:preview-1')
    clearAttachmentPreviewCache()
    expect(getCachedAttachmentPreview('att-1')).toBe('')
  })
  it('忽略空 id / 空 URL', () => {
    cacheAttachmentPreview('', 'blob:x')
    cacheAttachmentPreview('att-2', '')
    expect(getCachedAttachmentPreview('att-2')).toBe('')
  })
})
