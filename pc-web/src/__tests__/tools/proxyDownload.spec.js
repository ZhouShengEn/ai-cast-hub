// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { NAV_ITEMS } from '../../config/nav'
import { triggerProxyDownload, formatSize } from '../../api/proxyDownload'

describe('反向代理下载菜单', () => {
  it('工具二级菜单包含反向代理下载入口', () => {
    const tools = NAV_ITEMS.find((n) => n.path === '/tools')
    expect(tools?.children?.some((c) => c.path === '/tools/proxy-download' && c.label === '反向代理下载')).toBe(true)
  })
})

describe('触发浏览器原生下载', () => {
  it('创建带 download 属性的锚点并点击后立即移除', () => {
    let clicked = null
    const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      clicked = { href: this.getAttribute('href'), download: this.getAttribute('download'), parent: !!this.parentNode }
    })
    try {
      triggerProxyDownload('/api/v1/proxy-download/stream?ticket=abc', 'app.apk')
      expect(clicked).toBeTruthy()
      expect(clicked.href).toBe('/api/v1/proxy-download/stream?ticket=abc')
      expect(clicked.download).toBe('app.apk')
      expect(clicked.parent).toBe(true)
      expect(document.body.querySelector('a[download="app.apk"]')).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })

  it('缺少下载凭证时抛错', () => {
    expect(() => triggerProxyDownload('', 'a.zip')).toThrow(/缺少有效/)
  })
})

describe('文件大小格式化', () => {
  it('按 B / KB / MB / GB 输出', () => {
    expect(formatSize(0)).toBe('未知大小')
    expect(formatSize(512)).toBe('512 B')
    expect(formatSize(2 * 1024 * 1024)).toBe('2.00 MB')
    expect(formatSize(125775844)).toBe('119.9 MB')
  })
})
