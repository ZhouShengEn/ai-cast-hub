import client from './client'

/**
 * HTTP 接口调试工具 — 服务端 API
 *
 * 数据全部存服务端（server/data/store.json），全局共享一份，
 * 换设备/换浏览器登录后读到的都是同一份接口列表与请求记录。
 */
export default {
  // ---- 接口列表 ----
  /** @returns {Promise<{list: Array}>} */
  async listApis() {
    return client.get('/http-tool/apis')
  },
  async createApi(payload) {
    return client.post('/http-tool/apis', payload)
  },
  /** 部分更新：未传的字段沿用原值（因此重命名只需传 name） */
  async updateApi(id, payload) {
    return client.put(`/http-tool/apis/${id}`, payload)
  },
  async deleteApi(id) {
    return client.delete(`/http-tool/apis/${id}`)
  },
  async copyApi(id, payload = {}) {
    return client.post(`/http-tool/apis/${id}/copy`, payload)
  },
  async moveApi(id, folderId) {
    return client.post(`/http-tool/apis/${id}/move`, { folderId })
  },
  /** 拖拽排序接口：移动到 folderId，插到 beforeId 之前（可为 null） */
  async reorderApi(id, folderId, beforeId = null) {
    return client.post(`/http-tool/apis/${id}/reorder`, { folderId, beforeId })
  },

  // ---- 目录 ----
  /** @returns {Promise<{list: Array}>} 扁平目录列表（根目录为虚拟节点，不在此列表） */
  async listFolders() {
    return client.get('/http-tool/folders')
  },
  async createFolder(payload) {
    return client.post('/http-tool/folders', payload)
  },
  /** 编辑目录：{ name?, parentId? }（根目录禁止编辑） */
  async updateFolder(id, payload) {
    return client.put(`/http-tool/folders/${id}`, payload)
  },
  async deleteFolder(id) {
    return client.delete(`/http-tool/folders/${id}`)
  },
  /** 拖拽排序目录：移动到 parentId 下，插到 beforeId 之前（均可为 null） */
  async reorderFolder(id, parentId, beforeId = null) {
    return client.post(`/http-tool/folders/${id}/reorder`, { parentId, beforeId })
  },

  // ---- 导入 / 导出 ----
  async exportAll() {
    return client.get('/http-tool/export')
  },
  async importAll(payload, mode = 'merge') {
    return client.post(`/http-tool/import?mode=${encodeURIComponent(mode)}`, payload)
  },

  // ---- 请求记录 ----
  /** @returns {Promise<{list: Array}>} 已按时间倒序（摘要，不含请求/响应体） */
  async listRecords() {
    return client.get('/http-tool/records')
  },
  /** 获取单条记录详情（含 body / responseBody） */
  async getRecord(id) {
    return client.get(`/http-tool/records/${id}`)
  },
  async createRecord(payload) {
    return client.post('/http-tool/records', payload)
  },
  async deleteRecord(id) {
    return client.delete(`/http-tool/records/${id}`)
  },
  async clearRecords() {
    return client.delete('/http-tool/records')
  },
}
