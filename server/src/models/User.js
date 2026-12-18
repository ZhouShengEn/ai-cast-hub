/**
 * 账号模型 —— 用户与登录会话
 *
 * - 用户：{ id, username, passwordHash, createdAt }，密码使用 scrypt 加盐哈希，服务端不保存明文；
 * - 会话：{ token, userId, createdAt }，随机 128 位 token，**不设过期时间**（登录状态由浏览器持久保存）；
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

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, username: user.username, createdAt: user.createdAt };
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

/** 创建用户；用户名已存在时返回 { error } */
function create(username, password) {
  const name = String(username || '').trim();
  if (findByUsername(name)) return { error: '该用户名已被注册' };
  const users = readUsers();
  const user = {
    id: crypto.randomUUID(),
    username: name,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeUsers(users);
  return { user };
}

/** 校验用户名密码，成功返回用户，失败返回 null */
function authenticate(username, password) {
  const user = findByUsername(username);
  if (!user) {
    // 用户不存在时也做一次哈希运算，避免通过响应时间探测用户名是否存在
    hashPassword(password, '00000000000000000000000000000000');
    return null;
  }
  return verifyPassword(password, user.passwordHash) ? user : null;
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
};
