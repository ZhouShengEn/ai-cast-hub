/**
 * ApiKey 持久化模型单测（dataStore 内存隔离）
 */
jest.mock('../../config/database', () => {
  const mem = new Map()
  return {
    dataStore: {
      get: (k) => mem.get(k),
      set: (k, v) => {
        mem.set(k, v)
        return v
      },
      has: (k) => mem.has(k),
      delete: (k) => mem.delete(k),
      all: () => Object.fromEntries(mem),
      flush: () => {},
      _mem: mem,
    },
  }
})

const { dataStore } = require('../../config/database')
const ApiKey = require('../../models/ApiKey')

beforeEach(async () => {
  dataStore._mem.clear()
})

describe('ApiKey 按 provider 唯一存储', () => {
  it('新增 Key 并可读回', async () => {
    const rec = await ApiKey.save('openai', 'enc-abc', '我的Key')
    expect(rec.provider).toBe('openai')
    expect(rec.encrypted_key).toBe('enc-abc')
    expect(rec.key_label).toBe('我的Key')
    expect(rec.id).toBeGreaterThanOrEqual(1)

    const found = await ApiKey.findByProvider('openai')
    expect(found.encrypted_key).toBe('enc-abc')
  })

  it('同一 provider 支持多条 Key：首条自动生效，后续为备用', async () => {
    const first = await ApiKey.save('deepseek', 'key-1', '主 Key')
    const second = await ApiKey.save('deepseek', 'key-2', '备用 Key')
    expect(first.id).not.toBe(second.id)
    expect(first.is_active).toBe(true)
    expect(second.is_active).toBe(false)
    expect(await ApiKey.listByProvider('deepseek')).toHaveLength(2)
    expect((await ApiKey.findActiveByProvider('deepseek')).encrypted_key).toBe('key-1')
  })

  it('setActive 切换生效 Key，删除生效 Key 自动顶替', async () => {
    const first = await ApiKey.save('openai', 'k1', 'A')
    const second = await ApiKey.save('openai', 'k2', 'B')
    await ApiKey.setActive(second.id)
    expect((await ApiKey.findActiveByProvider('openai')).id).toBe(second.id)
    const removed = await ApiKey.deleteById(second.id)
    expect(removed.replacement.id).toBe(first.id)
    expect((await ApiKey.findActiveByProvider('openai')).id).toBe(first.id)
  })

  it('不同 provider 各自独立存储', async () => {
    await ApiKey.save('openai', 'a')
    await ApiKey.save('claude', 'b')
    const all = await ApiKey.listAll()
    expect(all).toHaveLength(2)
    expect(all.map((r) => r.provider).sort()).toEqual(['claude', 'openai'])
  })

  it('按 id 删除', async () => {
    const rec = await ApiKey.save('gemini', 'x')
    const removed = await ApiKey.deleteById(rec.id)
    expect(removed.provider).toBe('gemini')
    expect(await ApiKey.findByProvider('gemini')).toBe(null)
    expect(await ApiKey.deleteById(9999)).toBe(null)
  })

  it('clearAll 清空全部', async () => {
    await ApiKey.save('qwen', 'x')
    await ApiKey.save('glm', 'y')
    await ApiKey.clearAll()
    expect(await ApiKey.listAll()).toEqual([])
  })

  it('重启式恢复：同一 dataStore 实例内 key 持久存在', async () => {
    await ApiKey.save('ernie', 'persist-key')
    // 模拟重新读取：readAll 每次都从 dataStore 取
    const found = await ApiKey.findByProvider('ernie')
    expect(found.encrypted_key).toBe('persist-key')
  })

  it('保存时记录脱敏标识，多条 Key 各自保留', async () => {
    await ApiKey.save('deepseek', 'sk-1234567890abcdef', '主 Key', 'sk-1****cdef')
    let rec = await ApiKey.findByProvider('deepseek')
    expect(rec.key_hint).toBe('sk-1****cdef')
    const second = await ApiKey.save('deepseek', 'sk-zzzzzzzzzzzzzzzz', '新 Key', 'sk-z****zzzz')
    expect(second.key_hint).toBe('sk-z****zzzz')
    expect(second.key_label).toBe('新 Key')
    expect(second.is_active).toBe(false)
    expect((await ApiKey.findByProvider('deepseek')).key_hint).toBe('sk-1****cdef')
    await ApiKey.setActive(second.id)
    rec = await ApiKey.findByProvider('deepseek')
    expect(rec.key_hint).toBe('sk-z****zzzz')
    expect(rec.is_active).toBe(true)
  })

  it('updateLabel 修改备注并持久化，未知 id 返回 null', async () => {
    const rec = await ApiKey.save('openai', 'sk-label', '旧备注')
    const updated = await ApiKey.updateLabel(rec.id, '  主力账号  ')
    expect(updated.key_label).toBe('主力账号')
    const list = await ApiKey.listByProvider('openai')
    expect(list[0].key_label).toBe('主力账号')
    // 超出长度截断到 60 字
    await ApiKey.updateLabel(rec.id, 'a'.repeat(80))
    expect((await ApiKey.listByProvider('openai'))[0].key_label).toHaveLength(60)
    expect(await ApiKey.updateLabel(99999, 'x')).toBe(null)
  })
})
