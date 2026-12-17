/**
 * JSON 工具纯函数
 *
 * - parseJsonText：解析 + 可读的错误提示（含行列号）
 * - escapeJsonText / unescapeJsonText：一键转义 / 反转义
 * - buildJsonTree：生成可折叠展示的树结构
 * - diffInputs：两段文本 / JSON 对比（JSON 走结构对比，其余走逐行对比）
 *   · 不一致 → 标黄（changed）
 *   · 新增（右侧独有） / 多余（左侧独有） → 标红（added / removed）
 */

export const MAX_DIFF_LINES = 1500

// ============================================================
// 解析与错误定位
// ============================================================

/**
 * 根据字符偏移计算行列号（从 1 开始）
 */
function offsetToLineCol(source, offset) {
  const safe = Math.max(0, Math.min(Number(offset) || 0, source.length))
  const before = source.slice(0, safe)
  const lines = before.split('\n')
  return { line: lines.length, column: lines[lines.length - 1].length + 1 }
}

/**
 * 解析 JSON 文本
 * @param {string} text
 * @returns {{ok:true,value:any,formatted:string}|{ok:false,error:string,empty?:boolean}}
 */
export function parseJsonText(text) {
  const source = String(text ?? '')
  if (source.trim() === '') {
    return { ok: false, error: '内容为空，请输入 JSON', empty: true }
  }
  try {
    const value = JSON.parse(source)
    return { ok: true, value, formatted: JSON.stringify(value, null, 2) }
  } catch (err) {
    const raw = (err && err.message) || '未知语法错误'
    const posMatch = /position\s+(\d+)/i.exec(raw)
    const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(raw)
    if (lineColMatch) {
      const line = Number(lineColMatch[1])
      const column = Number(lineColMatch[2])
      return { ok: false, error: `第 ${line} 行第 ${column} 列语法错误：${raw}` }
    }
    if (posMatch) {
      const pos = Number(posMatch[1])
      const { line, column } = offsetToLineCol(source, pos)
      return { ok: false, error: `第 ${line} 行第 ${column} 列附近语法错误：${raw}` }
    }
    return { ok: false, error: `JSON 语法错误：${raw}` }
  }
}

// ============================================================
// 转义 / 反转义
// ============================================================

/**
 * 一键转义：把任意文本转成合法的 JSON 字符串字面量（带首尾双引号）
 * @param {string} text
 * @returns {string}
 */
export function escapeJsonText(text) {
  return JSON.stringify(String(text ?? ''))
}

/**
 * 一键反转义
 * 支持：
 *  1. 完整 JSON 字符串字面量（带首尾双引号）→ JSON.parse
 *  2. 裸露的转义文本（如 {\"a\":1,\n\"b\":2}）→ 手动逐字符反转义
 * @param {string} text
 * @returns {{ok:true,text:string}|{ok:false,error:string}}
 */
export function unescapeJsonText(text) {
  const source = String(text ?? '')
  const trimmed = source.trim()
  if (!trimmed) return { ok: false, error: '请输入需要反转义的内容' }

  // 情况 1：完整的 JSON 字符串字面量
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      const value = JSON.parse(trimmed)
      if (typeof value === 'string') return { ok: true, text: value }
    } catch (err) {
      return { ok: false, error: `反转义失败：不是合法的转义字符串（${err.message}）` }
    }
  }

  // 情况 2：裸露的转义文本
  let out = ''
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = source[++i]
    if (next === undefined) return { ok: false, error: '反转义失败：结尾存在未完成的转义符「\\」' }
    switch (next) {
      case '"':
        out += '"'
        break
      case '\\':
        out += '\\'
        break
      case '/':
        out += '/'
        break
      case 'b':
        out += '\b'
        break
      case 'f':
        out += '\f'
        break
      case 'n':
        out += '\n'
        break
      case 'r':
        out += '\r'
        break
      case 't':
        out += '\t'
        break
      case 'u': {
        const hex = source.slice(i + 1, i + 5)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          return { ok: false, error: `反转义失败：无效的 Unicode 转义「\\u${hex}」` }
        }
        out += String.fromCharCode(parseInt(hex, 16))
        i += 4
        break
      }
      default:
        return { ok: false, error: `反转义失败：不支持的转义序列「\\${next}」` }
    }
  }
  return { ok: true, text: out }
}

// ============================================================
// JSON 树（右侧折叠展示）
// ============================================================

function primitiveTypeOf(value) {
  if (value === null) return 'null'
  return typeof value
}

/**
 * 生成可折叠 JSON 树
 * @param {any} value
 * @param {string} [path]
 */
export function buildJsonTree(value, path = '$') {
  if (value !== null && typeof value === 'object') {
    const isArray = Array.isArray(value)
    const entries = isArray
      ? value.map((item, index) => ({
          key: String(index),
          keyText: String(index),
          node: buildJsonTree(item, `${path}[${index}]`),
        }))
      : Object.keys(value).map((key) => ({
          key,
          keyText: JSON.stringify(key),
          node: buildJsonTree(value[key], `${path}[${JSON.stringify(key)}]`),
        }))
    return { kind: isArray ? 'array' : 'object', path, value, entries, count: entries.length }
  }
  return {
    kind: 'primitive',
    path,
    value,
    primitiveType: primitiveTypeOf(value),
    text: JSON.stringify(value),
  }
}

/** 收集所有可折叠容器节点路径（用于折叠 / 展开全部） */
export function collectContainerPaths(tree) {
  const paths = []
  const walk = (node) => {
    if (!node || node.kind === 'primitive') return
    if (node.count > 0) paths.push(node.path)
    node.entries.forEach((entry) => walk(entry.node))
  }
  walk(tree)
  return paths
}

// ============================================================
// 差异对比
// ============================================================

function splitLines(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
}

function tryParseJson(text) {
  try {
    return { ok: true, value: JSON.parse(String(text ?? '')) }
  } catch (_) {
    return { ok: false }
  }
}

/**
 * 把 JSON 值按行 pretty print，同时记录每行的 JSON 路径，便于按路径标注差异
 * 路径格式：$["key"][0]["nested"]
 */
function buildJsonLines(value) {
  const lines = [] // { text, path, leaf }
  const leafLine = new Map() // path -> line index（仅基本类型与空容器）

  const emit = (val, path, indent, keyPrefix, trailingComma) => {
    const pad = '  '.repeat(indent)
    if (val !== null && typeof val === 'object') {
      const isArray = Array.isArray(val)
      const open = isArray ? '[' : '{'
      const close = (isArray ? ']' : '}') + (trailingComma ? ',' : '')
      const keys = isArray ? null : Object.keys(val)
      const count = isArray ? val.length : keys.length
      if (count === 0) {
        lines.push({ text: `${pad}${keyPrefix}${open}${close}`, path, leaf: true })
        leafLine.set(path, lines.length - 1)
        return
      }
      lines.push({ text: `${pad}${keyPrefix}${open}`, path, leaf: false })
      if (isArray) {
        val.forEach((item, index) => {
          emit(item, `${path}[${index}]`, indent + 1, '', index < val.length - 1)
        })
      } else {
        keys.forEach((key, index) => {
          emit(val[key], `${path}[${JSON.stringify(key)}]`, indent + 1, `${JSON.stringify(key)}: `, index < keys.length - 1)
        })
      }
      lines.push({ text: `${pad}${close}`, path, leaf: false })
      return
    }
    lines.push({ text: `${pad}${keyPrefix}${JSON.stringify(val)}${trailingComma ? ',' : ''}`, path, leaf: true })
    leafLine.set(path, lines.length - 1)
  }

  emit(value, '$', 0, '', false)
  return { lines, leafLine }
}

function valueKind(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value === 'object' ? 'object' : typeof value
}

function isContainerKind(kind) {
  return kind === 'object' || kind === 'array'
}

/** JSON 结构化对比：返回左右两侧逐行标注结果 */
function diffJsonValues(leftValue, rightValue) {
  const leftRaw = buildJsonLines(leftValue)
  const rightRaw = buildJsonLines(rightValue)

  const leftPaths = leftRaw.lines.map((l) => l.path)
  const rightPaths = rightRaw.lines.map((l) => l.path)
  const left = leftRaw.lines.map((l) => ({ text: l.text, type: 'same' }))
  const right = rightRaw.lines.map((l) => ({ text: l.text, type: 'same' }))

  const sideLeft = { lines: left, paths: leftPaths, leafLine: leftRaw.leafLine }
  const sideRight = { lines: right, paths: rightPaths, leafLine: rightRaw.leafLine }

  const summary = { changed: 0, added: 0, removed: 0 }

  const inSubtree = (linePath, rootPath) =>
    linePath === rootPath || linePath.startsWith(`${rootPath}[`)

  const markSubtree = (side, rootPath, type) => {
    for (let i = 0; i < side.lines.length; i++) {
      if (inSubtree(side.paths[i], rootPath) && side.lines[i].type === 'same') {
        side.lines[i].type = type
      }
    }
  }

  const markLeafLine = (side, path, type) => {
    const index = side.leafLine.get(path)
    if (index !== undefined && side.lines[index].type === 'same') {
      side.lines[index].type = type
    } else if (index === undefined) {
      // 极端兜底（理论上不会发生）：按路径匹配首行
      const fallback = side.paths.findIndex((p) => p === path)
      if (fallback !== -1 && side.lines[fallback].type === 'same') side.lines[fallback].type = type
    }
  }

  const walk = (path, hasLeft, leftVal, hasRight, rightVal) => {
    if (hasLeft && !hasRight) {
      markSubtree(sideLeft, path, 'removed')
      summary.removed += 1
      return
    }
    if (!hasLeft && hasRight) {
      markSubtree(sideRight, path, 'added')
      summary.added += 1
      return
    }

    const leftKind = valueKind(leftVal)
    const rightKind = valueKind(rightVal)
    const leftContainer = isContainerKind(leftKind)
    const rightContainer = isContainerKind(rightKind)

    if (!leftContainer && !rightContainer) {
      if (leftKind !== rightKind || leftVal !== rightVal) {
        markLeafLine(sideLeft, path, 'changed')
        markLeafLine(sideRight, path, 'changed')
        summary.changed += 1
      }
      return
    }

    // 容器类型不同（如 对象 vs 数字 / 对象 vs 数组）：整块标黄
    if (leftKind !== rightKind) {
      markSubtree(sideLeft, path, 'changed')
      markSubtree(sideRight, path, 'changed')
      summary.changed += 1
      return
    }

    if (leftKind === 'array') {
      const maxLength = Math.max(leftVal.length, rightVal.length)
      for (let i = 0; i < maxLength; i++) {
        walk(
          `${path}[${i}]`,
          i < leftVal.length,
          leftVal[i],
          i < rightVal.length,
          rightVal[i]
        )
      }
      return
    }

    // 对象：键并集逐个比较
    const keys = new Set([...Object.keys(leftVal), ...Object.keys(rightVal)])
    for (const key of keys) {
      const childPath = `${path}[${JSON.stringify(key)}]`
      const hasLeftKey = Object.prototype.hasOwnProperty.call(leftVal, key)
      const hasRightKey = Object.prototype.hasOwnProperty.call(rightVal, key)
      walk(childPath, hasLeftKey, leftVal[key], hasRightKey, rightVal[key])
    }
  }

  walk('$', true, leftValue, true, rightValue)

  const toRows = (lines) =>
    lines.map((line, index) => ({
      no: index + 1,
      type: line.type,
      segments: [{ text: line.text, type: line.type }],
    }))

  return {
    mode: 'json',
    left: toRows(left),
    right: toRows(right),
    summary,
    note: '',
  }
}

/** 行内差异：公共前后缀保持原样，中间不一致部分标黄 */
function inlineSegments(leftLine, rightLine) {
  const maxPrefix = Math.min(leftLine.length, rightLine.length)
  let prefix = 0
  while (prefix < maxPrefix && leftLine[prefix] === rightLine[prefix]) prefix++

  const maxSuffix = Math.min(leftLine.length - prefix, rightLine.length - prefix)
  let suffix = 0
  while (
    suffix < maxSuffix &&
    leftLine[leftLine.length - 1 - suffix] === rightLine[rightLine.length - 1 - suffix]
  ) {
    suffix++
  }

  const build = (line) => {
    const segments = []
    const head = line.slice(0, prefix)
    const middle = line.slice(prefix, line.length - suffix)
    const tail = suffix > 0 ? line.slice(line.length - suffix) : ''
    if (head) segments.push({ text: head, type: 'same' })
    if (middle) segments.push({ text: middle, type: 'changed' })
    if (tail) segments.push({ text: tail, type: 'same' })
    return segments.length ? segments : [{ text: '', type: 'same' }]
  }

  return [build(leftLine), build(rightLine)]
}

/** 纯文本逐行对比（LCS） */
function diffTextValues(leftText, rightText) {
  const leftLines = splitLines(leftText)
  const rightLines = splitLines(rightText)
  if (leftLines.length > MAX_DIFF_LINES || rightLines.length > MAX_DIFF_LINES) {
    return {
      error: `文本行数过多（最多支持 ${MAX_DIFF_LINES} 行，当前 ${leftLines.length} / ${rightLines.length} 行），请缩小对比范围后再试`,
    }
  }

  const n = leftLines.length
  const m = rightLines.length
  const stride = m + 1
  const dp = new Int32Array((n + 1) * stride)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * stride + j] =
        leftLines[i] === rightLines[j]
          ? dp[(i + 1) * stride + j + 1] + 1
          : Math.max(dp[(i + 1) * stride + j], dp[i * stride + j + 1])
    }
  }

  const ops = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (leftLines[i] === rightLines[j]) {
      ops.push({ type: 'equal', a: i, b: j })
      i++
      j++
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
      ops.push({ type: 'del', a: i })
      i++
    } else {
      ops.push({ type: 'ins', b: j })
      j++
    }
  }
  while (i < n) ops.push({ type: 'del', a: i++ })
  while (j < m) ops.push({ type: 'ins', b: j++ })

  const left = []
  const right = []
  const summary = { changed: 0, added: 0, removed: 0 }
  const emptyRow = () => ({ no: null, type: 'empty', segments: [{ text: '', type: 'empty' }] })

  let k = 0
  while (k < ops.length) {
    if (ops[k].type === 'equal') {
      const op = ops[k++]
      left.push({
        no: op.a + 1,
        type: 'same',
        segments: [{ text: leftLines[op.a], type: 'same' }],
      })
      right.push({
        no: op.b + 1,
        type: 'same',
        segments: [{ text: rightLines[op.b], type: 'same' }],
      })
      continue
    }

    // 连续的一段「删除 + 新增」：配对为修改（标黄），多出来的删除标红、新增标红
    const deleted = []
    const inserted = []
    while (k < ops.length && ops[k].type !== 'equal') {
      if (ops[k].type === 'del') deleted.push(ops[k].a)
      else inserted.push(ops[k].b)
      k++
    }

    const pairs = Math.min(deleted.length, inserted.length)
    for (let x = 0; x < pairs; x++) {
      const [leftSegments, rightSegments] = inlineSegments(leftLines[deleted[x]], rightLines[inserted[x]])
      left.push({ no: deleted[x] + 1, type: 'changed', segments: leftSegments })
      right.push({ no: inserted[x] + 1, type: 'changed', segments: rightSegments })
      summary.changed += 1
    }
    for (let x = pairs; x < deleted.length; x++) {
      left.push({
        no: deleted[x] + 1,
        type: 'removed',
        segments: [{ text: leftLines[deleted[x]], type: 'removed' }],
      })
      right.push(emptyRow())
      summary.removed += 1
    }
    for (let x = pairs; x < inserted.length; x++) {
      right.push({
        no: inserted[x] + 1,
        type: 'added',
        segments: [{ text: rightLines[inserted[x]], type: 'added' }],
      })
      left.push(emptyRow())
      summary.added += 1
    }
  }

  return { mode: 'text', left, right, summary, note: '' }
}

/**
 * 两段文本对比入口
 *  - 两侧都是合法 JSON → 结构化对比
 *  - 否则 → 逐行文本对比
 * @param {string} leftText
 * @param {string} rightText
 */
export function diffInputs(leftText, rightText) {
  const leftEmpty = String(leftText ?? '').trim() === ''
  const rightEmpty = String(rightText ?? '').trim() === ''
  if (leftEmpty && rightEmpty) return { error: '请填写要对比的两段内容' }
  if (leftEmpty || rightEmpty) return { error: '请同时填写左侧（原文）和右侧（对比文本）后再点击对比' }

  const leftParsed = tryParseJson(leftText)
  const rightParsed = tryParseJson(rightText)
  if (leftParsed.ok && rightParsed.ok) {
    return diffJsonValues(leftParsed.value, rightParsed.value)
  }

  const result = diffTextValues(leftText, rightText)
  if (result.error) return result
  if (leftParsed.ok !== rightParsed.ok) {
    result.note = '仅一侧为合法 JSON，已按纯文本逐行对比'
  }
  return result
}

// ============================================================
// 强制格式化（容错解析，尽量按 JSON 样式高亮并提示问题位置）
// ============================================================

const IDENT_START_RE = /[\p{L}_$]/u
const IDENT_PART_RE = /[\p{L}\p{N}_$-]/u

function makePos(source) {
  return {
    line: 1,
    column: 1,
    advance(ch) {
      if (ch === '\n') {
        this.line += 1
        this.column = 1
      } else {
        this.column += 1
      }
    },
  }
}

/** 宽松解码字符串内容（容忍非法/单引号写法），返回普通文本值 */
function decodeLooseString(inner) {
  let out = ''
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = inner[++i]
    if (next === undefined) break
    switch (next) {
      case 'n': out += '\n'; break
      case 'r': out += '\r'; break
      case 't': out += '\t'; break
      case 'b': out += '\b'; break
      case 'f': out += '\f'; break
      case 'u': {
        const hex = inner.slice(i + 1, i + 5)
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16))
          i += 4
        } else {
          out += 'u'
        }
        break
      }
      case 'x': {
        const hex = inner.slice(i + 1, i + 3)
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16))
          i += 2
        } else {
          out += 'x'
        }
        break
      }
      default: out += next
    }
  }
  return out
}

/**
 * 宽松词法扫描：把任意文本切成 JSON 相关 token，并记录源位置
 * token: { kind:'string'|'number'|'literal'|'word'|'punct'|'comment'|'invalid', value, text, line, column }
 */
function tokenizeLooseJson(source) {
  const tokens = []
  const pos = makePos(source)
  let i = 0
  const push = (token) => tokens.push(token)

  while (i < source.length) {
    const ch = source[i]
    const line = pos.line
    const column = pos.column

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      pos.advance(ch)
      i++
      continue
    }

    // 注释
    if (ch === '/' && source[i + 1] === '/') {
      let end = source.indexOf('\n', i)
      if (end === -1) end = source.length
      const raw = source.slice(i, end)
      for (const c of raw) pos.advance(c)
      push({ kind: 'comment', value: raw, text: raw, line, column })
      i = end
      continue
    }
    if (ch === '/' && source[i + 1] === '*') {
      let end = source.indexOf('*/', i + 2)
      end = end === -1 ? source.length : end + 2
      const raw = source.slice(i, end)
      for (const c of raw) pos.advance(c)
      push({ kind: 'comment', value: raw, text: raw, line, column })
      i = end
      continue
    }

    // 字符串（单引号 / 双引号）
    if (ch === '"' || ch === "'") {
      const quote = ch
      let j = i + 1
      let closed = false
      while (j < source.length) {
        if (source[j] === '\\') {
          j += 2
          continue
        }
        if (source[j] === quote) {
          closed = true
          break
        }
        if (source[j] === '\n') break
        j++
      }
      const innerEnd = closed ? j : j
      const inner = source.slice(i + 1, innerEnd)
      const raw = source.slice(i, closed ? j + 1 : j)
      for (const c of raw) pos.advance(c)
      push({
        kind: 'string',
        value: inner,
        text: raw,
        quote,
        closed,
        line,
        column,
      })
      i = closed ? j + 1 : j
      continue
    }

    // 数字
    if (/[0-9]/.test(ch) || ((ch === '-' || ch === '+') && /[0-9.]/.test(source[i + 1] || '')) || (ch === '.' && /[0-9]/.test(source[i + 1] || ''))) {
      const rest = source.slice(i)
      const match = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(rest)
      if (match) {
        const raw = match[0]
        for (const c of raw) pos.advance(c)
        push({ kind: 'number', value: Number(raw), text: raw, line, column })
        i += raw.length
        continue
      }
    }

    // 标识符 / 未加引号的词（含中文）
    if (IDENT_START_RE.test(ch)) {
      let j = i + 1
      while (j < source.length && IDENT_PART_RE.test(source[j])) j++
      const raw = source.slice(i, j)
      for (const c of raw) pos.advance(c)
      const isLiteral = raw === 'true' || raw === 'false' || raw === 'null'
      push({
        kind: isLiteral ? 'literal' : 'word',
        value: isLiteral ? (raw === 'true' ? true : raw === 'false' ? false : null) : raw,
        text: raw,
        line,
        column,
      })
      i = j
      continue
    }

    if ('{}[]:,'.includes(ch)) {
      pos.advance(ch)
      push({ kind: 'punct', value: ch, text: ch, line, column })
      i++
      continue
    }

    pos.advance(ch)
    push({ kind: 'invalid', value: ch, text: ch, line, column })
    i++
  }

  return tokens
}

/**
 * 强制格式化：即使 JSON 有语法错误，也尽量按 JSON 样式排版与高亮
 * - 自动修正：单引号字符串、未加引号的键 / 值、注释、多余的逗号、缺失的逗号 / 冒号、未闭合 / 不匹配的括号
 * - 返回带高亮片段的行，以及问题位置清单（源文本行列）
 * @param {string} text
 * @returns {{ok:true, lines:Array<{tokens:Array<{text:string,cls:string,fixed?:boolean}>}>, text:string, issues:Array<{line:number,column:number,message:string}>, fixedCount:number}|{ok:false,error:string}}
 */
export function forceFormatJsonText(text) {
  const source = String(text ?? '')
  if (source.trim() === '') return { ok: false, error: '内容为空，请输入需要格式化的 JSON 文本' }

  const rawTokens = tokenizeLooseJson(source)
  const tokens = rawTokens.filter((t) => t.kind !== 'comment')
  const issues = []
  const addIssue = (token, message) => {
    issues.push({ line: token?.line ?? 1, column: token?.column ?? 1, message })
  }
  for (const t of rawTokens) {
    if (t.kind === 'comment') addIssue(t, 'JSON 不支持注释，已忽略该注释')
    if (t.kind === 'invalid') addIssue(t, `无法识别的字符「${t.value}」，已忽略`)
  }
  if (tokens.length === 0) return { ok: false, error: '没有可格式化的有效内容（仅包含注释或空白）' }

  const lines = []
  let cur = null
  let indent = 0
  let fixedCount = 0
  const stack = []

  const ensureLine = () => {
    if (!cur) cur = { tokens: [] }
    return cur
  }
  const push = (textVal, cls, fixed = false) => {
    ensureLine().tokens.push({ text: textVal, cls, fixed })
    if (fixed) fixedCount++
  }
  const endLine = () => {
    if (cur) {
      lines.push(cur)
      cur = null
    }
  }
  const appendToLastLine = (textVal, cls, fixed = false) => {
    if (lines.length === 0) return false
    lines[lines.length - 1].tokens.push({ text: textVal, cls, fixed })
    if (fixed) fixedCount++
    return true
  }
  const normalizeString = (token) => {
    const value = decodeLooseString(token.value)
    const textOut = JSON.stringify(value)
    let fixed = false
    if (token.quote === "'") {
      addIssue(token, '使用了单引号字符串，已自动转换为双引号')
      fixed = true
    }
    if (!token.closed) {
      addIssue(token, '字符串缺少结束引号，已自动补全')
      fixed = true
    }
    return { text: textOut, fixed }
  }

  const literalOutput = (token) => {
    if (token.kind === 'string') {
      const { text: out, fixed } = normalizeString(token)
      return { text: out, cls: 'string', fixed }
    }
    if (token.kind === 'number') {
      const finite = Number.isFinite(token.value)
      if (!finite) {
        addIssue(token, `无效的数字「${token.text}」，已按字符串保留`)
        return { text: JSON.stringify(token.text), cls: 'string', fixed: true }
      }
      const normalized = JSON.stringify(token.value)
      const fixed = normalized !== token.text.replace(/^\+/, '')
      if (fixed) addIssue(token, `数字写法「${token.text}」不规范，已规范化为 ${normalized}`)
      return { text: normalized, cls: 'number', fixed }
    }
    if (token.kind === 'literal') {
      return { text: String(token.value), cls: 'literal', fixed: false }
    }
    if (token.kind === 'word') {
      addIssue(token, `未加引号的文本「${token.text}」，已自动加双引号`)
      return { text: JSON.stringify(token.value), cls: 'string', fixed: true }
    }
    return { text: JSON.stringify(String(token.value ?? '')), cls: 'string', fixed: true }
  }

  const isOpenBracket = (t) => t && t.kind === 'punct' && (t.value === '{' || t.value === '[')
  const isCloseBracket = (t) => t && t.kind === 'punct' && (t.value === '}' || t.value === ']')
  const matchingClose = (open) => (open === '{' ? '}' : ']')

  const topFrame = () => (stack.length ? stack[stack.length - 1] : null)

  const emitCommaFor = (frame, token) => {
    if (frame.items > 0 && !frame.hasComma) {
      addIssue(token, '缺少逗号，已自动补全')
      appendToLastLine(',', 'punct', true)
    }
    frame.hasComma = false
    frame.items += 1
  }

  /** 输出一个值（基本类型） */
  const emitPrimitiveValue = (token) => {
    const frame = topFrame()
    if (!frame) {
      if (lines.length > 0 || (cur && cur.tokens.length)) {
        if (!topLevelWarned) {
          addIssue(token, '存在多个顶层值（不是合法的单个 JSON），已按行分隔展示')
          topLevelWarned = true
        }
      }
      const out = literalOutput(token)
      push(out.text, out.cls, out.fixed)
      endLine()
      return
    }
    const out = literalOutput(token)
    push(out.text, out.cls, out.fixed)
    endLine()
    frame.phase = 'afterValue'
    frame.hasComma = false
  }

  let topLevelWarned = false

  /** 尝试输出容器（{ / [） */
  const emitContainer = (openToken, index) => {
    const frame = topFrame()
    if (!frame) {
      if (lines.length > 0) {
        if (!topLevelWarned) {
          addIssue(openToken, '存在多个顶层值（不是合法的单个 JSON），已按行分隔展示')
          topLevelWarned = true
        }
      }
    }
    const bracket = openToken.value
    const close = matchingClose(bracket)
    // 空容器：{ } / [ ]
    let nextIdx = index + 1
    if (tokens[nextIdx] && tokens[nextIdx].kind === 'punct' && tokens[nextIdx].value === close) {
      push(bracket, 'punct')
      push(close, 'punct')
      endLine()
      if (frame) {
        frame.phase = 'afterValue'
        frame.hasComma = false
      }
      return nextIdx
    }
    push(bracket, 'punct')
    endLine()
    stack.push({
      bracket,
      phase: bracket === '{' ? 'key' : 'value',
      items: 0,
      hasComma: false,
      openToken,
    })
    indent += 1
    return index
  }

  const emitKey = (token) => {
    const frame = topFrame()
    const keyText =
      token.kind === 'string'
        ? (() => {
            const { text: out, fixed } = normalizeString(token)
            return { text: out, fixed }
          })()
        : token.kind === 'word'
          ? (() => {
              addIssue(token, `键名「${token.text}」缺少双引号，已自动补全`)
              return { text: JSON.stringify(token.value), fixed: true }
            })()
          : token.kind === 'number' || token.kind === 'literal'
            ? (() => {
                addIssue(token, `对象的键「${token.text}」不是字符串，已自动加上双引号`)
                return { text: JSON.stringify(token.kind === 'number' ? token.text : String(token.value)), fixed: true }
              })()
            : (() => {
                addIssue(token, '对象的键格式异常，已按字符串处理')
                return { text: JSON.stringify(String(token.value ?? '')), fixed: true }
              })()
    emitCommaFor(frame, token)
    push(keyText.text, 'key', keyText.fixed)
    frame.phase = 'colon'
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const frame = topFrame()

    if (token.kind === 'punct') {
      const ch = token.value
      if (ch === '{' || ch === '[') {
        // 容器作为「值」出现时，先修正父级容器缺失的冒号 / 逗号 / 键名
        if (frame && frame.bracket === '{') {
          if (frame.phase === 'colon') {
            addIssue(token, '缺少冒号，已自动补全')
            push(': ', 'punct', true)
            frame.phase = 'value'
          } else if (frame.phase === 'key') {
            emitCommaFor(frame, token)
            addIssue(token, '对象缺少键名，已自动补全为空字符串键')
            push('""', 'key', true)
            push(': ', 'punct', true)
            frame.phase = 'value'
          } else if (frame.phase === 'afterValue') {
            addIssue(token, '缺少逗号与键名，已自动补全')
            appendToLastLine(',', 'punct', true)
            push('""', 'key', true)
            push(': ', 'punct', true)
            frame.hasComma = false
            frame.items += 1
            frame.phase = 'value'
          }
        } else if (frame && frame.bracket === '[') {
          if (frame.phase === 'afterValue') {
            addIssue(token, '缺少逗号，已自动补全')
            appendToLastLine(',', 'punct', true)
            frame.items += 1
            frame.hasComma = false
          } else if (frame.phase === 'value' && frame.items > 0 && !frame.hasComma) {
            addIssue(token, '缺少逗号，已自动补全')
            appendToLastLine(',', 'punct', true)
            frame.items += 1
            frame.hasComma = false
          } else if (frame.phase === 'value') {
            frame.items += 1
            frame.hasComma = false
          }
        }
        const nextIdx = emitContainer(token, i)
        if (nextIdx !== i) i = nextIdx
        continue
      }

      if (ch === '}' || ch === ']') {
        if (!frame) {
          addIssue(token, `多余的闭合括号「${ch}」，已忽略`)
          continue
        }
        // 自动闭合 / 修正当前容器
        if (frame.bracket === '{') {
          if (frame.phase === 'colon') {
            addIssue(token, '对象的键缺少对应的值，已补 null')
            push('null', 'literal', true)
            endLine()
            frame.phase = 'afterValue'
          } else if (frame.phase === 'value') {
            addIssue(token, '对象的键缺少对应的值，已补全为 null')
            push('null', 'literal', true)
            endLine()
            frame.phase = 'afterValue'
          }
        }
        if (frame.hasComma) {
          addIssue(token, '存在多余的尾随逗号，已移除')
          const last = lines[lines.length - 1]
          if (last && last.tokens[last.tokens.length - 1]?.text === ',') {
            last.tokens.pop()
            if (last.tokens.length === 0) lines.pop()
          }
          frame.hasComma = false
        }
        if (ch !== matchingClose(frame.bracket)) {
          addIssue(token, `括号不匹配：期望「${matchingClose(frame.bracket)}」，实际为「${ch}」，已按结构自动修正`)
        } else if (frame.openToken && ch === matchingClose(frame.bracket)) {
          // 正常闭合
        }
        stack.pop()
        indent = Math.max(0, indent - 1)
        // 空容器（有 key 但没有任何内容）已兜底
        if (lines.length > 0 && lines[lines.length - 1].tokens.every((t) => t.text === '')) lines.pop()
        push(ch === matchingClose(frame.bracket) ? ch : matchingClose(frame.bracket), 'punct', ch !== matchingClose(frame.bracket))
        endLine()
        const parent = topFrame()
        if (parent) {
          parent.phase = 'afterValue'
          parent.hasComma = false
        }
        continue
      }

      if (ch === ',') {
        if (!frame) {
          addIssue(token, '多余的逗号，已忽略')
          continue
        }
        if (frame.phase === 'afterValue') {
          if (frame.hasComma) {
            addIssue(token, '重复的逗号，已忽略')
            continue
          }
          appendToLastLine(',', 'punct')
          frame.hasComma = true
          frame.phase = frame.bracket === '{' ? 'key' : 'value'
        } else {
          addIssue(token, '多余的逗号，已忽略')
        }
        continue
      }

      if (ch === ':') {
        if (!frame || frame.bracket !== '{') {
          addIssue(token, '多余的冒号，已忽略')
          continue
        }
        if (frame.phase === 'key' && frame.items > 0 && !frame.hasComma) {
          // 缺少逗号，同时出现了冒号：例如 {a:1 b:2} 中 b 作为 key 已处理；此处为兜底
          addIssue(token, '缺少逗号，已自动补全')
          appendToLastLine(',', 'punct', true)
          frame.hasComma = true
        }
        if (frame.phase === 'colon') {
          push(': ', 'punct')
          frame.phase = 'value'
        } else if (frame.phase === 'value') {
          addIssue(token, '键与值之间多出冒号，已忽略')
        } else {
          addIssue(token, '多余的冒号，已忽略')
        }
        continue
      }

      continue
    }

    // 值 / 键 token
    if (!frame) {
      if (isOpenBracket(token)) continue
      emitPrimitiveValue(token)
      continue
    }

    if (frame.bracket === '{') {
      if (frame.phase === 'key') {
        emitKey(token)
        continue
      }
      if (frame.phase === 'colon') {
        addIssue(token, '缺少冒号，已自动补全')
        push(': ', 'punct', true)
        frame.phase = 'value'
        // 继续按值处理
      }
      // phase === 'value' 或经上面修正后的值
      if (frame.phase === 'value') {
        if (isOpenBracket(token)) continue
        frame.phase = 'value'
        // 值前缺少逗号（上个值后没有逗号，且已有多个项）——理论不会到这里
        emitPrimitiveValue(token)
        continue
      }
      // phase === 'afterValue'：缺少逗号
      if (token.kind === 'string' || token.kind === 'word') {
        addIssue(token, '缺少逗号，已自动补全')
        appendToLastLine(',', 'punct', true)
        frame.hasComma = true
        emitKey(token)
      } else {
        addIssue(token, '缺少逗号与键名，已自动补全')
        appendToLastLine(',', 'punct', true)
        push('""', 'key', true)
        push(': ', 'punct', true)
        frame.items += 1
        frame.hasComma = false
        frame.phase = 'value'
        emitPrimitiveValue(token)
      }
      continue
    }

    // 数组
    if (isOpenBracket(token)) continue
    if (frame.phase === 'afterValue' || (frame.phase === 'value' && frame.items > 0 && !frame.hasComma)) {
      addIssue(token, '缺少逗号，已自动补全')
      appendToLastLine(',', 'punct', true)
      frame.items += 1
      frame.hasComma = false
      emitPrimitiveValue(token)
      continue
    }
    if (frame.phase === 'value') {
      frame.items += 1
      frame.hasComma = false
    }
    emitPrimitiveValue(token)
  }

  // 未闭合的括号：按栈自动补全
  while (stack.length) {
    const frame = stack.pop()
    const close = matchingClose(frame.bracket)
    if (frame.hasComma) {
      addIssue(frame.openToken, '存在多余的尾随逗号，已移除')
      const last = lines[lines.length - 1]
      if (last && last.tokens[last.tokens.length - 1]?.text === ',') {
        last.tokens.pop()
        if (last.tokens.length === 0) lines.pop()
      }
      frame.hasComma = false
    }
    if (frame.bracket === '{' && frame.phase === 'colon') {
      push('null', 'literal', true)
      endLine()
    } else if (frame.bracket === '{' && frame.phase === 'value') {
      push('null', 'literal', true)
      endLine()
    }
    addIssue(
      frame.openToken,
      `「${frame.bracket}」未闭合（缺少匹配的「${close}」），已自动补全`
    )
    indent = Math.max(0, indent - 1)
    push(close, 'punct', true)
    endLine()
    const parent = topFrame()
    if (parent) {
      parent.phase = 'afterValue'
      parent.hasComma = false
    }
  }
  endLine()

  // 整理缩进并过滤空行
  const cleanLines = []
  let depth = 0
  for (const line of lines) {
    if (!line.tokens.length) continue
    const first = line.tokens[0].text
    const isClose = first === '}' || first === ']'
    if (isClose) depth = Math.max(0, depth - 1)
    cleanLines.push({
      indent: depth,
      tokens: line.tokens,
    })
    // 根据该行括号净变化调整后续缩进
    let openCount = 0
    let closeCount = 0
    for (const t of line.tokens) {
      if (t.cls !== 'punct') continue
      if (t.text === '{' || t.text === '[') openCount++
      if (t.text === '}' || t.text === ']') closeCount++
    }
    depth = Math.max(0, depth + openCount - (isClose ? 0 : closeCount))
  }

  const plainLines = cleanLines.map((line) => '  '.repeat(line.indent) + line.tokens.map((t) => t.text).join(''))
  return {
    ok: true,
    lines: cleanLines,
    text: plainLines.join('\n'),
    issues,
    fixedCount,
  }
}

// ============================================================
// 转义 JSON 自动识别 & 强制格式化折叠辅助
// ============================================================

/**
 * 自动识别「转义 JSON 字符串」并去转义
 *
 * 支持两类输入：
 *  1. 合法 JSON 字符串字面量包裹 JSON：`"{\"a\":1}"`（支持多层嵌套转义）
 *  2. 裸露的转义 JSON 文本：`{\"a\":1}`（本身不是合法 JSON，含反斜杠转义）
 *
 * @param {string} text
 * @returns {{ok:true, value:any, formatted:string, text:string, levels:number}|{ok:false}}
 */
export function detectEscapedJson(text) {
  const source = String(text ?? '')
  const trimmed = source.trim()
  if (!trimmed) return { ok: false }

  const tryParse = (s) => {
    try {
      return { ok: true, value: JSON.parse(s) }
    } catch (_) {
      return { ok: false }
    }
  }

  // 路径 1：输入本身是合法 JSON
  const direct = tryParse(trimmed)
  if (direct.ok) {
    if (typeof direct.value !== 'string') return { ok: false }
    let inner = direct.value
    let levels = 1
    let state = tryParse(inner)
    let guard = 0
    // 多层嵌套的字符串字面量：继续剥壳直到得到真正的 JSON 值
    while (state.ok && typeof state.value === 'string' && guard < 3) {
      inner = state.value
      levels += 1
      state = tryParse(inner)
      guard += 1
    }
    if (!state.ok) return { ok: false }
    // 仅当最终结果是对象 / 数组（或数字 / 布尔 / null）时，才认定为转义 JSON
    if (state.value !== null && typeof state.value === 'object') {
      return {
        ok: true,
        value: state.value,
        formatted: JSON.stringify(state.value, null, 2),
        text: inner,
        levels,
      }
    }
    return { ok: false }
  }

  // 路径 2：裸露的转义文本（如 {\"a\":1} 或双重转义）
  let raw = source.trim()
  for (let level = 1; level <= 3; level += 1) {
    const unescaped = unescapeJsonText(raw)
    if (!unescaped.ok) return { ok: false }
    raw = unescaped.text.trim()
    const state = tryParse(raw)
    if (state.ok) {
      if (state.value !== null && typeof state.value === 'object') {
        return {
          ok: true,
          value: state.value,
          formatted: JSON.stringify(state.value, null, 2),
          text: raw,
          levels: level,
        }
      }
      return { ok: false }
    }
    if (!/\\["\\/bfnrtu]/.test(raw)) return { ok: false }
  }
  return { ok: false }
}

/**
 * 计算强制格式化结果的可折叠块信息
 * 以「行首缩进 + 行尾以 { 或 [ 结束」识别容器起始行，向后寻找同缩进的闭合行。
 *
 * @param {Array<{indent:number,tokens:Array<{text:string}>}>} lines
 * @returns {Array<{foldable:boolean, closeIndex:number, closeChar:string, innerCount:number}>}
 */
export function buildForcedFoldInfo(lines) {
  const list = Array.isArray(lines) ? lines : []
  const texts = list.map((line) => (line.tokens || []).map((t) => t.text).join('').trim())
  return list.map((line, index) => {
    const trimmed = texts[index] || ''
    const opens = trimmed.endsWith('{') || trimmed.endsWith('[')
    if (!opens) return { foldable: false, closeIndex: -1, closeChar: '', innerCount: 0 }
    const indent = Number(line.indent) || 0
    const openChar = trimmed.endsWith('{') ? '{' : '['
    const closeChar = openChar === '{' ? '}' : ']'
    for (let j = index + 1; j < list.length; j += 1) {
      const t = texts[j] || ''
      if (!t) continue
      if ((Number(list[j].indent) || 0) <= indent && t.startsWith(closeChar)) {
        return { foldable: true, closeIndex: j, closeChar, innerCount: j - index - 1 }
      }
      if ((Number(list[j].indent) || 0) <= indent) break
    }
    return { foldable: false, closeIndex: -1, closeChar: '', innerCount: 0 }
  })
}
