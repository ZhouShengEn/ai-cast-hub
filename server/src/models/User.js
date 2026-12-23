/**
 * 账号模型 —— 用户与登录会话
 *
 * - 用户：{ id, username, passwordHash, passwordEnc, role, createdAt, createdIp }
 *   · passwordHash：scrypt 加盐哈希，用于登录校验；
 *   · passwordEnc：AES-256-GCM 密文（密钥来自 ENCRYPTION_KEY），用于管理员账户列表展示；
 *   · role：'user' | 'admin'，管理员账户固定且唯一，用户名/密码只从
 *     不纳入 Git 的环境变量 ADMIN_USERNAME / ADMIN_PASSWORD 读取；
 *   · createdIp：注册时客户端 IP（历史账号缺失时展示为未记录）。
 * - 会话：{ token, userId, createdAt }，随机 128 位 token，不设过期时间；
 * - 账号与会话属于系统级数据，始终读写全局键值，不参与按用户的数据隔离。
 */

const crypto = require('crypto');
const { dataStore } = require('../config/database');

const KEY_USERS = 'auth.users';
const KEY_SESSIONS = 'auth.sessions';

/** 用户名：3–32 位，中英文、数字、下划线、短横线 */
const USERNAME_RE = /^[\p{L}\p{N}_-]{3,32}$/u;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 72;

function readUsers() {
  const value = dataStore.global.get(KEY_USERS);
  return Array.isArray(value) ? value : [];
}

function writeUsers(list) {
  dataStore.global.set(KEY_USERS, list);
}

function readSessions() {
  const value = dataStore.global.get(KEY_SESSIONS);
  return Array.isArray(value) ? value : [];
}

function writeSessions(list) {
  dataStore.global.set(KEY_SESSIONS, list);
}

/* ---------- 管理员安全配置（环境变量优先；未配置时默认 zhouse） ---------- */

/** 默认管理员用户名：未配置 ADMIN_USERNAME 时，已存在的同名账户自动拥有管理员权限 */
const DEFAULT_ADMIN_USERNAME = 'zhouse';

/** 读取管理员凭据：只从环境变量（.env，已被 .gitignore 忽略）读取 */
function getAdminCredentials() {
  return {
    username: String(process.env.ADMIN_USERNAME || '').trim(),
    password: String(process.env.ADMIN_PASSWORD || ''),
  };
}

/** 生效的管理员用户名：优先 ADMIN_USERNAME，未配置时回退到默认 zhouse */
function getAdminUsername() {
  const { username } = getAdminCredentials();
  return username || DEFAULT_ADMIN_USERNAME;
}

/** 是否为系统保留的管理员用户名（大小写不敏感，防止注册同名/变形账号） */
function isReservedAdminUsername(username) {
  return String(username || '').trim().toLowerCase() === getAdminUsername().toLowerCase();
}

/** 是否管理员账号：落库 role=admin 且用户名为生效的管理员用户名 */
function isAdminUser(user) {
  if (!user || user.role !== 'admin') return false;
  return String(user.username || '') === getAdminUsername();
}

/* ---------- 工具 ---------- */

function normalizeIp(raw) {
  let ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip.slice(0, 64);
}

/** AES-256-GCM 加密明文密码（用于账户列表展示；失败返回空串不影响注册） */
function encryptPassword(password) {
  try {
    const cryptoService = require('../services/cryptoService');
    return cryptoService.encryptApiKey(String(password ?? ''));
  } catch (_) {
    return '';
  }
}

function decryptPassword(encrypted) {
  if (!encrypted || typeof encrypted !== 'string') return '';
  try {
    const cryptoService = require('../services/cryptoService');
    return cryptoService.decryptApiKey(encrypted);
  } catch (_) {
    return '';
  }
}

function publicUser(user) {
  if (!user) return null;
  const admin = isAdminUser(user);
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    createdIp: user.createdIp || '',
    role: admin ? 'admin' : 'user',
    isAdmin: admin,
  };
}

/** 用于管理员账户列表展示的密码明文（管理员来自安全环境变量；普通用户解密已存密文） */
function getDisplayPassword(user) {
  if (!user) return '';
  if (isAdminUser(user)) return getAdminCredentials().password;
  return decryptPassword(user.passwordEnc);
}

/** 校验用户名格式，返回错误文案；合法返回 null */
function validateUsername(username) {
  const name = String(username || '').trim();
  if (!USERNAME_RE.test(name)) return '用户名需为 3–32 位，仅支持中英文、数字、下划线和短横线';
  return null;
}

/** 校验密码长度，返回错误文案；合法返回 null */
function validatePassword(password) {
  const len = String(password || '').length;
  if (len < PASSWORD_MIN || len > PASSWORD_MAX) return `密码长度需为 ${PASSWORD_MIN}–${PASSWORD_MAX} 位`;
  return null;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const digest = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${digest}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, digest] = stored.split(':');
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(digest, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function findByUsername(username) {
  const name = String(username || '').trim();
  return readUsers().find((u) => u.username === name) || null;
}

function findById(id) {
  return readUsers().find((u) => u.id === id) || null;
}

/**
 * 确保固定且唯一的管理员账户存在：
 * - 用户名优先取 ADMIN_USERNAME，未配置时默认 zhouse；
 * - 显式配置 ADMIN_USERNAME + ADMIN_PASSWORD 时自动创建 / 校正密码哈希；
 * - 未配置 ADMIN_PASSWORD 时不创建新账号：若已存在同名账户（如历史 zhouse），
 *   仅提升为管理员并保留原密码，不覆盖登录凭据；
 * - 其它任何 role=admin 的历史账号会被降级为普通用户，保证管理员唯一；
 * - 管理员密码不明文落盘（仅保存 scrypt 哈希；列表展示时从安全配置读取）。
 * @returns {object|null} 管理员用户对象；既无配置也无同名账户时返回 null
 */
function ensureAdmin() {
  const { username: envUsername, password } = getAdminCredentials();
  const username = envUsername || DEFAULT_ADMIN_USERNAME;
  const users = readUsers();
  let changed = false;
  let admin = users.find((u) => u.username === username) || null;
  const now = new Date().toISOString();

  if (!admin) {
    if (!envUsername || !password) {
      // 未显式配置完整管理员凭据且不存在同名账户：不创建账号，避免无密码管理员
      console.warn('[Auth] 未配置 ADMIN_USERNAME / ADMIN_PASSWORD，管理员账户未初始化');
      return null;
    }
    admin = {
      id: crypto.randomUUID(),
      username,
      passwordHash: hashPassword(password),
      role: 'admin',
      createdAt: now,
      createdIp: '系统初始化',
    };
    users.push(admin);
    changed = true;
  } else {
    if (admin.role !== 'admin') {
      admin.role = 'admin';
      changed = true;
    }
    // 只有显式配置了 ADMIN_PASSWORD 才同步密码；默认管理员沿用账户原有密码
    if (password && !verifyPassword(password, admin.passwordHash)) {
      admin.passwordHash = hashPassword(password);
      changed = true;
    }
    // 管理员密码只存在安全环境变量中，不保留可逆密文
    if (Object.prototype.hasOwnProperty.call(admin, 'passwordEnc')) {
      delete admin.passwordEnc;
      changed = true;
    }
    if (!admin.createdIp) {
      admin.createdIp = '系统初始化';
      changed = true;
    }
    if (!admin.createdAt) {
      admin.createdAt = now;
      changed = true;
    }
  }

  // 唯一性兜底：除管理员账号外，任何其它账号都不能保持 admin 角色
  for (const u of users) {
    if (u === admin) continue;
    if (u.role === 'admin') {
      u.role = 'user';
      changed = true;
    }
  }
  if (changed) writeUsers(users);
  return admin;
}

/** 创建普通用户；用户名已存在 / 为保留管理员用户名时返回 { error } */
function create(username, password, meta = {}) {
  const name = String(username || '').trim();
  if (isReservedAdminUsername(name)) {
    return { error: '该用户名为系统管理员保留，不可注册' };
  }
  if (findByUsername(name)) return { error: '该用户名已被注册' };
  const users = readUsers();
  const user = {
    id: crypto.randomUUID(),
    username: name,
    passwordHash: hashPassword(password),
    passwordEnc: encryptPassword(password),
    role: 'user',
    createdAt: new Date().toISOString(),
    createdIp: normalizeIp(meta.ip || meta.createdIp),
  };
  users.push(user);
  writeUsers(users);
  return { user };
}

/** 校验用户名密码，成功返回用户，失败返回 null（成功时补齐历史账号的密码密文） */
function authenticate(username, password, meta = {}) {
  const user = findByUsername(username);
  if (!user) {
    // 用户不存在时也做一次哈希运算，避免通过响应时间探测用户名是否存在
    hashPassword(password, '00000000000000000000000000000000');
    return null;
  }
  if (!verifyPassword(password, user.passwordHash)) return null;
  // 历史账号登录成功时补齐可逆密文，供管理员账户列表展示（管理员自身不明文落盘）
  if (!isAdminUser(user) && !decryptPassword(user.passwordEnc)) {
    try {
      const users = readUsers();
      const target = users.find((u) => u.id === user.id);
      if (target) {
        target.passwordEnc = encryptPassword(password);
        writeUsers(users);
        user.passwordEnc = target.passwordEnc;
      }
    } catch (_) {}
  }
  return user;
}

/** 为用户创建一个永不过期的会话，返回 token */
function createSession(userId) {
  const sessions = readSessions();
  const token = crypto.randomBytes(48).toString('hex');
  sessions.push({ token, userId, createdAt: new Date().toISOString() });
  writeSessions(sessions);
  return token;
}

/** 按 token 查找会话（含对应用户；用户已被删除时返回 null） */
function findSession(token) {
  if (!token || typeof token !== 'string') return null;
  const session = readSessions().find((s) => s.token === token) || null;
  if (!session) return null;
  const user = findById(session.userId);
  if (!user) return null;
  return { session, user };
}

function deleteSession(token) {
  writeSessions(readSessions().filter((s) => s.token !== token));
}

function listUsers() {
  return readUsers().slice();
}

/** 移除普通账号记录并清理其全部登录会话（管理员删除保护由调用方校验） */
function removeAccount(userId) {
  const id = String(userId || '');
  if (!id) return null;
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const [removed] = users.splice(idx, 1);
  writeUsers(users);
  writeSessions(readSessions().filter((s) => s.userId !== id));
  return removed;
}

module.exports = {
  USERNAME_RE,
  validateUsername,
  validatePassword,
  findByUsername,
  findById,
  create,
  authenticate,
  createSession,
  findSession,
  deleteSession,
  publicUser,
  getAdminCredentials,
  DEFAULT_ADMIN_USERNAME,
  getAdminUsername,
  isReservedAdminUsername,
  isAdminUser,
  getDisplayPassword,
  ensureAdmin,
  listUsers,
  removeAccount,
  normalizeIp,
};
