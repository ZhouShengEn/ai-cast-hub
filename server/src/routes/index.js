/**
 * API 路由聚合
 *
 * 挂载:
 * - /device → device.js (设备管理)
 * - /chat   → chat.js   (AI 对话)
 * - /model  → model.js  (模型管理)
 * - /file   → file.js   (文件传输)
 * - /stats  → stats.js  (用量统计)
 * - /health            (健康检查)
 * - /auth              (auth.js   注册 / 登录 / 会话)
 */

const { Router } = require('express');
const os = require('os');

const deviceRoutes = require('./device');
const chatRoutes = require('./chat');
const modelRoutes = require('./model');
const fileRoutes = require('./file');
const statsRoutes = require('./stats');
// 账号：注册 / 登录 / 当前用户 / 退出登录
const authRoutes = require('./auth');
// 独立运维监控模块（全新解耦，不改动原有业务）
const monitorModule = require('../modules/server-monitor');
// 独立 HTTP 接口调试工具模块（接口列表/请求记录存服务端，全局共享一份）
const httpToolModule = require('../modules/http-tool');
// 独立磁力链接下载工具模块（WebTorrent 服务端下载、边下边播、历史持久化）
const magnetToolModule = require('../modules/magnet-tool');
// 独立 Markdown 在线工具模块（文件列表与正文持久化）
const markdownToolModule = require('../modules/markdown-tool');
// 独立消息留存模块（会话/文字/文件持久化，文件浏览器下载）
const messageArchiveModule = require('../modules/message-archive');
// 独立反向代理下载模块（服务器中转拉取 + 客户端浏览器原生下载）
const proxyDownloadModule = require('../modules/proxy-download');
// AI 对话附件模块（输入区上传文件/图片，单文件上限 50MB）
const chatAttachmentsRoutes = require('../modules/chat-attachments/routes');
// 平台管理员接口（账户列表/删除）
const adminRoutes = require('./admin');

const router = Router();

/**
 * 获取本机局域网 IPv4 地址
 * 优先返回真实局域网地址，跳过虚拟网卡（VMware/VirtualBox/Hyper-V 等）
 * @returns {string|null}
 */
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  // 虚拟网卡关键字，这些网卡的地址通常手机无法访问
  const virtualKeywords = ['vmware', 'virtualbox', 'vethernet', 'docker', 'wsl', 'vbox'];
  const candidates = [];

  for (const name of Object.keys(interfaces)) {
    const lowerName = name.toLowerCase();
    const isVirtual = virtualKeywords.some((kw) => lowerName.includes(kw));
    for (const iface of interfaces[name] || []) {
      // 跳过回环和 IPv6，只取 IPv4 局域网地址
      if (!iface.internal && iface.family === 'IPv4') {
        candidates.push({ address: iface.address, isVirtual, name });
      }
    }
  }

  // 优先返回非虚拟网卡的地址
  const real = candidates.find((c) => !c.isVirtual);
  if (real) return real.address;
  // 退而求其次，返回任意一个
  return candidates.length > 0 ? candidates[0].address : null;
}

// ---- 健康检查 ----
router.get('/health', (req, res) => {
  res.json({
    code: 0,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    },
    message: 'ok',
  });
});

// ---- 服务器信息（供 PC 端获取局域网地址，用于生成二维码） ----
router.get('/server/info', (req, res) => {
  const port = process.env.PORT || 3000;
  const localIp = getLocalIpAddress();
  res.json({
    code: 0,
    data: {
      port,
      localIp,
      serverUrl: localIp ? `http://${localIp}:${port}` : null,
    },
    message: 'ok',
  });
});

// ---- WebRTC 配置（供客户端获取 ICE 服务器列表） ----
const { getTurnConfig } = require('../services/webrtc/turnConfig');
router.get('/webrtc/config', (req, res) => {
  const config = getTurnConfig();
  res.json({
    code: 0,
    data: config,
    message: 'ok',
  });
});

// ---- 子路由挂载 ----
router.use('/device', deviceRoutes);
router.use('/chat/attachments', chatAttachmentsRoutes);
router.use('/chat', chatRoutes);
router.use('/model', modelRoutes);
router.use('/file', fileRoutes);
router.use('/stats', statsRoutes);
router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);

// ---- 服务器运维监控模块（独立路由，复用全局设备认证） ----
router.use('/server-monitor', monitorModule.router);

// ---- HTTP 接口调试工具（独立路由，复用全局设备认证） ----
router.use('/http-tool', httpToolModule.router);

// ---- 磁力链接下载工具（/stream/** 流媒体接口在 index.js 白名单放行） ----
router.use('/magnet-tool', magnetToolModule.router);

// ---- Markdown 在线工具（文件列表 / 正文持久化） ----
router.use('/markdown-tool', markdownToolModule.router);

// ---- 消息留存（会话 / 文字 / 文件持久化） ----
router.use('/message-archive', messageArchiveModule.router);

// ---- 反向代理下载（工具箱二级菜单，服务器中转流式下载） ----
router.use('/proxy-download', proxyDownloadModule.router);

module.exports = router;
