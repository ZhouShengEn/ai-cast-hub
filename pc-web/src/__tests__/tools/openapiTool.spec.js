import { describe, expect, it } from 'vitest'
import { exportOpenApi, folderPathToTag, importOpenApi } from '../../utils/openapiTool'

const sampleFolders = [
  { id: 'f1', name: 'T3', parentId: null, sortOrder: 0 },
  { id: 'f2', name: '接口测试', parentId: 'f1', sortOrder: 0 },
]
const sampleApis = [
  {
    id: 'a1',
    name: '登录',
    method: 'POST',
    url: '/api/login',
    folderId: 'f2',
    timeoutSec: 15,
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    body: '{"user":"admin"}',
    bodyMode: 'raw',
    queryParams: [{ key: 'page', value: '1', disabled: false }],
    cookies: [{ key: 'sid', value: 'abc', disabled: false }],
    formData: [],
    binaryName: '',
    responseExample: '{"token":"xxx"}',
    sortOrder: 0,
  },
  {
    id: 'a2',
    name: '健康检查',
    method: 'GET',
    url: '/api/v1/health',
    folderId: null,
    headers: [],
    body: '',
    bodyMode: 'raw',
    queryParams: [],
    cookies: [],
    responseExample: '',
    sortOrder: 0,
  },
]

describe('folderPathToTag 目录路径映射', () => {
  it('多级目录用 / 连接', () => {
    expect(folderPathToTag('f2', sampleFolders)).toBe('T3/接口测试')
  })
  it('根目录返回空串', () => {
    expect(folderPathToTag(null, sampleFolders)).toBe('')
  })
})

describe('exportOpenApi 导出', () => {
  it('默认导出 OpenAPI 3.1', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis })
    expect(doc.openapi).toBe('3.1.0')
    expect(doc.paths['/api/login'].post).toBeTruthy()
    expect(doc.tags.some((t) => t.name === 'T3/接口测试')).toBe(true)
  })

  it('支持 OpenAPI 3.0 与 Swagger 2.0', () => {
    expect(exportOpenApi({ folders: sampleFolders, apis: sampleApis, version: '3.0' }).openapi).toBe('3.0.3')
    const sw = exportOpenApi({ folders: sampleFolders, apis: sampleApis, version: '2.0' })
    expect(sw.swagger).toBe('2.0')
    expect(sw.paths['/api/login'].post.parameters.some((p) => p.in === 'body')).toBe(true)
  })

  it('接口 tags 包含完整目录路径', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis })
    expect(doc.paths['/api/login'].post.tags).toContain('T3/接口测试')
  })

  it('勾选目录导出：只导出选中目录下的接口', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis, folderIds: ['f2'] })
    expect(doc.paths['/api/login']).toBeTruthy()
    expect(doc.paths['/api/v1/health']).toBeUndefined()
  })

  it('勾选子目录导出时 tags 保留完整祖先路径，扩展字段补齐祖先目录', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis, folderIds: ['f2'] })
    expect(doc.paths['/api/login'].post.tags).toContain('T3/接口测试')
    expect(doc.tags.map((t) => t.name)).toContain('T3/接口测试')
    const extFolders = doc['x-ai-cast-hub'].folders
    expect(extFolders.some((f) => f.id === 'f1')).toBe(true)
    const restored = importOpenApi(doc)
    expect(restored.ok).toBe(true)
    expect(restored.folders.find((f) => f.id === 'f2').parentId).toBe('f1')
  })

  it('扩展字段保存完整信息', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis })
    expect(doc['x-ai-cast-hub'].apis).toHaveLength(2)
    expect(doc['x-ai-cast-hub'].apis[0].queryParams[0].key).toBe('page')
  })
})

describe('importOpenApi 导入无损还原', () => {
  it('导出后再导入完整还原目录与接口', () => {
    const doc = exportOpenApi({ folders: sampleFolders, apis: sampleApis })
    const result = importOpenApi(JSON.stringify(doc))
    expect(result.ok).toBe(true)
    expect(result.folders).toHaveLength(2)
    expect(result.folders[1].name).toBe('接口测试')
    expect(result.folders[1].parentId).toBe('f1')
    expect(result.apis).toHaveLength(2)
    const login = result.apis.find((a) => a.name === '登录')
    expect(login.bodyMode).toBe('raw')
    expect(login.queryParams[0].value).toBe('1')
    expect(login.cookies[0].key).toBe('sid')
    expect(login.responseExample).toBe('{"token":"xxx"}')
  })

  it('标准 OpenAPI（无扩展字段）从 tags 反推目录', () => {
    const doc = {
      openapi: '3.0.3',
      info: { title: 't', version: '1' },
      tags: [{ name: 'T3/接口测试' }],
      paths: {
        '/x': {
          get: {
            tags: ['T3/接口测试'],
            summary: 'X',
            parameters: [{ name: 'q', in: 'query', schema: { default: 'v' } }],
            responses: { 200: { description: 'ok' } },
          },
        },
      },
    }
    const result = importOpenApi(doc)
    expect(result.ok).toBe(true)
    expect(result.folders.some((f) => f.name === 'T3')).toBe(true)
    expect(result.apis[0].queryParams[0].key).toBe('q')
  })

  it('非法输入返回错误', () => {
    expect(importOpenApi('not json').ok).toBe(false)
    expect(importOpenApi({}).ok).toBe(false)
  })
})
