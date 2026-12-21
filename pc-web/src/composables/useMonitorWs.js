/**
 * 服务器监控模块 — WebSocket 客户端
 * 独立连接 /ws/monitor（与原有设备 WS 完全解耦）。
 * 支持自动重连、心跳、消息分发（按 type 注册回调）。
 */
import { ref } from 'vue'

const connectionState = ref('disconnected') // connecting | connected | disconnected | reconnecting
const listeners = new Map()
let ws = null
let reconnectTimer = null
let reconnectDelay = 1000
let heartbeatTimer = null
let closedByUser = false
const MAX_DELAY = 30000

function emit(type, msg) {
  const arr = listeners.get(type) || []
  arr.forEach((fn) => fn(msg))
  const wild = listeners.get('*') || []
  wild.forEach((fn) => fn(msg))
}

export function useMonitorWs() {
  function connect() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
    const deviceUuid = localStorage.getItem('deviceUuid')
    const transferKey = localStorage.getItem('transferKey')
    // 服务监控需要登录：未登录时不建立连接（登录后刷新页面即可连上）
    const token = localStorage.getItem('aicast:token')
    if (!deviceUuid || !transferKey || !token) {
      console.warn('[MonitorWS] 未登录或缺少设备凭证，暂不连接')
      return
    }
    // 服务监控仅管理员可用：本地明确是普通账号时不发起 WS 连接（后端同样会拒绝非管理员）
    try {
      const cachedUser = JSON.parse(localStorage.getItem('aicast:user') || 'null')
      if (cachedUser && cachedUser.isAdmin === false) return
    } catch (_) {}
    closedByUser = false
    connectionState.value = 'connecting'
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${proto}//${window.location.host}/ws/monitor?deviceUuid=${encodeURIComponent(deviceUuid)}&transferKey=${encodeURIComponent(transferKey)}&token=${encodeURIComponent(token)}`
    ws = new WebSocket(url)

    ws.onopen = () => {
      connectionState.value = 'connected'
      reconnectDelay = 1000
      startHeartbeat()
      emit('open', {})
    }
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        emit(msg.type, msg.payload)
      } catch (_) {}
    }
    ws.onclose = (ev) => {
      connectionState.value = 'disconnected'
      stopHeartbeat()
      // 4001 = 登录已失效；4003 = 非管理员被拒绝，不再重连
      if (ev && (ev.code === 4001 || ev.code === 4003)) closedByUser = true
      if (!closedByUser) scheduleReconnect()
    }
    ws.onerror = () => { /* close 会随后触发 */ }
  }

  function startHeartbeat() {
    stopHeartbeat()
    heartbeatTimer = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }))
    }, 30000)
  }
  function stopHeartbeat() {
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null }
  }

  function scheduleReconnect() {
    if (closedByUser) return
    connectionState.value = 'reconnecting'
    // 防重复：始终只保留一个重连定时器
    if (reconnectTimer) clearTimeout(reconnectTimer)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      reconnectDelay = Math.min(reconnectDelay * 2, MAX_DELAY)
      connect()
    }, reconnectDelay)
  }

  function disconnect() {
    closedByUser = true
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
    stopHeartbeat()
    if (ws) {
      try {
        ws.onopen = null
        ws.onmessage = null
        ws.onclose = null
        ws.onerror = null
        ws.close()
      } catch (_) {}
      ws = null
    }
    connectionState.value = 'disconnected'
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj))
  }

  function onMessage(type, cb) {
    if (!listeners.has(type)) listeners.set(type, [])
    listeners.get(type).push(cb)
    return () => {
      const arr = listeners.get(type)
      if (arr) { const i = arr.indexOf(cb); if (i >= 0) arr.splice(i, 1) }
    }
  }
  function offMessage(type, cb) {
    const arr = listeners.get(type)
    if (arr) { const i = arr.indexOf(cb); if (i >= 0) arr.splice(i, 1) }
  }

  return { connect, disconnect, send, onMessage, offMessage, connectionState }
}
