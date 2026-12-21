import client from './client'

/**
 * 平台管理员 API（仅管理员可访问）
 * 账户列表 / 删除普通账户
 */
export default {
  /** @returns {Promise<{list: Array, total: number}>} */
  listAccounts() {
    return client.get('/admin/accounts')
  },
  /** 删除普通账号（后端会拒绝管理员，并彻底清理其数据） */
  deleteAccount(id) {
    return client.delete(`/admin/accounts/${encodeURIComponent(id)}`)
  },
}
