// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authHeaders, deviceHeaders, getAuthToken, noteAuthFailure } from '../../utils/authHeaders'

describe('原生请求的认证头', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('未登录时只带设备身份头', () => {
    localStorage.setItem('deviceUuid', 'dev-1')
    localStorage.setItem('transferKey', 'key-1')
    expect(deviceHeaders()).toEqual({ 'X-Device-UUID': 'dev-1', 'X-Transfer-Key': 'key-1' })
    expect(authHeaders()).toEqual({ 'X-Device-UUID': 'dev-1', 'X-Transfer-Key': 'key-1' })
  })

  it('已登录时附带 Authorization: Bearer <token>', () => {
    localStorage.setItem('aicast:token', 'tok-123')
    expect(getAuthToken()).toBe('tok-123')
    expect(authHeaders({ 'Content-Type': 'application/json' })).toEqual({
      'X-Device-UUID': '',
      'X-Transfer-Key': '',
      Authorization: 'Bearer tok-123',
      'Content-Type': 'application/json',
    })
  })

  it('已登录且接口返回 401 时通知全局登录失效；未登录或其它状态码不通知', () => {
    const spy = vi.fn()
    window.addEventListener('aicast:auth-expired', spy)

    noteAuthFailure({ status: 401 })
    expect(spy).not.toHaveBeenCalled()

    localStorage.setItem('aicast:token', 'tok-123')
    noteAuthFailure({ status: 404 })
    expect(spy).not.toHaveBeenCalled()

    noteAuthFailure({ status: 401 })
    expect(spy).toHaveBeenCalledTimes(1)
    window.removeEventListener('aicast:auth-expired', spy)
  })
})
