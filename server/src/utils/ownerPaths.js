/**
 * 按数据归属划分的文件目录
 *
 * 需要落盘文件的模块（消息留存、对话附件）把文件放在各自的基础目录下。
 * 登录用户的文件进一步放在 `<基础目录>/owners/<归属>/` 中，与其它用户物理隔离；
 * 没有数据归属时（升级前遗留的数据）直接使用基础目录。
 */

const path = require('path');
const db = require('../config/database');

const OWNERS_DIR_NAME = 'owners';

/** 当前数据归属对应的文件目录 */
function ownerDataDir(baseDir) {
  const owner = typeof db.currentOwner === 'function' ? db.currentOwner() : null;
  if (!owner) return baseDir;
  return path.join(baseDir, OWNERS_DIR_NAME, db.encodeOwner(owner));
}

module.exports = { ownerDataDir, OWNERS_DIR_NAME };
