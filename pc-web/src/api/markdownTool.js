import client from './client'

/** Markdown 在线工具 API：文件 / 目录 / 排序持久化 */
export default {
  async listFiles() {
    return client.get('/markdown-tool/files')
  },
  async getFile(id) {
    return client.get(`/markdown-tool/files/${encodeURIComponent(id)}`)
  },
  async createFile({ title, content = '', folderId = null }) {
    return client.post('/markdown-tool/files', { title, content, folderId })
  },
  async saveFile(id, { title, content, folderId }) {
    const payload = { title, content }
    if (typeof folderId !== 'undefined') payload.folderId = folderId
    return client.put(`/markdown-tool/files/${encodeURIComponent(id)}`, payload)
  },
  async moveFile(id, folderId) {
    return client.put(`/markdown-tool/files/${encodeURIComponent(id)}`, { folderId: folderId || null })
  },
  async deleteFile(id) {
    return client.delete(`/markdown-tool/files/${encodeURIComponent(id)}`)
  },

  async listFolders() {
    return client.get('/markdown-tool/folders')
  },
  async createFolder({ name, parentId = null }) {
    return client.post('/markdown-tool/folders', { name, parentId })
  },
  async updateFolder(id, { name, parentId }) {
    return client.put(`/markdown-tool/folders/${encodeURIComponent(id)}`, { name, parentId })
  },
  async deleteFolder(id) {
    return client.delete(`/markdown-tool/folders/${encodeURIComponent(id)}`)
  },

  async reorder(kind, ids) {
    return client.post('/markdown-tool/reorder', { kind, ids })
  },
  /** 目录/文档同层混排：entries = [{ kind, id, sortOrder }] */
  async reorderMixed(entries) {
    return client.post('/markdown-tool/reorder', { entries })
  },
}
