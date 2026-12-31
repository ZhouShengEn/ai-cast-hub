// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { NAV_ITEMS } from '../../config/nav'
import { triggerProxyDownload, formatSize } from '../../api/proxyDownload'
import { detectInputKind, extractDownloadLink, parseExtraHeaders } from '../../utils/downloadInput'

describe('下载工具菜单', () => {
  it('工具二级菜单合并为「下载工具」', () => {
    const tools = NAV_ITEMS.find((n) => n.path === '/tools')
    expect(tools?.children?.some((c) => c.path === '/tools/download' && c.label === '下载工具')).toBe(true)
    expect(tools?.children?.some((c) => c.path === '/tools/magnet' || c.path === '/tools/proxy-download')).toBe(false)
  })
})

describe('链接自动识别与凭据解析', () => {
  it('识别磁力链接、下载链接与非法输入', () => {
    expect(detectInputKind('magnet:?xt=urn:btih:08ADA5A7A6183AAE1E09D831DF6748D566095A10')).toBe('magnet')
    expect(detectInputKind('https://github.com/ZhouShengEn/ai-cast-hub/actions/runs/52748913620/artifacts/18240642225')).toBe('url')
    expect(detectInputKind('随便一段文字')).toBe('unknown')
    expect(detectInputKind('  ')).toBe('empty')
    expect(extractDownloadLink('请下载 magnet:?xt=urn:btih:ABC 谢谢')).toBe('magnet:?xt=urn:btih:ABC')
    expect(extractDownloadLink('链接：https://example.com/a.zip')).toBe('https://example.com/a.zip')
  })

  it('只解析白名单请求头', () => {
    expect(parseExtraHeaders('Cookie: a=1; b=2\nAuthorization: Bearer xyz\nX-Evil: drop\n坏行')).toEqual({
      cookie: 'a=1; b=2',
      authorization: 'Bearer xyz',
    })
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
