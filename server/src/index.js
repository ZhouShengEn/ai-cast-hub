/**
 * AI Cast Hub — 后端入口
 *
 * Express + WebSocket 服务器:
 * - REST API:  /api/v1/*
 * - WebSocket: /ws?deviceUuid=xxx&transferKey=xxx
 */

require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { validateConfig } = require('./config');
const { initDatabases, closeDatabases } = require('./config/database');
const logger = require('./utils/logger');
const requestAuth = require('./middleware/requestAuth');
const errorHandler = require('./middleware/errorHandler');
const { globalLimiter, chatLimiter } = require('./middleware/rateLimiter');
const apiRoutes = require('./routes');
const { initWebSocket } = require('./ws');
const { startScheduler, stopScheduler } = require('./services/storage/tempCleanup');
const { initializeProviders } = require('./services/ai/adapter');

// ============================================================
// 创建 Express 应用
// ============================================================
const app = express();

// ---- 信任反向代理 ----
//
// 线上 nginx 位于本服务之前，并会注入 X-Forwarded-For。若不声明 trust proxy：
//   1) express-rate-limit 拿不到真实客户端 IP，所有用户会共用同一个限流计数；
//   2) 每次请求都会抛出 ERR_ERL_UNEXPECTED_X_FORWARDED_FOR 告警刷满日志。
// 默认只信任 1 跳（即本机 nginx）。将来若在前面再加一层负载均衡（云 LB / CDN），
// 用环境变量 TRUST_PROXY 调整跳数即可，无需改代码。
const trustProxyHops = parseInt(process.env.TRUST_PROXY, 10);
app.set('trust proxy', Number.isNaN(trustProxyHops) ? 1 : trustProxyHops);

// ---- 全局中间件 ----

// CORS 跨域支持
app.use(cors());

// JSON 请求体解析（限制 50MB 用于文件传输 base64）
app.use(express.json({ limit: '10mb' }));

// URL 编码解析
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 全局限流
app.use(globalLimiter);

// ---- 请求认证中间件 ----
// 白名单接口不认证；公开的设备接口沿用设备认证；
// AI 对话 / 消息留存 / Markdown / HTTP 调试 / 磁力下载 / 服务监控必须登录，并按用户隔离数据。
// 规则详见 middleware/requestAuth.js。
app.use(requestAuth);

// ============================================================
// 挂载 API 路由
// ============================================================

// 对 AI 对话路由应用更严格的频率限制（必须在路由注册之前）
app.use('/api/v1/chat/send', chatLimiter);

app.use('/api/v1', apiRoutes);

// 404 处理
app.use((req, res) => {
  res.status(404).json({
    code: 404,
    data: null,
    message: `路由未找到: ${req.method} ${req.path}`,
  });
});

// 全局错误处理
app.use(errorHandler);

// ============================================================
// 创建 HTTP Server（Express + WebSocket 共用）
// ============================================================
const server = http.createServer(app);

// ============================================================
// 初始化 WebSocket 服务（设备通道 /ws，使用 noServer 模式）
// ============================================================
const wss = initWebSocket();

// ============================================================
// 初始化服务器运维监控模块（独立 WS：/ws/monitor，完全解耦原有业务）
// 包 try/catch：即便监控模块启动异常，也不影响主服务（模块降级，其余 API 正常）
// 返回监控 WS 实例（noServer 模式），与设备 /ws 共用同一 http server。
// ============================================================
let monitorWss = null;
try {
  const monitorModule = require('./modules/server-monitor');
  monitorWss = monitorModule.initMonitor();
  logger.info('[Monitor] 运维监控模块已挂载');
} catch (e) {
  logger.error(`[Monitor] 运维监控模块初始化失败（已降级，不影响主服务）: ${e.stack || e.message}`);
}

// ============================================================
// 统一 WebSocket upgrade 路由（关键修复）
// 多个 WebSocketServer 共享同一 http server 时，若使用 server 选项会各自注册
// 不过滤 path 的 upgrade 监听器，导致同一次连接被双处理 → 浏览器报
// "Invalid frame header" / 客户端报 "RSV1 must be clear"。
// 因此所有 server 均采用 noServer:true，此处按 path 唯一分发，杜绝重复处理。
// ============================================================
server.on('upgrade', (req, socket, head) => {
  const pathname = req.url ? req.url.split('?')[0] : '';
  try {
    if (pathname === '/ws/monitor' && monitorWss) {
      monitorWss.handleUpgrade(req, socket, head, (ws) => monitorWss.emit('connection', ws, req));
    } else if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    } else {
      // 非本服务 WS 路径：直接关闭，避免 socket 悬挂
      socket.destroy();
    }
  } catch (err) {
    logger.error(`[WS] upgrade 路由处理失败: ${err.message}`);
    socket.destroy();
  }
});

// ============================================================
// 服务启动
// ============================================================
async function start() {
  try {
    // 校验配置
    validateConfig();
    logger.info('配置校验通过');

    // 初始化数据库
    await initDatabases();
    logger.info('数据库连接初始化完成');

    // 初始化固定且唯一的管理员账号（凭据只从 .env 的 ADMIN_USERNAME / ADMIN_PASSWORD 读取）
    try {
      const admin = require('./models/User').ensureAdmin();
      if (admin) logger.info(`[Auth] 固定管理员账户已就绪: ${admin.username}`);
    } catch (err) {
      logger.error(`[Auth] 初始化管理员账户失败: ${err.message}`);
    }

    // 修复历史异常：每个用户/命名空间仅保留一条主对话（旧版本多设备主对话继承后会重复）
    try {
      const { demoted } = require('./models/Conversation').repairAllPrimary();
      if (demoted > 0) logger.info(`[Conversation] 启动修复历史重复主对话 ${demoted} 条（已降级并重命名）`);
    } catch (err) {
      logger.warn(`[Conversation] 启动修复主对话失败: ${err.message}`);
    }

    // 初始化 AI Provider
    try {
      await initializeProviders();
    } catch (err) {
      logger.warn(`AI Provider 初始化失败（不影响服务启动）: ${err.message}`);
    }

    // 启动临时文件清理定时器
    startScheduler();

    // 启动 HTTP Server
    server.listen(config.port, () => {
      logger.info('='.repeat(50));
      logger.info('  AI Cast Hub 服务已启动');
      logger.info(`  HTTP:      http://localhost:${config.port}`);
      logger.info(`  WebSocket: ws://localhost:${config.port}/ws`);
      logger.info(`  环境:      ${config.nodeEnv}`);
      logger.info('='.repeat(50));
    });
  } catch (err) {
    logger.error(`服务启动失败: ${err.message}`);
    process.exit(1);
  }
}

// ============================================================
// 优雅关闭
// ============================================================
let shuttingDown = false;

function closeWssSafely(wsServer, label) {
  return new Promise((resolve) => {
    if (!wsServer) return resolve();
    try {
      for (const client of wsServer.clients || []) {
        try { client.terminate(); } catch (_) {}
      }
      const done = () => resolve();
      wsServer.close(done);
      // 某些版本/状态下 close 回调可能不触发，兜底 1 秒后继续
      setTimeout(done, 1000).unref?.();
    } catch (_) {
      resolve();
    }
  });
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`收到 ${signal} 信号，正在优雅关闭...`);

  // 强制退出兜底：无论 WS/HTTP 连接或第三方库关闭是否卡住，8 秒后强制结束进程
  const forceTimer = setTimeout(() => {
    logger.warn('[Shutdown] 优雅关闭超时（8s），强制退出');
    try { process.exit(1); } catch (_) {}
  }, 8000);
  if (forceTimer.unref) forceTimer.unref();

  // 停止临时文件清理
  try { stopScheduler(); } catch (_) {}

  // 关闭磁力下载模块（停止下载任务、落盘历史）；内部已带超时，外层再兜底
  try {
    await Promise.race([
      require('./modules/magnet-tool').shutdown(),
      new Promise((resolve) => setTimeout(resolve, 3000).unref?.()),
    ]);
  } catch (err) {
    logger.warn(`[Magnet] 关闭模块失败: ${err.message}`);
  }

  // 关闭 WebSocket Server（先 terminate 所有客户端，避免 close 回调永不触发）
  await closeWssSafely(wss, 'device');
  logger.info('WebSocket 服务已关闭');
  await closeWssSafely(monitorWss, 'monitor');

  // 关闭 HTTP Server（主动结束 idle/keep-alive 连接，避免 server.close 悬挂）
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try { server.close(finish); } catch (_) { finish(); }
    try { server.closeIdleConnections?.(); } catch (_) {}
    setTimeout(() => { try { server.closeAllConnections?.(); } catch (_) {} finish(); }, 800);
  });
  logger.info('HTTP 服务已关闭');

  // 关闭数据库连接
  try { await closeDatabases(); } catch (err) { logger.warn(`[DB] 关闭落盘失败: ${err.message}`); }

  logger.info('服务已完全关闭');
  clearTimeout(forceTimer);
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// 未捕获异常处理：记录后触发带强制超时的关闭，避免进程停留在不一致状态
process.on('uncaughtException', (err) => {
  logger.error(`未捕获异常: ${err.message}`, { stack: err.stack });
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.error(`未处理的 Promise 拒绝: ${reason}`);
});

// ============================================================
// 启动！
// ============================================================
start();

module.exports = { app, server, logger, wss };
