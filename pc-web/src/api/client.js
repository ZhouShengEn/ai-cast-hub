import axios from 'axios'
import { notifyServerUnavailable } from '../composables/useServerUnavailable'

/**
 * Axios 实例 — 自动认证 + 响应解包
 *
 * 基础路径: /api/v1
 * 自动注入请求头: X-Device-UUID, X-Transfer-Key, Authorization (登录 token)
 * 统一响应处理: code===0 解包 data, code!==0 抛出错误
 */
const client = axios.create({
  baseURL: '/api/v1',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

/**
 * 并发相同 GET 请求去重（仅合并进行中的同 URL/参数请求，不做响应缓存）：
 * 避免多组件同帧挂载或快速交互时对同一接口发出重复请求；返回原始 response，
 * 各调用方仍各自走一遍响应拦截器，错误与解包行为完全一致。
 */
const inflightGets = new Map()
const DEDUPE_WINDOW_MS = 400
// axios 1.x 的 defaults.adapter 是适配器名称数组，必须用 getAdapter 解析成真实函数后再包装
let baseAdapter = null
try { baseAdapter = axios.getAdapter(client.defaults.adapter) } catch (_) { baseAdapter = null }
if (typeof baseAdapter === 'function') {
  client.defaults.adapter = (config) => {
    const method = String(config.method || 'get').toLowerCase()
    if (method !== 'get' || config.signal || config.cancelToken) return baseAdapter(config)
    const key = `${config.baseURL || ''}|${config.url || ''}|${JSON.stringify(config.params || {})}|${config.headers?.Authorization || ''}`
    const hit = inflightGets.get(key)
    if (hit && Date.now() - hit.at < DEDUPE_WINDOW_MS) return hit.promise
    const promise = Promise.resolve(baseAdapter(config)).finally(() => {
      if (inflightGets.get(key)?.promise === promise) inflightGets.delete(key)
    })
    inflightGets.set(key, { at: Date.now(), promise })
    return promise
  }
}

/** 请求拦截器：自动附加设备认证信息 */
client.interceptors.request.use((config) => {
  const deviceUuid = localStorage.getItem('deviceUuid')
  const transferKey = localStorage.getItem('transferKey')
  if (deviceUuid) {
    config.headers['X-Device-UUID'] = deviceUuid
  }
  if (transferKey) {
    config.headers['X-Transfer-Key'] = transferKey
  }
  // 已登录时携带会话 token（受保护接口据此识别用户并隔离数据）
  const token = localStorage.getItem('aicast:token')
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`
  }
  return config
})

/** 响应拦截器：统一解包 data，code !== 0 时抛出错误 */
client.interceptors.response.use(
  (response) => {
    const body = response.data
    // 标准 REST 响应: { code, data, message }
    if (body && typeof body.code !== 'undefined') {
      if (body.code === 0) {
        return body.data
      }
      const err = new Error(body.message || '请求失败')
      err.code = body.code
      err.data = body.data
      throw err
    }
    // 非标准响应直接返回
    return body
  },
  (error) => {
    // 网络错误或服务端错误统一处理
    const message = error.response?.data?.message || error.message || '网络请求失败'
    const err = new Error(message)
    err.status = error.response?.status
    err.originalError = error
    // 服务端不可用（请求根本没拿到响应，或网关 502/503/504）：只通知一次，避免每个失败接口重复弹窗
    const isProxyProbe = /\/http-tool(\/|$)/.test(String(error.config?.url || ''))
    if (!error.response || (!isProxyProbe && [502, 503, 504].includes(err.status))) {
      notifyServerUnavailable()
    }
    // 已登录状态下收到 401：登录已失效（会话被注销等），通知全局清理登录态并回到登录页
    // 登录/注册接口自身的 401 只代表账号或密码错误，不触发全局退出
    const requestUrl = String(error.config?.url || '')
    const isAuthEndpoint = /\/auth\/(login|register)(\?|$)/.test(requestUrl)
    if (err.status === 401 && error.config?.headers?.Authorization && !isAuthEndpoint) {
      window.dispatchEvent(new CustomEvent('aicast:auth-expired'))
    }
    throw err
  }
)

export default client
