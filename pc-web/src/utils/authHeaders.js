/**
 * 原生请求（fetch / XMLHttpRequest）的认证头
 *
 * axios 实例会在拦截器里自动附加这些头；上传、下载、SSE 等走原生请求的接口
 * 需要手动调用这里的方法，否则已登录用户会被服务端当作「仅设备身份」处理。
 */

/** 登录 token 的本地存储键（与 stores/auth.js 保持一致） */
const TOKEN_KEY = 'aicast:token'

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}

/** 设备身份头（投屏、消息等公开接口沿用） */
export function deviceHeaders() {
  return {
    'X-Device-UUID': localStorage.getItem('deviceUuid') || '',
    'X-Transfer-Key': localStorage.getItem('transferKey') || '',
  }
}

/** 设备身份 + 登录凭证；extra 中的同名头会覆盖默认值 */
export function authHeaders(extra = {}) {
  const token = getAuthToken()
  return {
    ...deviceHeaders(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

/**
 * 接口返回 401 且请求携带了登录凭证：说明登录已失效，
 * 通知全局清理登录态并回到登录页（与 api/client.js 的处理一致）。
 */
export function noteAuthFailure(response) {
  if (response && response.status === 401 && getAuthToken()) {
    window.dispatchEvent(new CustomEvent('aicast:auth-expired'))
  }
}
