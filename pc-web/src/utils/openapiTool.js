/**
 * OpenAPI 导入 / 导出工具（纯函数）
 *
 * 目录路径映射为 tags：如目录链 [T3, 接口测试] → tag "T3/接口测试"。
 * 请求体模式、Query Params、Cookies、响应示例通过扩展字段 x-ai-cast-hub 无损保存，
 * 重新导入时完整还原，实现导出→导入无丢失。
 */

/** 支持的导出版本 */
export const OPENAPI_VERSIONS = [
  { value: '3.1', label: 'OpenAPI 3.1' },
  { value: '3.0', label: 'OpenAPI 3.0' },
  { value: '2.0', label: 'Swagger 2.0' },
]

/** 收集某目录到根的路径名数组 */
function folderPath(folderId, folderMap) {
  const path = []
  let current = folderId
  const guard = new Set()
  while (current && folderMap.has(current) && !guard.has(current)) {
    guard.add(current)
    const folder = folderMap.get(current)
    path.unshift(folder.name)
    current = folder.parentId || null
  }
  return path
}

// 同一份目录数组在批量导出/导入时会被反复遍历，缓存索引避免 O(n²)
let cachedFoldersRef = null
let cachedFolderMap = null
function getFolderMap(folders) {
  if (folders === cachedFoldersRef && cachedFolderMap) return cachedFolderMap
  cachedFoldersRef = folders
  cachedFolderMap = new Map(folders.map((f) => [f.id, f]))
  return cachedFolderMap
}

/** 目录路径 → tag 名称（用 / 连接，与样例结构一致） */
export function folderPathToTag(folderId, folders) {
  return folderPath(folderId, getFolderMap(folders)).join('/')
}

/**
 * 勾选子目录导出时，补齐它的祖先目录。
 * - tag 计算必须基于完整目录链，否则会退化成末级目录名；
 * - 扩展字段保留祖先目录，导入时才能还原原有层级。
 */
function foldersWithAncestors(allFolders, selectedIds) {
  const map = new Map(allFolders.map((f) => [String(f.id), f]))
  const result = new Map()
  for (const id of selectedIds) {
    let current = String(id)
    const guard = new Set()
    while (map.has(current) && !guard.has(current)) {
      guard.add(current)
      const folder = map.get(current)
      result.set(String(folder.id), folder)
      current = folder.parentId ? String(folder.parentId) : ''
    }
  }
  return [...result.values()]
}

/** 为某个接口计算 tags 数组（目录链每一级均可作为 tag，末级为完整路径） */
function apiTags(api, folders) {
  const path = folderPath(api.folderId, getFolderMap(folders))
  if (!path.length) return ['根目录']
  const tags = []
  for (let i = 1; i <= path.length; i += 1) tags.push(path.slice(0, i).join('/'))
  return tags
}

/** 从 form/raw body 推断请求体 MIME */
function bodyContentType(api) {
  const mode = api.bodyMode || 'raw'
  if (mode === 'form') return 'application/x-www-form-urlencoded'
  if (mode === 'binary') return 'application/octet-stream'
  const hasJsonHeader = (api.headers || []).some(
    (h) => String(h.key || '').toLowerCase() === 'content-type' && String(h.value || '').includes('json')
  )
  if (api.body && (hasJsonHeader || /^[[{]/.test(String(api.body).trim()))) return 'application/json'
  return 'text/plain'
}

/** 把 form-urlencoded 数据序列化成查询串字符串 */
function formPairsToString(pairs = []) {
  return pairs
    .filter((p) => p && p.key && !p.disabled)
    .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value || '')}`)
    .join('&')
}

/**
 * 导出为 OpenAPI / Swagger 文档
 *
 * @param {object} params
 * @param {Array} params.folders 目录列表
 * @param {Array} params.apis 接口列表
 * @param {string} params.version '3.1' | '3.0' | '2.0'
 * @param {string[]|null} [params.folderIds] 选中的目录 id 集合；null/空 = 全部（含根目录）
 * @param {string} [params.title]
 * @returns {object} OpenAPI 文档对象
 */
export function exportOpenApi({ folders = [], apis = [], version = '3.1', folderIds = null, title = 'AI Cast Hub API' } = {}) {
  const v = ['3.1', '3.0', '2.0'].includes(version) ? version : '3.1'
  const isSwagger2 = v === '2.0'
  const selected = Array.isArray(folderIds) && folderIds.length ? new Set(folderIds.map(String)) : null
  const inScope = (api) => {
    const fid = api.folderId || 'root'
    const included = selected ? selected.has(String(fid)) || selected.has('root') : true
    return included
  }
  // tag 始终基于完整目录链计算，勾选子目录时仍保留 "父/子/..." 完整路径
  const tagFolders = folders
  const scopedFolders = selected
    ? foldersWithAncestors(folders, selected)
    : folders
  const scopedApis = apis.filter(inScope)

  // 收集所有 tag（目录路径）
  const tagSet = new Set()
  for (const api of scopedApis) for (const tag of apiTags(api, tagFolders)) tagSet.add(tag)
  const tags = [...tagSet].sort().map((name) => ({ name }))

  const paths = {}
  for (const api of scopedApis) {
    const method = String(api.method || 'GET').toLowerCase()
    // 规范化路径：保留 query 参数剥离后的 path
    let pathKey = api.url || '/'
    try {
      const u = new URL(pathKey, 'http://localhost')
      pathKey = u.pathname || '/'
    } catch (_) {
      pathKey = String(pathKey).split('?')[0] || '/'
    }
    if (!paths[pathKey]) paths[pathKey] = {}
    if (paths[pathKey][method]) {
      // 同路径同方法冲突时追加序号
      let n = 2
      while (paths[pathKey][`${method}${n}`]) n += 1
      paths[pathKey][`${method}${n}`] = buildOperation(api, tagFolders, isSwagger2)
    } else {
      paths[pathKey][method] = buildOperation(api, tagFolders, isSwagger2)
    }
  }

  const extension = {
    'x-ai-cast-hub': {
      format: 'ai-cast-hub.openapi',
      version: 1,
      folders: scopedFolders.map((f) => ({
        id: f.id,
        name: f.name,
        parentId: f.parentId || null,
        sortOrder: f.sortOrder ?? 0,
      })),
      apis: scopedApis.map((a) => ({
        id: a.id,
        name: a.name,
        method: a.method,
        url: a.url,
        folderId: a.folderId || null,
        timeoutSec: a.timeoutSec ?? 10,
        headers: a.headers || [],
        body: a.body || '',
        bodyMode: a.bodyMode || 'raw',
        queryParams: a.queryParams || [],
        cookies: a.cookies || [],
        formData: a.formData || [],
        binaryName: a.binaryName || '',
        responseExample: a.responseExample || '',
        sortOrder: a.sortOrder ?? 0,
      })),
    },
  }

  if (isSwagger2) {
    return {
      swagger: '2.0',
      info: { title, version: '1.0.0', description: 'Exported from AI Cast Hub' },
      host: 'localhost',
      basePath: '/',
      schemes: ['http', 'https'],
      consumes: ['application/json'],
      produces: ['application/json'],
      tags,
      paths,
      ...extension,
    }
  }
  return {
    openapi: v === '3.1' ? '3.1.0' : '3.0.3',
    info: { title, version: '1.0.0', description: 'Exported from AI Cast Hub' },
    servers: [{ url: 'http://localhost' }],
    tags,
    paths,
    ...extension,
  }
}

/** 构造单个 operation（标准字段 + 人类可读描述 + 扩展保存完整信息） */
function buildOperation(api, folders, isSwagger2) {
  const op = {
    summary: api.name || `${api.method} ${api.url}`,
    description: `AI Cast Hub 接口：${api.name || ''}\n原始 URL：${api.url || ''}`,
    tags: apiTags(api, folders),
    operationId: `op_${String(api.id || '').replace(/[^a-zA-Z0-9]/g, '') || Math.random().toString(36).slice(2)}`,
    parameters: [],
    responses: {
      200: {
        description: 'Successful response',
        ...(api.responseExample
          ? isSwagger2
            ? { examples: { 'application/json': safeParse(api.responseExample) } }
            : { content: { 'application/json': { example: safeParse(api.responseExample) } } }
          : {}),
      },
    },
    // 扩展字段保存完整还原所需信息
    'x-ai-cast-hub-api': {
      id: api.id,
      folderId: api.folderId || null,
      url: api.url,
      name: api.name,
      timeoutSec: api.timeoutSec ?? 10,
      headers: api.headers || [],
      body: api.body || '',
      bodyMode: api.bodyMode || 'raw',
      queryParams: api.queryParams || [],
      cookies: api.cookies || [],
      formData: api.formData || [],
      binaryName: api.binaryName || '',
      responseExample: api.responseExample || '',
      sortOrder: api.sortOrder ?? 0,
    },
  }

  // Query Params → parameters
  for (const p of (api.queryParams || []).filter((x) => x && x.key)) {
    op.parameters.push({
      name: p.key,
      in: 'query',
      required: false,
      description: p.disabled ? '（已禁用）' : '',
      schema: { type: 'string', default: p.value || '' },
      ...(isSwagger2 ? { type: 'string', default: p.value || '' } : {}),
    })
  }
  // Headers → parameters（标准 header 参数）
  for (const h of (api.headers || []).filter((x) => x && x.key)) {
    op.parameters.push({
      name: h.key,
      in: 'header',
      required: false,
      schema: { type: 'string', default: h.value || '' },
      ...(isSwagger2 ? { type: 'string', default: h.value || '' } : {}),
    })
  }
  // Cookies → parameters
  for (const c of (api.cookies || []).filter((x) => x && x.key)) {
    op.parameters.push({
      name: c.key,
      in: 'cookie',
      required: false,
      schema: { type: 'string', default: c.value || '' },
      ...(isSwagger2 ? { type: 'string', default: c.value || '' } : {}),
    })
  }

  // 请求体
  const mode = api.bodyMode || 'raw'
  let bodyValue
  if (mode === 'form') bodyValue = formPairsToString(api.formData)
  else bodyValue = api.body || ''
  if (bodyValue) {
    const contentType = bodyContentType(api)
    if (isSwagger2) {
      op.consumes = [contentType]
      op.parameters.push({
        name: 'body',
        in: 'body',
        required: false,
        schema: { type: contentType.includes('json') ? 'object' : 'string', example: safeParse(bodyValue) },
      })
    } else {
      op.requestBody = {
        required: false,
        content: {
          [contentType]: {
            schema: { type: contentType.includes('json') ? 'object' : 'string' },
            example: safeParse(bodyValue),
          },
        },
      }
    }
  }
  return op
}

/** 尝试把文本解析为 JSON，失败返回原字符串 */
function safeParse(text) {
  if (typeof text !== 'string') return text
  const t = text.trim()
  if (!/^[[{]/.test(t)) return text
  try { return JSON.parse(t) } catch (_) { return text }
}

/**
 * 从 OpenAPI 文档导入，还原目录树与接口
 * @param {object|string} input OpenAPI 文档对象或 JSON 文本
 * @returns {{ok:true, folders:Array, apis:Array}|{ok:false, error:string}}
 */
export function importOpenApi(input) {
  let doc
  if (typeof input === 'string') {
    try { doc = JSON.parse(input) } catch (_) {
      return { ok: false, error: '不是合法的 JSON 文本' }
    }
  } else {
    doc = input
  }
  if (!doc || typeof doc !== 'object') return { ok: false, error: '导入内容为空' }
  if (!doc.openapi && !doc.swagger) return { ok: false, error: '不是 OpenAPI / Swagger 文档' }

  const ext = doc['x-ai-cast-hub']
  // 优先使用无损扩展字段还原
  if (ext && Array.isArray(ext.apis)) {
    const folders = (ext.folders || []).map((f) => ({
      id: f.id,
      name: f.name || '未命名目录',
      parentId: f.parentId || null,
      sortOrder: f.sortOrder ?? 0,
      createdAt: f.createdAt || new Date().toISOString(),
      updatedAt: f.updatedAt || new Date().toISOString(),
    }))
    const apis = ext.apis.map((a) => ({
      id: a.id,
      name: a.name || '未命名接口',
      method: a.method || 'GET',
      url: a.url || '/',
      folderId: a.folderId || null,
      timeoutSec: a.timeoutSec ?? 10,
      headers: a.headers || [],
      body: a.body || '',
      bodyMode: a.bodyMode || 'raw',
      queryParams: a.queryParams || [],
      cookies: a.cookies || [],
      formData: a.formData || [],
      binaryName: a.binaryName || '',
      responseExample: a.responseExample || '',
      sortOrder: a.sortOrder ?? 0,
    }))
    return { ok: true, folders, apis }
  }

  // 兜底：标准 OpenAPI（无扩展字段）→ 从 tags 反推目录
  const folders = []
  const tagToFolder = new Map()
  for (const tag of doc.tags || []) {
    const name = typeof tag === 'string' ? tag : tag.name
    if (!name) continue
    const segments = String(name).split('/').filter(Boolean)
    let parentId = null
    let acc = ''
    for (const seg of segments) {
      acc = acc ? `${acc}/${seg}` : seg
      if (!tagToFolder.has(acc)) {
        const id = `imp_${acc.replace(/[^\w\u4e00-\u9fa5]/g, '_')}`
        tagToFolder.set(acc, id)
        folders.push({ id, name: seg, parentId, sortOrder: folders.length })
      }
      parentId = tagToFolder.get(acc)
    }
  }

  const apis = []
  const paths = doc.paths || {}
  for (const [path, methods] of Object.entries(paths)) {
    for (const [method, op] of Object.entries(methods || {})) {
      if (!['get', 'post', 'put', 'delete', 'patch', 'head', 'options'].includes(method)) continue
      const tags = Array.isArray(op.tags) ? op.tags : []
      const fullTag = tags.length ? tags[tags.length - 1] : ''
      const folderId = fullTag && tagToFolder.has(fullTag) ? tagToFolder.get(fullTag) : null

      const queryParams = []
      const cookies = []
      const headers = []
      let body = ''
      let bodyMode = 'raw'
      for (const p of (op.parameters || [])) {
        if (p.in === 'query') queryParams.push({ key: p.name || '', value: String(p.schema?.default ?? p.default ?? ''), disabled: false })
        else if (p.in === 'cookie') cookies.push({ key: p.name || '', value: String(p.schema?.default ?? p.default ?? ''), disabled: false })
        else if (p.in === 'header') headers.push({ key: p.name || '', value: String(p.schema?.default ?? p.default ?? ''), disabled: false })
        else if (p.in === 'body' && p.schema?.example !== undefined) {
          body = typeof p.schema.example === 'string' ? p.schema.example : JSON.stringify(p.schema.example, null, 2)
        }
      }
      if (op.requestBody?.content) {
        const content = Object.values(op.requestBody.content)[0]
        if (content?.example !== undefined) {
          body = typeof content.example === 'string' ? content.example : JSON.stringify(content.example, null, 2)
        }
      }
      let responseExample = ''
      const resp200 = op.responses?.['200'] || op.responses?.['201'] || Object.values(op.responses || {})[0]
      if (resp200) {
        const ex = resp200.examples
          ? Object.values(resp200.examples)[0]
          : resp200.content && Object.values(resp200.content)[0]?.example
        if (ex !== undefined) responseExample = typeof ex === 'string' ? ex : JSON.stringify(ex, null, 2)
      }

      apis.push({
        id: undefined,
        name: op.summary || `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase(),
        url: path,
        folderId,
        timeoutSec: 10,
        headers,
        body,
        bodyMode,
        queryParams,
        cookies,
        formData: [],
        binaryName: '',
        responseExample,
        sortOrder: apis.length,
      })
    }
  }

  if (!folders.length && !apis.length) return { ok: false, error: '文档中未找到可导入的接口或目录' }
  return { ok: true, folders, apis }
}
