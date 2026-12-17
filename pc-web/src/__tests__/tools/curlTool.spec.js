import { describe, expect, it } from 'vitest'
import { parseCurl, buildCurlCommand, formatHeaderLines } from '../../utils/curlTool'

describe('parseCurl 基础解析', () => {
  it('解析简单 GET 请求', () => {
    const res = parseCurl('curl https://api.example.com/v1/items?page=1')
    expect(res.ok).toBe(true)
    expect(res.data.method).toBe('GET')
    expect(res.data.url).toBe('https://api.example.com/v1/items?page=1')
    expect(res.data.body).toBe('')
    expect(res.data.headers).toEqual([{ key: '', value: '' }])
  })

  it('带 -d 且无显式方法时推断为 POST', () => {
    const res = parseCurl("curl -d 'a=1&b=2' https://api.example.com")
    expect(res.ok).toBe(true)
    expect(res.data.method).toBe('POST')
    expect(res.data.body).toBe('a=1&b=2')
  })

  it('显式 -X PUT 覆盖默认方法', () => {
    const res = parseCurl('curl -X PUT https://api.example.com')
    expect(res.data.method).toBe('PUT')
  })

  it('支持短参数连写 -XPOST', () => {
    const res = parseCurl('curl -XPOST https://api.example.com')
    expect(res.data.method).toBe('POST')
  })

  it('支持 --flag=value 形式', () => {
    const res = parseCurl('curl --request DELETE https://api.example.com/1')
    expect(res.data.method).toBe('DELETE')
  })
})

describe('parseCurl 请求头与请求体', () => {
  it('解析多个 -H 并覆盖同名 header（大小写不敏感）', () => {
    const res = parseCurl(
      "curl -H 'X-Token: first' -H 'x-token: second' -H 'Accept: application/json' https://api.example.com",
    )
    expect(res.ok).toBe(true)
    expect(res.data.headers).toEqual([
      { key: 'X-Token', value: 'second' },
      { key: 'Accept', value: 'application/json' },
    ])
  })

  it('JSON body 未设置 Content-Type 时自动补全', () => {
    const res = parseCurl('curl -d \'{"name":"demo","age":1}\' https://api.example.com')
    expect(res.ok).toBe(true)
    expect(res.data.body).toBe('{"name":"demo","age":1}')
    expect(res.data.headers).toEqual([{ key: 'Content-Type', value: 'application/json' }])
  })

  it('--json 自动补 Content-Type 与 Accept', () => {
    const res = parseCurl('curl --json \'{"a":1}\' https://api.example.com')
    expect(res.ok).toBe(true)
    expect(res.data.method).toBe('POST')
    expect(res.data.headers.some((h) => h.key === 'Content-Type' && h.value === 'application/json')).toBe(true)
    expect(res.data.headers.some((h) => h.key === 'Accept' && h.value === 'application/json')).toBe(true)
  })

  it('--data-urlencode 对值进行编码', () => {
    const res = parseCurl("curl --data-urlencode 'q=hello world' https://api.example.com")
    expect(res.ok).toBe(true)
    expect(res.data.body).toBe('q=hello%20world')
  })

  it('-u 生成 Basic 认证头', () => {
    const res = parseCurl('curl -u user:pass https://api.example.com')
    expect(res.ok).toBe(true)
    expect(res.data.headers).toEqual([{ key: 'Authorization', value: 'Basic dXNlcjpwYXNz' }])
  })

  it('--compressed 补 Accept-Encoding', () => {
    const res = parseCurl('curl --compressed https://api.example.com')
    expect(res.data.headers.some((h) => h.key === 'Accept-Encoding' && h.value === 'gzip, deflate, br')).toBe(true)
  })
})

describe('parseCurl -G 与续行', () => {
  it('-G 把 -d 数据拼进查询串并强制 GET', () => {
    const res = parseCurl("curl -G -d 'q=hello' https://api.example.com/search")
    expect(res.ok).toBe(true)
    expect(res.data.method).toBe('GET')
    expect(res.data.url).toBe('https://api.example.com/search?q=hello')
    expect(res.data.body).toBe('')
  })

  it('支持反斜杠行尾续行', () => {
    const cmd = 'curl https://api.example.com \\\n  -X POST \\\n  -d \'{"a":1}\''
    const res = parseCurl(cmd)
    expect(res.ok).toBe(true)
    expect(res.data.method).toBe('POST')
    expect(res.data.body).toBe('{"a":1}')
  })
})

describe('parseCurl 错误处理', () => {
  it('空命令报错', () => {
    expect(parseCurl('').ok).toBe(false)
    expect(parseCurl('   ').error).toContain('请粘贴 cURL')
  })

  it('非 curl 开头报错', () => {
    const res = parseCurl('wget https://api.example.com')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('curl 开头')
  })

  it('缺少 URL 报错', () => {
    const res = parseCurl('curl -X POST')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('请求 URL')
  })

  it('非 http(s) URL 报错', () => {
    const res = parseCurl('curl ftp://example.com')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('仅支持 http')
  })
})

describe('buildCurlCommand 反向生成', () => {
  const req = {
    method: 'POST',
    url: 'https://api.example.com/v1/items',
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    body: '{"a":1}',
  }

  it('bash 使用单引号与反斜杠续行', () => {
    const cmd = buildCurlCommand(req, 'bash')
    expect(cmd).toContain("-X POST")
    expect(cmd).toContain("'https://api.example.com/v1/items'")
    expect(cmd).toContain("-H 'Content-Type: application/json'")
    expect(cmd).toContain("--data-raw '{\"a\":1}'")
    expect(cmd).toContain('\\\n')
  })

  it('cmd 使用双引号并转义内部引号', () => {
    const cmd = buildCurlCommand(req, 'cmd')
    expect(cmd).not.toContain('\\\n')
    expect(cmd).toContain('"{\\"a\\":1}"')
  })

  it('生成的 bash 命令可被 parseCurl 还原', () => {
    const parsed = parseCurl(buildCurlCommand(req, 'bash'))
    expect(parsed.ok).toBe(true)
    expect(parsed.data.method).toBe('POST')
    expect(parsed.data.url).toBe(req.url)
    expect(parsed.data.body).toBe(req.body)
  })

  it('formatHeaderLines 输出逐行 key: value', () => {
    expect(formatHeaderLines([{ key: 'A', value: '1' }, { key: 'B', value: '2' }, { key: '', value: 'x' }]))
      .toBe('A: 1\nB: 2')
  })
})
