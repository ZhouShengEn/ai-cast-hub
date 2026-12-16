import { describe, expect, it } from 'vitest'
import {
  convertDatesToTimestamps,
  convertTimestampsToDates,
  formatLocalDateTime,
  parseLocalDateTime,
} from '../../utils/timestamp'

describe('formatLocalDateTime', () => {
  it('格式化带毫秒与不带毫秒的本地时间', () => {
    const date = new Date(2026, 11, 16, 15, 27, 46, 790)
    expect(formatLocalDateTime(date, true)).toBe('2026-12-16 15:27:46.790')
    expect(formatLocalDateTime(date, false)).toBe('2026-12-16 15:27:46')
  })

  it('非法日期返回空字符串', () => {
    expect(formatLocalDateTime(new Date('invalid'), true)).toBe('')
  })
})

describe('parseLocalDateTime', () => {
  it('支持多种合法格式', () => {
    expect(parseLocalDateTime('2026-12-16 15:27:46.790').ok).toBe(true)
    expect(parseLocalDateTime('2026-12-16 15:27:46').date.getMilliseconds()).toBe(0)
    expect(parseLocalDateTime('2026/12/16 15:27').date.getSeconds()).toBe(0)
    expect(parseLocalDateTime('2026-12-16').date.getHours()).toBe(0)
  })

  it('拒绝不存在的日期与时间', () => {
    expect(parseLocalDateTime('2026-02-30 10:00:00').ok).toBe(false)
    expect(parseLocalDateTime('2026-12-16 25:00:00').ok).toBe(false)
    expect(parseLocalDateTime('abc').ok).toBe(false)
    expect(parseLocalDateTime('').ok).toBe(false)
  })
})

describe('时间戳 ↔ 当地时间互转', () => {
  it('毫秒时间戳转当地时间', () => {
    const date = new Date(2026, 11, 16, 15, 27, 46, 790)
    const res = convertTimestampsToDates(String(date.getTime()), 'ms')
    expect(res.ok).toBe(true)
    expect(res.text).toBe('2026-12-16 15:27:46.790')
    expect(res.count).toBe(1)
  })

  it('秒时间戳转当地时间不带毫秒', () => {
    const date = new Date(2026, 11, 16, 15, 27, 46, 0)
    const seconds = Math.floor(date.getTime() / 1000)
    const res = convertTimestampsToDates(String(seconds), 's')
    expect(res.ok).toBe(true)
    expect(res.text).toBe('2026-12-16 15:27:46')
  })

  it('支持批量转换', () => {
    const d1 = new Date(2026, 11, 16, 15, 27, 46, 790)
    const d2 = new Date(2026, 0, 1, 0, 0, 0, 5)
    const res = convertTimestampsToDates(`${d1.getTime()}, ${d2.getTime()}`, 'ms')
    expect(res.ok).toBe(true)
    expect(res.count).toBe(2)
    expect(res.text.split('\n')).toEqual([formatLocalDateTime(d1, true), formatLocalDateTime(d2, true)])
  })

  it('无效时间戳给出明确错误且不返回结果', () => {
    const res = convertTimestampsToDates('abc, 123, 1797406066790', 'ms')
    expect(res.ok).toBe(false)
    expect(res.error).toContain('无效的毫秒时间戳')
    expect(res.error).toContain('abc')
    expect(res.text).toBeUndefined()
  })

  it('空输入给出提示', () => {
    expect(convertTimestampsToDates('  ', 'ms').error).toContain('请输入')
  })

  it('当地时间转毫秒 / 秒时间戳', () => {
    const date = new Date(2026, 11, 16, 15, 27, 46, 790)
    const msRes = convertDatesToTimestamps('2026-12-16 15:27:46.790', 'ms')
    expect(msRes.ok).toBe(true)
    expect(msRes.text).toBe(String(date.getTime()))
    const sRes = convertDatesToTimestamps('2026-12-16 15:27:46.790', 's')
    expect(sRes.ok).toBe(true)
    expect(sRes.text).toBe(String(Math.floor(date.getTime() / 1000)))
  })

  it('往返转换一致', () => {
    const input = '2026-12-16 15:27:46.790'
    const ts = convertDatesToTimestamps(input, 'ms')
    const back = convertTimestampsToDates(ts.text, 'ms')
    expect(back.ok).toBe(true)
    expect(back.text).toBe(input)
  })

  it('批量日期转换与无效日期报错', () => {
    const okRes = convertDatesToTimestamps('2026-12-16 15:27:46\n2026-12-17 08:00:00', 's')
    expect(okRes.ok).toBe(true)
    expect(okRes.count).toBe(2)
    const badRes = convertDatesToTimestamps('2026-12-16 15:27:46\n2026-02-30 10:00:00', 'ms')
    expect(badRes.ok).toBe(false)
    expect(badRes.error).toContain('无效的当地时间')
    expect(badRes.error).toContain('2026-02-30')
  })
})
