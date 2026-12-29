// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  SERVER_UNAVAILABLE_EVENT,
  notifyServerUnavailable,
  hasNotifiedServerUnavailable,
  resetServerUnavailableNotice,
} from '../../composables/useServerUnavailable'

describe('服务端不可用一次性通知', () => {
  beforeEach(() => resetServerUnavailableNotice())

  it('连续多次调用只广播一次事件', () => {
    let count = 0
    const onEvent = () => { count += 1 }
    window.addEventListener(SERVER_UNAVAILABLE_EVENT, onEvent)
    expect(hasNotifiedServerUnavailable()).toBe(false)
    notifyServerUnavailable()
    notifyServerUnavailable()
    notifyServerUnavailable()
    expect(count).toBe(1)
    expect(hasNotifiedServerUnavailable()).toBe(true)
    window.removeEventListener(SERVER_UNAVAILABLE_EVENT, onEvent)
  })

  it('重置后可再次提示（仅用于测试）', () => {
    notifyServerUnavailable()
    expect(hasNotifiedServerUnavailable()).toBe(true)
    resetServerUnavailableNotice()
    expect(hasNotifiedServerUnavailable()).toBe(false)
  })
})
