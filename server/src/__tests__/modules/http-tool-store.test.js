/**
 * HTTP 调试工具栏 store 单测
 * 用纯内存 dataStore 隔离，避免污染 server/data/store.json
 */
jest.mock('../../config/database', () => {
  const mem = new Map()
  return {
    dataStore: {
      get: (k) => mem.get(k),
      set: (k, v) => {
        mem.set(k, v)
        return v
      },
      has: (k) => mem.has(k),
      delete: (k) => mem.delete(k),
      all: () => Object.fromEntries(mem),
      flush: () => {},
      _mem: mem,
    },
  }
})

const { dataStore } = require('../../config/database')
const store = require('../../modules/http-tool/store')

beforeEach(() => {
  dataStore._mem.clear()
})

describe('目录基础与根目录保护', () => {
  it('新建 / 列出目录，根目录为虚拟节点不在列表中', () => {
    const { folder } = store.createFolder({ name: '后端接口' })
    expect(folder.parentId).toBe(null)
    expect(folder.id).toBeTruthy()
    const folders = store.listFolders()
    expect(folders).toHaveLength(1)
    expect(folders[0].name).toBe('后端接口')
    expect(folders.some((f) => f.id === 'root' || f.id === null)).toBe(false)
  })

  it('根目录禁止编辑与删除', () => {
    expect(store.updateFolder('root', { name: 'x' }).error).toContain('根目录禁止编辑')
    expect(store.updateFolder(null, { name: 'x' }).error).toContain('根目录禁止编辑')
    expect(store.deleteFolder('root').error).toContain('根目录禁止删除')
    expect(store.deleteFolder(null).error).toContain('根目录禁止删除')
  })

  it('同级同名目录拒绝（忽略大小写）', () => {
    store.createFolder({ name: 'User' })
    const res = store.createFolder({ name: 'user' })
    expect(res.error).toContain('同名')
  })

  it('非法父目录报错', () => {
    const res = store.createFolder({ name: 'A', parentId: 'not-exist' })
    expect(res.error).toContain('父目录不存在')
  })
})

describe('目录删除上移', () => {
  it('删除目录时其下接口与子目录上移到父目录', () => {
    const parent = store.createFolder({ name: '父' }).folder
    const child = store.createFolder({ name: '子', parentId: parent.id }).folder
    const grand = store.createFolder({ name: '孙', parentId: child.id }).folder
    const api = store.saveApi({ url: 'https://a.com/x', folderId: child.id }).api

    const res = store.deleteFolder(child.id)
    expect(res).toEqual({ ok: true, movedApis: 1, movedFolders: 1 })
    expect(store.listFolders().some((f) => f.id === child.id)).toBe(false)
    expect(store.listFolders().find((f) => f.id === grand.id).parentId).toBe(parent.id)
    expect(store.listApis().find((a) => a.id === api.id).folderId).toBe(parent.id)
  })

  it('禁止把目录移动到自身或其子目录', () => {
    const a = store.createFolder({ name: 'A' }).folder
    const b = store.createFolder({ name: 'B', parentId: a.id }).folder
    expect(store.updateFolder(a.id, { parentId: b.id }).error).toContain('不能把目录移动')
  })
})

describe('接口归属、复制与移动', () => {
  it('接口默认归属根目录（folderId=null），非法目录回落根目录', () => {
    const a = store.saveApi({ url: 'https://a.com/1' }).api
    const b = store.saveApi({ url: 'https://a.com/2', folderId: 'ghost' }).api
    expect(a.folderId).toBe(null)
    expect(b.folderId).toBe(null)
  })

  it('保存接口为部分更新：只改名字不丢其它字段', () => {
    const api = store.saveApi({
      name: '原始',
      url: 'https://a.com/login',
      method: 'POST',
      headers: [{ key: 'X-Token', value: '1' }],
      body: '{"a":1}',
    }).api
    const updated = store.saveApi({ name: '改名' }, api.id).api
    expect(updated.name).toBe('改名')
    expect(updated.url).toBe('https://a.com/login')
    expect(updated.method).toBe('POST')
    expect(updated.body).toBe('{"a":1}')
    expect(updated.headers).toEqual([{ key: 'X-Token', value: '1' }])
  })

  it('复制接口到原目录或指定目录', () => {
    const folder = store.createFolder({ name: '目录' }).folder
    const api = store.saveApi({ name: '登录', url: 'https://a.com', folderId: folder.id }).api

    const copy1 = store.copyApi(api.id).api
    expect(copy1.id).not.toBe(api.id)
    expect(copy1.name).toBe('登录 副本')
    expect(copy1.folderId).toBe(folder.id)

    const copy2 = store.copyApi(api.id, { folderId: null, name: '登录-根' }).api
    expect(copy2.name).toBe('登录-根')
    expect(copy2.folderId).toBe(null)
    expect(store.listApis()).toHaveLength(3)
  })

  it('移动接口到指定目录，目标不存在则报错', () => {
    const folder = store.createFolder({ name: '目标' }).folder
    const api = store.saveApi({ url: 'https://a.com' }).api
    const moved = store.moveApi(api.id, { folderId: folder.id }).api
    expect(moved.folderId).toBe(folder.id)
    expect(store.moveApi(api.id, { folderId: 'ghost' }).error).toContain('目标目录不存在')
  })

  it('删除不存在的接口报错', () => {
    expect(store.deleteApi('ghost').error).toContain('接口不存在')
  })
})

describe('一键导入 / 导出', () => {
  it('导出结构包含 format/version/folders/apis，不含请求记录', () => {
    store.createFolder({ name: '目录A' })
    store.saveApi({ url: 'https://a.com/1' })
    const data = store.exportData()
    expect(data.format).toBe('ai-cast-hub.http-tool')
    expect(data.version).toBe(1)
    expect(data.folders).toHaveLength(1)
    expect(data.apis).toHaveLength(1)
    expect(data.records).toBeUndefined()
  })

  it('merge 模式：同名目录复用、重复接口跳过', () => {
    const folder = store.createFolder({ name: '目录A' }).folder
    store.saveApi({ name: '接口1', url: 'https://a.com/1', folderId: folder.id })
    const data = store.exportData()

    const res = store.importData(data, { mode: 'merge' })
    expect(res.ok).toBe(true)
    expect(res.foldersAdded).toBe(0)
    expect(res.apisSkipped).toBe(1)
    expect(store.listFolders()).toHaveLength(1)
    expect(store.listApis()).toHaveLength(1)
  })

  it('replace 模式：清空后重建目录与接口', () => {
    store.createFolder({ name: '目录A' })
    store.saveApi({ name: '接口1', url: 'https://a.com/1' })
    const data = store.exportData()

    const res = store.importData(data, { mode: 'replace' })
    expect(res.foldersAdded).toBe(1)
    expect(res.apisAdded).toBe(1)
    expect(store.listFolders()).toHaveLength(1)
    expect(store.listApis()).toHaveLength(1)
  })

  it('导入映射旧目录 id 到新目录 id', () => {
    const data = {
      folders: [{ id: 'old-folder', name: '导入目录', parentId: null }],
      apis: [{ name: '导入接口', url: 'https://b.com/x', method: 'GET', folderId: 'old-folder' }],
    }
    const res = store.importData(data)
    expect(res.foldersAdded).toBe(1)
    expect(res.apisAdded).toBe(1)
    const folder = store.listFolders()[0]
    expect(store.listApis()[0].folderId).toBe(folder.id)
  })

  it('空内容导入报错', () => {
    expect(store.importData({}).error).toContain('导入内容为空')
  })

  it('导出 / 导入保留 bodyMode、Query、Cookies 与响应示例', () => {
    store.saveApi({
      name: '完整接口',
      url: 'https://a.com/full',
      bodyMode: 'form',
      formData: [{ key: 'a', value: '1', disabled: false }],
      queryParams: [{ key: 'q', value: 'v', disabled: false }],
      cookies: [{ key: 'sid', value: 'x', disabled: false }],
      responseExample: '{"ok":true}',
    })
    const data = store.exportData()
    expect(data.apis[0].bodyMode).toBe('form')
    expect(data.apis[0].queryParams[0].key).toBe('q')
    const res = store.importData(data, { mode: 'replace' })
    expect(res.ok).toBe(true)
    const api = store.listApis()[0]
    expect(api.bodyMode).toBe('form')
    expect(api.cookies[0].key).toBe('sid')
    expect(api.responseExample).toBe('{"ok":true}')
  })
})

describe('拖拽排序', () => {
  it('目录可移动到别的父目录，并阻止移入自身子树', () => {
    const a = store.createFolder({ name: 'A' }).folder
    const b = store.createFolder({ name: 'B' }).folder
    const child = store.createFolder({ name: 'A-Child', parentId: a.id }).folder
    const grand = store.createFolder({ name: 'A-Grand', parentId: child.id }).folder

    const res = store.reorderFolder(grand.id, b.id, null)
    expect(res.error).toBeUndefined()
    expect(store.listFolders().find((f) => f.id === grand.id).parentId).toBe(b.id)
    expect(store.reorderFolder(a.id, child.id, null).error).toContain('不能把目录移动')
  })

  it('接口可跨目录拖动并按指定位置重排', () => {
    const f1 = store.createFolder({ name: 'F1' }).folder
    const f2 = store.createFolder({ name: 'F2' }).folder
    const a1 = store.saveApi({ name: 'a1', url: 'https://a.com/1', folderId: f1.id }).api
    const a2 = store.saveApi({ name: 'a2', url: 'https://a.com/2', folderId: f1.id }).api
    const a3 = store.saveApi({ name: 'a3', url: 'https://a.com/3', folderId: f2.id }).api

    const res = store.reorderApi(a2.id, f2.id, a3.id)
    expect(res.error).toBeUndefined()
    const inF2 = store.listApis()
      .filter((a) => a.folderId === f2.id)
      .sort((x, y) => x.sortOrder - y.sortOrder)
    expect(inF2.map((a) => a.id)).toEqual([a2.id, a3.id])

    expect(store.reorderApi('ghost', f1.id).error).toContain('接口不存在')
    expect(a1.folderId).toBe(f1.id)
  })
})
