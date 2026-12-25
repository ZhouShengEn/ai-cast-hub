import { defineStore } from 'pinia'
import authApi from '../api/auth'
import { markLoginHintPending, clearLoginHint } from '../composables/useDarkroom'

/** 登录 token 与用户信息的本地存储键：写入 localStorage，浏览器关闭后仍保留（永不过期） */
export const TOKEN_KEY = 'aicast:token'
const USER_KEY = 'aicast:user'

function readUser() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && parsed.username ? parsed : null
  } catch (_) {
    return null
  }
}

/**
 * 登录状态 Store
 *
 * 登录状态保存在浏览器 localStorage 中，服务端会话不设过期时间，
 * 因此关闭浏览器 / 重启电脑后仍保持登录，直到用户主动退出或会话被注销。
 */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: readUser(),
    loading: false,
    error: '',
  }),

  getters: {
    isLoggedIn: (state) => !!state.token,
    /** 是否平台唯一管理员（以后端返回的 isAdmin 为准） */
    isAdmin: (state) => state.user?.isAdmin === true,
    /** 显示名：用户名首字符（头像占位用） */
    initial: (state) => (state.user?.username || '?').slice(0, 1).toUpperCase(),
  },

  actions: {
    setSession(token, user) {
      this.token = token
      this.user = user
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(USER_KEY, JSON.stringify(user))
    },

    /** 刷新当前登录用户信息（获取最新 isAdmin / 角色，兼容旧缓存缺少字段的情况） */
    async refreshUser() {
      if (!this.token) return null
      const data = await authApi.me()
      const user = data?.user || data
      if (user && user.username) {
        this.user = user
        try { localStorage.setItem(USER_KEY, JSON.stringify(user)) } catch (_) {}
      }
      return this.user
    },

    /** 仅清理本地登录态（不发请求） */
    clearSession() {
      this.token = ''
      this.user = null
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      clearLoginHint()
    },

    async login(username, password) {
      this.loading = true
      this.error = ''
      try {
        const data = await authApi.login(username.trim(), password)
        this.setSession(data.token, data.user)
        // 每次登录成功：标记待展示一次主题按钮引导（会话级，刷新不重复）
        markLoginHintPending()
        return data.user
      } catch (err) {
        this.error = err.message || '登录失败'
        throw err
      } finally {
        this.loading = false
      }
    },

    async register(username, password) {
      this.loading = true
      this.error = ''
      try {
        const data = await authApi.register(username.trim(), password)
        this.setSession(data.token, data.user)
        markLoginHintPending()
        return data.user
      } catch (err) {
        this.error = err.message || '注册失败'
        throw err
      } finally {
        this.loading = false
      }
    },

    /**
     * 退出登录：注销服务端会话并清理本地登录态。
     * 随后整页跳转，确保各页面缓存的用户数据全部释放。
     */
    async logout(currentPath = '/') {
      try {
        if (this.token) await authApi.logout()
      } catch (_) {
        /* 网络异常也要退出本地登录态 */
      }
      this.clearSession()
      // 整页重新加载当前地址：公开页面照常显示，需登录的页面会被路由守卫带到登录页
      window.location.assign(currentPath)
    },
  },
})
