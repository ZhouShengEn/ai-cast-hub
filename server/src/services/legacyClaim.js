/**
 * 历史数据归属 —— 让第一个注册的账号继承升级前的全部业务数据
 *
 * 升级前所有业务数据存在全局键值里（不分用户）。引入登录与数据隔离后：
 * 第一个注册的账号把这些数据复制到自己的命名空间，之后注册的账号从空数据开始。
 * 只执行一次，由 auth.legacyClaimedBy 标记。
 */

const { dataStore, runAsOwner } = require('../config/database');

const KEY_CLAIM = 'auth.legacyClaimedBy';

function claimLegacyData(userId) {
  const global = dataStore.global;
  if (global.get(KEY_CLAIM)) return false;

  const keys = global.keys();
  try {
    if (keys.length) {
      runAsOwner(`u:${userId}`, () => {
        for (const key of keys) {
          dataStore.set(key, JSON.parse(JSON.stringify(global.get(key))));
        }
        // 消息留存 / 对话附件的磁盘文件一并迁入该用户的目录
        for (const mod of ['../modules/message-archive/store', '../modules/chat-attachments/store']) {
          try {
            require(mod).adoptLegacyFiles();
          } catch (err) {
            console.error(`[LegacyClaim] 迁移文件失败 (${mod}): ${err.message}`);
          }
        }
      });
    }
  } catch (err) {
    console.error(`[LegacyClaim] 继承历史数据失败: ${err.message}`);
    return false;
  }

  global.set(KEY_CLAIM, userId);
  console.log(`[LegacyClaim] 用户 ${userId} 已继承升级前的 ${keys.length} 项历史数据`);
  return true;
}

module.exports = { claimLegacyData, KEY_CLAIM };
