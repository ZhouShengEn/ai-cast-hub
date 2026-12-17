import { describe, expect, it } from 'vitest'
import {
  addAffix,
  cleanAll,
  convertCase,
  normalizeSeparator,
  regexFilter,
  removeLiteral,
  removeEscapes,
  removeNewlines,
  removeSpaces,
  splitBySeparator,
  textStats,
} from '../../utils/textTool'

describe('按分隔符拆行', () => {
  it('默认英文逗号拆分并去除首尾空白', () => {
    const res = splitBySeparator('苹果, 香蕉, 橘子', ',')
    expect(res).toEqual({ text: '苹果\n香蕉\n橘子', count: 3 })
  })

  it('忽略空行可关闭', () => {
    const res = splitBySeparator('a,,b,', ',', { ignoreEmpty: false })
    expect(res.text).toBe('a\n\nb\n')
    expect(res.count).toBe(4)
    const res2 = splitBySeparator('a,,b,', ',', { ignoreEmpty: true })
    expect(res2).toEqual({ text: 'a\nb', count: 2 })
  })

  it('支持转义写法分隔符', () => {
    expect(normalizeSeparator('\\n')).toBe('\n')
    expect(normalizeSeparator('\\t')).toBe('\t')
    expect(normalizeSeparator('|')).toBe('|')
    const res = splitBySeparator('line1\nline2\nline3', '\\n')
    expect(res.count).toBe(3)
  })

  it('分隔符为空时报错', () => {
    expect(splitBySeparator('a,b', '').error).toBe('分隔符不能为空')
  })

  it('未填写分隔符时默认英文逗号', () => {
    expect(splitBySeparator('a,b').text).toBe('a\nb')
  })
})

describe('批量添加前缀 / 后缀', () => {
  it('每行添加前缀', () => {
    const res = addAffix('a\nb\nc', '- ', '')
    expect(res).toEqual({ text: '- a\n- b\n- c', count: 3 })
  })

  it('每行添加后缀并跳过空行', () => {
    const res = addAffix('a\n\nb', '', ';')
    expect(res).toEqual({ text: 'a;\n\nb;', count: 2 })
  })

  it('前后缀同时添加', () => {
    const res = addAffix('x\ny', '[', ']')
    expect(res.text).toBe('[x]\n[y]')
  })

  it('前后缀都为空时报错', () => {
    expect(addAffix('a', '', '').error).toContain('前缀或后缀')
  })
})

describe('清理空格 / 换行 / 转义字符', () => {
  it('去除半角、全角空格与制表符，保留换行', () => {
    expect(removeSpaces(' a b \t c\u3000d\u00a0e\nf ')).toBe('abcde\nf')
  })

  it('去除换行', () => {
    expect(removeNewlines('a\r\nb\nc\rd')).toBe('abcd')
  })

  it('去除转义字符', () => {
    expect(removeEscapes('a\\nb\\tc')).toBe('abc')
    expect(removeEscapes('{\\"a\\":1}')).toBe('{"a":1}')
    expect(removeEscapes('\\u4e2d\\u6587')).toBe('中文')
    expect(removeEscapes('line1\\\\line2')).toBe('line1\\line2')
  })

  it('一键去除空格、换行和转义字符', () => {
    expect(cleanAll('  a\\nb  c\\td  ')).toBe('abcd')
    expect(cleanAll('{\\"a\\": 1,\\n \\"b\\": \\"x y\\"}')).toBe('{"a":1,"b":"xy"}')
  })
})

describe('文本统计', () => {
  it('统计字符数与行数', () => {
    expect(textStats('a\nb')).toEqual({ chars: 3, lines: 2 })
    expect(textStats('')).toEqual({ chars: 0, lines: 0 })
  })
})


describe('removeLiteral 去除指定文字/字符', () => {
  it('按字面内容全部删除并统计次数', () => {
    const res = removeLiteral('苹果。香蕉。橘子。', '。')
    expect(res).toEqual({ text: '苹果香蕉橘子', count: 3 })
  })

  it('支持多字符与跨行删除', () => {
    const res = removeLiteral('http://a.com\nhttp://b.com', 'http://')
    expect(res.text).toBe('a.com\nb.com')
    expect(res.count).toBe(2)
  })

  it('区分大小写且未命中时返回 0 次', () => {
    const res = removeLiteral('Abc abc', 'ABC')
    expect(res.text).toBe('Abc abc')
    expect(res.count).toBe(0)
  })

  it('空目标返回错误', () => {
    expect(removeLiteral('abc', '')).toHaveProperty('error', '请先填写要去除的文字或字符')
  })
})

describe('英文字符大小写转换', () => {
  it('全部大写 / 全部小写', () => {
    expect(convertCase('Hello World', 'upper').text).toBe('HELLO WORLD')
    const lower = convertCase('Hello World', 'lower')
    expect(lower.text).toBe('hello world')
    expect(lower.label).toContain('小写')
  })

  it('首字母大写（Title Case）', () => {
    expect(convertCase('hello WORLD', 'title').text).toBe('Hello World')
  })

  it('句首大写（Sentence case）', () => {
    expect(convertCase('hello. world\nagain', 'sentence').text).toBe('Hello. World\nAgain')
  })

  it('大小写互换', () => {
    expect(convertCase('Hello World', 'toggle').text).toBe('hELLO wORLD')
  })

  it('改变字符数统计正确，未变化时为 0', () => {
    expect(convertCase('HELLO', 'upper').changed).toBe(0)
    expect(convertCase('hello', 'upper').changed).toBe(5)
  })

  it('中文原样保留', () => {
    expect(convertCase('中文 ABC', 'lower').text).toBe('中文 abc')
  })
})

describe('正则匹配筛选', () => {
  it('保留匹配行', () => {
    const res = regexFilter('apple\nbanana\napricot', '^a', { mode: 'keep' })
    expect(res.text).toBe('apple\napricot')
    expect(res.count).toBe(2)
    expect(res.total).toBe(3)
  })

  it('删除匹配行', () => {
    const res = regexFilter('apple\nbanana\napricot', '^a', { mode: 'remove' })
    expect(res.text).toBe('banana')
    expect(res.count).toBe(2)
  })

  it('提取匹配内容（每项一行）', () => {
    const res = regexFilter('a1 b22 c333', '\\d+', { mode: 'extract' })
    expect(res.text).toBe('1\n22\n333')
    expect(res.count).toBe(3)
  })

  it('支持 /pattern/flags 写法与忽略大小写', () => {
    const res = regexFilter('HELLO hello', '/hello/i', { mode: 'extract' })
    expect(res.text).toBe('HELLO\nhello')
    expect(res.count).toBe(2)
  })

  it('flags 去重，避免重复 g 报错', () => {
    const res = regexFilter('aaa', 'a', { flags: 'gg', mode: 'extract' })
    expect(res.count).toBe(3)
  })

  it('空正则返回错误', () => {
    expect(regexFilter('abc', '')).toHaveProperty('error', '请先填写正则表达式')
  })

  it('非法正则返回错误', () => {
    expect(regexFilter('abc', '[')).toHaveProperty('error')
  })
})
