/**
 * 管理员账户列表与删除清理服务
 */
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
process.env.ADMIN_USERNAME = 'qa_admin'
process.env.ADMIN_PASSWORD = 'qa_admin_secret'

const mockDbState = { global: {}, ns: {}, owner: null }
const mockMagnetCleanup = jest.fn(async () => ({ tasks: 1, dirs: 1 }))
const mockChatCleanup = jest.fn(() => true)
const mockArchiveCleanup = jest.fn(() => true)

jest.mock('../../config/database', () => {
  const readBucket = () => {
    const s = mockDbState
    if (!s.owner) return s.global
    return s.ns[s.owner] || {}
  }
  const writeBucket = () => {
    const s = mockDbState
    if (!s.owner) return s.global
    if (!s.ns[s.owner]) s.ns[s.owner] = {}
    return s.ns[s.owner]
  }
  return {
    dataStore: {
      get: (k) => readBucket()[k],
      set: (k, v) => { writeBucket()[k] = v; return v },
      global: {
        get: (k) => mockDbState.global[k],
        set: (k, v) => { mockDbState.global[k] = v; return v },
        delete: (k) => { delete mockDbState.global[k] },
      },
      flush: jest.fn(),
    },
    currentOwner: () => mockDbState.owner,
    runAsOwner: (owner, fn) => {
      const prev = mockDbState.owner
      mockDbState.owner = owner
      try { return fn() } finally { mockDbState.owner = prev }
    },
    encodeOwner: (o) => String(o).replace(/:/g, '-'),
    removeOwnerNamespace: (owner) => {
      if (!mockDbState.ns[owner]) return false
      delete mockDbState.ns[owner]
      return true
    },
    isUserScope: () => false,
  }
})
jest.mock('../../modules/magnet-tool/manager', () => ({ cleanupOwnerData: mockMagnetCleanup }))
jest.mock('../../modules/chat-attachments/store', () => ({ cleanupOwnerFiles: mockChatCleanup }))
jest.mock('../../modules/message-archive/store', () => ({ cleanupOwnerFiles: mockArchiveCleanup }))

const UserModel = require('../../models/User')
const db = require('../../config/database')
const accountAdmin = require('../../services/accountAdmin')

describe('accountAdmin 账户列表与删除', () => {
  let admin
  let normal
  let another

  beforeEach(() => {
    mockDbState.global = {}
    mockDbState.ns = {}
    mockDbState.owner = null
    mockMagnetCleanup.mockClear()
    mockChatCleanup.mockClear()
    mockArchiveCleanup.mockClear()
    process.env.ADMIN_USERNAME = 'qa_admin'
    process.env.ADMIN_PASSWORD = 'qa_admin_secret'
    admin = UserModel.ensureAdmin()
    normal = UserModel.create('normal_a', 'PassA_123', { ip: '10.0.0.11' }).user
    another = UserModel.create('normal_b', 'PassB_456', { ip: '10.0.0.12' }).user

    // 给 normal_a 写入各模块数据
    mockDbState.ns[`u:${normal.id}`] = {
      'chat.conversations': [{ id: 1, title: '主对话' }],
      'chat.messages': [{ id: 1, content: 'hello' }],
      'messageArchive.conversations': [{ id: 1, title: '归档' }],
      'messageArchive.messages': [{ id: 1, content: 'msg' }],
      'messageArchive.files': [{ id: 'f1', file_name: 'a.txt', size: 10 }],
      'httpTool.records': [{ id: 'r1', url: 'http://x', responseBody: 'abc' }],
      'markdownTool.files': [{ id: 'd1', title: 'doc', content: '# hello' }],
      'magnetTool.history': [{ id: 'torrenttask1', infoHash: 'aaaa', status: 'done' }],
    }
    UserModel.createSession(normal.id)
  })

  test('listAccounts 返回管理员与普通账号的用户名/密码/创建时间/IP/磁盘占用，管理员置顶', async () => {
    const list = await accountAdmin.listAccounts()
    expect(list).toHaveLength(3)
    expect(list[0].username).toBe('qa_admin')
    expect(list[0].isAdmin).toBe(true)
    expect(list[0].canDelete).toBe(false)
    expect(list[0].password).toBe('qa_admin_secret')
    const a = list.find((x) => x.username === 'normal_a')
    expect(a.password).toBe('PassA_123')
    expect(a.createdIp).toBe('10.0.0.11')
    expect(a.createdAt).toBeTruthy()
    expect(a.isAdmin).toBe(false)
    expect(a.canDelete).toBe(true)
    expect(a.diskUsage.chat).toBeGreaterThan(0)
    expect(a.diskUsage.messageArchive).toBeGreaterThan(0)
    expect(a.diskUsage.httpTool).toBeGreaterThan(0)
    expect(a.diskUsage.markdownTool).toBeGreaterThan(0)
    expect(a.diskUsage.magnetTool).toBeGreaterThan(0)
    expect(a.diskUsage.total).toBe(
      a.diskUsage.chat + a.diskUsage.messageArchive + a.diskUsage.httpTool + a.diskUsage.markdownTool + a.diskUsage.magnetTool,
    )
    const b = list.find((x) => x.username === 'normal_b')
    expect(b.diskUsage.total).toBe(0)
  })

  test('删除普通账号：调用全部清理、移除命名空间/会话/账户，并返回释放空间', async () => {
    const before = await accountAdmin.listAccounts()
    const beforeTotal = before.find((x) => x.username === 'normal_a').diskUsage.total
    const result = await accountAdmin.deleteAccount(normal.id)
    expect(result.ok).toBe(true)
    expect(result.freedBytes).toBe(beforeTotal)
    expect(result.deleted).toEqual({ id: normal.id, username: 'normal_a' })
    expect(mockMagnetCleanup).toHaveBeenCalledWith(`u:${normal.id}`)
    expect(mockChatCleanup).toHaveBeenCalledWith(`u:${normal.id}`)
    expect(mockArchiveCleanup).toHaveBeenCalledWith(`u:${normal.id}`)
    expect(mockDbState.ns[`u:${normal.id}`]).toBeUndefined()
    expect(UserModel.findById(normal.id)).toBeNull()
    expect((mockDbState.global['auth.sessions'] || []).some((s) => s.userId === normal.id)).toBe(false)
    expect(UserModel.findById(another.id)).toBeTruthy()
    expect(mockDbState.ns).not.toHaveProperty(`u:${another.id}`)
    const after = await accountAdmin.listAccounts()
    expect(after.map((x) => x.username)).toEqual(['qa_admin', 'normal_b'])
  })

  test('唯一管理员不可删除，返回 403 且数据保留', async () => {
    mockDbState.ns[`u:${admin.id}`] = { 'markdownTool.files': [{ id: 'ad', content: 'admin doc' }] }
    const result = await accountAdmin.deleteAccount(admin.id)
    expect(result.ok).toBe(false)
    expect(result.status).toBe(403)
    expect(result.message).toContain('管理员')
    expect(UserModel.findById(admin.id)).toBeTruthy()
    expect(mockMagnetCleanup).not.toHaveBeenCalled()
    expect(mockDbState.ns[`u:${admin.id}`]).toBeTruthy()
  })

  test('删除不存在账户返回 404', async () => {
    const result = await accountAdmin.deleteAccount('not-exist-id')
    expect(result.ok).toBe(false)
    expect(result.status).toBe(404)
  })
})
