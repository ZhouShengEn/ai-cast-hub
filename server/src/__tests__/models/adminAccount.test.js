/**
 * 固定管理员账户 / 普通账户密码记录 / 注册保留名 / 管理员权限中间件
 */
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
process.env.ADMIN_USERNAME = 'qa_admin'
process.env.ADMIN_PASSWORD = 'qa_admin_secret'

const mockState = { global: {} }

jest.mock('../../config/database', () => ({
  dataStore: {
    global: {
      get: (k) => mockState.global[k],
      set: (k, v) => { mockState.global[k] = v; return v },
      delete: (k) => { delete mockState.global[k] },
      keys: () => Object.keys(mockState.global),
    },
  },
  runAsOwner: (owner, fn) => fn(),
  isUserScope: () => false,
}))

const UserModel = require('../../models/User')
const requireAdmin = require('../../middleware/requireAdmin')

function getUsers() { return mockState.global['auth.users'] || [] }
function setUsers(list) { mockState.global['auth.users'] = list }
function getSessions() { return mockState.global['auth.sessions'] || [] }

function callMiddleware(req) {
  let result = null
  const res = {
    status(code) { result = { ...(result || {}), status: code }; return this },
    json(body) { result = { ...(result || {}), body }; return this },
  }
  let nextCalled = false
  requireAdmin(req, res, () => { nextCalled = true })
  return { result, nextCalled, req }
}

describe('管理员账户（安全配置读取 + 固定唯一）', () => {
  beforeEach(() => {
    mockState.global = {}
    process.env.ADMIN_USERNAME = 'qa_admin'
    process.env.ADMIN_PASSWORD = 'qa_admin_secret'
  })

  test('ensureAdmin 从环境变量创建唯一管理员，重复调用幂等', () => {
    const a1 = UserModel.ensureAdmin()
    const a2 = UserModel.ensureAdmin()
    expect(a1).toBeTruthy()
    expect(a2.id).toBe(a1.id)
    expect(getUsers()).toHaveLength(1)
    expect(UserModel.isAdminUser(a1)).toBe(true)
    expect(UserModel.publicUser(a1)).toMatchObject({ username: 'qa_admin', role: 'admin', isAdmin: true })
    expect(a1.createdIp).toBe('系统初始化')
    expect(a1.passwordEnc).toBeUndefined()
    // 密码用于登录校验成功，且展示密码来自环境变量（不是硬编码）
    expect(UserModel.authenticate('qa_admin', 'qa_admin_secret')).toBeTruthy()
    expect(UserModel.authenticate('qa_admin', 'wrong_pass')).toBeNull()
    expect(UserModel.getDisplayPassword(a1)).toBe('qa_admin_secret')
  })

  test('已有同名账号被同步为管理员，其它 role=admin 历史账号被降级', () => {
    setUsers([
      { id: 'legacy-admin-1', username: 'qa_admin', passwordHash: 'old:hash', role: 'user', createdAt: '2024-01-01T00:00:00.000Z' },
      { id: 'other-admin', username: 'other', passwordHash: 'x:y', role: 'admin', createdAt: '2024-02-02T00:00:00.000Z' },
    ])
    const admin = UserModel.ensureAdmin()
    const users = getUsers()
    expect(admin.username).toBe('qa_admin')
    expect(admin.role).toBe('admin')
    expect(admin.id).toBe('legacy-admin-1')
    expect(admin.createdAt).toBe('2024-01-01T00:00:00.000Z')
    expect(admin.createdIp).toBe('系统初始化')
    expect(admin.passwordEnc).toBeUndefined()
    expect(users.filter((u) => UserModel.isAdminUser(u))).toHaveLength(1)
    expect(users.find((u) => u.username === 'other').role).toBe('user')
    // 同名旧账号的旧密码失效，环境变量密码生效
    expect(UserModel.authenticate('qa_admin', 'old_password')).toBeNull()
    expect(UserModel.authenticate('qa_admin', 'qa_admin_secret')).toBeTruthy()
  })

  test('未配置管理员环境变量时不创建管理员', () => {
    process.env.ADMIN_USERNAME = ''
    process.env.ADMIN_PASSWORD = ''
    expect(UserModel.ensureAdmin()).toBeNull()
    expect(getUsers()).toHaveLength(0)
  })

  test('禁止注册保留的管理员用户名（大小写不敏感），普通账号 role 恒为 user', () => {
    const attempts = ['qa_admin', 'QA_ADMIN']
    for (const name of attempts) {
      const r = UserModel.create(name, 'password1', { ip: '1.2.3.4' })
      expect(r.error).toBeTruthy()
      expect(r.user).toBeUndefined()
    }
    const ok = UserModel.create('normal_user', 'normal_pass_1', { ip: '::ffff:1.2.3.4' })
    expect(ok.user).toBeTruthy()
    expect(ok.user.role).toBe('user')
    expect(UserModel.isAdminUser(ok.user)).toBe(false)
    expect(ok.user.createdIp).toBe('1.2.3.4')
    expect(UserModel.publicUser(ok.user)).toMatchObject({ role: 'user', isAdmin: false })
  })

  test('普通账号保存可逆密码密文供列表展示；历史账号登录后自动补齐', () => {
    const { user } = UserModel.create('pwd_user', 'MyPass_123', { ip: '10.0.0.8' })
    expect(user.passwordEnc).toBeTruthy()
    expect(user.passwordEnc).not.toContain('MyPass_123')
    expect(UserModel.getDisplayPassword(user)).toBe('MyPass_123')

    // 模拟升级前历史账号（无 passwordEnc）
    setUsers([{ id: 'legacy-1', username: 'legacy_user', passwordHash: user.passwordHash, role: 'user', createdAt: '2024-01-01T00:00:00.000Z' }])
    expect(UserModel.getDisplayPassword(getUsers()[0])).toBe('')
    const authed = UserModel.authenticate('legacy_user', 'MyPass_123', { ip: '10.0.0.9' })
    expect(authed).toBeTruthy()
    expect(UserModel.getDisplayPassword(getUsers()[0])).toBe('MyPass_123')
    // 历史账号创建 IP 无法追溯，不伪造为登录 IP
    expect(getUsers()[0].createdIp).toBeFalsy()
  })

  test('removeAccount 同时清理该用户全部会话', () => {
    const { user } = UserModel.create('del_user', 'Passw0rd!', { ip: '127.0.0.1' })
    const { user: other } = UserModel.create('keep_user', 'Passw0rd!', { ip: '127.0.0.1' })
    const t1 = UserModel.createSession(user.id)
    const t2 = UserModel.createSession(other.id)
    expect(UserModel.findSession(t1)).toBeTruthy()
    expect(getSessions()).toHaveLength(2)
    const removed = UserModel.removeAccount(user.id)
    expect(removed.username).toBe('del_user')
    expect(UserModel.findById(user.id)).toBeNull()
    expect(UserModel.findSession(t1)).toBeNull()
    expect(UserModel.findSession(t2)).toBeTruthy()
    expect(getSessions().map((s) => s.token)).toEqual([t2])
  })

  test('未配置管理员环境变量时，已存在的 zhouse 账户默认升级为唯一管理员并保留原密码', () => {
    process.env.ADMIN_USERNAME = ''
    process.env.ADMIN_PASSWORD = ''
    const { user: seed } = UserModel.create('seed_user', 'ZhousePass_1', { ip: '1.2.3.4' })
    setUsers([
      {
        id: 'zhouse-id',
        username: 'zhouse',
        passwordHash: seed.passwordHash,
        passwordEnc: seed.passwordEnc,
        role: 'user',
        createdAt: '2024-05-01T00:00:00.000Z',
      },
      { id: 'legacy-admin', username: 'legacy_admin', passwordHash: seed.passwordHash, role: 'admin', createdAt: '2024-06-01T00:00:00.000Z' },
    ])
    const admin = UserModel.ensureAdmin()
    expect(admin).toBeTruthy()
    expect(admin.id).toBe('zhouse-id')
    expect(admin.role).toBe('admin')
    expect(admin.passwordEnc).toBeUndefined()
    expect(UserModel.isAdminUser(admin)).toBe(true)
    expect(UserModel.publicUser(admin)).toMatchObject({ username: 'zhouse', role: 'admin', isAdmin: true })
    // 原有登录密码保持不变
    expect(UserModel.authenticate('zhouse', 'ZhousePass_1')).toBeTruthy()
    expect(UserModel.authenticate('zhouse', 'wrong_pass')).toBeNull()
    const users = getUsers()
    expect(users.find((u) => u.username === 'legacy_admin').role).toBe('user')
    expect(users.filter((u) => UserModel.isAdminUser(u))).toHaveLength(1)
    // 默认管理员用户名不可被重复注册；重复调用 ensureAdmin 幂等
    expect(UserModel.create('zhouse', 'Another_123', { ip: '1.2.3.5' }).error).toBeTruthy()
    const again = UserModel.ensureAdmin()
    expect(again.id).toBe('zhouse-id')
    expect(getUsers()).toHaveLength(2)
  })

  test('未配置管理员环境变量且不存在同名账户时不会凭空创建管理员', () => {
    process.env.ADMIN_USERNAME = ''
    process.env.ADMIN_PASSWORD = ''
    const { user } = UserModel.create('only_normal', 'Passw0rd!', { ip: '1.2.3.4' })
    expect(UserModel.ensureAdmin()).toBeNull()
    expect(getUsers()).toHaveLength(1)
    expect(getUsers()[0].role).toBe('user')
    expect(UserModel.isAdminUser(user)).toBe(false)
  })
})

describe('requireAdmin 平台管理员中间件', () => {
  beforeEach(() => {
    mockState.global = {}
    process.env.ADMIN_USERNAME = 'qa_admin'
    process.env.ADMIN_PASSWORD = 'qa_admin_secret'
  })

  test('管理员通过并标记 isAdmin；普通用户与设备身份被 403 拒绝', () => {
    const admin = UserModel.ensureAdmin()
    const ok = callMiddleware({ user: admin })
    expect(ok.nextCalled).toBe(true)
    expect(ok.req.isAdmin).toBe(true)

    const { user: normal } = UserModel.create('normal_mw', 'Passw0rd!', { ip: '127.0.0.1' })
    const denied = callMiddleware({ user: normal, isAdmin: false })
    expect(denied.nextCalled).toBe(false)
    expect(denied.result.status).toBe(403)
    expect(denied.result.body.message).toContain('管理员')

    const noUser = callMiddleware({})
    expect(noUser.nextCalled).toBe(false)
    expect(noUser.result.status).toBe(403)
  })
})
