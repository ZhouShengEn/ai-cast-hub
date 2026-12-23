// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildDirectoryArchive, collectExportEntries, rasterizeBoardsInMarkdown, safeName, scanBoardFences } from '../../utils/exportDirectory'
import { buildDocxBytes } from '../../utils/docx'

const folders = [
  { id: 1, name: '周报', parentId: null },
  { id: 2, name: '项目/复盘', parentId: 1 },
  { id: 3, name: '周报', parentId: null },
  { id: 9, name: '空目录', parentId: null },
]
const files = [
  { id: 'a', title: '说明', content: '# 说明', folderId: null },
  { id: 'b', title: '第 1 周', content: 'week 1', folderId: 1 },
  { id: 'c', title: '总结', content: 'sum', folderId: 2 },
  { id: 'd', title: '说明', content: 'dup', folderId: null },
  { id: 'e', title: '说明', content: 'dup2', folderId: null },
  { id: 'f', title: '孤立的文档', content: 'x', folderId: 404 },
]

const decodeLatin1 = (bytes) => Buffer.from(bytes).toString('latin1')
/** zip 内文件名按 UTF-8 存储，用同样的方式编码期望值再按 latin1 比较 */
const zipName = (name) => Buffer.from(name, 'utf8').toString('latin1')

describe('目录导出：收集文档', () => {
  it('文件名去非法字符', () => {
    expect(safeName('a/b:c*d?.md ')).toBe('a_b_c_d_.md')
    expect(safeName('   ')).toBe('未命名文档')
    expect(safeName(null, 'x')).toBe('x')
  })

  it('全部导出：保留目录层级，同名目录与同名文档自动编号，空目录与孤立文档不丢失', () => {
    const paths = collectExportEntries({ files, folders }).map((e) => e.path)
    expect(paths).toEqual([
      '周报/项目_复盘/总结',
      '周报/第 1 周',
      '孤立的文档',
      '说明',
      '说明 (2)',
      '说明 (3)',
    ])
  })

  it('只导出指定目录的子树，正在编辑的文档以未保存内容为准', () => {
    const entries = collectExportEntries({
      files,
      folders,
      scope: 1,
      current: { id: 'b', title: '第 1 周（改）', content: 'changed' },
    })
    expect(entries.map((e) => [e.path, e.content])).toEqual([
      ['项目_复盘/总结', 'sum'],
      ['第 1 周（改）', 'changed'],
    ])
    // 指定顶层文件夹后，解压出来是一个以目录名命名的文件夹
    const wrapped = collectExportEntries({ files, folders, scope: 1, rootName: '周报' })
    expect(wrapped.map((e) => e.path)).toEqual(['周报/项目_复盘/总结', '周报/第 1 周'])
    expect(collectExportEntries({ files, folders, scope: 9 })).toEqual([])
  })

  it('空目录不产生条目，目录名与文件名不能是 . 或 ..', () => {
    const tricky = collectExportEntries({
      files: [{ id: 1, title: '..', content: 'x', folderId: 1 }],
      folders: [{ id: 1, name: '..', parentId: null }],
    })
    expect(tricky.map((e) => e.path)).toEqual(['未命名目录/未命名文档'])
  })
})

describe('目录导出：生成压缩包', () => {
  const entries = collectExportEntries({ files, folders, scope: 1 })

  it('Markdown：zip 结构正确且包含中文名条目', async () => {
    const progress = []
    const blob = await buildDirectoryArchive(entries, 'md', { onProgress: (d, t, title) => progress.push([d, t, title]) })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const text = decodeLatin1(bytes)
    expect(blob.type).toBe('application/zip')
    expect(text.startsWith('PK\u0003\u0004')).toBe(true)
    expect(text).toContain('PK\u0005\u0006')
    expect(text).toContain(zipName('项目_复盘/总结.md'))
    expect(text).toContain(zipName('第 1 周.md'))
    expect(progress[0]).toEqual([0, 2, ''])
    expect(progress.at(-1)).toEqual([2, 2, '第 1 周'])
  })

  it('Word：每个条目都是可解压的 docx', async () => {
    const blob = await buildDirectoryArchive(entries, 'word')
    const text = decodeLatin1(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain(zipName('项目_复盘/总结.docx'))
    // 每篇 docx 各有一份（本地头 + 中央目录各出现一次）
    expect((text.match(/\[Content_Types\]\.xml/g) || []).length).toBe(4)
  })

  it('PDF：嵌入中文字体子集，带书签', async () => {
    const font = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/fonts/NotoSansSC-Regular-chinese-simplified.woff')))
    const rich = [{ id: 1, title: '总结', path: '总结', content: '# 总结\n\n这是**正文**，含 [链接](https://example.com) 与 ~~删除线~~。\n\n- 项目一\n- 项目二\n' }]
    const blob = await buildDirectoryArchive(rich, 'pdf', { font })
    const text = decodeLatin1(new Uint8Array(await blob.arrayBuffer()))
    expect(text).toContain('%PDF-1.')
    expect(text).toContain('/FontFile2')
    expect(text).toContain('/Outlines')
    expect(text).toContain('/URI (https://example.com)')
    expect(blob.size).toBeLessThan(200000)
  }, 60000)

  it('不支持的格式直接报错', async () => {
    await expect(buildDirectoryArchive([], 'xls')).rejects.toThrow('不支持的导出格式')
  })

  it('画板导出为图片：扫描画板代码块并栅格化为 PNG（Word 使用）', async () => {
    const board = { type: 'flow', nodes: [{ id: 'a', label: '节点A', kind: 'rect', x: 10, y: 10, w: 100, h: 60 }], edges: [] }
    const md = `# 标题\n\n\`\`\`aicast-board\n${JSON.stringify(board)}\n\`\`\`\n\n正文`
    expect(scanBoardFences(md)).toHaveLength(1)
    const calls = []
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UZkAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))
    const images = await rasterizeBoardsInMarkdown(md, async (svg) => {
      calls.push(svg)
      return png
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain('<svg')
    expect(images).toHaveLength(1)
    expect(images[0].bytes.byteLength).toBe(png.byteLength)
    expect(images[0].width).toBe(1)
    expect(images[0].height).toBe(1)
  })

  it('文本绘图（mermaid）导出为图片：与画板按出现顺序栅格化并以图片嵌入 Word', async () => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UZkAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))
    const md = '```mermaid\nflowchart TD\n  A[开始] --> B[结束]\n```\n\n正文'
    const calls = []
    const images = await rasterizeBoardsInMarkdown(md, async (svg) => {
      calls.push(svg)
      return png
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain('<svg')
    expect(calls[0]).toContain('开始')
    expect(images).toHaveLength(1)
    const board = { type: 'flow', nodes: [{ id: 'a', label: '节点A', kind: 'rect', x: 10, y: 10, w: 100, h: 60 }], edges: [] }
    const mixed = `\`\`\`aicast-board\n${JSON.stringify(board)}\n\`\`\`\n\n${md}`
    const mixCalls = []
    const mixImages = await rasterizeBoardsInMarkdown(mixed, async (svg) => {
      mixCalls.push(svg)
      return png
    })
    expect(mixCalls).toHaveLength(2)
    expect(mixImages.filter(Boolean)).toHaveLength(2)
    const docBytes = buildDocxBytes({ title: '文本绘图导出', markdown: md, boardImages: images })
    const docText = decodeLatin1(docBytes)
    expect(docText).toContain('word/media/board1.png')
    expect(docText).not.toContain('flowchart TD')
  })
})
