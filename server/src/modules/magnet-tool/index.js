/**
 * 磁力链接下载工具模块 — 模块入口
 *
 * 解耦原则：独立模块，不依赖/不修改投屏、聊天等原有业务。
 *  - router: 挂载到 /api/v1/magnet-tool
 *  - 下载组件：WebTorrent（服务端下载，动态 import ESM 包）
 *  - 运行数据：server/data/magnet-tool/downloads/ 与 server/data/store.json（历史）
 */

const router = require('./routes')
const manager = require('./manager')
const magnet = require('./magnet')

// 服务启动即预热下载组件（不阻塞启动，失败会在首次任务时重试）
manager.warmup()

module.exports = {
  router,
  manager,
  magnet,
  shutdown: () => manager.shutdown(),
}
