/**
 * 时间戳转换工具纯函数
 *
 * 统一使用浏览器本地时区进行「时间戳 ↔ 当地时间」互转，
 * 与参考页面（现在的当地时间 / 现在的 Unix 时间戳 / 批量转换）行为保持一致。
 */

const pad2 = (n) => String(n).padStart(2, '0')
const pad3 = (n) => String(n).padStart(3, '0')

/** 格式化本地日期时间：YYYY-MM-DD HH:mm:ss(.SSS) */
export function formatLocalDateTime(date, withMs = true) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const base = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  return withMs ? `${base}.${pad3(d.getMilliseconds())}` : base
}

/** 获取当前本地时区说明，如 UTC+08:00 */
export function getTimezoneLabel(now = new Date()) {
  const offsetMinutes = -now.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)
  const offset = `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
  let zone = ''
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch (_) {}
  return zone ? `${zone}（${offset}）` : offset
}

const DATE_TIME_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?$/

/**
 * 解析本地日期时间字符串 → Date
 * 支持 2026-12-16 15:27:46.790 / 2026-12-16 15:27:46 / 2026/12/16 15:27 / 2026-12-16
 * @param {string} text
 * @returns {{ok:true,date:Date}|{ok:false}}
 */
export function parseLocalDateTime(text) {
  const match = DATE_TIME_RE.exec(String(text ?? '').trim())
  if (!match) return { ok: false }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] === undefined ? 0 : Number(match[4])
  const minute = match[5] === undefined ? 0 : Number(match[5])
  const second = match[6] === undefined ? 0 : Number(match[6])
  const millisecond = match[7] === undefined ? 0 : Number(match[7].padEnd(3, '0'))
  if (month < 1 || month > 12 || day < 1 || day > 31) return { ok: false }
  if (hour > 23 || minute > 59 || second > 59) return { ok: false }

  const date = new Date(year, month - 1, day, hour, minute, second, millisecond)
  // 校验溢出（如 2026-02-30 会自动进位成 3 月 2 日，需要拦截）
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    date.getSeconds() !== second ||
    date.getMilliseconds() !== millisecond
  ) {
    return { ok: false }
  }
  return { ok: true, date }
}

function splitTimestampInput(input) {
  return String(input ?? '')
    .split(/[\s,;，；]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function splitDateInput(input) {
  return String(input ?? '')
    .split(/[\n,;，；]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function summarizeInvalid(items, max = 5) {
  const shown = items.slice(0, max).join('、')
  return items.length > max ? `${shown} 等 ${items.length} 项` : shown
}

/**
 * Unix 时间戳 → 当地时间（支持批量）
 * @param {string} input 时间戳文本（每行 / 逗号 / 空格分隔）
 * @param {'s'|'ms'} unit
 */
export function convertTimestampsToDates(input, unit = 'ms') {
  const items = splitTimestampInput(input)
  if (items.length === 0) return { ok: false, error: '请输入要转换的 Unix 时间戳' }

  const results = []
  const invalid = []
  const withMs = unit === 'ms'
  const unitText = withMs ? '毫秒' : '秒'

  for (const item of items) {
    if (!/^-?\d+$/.test(item)) {
      invalid.push(item)
      continue
    }
    const num = Number(item)
    if (!Number.isSafeInteger(num)) {
      invalid.push(item)
      continue
    }
    const ms = withMs ? num : num * 1000
    const date = new Date(ms)
    const year = date.getFullYear()
    if (Number.isNaN(date.getTime()) || year < 1970 || year > 9999) {
      invalid.push(item)
      continue
    }
    results.push(formatLocalDateTime(date, withMs))
  }

  if (invalid.length > 0) {
    return {
      ok: false,
      error: `无效的${unitText}时间戳：${summarizeInvalid(invalid)}（请输入不超过 13 位的整数，单位选择需与位数匹配）`,
    }
  }
  return { ok: true, text: results.join('\n'), count: results.length }
}

/**
 * 当地时间 → Unix 时间戳（支持批量）
 * @param {string} input 日期时间文本（每行 / 逗号 / 分号分隔）
 * @param {'s'|'ms'} unit
 */
export function convertDatesToTimestamps(input, unit = 'ms') {
  const items = splitDateInput(input)
  if (items.length === 0) return { ok: false, error: '请输入要转换的当地时间' }

  const results = []
  const invalid = []
  for (const item of items) {
    const parsed = parseLocalDateTime(item)
    if (!parsed.ok) {
      invalid.push(item)
      continue
    }
    const timestamp = parsed.date.getTime()
    results.push(unit === 's' ? String(Math.floor(timestamp / 1000)) : String(timestamp))
  }

  if (invalid.length > 0) {
    return {
      ok: false,
      error: `无效的当地时间：${summarizeInvalid(invalid)}（格式示例：2026-12-16 15:27:46.790，需为真实存在的日期时间）`,
    }
  }
  return { ok: true, text: results.join('\n'), count: results.length }
}
