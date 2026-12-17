import { describe, expect, it } from 'vitest'
import {
  buildForcedFoldInfo,
  buildJsonTree,
  collectContainerPaths,
  detectEscapedJson,
  diffInputs,
  escapeJsonText,
  forceFormatJsonText,
  parseJsonText,
  unescapeJsonText,
} from '../../utils/jsonTool'

describe('parseJsonText', () => {
  it('解析合法 JSON 并返回 2 空格缩进结果', () => {
    const res = parseJsonText('{"a":1,"b":[1,2]}')
    expect(res.ok).toBe(true)
    expect(res.formatted).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}')
  })

  it('空内容给出明确提示', () => {
    const res = parseJsonText('   ')
    expect(res.ok).toBe(false)
    expect(res.empty).toBe(true)
    expect(res.error).toContain('内容为空')
  })

  it('语法错误包含行号定位', () => {
    const res = parseJsonText('{\n  "a": 1,\n  "b": 2,\n}')
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/第 \d+ 行第 \d+ 列/)
  })
})

describe('转义 / 反转义', () => {
  it('转义后可通过 JSON.parse 还原', () => {
    const raw = '{"name":"AI Cast Hub",\n "tips":"支持 "引号" 与 \\\\ 反斜杠"}'
    const escaped = escapeJsonText(raw)
    expect(escaped.startsWith('"')).toBe(true)
    expect(escaped.endsWith('"')).toBe(true)
    expect(JSON.parse(escaped)).toBe(raw)
  })

  it('反转义完整 JSON 字符串字面量', () => {
    const raw = '第一行\n第二行 "引号"'
    const escaped = escapeJsonText(raw)
    const res = unescapeJsonText(escaped)
    expect(res).toEqual({ ok: true, text: raw })
  })

  it('反转义裸露的转义文本', () => {
    const res = unescapeJsonText('{\\"a\\":1,\\n\\"b\\":\\u4e2d\\u6587}')
    expect(res).toEqual({ ok: true, text: '{"a":1,\n"b":中文}' })
  })

  it('非法转义序列返回错误', () => {
    const res = unescapeJsonText('abc\\u12')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('Unicode')
    const res2 = unescapeJsonText('abc\\x')
    expect(res2.ok).toBe(false)
    expect(res2.error).toContain('不支持')
  })

  it('空内容给出错误', () => {
    expect(unescapeJsonText('   ').ok).toBe(false)
  })
})

describe('JSON 树与折叠路径', () => {
  it('生成树结构并收集可折叠容器路径', () => {
    const tree = buildJsonTree({ a: 1, b: { c: [1, { d: 2 }] }, empty: {}, list: [] })
    expect(tree.kind).toBe('object')
    expect(tree.count).toBe(4)
    const paths = collectContainerPaths(tree)
    expect(paths).toContain('$')
    expect(paths).toContain('$["b"]')
    expect(paths).toContain('$["b"]["c"]')
    expect(paths).toContain('$["b"]["c"][1]')
    // 空容器自身不可折叠（没有子节点）
    expect(paths).not.toContain('$["empty"]')
    expect(paths).not.toContain('$["list"]')
  })
})

describe('diffInputs - JSON 结构对比', () => {
  it('不一致标黄、新增标红', () => {
    const left = '{"a":1,"b":2,"c":[1,2,3]}'
    const right = '{"a":1,"b":3,"c":[1,2,4],"d":5}'
    const result = diffInputs(left, right)
    expect(result.mode).toBe('json')
    expect(result.summary).toEqual({ changed: 2, added: 1, removed: 0 })

    const rightAdded = result.right.filter((row) => row.type === 'added')
    expect(rightAdded).toHaveLength(1)
    expect(rightAdded[0].segments[0].text).toContain('"d": 5')

    const leftChanged = result.left.filter((row) => row.type === 'changed').map((r) => r.segments[0].text.trim())
    expect(leftChanged).toEqual(['"b": 2,', '3'])
  })

  it('左侧独有内容标红（多余）', () => {
    const result = diffInputs('{"a":1,"extra":{"x":1,"y":2}}', '{"a":1}')
    expect(result.mode).toBe('json')
    expect(result.summary.removed).toBe(1)
    const removedTexts = result.left.filter((row) => row.type === 'removed').map((r) => r.segments[0].text)
    expect(removedTexts.some((text) => text.includes('"extra"'))).toBe(true)
    expect(removedTexts.some((text) => text.includes('"x": 1'))).toBe(true)
    expect(result.right.every((row) => row.type === 'same')).toBe(true)
  })

  it('两侧相同 JSON 无差异', () => {
    const text = '{"b":2,"a":[1,2,{"c":true}]}'
    const result = diffInputs(text, JSON.stringify(JSON.parse(text), null, 4))
    expect(result.mode).toBe('json')
    expect(result.summary).toEqual({ changed: 0, added: 0, removed: 0 })
  })

  it('空容器与有内容容器对比', () => {
    const result = diffInputs('{"a":{}}', '{"a":{"x":1}}')
    expect(result.mode).toBe('json')
    expect(result.summary).toEqual({ changed: 0, added: 1, removed: 0 })
    expect(result.right.some((row) => row.type === 'added' && row.segments[0].text.includes('"x": 1'))).toBe(true)
  })
})

describe('diffInputs - 文本逐行对比', () => {
  it('替换行标黄并仅在行内差异部分高亮，新增行标红', () => {
    const left = 'hello world\nfoo bar\nkeep'
    const right = 'hello vue world\nfoo bar\nkeep\nnew line'
    const result = diffInputs(left, right)
    expect(result.mode).toBe('text')
    expect(result.summary).toEqual({ changed: 1, added: 1, removed: 0 })

    // 左侧只是少了中间插入的 "vue"，行内没有需要标黄的部分；右侧插入部分标黄
    const changedLeft = result.left.find((row) => row.type === 'changed')
    expect(changedLeft.segments.map((s) => s.type)).toEqual(['same', 'same'])
    const changedRight = result.right.find((row) => row.type === 'changed')
    expect(changedRight.segments.map((s) => s.type)).toEqual(['same', 'changed', 'same'])
    expect(changedRight.segments[1].text.trim()).toBe('vue')

    const addedRow = result.right.find((row) => row.type === 'added')
    expect(addedRow.segments[0].text).toBe('new line')
    // 对方对应位置为占位空行
    expect(result.left.some((row) => row.type === 'empty')).toBe(true)
  })

  it('左侧独有行标红（多余）', () => {
    const result = diffInputs('a\nremoved\nb', 'a\nb')
    expect(result.summary).toEqual({ changed: 0, added: 0, removed: 1 })
    const removedRow = result.left.find((row) => row.type === 'removed')
    expect(removedRow.segments[0].text).toBe('removed')
  })

  it('一侧是 JSON 另一侧不是时按文本对比并给出说明', () => {
    const result = diffInputs('{"a":1}', 'not json')
    expect(result.mode).toBe('text')
    expect(result.note).toContain('纯文本')
  })

  it('空输入返回错误提示', () => {
    expect(diffInputs('', 'abc').error).toContain('同时填写')
    expect(diffInputs('   ', ' ').error).toContain('两段内容')
  })
})

describe('forceFormatJsonText 强制格式化', () => {
  it('空内容返回错误', () => {
    expect(forceFormatJsonText('   ').ok).toBe(false)
    expect(forceFormatJsonText('// 只有注释').ok).toBe(false)
  })

  it('补全未加引号的键与值，并提示位置', () => {
    const res = forceFormatJsonText('{name: "AI Cast Hub", tools: [json, timestamp], active: true,}')
    expect(res.ok).toBe(true)
    expect(res.text).toBe('{\n  "name": "AI Cast Hub",\n  "tools": [\n    "json",\n    "timestamp"\n  ],\n  "active": true\n}')
    expect(JSON.parse(res.text)).toEqual({ name: 'AI Cast Hub', tools: ['json', 'timestamp'], active: true })
    const messages = res.issues.map((i) => i.message).join('|')
    expect(messages).toContain('缺少双引号')
    expect(messages).toContain('尾随逗号')
    expect(res.issues[0]).toHaveProperty('line', 1)
    expect(res.issues[0]).toHaveProperty('column', 2)
    expect(res.fixedCount).toBeGreaterThan(0)
  })

  it('补全缺失逗号并修正单引号', () => {
    const res = forceFormatJsonText("{'a':'x' 'b':'y'}")
    expect(res.ok).toBe(true)
    expect(JSON.parse(res.text)).toEqual({ a: 'x', b: 'y' })
    expect(res.issues.some((i) => i.message.includes('单引号'))).toBe(true)
    expect(res.issues.some((i) => i.message.includes('缺少逗号'))).toBe(true)
  })

  it('忽略注释并自动闭合括号', () => {
    const res = forceFormatJsonText('{"a":1, // 注释\n "b":[1,2,')
    expect(res.ok).toBe(true)
    expect(JSON.parse(res.text)).toEqual({ a: 1, b: [1, 2] })
    expect(res.issues.some((i) => i.message.includes('注释'))).toBe(true)
    expect(res.issues.some((i) => i.message.includes('未闭合'))).toBe(true)
  })

  it('合法 JSON 的强制格式化结果与原格式化一致', () => {
    const text = '{"a":1,"b":[true,null,"s"]}'
    const res = forceFormatJsonText(text)
    expect(res.ok).toBe(true)
    expect(res.text).toBe(JSON.stringify(JSON.parse(text), null, 2))
    expect(res.issues).toHaveLength(0)
  })
})

describe('forceFormatJsonText 缺失值修正', () => {
  it('冒号后缺少值时补 null 且不重复输出冒号', () => {
    const res = forceFormatJsonText('{"a": 1, "b": }')
    expect(res.ok).toBe(true)
    expect(res.text).toBe('{\n  "a": 1,\n  "b": null\n}')
    expect(JSON.parse(res.text)).toEqual({ a: 1, b: null })
  })
})

describe('detectEscapedJson 自动识别转义 JSON', () => {
  it('识别合法 JSON 字符串字面量包裹的 JSON', () => {
    const res = detectEscapedJson('"{\\"a\\":1,\\"b\\":[1,2]}"')
    expect(res.ok).toBe(true)
    expect(res.value).toEqual({ a: 1, b: [1, 2] })
    expect(res.formatted).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}')
    expect(res.levels).toBeGreaterThanOrEqual(1)
  })

  it('识别裸露的转义 JSON 文本', () => {
    const res = detectEscapedJson('{\\"a\\":1}')
    expect(res.ok).toBe(true)
    expect(res.value).toEqual({ a: 1 })
    expect(res.formatted).toBe('{\n  "a": 1\n}')
  })

  it('支持多层嵌套转义', () => {
    const inner = '{"a":1}'
    const twice = JSON.stringify(JSON.stringify(inner))
    const res = detectEscapedJson(twice)
    expect(res.ok).toBe(true)
    expect(res.value).toEqual({ a: 1 })
    expect(res.levels).toBeGreaterThanOrEqual(2)
  })

  it('普通合法 JSON（非字符串字面量）不触发识别', () => {
    expect(detectEscapedJson('{"a":1}').ok).toBe(false)
  })

  it('空内容与非法内容返回 ok:false', () => {
    expect(detectEscapedJson('').ok).toBe(false)
    expect(detectEscapedJson('   ').ok).toBe(false)
    expect(detectEscapedJson('\"not a json\"').ok).toBe(false)
  })
})

describe('buildForcedFoldInfo 强制格式化折叠信息', () => {
  const line = (indent, text) => ({ indent, tokens: [{ text }] })

  it('识别可折叠的对象块与内层块', () => {
    const lines = [
      line(0, '{'),
      line(1, '"a": {'),
      line(2, '"b": 1'),
      line(1, '}'),
      line(0, '}'),
    ]
    const info = buildForcedFoldInfo(lines)
    expect(info[0]).toEqual({ foldable: true, closeIndex: 4, closeChar: '}', innerCount: 3 })
    expect(info[1]).toEqual({ foldable: true, closeIndex: 3, closeChar: '}', innerCount: 1 })
    expect(info[2].foldable).toBe(false)
  })

  it('识别可折叠的数组块', () => {
    const lines = [line(0, '['), line(1, '1'), line(1, '2'), line(0, ']')]
    const info = buildForcedFoldInfo(lines)
    expect(info[0]).toEqual({ foldable: true, closeIndex: 3, closeChar: ']', innerCount: 2 })
  })

  it('非容器行与未闭合容器不可折叠', () => {
    const lines = [line(0, '{'), line(1, '"a": 1')]
    const info = buildForcedFoldInfo(lines)
    expect(info[0].foldable).toBe(false)
    expect(info[1].foldable).toBe(false)
  })

  it('空输入返回空数组', () => {
    expect(buildForcedFoldInfo([])).toEqual([])
    expect(buildForcedFoldInfo(null)).toEqual([])
  })
})
