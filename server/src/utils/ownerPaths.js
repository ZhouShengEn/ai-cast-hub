/**
 * 按数据归属划分的文件目录
 *
 * 需要落盘文件的模块（消息留存、对话附件）把文件放在各自的基础目录下。
 * 登录用户的文件进一步放在 `<基础目录>/owners/<归属>/` 中，与其它用户物理隔离；
 * 没有数据归属时（升级前遗留的数据）直接使用基础目录。
 */

const fs = require('fs');
const path = require('path');
const db = require('../config/database');

const OWNERS_DIR_NAME = 'owners';

/** 指定归属对应的文件目录（无归属返回基础目录） */
function ownerDirFor(baseDir, owner) {
  if (!owner) return baseDir;
  return path.join(baseDir, OWNERS_DIR_NAME, db.encodeOwner(owner));
}

/** 当前数据归属对应的文件目录 */
function ownerDataDir(baseDir) {
  const owner = typeof db.currentOwner === 'function' ? db.currentOwner() : null;
  return ownerDirFor(baseDir, owner);
}

/**
 * 彻底删除指定归属的落盘文件目录（仅清理 owners/<owner> 子目录，绝不删除基础目录）
 * @returns {boolean} 是否删除了目录
 */
function cleanupOwnerDir(baseDir, owner) {
  if (!owner) return false;
  const dir = ownerDirFor(baseDir, owner);
  if (!dir || dir === baseDir) return false;
  try {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
      return true;
    }
  } catch (_) {}
  return false;
}

module.exports = { ownerDataDir, ownerDirFor, cleanupOwnerDir, OWNERS_DIR_NAME };
