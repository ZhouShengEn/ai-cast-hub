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
