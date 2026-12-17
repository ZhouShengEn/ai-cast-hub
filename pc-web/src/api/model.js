import client from './client'

/**
 * 模型 API — 模型列表、API Key 管理
 */
export default {
  /** 获取可用 AI 模型列表 */
  async getModels() {
    return client.get('/model/list')
  },

  /** 获取模型目录版本（用于判断是否需要静默刷新） */
  async getCatalogVersion() {
    return client.get('/model/catalog-version')
  },

  /** 添加 API Key */
  async addApiKey(provider, apiKey, label = '') {
    return client.post('/model/apikey', { provider, apiKey, label })
  },

  /** 获取已配置的 API Key 列表 */
  async getApiKeys() {
    return client.get('/model/apikeys')
  },

  /** 删除 API Key */
  async deleteApiKey(id) {
    return client.delete(`/model/apikey/${id}`)
  },

  /** 切换某厂商当前生效的 Key */
  async activateApiKey(id) {
    return client.put(`/model/apikey/${id}/activate`)
  },

  /** 修改 API Key 备注 */
  async updateApiKeyLabel(id, label) {
    return client.put(`/model/apikey/${id}`, { label })
  },
}
