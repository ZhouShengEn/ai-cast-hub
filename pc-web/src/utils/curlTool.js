/**
 * cURL 命令解析工具（纯函数，无 DOM 依赖）
 *
 * 支持把常见 curl 命令解析为 HTTP 调试页的请求参数：
 *   curl 'https://api.example.com/v1/items?page=1' \
 *     -X POST \
 *     -H 'Content-Type: application/json' \
 *     -H 'Authorization: Bearer xxx' \
 *     -d '{"name":"demo"}'
 *
 * 支持：单/双引号、$'...' ANSI-C 转义、反斜杠与 ^ 换行续行、
 *      -X/--request、-H/--header、-d/--data/--data-raw/--data-binary/--data-urlencode、
 *      --json、-G/--get、--url、-A/--user-agent、-e/--referer、-u/--user、-b/--cookie 等常用参数。
 */

const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']

/** 是否有 ANSI-C 转义（$'...'） */
function unescapeAnsiC(text) {
  return String(text)
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\v/g, '\v')
    .replace(/\\0(?![0-7])/g, '\0')
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(.)/g, '$1')
}

/**
 * 词法切分：按 shell 规则拆成 token（保留引号内空白，去掉引号）
 * @param {string} command
 * @returns {string[]}
 */
function tokenizeCurl(command) {
  const source = String(command ?? '')
    .replace(/\r\n?/g, '\n')
    // 行尾续行：反斜杠或 Windows cmd 的 ^
    .replace(/\\\n/g, ' ')
    .replace(/\^\n/g, ' ')
  const tokens = []
  let current = ''
  let hasToken = false
  let i = 0
  const push = () => {
    if (hasToken) {
      tokens.push(current)
      current = ''
      hasToken = false
    }
  }
  while (i < source.length) {
    const ch = source[i]
    if (ch === "'") {
      hasToken = true
      i += 1
      while (i < source.length && source[i] !== "'") {
        current += source[i]
        i += 1
      }
      i += 1 // 跳过结尾单引号（未闭合则到末尾）
      continue
    }
    if (ch === '"') {
      hasToken = true
      i += 1
      while (i < source.length && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < source.length) {
          const next = source[i + 1]
          if (next === '"' || next === '\\' || next === '$' || next === '`') {
            current += next
            i += 2
            continue
          }
          if (next === '\n') {
            i += 2
            continue
          }
        }
        current += source[i]
        i += 1
      }
      i += 1
      continue
    }
    // $'...' ANSI-C 字符串
    if (ch === '$' && source[i + 1] === "'") {
      hasToken = true
      i += 2
      let inner = ''
      while (i < source.length && source[i] !== "'") {
        if (source[i] === '\\' && i + 1 < source.length) {
          inner += source[i] + source[i + 1]
          i += 2
          continue
        }
        inner += source[i]
        i += 1
      }
      i += 1
      current += unescapeAnsiC(inner)
      continue
    }
    // 反斜杠转义下一个字符（shell 中用于转义空格等）
    if (ch === '\\' && i + 1 < source.length && source[i + 1] !== '\n') {
      hasToken = true
      current += source[i + 1]
      i += 2
      continue
    }
    if (/\s/.test(ch)) {
      push()
      i += 1
      continue
    }
    hasToken = true
    current += ch
    i += 1
  }
  push()
  return tokens
}

function splitHeader(text) {
  const idx = text.indexOf(':')
  if (idx <= 0) return null
  return { key: text.slice(0, idx).trim(), value: text.slice(idx + 1).trim() }
}

function looksLikeJson(text) {
  const trimmed = String(text || '').trim()
  if (!trimmed) return false
  if (!/^[{[]/.test(trimmed)) return false
  try {
    JSON.parse(trimmed)
    return true
  } catch (_) {
    return false
  }
}

/** 解析多个 -d 参数：JSON 相互合并（若有多个 JSON 对象），否则用 & 连接 */
function combineDataList(list) {
  if (!list.length) return ''
  if (list.length === 1) return list[0]
  if (list.every(looksLikeJson)) return list.join('')
  return list.join('&')
}

/**
 * 解析 cURL 命令
 * @param {string} command
 * @returns {{ok:true, data:{method:string,url:string,headers:Array<{key:string,value:string}>,body:string,raw?:string}}|{ok:false,error:string}}
 */
export function parseCurl(command) {
  const raw = String(command ?? '').trim()
  if (!raw) return { ok: false, error: '请粘贴 cURL 命令' }
  if (!/^\s*curl\b/i.test(raw)) return { ok: false, error: '命令需要以 curl 开头' }

  let tokens
  try {
    tokens = tokenizeCurl(raw)
  } catch (err) {
    return { ok: false, error: `解析命令失败：${err.message}` }
  }
  if (!tokens.length) return { ok: false, error: '请粘贴 cURL 命令' }

  let url = ''
  let method = ''
  let forceGet = false
  const headers = []
  const dataList = []
  let dataUrlEncode = []
  let jsonFlag = false
  let hasExplicitMethod = false

  const addHeader = (key, value) => {
    if (!key) return
    const existed = headers.find((h) => h.key.toLowerCase() === key.toLowerCase())
    if (existed) existed.value = value
    else headers.push({ key, value })
  }

  const args = tokens.slice(1)
  for (let i = 0; i < args.length; i += 1) {
    let token = args[i]
    if (token === '') continue

    // 处理 --flag=value 形式
    let inlineValue = null
    if (token.startsWith('--') && token.includes('=')) {
      const eq = token.indexOf('=')
      inlineValue = token.slice(eq + 1)
      token = token.slice(0, eq)
    }

    const nextValue = () => {
      if (inlineValue !== null) {
        const value = inlineValue
        inlineValue = null
        return value
      }
      i += 1
      return i < args.length ? args[i] : ''
    }

    // 短参数连写：-XPOST / -H'...'
    let shortInline = null
    if (/^-[A-Za-z]/.test(token) && !token.startsWith('--') && token.length > 2) {
      shortInline = token.slice(2)
      token = token.slice(0, 2)
    }
    const argValue = () => {
      if (shortInline !== null) {
        const value = shortInline
        shortInline = null
        return value
      }
      return nextValue()
    }

    switch (token) {
      case '--url':
        url = argValue()
        break
      case '-X':
      case '--request': {
        const m = String(argValue() || '').toUpperCase()
        if (METHODS.includes(m)) {
          method = m
          hasExplicitMethod = true
        } else if (m) {
          method = m
          hasExplicitMethod = true
        }
        break
      }
      case '-H':
      case '--header': {
        const h = splitHeader(argValue())
        if (h) addHeader(h.key, h.value)
        break
      }
      case '-d':
      case '--data':
      case '--data-ascii':
      case '--data-raw':
      case '--data-binary':
        dataList.push(argValue())
        break
      case '--data-urlencode': {
        const val = argValue()
        const eq = val.indexOf('=')
        if (eq > 0) {
          dataUrlEncode.push(`${val.slice(0, eq)}=${encodeURIComponent(val.slice(eq + 1))}`)
        } else {
          dataUrlEncode.push(val)
        }
        break
      }
      case '--json': {
        jsonFlag = true
        dataList.push(argValue())
        if (!headers.some((h) => h.key.toLowerCase() === 'content-type')) {
          addHeader('Content-Type', 'application/json')
        }
        if (!headers.some((h) => h.key.toLowerCase() === 'accept')) {
          addHeader('Accept', 'application/json')
        }
        break
      }
      case '-G':
      case '--get':
        forceGet = true
        break
      case '-A':
      case '--user-agent':
        addHeader('User-Agent', argValue())
        break
      case '-e':
      case '--referer':
        addHeader('Referer', argValue())
        break
      case '-b':
      case '--cookie':
        addHeader('Cookie', argValue())
        break
      case '-u':
      case '--user': {
        const value = argValue()
        if (value) {
          try {
            const encoded = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(value))) : value
            addHeader('Authorization', `Basic ${encoded}`)
          } catch (_) {
            /* 非 ASCII 用户名时忽略自动 Basic 头 */
          }
        }
        break
      }
      case '--compressed':
        if (!headers.some((h) => h.key.toLowerCase() === 'accept-encoding')) {
          addHeader('Accept-Encoding', 'gzip, deflate, br')
        }
        break
      case '-o':
      case '--output':
      case '-c':
      case '--cookie-jar':
      case '-m':
      case '--max-time':
      case '--connect-timeout':
      case '-x':
      case '--proxy':
      case '--resolve':
      case '-T':
      case '--upload-file':
      case '-F':
      case '--form':
        argValue()
        break
      case '--location':
      case '-L':
      case '-s':
      case '--silent':
      case '-S':
      case '--show-error':
      case '-k':
      case '--insecure':
      case '-i':
      case '--include':
      case '-v':
      case '--verbose':
      case '-#':
      case '--progress-bar':
      case '-f':
      case '--fail':
      case '--http1.1':
      case '--http2':
      case '--globoff':
        break
      default:
        if (/^https?:\/\//i.test(token) && !url) {
          url = token
        } else if (token.startsWith('-')) {
          // 未知选项：若后一个参数不像选项且不是 URL，尝试吞掉它
          if (
            inlineValue === null &&
            shortInline === null &&
            i + 1 < args.length &&
            !args[i + 1].startsWith('-') &&
            !/^https?:\/\//i.test(args[i + 1])
          ) {
            i += 1
          }
        } else if (!url) {
          url = token
        }
    }
  }

  if (!url) return { ok: false, error: '未在 cURL 命令中找到请求 URL' }
  let finalUrl = url.trim()
  if (!/^https?:\/\//i.test(finalUrl)) {
    return { ok: false, error: '仅支持 http:// 或 https:// 开头的 URL' }
  }

  let body = combineDataList(dataList)
  if (dataUrlEncode.length) {
    const encoded = dataUrlEncode.join('&')
    body = body ? `${body}&${encoded}` : encoded
  }

  if (!forceGet && body && !hasExplicitMethod) method = 'POST'
  if (forceGet) {
    method = 'GET'
    if (body) {
      finalUrl += (finalUrl.includes('?') ? '&' : '?') + body
      body = ''
    }
  }
  if (!method) method = body ? 'POST' : 'GET'
  if (forceGet && dataUrlEncode.length && !dataList.length) {
    // --get 与 --data-urlencode 组合时 URL 查询串已拼接，避免重复追加
  }

  // 若带 body 且为 JSON 文本但未显式设置 Content-Type，自动补一个
  if (body && looksLikeJson(body) && !headers.some((h) => h.key.toLowerCase() === 'content-type')) {
    addHeader('Content-Type', 'application/json')
  }

  return {
    ok: true,
    data: {
      method,
      url: finalUrl,
      headers: headers.length ? headers : [{ key: '', value: '' }],
      body,
    },
  }
}

/**
 * 把请求信息组装为可复制的 cURL 命令。
 * shell='bash' 使用单引号；shell='cmd' 使用双引号并做 cmd 转义。
 */
export function buildCurlCommand(request = {}, shell = 'bash') {
  const method = String(request.method || 'GET').toUpperCase()
  const url = String(request.url || '')
  const headers = Array.isArray(request.headers) ? request.headers : []
  const body = typeof request.body === 'string' ? request.body : ''

  const quote = (value) => {
    const text = String(value ?? '')
    if (shell === 'cmd') {
      return `"${text.replace(/"/g, '\\"').replace(/\^/g, '^^').replace(/%/g, '%%')}"`
    }
    return `'${text.replace(/'/g, `'\\''`)}'`
  }

  const parts = ['curl', `-X ${method}`, quote(url)]
  for (const h of headers) {
    if (!h?.key) continue
    parts.push(`-H ${quote(`${h.key}: ${h.value ?? ''}`)}`)
  }
  if (body) parts.push(`--data-raw ${quote(body)}`)
  return parts.join(shell === 'cmd' ? ' ' : ' \\\n  ')
}

/** 请求头数组格式化为逐行 "key: value" */
export function formatHeaderLines(headers) {
  if (!Array.isArray(headers)) return ''
  return headers
    .filter((h) => h && h.key)
    .map((h) => `${h.key}: ${h.value ?? ''}`)
    .join('\n')
}

export default parseCurl
