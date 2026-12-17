/**
 * 复制文本到剪贴板
 * 优先使用 navigator.clipboard（安全上下文），失败时降级到 textarea + execCommand。
 *
 * 修复：超长文本（如超长 JSON）降级复制时，绝不把页面滚动位置带偏：
 *  - 临时 textarea 固定定位在视口内（1px 透明），不放到 -9999px 之外；
 *  - focus 时禁止滚动（preventScroll），复制前后保存并恢复窗口与滚动容器位置；
 *  - 副本立即移除，避免影响文档高度。
 *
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

  if (typeof document === 'undefined') throw new Error('当前环境不支持复制')

  const activeElement = document.activeElement
  const scrollX = window.scrollX || window.pageXOffset || 0
  const scrollY = window.scrollY || window.pageYOffset || 0
  const scrollingElement = document.scrollingElement || document.documentElement
  const docScrollTop = scrollingElement ? scrollingElement.scrollTop : 0
  const docScrollLeft = scrollingElement ? scrollingElement.scrollLeft : 0

  // 记录可能被聚焦影响的滚动容器
  const scrollableAncestors = []
  if (activeElement && activeElement !== document.body) {
    let node = activeElement.parentElement
    while (node && node !== document.body) {
      if (node.scrollTop || node.scrollLeft) {
        scrollableAncestors.push({ node, top: node.scrollTop, left: node.scrollLeft })
      }
      node = node.parentElement
    }
  }

  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('aria-hidden', 'true')
  textarea.tabIndex = -1
  // 固定定位 + 1px 透明，既不撑开页面也不触发滚动跟随
  textarea.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;margin:0;opacity:0;' +
    'overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:pre;pointer-events:none;z-index:-1;'
  document.body.appendChild(textarea)

  let ok = false
  try {
    try {
      textarea.focus({ preventScroll: true })
    } catch (_) {
      textarea.focus()
    }
    textarea.select()
    textarea.setSelectionRange(0, value.length)
    ok = document.execCommand('copy')
  } catch (_) {
    ok = false
  } finally {
    try {
      if (textarea.parentNode) textarea.parentNode.removeChild(textarea)
    } catch (_) {
      /* ignore */
    }
    // 恢复滚动位置与焦点，避免复制后页面跳动
    try {
      if (activeElement && typeof activeElement.focus === 'function') {
        activeElement.focus({ preventScroll: true })
      }
    } catch (_) {
      /* ignore */
    }
    for (const item of scrollableAncestors) {
      item.node.scrollTop = item.top
      item.node.scrollLeft = item.left
    }
    if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
      window.scrollTo(scrollX, scrollY)
    }
    if (scrollingElement && (scrollingElement.scrollTop !== docScrollTop || scrollingElement.scrollLeft !== docScrollLeft)) {
      scrollingElement.scrollTop = docScrollTop
      scrollingElement.scrollLeft = docScrollLeft
    }
  }

  if (!ok) throw new Error('复制失败，请手动选择内容后复制')
  return true
}
