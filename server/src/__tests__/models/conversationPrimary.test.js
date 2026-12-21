/**
 * 主对话唯一性：创建约束、并发/历史重复修复
 */
const mockState = { namespaces: {}, owner: null, userScope: true, KEY: 'chat.conversations' }

jest.mock('../../config/database', () => {
  const bucketOf = () => {
    const s = mockState
    const key = s.owner || '__global'
    if (!s.namespaces[key]) s.namespaces[key] = {}
    return s.namespaces[key]
  }
  return {
    dataStore: {
      get(key) { return bucketOf()[key] },
      set(key, value) { bucketOf()[key] = value; return value },
      owners: () => Object.keys(mockState.namespaces).filter((k) => k !== '__global'),
    },
    isUserScope: () => mockState.userScope,
    runAsOwner: (owner, fn) => {
      const prev = mockState.owner
      mockState.owner = owner
      try { return fn() } finally { mockState.owner = prev }
    },
    currentOwner: () => mockState.owner,
    encodeOwner: (o) => String(o).replace(/:/g, '-'),
  }
})

const db = require('../../config/database')
const ConversationModel = require('../../models/Conversation')
const KEY = 'chat.conversations'

function seed(list, owner = null) {
  mockState.owner = owner
  mockState.namespaces[owner || '__global'] = { [KEY]: JSON.parse(JSON.stringify(list)) }
  mockState.owner = null
}
function read(owner = null) {
  return mockState.namespaces[owner || '__global']?.[KEY] || []
}

describe('主对话唯一性（用户命名空间）', () => {
  beforeEach(() => {
    for (const k of Object.keys(mockState.namespaces)) delete mockState.namespaces[k]
    mockState.owner = null
    mockState.userScope = true
  })

  it('继承多设备历史数据出现多条主对话时，仅保留最早一条并重命名其余', async () => {
    seed([
      { id: 1, device_id: 'devA', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z', updated_at: '2025-02-01T00:00:00.000Z' },
      { id: 2, device_id: 'devB', title: '主对话', is_primary: true, created_at: '2025-01-02T00:00:00.000Z', updated_at: '2025-03-01T00:00:00.000Z' },
      { id: 3, device_id: 'devC', title: '主对话', is_primary: true, created_at: '2025-01-03T00:00:00.000Z', updated_at: '2025-04-01T00:00:00.000Z' },
      { id: 4, device_id: 'devA', title: '普通对话', is_primary: false, created_at: '2025-01-04T00:00:00.000Z', updated_at: '2025-01-04T00:00:00.000Z' },
      { id: 5, device_id: 'devB', title: '主对话', is_primary: false, created_at: '2025-01-05T00:00:00.000Z', updated_at: '2025-01-05T00:00:00.000Z' },
    ])
    const primary = await ConversationModel.ensurePrimary('devA', 'openai:gpt-6.3')
    const all = read()
    const primaries = all.filter((c) => c.is_primary === true)
    expect(primaries).toHaveLength(1)
    expect(primary.id).toBe(1)
    expect(all.find((c) => c.id === 1).title).toBe('主对话')
    expect(all.find((c) => c.id === 4).title).toBe('普通对话')
    const renamed = all.filter((c) => [2, 3, 5].includes(c.id)).map((c) => c.title)
    expect(renamed.every((t) => t !== '主对话' && t.startsWith('历史对话'))).toBe(true)
    expect(new Set(renamed).size).toBe(3)
  })

  it('重复调用 ensurePrimary 与并发调用都只存在一条主对话', async () => {
    seed([{ id: 10, device_id: 'devX', title: '普通对话', is_primary: false }])
    const [a, b, c] = await Promise.all([
      ConversationModel.ensurePrimary('devX'),
      ConversationModel.ensurePrimary('devX'),
      ConversationModel.ensurePrimary('devX'),
    ])
    expect(a.id).toBe(b.id)
    expect(b.id).toBe(c.id)
    await ConversationModel.ensurePrimary('devX')
    const all = read()
    expect(all.filter((x) => x.is_primary === true)).toHaveLength(1)
    expect(all).toHaveLength(2)
  })

  it('已存在主对话时禁止再次 create(isPrimary=true)', async () => {
    seed([])
    const primary = await ConversationModel.ensurePrimary('devY')
    expect(primary.is_primary).toBe(true)
    await expect(
      ConversationModel.create('devY', 'openai', 'gpt', '主对话', {}, true)
    ).rejects.toThrow('仅允许一个主对话')
    const normal = await ConversationModel.create('devY', 'openai', 'gpt', '普通')
    expect(normal.is_primary).toBe(false)
    expect(read().filter((c) => c.is_primary === true)).toHaveLength(1)
  })

  it('repairPrimary 幂等且不改动正常数据', async () => {
    seed([{ id: 1, device_id: 'd', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' }])
    const first = ConversationModel.repairPrimary(null)
    expect(first.changed).toBe(false)
    expect(first.primary.id).toBe(1)
    expect(read()[0].is_primary).toBe(true)
  })

  it('启动修复 repairAllPrimary 覆盖多个用户命名空间且设备旧数据按 device_id 分组', async () => {
    mockState.namespaces['u:user-a'] = {
      [KEY]: [
        { id: 1, device_id: 'a1', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' },
        { id: 2, device_id: 'a2', title: '主对话', is_primary: true, created_at: '2025-01-02T00:00:00.000Z' },
      ],
    }
    mockState.namespaces['u:user-b'] = {
      [KEY]: [
        { id: 5, device_id: 'b1', title: '我的主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' },
      ],
    }
    mockState.namespaces['d:dev-z'] = {
      [KEY]: [
        { id: 8, device_id: 'dev-z', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' },
        { id: 9, device_id: 'dev-z', title: '主对话', is_primary: true, created_at: '2025-01-02T00:00:00.000Z' },
      ],
    }
    mockState.namespaces.__global = {
      [KEY]: [
        { id: 11, device_id: 'g1', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' },
        { id: 12, device_id: 'g2', title: '主对话', is_primary: true, created_at: '2025-01-02T00:00:00.000Z' },
      ],
    }
    const result = ConversationModel.repairAllPrimary()
    expect(result.demoted).toBe(2)
    const a = mockState.namespaces['u:user-a'][KEY]
    expect(a.filter((c) => c.is_primary === true)).toHaveLength(1)
    expect(a.find((c) => c.id === 1).is_primary).toBe(true)
    expect(a.find((c) => c.id === 2).title).not.toBe('主对话')
    expect(mockState.namespaces['u:user-b'][KEY][0].title).toBe('我的主对话')
    expect(mockState.namespaces['u:user-b'][KEY][0].is_primary).toBe(true)
    expect(mockState.namespaces['d:dev-z'][KEY].filter((c) => c.is_primary === true)).toHaveLength(1)
    const g = mockState.namespaces.__global[KEY]
    expect(g.filter((c) => c.is_primary === true).map((c) => c.id)).toEqual([11, 12])
  })
})

describe('主对话唯一性（设备命名空间隔离）', () => {
  beforeEach(() => {
    for (const k of Object.keys(mockState.namespaces)) delete mockState.namespaces[k]
    mockState.owner = null
    mockState.userScope = false
  })

  it('设备 A 修复不影响设备 B 的主对话', async () => {
    seed([
      { id: 1, device_id: 'devA', title: '主对话', is_primary: true, created_at: '2025-01-01T00:00:00.000Z' },
      { id: 2, device_id: 'devA', title: '主对话', is_primary: true, created_at: '2025-01-02T00:00:00.000Z' },
      { id: 3, device_id: 'devB', title: '主对话', is_primary: true, created_at: '2025-01-03T00:00:00.000Z' },
    ])
    const result = ConversationModel.repairPrimary('devA')
    expect(result.demoted).toBe(1)
    const all = read()
    expect(all.filter((c) => c.is_primary === true).map((c) => c.id)).toEqual([1, 3])
    expect(all.find((c) => c.id === 2).title).not.toBe('主对话')
  })
})
