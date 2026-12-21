// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { buildDocxBytes, buildDocxBlob, buildZip, docxToMarkdown, readZipEntries, DOCX_MIME } from '../../utils/docx'

describe('Word(.docx) 零依赖导出 / 导入', () => {
  it('导出为合法 ZIP（PK 头、docx MIME、包含核心 XML 条目）', async () => {
    const bytes = buildDocxBytes({ title: '测试标题', markdown: '# 一级标题\n\n正文内容' })
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    const blob = buildDocxBlob({ title: '测试标题', markdown: '# 一级标题' })
    expect(blob.type).toBe(DOCX_MIME)
    // ZIP 中应包含 word/document.xml 的路径名
    const raw = new TextDecoder('latin1').decode(bytes)
    expect(raw).toContain('word/document.xml')
    expect(raw).toContain('[Content_Types].xml')
    expect(raw).toContain('word/styles.xml')
  })

  it('Markdown → docx → Markdown 往返保留标题 / 段落 / 列表 / 引用 / 表格 / 行内样式', async () => {
    const markdown = [
      '# 一级标题',
      '',
      '正文 **加粗** 与 *斜体* 以及 ~~删除~~ 和 `code`',
      '',
      '- 项目一',
      '- 项目二',
      '',
      '> 引用内容',
      '',
      '| 列 A | 列 B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n')
    const bytes = buildDocxBytes({ title: '文档标题', markdown })
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    const md = await docxToMarkdown(buf)
    expect(md).toContain('# 文档标题')
    expect(md).toContain('# 一级标题')
    expect(md).toContain('**加粗**')
    expect(md).toContain('*斜体*')
    expect(md).toContain('~~删除~~')
    expect(md).toContain('`code`')
    expect(md).toContain('- 项目一')
    expect(md).toContain('> 引用内容')
    expect(md).toContain('列 A')
    expect(md).toContain('列 B')
  })

  it('代码块导出后重新导入仍为围栏代码块', async () => {
    const bytes = buildDocxBytes({ title: '代码文档', markdown: '```js\nconst a = 1 < 2\nconsole.log(a)\n```' })
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    const md = await docxToMarkdown(buf)
    expect(md).toContain('```')
    expect(md).toContain('const a = 1 < 2')
    expect(md).toContain('console.log(a)')
  })

  it('导入解析 Word 标题样式 / outlineLvl / 列表 / 加粗 / 表格 XML', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>二级标题</w:t></w:r></w:p>
<w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>大纲一级</w:t></w:r></w:p>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>加粗</w:t></w:r><w:r><w:t>普通</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>列表项</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B1</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:p><w:r><w:t>A2</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>`
    // 直接测试 XML 解析（无需 ZIP 包装）
    const { docxXmlToMarkdown } = await import('../../utils/docx')
    const md = docxXmlToMarkdown(xml)
    expect(md).toContain('## 二级标题')
    expect(md).toContain('# 大纲一级')
    expect(md).toContain('**加粗**普通')
    expect(md).toContain('- 列表项')
    expect(md).toContain('| A1 | B1 |')
    expect(md).toContain('| A2 | B2 |')
  })

  it('非 ZIP / 损坏数据抛错', async () => {
    await expect(docxToMarkdown(new Uint8Array([1, 2, 3, 4]).buffer)).rejects.toThrow()
  })

  it('导出 Word 时将画板代码块作为 PNG 图片内嵌', async () => {
    // 最小 1x1 PNG（仅用于验证 OOXML 结构，不参与解码）
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UZkAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))
    const markdown = `# 文档\n\n\`\`\`aicast-board\n{"nodes":[{"id":"a","label":"A"}]}\n\`\`\`\n\n结尾段落`
    const bytes = buildDocxBytes({ title: '含画板', markdown, boardImages: [{ bytes: png, width: 1, height: 1 }] })
    const entries = await readZipEntries(bytes)
    const names = entries.map((e) => e.name)
    expect(names).toContain('word/document.xml')
    expect(names).toContain('word/media/board1.png')
    expect(names).toContain('word/_rels/document.xml.rels')
    const xml = new TextDecoder().decode(entries.find((e) => e.name === 'word/document.xml').data)
    expect(xml).toContain('<w:drawing>')
    expect(xml).toContain('r:embed="rIdBoard1"')
    expect(xml).toContain('结尾段落')
    expect(xml).not.toContain('&quot;nodes&quot;')
    const rels = new TextDecoder().decode(entries.find((e) => e.name === 'word/_rels/document.xml.rels').data)
    expect(rels).toContain('media/board1.png')
    // 未提供画板图片时不会输出画板 JSON 文本
    const fallbackBytes = buildDocxBytes({ title: '无图', markdown })
    const fallbackXml = new TextDecoder().decode((await readZipEntries(fallbackBytes)).find((e) => e.name === 'word/document.xml').data)
    expect(fallbackXml).not.toContain('&quot;nodes&quot;')
    expect(fallbackXml).toContain('结尾段落')
    // readZipEntries 支持读取自建 ZIP
    const zip = buildZip([{ name: '目录/文件.md', data: new TextEncoder().encode('# 内容') }])
    const read = await readZipEntries(zip)
    expect(read).toHaveLength(1)
    expect(read[0].name).toBe('目录/文件.md')
    expect(new TextDecoder().decode(read[0].data)).toBe('# 内容')
  })
})
