// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import client from '../../api/client'

describe('axios 客户端：适配器包装与响应解包', () => {
  it('GET 去重包装保留可调用的适配器函数（axios 1.x defaults.adapter 为名称数组）', () => {
    expect(typeof client.defaults.adapter).toBe('function')
    // 包装不改响应解包语义
    const unwrap = client.interceptors.response.handlers[0].fulfilled
    expect(unwrap({ data: { code: 0, data: { ok: 1 } } })).toEqual({ ok: 1 })
    expect(() => unwrap({ data: { code: 500, message: 'boom' } })).toThrow('boom')
  })
})
