import { describe, expect, it } from 'vitest'
import { linkifyText } from '../../utils/linkify'

describe('linkifyText', () => {
  it('识别 http、https 和 www 网址并新窗口打开', () => {
    const html = linkifyText('文档 https://example.com/a?x=1&y=2 和 www.example.org')
    expect(html).toContain('href="https://example.com/a?x=1&amp;y=2"')
    expect(html).toContain('href="https://www.example.org"')
    expect(html.match(/target="_blank"/g)).toHaveLength(2)
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(2)
  })

  it('保留网址后的标点，并转义消息里的 HTML', () => {
    const html = linkifyText('<img src=x onerror=alert(1)> https://example.com/test，继续')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).not.toContain('<img')
    expect(html).toContain('</a>，继续')
  })

  it('保留成对括号并去掉句末右括号', () => {
    const html = linkifyText('(https://example.com/a_(b))')
    expect(html).toContain('href="https://example.com/a_(b)"')
    expect(html).toContain('</a>)')
  })
})
