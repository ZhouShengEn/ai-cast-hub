// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { renderMarkdown, searchFiles, escapeHtml, htmlToMarkdown, extractPastedTitleAndBody } from '../../utils/markdownTool'

describe('Markdown 工具 — 安全渲染', () => {
  it('转义 HTML，不执行脚本', () => {
    const html = renderMarkdown('<script>alert(1)</script> & **粗体**')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('<strong>粗体</strong>')
  })

  it('渲染标题 / 列表 / 引用 / 分割线', () => {
    const html = renderMarkdown('# 标题\n\n- 一\n- 二\n\n> 引用\n\n---')
    expect(html).toContain('<h1 class="md-h md-h1">标题</h1>')
    expect(html).toContain('<ul class="md-list"><li>一</li><li>二</li></ul>')
    expect(html).toContain('<blockquote class="md-quote">引用</blockquote>')
    expect(html).toContain('<hr class="md-hr" />')
  })

  it('渲染代码块与行内代码', () => {
    const html = renderMarkdown('```js\nconst a = 1 < 2\n```\n\n`inline`')
    expect(html).toContain('<pre class="md-pre" data-lang="js"><code>const a = 1 &lt; 2</code></pre>')
    expect(html).toContain('<code class="md-code-inline">inline</code>')
  })

  it('渲染表格与链接（拦截 javascript 协议）', () => {
    const html = renderMarkdown('| A | B |\n| --- | --- |\n| 1 | 2 |\n\n[x](javascript:alert(1)) [y](https://a.com)')
    expect(html).toContain('<table class="md-table">')
    expect(html).toContain('<td>1</td>')
    expect(html).not.toContain('href="javascript:')
    expect(html).toContain('href="https://a.com"')
  })

  it('escapeHtml 处理全部特殊字符', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;')
  })
})

describe('Markdown 工具 — 文件模糊检索', () => {
  const files = [
    { id: '1', title: '接口文档', content: '# HTTP 调试\n包含 cURL 导入说明' },
    { id: '2', title: '周会记录', content: 'AI 对话模型选择策略' },
    { id: '3', title: '空文件', content: '' },
  ]

  it('无关键词时返回全部并给出正文片段', () => {
    const result = searchFiles(files, '')
    expect(result).toHaveLength(3)
    expect(result[0].snippet).toContain('HTTP 调试')
  })

  it('按标题和正文检索（忽略大小写）', () => {
    expect(searchFiles(files, '接口').map((x) => x.id)).toEqual(['1'])
    expect(searchFiles(files, 'curl').map((x) => x.id)).toEqual(['1'])
    expect(searchFiles(files, 'model'.replace('model', '模型')).map((x) => x.id)).toEqual(['2'])
  })

  it('多关键词需全部命中并返回命中片段', () => {
    const result = searchFiles(files, 'HTTP cURL')
    expect(result.map((x) => x.id)).toEqual(['1'])
    expect(result[0].matched).toBe(true)
    expect(result[0].snippet.toLowerCase()).toContain('curl')
  })
})

describe('Markdown On — 富文本编辑器回写 Markdown', () => {
  it('标题 / 加粗 / 斜体 / 行内代码 / 列表 / 引用 / 代码块', () => {
    const md = htmlToMarkdown(
      '<h1>标题</h1><p>正文 <strong>粗</strong> <em>斜</em> <code>code</code></p>' +
      '<ul><li>一</li><li>二</li></ul><ol><li>甲</li><li>乙</li></ol>' +
      '<blockquote>引用</blockquote><pre data-lang="js"><code>const a = 1</code></pre>'
    )
    expect(md).toContain('# 标题')
    expect(md).toContain('**粗**')
    expect(md).toContain('*斜*')
    expect(md).toContain('`code`')
    expect(md).toContain('- 一\n- 二')
    expect(md).toContain('1. 甲\n2. 乙')
    expect(md).toContain('> 引用')
    expect(md).toContain('```js\nconst a = 1\n```')
  })

  it('链接 / 表格 / 分割线 / 删除线', () => {
    const md = htmlToMarkdown(
      '<p><a href="https://example.com">示例</a> <del>旧</del></p>' +
      '<table><tr><th>列1</th><th>列2</th></tr><tr><td>a</td><td>b</td></tr></table><hr />'
    )
    expect(md).toContain('[示例](https://example.com)')
    expect(md).toContain('~~旧~~')
    expect(md).toContain('| 列1 | 列2 |\n| --- | --- |\n| a | b |')
    expect(md).toContain('---')
  })

  it('高亮块可渲染并往返 Markdown', () => {
    const html = renderMarkdown(':::highlight\n重点内容\n\n- 条目\n:::')
    expect(html).toContain('<div class="md-highlight">')
    expect(html).toContain('重点内容')
    expect(html).toContain('<li>条目</li>')
    const md = htmlToMarkdown('<div class="md-highlight"><p>重点内容</p><ul><li>条目</li></ul></div>')
    expect(md).toContain(':::highlight')
    expect(md).toContain('重点内容')
    expect(md).toContain('- 条目')
    expect(md).toContain(':::')
  })

  it('空内容返回空串', () => {
    expect(htmlToMarkdown('')).toBe('')
    expect(htmlToMarkdown('<p><br></p>')).toBe('')
  })
})


describe('Markdown On — 全选粘贴识别标题行', () => {
  it('识别 `# 标题` 并分离正文', () => {
    expect(extractPastedTitleAndBody('# 周报\n\n正文第一段\n\n- 条目')).toEqual({
      title: '周报', heading: true, body: '正文第一段\n\n- 条目',
    })
    expect(extractPastedTitleAndBody('\uFEFF# 标题\r\n正文')).toEqual({ title: '标题', heading: true, body: '正文' })
  })

  it('识别 Setext 标题与首行纯标题', () => {
    expect(extractPastedTitleAndBody('项目方案\n=====\n正文内容')).toEqual({
      title: '项目方案', heading: true, body: '正文内容',
    })
    expect(extractPastedTitleAndBody('会议纪要\n第一段内容\n第二段内容')).toEqual({
      title: '会议纪要', heading: false, body: '第一段内容\n第二段内容',
    })
  })

  it('列表/引用/代码块/表格/多级标题/完整句/超长首行不当作标题', () => {
    expect(extractPastedTitleAndBody('- 项一\n- 项二')).toBeNull()
    expect(extractPastedTitleAndBody('1. 步骤一\n2. 步骤二')).toBeNull()
    expect(extractPastedTitleAndBody('> 引用\n正文')).toBeNull()
    expect(extractPastedTitleAndBody('```js\nconst a = 1\n```')).toBeNull()
    expect(extractPastedTitleAndBody('| A | B |\n| --- | --- |')).toBeNull()
    expect(extractPastedTitleAndBody('## 二级标题\n正文')).toBeNull()
    expect(extractPastedTitleAndBody('这一整句话已经结束。\n下一段内容')).toBeNull()
    expect(extractPastedTitleAndBody(`${'长'.repeat(101)}\n正文`)).toBeNull()
  })

  it('单行与空文本返回 null', () => {
    expect(extractPastedTitleAndBody('只有一行标题')).toBeNull()
    expect(extractPastedTitleAndBody('   \n\n')).toBeNull()
    expect(extractPastedTitleAndBody('')).toBeNull()
  })
})
