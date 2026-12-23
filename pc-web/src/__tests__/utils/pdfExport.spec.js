// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { layoutLines, markdownToPdfBytes, parseDataUrl, tokenizeText, woffToSfnt } from '../../utils/pdfExport'

const font = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/fonts/NotoSansSC-Regular-chinese-simplified.woff')))

/** 测试用的等宽度量：每个字 10px，空格 4px */
const measure = (text) => [...text].reduce((sum, ch) => sum + (/\s/.test(ch) ? 4 : 10), 0)

const sample = `# 周报：消息留存改版

这是一段**混合**了 *斜体*、\`行内代码\`、~~删除线~~ 和 [链接](https://example.com) 的正文，English words are mixed in 中文句子。

> 引用块：保持简洁，避免过度设计。

## 任务列表

- [x] 登录页循环跳转修复
- [ ] 视频播放真机验证

1. 第一步
2. 第二步

| 功能 | 状态 | 备注 |
| --- | --- | --- |
| 上传 | 完成 | 并发 3 个 |
| 预览 | 完成 | pdf.js |

\`\`\`js
// 中文注释
const a = 1
console.log('hello', a)
\`\`\`

---

### 小结

${('用于测试分页的长段落，持续输出中文内容以触发自动换行和跨页排版。').repeat(160)}
`

describe('PDF 导出：断行', () => {
  it('按字切分中文、按单词切分西文', () => {
    const kinds = tokenizeText('你好 world 你，好').map((a) => `${a.text}:${a.kind}`)
    expect(kinds).toEqual(['你:cjk', '好:cjk', ' :space', 'world:word', ' :space', '你:cjk', '，:close', '好:cjk'])
  })

  it('行首不出现收尾标点、行尾不留起始标点，且不超过行宽', () => {
    const text = '这是一段用来测试标点不能出现在行首的中文文本，第二句同样很长；第三句呢？好的（括号里的内容）。'
    const lines = layoutLines([{ text, style: {} }], 100, measure)
    expect(lines.length).toBeGreaterThan(3)
    for (const [i, line] of lines.entries()) {
      const first = line.atoms[0].text
      expect('，。、；：！？）'.includes(first)).toBe(false)
      if (i < lines.length - 1) expect('（「《'.includes(line.atoms[line.atoms.length - 1].text)).toBe(false)
      expect(line.width).toBeLessThanOrEqual(100 + 10)
    }
  })

  it('超长英文单词按字符硬拆，行尾空格不计宽', () => {
    const lines = layoutLines([{ text: 'a' + 'x'.repeat(25) + ' bbb', style: {} }], 100, measure)
    expect(lines.map((l) => l.atoms.map((a) => a.text).join(''))).toEqual(['a' + 'x'.repeat(9), 'x'.repeat(10), 'x'.repeat(6) + ' bbb'])
  })
})

describe('PDF 导出：生成文件', () => {
  it('解析 data URL', () => {
    const parsed = parseDataUrl('data:image/png;base64,iVBORw0K')
    expect(parsed.kind).toBe('png')
    expect(parsed.bytes.slice(0, 4)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
    expect(parseDataUrl('https://x/a.png')).toBeNull()
  })

  it('WOFF 解包为 TTF：表目录完整、字形宽度可直接读取', async () => {
    const sfnt = await woffToSfnt(font)
    expect(sfnt.length).toBeGreaterThan(font.length)
    const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength)
    expect(view.getUint32(0)).toBe(0x00010000)
    const numTables = view.getUint16(4)
    const tags = Array.from({ length: numTables }, (_, i) => String.fromCharCode(...sfnt.subarray(12 + i * 16, 16 + i * 16)))
    expect(tags).toEqual([...tags].sort())
    for (const must of ['glyf', 'hmtx', 'cmap', 'head', 'loca']) expect(tags).toContain(must)
    expect(await woffToSfnt(font)).toBe(sfnt)
  })

  it('生成结构完整、嵌入中文字体子集的多页 PDF', async () => {
    const progress = []
    const bytes = await markdownToPdfBytes(sample, { title: '导出测试', font, onProgress: (d, t) => progress.push([d, t]) })
    const text = Buffer.from(bytes).toString('latin1')
    expect(text.startsWith('%PDF-1.')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    const pages = (text.match(/\/Type \/Page\b/g) || []).length
    // 样例约两页：页脚、表格、代码块都不应带出多余的空白页
    expect(pages).toBeGreaterThanOrEqual(2)
    expect(pages).toBeLessThanOrEqual(4)
    // 嵌入的是 TrueType 子集，文件远小于完整字体
    expect(text).toContain('/FontFile2')
    expect(text).toContain('/Subtype /CIDFontType2')
    expect(bytes.length).toBeLessThan(200000)
    // 交叉引用表偏移有效
    const startxref = Number(text.match(/startxref\n(\d+)\n/)[1])
    expect(text.slice(startxref, startxref + 4)).toBe('xref')
    // 书签与页码
    // 中文书签标题以 UTF-16BE（带 BOM）字面量字符串写入
    const bookmark = Buffer.from('周报：消息留存改版', 'utf16le').swap16().toString('latin1')
    expect(text).toContain(`/Title (\xfe\xff${bookmark})`)
    expect(text).toContain('/Outlines')
    expect(progress.at(-1)).toEqual([progress.at(-1)[1], progress.at(-1)[1]])
  })

  it('PDF 导出时将画板代码块栅格化为图片嵌入', async () => {
    const board = { v: 1, type: 'flow', nodes: [{ id: 'a', label: '节点', kind: 'rect', x: 10, y: 10, w: 100, h: 50 }], edges: [] }
    const md = `# 含画板\n\n\`\`\`aicast-board\n${JSON.stringify(board)}\n\`\`\`\n\n后续正文`
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'), (c) => c.charCodeAt(0))
    let rasterized = null
    const bytes = await markdownToPdfBytes(md, {
      title: '画板 PDF',
      font,
      rasterize: async (svg) => {
        rasterized = svg
        return png
      },
    })
    const text = Buffer.from(bytes).toString('latin1')
    expect(rasterized).toContain('<svg')
    expect(/\/Subtype\s*\/Image/.test(text)).toBe(true)
  })

  it('PDF 导出时将文本绘图（mermaid）块渲染为 SVG 并栅格化为图片嵌入，不输出源码', async () => {
    const md = '```mermaid\nflowchart TD\n  A[开始] --> B[结束]\n```\n\n后续正文'
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'), (c) => c.charCodeAt(0))
    const svgs = []
    const bytes = await markdownToPdfBytes(md, {
      title: '文本绘图 PDF',
      font,
      rasterize: async (svg) => {
        svgs.push(svg)
        return png
      },
    })
    const text = Buffer.from(bytes).toString('latin1')
    expect(svgs).toHaveLength(1)
    expect(svgs[0]).toContain('<svg')
    expect(svgs[0]).toContain('开始')
    expect(/\/Subtype\s*\/Image/.test(text)).toBe(true)
    expect(text).not.toContain('flowchart')
  })
})
