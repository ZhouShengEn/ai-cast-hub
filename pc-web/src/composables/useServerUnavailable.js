/**
 * 服务端不可用全局通知（单次触发）。
 *
 * 无论用户处于哪个页面，只要请求无法抵达服务端（网络层失败或网关 502/503/504），
 * 就只广播一次事件，由根组件展示一次主题化的炫酷告警；页面刷新前不再重复打扰。
 */
export const SERVER_UNAVAILABLE_EVENT = 'aicast:server-unavailable'

let notified = false

export function hasNotifiedServerUnavailable() {
  return notified
}

export function notifyServerUnavailable() {
  if (notified || typeof window === 'undefined') return
  notified = true
  try {
    window.dispatchEvent(new CustomEvent(SERVER_UNAVAILABLE_EVENT))
  } catch (_) {}
}

/** 仅供测试重置单次触发状态 */
export function resetServerUnavailableNotice() {
  notified = false
}
