/**
 * 复制文本到剪贴板
 * 优先使用 navigator.clipboard（安全上下文），失败时降级到 textarea + execCommand。
 * @param {string} text
 * @returns {Promise<boolean>} 失败时抛出带中文提示的 Error
 */
export async function copyText(text) {
  const value = String(text ?? '')
  if (!value) throw new Error('没有可复制的内容')

  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch (_) {
      /* 继续走降级方案 */
    }
  }

  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.left = '-9999px'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()

  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch (_) {
    ok = false
  }
  document.body.removeChild(textarea)
  if (!ok) throw new Error('复制失败，请手动选择内容后复制')
  return true
}
