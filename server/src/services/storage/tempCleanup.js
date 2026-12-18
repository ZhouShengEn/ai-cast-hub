/**
 * 临时文件清理服务
 *
 * 定期清理过期临时文件（HTTP 上传的文件分片等）。
 * 默认每小时执行一次，清理超过1小时的临时文件。
 */

const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');

/** @type {NodeJS.Timeout|null} 定时器引用 */
let schedulerTimer = null;

/** 临时文件目录 */
const TEMP_DIR = path.join(__dirname, '..', '..', 'temp');

/**
 * 启动定时清理任务
 * @param {number} [intervalMs=3600000] - 清理间隔（毫秒），默认1小时
 */
function startScheduler(intervalMs = 3600000) {
  if (schedulerTimer) {
    logger.warn('[TempCleanup] 定时清理任务已在运行');
    return;
  }

  logger.info(`[TempCleanup] 启动定时清理，间隔: ${intervalMs}ms`);

  // 立即执行一次
  cleanup();

  // 周期性执行
  schedulerTimer = setInterval(() => {
    cleanup();
  }, intervalMs);
}

/**
 * 停止定时清理任务
 */
function stopScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    logger.info('[TempCleanup] 定时清理任务已停止');
  }
}

/**
 * 清理过期临时文件
 * @param {number} [maxAgeMs=3600000] - 文件最大存活时间（毫秒），默认1小时
 * @returns {number} 清理的文件数
 */
function cleanup(maxAgeMs = 3600000) {
  if (!fs.existsSync(TEMP_DIR)) {
    return 0;
  }

  const now = Date.now();
  let cleaned = 0;

  try {
    const files = fs.readdirSync(TEMP_DIR);

    for (const file of files) {
      const filePath = path.join(TEMP_DIR, file);
      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile() && (now - stat.mtimeMs) > maxAgeMs) {
          fs.unlinkSync(filePath);
          cleaned++;
        }
      } catch (err) {
        logger.debug(`[TempCleanup] 清理文件失败 ${file}: ${err.message}`);
      }
    }

    if (cleaned > 0) {
      logger.info(`[TempCleanup] 已清理 ${cleaned} 个过期临时文件`);
    }
  } catch (err) {
    logger.warn(`[TempCleanup] 扫描临时目录失败: ${err.message}`);
  }

  // 清理各业务模块的孤儿上传文件（未发送/中断上传遗留，按 6 小时 TTL）
  try {
    const attStore = require('../../modules/chat-attachments/store');
    if (attStore && typeof attStore.cleanupOrphans === 'function') {
      const r = attStore.cleanupOrphans(6 * 60 * 60 * 1000);
      if (r.removed || r.files) logger.info(`[TempCleanup] 清理孤儿聊天附件 ${r.removed} 个，残留文件 ${r.files} 个`);
    }
  } catch (err) {
    logger.debug(`[TempCleanup] 清理聊天附件失败: ${err.message}`);
  }
  try {
    const archiveStore = require('../../modules/message-archive/store');
    if (archiveStore && typeof archiveStore.cleanupOrphanFiles === 'function') {
      const n = archiveStore.cleanupOrphanFiles(6 * 60 * 60 * 1000);
      if (n) logger.info(`[TempCleanup] 清理消息留存残留文件 ${n} 个`);
    }
  } catch (err) {
    logger.debug(`[TempCleanup] 清理消息留存文件失败: ${err.message}`);
  }

  return cleaned;
}

module.exports = { startScheduler, stopScheduler, cleanup };
