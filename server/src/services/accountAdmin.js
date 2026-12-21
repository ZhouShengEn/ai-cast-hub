/**
 * 管理员账户管理服务
 *
 * - 账户列表：用户名 / 密码 / 创建时间 / 创建时客户端 IP / 各模块磁盘占用
 * - 删除普通账号：排除唯一管理员，并彻底清理该账号的 dataStore 命名空间与磁盘文件
 *
 * 数据归属沿用现有体系：账号数据位于 dataStore 的 `u:<userId>` 命名空间；
 * 需要落盘文件的模块（对话附件、消息留存、磁力下载）按 owner 放到独立目录或任务目录。
 */

const fs = require('fs');
const path = require('path');
const db = require('../config/database');
const { dataStore, runAsOwner, encodeOwner } = db;
const { ownerDirFor } = require('../utils/ownerPaths');
const UserModel = require('../models/User');
const chatAttachmentsStore = require('../modules/chat-attachments/store');
const messageArchiveStore = require('../modules/message-archive/store');
const magnetManager = require('../modules/magnet-tool/manager');

const DATA_ROOT = path.join(__dirname, '..', '..', 'data');
const CHAT_FILES_BASE = path.join(DATA_ROOT, 'chat-attachments');
const ARCHIVE_FILES_BASE = path.join(DATA_ROOT, 'message-archive');
const MAGNET_DOWNLOAD_ROOT = path.join(DATA_ROOT, 'magnet-tool', 'downloads');

/** 各业务模块在 dataStore 中对应的键（用于统计账号磁盘占用） */
const MODULE_KEYS = {
  chat: ['chat.conversations', 'chat.messages', 'chat.attachments', 'ai.apiKeys', 'ai.tokenUsage'],
  messageArchive: ['messageArchive.conversations', 'messageArchive.messages', 'messageArchive.files'],
  httpTool: ['httpTool.apis', 'httpTool.folders', 'httpTool.records'],
  markdownTool: ['markdownTool.files', 'markdownTool.folders'],
  magnetTool: ['magnetTool.history'],
}

const SAFE_DIR_NAME = /^[a-zA-Z0-9_-]{1,128}$/

/** JSON 序列化后的字节数（近似写入 store.json 的占用） */
function serializedBytes(value) {
  if (value === undefined || value === null) return 0
  try {
    return Buffer.byteLength(JSON.stringify(value) || '', 'utf8')
  } catch (_) {
    return 0
  }
}

/** 统计目录（含子目录）占用字节数；跳过符号链接避免环 */
function dirSize(dir) {
  if (!dir) return 0
  let total = 0
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch (_) {
    return 0
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    try {
      const st = fs.lstatSync(full)
      if (st.isSymbolicLink()) continue
      if (st.isDirectory()) total += dirSize(full)
      else if (st.isFile()) total += st.size
    } catch (_) {
      /* 文件已被并发删除时忽略 */
    }
  }
  return total
}

/** 某归属命名空间内指定键的 JSON 占用 */
function namespaceBytes(owner, keys) {
  return runAsOwner(owner, () => keys.reduce((sum, key) => sum + serializedBytes(dataStore.get(key)), 0))
}

/** 某归属历史记录对应的磁力下载目录占用（共用目录按该账号历史引用计入） */
function magnetFilesBytes(owner) {
  const records = runAsOwner(owner, () => {
    const value = dataStore.get('magnetTool.history')
    return Array.isArray(value) ? value : []
  })
  const root = path.resolve(MAGNET_DOWNLOAD_ROOT)
  const seen = new Set()
  let total = 0
  for (const rec of records) {
    if (!rec) continue
    const dirName = SAFE_DIR_NAME.test(String(rec.dir || '')) ? String(rec.dir) : String(rec.id || '')
    if (!dirName || !SAFE_DIR_NAME.test(dirName)) continue
    const full = path.resolve(root, dirName)
    if (!full.startsWith(root + path.sep) || seen.has(full)) continue
    seen.add(full)
    total += dirSize(full)
  }
  return total
}

/**
 * 计算指定账号当前磁盘占用
 * @param {string} userId
 * @returns {{total:number, chat:number, messageArchive:number, httpTool:number, markdownTool:number, magnetTool:number}}
 */
function getAccountDiskUsage(userId) {
  const owner = `u:${userId}`
  const chat = namespaceBytes(owner, MODULE_KEYS.chat)
    + dirSize(ownerDirFor(CHAT_FILES_BASE, owner))
  const messageArchive = namespaceBytes(owner, MODULE_KEYS.messageArchive)
    + dirSize(ownerDirFor(ARCHIVE_FILES_BASE, owner))
  const httpTool = namespaceBytes(owner, MODULE_KEYS.httpTool)
  const markdownTool = namespaceBytes(owner, MODULE_KEYS.markdownTool)
  const magnetTool = namespaceBytes(owner, MODULE_KEYS.magnetTool) + magnetFilesBytes(owner)
  const total = chat + messageArchive + httpTool + markdownTool + magnetTool
  return { total, chat, messageArchive, httpTool, markdownTool, magnetTool }
}

/**
 * 账户列表（含管理员；管理员排在最前）
 */
async function listAccounts() {
  const users = UserModel.listUsers()
  const accounts = users.map((user) => {
    const isAdmin = UserModel.isAdminUser(user)
    const password = UserModel.getDisplayPassword(user)
    return {
      id: user.id,
      username: user.username,
      password: password || '',
      isAdmin,
      role: isAdmin ? 'admin' : 'user',
      canDelete: !isAdmin,
      createdAt: user.createdAt || null,
      createdIp: user.createdIp || '未记录',
      diskUsage: getAccountDiskUsage(user.id),
    }
  })
  accounts.sort((a, b) => {
    if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  })
  return accounts
}

/**
 * 删除非管理员账号并彻底清理该账号名下全部数据
 * @param {string} userId
 * @returns {Promise<{ok:boolean,status?:number,message?:string,deleted?:object,freedBytes?:number}>}
 */
async function deleteAccount(userId) {
  const id = String(userId || '')
  const user = UserModel.findById(id)
  if (!user) return { ok: false, status: 404, message: '账户不存在' }
  if (UserModel.isAdminUser(user) || user.role === 'admin' || UserModel.isReservedAdminUsername(user.username)) {
    return { ok: false, status: 403, message: '管理员账号为唯一固定账号，不可删除' }
  }

  const owner = `u:${user.id}`
  const beforeUsage = getAccountDiskUsage(user.id)

  // 1) 清理磁力任务与下载文件（需先于命名空间删除，以便读取该账号历史目录）
  try {
    await magnetManager.cleanupOwnerData(owner)
  } catch (err) {
    console.warn(`[AccountAdmin] 清理磁力数据失败 (${user.username}): ${err.message}`)
  }
  // 2) 清理落盘文件目录（对话附件、消息留存）
  try { chatAttachmentsStore.cleanupOwnerFiles(owner) } catch (_) {}
  try { messageArchiveStore.cleanupOwnerFiles(owner) } catch (_) {}
  // 3) 清理整个 dataStore 用户命名空间（AI 对话、HTTP 调试、Markdown On、消息元数据、API Key 等）
  try { db.removeOwnerNamespace(owner) } catch (_) {}
  // 4) 移除账号与全部登录会话
  try {
    UserModel.removeAccount(user.id)
  } catch (err) {
    return { ok: false, status: 500, message: `清理账号记录失败：${err.message}` }
  }
  // 立即落盘，确保删除后的数据不会在进程退出时被旧内存写回
  try { dataStore.flush() } catch (_) {}

  // 清理后重新计算剩余占用（主要用于观测是否存在残留，例如共用磁力文件仍被其它账号引用）
  const afterUsage = getAccountDiskUsage(user.id)
  const freedBytes = Math.max(0, beforeUsage.total - afterUsage.total)
  return {
    ok: true,
    freedBytes,
    deleted: { id: user.id, username: user.username },
    message: `账户「${user.username}」及其全部数据已删除`,
  }
}

module.exports = {
  listAccounts,
  getAccountDiskUsage,
  deleteAccount,
  MODULE_KEYS,
  // 测试辅助
  _internal: { dirSize, serializedBytes, namespaceBytes, magnetFilesBytes, ownerDirFor, encodeOwner },
}
