/**
 * 文本处理工具纯函数
 *
 * 支持：
 *  - 按指定分隔符拆行（默认英文逗号，支持 \n / \t 等转义写法）
 *  - 每行批量添加前缀 / 后缀
 *  - 去除空格 / 换行 / 转义字符及一键全部清理
 */

/**
 * 解析分隔符输入：支持 \n、\t、\r、\\ 这类转义写法
 * @param {string} input
 * @returns {string}
 */
export function normalizeSeparator(input) {
  const raw = input === undefined || input === null ? ',' : String(input)
  if (raw === '') return ''
  return raw.replace(/\\(n|r|t|\\)/g, (_, ch) => ({ n: '\n', r: '\r', t: '\t', '\\': '\\' }[ch]))
}

/**
 * 按分隔符拆分为多行
 * @param {string} text
 * @param {string} separator 默认英文逗号
 * @param {{ignoreEmpty?:boolean}} [options]
 * @returns {{text:string,count:number}|{error:string}}
 */
export function splitBySeparator(text, separator = ',', options = {}) {
  const sep = normalizeSeparator(separator)
  if (!sep) return { error: '分隔符不能为空' }
  const ignoreEmpty = options.ignoreEmpty !== false
  const parts = String(text ?? '')
    .split(sep)
    .map((part) => part.trim())
  const lines = ignoreEmpty ? parts.filter((part) => part !== '') : parts
  return { text: lines.join('\n'), count: lines.length }
}

/**
 * 每行批量添加前缀 / 后缀
 * @param {string} text
 * @param {string} prefix
 * @param {string} suffix
 * @param {{skipEmptyLines?:boolean}} [options]
 * @returns {{text:string,count:number}|{error:string}}
 */
export function addAffix(text, prefix = '', suffix = '', options = {}) {
  const pre = String(prefix ?? '')
  const suf = String(suffix ?? '')
  if (!pre && !suf) return { error: '请填写要添加的前缀或后缀内容' }
  const skipEmptyLines = options.skipEmptyLines !== false
  const lines = String(text ?? '').split('\n')
  let count = 0
  const output = lines.map((line) => {
    if (skipEmptyLines && line.trim() === '') return line
    count += 1
    return `${pre}${line}${suf}`
  })
  return { text: output.join('\n'), count }
}

/** 去除所有空格（半角空格 / 全角空格 / 制表符 / 不换行空格），保留换行 */
export function removeSpaces(text) {
  return String(text ?? '').replace(/[ \t\u3000\u00a0]+/g, '')
}

/** 去除所有换行符（\r\n、\n、\r） */
export function removeNewlines(text) {
  return String(text ?? '').replace(/[\r\n]+/g, '')
}

/**
 * 去除转义字符
 *  - \uXXXX / \xXX → 还原成对应字符
 *  - \n \r \t \b \f \v \0 等空白/控制类转义 → 直接删除
 *  - \" \' \\ \/ 等其他转义 → 去掉反斜杠保留字符
 */
export function removeEscapes(text) {
  return String(text ?? '').replace(
    /\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([nrtbfv0])|(.))/g,
    (match, unicode, hex, control, other) => {
      if (unicode) return String.fromCharCode(parseInt(unicode, 16))
      if (hex) return String.fromCharCode(parseInt(hex, 16))
      if (control !== undefined) return ''
      if (other !== undefined) return other
      return ''
    }
  )
}

/** 一键去除空格、换行和转义字符 */
export function cleanAll(text) {
  return removeNewlines(removeSpaces(removeEscapes(text)))
}

/** 文本统计 */
export function textStats(text) {
  const value = String(text ?? '')
  const chars = value.replace(/\r\n?/g, '\n').length
  const lines = value === '' ? 0 : value.replace(/\r\n?/g, '\n').split('\n').length
  return { chars, lines }
}

/**
 * 去除指定文字 / 字符（按字面内容全部删除，区分大小写）
 * @param {string} text
 * @param {string} target 要删除的文字或字符（整体作为一个字面串）
 * @returns {{text:string,count:number}|{error:string}}
 */
export function removeLiteral(text, target) {
  const needle = String(target ?? '')
  if (!needle) return { error: '请先填写要去除的文字或字符' }
  const source = String(text ?? '')
  let out = ''
  let count = 0
  let index = 0
  while (index <= source.length) {
    const found = source.indexOf(needle, index)
    if (found === -1) {
      out += source.slice(index)
      break
    }
    out += source.slice(index, found)
    index = found + needle.length
    count += 1
  }
  return { text: out, count }
}

// ============================================================
// 英文字符大小写转换
// ============================================================

/** 统计两段文本中不同字符的大致数量（用于提示） */
function countChanged(source, next) {
  const max = Math.max(source.length, next.length)
  let changed = 0
  for (let i = 0; i < max; i++) {
    if (source[i] !== next[i]) changed += 1
  }
  return changed
}

/** 每个单词首字母大写、其余字母小写（保留原有空格 / 标点 / 中文） */
function toTitleCase(value) {
  return value.replace(/([A-Za-z])([A-Za-z']*)/g, (_, first, rest) => first.toUpperCase() + rest.toLowerCase())
}

/** 每个句子 / 每行首个英文字母大写，其余保持原样 */
function toSentenceCase(value) {
  return value.replace(/([.!?。！？]\s*|\n|^)([a-z])/g, (_, prefix, ch) => prefix + ch.toUpperCase())
}

/**
 * 英文字符大小写转换
 * @param {string} text
 * @param {'upper'|'lower'|'title'|'sentence'|'toggle'} mode
 * @returns {{text:string, changed:number, label:string}}
 */
export function convertCase(text, mode = 'lower') {
  const source = String(text ?? '')
  let next = source
  let label = '小写'
  switch (mode) {
    case 'upper':
      next = source.toUpperCase()
      label = '大写'
      break
    case 'lower':
      next = source.toLowerCase()
      label = '小写'
      break
    case 'title':
      next = toTitleCase(source)
      label = '首字母大写（Title Case）'
      break
    case 'sentence':
      next = toSentenceCase(source)
      label = '句首大写（Sentence case）'
      break
    case 'toggle':
      next = source.replace(/[A-Za-z]/g, (ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()))
      label = '大小写互换'
      break
    default:
      next = source.toLowerCase()
      label = '小写'
  }
  return { text: next, changed: countChanged(source, next), label }
}

// ============================================================
// 正则匹配筛选
// ============================================================

/**
 * 正则匹配筛选内容
 *
 * mode:
 *  - keep    保留匹配的行
 *  - remove  删除匹配的行
 *  - extract 提取所有匹配到的内容（每项一行）
 *
 * @param {string} text
 * @param {string} pattern 正则表达式源码（无需首尾 /）
 * @param {{flags?:string, mode?:'keep'|'remove'|'extract'}} [options]
 * @returns {{text:string, count:number, total:number, mode:string}|{error:string}}
 */
export function regexFilter(text, pattern, options = {}) {
  const source = String(text ?? '')
  const rawPattern = String(pattern ?? '')
  if (!rawPattern) return { error: '请先填写正则表达式' }
  // 允许用户直接传入 /pattern/flags 形式
  let finalPattern = rawPattern
  let flags = String(options.flags ?? '').trim()
  const literalMatch = /^\/([\s\S]*)\/([gimsuy]*)$/.exec(rawPattern)
  if (literalMatch) {
    finalPattern = literalMatch[1]
    if (!flags) flags = literalMatch[2]
  }
  // 校验 flags 合法性（去重，避免重复标志报错）
  const uniqueFlags = [...new Set(flags.replace(/[^gimsuy]/g, ''))].join('')
  let lineRegex
  let globalRegex
  try {
    lineRegex = new RegExp(finalPattern, uniqueFlags.replace(/g/g, ''))
    globalRegex = new RegExp(finalPattern, uniqueFlags.includes('g') ? uniqueFlags : `${uniqueFlags}g`)
  } catch (err) {
    return { error: `无效的正则表达式：${err.message}` }
  }

  const mode = options.mode || 'keep'
  const lines = source.split('\n')

  if (mode === 'extract') {
    const matches = []
    let guard = 0
    let m
    globalRegex.lastIndex = 0
    while ((m = globalRegex.exec(source)) !== null && guard < 100000) {
      guard += 1
      if (m[0] === '') {
        // 避免空匹配死循环
        globalRegex.lastIndex += 1
        if (globalRegex.lastIndex > source.length) break
        continue
      }
      matches.push(m[0])
    }
    return {
      text: matches.join('\n'),
      count: matches.length,
      total: lines.length,
      mode,
    }
  }

  const matched = []
  const kept = []
  for (const line of lines) {
    const isMatch = lineRegex.test(line)
    if (isMatch) matched.push(line)
    if (mode === 'keep' ? isMatch : !isMatch) kept.push(line)
  }
  return {
    text: kept.join('\n'),
    count: matched.length,
    total: lines.length,
    mode,
  }
}
