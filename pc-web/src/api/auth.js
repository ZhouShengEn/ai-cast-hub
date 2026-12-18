import client from './client'

/**
 * 账号 API — 登录 / 注册 / 当前用户 / 退出登录
 */
export default {
  async login(username, password) {
    return client.post('/auth/login', { username, password })
  },

  async register(username, password) {
    return client.post('/auth/register', { username, password })
  },

  async me() {
    return client.get('/auth/me')
  },

  async logout() {
    return client.post('/auth/logout')
  },
}
