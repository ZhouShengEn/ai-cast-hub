# AI Cast Hub

跨设备 AI 协作平台 —— 手机屏幕实时投屏到浏览器 + Web 端远程触控手机 + P2P 文件/消息传输 + 多模型 AI 对话 + 设备防盗定位 + 服务端持久化工具集（消息留存 / Markdown On / HTTP 接口调试 / JSON·时间戳·文本·磁力下载）+ 服务器运维监控面板。

三端组成：**Flutter Android App**（被控端/采集端）· **Vue 3 PC Web**（控制端/展示端）· **Node.js 信令服务**（配对、房间、中继）。

---

## 目录

- [1. 整体架构](#1-整体架构)
- [2. 技术选型](#2-技术选型)
- [3. 功能模块总览](#3-功能模块总览)
- [4. 核心功能链路](#4-核心功能链路)
  - [4.1 设备配对与绑定](#41-设备配对与绑定)
  - [4.2 屏幕投屏](#42-屏幕投屏)
  - [4.3 远程触控](#43-远程触控)
  - [4.4 系统内录音频](#44-系统内录音频)
  - [4.5 P2P 消息与文件传输](#45-p2p-消息与文件传输)
  - [4.6 AI 多模型对话](#46-ai-多模型对话)
  - [4.7 设备在线状态与自动解绑](#47-设备在线状态与自动解绑)
  - [4.8 设备防盗与定位](#48-设备防盗与定位)
  - [4.9 消息留存](#49-消息留存)
  - [4.10 Markdown On](#410-markdown-on)
  - [4.11 HTTP 接口调试](#411-http-接口调试)
  - [4.12 工具箱](#412-工具箱)
  - [4.13 服务监控](#413-服务监控)
  - [4.14 用户登录与数据隔离](#414-用户登录与数据隔离)
- [5. 协议规范](#5-协议规范)
  - [5.1 REST API](#51-rest-api)
  - [5.2 WebSocket 信令](#52-websocket-信令)
  - [5.3 DataChannel 应用协议](#53-datachannel-应用协议)
- [6. 数据模型](#6-数据模型)
- [7. Android 原生层](#7-android-原生层)
- [8. 目录结构](#8-目录结构)
- [9. 关键时间常量](#9-关键时间常量)
- [10. 本地开发](#10-本地开发)
- [11. 部署](#11-部署)
- [12. 环境变量](#12-环境变量)
- [13. 已知限制与死代码](#13-已知限制与死代码)

---

## 1. 整体架构

```mermaid
graph TB
    subgraph Phone["📱 Android (Flutter)"]
        A1[HomeScreen / CastScreen / MessageScreen / ChatScreen]
        A2[Riverpod Providers]
        A3[Services: CastService / MessageService / ChatService / RemoteControlService / SystemAudioService]
        A4[WebrtcService + ScreenCaptureService + CameraCaptureService]
        A5["Kotlin: MainActivity / RemoteControlService(AccessibilityService) / SystemAudioCaptureManager / MediaProjectionService"]
        A1 --> A2 --> A3 --> A4
        A3 -.MethodChannel.-> A5
    end

    subgraph Cloud["☁️ Node.js 信令服务"]
        B1[Express REST /api/v1 + modules/*]
        B2[WebSocket /ws 信令]
        B3[Signaling + SessionManager + RoomManager]
        B4[AI Adapter: 7 Provider]
        B5[内存 Models]
        B1 --- B5
        B2 --- B3
        B1 --- B4
    end

    subgraph Web["🖥️ PC Web (Vue 3)"]
        C1["views: Home / Chat / Cast / Message / MessageArchive / HttpTool / MarkdownTool / tools/* / server-monitor/*"]
        C2[Pinia Stores]
        C3[Composables: useCastReceiver / useMessageTransfer / useWebSocket / useWebRTC]
        C4[components: CastReceiver / ChatPanel / ModelSelector ...]
        C1 --> C2 --> C3
    end

    Phone <-->|"WS 信令 + REST"| Cloud
    Web   <-->|"WS 信令 + REST"| Cloud
    Phone <==>|"WebRTC P2P<br/>MediaStream + DataChannel"| Web
```

**关键架构决策**

| 决策 | 说明 |
|------|------|
| 信令走服务端，媒体走 P2P | 服务端只负责配对/SDP/ICE 交换；音视频与文件数据全程 WebRTC DataChannel/MediaStream 直连，不经服务器 |
| 手机端是投屏发起方 | `create_room {type:'cast'}` 由 Flutter 发起，PC 被动接受邀请 |
| 消息链路双方都可发起 | PC 用统一入口 `startConnectDevice()`，手机用 `MessageService.connect()` |
| 控制与数据分通道 | 投屏：`control`(JSON) + `audio`(二进制 PCM)；消息：`message`(控制) + `file-0/1/2`(并行分片) |
| 持久化分层，无数据库依赖 | 设备与绑定关系异步落盘 `server/data/device-store.json`；各扩展模块的数据（会话留存、Markdown、HTTP 接口、磁力历史等）以 JSON / 文件形式存于 `server/data/<模块>/`；AI 会话、消息、文件传输记账仍是内存 Map。MySQL 连接池已配置但未接入业务层 |

---

## 2. 技术选型

### 后端 `server/`

| 类别 | 选型 | 版本 | 用途 |
|------|------|------|------|
| 运行时 | Node.js | 20 (Alpine) | — |
| Web 框架 | Express | ^4.18.2 | REST |
| WebSocket | ws | ^8.16.0 | `/ws` 信令 |
| 参数校验 | Zod | ^3.22.0 | 4 个 schema |
| 日志 | Winston | ^3.12.0 | console + error.log + combined.log |
| 限流 | express-rate-limit | ^7.2.0 | 全局 15min/500（dev 1000）、chat 1min/20 |
| 数据库 | mysql2 | ^3.9.0 | **连接池已建，业务层未接入** |
| 容器 | dockerode | ^4.0.0 | 沙箱（未启用） |
| AI SDK | openai / @anthropic-ai/sdk / @google/generative-ai | ^4.40 / ^0.25 / ^0.10 | 7 家 Provider |
| 磁力下载 | webtorrent | ^2.8.5 | 服务端代下载 + 边下边播，同一资源跨用户共用一份文件；`overrides` 固定 `fs-native-extensions@1.5.5`（1.6.0 在 Node 20 下 require 即崩溃） |
| 加密 | node:crypto | 内置 | AES-256-GCM 加密 API Key |

### PC Web `pc-web/`

| 类别 | 选型 | 版本 |
|------|------|------|
| 框架 | Vue 3 | ^3.4.0 |
| 构建 | Vite | ^5.2.0 |
| 状态 | Pinia | ^2.1.0 |
| 路由 | vue-router | ^4.3.0 |
| 样式 | TailwindCSS | ^3.4.0 |
| HTTP | axios | ^1.6.0 |
| 地图 | leaflet | ^1.9.4（防盗定位地图） |
| 测试 | vitest + @vue/test-utils + happy-dom | ^4.1.8 / ^2.4.11 / ^20.10.1 |

> `@vueuse/core`、`qrcode` 已声明但代码无引用（历史冗余）。

### 移动端 `flutter-app/`

| 类别 | 选型 | 版本 |
|------|------|------|
| SDK | Flutter / Dart | `>=3.2.0 <4.0.0`（CI 用 3.29.0） |
| 状态 | flutter_riverpod | ^2.5.0 |
| WebRTC | flutter_webrtc | ^1.5.0 |
| HTTP/SSE | dio | ^5.4.0 |
| WebSocket | web_socket_channel | ^2.4.0 |
| 本地库 | sqflite + shared_preferences | ^2.3.0 / ^2.2.0 |
| 权限 | permission_handler | ^11.0.0 |
| 文件 | file_picker + path_provider + path | ^8.0.0 / ^2.1.0 / ^1.9.0 |
| 摘要 | crypto | ^3.0.0（MD5 / SHA-256） |
| 其他 | uuid / url_launcher / network_info_plus | ^4.0.0 / ^6.2.0 / ^6.0.0 |

**Android 编译配置**：`compileSdk 36` · `minSdk 24` · `targetSdk` 跟随 Flutter · `ndkVersion 27.0.12077973` · Kotlin JVM 17 · CI 只编 `arm64-v8a`。

### 基础设施

| 组件 | 用途 |
|------|------|
| Nginx | 托管 `pc-web/dist` 静态资源 + 反向代理 `/api`、`/ws` |
| PM2 | 守护 Node 服务（`ai-cast-server`） |
| Coturn | TURN 中继（**已部署**：`coturn 4.6.1` + systemd + ufw；部署与排障见 [docs/turn-deployment.md](docs/turn-deployment.md)） |
| MySQL 8 | 预留，见「已知限制」 |
| GitHub Actions | ① push master 自动构建 `app-arm64-v8a-debug.apk`（保留 7 天）；② 手动触发正式签名 Release 流水线（APK/AAB + GitHub Release） |

---

## 3. 功能模块总览

### PC Web 模块

| 路由 | 页面 | 职责 |
|------|------|------|
| `/login` | `LoginView` | 登录 / 注册（显示在侧边栏右侧的主区域内） |
| `/` | `HomeView` | 6 位连接码展示与刷新、已配对设备列表（在线点/离线时间/尝试连接/解绑）、三步配对引导 |
| `/cast` | `CastView` | 投屏接收：画面渲染、画质切换、系统声音开关、快捷控制按钮（Home/Back/多任务/音量/截图/电源/停止） |
| `/chat` | `ChatView` | AI 对话：会话列表、流式气泡、模型选择、对话参数（temperature / maxTokens）、图片与文件附件（单文件上限 50MB）、多 API Key 管理、Token 用量与费用估算 |
| `/message` | `MessageView` | P2P 文本与文件收发：连接状态条、统一连接入口、进度与分片数、下载/移除、已读回执 |
| `/message-archive` | `MessageArchiveView` | 消息留存：会话 + 文字 + 文件保存在服务端，刷新不丢失；支持粘贴、分片上传（进度实时准确）、图片预览编辑、分栏拖拽调整 |
| `/markdown-tool` | `MarkdownTool` | Markdown On：飞书式文档编辑器，文件树 / 目录管理，正文持久化在服务端，Word (.docx) 导入 / 导出，单篇或整个目录导出 PDF / Markdown / Word |
| `/http-tool` | `HttpToolView` | HTTP 接口调试：目录树管理、cURL 导入、OpenAPI 导入 / 导出、请求记录、拖拽排序（数据存服务端，全局共享） |
| `/tools/json` | `JsonTool` | JSON 美化 / 树形折叠 / 转义 / 对比 |
| `/tools/timestamp` | `TimestampTool` | 时间戳 ↔ 当地时间互转、批量转换 |
| `/tools/text` | `TextTool` | 拆行、批量加前后缀、去空格 / 换行 / 转义，支持链式处理 |
| `/tools/magnet` | `MagnetTool` | 磁力链接下载：服务端 WebTorrent 代下，视频 / 音频边下边播，暂停 / 恢复 / 历史 |
| `/monitor` | `ServerMonitorDashboard` | 服务监控概览：系统资源、统计卡片、实时告警 |
| `/monitor/services`、`/monitor/service/:id` | `ServerMonitorServices`、`ServerMonitorServiceDetail` | 项目 / 服务列表与详情：启停重启、构建、日志、Git 状态与拉取、端口 / 环境变量 / 脚本配置 |
| `/monitor/nginx` | `ServerMonitorNginx` | Nginx 配置在线编辑（强制语法校验）、测试 / 重载 / 启停、访问与错误日志、站点与后端端口联动 |
| `/monitor/audit` | `ServerMonitorAudit` | 操作审计查询与导出 |
| `/monitor/settings` | `ServerMonitorSettings` | 监控模块配置：扫描根目录、递归深度、忽略列表、权限角色、推送间隔等 |

左侧导航：首页 · AI 对话 · 投屏接收 · 消息（app 消息 / 消息留存）· Markdown On · HTTP 调试 · 工具（二级菜单）· 服务监控。首页下方为「设备防盗与定位」面板。

**组件分类**

- 通用：`common/Spinner`、`common/FileTypeIcon`、`common/ImagePreviewModal`
- 投屏：`cast/CastReceiver`、`cast/ConnectionBadge`、`cast/DevicePairCode`、`cast/AntiTheftPanel`（防盗与定位面板，挂在首页）
- 聊天：`chat/ChatPanel`、`chat/ConversationList`、`chat/ChatMessage`、`chat/ChatInput`、`chat/ModelSelector`、`chat/TokenUsage`、`chat/ChatParams`、`chat/ApiKeySettings`
- 监控：`monitor/StatCard`、`monitor/StatusBadge`、`monitor/LogViewer`
- 文件：`file/FileReceivePanel`（未挂载）、`file/ProgressBar`

**Composables**

| 文件 | 职责 |
|------|------|
| `useWebSocket` | 全局 WS 单例：认证、心跳 30s/60s、指数退避重连（上限 30s）、4000-4003 不重连 |
| `useWebRTC(namespace)` | 每 namespace 一个 PeerConnection；Offer/Answer/ICE、DataChannel、`setIceServers` |
| `useCastReceiver` | 投屏接收全链路：邀请处理、轨道绑定、control/audio 通道、画质下发、弱网降档 |
| `useMessageTransfer` | 消息+文件 P2P 全链路（单例）：双协议栈、并行分片、MD5 校验、断点续传 |
| `useDeviceConnect` | 统一「主动连接 App」入口：状态守卫 + 强制重置 + toast + 异常捕获 |
| `usePcmPlayer` | PCM 播放：抖动缓冲 6 帧、前瞻 0.3s、队列上限 50 帧 |
| `castQuality` | 画质档位：`high 1920×1080@30 4Mbps` / `medium 1280×720@30 2Mbps` / `low 854×480@15 800kbps` |
| `useAntiTheft` | 设备防盗与定位（单例，App 启动即常驻）：向已配对手机下发防盗指令，接收坐标与执行回执 |
| `useMonitorWs` | 服务监控独立 WebSocket（`/ws/monitor`）客户端：实时状态与日志推送 |
| `useSSE`、`useFileTransfer` | 历史遗留，**无调用方** |

**纯函数工具 `utils/`**（均有 vitest 单测）：`jsonTool`、`timestamp`、`textTool`、`markdownTool`（安全渲染 + 模糊检索）、`docx`（零依赖 Word 导入 / 导出）、`pdfExport`（Markdown → PDF 排版）、`exportDirectory`（目录打包导出）、`curlTool`（cURL 解析）、`openapiTool`（OpenAPI 导入 / 导出）、`chatAttachments`、`fileType`、`clipboard`、`md5`、`monitorFormat`

**Pinia Stores**

| Store | 关键状态 |
|-------|---------|
| `device` | device、pairedDevices、pairCode / expiresAt、isConnected |
| `cast` | connectionState（`CastStage` 六态）、remoteStream、signalingConnected、controlChannelOpen、currentQuality |
| `message` | messages、isConnected / isConnecting、roomId、isViewing、unreadCount |
| `chat` | conversations、messages、streaming / streamingContent、selectedModel（默认 `openai:gpt-4o`） |
| `file` | transfers（旧链路，UI 未挂载） |
| `ui` | isSidebarOpen、viewportWidth、pcSidebarCollapsed（localStorage 持久化）、isMobile |
| `monitor` | 服务监控全局状态：WS + REST 聚合、连接状态、服务列表、系统资源、告警 |

### Flutter 模块

| 路由 | 页面 |
|------|------|
| `/` | `HomeScreen` 设备卡、已绑定 PC、功能入口、连接码 FAB |
| `/scan` | `ScanScreen` 输入 6 位连接码绑定（**不是扫码**） |
| `/cast` | `CastScreen` 投屏/摄像模式选择、权限校验、开始/停止 |
| `/message` | `MessageScreen` 文本/文件收发、已读回执、保存/打开文件 |
| `/chat` | `ChatScreen` AI 对话（server/local 双模式） |
| `/file` | `FileScreen`（REST 旧链路） |
| `/settings` | 服务器地址、模型/API Key、背景风格、设备信息 |
| `/network-tools` | Ping + 本机 IP |
| `/http-tool` | `HttpToolScreen` HTTP 接口调试（接口列表 / 接口请求 / 请求记录，数据只存手机本地） |
| `/anti-theft` | `AntiTheftScreen` 设备防盗：展示当前被远程触发的行为（响铃 / 位置共享 / 丢失模式），一键停止与操作日志 |

**Providers**（全部 `StateNotifierProvider`）：`deviceProvider`、`castProvider`、`messageProvider`、`chatProvider`、`fileProvider`、`antiTheftProvider`。

**Services**（20 个）：`api_client`、`websocket_service`、`webrtc_service`、`cast_service`、`message_service`、`chat_service`、`local_ai_service`、`device_service`、`file_service`、`local_storage`、`debug_service`、`background_service`、`screen_capture_service`、`camera_capture_service`、`remote_control_service`、`system_audio_service`、`anti_theft_service`、`location_service`、`webrtc_codec_prefs_{io,stub}`。

---

## 4. 核心功能链路

### 4.1 设备配对与绑定

```mermaid
sequenceDiagram
    participant PC as PC Web
    participant S as Server
    participant App as Flutter App

    PC->>S: POST /device/register (X-Device-UUID)
    S-->>PC: {deviceUuid, transferKey}
    PC->>S: POST /device/pair-code
    S-->>PC: {pairCode: 6位数字, expiresIn: 300}
    App->>S: POST /device/bind-by-code {pairCode}
    S->>S: resolvePairCode → bindDevices(双向)
    S-->>App: {device, boundAt}
    S-->>PC: WS device_bound {device}
    PC->>PC: 刷新设备列表
```

**关键参数**

| 项 | 值 | 位置 |
|----|----|------|
| 连接码 | 6 位数字，5 分钟有效，**一次性消费** | `Device.js:18,25,50,64` |
| transferKey | 32 位随机串，WS 鉴权用 | `uid.js:38` |
| deviceUuid | 客户端生成（Web 本地 UUID / App UUID v4） | `stores/device.js:27`、`device_provider.dart:277` |
| 在线判定 | `last_seen_at` 5 分钟内有更新 | `Device.js:223` |

**WS 鉴权**：`ws://host/ws?deviceUuid=xxx&transferKey=xxx`，关闭码 `4001` 缺参数 / `4002` 未注册 / `4003` 密钥不匹配 / `4000` 认证异常。**这 4 个码客户端不重连**。

> ⚠️ `X-Transfer-Key` 请求头是**可选**的：只提供 `X-Device-UUID` 即可通过 HTTP 认证。这是**局域网可信环境**下的设计，公网部署需前置鉴权。

---

### 4.2 屏幕投屏

```mermaid
sequenceDiagram
    participant App as Flutter App
    participant S as Server
    participant Web as PC Web

    App->>App: 检查无障碍服务（未开启→引导跳设置，不自动启动）
    App->>App: 通知权限 → MediaProjection 授权 → 启动 FGS
    App->>App: getDisplayMedia(1920×1080@30)
    App->>S: WS create_room {targetDeviceUuid, type:'cast'}
    S-->>Web: room_invitation {fromDeviceUuid, type:'cast'}
    Web->>S: join_room
    S-->>App: peer_joined
    App->>App: 建 control(有序) + audio(无序,100ms) 通道
    App->>Web: offer（经 WS signal 中继）
    Web-->>App: answer
    App<->Web: ICE 互换（STUN + 可选 TURN）
    App->>Web: MediaStream（H.264 优先）
    Web->>Web: video.srcObject 绑定，connected
```

**采集方式对照**

| 模式 | API | 权限 | 说明 |
|------|-----|------|------|
| 屏幕 | `getDisplayMedia` | 通知权限 + MediaProjection + FGS(mediaProjection) | Android 14+ 必须先起 FGS，否则 `createVirtualDisplay` 抛 SecurityException |
| 摄像 | `getUserMedia` | CAMERA（必需）+ RECORD_AUDIO（可选，拒绝降级为仅画面） | 1280×720@30，前后置可切 |

**画质切换**：Web 端选择 → control 通道下发 `set_quality` → 手机端 `RTCRtpSender.setParameters()` 实时生效，**不中断投屏**。弱网（连续 2 次 ICE disconnected）自动降一档并 toast。

**投屏状态机**（`stores/cast.js`）：`disconnected → pairing → signaling → connecting → connected`，异常进 `error`。

---

### 4.3 远程触控

```mermaid
sequenceDiagram
    participant Web as PC Web (CastReceiver)
    participant App as Flutter (cast_service)
    participant K as Kotlin (RemoteControlService)

    Web->>Web: Pointer 事件 → 扣黑边 → 归一化 (nx, ny)
    Web->>App: dataChannel: remote_touch {action:down/move/up/scroll, nx, ny}
    App->>App: 映射为 touch_start / touch_move / touch_end / scroll
    App->>K: MethodChannel dispatchTouchStart/Move/End
    K->>K: resolvePoint: nx×屏幕宽, 收敛到 [0, width-1]
    K->>K: AccessibilityService.dispatchGesture(GestureDescription)
    K-->>App: accepted: Boolean
    App->>Web: control_result {ok, command, reason?}
    Web->>Web: 失败按 reason 弹可执行提示
```

**坐标链路**

1. Web：`<video>` 的 `getBoundingClientRect()` + `videoWidth/videoHeight` 算出 `object-contain` 黑边 → 扣除 → 归一化到 `0~1`（`CastReceiver.vue:320-395`）
2. Kotlin：`resolvePoint()` 乘真实屏幕尺寸（`getRealSize`），**收敛到 `width-1`** —— 归一化 1.0 会算出正好等于屏幕宽的越界坐标，Android 会拒绝整条手势

**手势语义**

| Web 手势 | 下发 | Kotlin 处理 |
|---------|------|------------|
| 点击（down→up 无位移） | `remote_touch down/up` | `touch_end` 检测无位移 → 自动补发 `performTapAt` |
| 拖拽 | `down/move×N/up` | `dispatchTouchMove` 逐段 `dispatchGesture` |
| 长按（>500ms 未移动） | `long_press` | 单点 stroke + 时长 |
| 滚轮 | `scroll` | 优先找可滚动节点 `ACTION_SCROLL_*`，失败退化手势滑动 |
| 键盘 H/Backspace/Tab | `home/back/recent` | `performGlobalAction` |

**失败诊断（重要）**：`reason` 区分三种情况，提示各不相同

| reason | 含义 | 用户该做什么 |
|--------|------|-------------|
| `settings_enabled_but_not_connected` | 设置里开着，但服务实例没绑上（最常见） | 去设置里**关闭再重新打开**一次 |
| `service_not_enabled` | 从未开启 | 去设置里开启 |
| `gesture_rejected` | 已下发但被系统拒绝 | 目标界面可能启用了录屏/防截屏保护 |

---

### 4.4 系统内录音频

```mermaid
graph LR
    A[MediaProjection 令牌] --> B[AudioPlaybackCaptureConfiguration]
    B --> C[AudioRecord<br/>44.1kHz / 16bit / 立体声]
    C --> D[采集线程<br/>20ms 帧 = 3528B]
    D --> E[EventChannel PCM]
    E --> F[SystemAudioService]
    F --> G[dataChannel 'audio'<br/>unordered + 100ms 重传]
    G --> H[usePcmPlayer<br/>抖动缓冲 + 前瞻调度]
    H --> I[Web AudioContext]
```

**关键配置**（`SystemAudioCaptureManager.kt`）

- `SAMPLE_RATE 44100` / `CHANNEL_COUNT 2` / `ENCODING_PCM_16BIT` / `FRAME_MILLIS 20`
- 13 个 `addMatchingUsage`：MEDIA、GAME、VOICE_COMMUNICATION、ALARM、NOTIFICATION(+RINGTONE/COMMUNICATION_REQUEST/INSTANT/DELAYED)、ASSISTANCE_ACCESSIBILITY、ASSISTANCE_NAVIGATION_GUIDANCE、ASSISTANCE_SONIFICATION、ASSISTANT
- 要求 **Android 10 (API 29)+**

**Android 硬限制（无法绕过）**：非 root 应用只能采集「允许被捕获的应用播放声」。通知音、键盘音、系统 UI 音、以及标记 `ALLOW_CAPTURE_BY_NONE` 的 DRM 内容**采集不到**。

> 注意：浏览器自动播放策略要求 AudioContext 必须由用户手势解锁，Web 端点击画面时会先 `unlockAudio()`。

---

### 4.5 P2P 消息与文件传输

**通道布局**

| 通道 | 承载 | 特性 |
|------|------|------|
| `message` | 控制：`text` / `file_meta` / `file_resume_request` / `file_complete` / `cancel` / `read_all` | 有序可靠 |
| `file-0` `file-1` `file-2` | 仅 `file_chunk`（base64, 64KB/片） | 3 条并行，轮询分摊，不参与连接态判定 |

> **必须在 `createOffer()` 之前创建**，否则 SDP 不含 `m=application`，对端收不到。

**文件分片协议**

```jsonc
// 1. 元信息（控制通道）
{ "type":"file_meta", "fileId":"uuid", "fileName":"test.pdf",
  "fileSize":123456, "fileMimeType":"application/pdf",
  "fileHash":"md5", "chunkSize":65536, "totalChunks":180 }

// 2. 分片（3 条并行通道）
{ "type":"file_chunk", "fileId":"uuid", "chunkIndex":22,
  "isLast":false, "data":"base64..." }

// 3. 续传请求（重连后由接收方发起）
{ "type":"file_resume_request", "fileId":"uuid", "receivedChunks":[0,1,2,3] }

// 4. 完成
{ "type":"file_complete", "fileId":"uuid" }
```

**发送流程**

```
选文件 → 全量读入内存 → md5 → 发 file_meta
      → 64KB 切片 → 3 通道轮询 worker（bufferedAmount 1MB 流控）
      → 发 file_complete
```

**接收流程**

```
file_meta → 建缓冲(大小 totalChunks)
file_chunk → 按 chunkIndex 写入 + 去重 + 进度回写
收满 → 组装 → MD5 + 大小双重校验
     ├─ 通过 → Web 直接触发浏览器下载 / App 写入私有沙盒
     └─ 失败 → 标记 failed，UI 明示「文件已损坏」
```

**App 端保存策略**

| 阶段 | 位置 | 可见性 |
|------|------|--------|
| 接收完成 | `saveToTempSandbox` → `<应用文档>/ai-cast-hub-tmp/` | 私有，文件管理器不可见 |
| 点【保存】 | `copyToPublicDir` → `/storage/emulated/0/ai-cast-hub/` | 公共目录，文件管理器与其他 App 可访问，**卸载不删** |

> 保存后沙盒副本仍在，存在双倍磁盘占用。公共目录优先用 `MANAGE_EXTERNAL_STORAGE` 写内部存储根目录，未授权时回退应用专属目录。

---

### 4.6 AI 多模型对话

```
ChatView/ChatPanel (Web) 或 ChatScreen (App)
   │  POST /api/v1/chat/send  {conversationId?, content, model}
   ▼
routes/chat.js  → SSE 流（Content-Type: text/event-stream, X-Accel-Buffering: no）
   │
   ├─ adapter.chat(messages, {model:'{provider}:{modelName}'})
   │     └─ providers/{openai|claude|gemini|qwen|ernie|deepseek|glm}.js
   │
   └─ 流式回吐
        data: {"type":"conversation_created","conversationId":1}
        data: {"token":"你"}
        data: {"type":"done","usage":{inputTokens,outputTokens,totalTokens,model}}
        data: [DONE]
```

**7 家 Provider**

| Provider | 端点 | 模型 |
|----------|------|------|
| openai | api.openai.com | gpt-4o、gpt-4-turbo、gpt-3.5-turbo |
| claude | api.anthropic.com | claude-3-5-sonnet-20241022、claude-3-opus-20240229 |
| gemini | generativelanguage.googleapis.com | gemini-1.5-pro、gemini-1.5-flash |
| qwen | dashscope.aliyuncs.com | qwen-plus、qwen-max、qwen-turbo、qwen-plus-latest |
| ernie | qianfan.baidubce.com（**OAuth 换 token**） | ernie-4.0-8k、ernie-3.5-8k、ernie-speed-8k、ernie-lite-8k |
| deepseek | api.deepseek.com | deepseek-chat、deepseek-coder |
| glm | open.bigmodel.cn | glm-4、glm-4-flash |

**模型标识**：`{provider}:{modelName}`，无冒号时默认 `openai`。

**API Key**：`AES-256-GCM` 加密存储（`ENCRYPTION_KEY` 必须 32 字节 hex）→ `ApiKeyModel` → 配置后 `refreshProvider()` 热生效。

**Token 统计**：input 用 `adapter.countTokens`（Claude 调真实 API，其余 `chars/4`）；output 固定 `ceil(len/4)`。

**App 端额外支持本地直连**：`LocalAIService` 可绕过服务端，直连 OpenAI 兼容端点（`chat_provider` 的 `ChatMode.server | local`）。

---

### 4.7 设备在线状态与自动解绑

| 机制 | 参数 | 实现 |
|------|------|------|
| 心跳 | 30s ping / 60s 无 pong 断开 | `ws/index.js:24-25` |
| `last_seen_at` 刷新 | 收到 pong 时 | `ws/index.js` pong 处理 |
| 离线宽限 | **8 秒**（容忍网络抖动重连） | `OFFLINE_GRACE_MS` |
| 上下线广播 | `device_status {online,offline}` 给所有配对设备 | `broadcastDeviceStatus` |
| 自动解绑 | 离线 **10 分钟** → 每分钟扫描一次 | `AUTO_UNBIND_THRESHOLD_MS` |
| 房间过期 | 10 分钟，每 5 分钟清理 | `sessionManager.cleanupExpired` |

> 自动解绑会**双向各发一条** `device_unbound`，且 `fromDeviceUuid` 都是对方，保证两端各自把对方从列表移除。
> 设备重新上线连上 WS 后，服务端按持久化的绑定关系自动恢复配对并向双方推送 `device_rebind`，无需用户重新配对。

---

### 4.8 设备防盗与定位

```mermaid
sequenceDiagram
    participant Web as PC Web (AntiTheftPanel)
    participant S as Server (ws/handler)
    participant App as Flutter App

    Web->>S: WS anti_theft_command {targetDeviceUuid, action}
    S->>S: isPaired 校验（未配对直接拒绝）+ 动作白名单
    S-->>App: anti_theft_command
    App->>App: 响铃 / 开启位置共享（常驻前台通知）/ 丢失模式
    App-->>S: anti_theft_ack / anti_theft_command_result
    S-->>Web: 回执
    loop 位置共享期间
        App-->>S: device_location_update {lat, lng, ...}
        S-->>Web: device_location_update
    end
```

- 只有**已配对**设备之间可以下发指令，服务端逐条校验，动作不在白名单一律拒绝。
- 手机端对持有者完全透明：防盗页展示当前被远程触发的行为、常驻通知，并可随时一键停止。
- 定位仅在用户开启「位置共享」后进行（`geolocator`），不做熄屏 / 后台静默定位。
- Web 端首页 `AntiTheftPanel` 用 leaflet 地图展示最近一次上报的坐标。

---

### 4.9 消息留存

与 `/message` 的 P2P 实时收发不同，「消息留存」是把文字与文件**保存到服务端**的归档模块（`server/src/modules/message-archive`），刷新或换浏览器后仍可查看。

| 能力 | 说明 |
|------|------|
| 会话 | 创建 / 重命名 / 删除，左侧会话列表可折叠 |
| 文字 | 按会话保存、编辑、删除；支持直接粘贴内容 |
| 文件 | 上传（分片传输，选完文件立即显示在输入区；HTTP/2 下也能持续、准确显示进度，单片失败自动重试）、列表、下载（浏览器下载）、单个 / 全部清空 |
| 合并发送 | 多张图片与文字、多个文件可在输入框暂存，一次发送合并为**一条消息**（`type=mixed`，图片网格展示） |
| 右键 / 长按菜单 | 复制文字、复制图片（可直接粘贴到聊天窗口 / 文档）、引用、编辑、删除 |
| 引用 | 类似微信：引用内容显示在输入框上方，发送时随消息保存；点击引用可跳回原消息并高亮 |
| 发送方式 | 电脑 `Enter` 发送、`Shift + Enter` 换行；手机软键盘 `Enter` 换行，点「发送」按钮发送 |
| 在线预览 | 图片（放大 / 裁剪 / 旋转）、视频（点击后在消息内播放）、音频、txt / 代码文本、PDF（pdf.js 逐页渲染，手机浏览器同样可用） |
| 搜索 | 会话内搜索消息文字与文件名；文件列表按文件名过滤 |
| 布局 | 会话列表与内容区之间可拖拽调整宽度；手机端「会话 / 消息 / 文件」三栏切换为单栏显示 |

数据落盘 `server/data/message-archive/`。PDF 预览依赖 `pdfjs-dist`，构建时会把标准字体与 CMap 复制到 `dist/pdfjs/`。

---

### 4.10 Markdown On

飞书式 Markdown 文档工具（`/markdown-tool`，后端 `server/src/modules/markdown-tool`）。

- 左侧文件树 + 目录管理（新建 / 重命名 / 删除 / 排序），右侧编辑与预览。
- 文件列表与正文持久化在服务端（`server/data/` 下 JSON），多端共享。
- 渲染前先做 HTML 转义，粘贴任意文本都不会执行脚本。
- 支持导入 / 导出 Word (`.docx`)：导出生成最小 OOXML 包，导入解析标题、段落、列表、强调、行内代码与表格并转回 Markdown（`pc-web/src/utils/docx.js`，零依赖）。
- **PDF 导出**：纯前端生成真正的 PDF（文字可选中、可复制），中文使用随站点发布的思源黑体子集并只嵌入用到的字形，标题自动生成书签，支持粗体 / 斜体 / 删除线 / 链接 / 代码块 / 表格 / 任务列表 / 引用 / 图片 / 画板（`pc-web/src/utils/pdfExport.js`，基于 pdfkit，按需加载）。
- **目录导出**：文件树头部的「导出」或悬停目录行 / 根目录行点 `⤓`，可把整个目录（含全部子目录）按文件夹结构打成一个压缩包，每篇文档一个文件，格式可选 PDF / Markdown / Word；正在编辑未保存的文档以当前内容为准（`pc-web/src/utils/exportDirectory.js`）。
- **画板**：在正文中右键选择「画板」可插入脑图 / 流程图（`pc-web/src/utils/board.js` + `components/common/BoardEditor.vue`）。支持增删子节点 / 同级节点、修改文字、切换脑图与流程图、流程图节点形状（开始 / 步骤 / 判断）、拖动节点调整层级、导出 PNG。画板数据以 ```` ```aicast-board ```` 代码块的 JSON 形式随文档保存，点击文档中的画板可再次编辑。
- **图片导出保持资源形式**：粘贴上传 / 本地文件（dataURL 直接打包嵌入，离线可用）与远程链接（导出前校验可访问性，8s 超时 + 文件头校验）的正文图片，在 Word / PDF 中均以嵌入式图片呈现（Word：`word/media/` + drawing；PDF：pdfkit 图像元素），尺寸 / 比例 / 旋转 / 对齐跟随编辑器预览（样式参数持久化在 Markdown title 位：`![alt](src "w=320 h=160 rot=90 align=center")`）；加载失败用友好占位图替代并 toast 提示，**正文绝不输出图片源码 / base64 / 占位标记**。
- **画板 · 泳道图**（ProcessOn / 飞书风格）：全宽紧凑主标题带（底边拖拽调高、工具栏一键显隐）+ 可选副标题带（边界线调高）+ 泳池名行 + 泳池内容，无多余色块与留白；图形库泳道 / 表格图标加粗描边保证清晰。
- **画板 · 表格**（Excel / 飞书式交互）：单元格拖动=框选（Shift 区间、热区整行 / 整列、Ctrl 追加），拖出表格边界=移动表格，拖边框=移动；选中弹出上下文工具栏（字体 / 字号 / B / I / U / S / 字色 / 背景 / 对齐 / 合并 / 拆分 / 清格式 / 表头 / 均分），样式写入 `table.cellStyles` 并随导出 SVG 生效；行列分隔线与边界蓝色加号（悬停分界线才显示）一键插入行列并附「自适应页宽 / 标题行列 / 均分」快捷开关；单元格 `/` 唤起快捷菜单。
- **文档 · 表格**：与画板表格同套交互体系——行列热区多选（Ctrl / Shift）、浅蓝高亮、悬浮工具栏（字体 / 字号 / B / I / U / S / 字色 / 背景色 / 对齐 / 合并 / 拆分 / 清除格式 / 表头 / 增删行列 / 均分列宽 / 插图）、行列分隔线蓝色加号插入（悬停显示）、合并 / 拆分兜底置灰、选中区域滚出视口自动隐藏菜单。
- **对话界面**：AI 对话与消息留存共用 6 款背景主题（云白 / 云雾蓝 / 暖阳米 / 青竹绿 / 薄暮紫 / 深空灰），🎨 按钮切换并持久化，**背景与气泡配色联动**（每款主题自带用户 / AI 气泡渐变与文字色）；气泡留白收紧；输入框提示精简为「Enter 发送」。
- **画板 · 保存策略**：所有操作自动保存（1.2s 防抖静默写回文档，不关编辑器），Ctrl+S 立即保存，点击画板外遮罩自动关闭。
- **画板 · 编辑浮层**：图表 / 甘特图 / 泳道等复合图形编辑浮层默认停靠图形右侧（不覆盖原图形），按住标题栏可自由拖动。
- **画板 · 表格插入行列**：触发点在表格**上方外侧**（对齐列分割线）/ **左侧外侧**（对齐行分割线，含四条边界），悬浮小点浮现蓝色加号 + 深色 tooltip + 贯穿指示线，点击直接插入；插入列保留原列宽比例，最小行 / 列数保护防止删空。
- **画板 · 表格菜单分区**：文字控制（字体 / 字号 / B I U S / 文字色 / 文字背景 / 对齐）与表格控制（表格背景色 / 合并 / 拆分 / 表头 / 均分 / 清格式 / 删行列）用分隔线分区，文字背景色与表格背景色独立配置。
- **画板 · 泳道重构**：移除副标题；图形库去除与纵向泳道重复的「泳池」项；**泳道表格**实现纵向列头 + 横向行头双表头；泳道表头高度可拖拽调整（`headerH` 持久化，最小高保护，与均分宽度互不干扰）；**泳池背景色**按泳道独立配置（作用于表头 + 画布区域，低透明度不盖分割线与文字，工具栏取色 / 重置）。
- **画板 · 其他**：对照 / 排序 / 并行模式默认文字移到图形下方（附属描述文字）；附属描述文字固定深灰色（不再随图形填充变白消失）。
- **文档表格 · Excel 式**：行号（1,2,…）与列标（A,B,…）覆盖层，点击选整行 / 整列（Ctrl 追加 / Shift 区间多选），列标右缘拖拽调列宽，Tab / Enter / 方向键在单元格间导航；保留合并 / 拆分 / 填充 / 对齐 / 清除格式悬浮工具栏。
- **画板 · 生命线**：`uml_lifeline` 顶部对象框按图形宽度等比拉宽、文字居中，`uml_actor_lifeline` 小人随宽度等比缩放；双击方框直接弹出文本编辑框并随宽度自适应定位；拖拽降低高度不再改变上方角色 / 方框尺寸。
- **画板 · 思维导图 / 竖列思维导图 / 树形图**：节点间改为固定连接线（不可选中 / 不可拖拽 / 不可编辑），节点四周不再出现 ＋ 号按钮；悬停或选中节点可添加 / 删除子节点；支持折叠 / 展开子节点（按钮收缩隐藏，折叠后子节点与对应连线一并隐藏）；竖列导图纵向自动布局，树形图父子固定连线 + 自动排布。
- **画板 · 连接线选中与方向键微调**：选中普通图形间连线或独立连接线后，方向键每次微调 1px、Shift+方向键 10px（阻止页面滚动）；普通连线微调 `pathOffset`（端点吸附不变、正交折线保持正交，标签 / 箭头 / 命中区与自动保存同步）；独立连接线整体平移保持两端相对位置。
- **画板 · 独立连接线图形**：`line` 作为连接线交互而非普通图形（选中 / 悬停不显示四边 ＋ 号、连接点小点、缩放旋转手柄，仅保留两端端点控制点）；两端端点命中区大且可拖动，拖到图形显示吸附预览并吸附最近锚点，可分别连接不同图形或同一图形（同图形形成外环回线），拖到空白保留自由端点；双端连接不同图形自动转为普通连线并保留文字 / 线型 / UML / 起止箭头 / 路由 / 偏移；连接属性面板与普通连线一致（6 种线条样式、6 种 UML 关系、路由、颜色、起点 / 终点箭头、文字、删除），支持缩放场景与持久化 / 导出；有连接线（含独立连接线吸附）的图形不再触发靠近自动连线，工具栏「靠近自动连线」下方补充浅灰说明小字。
- **文档 · 字体 / 字号 / 字体颜色**：顶部段落样式工具栏与右键 / 行首菜单均新增字体、字号、颜色控件，作用于当前选区或光标所在块；同时写入 `data-md-font-*` 属性与内联 `style`，刷新后仍生效。
- **文档 · 行前与右键菜单**：加粗 / 斜体 / 下划线 / 字体 / 字号 / 颜色 / 列表 / 缩进 / 对齐 / 清除格式等格式操作后菜单保持打开，仅复制 / 剪切 / 删除 / 上方插入 / 下方插入 / 点击菜单外 / Esc 才关闭；上方插入与下方插入对标题、正文、表格、图表、画板均生效；当前选中的行前按钮高亮标识，右击长按可拖动调整位置；文本绘图按钮文字不再被省略号截断。
- **文档 · 行首按钮长按拖拽**：鼠标左键长按行首按钮 450ms 进入顶层区块拖拽（短按仍打开原操作栏）；默认拖当前块，编辑器已有选区 / 多选时拖动整个选区覆盖的顶层块，段落 / 标题 / 列表 / 任务列表 / 引用 / 代码块 / 表格 / 画板 / 文本绘图 / 图片整体移动并保留格式与数据；拖动时显示半透明预览浮层（块类型 / 数量 / 内容摘要）与顶层块边界落位指示线（原位置 noop 灰显），仅允许落在块前 / 块后 / 两块之间；接近滚动区上下边缘按距离自动滚动；Esc、拖出编辑器范围松手取消；拖回原位不产生重复或结构变化；完成后同步大纲并自动保存，刷新顺序保持；与右键长按拖动、短按菜单互不冲突。
- **文档 · 文本绘图**：点击图表区域放大时以鼠标位置为视觉中心（不再整体偏右下），点击非图表区域不触发放大；行前图标重绘。
- **文档 · 表格**：右击「删除 / 剪切 / 复制表格」仅作用于选中的单元格 / 整行 / 整列（右击保留已选整行整列，删空时自动移除表格），不再误删整表；长按选中整行 / 整列热区可拖动调整行 / 列顺序（含合并单元格与单元格样式同步重映射）。
- **文件树 · 目录与文档混排**：目录与文档共用统一 `sortOrder` 排序（后端 `POST /markdown-tool/reorder` 支持 `entries` 混排批量写入），拖拽文档到目录下方 / 上方后位置稳定不跳顶不沉底；拖到文件树空白处回到根目录末尾。
- **导出 Word / PDF**：画板、文本绘图（mermaid）、正文图片均栅格化为图片按出现顺序嵌入，不输出源码。

---

### 4.11 HTTP 接口调试

`/http-tool`，后端 `server/src/modules/http-tool`。接口列表、目录与请求记录保存在**服务端**（全局共享一份）。

| 能力 | 说明 |
|------|------|
| 目录管理 | 多级目录树，新增 / 重命名 / 删除 / 排序 |
| 接口管理 | 新增 / 编辑 / 删除 / 复制 / 移动 / 拖拽排序 |
| 快速导入 | 粘贴 cURL 命令自动解析为请求参数（`utils/curlTool.js`） |
| OpenAPI | 导入 / 导出；目录路径映射为 tag，请求体模式、Query、Cookies、响应示例经扩展字段 `x-ai-cast-hub` 无损保存，导出 → 导入不丢失 |
| 请求记录 | 历史请求与响应详情，支持删除单条 / 清空 |

> App 端也有一个 HTTP 调试页（`/http-tool`），功能对齐但数据**只存手机本地**，不上传服务器。

---

### 4.12 工具箱

左侧「工具」二级菜单，入口 `/tools`。纯函数逻辑集中在 `pc-web/src/utils/`，均有 vitest 单测。

| 工具 | 路由 | 能力 | 数据位置 |
|------|------|------|---------|
| JSON 工具 | `/tools/json` | 格式化 / 美化（错误提示带行列号）、树形折叠展示、转义 / 反转义、两段 JSON 或文本对比 | 浏览器 |
| 时间戳转换 | `/tools/timestamp` | 时间戳 ↔ 当地时间互转、批量转换（浏览器本地时区） | 浏览器 |
| 文本处理 | `/tools/text` | 按分隔符拆行、批量加前缀 / 后缀、去空格 / 换行 / 转义字符，支持基于上一步结果的链式处理 | 浏览器 |
| 磁力下载 | `/tools/magnet` | 服务端 WebTorrent 代下载；视频 / 音频边下边播；暂停 / 恢复 / 删除；下载历史；完成后可自动触发浏览器下载 | 服务端 `server/data/magnet-tool/` |

浏览器无法直接连接 BitTorrent 节点，因此磁力任务由服务端代理：`POST /api/v1/magnet-tool/tasks` 创建任务，前端通过 `/api/v1/magnet-tool/stream/:id/:fileIndex` 播放（该前缀已加入认证白名单，nginx 对其关闭缓冲）。

---

### 4.13 服务监控

独立的服务器运维监控模块，后端 `server/src/modules/server-monitor/`，前端 `pc-web/src/views/server-monitor/`，导航名「服务监控」。**不改动**投屏、设备、消息等原有业务。

| 能力 | 说明 |
|------|------|
| 自动扫描 | 扫描 `/opt/workspace`（可配置），识别 13 种项目类型（Node / Vue / SpringBoot / Python / Go / Rust / PHP / .NET / 静态站点 / Shell / Nginx 站点 / Docker Compose 等） |
| 脚本生成 | 按项目特征自动生成 start / stop / restart / build 命令，Web 端可覆盖 |
| 服务管理 | 启动 / 停止 / 重启 / 构建、日志（分级着色、流式推送、关键词过滤）、PID / 端口 / CPU / 内存 / 运行时长 |
| Nginx 管理 | 配置在线编辑 + 强制语法校验、`nginx -t` / reload / 启停重启、访问与错误日志 |
| 端口联动锁定 | 解析 `proxy_pass` 自动绑定后端端口与项目，端口置灰锁定，启动前双重校验，配置变更（MD5）告警 |
| Git 运维 | 多维度状态判定（最新 / 脏代码 / 可拉取 / 非仓库 / 异常）+ 一键 pull（可选 rebase） |
| 告警与审计 | 宕机 / 配置错误 / 端口冲突实时弹窗；所有写操作留痕，审计可查询导出 |
| 权限 | 可开启只读 / 管理员角色（按设备 UUID），只读角色禁止一切运维写操作 |

**安全设计**：命令白名单；`cwd` 必须在沙箱根目录内；命令以参数数组 `spawn`（无 shell）执行，杜绝注入；一次性命令超时强杀。配置与运行时数据落在 `server/data/server-monitor/`（不入库）。

---

### 4.14 用户登录与数据隔离

PC Web 提供简单的**注册 / 登录**功能（`/login`）。登录状态保存在浏览器 `localStorage` 中，服务端会话**不设过期时间**——关闭浏览器、重启电脑后仍保持登录，直到主动点击「退出」或会话被注销。密码使用 `scrypt` 加盐哈希存储。

**哪些功能需要登录、哪些数据彼此隔离：**

| 分类 | 页面 / 接口 | 说明 |
|------|------------|------|
| 无需登录，不隔离 | 首页、投屏接收、App 消息、JSON 工具、时间戳转换、文本处理；`/api/v1/device/*`、`/api/v1/webrtc/config`、设备 WebSocket `/ws` | 投屏、消息、防盗等与 App 交互的能力沿用原有的设备身份（`X-Device-UUID`），行为与升级前一致 |
| 需要登录，按用户隔离 | AI 对话（会话、消息、附件、API Key、用量统计）、消息留存、Markdown On、HTTP 接口调试、磁力下载 | 每个登录用户只能看到自己创建的数据；接口未登录时返回 `401` |
| 需要登录，系统级共享 | 服务监控（`/api/v1/server-monitor/*` 与 `/ws/monitor`） | 监控对象是服务器本身，不按用户拆分；未登录无法访问 |

**实现方式**：请求携带 `Authorization: Bearer <token>`，认证中间件（`server/src/middleware/requestAuth.js`）识别用户后，通过 `AsyncLocalStorage` 给整个请求链路绑定一个「数据归属」（`u:<userId>`）。统一存储层 `dataStore` 据此把读写路由到 `store.json` 中该用户的命名空间（`__ns`），各业务模块无需逐层传递用户参数。

```mermaid
graph LR
  A[请求] --> B{携带 token?}
  B -- 是 --> C[查找会话 → 用户]
  C --> D[归属 u:userId]
  B -- 否 --> E{受保护接口?}
  E -- 是，且非 AI 接口 --> F[401 请先登录]
  E -- AI 对话 / 模型 / 统计 --> G[设备认证 → 归属 d:deviceUuid]
  E -- 否 --> H[设备认证，无归属]
  D --> I[dataStore 读写该用户的命名空间]
  G --> J[dataStore 读写该设备的命名空间]
  H --> K[全局键值]
```

**几点约定：**

- **App 端「服务器模式」AI 对话**不登录也可用：数据按设备隔离；设备自己没有配置 API Key 时，沿用升级前遗留的全局 Key（只能调用，读不到密钥）。
- **升级前的历史数据**（AI 对话、消息留存、Markdown、HTTP 接口、磁力历史、API Key）由**第一个注册的账号**一次性继承，之后注册的账号从空数据开始（`services/legacyClaim.js`）。
- 消息留存与对话附件的磁盘文件按归属分目录存放：`server/data/<模块>/owners/<归属>/`。
- 登录 / 注册接口按 IP 限流（每分钟 10 次）；登录接口不区分「用户名不存在」与「密码错误」。
- **平台管理员**：管理员唯一。未配置 `ADMIN_USERNAME` 时默认管理员用户名为 `zhouse`——已存在的 `zhouse` 账户在服务启动 / 登录时自动升级为管理员并保留原密码（其它 `role=admin` 账号被降级）；显式配置 `ADMIN_USERNAME` + `ADMIN_PASSWORD` 时以环境变量为准并同步密码。管理员专属：服务监控（`/api/v1/server-monitor`、`/ws/monitor`）与账户管理（`/api/v1/admin/accounts`）。
- **磁力下载的文件跨用户共用**：下载文件按磁力链接（infoHash）只保存一份。其他用户提交同一链接时，已完成的不重复下载、直接加入其历史记录；仍在下载的跟随同一个下载进度。元数据就绪后，若服务器上已有同名同大小的完整文件（来自别的链接），也会直接复用（硬链接，不占额外空间）。任务记录仍按用户各自独立，删除任务只移除自己的记录，文件在最后一个使用者删除后才清理。

**窄屏（手机）适配**：左侧导航在 768px 以下自动切换为顶部栏 + 抽屉菜单；AI 对话在手机上「会话列表」与「聊天区」二选一占满整行（左上角 `▸` 切换）；Markdown On 在手机上默认收起文件树与大纲，编辑器占满整行。

---

## 5. 协议规范

### 5.1 REST API

统一响应 `{ code, data, message }`，`code:0` 成功。除白名单外需 `X-Device-UUID` 头；受保护接口（见 §4.14）还需 `Authorization: Bearer <token>`。
**认证白名单**：`/health`、`/server/info`、`/device/register`、`/device/bind-by-code`、`/device/pair-code`、`/auth/register`、`/auth/login`、`/magnet-tool/stream`（仅播放流）。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/health` | 健康检查 |
| POST | `/api/v1/auth/register`、`/api/v1/auth/login` | 注册 / 登录，返回 `{ token, user }`（会话永不过期） |
| GET / POST | `/api/v1/auth/me`、`/api/v1/auth/logout` | 当前用户 / 退出登录（注销当前 token） |
| GET | `/api/v1/server/info` | 返回 `{port, localIp, serverUrl}`，供生成连接/二维码 |
| GET | `/api/v1/webrtc/config` | 返回 `{iceServers}`（2 个 Google STUN + 可选 TURN） |
| POST | `/api/v1/device/register` | 注册设备，下发 transferKey |
| GET | `/api/v1/device/info` | 当前设备信息 |
| POST | `/api/v1/device/pair-code` | 生成 6 位连接码 |
| POST | `/api/v1/device/bind-by-code` | 用连接码绑定（可自动注册手机端） |
| POST | `/api/v1/device/bind` | 按 UUID 绑定 |
| GET | `/api/v1/device/list` | 已配对设备列表 |
| POST | `/api/v1/device/unbind` | 解绑 |
| POST | `/api/v1/chat/send` | **SSE 流式**对话 |
| GET/POST | `/api/v1/chat/conversations` | 列表 / 创建 |
| PUT | `/api/v1/chat/conversation/:id/config` | 更新单个对话的参数配置 |
| GET | `/api/v1/chat/conversation/:id/messages` | 消息历史 |
| PUT / DELETE | `/api/v1/chat/conversation/:id` | 重命名 / 删除对话 |
| POST | `/api/v1/chat/attachments/upload` | 对话附件上传（图片 / 文件，单文件上限 50MB） |
| GET | `/api/v1/chat/attachments/:id` | 附件下载 / 预览 |
| GET | `/api/v1/model/list` | 模型 + `configured` 标志 |
| GET | `/api/v1/model/catalog-version` | 模型目录版本 |
| POST/GET | `/api/v1/model/apikey`、`/api/v1/model/apikeys` | 新增 API Key / 列出全部 Key |
| PUT | `/api/v1/model/apikey/:id/activate` | 切换当前生效 Key |
| PUT/DELETE | `/api/v1/model/apikey[/:id]` | 改备注 / 删除 Key |
| POST | `/api/v1/file/transfer/init` | 文件传输元数据 |
| GET | `/api/v1/file/transfer/:id/chunks` | 已收分片（旧链路断点续传） |
| POST | `/api/v1/file/transfer/:id/chunk` | 上报分片 |
| POST | `/api/v1/file/transfer/:id/complete`、`/expire` | 完成 / 过期 |
| GET | `/api/v1/stats/tokens`、`/tokens/by-model` | Token 用量统计 |
| GET/POST/PUT/DELETE | `/api/v1/message-archive/conversations[/:id]`、`/messages[/:id]` | 消息留存：会话与文字 CRUD |
| POST/GET/DELETE | `/api/v1/message-archive/files`（`/upload`、`/clear`、`/:id`、`/:id/download`） | 消息留存：文件上传（带 `uploadId`/`offset`/`total` 为分片模式，每片落盘即返回已接收字节）/ 列表 / 下载 / 清空 |
| GET/POST/PUT/DELETE | `/api/v1/markdown-tool/files[/:id]`、`/folders[/:id]`、`/reorder` | Markdown On：文件、目录与排序 |
| CRUD | `/api/v1/http-tool/folders[/:id]`、`/apis[/:id]` | HTTP 调试：目录与接口 |
| POST | `/api/v1/http-tool/apis/:id/copy`、`/move`、`/reorder`、`/folders/:id/reorder` | HTTP 调试：复制 / 移动 / 排序 |
| GET/POST | `/api/v1/http-tool/export`、`/import` | HTTP 调试：OpenAPI 导出 / 导入 |
| GET/POST/DELETE | `/api/v1/http-tool/records[/:id]` | HTTP 调试：请求记录 |
| GET/POST/DELETE | `/api/v1/magnet-tool/tasks[/:id]`、`/history` | 磁力下载：任务创建 / 查询 / 删除、历史 |
| POST | `/api/v1/magnet-tool/tasks/:id/pause`、`/resume` | 磁力下载：暂停 / 恢复 |
| GET | `/api/v1/magnet-tool/stream/:id/:fileIndex` | 磁力下载：边下边播流（认证白名单） |
| — | `/api/v1/server-monitor/**` | 服务监控：扫描、服务启停 / 日志 / Git、Nginx、审计、配置、角色（写操作需管理员） |

> 文件**数据不走 HTTP**，HTTP 只做元数据记账；实际数据经 DataChannel。

### 5.2 WebSocket 信令

连接：`ws(s)://host/ws?deviceUuid=xxx&transferKey=xxx`

**客户端 → 服务端**

| type | payload |
|------|---------|
| `create_room` | `{targetDeviceUuid, type?}`（默认 `cast`） |
| `join_room` / `close_room` | 用顶层 `roomId` |
| `signal` | `{signalType:'offer'\|'answer'\|'ice_candidate', sdp?, candidate?}` |
| `ping` | — |
| `anti_theft_command` | `{targetDeviceUuid, action}`（仅限已配对设备） |
| `message_connect_request` | `{targetDeviceUuid}`（请求建立消息连接） |

**服务端 → 客户端**

| type | payload |
|------|---------|
| `connected` | `{deviceUuid, message}` |
| `error` | `{message}` |
| `room_created` | `{roomId, type, peerDeviceUuid}` |
| `room_invitation` | `{fromDeviceUuid, type}` |
| `room_joined` | `{roomId, type}` |
| `peer_joined` | `{roomId, peerDeviceUuid}` |
| `signal` | `{signalType, from, sdp\|candidate}` |
| `room_closed` | `{reason:'remote_close'\|'room_removed'\|'user_close'}` |
| `device_status` | `{deviceUuid, status}` |
| `device_bound` / `device_unbound` | `{device}` / `{fromDeviceUuid, reason, message}` |
| `device_rebind` | 设备重新上线后自动恢复配对 |
| `message_connect_request` / `message_connect_ack` | 消息连接请求 / 应答 |
| `anti_theft_command` / `anti_theft_command_sent` | 防盗指令下发 / 已下发回执 |
| `anti_theft_ack` / `anti_theft_command_result` | 手机端执行回执 / 结果 |
| `device_location_update` | 手机上报的定位坐标 |
| `pong` | `{timestamp}` |

**房间类型**：`type` 由客户端约定（`cast` / `message`），服务端**只透传不校验**，默认 `cast`。无 `leave_room`，离开走 `close_room` 或直接断连。

服务监控另有一条独立的 WebSocket：`/ws/monitor`，推送服务实时状态、系统资源与日志。

### 5.3 DataChannel 应用协议

**投屏 `control` 通道**（Web → 手机）

| type | 字段 |
|------|------|
| `remote_touch` | `{action:'down'\|'move'\|'up'\|'scroll', nx, ny, scrollDeltaY?}` |
| `long_press` | `{x, y, duration}` |
| `set_quality` | `{profile, width, height, fps, bitrate}` |
| `toggle_system_audio` | — |
| `query_status` | — |
| `home` / `back` / `recent` / `volume_up` / `volume_down` / `screenshot` / `power` | — |

**投屏 `control` 通道**（手机 → Web）

| type | 字段 |
|------|------|
| `status` | `{accessibilityEnabled, settingsEnabled, state, systemAudioSupported, systemAudioActive, audioFormat, screenWidth, screenHeight, platform}` |
| `system_audio_state` / `quality_state` | — |
| `control_result` | `{ok, command, reason?}` |

**消息 `message` 通道**：`text` / `file_meta` / `file_chunk` / `file_resume_request` / `file_complete` / `file_start` / `file_end` / `resume_state` / `read_all` / `cancel`。

---

## 6. 数据模型

服务端**不依赖数据库**。设备与绑定关系在内存读写并异步落盘到 `server/data/device-store.json`（重启后保留）；其余模型为内存实现（`Map`），进程重启即丢失。各扩展模块的数据以 JSON / 文件形式保存在 `server/data/<模块名>/`，均已被 `.gitignore` 忽略。

| 模型 | 存储 | 关键字段 |
|------|------|---------|
| `Device` | `Map<uuid, device>` + `Map<uuid, Set<uuid>>` 绑定 + `Map<code, {...}>` 连接码 | device_uuid、device_name、platform、transfer_key、last_seen_at |
| `Conversation` | `Map<id, convo>` | id、device_id、title、model_provider、model_name |
| `Message` | `Map<convId, msg[]>` | role、content、input_tokens、output_tokens、model_name |
| `FileTransfer` | `Map<id, transfer>` + `Map<id, Set<idx>>` 分片 | from/to_device、file_name、file_size、checksum、status |
| `ApiKey` | `Map<provider, ...>` | provider、encrypted_key、key_label |
| `TokenUsage` | 数组 | device_id、model_name、input/output_tokens、cost（按模型目录单价估算，美元 → 人民币汇率 7.2） |

**移动端本地库**（sqflite `ai_cast_hub.db` v1）：`conversations`、`messages` 两张表 + 2 个索引；SharedPreferences 存 device_uuid / transfer_key / server_url / chat_mode / recent_models / api_keys 等。

---

## 7. Android 原生层

### Kotlin 文件

| 文件 | 职责 |
|------|------|
| `MainActivity.kt` | 4 个 MethodChannel + 1 个 EventChannel：`ai_cast_hub/background`、`/file`（openFile、getExternalStorageRoot）、`/remote_control`、`/system_audio`、EventChannel `/system_audio/pcm`；`dispatchGestureSafe()` 统一手势下发 |
| `RemoteControlService.kt` | `AccessibilityService`。单例 `instance`；`isServiceConnected()` / `isEnabledInSettings()` / `describeDispatchState()`；手势 dispatch（tap/long_press/touch/swipe/scroll）；`performGlobalAction`（home/back/recent/power/screenshot）；`dispatchVolumeAdjust` |
| `SystemAudioCaptureManager.kt` | AudioPlaybackCapture → AudioRecord → PCM 采集线程（URGENT_AUDIO 优先级） |
| `MediaProjectionService.kt` | Android 14+ `mediaProjection` 型前台服务 |
| `BackgroundConnectionService.kt` | `dataSync` 型前台服务保活 + PARTIAL_WAKE_LOCK |

### 权限清单

`CAMERA` `INTERNET` `RECORD_AUDIO` `FOREGROUND_SERVICE` `FOREGROUND_SERVICE_MEDIA_PROJECTION` `FOREGROUND_SERVICE_DATA_SYNC` `WAKE_LOCK` `POST_NOTIFICATIONS` `MANAGE_EXTERNAL_STORAGE`

### 无障碍服务配置要点

| 属性 | 值 | 原因 |
|------|----|----|
| `canPerformGestures` | `true` | 否则 `dispatchGesture` 完全不可用 |
| `canRetrieveWindowContent` | `true` | 滚动节点查找的前提（API 36 只读，只能 XML 声明） |
| `canRequestTouchExplorationMode` | `false` | 开启会拦截点击 |
| `accessibilityEventTypes` | `typeAllMask` | — |

> ⚠️ 修改 `accessibility_service_config.xml` 后，手机上必须**关闭再重新打开**一次无障碍服务，否则系统不重读配置。
> ⚠️ `onServiceConnected()` 必须基于系统解析的 `serviceInfo` 做**增量修改**，整体覆盖会导致服务被系统解绑。

---

## 8. 目录结构

```
ai-cast-hub/
├── server/                      # Node.js 信令服务
│   └── src/
│       ├── index.js             # 唯一入口：中间件、WS、优雅关闭
│       ├── config/              # index.js(全局) + database.js
│       ├── models/              # Device / User / Conversation / Message / FileTransfer / ApiKey / TokenUsage
│       ├── routes/              # index / device / chat / model / file / stats
│       ├── modules/             # 扩展功能模块（各自独立路由 + 存储）
│       │   ├── chat-attachments/   # AI 对话附件上传 / 预览
│       │   ├── http-tool/         # HTTP 接口调试（目录 / 接口 / 记录）
│       │   ├── magnet-tool/       # 磁力下载（WebTorrent）
│       │   ├── markdown-tool/     # Markdown On
│       │   ├── message-archive/   # 消息留存
│       │   └── server-monitor/    # 服务监控（REST + /ws/monitor）
│       ├── services/
│       │   ├── ai/              # adapter + conversation + modelCatalog + pricing + tokenCounter + providerBase + providers×7
│       │   ├── webrtc/          # signaling / sessionManager / turnConfig
│       │   ├── sandbox/         # dockerManager / codeExecutor（未启用）
│       │   ├── cryptoService.js # AES-256-GCM
│       │   └── storage/         # tempCleanup
│       ├── middleware/          # requestAuth（登录 + 设备认证 + 数据归属）/ deviceAuth / errorHandler / rateLimiter
│       ├── ws/                  # index / handler / roomManager
│       └── utils/               # logger / validators / uid
│
├── pc-web/                      # Vue 3 PC 前端
│   └── src/
│       ├── views/               # Home / Chat / Cast / Message / MessageArchive / HttpTool
│       │                        # + tools/(Json / Timestamp / Text / Magnet / Markdown)
│       │                        # + server-monitor/(Dashboard / Services / ServiceDetail / Nginx / Audit / Settings)
│       ├── layout/              # MainLayout（侧边栏导航，移动端自动切换为汉堡菜单 + 浮层）
│       ├── components/          # common / cast / chat / file / monitor
│       ├── stores/              # device / cast / message / chat / file / ui / monitor
│       ├── composables/         # useWebSocket / useWebRTC / useCastReceiver /
│       │                        # useMessageTransfer / useDeviceConnect / usePcmPlayer / castQuality /
│       │                        # useAntiTheft / useMonitorWs
│       ├── api/                 # client / chat / device / model / stats / monitor / httpTool / magnetTool / markdownTool / messageArchive
│       └── utils/               # 纯函数工具（见 §3）+ md5.js
│
├── flutter-app/
│   ├── lib/
│   │   ├── main.dart / app.dart
│   │   ├── models/              # chat_message / conversation / device / file_transfer / message / cast_session
│   │   ├── providers/           # device / cast / message / chat / file
│   │   ├── services/            # 18 个（见 §3）
│   │   ├── screens/             # home / scan / cast / chat / message / file / settings / network-tools / http_tool / anti_theft
│   │   ├── widgets/             # cast / chat / common / file
│   │   └── utils/               # constants / extensions / model_config / file_download* / open_file*
│   └── android/app/src/main/
│       ├── kotlin/.../          # MainActivity / RemoteControlService / SystemAudioCaptureManager /
│       │                        # MediaProjectionService / BackgroundConnectionService
│       └── res/xml/             # accessibility_service_config.xml / file_paths.xml
│
├── deploy/                      # nginx / coturn / mysql / sandbox
├── docs/                        # 设计文档（mermaid）、android-release-signing.md、turn-deployment.md
├── scripts/check-turn.js        # STUN/TURN 可达性自检（UDP STUN Binding + TCP/TLS 建连）
├── .github/workflows/
│   ├── build_apk.yml            # push master 自动构建 Debug APK
│   └── release_apk.yml          # 手动触发：正式签名 Release APK/AAB
└── docker-compose.yml
```

---

## 9. 关键时间常量

| 常量 | 值 | 位置 |
|------|----|------|
| WS 心跳间隔 | 30s | server `ws/index.js`；两端一致 |
| WS 心跳超时 | 60s | 同上 |
| 离线宽限广播 | 8s | `OFFLINE_GRACE_MS` |
| 在线判定 | 5 分钟 | `Device.isOnline` |
| 自动解绑阈值 / 扫描周期 | 10 分钟 / 1 分钟 | `AUTO_UNBIND_THRESHOLD_MS` |
| 房间过期 / 清理周期 | 10 分钟 / 5 分钟 | sessionManager |
| 连接码有效期 | 5 分钟 | `PAIR_CODE_TTL` |
| 文件传输超时 | 30 分钟 | 两端 |
| `resume_state` 等待 | 10 秒 | 两端 |
| SSE 超时 | 300 秒 | `routes/chat.js` |
| 临时文件清理 | 1 小时 | tempCleanup |
| 长按判定 | 500ms | `CastReceiver.vue` |
| PCM 帧 | 20ms / 3528B | `SystemAudioCaptureManager` |
| 文件分片 | 64KB | `CHUNK_SIZE` |

---

## 10. 本地开发

### 前置

- Node.js 20 LTS
- Flutter 3.29（CI 版本）
- Android SDK（compileSdk 36）+ NDK 27.0.12077973

### 启动

```bash
# 1) 后端
cd server && npm install
cp ../.env.example .env     # 必须设置 ENCRYPTION_KEY
npm run dev                 # node --watch，端口 3000

# 2) PC Web（Vite，端口 5173，已代理 /api 与 /ws）
cd pc-web && npm install && npm run dev

# 3) Flutter
cd flutter-app && flutter pub get && flutter run
```

### 生成 ENCRYPTION_KEY

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 移动端调试

- 悬浮调试球（设置页开启）：实时日志 + 网络请求面板
- `flutter analyze` 静态检查（约 1 分钟，缓存后 4 秒）

### 运行测试

```bash
# 前端单测（vitest）
cd pc-web && npx vitest run

# 服务端单测（jest）
cd server && npx jest
```

### 真机验证清单

1. 手机开启「设置 → 无障碍 → AI-Cast-Hub」（首次或改过配置后需开关一次）
2. PC 首页生成连接码 → 手机 `/scan` 输入完成绑定
3. 投屏：App 点【开始投屏】→ 授予录屏权限 → Web `/cast` 出画面
4. 触控：Web 点画面 → 失败会按 `reason` 提示具体原因
5. 文件：`/message` 发送 → 观察「进度%（已收/总分片）」→ App 端【保存到 ai-cast-hub】

---

## 11. 部署

### 生产（当前线上方案）

```bash
# 云端拉取 + 构建前端 + 重启服务
cd /opt/workspace/ai-cast-hub
git pull origin master
cd pc-web && npm run build
pm2 restart ai-cast-server
```

- Nginx 直接托管 `pc-web/dist`，反代 `/api` 与 `/ws`（`/ws` 需升级头）
- PM2 守护 Node 进程
- 健康检查：`GET /api/v1/health`

```bash
# 一键部署
bash /opt/workspace/ai-cast-hub/deploy/restart.sh
```

> ⚠️ **小内存服务器（≤ 2GB 且无 swap）不要在业务高峰直接执行 `restart.sh`**。它包含 `pc-web` 的 `npm install` + `vite build`，曾导致整机内存 / IO 耗尽而 SSH 失联。推荐做法：**本地构建后只上传产物**，服务器只做轻量操作。
>
> ```bash
> # 本地：构建并打包
> cd pc-web && npm run build && tar czf /tmp/dist.tgz -C dist .
> scp /tmp/dist.tgz root@<server>:/tmp/
>
> # 服务器：拉代码 → 原子替换 dist → 重启后端（dist 被nginx直接托管，无需 reload）
> cd /opt/workspace/ai-cast-hub && git pull --ff-only
> mkdir -p /tmp/dist.new && tar xzf /tmp/dist.tgz -C /tmp/dist.new
> rm -rf pc-web/dist.old && mv pc-web/dist pc-web/dist.old && mv /tmp/dist.new pc-web/dist
> pm2 restart ai-cast-server
> curl -s http://localhost:3100/api/v1/health
> ```
>
> 只有 `server/package.json` 或 `package-lock.json` 发生变化时，才需要在服务器 `cd server && npm install`（同样建议避开高峰）。

### Docker

```bash
docker compose up -d        # 启动 server + nginx(+coturn/mysql，按 compose 配置)
```
`server/Dockerfile` 基于 `node:20-alpine`，只 `COPY src/`，内置 HEALTHCHECK。

### CI

push 到 `master` 自动触发 `.github/workflows/build_apk.yml`：

```
flutter build apk --debug --split-per-abi --target-platform android-arm64
→ artifact: Flutter-Debug-APK（含单个 app-arm64-v8a-debug.apk，保留 7 天）
```

> ⚠️ 不要在 `build.gradle.kts` 里加 `ndk.abiFilters` 来限制架构 —— 它与 `--split-per-abi` 自动设置的 `splits.abi` 冲突，会导致 `Conflicting configuration` 构建失败。单架构请用 `--target-platform android-arm64`。

---

## 12. 环境变量

| 变量 | 说明 | 默认 |
|------|------|------|
| `PORT` | 服务端口 | 3000 |
| `NODE_ENV` | development / production | development |
| `ENCRYPTION_KEY` | **必需**，64 个 hex 字符（32 字节），用于 AES-256-GCM 加密 API Key | — |
| `DB_MYSQL_*` | MySQL 连接信息（**当前未接入业务层**） | localhost:3306 |
| `TURN_SERVER` / `TURN_USERNAME` / `TURN_CREDENTIAL` | TURN 中继。`TURN_SERVER` 支持**逗号分隔的多传输方式**（如 `turn:h:3478?transport=udp,turn:h:3478?transport=tcp`），由 `turnConfig.js` 拆成 `urls` 数组下发。**未部署时三个都留空**，不要填 localhost 占位 | 空 |
| `SANDBOX_TIMEOUT_SEC` / `_MEMORY_MB` / `_CPU_COUNT` | 沙箱（未启用） | 120 / 512 / 1 |

> `DB_SQLITE_PATH` 在 `.env.example` 中存在但**无任何代码读取**，为历史残留。

---

## 13. 已知限制与死代码

### 限制

| 项 | 现状 | 影响 |
|----|------|------|
| **服务端持久化** | 设备与绑定关系落盘 `device-store.json`；扩展模块数据落盘 `server/data/<模块>/`；AI 会话 / 消息 / 文件传输记账仍是内存 Map，MySQL 连接池已建但业务层未接入 | **进程重启后 AI 对话历史与文件传输记账丢失**（设备配对关系保留） |
| **认证强度** | 设备接口的 `X-Transfer-Key` 仍为可选，register / pair-code 在白名单（投屏、消息链路保持原有方式）；AI、留存、文档、调试、磁力、监控等数据接口已要求登录并按用户隔离 | 设备接口仅适用可信环境，公网部署建议在前置网关加访问控制 |
| **P2P 打洞成功率** | 两端均已改为从 `/webrtc/config` 取 ICE 配置（STUN + TURN），不再硬编码 STUN；但企业网络若同时封 UDP 与 TCP:3478，仍需开启 `turns:`（见 turn-deployment.md §9.4） | P2P 打不通时自动回落 TURN 中继：能用，但延迟/带宽不如直连，投屏清晰度可能降档 |
| **浏览器 mDNS 候选** | Chrome 未获媒体授权时会把局域网 IP 匿名化成 `xxxx.local`，Android 端 libwebrtc 不解析 mDNS 候选 | 同一局域网内无法利用 host 候选直连，只能靠 srflx 回环或 TURN |
| **系统音频** | AudioPlaybackCapture 只能采「允许被捕获的应用播放声」 | 通知音/键盘音/系统 UI 音/DRM 内容采集不到（Android 硬限制） |
| **FLAC/DRM** | 目标 App 用 `FLAG_SECURE` 时 | 手势被系统忽略，无法远程控制 |
| **文件内存占用** | 发送端整文件读入内存计算 MD5 | 超大文件有 OOM 风险；且保存后沙盒+公共目录双份占用 |
| **房间过期** | `roomManager.cleanupExpired` 只看 `createdAt`，不检查是否仍有活跃成员 | 超过 10 分钟的长连接会话会被强制关闭 |

### 死代码 / 未启用

| 文件 | 说明 |
|------|------|
| `server/src/services/sandbox/*` | 代码沙箱（Dockerode）完整实现，**无任何路由或 WS 引用** |
| `pc-web/src/composables/useSSE.js` | ChatView 实际走 `api/chat.js` + store |
| `pc-web/src/composables/useFileTransfer.js` | 旧版文件接收，已被 `useMessageTransfer` 取代 |
| `pc-web/src/components/file/FileReceivePanel.vue` | 未被任何视图引用 |
| `flutter-app` 的 `mobile_scanner` | 依赖已声明，扫码已改为手输 6 位码 |
| `riverpod_generator` / `riverpod_annotation` | 已声明，无 `.g.dart` 生成物 |
| `@vueuse/core` / `qrcode`（pc-web）、`uuid`（server） | 已声明但无代码引用 |
| `jest`（server） | 被 `server/src/__tests__/*.test.js` 使用，但 `package.json` 没有 `test` 脚本，需手动 `npx jest` |

---

## 附：排障速查

| 现象 | 优先检查 |
|------|---------|
| WS 连不上，closeCode 4003 | 设备未带 transferKey 或 key 不匹配；确认 `/device/register` 后存了新下发的 key |
| 投屏无画面 | 手机是否授予录屏权限；Android 14+ 是否起了 FGS；ICE 是否连通 |
| 点击画面没反应 | Web 黄条/`control_result.reason`；九成是「设置已开启但实例未绑定」→ 关闭再重开无障碍 |
| 无系统声音 | Android 10+；投屏时是否点了「允许屏幕录制」；Web 是否点过画面解锁 AudioContext；目标音源是否禁止捕获 |
| 文件传到一半卡住 | 30 分钟超时；重连后应自动发 `file_resume_request` 续传，检查对端是否还持有 `_chunkSends` |
| 文件校验失败 | 大小不符或 MD5 不一致 → UI 明示「文件已损坏」，需重新发送 |

### 2026-12-23 文档与画板大批量优化
- **Markdown On**：全选粘贴自动提取首行一级标题为文档标题；行前块类型图标（T/H1/表格/画板/图片/文本绘图）与常驻悬浮菜单（文字/标题/表格/块操作，均含上方/下方插入，长按拖拽移动块）；＋号插入菜单基础模块平铺、表格悬停尺寸选择、文本绘图入口；目录树去除时间小字、恢复目录行新建按钮；Mermaid `sequenceDiagram`/`flowchart` 自动渲染为左代码右图双栏文本绘图块（视图切换：代码和图表/仅代码/仅图表、放大预览 Ctrl+滚轮缩放）；全选删除清空全文、刷新保留当前文档。
- **画板**：思维导图/树形图（横列/竖列、增删子节点、收缩展开）；UML 6 种关系样式（继承/实现/关联/聚合/组合/依赖）带用法提示，类/枚举/接口三类可编辑图形（名称/属性/枚举值/值槽/方法增删改，字体与背景色）；角色/生命线/角色生命线图形与基础图形独立连线；图形边缘悬停仅红点拖拽拉线；新建图形无默认文字；水平/垂直分割线实线虚线切换；全部可编辑图形与自动保存、SVG 导出一致。

### 2026-12-23 文本绘图编辑器、连线几何与思维导图深度优化
- **文本绘图**：左代码区改为可编辑 textarea（文本光标 I、实时刷新右侧图与 Markdown 源码、仅展示代码视图同样可编辑），禁止横向扩展滚动；行前菜单锚定对应行，插入段落自动滚动定位；＋号插入菜单分「基础模块」（平铺紧凑）与「图表模块」（每行列一个，表格悬停显示尺寸选择面板）；目录树与文档按统一 sortOrder 混排、拖拽同步两套序列。
- **画板连线**：纯正交折线路由（末段严格垂直接入目标边、不自交）、编辑器补齐 UML 四种箭头 marker 并在右侧连接属性增加 UML 分组、端点可拖动重连、拖线/拖端点显示水平垂直对齐虚线、分割线图形移除且不参与自动连线、独立连接线选中展示连接属性并支持 UML 样式。
- **生命线 / UML / 思维导图**：生命线上下分离（顶部对象框/角色固定像素，下方虚线随高度伸缩，双击编辑对象框文字）；类/枚举/接口默认填充示例内容，类图模板覆盖全部 6 种 UML 关系与枚举；思维导图独立分组（横列/竖列/树形图），节点增删折叠后自动树形布局不重叠、曲线连接、根/子差异化配色。

### 2026-12-24 文档行首拖拽排序与画板连接线交互完善
- **Markdown On 文档**：行首按钮鼠标左键长按拖动选中内容 / 整块到文章内任意位置（短按仍弹原菜单）；默认整块、已有选区则拖整选区覆盖的顶层块，完整保留段落 / 标题 / 列表 / 任务列表 / 引用 / 代码块 / 表格 / 画板 / 文本绘图 / 图片格式与数据；拖动时半透明预览浮层 + 顶层块边界落位指示线（原位置 noop 灰显、取消态红显），接近上下边缘自动滚动；Esc / 拖出编辑器范围松开取消，拖回原位无重复无结构变化；完成后同步大纲并自动保存，刷新顺序保持；与右键长按拖动、短按菜单互不冲突（纯逻辑抽离于 `pc-web/src/utils/mdBlockDrag.js`）。
- **画板 · 连接线方向键微调**：选中连线后方向键 1px、Shift+方向键 10px 调整位置并阻止页面滚动；普通连线调整路径偏移且端点吸附 / 正交折线 / 标签 / 箭头 / 命中区同步，独立连接线整体平移保持两端相对位置；移动后自动保存并保持刷新有效。
- **画板 · 独立连接线**：按连接线交互（无四边 ＋ 号 / 连接点 / 缩放旋转手柄，仅两端端点控制点），端点拖拽吸附最近合法锚点或拖到空白保持自由端点，可分别连接不同或同一图形；双端连接不同图形转为普通连线并保留文字 / 线型 / UML / 起止箭头 / 路由 / 偏移；连接属性面板与普通连线布局一致；普通连线与独立连接线连接属性均新增「起点箭头」开关，箭头方向规则在连接图形时由外部指向内部、未连接时沿线条自身方向，切换样式 / 类型 / UML / 重连 / 移动 / 缩放后实时同步，保存 / 刷新 / SVG PNG 导出 / 栅格化保持一致。
- **画板 · 靠近自动连线**：工具栏「靠近自动连线」下方补充浅灰小字「图形已有连接线时不触发自动连线」；图形已存在任意普通连线或被独立连接线吸附时，不显示自动连线提示 / 虚影、不创建连接，拖拽经过同样不触发；关闭画板时释放背景编辑区焦点，避免方向键等快捷键被遮挡。
- **测试**：新增 `mdBlockDrag.spec.js`、`boardLineNode.spec.js`；Vitest 224 项、服务端 Jest 134 项通过；浏览器 CDP QA 本轮 31/31 通过（另回归上一轮 20/20）。

### 2026-12-24 独立连接线统一渲染、全选粘贴识别标题与编辑体验修复
- **画板 · 独立连接线图形**：所有独立连接线（自由线 / 单端吸附 / 双端不同图形 / 双端同图形）统一按世界坐标由覆盖层渲染路径、选中态、虚线、标签、箭头与命中区（`lineNodeRenderGeometry`），随缩放/平移/图形移动实时同步；选中后仅显示两端端点控制点（线头/线尾）且置于 `board-world` 内坐标完全重合，可拖到任意位置、吸附图形或拖到空白保持自由端点，方向键整体平移不变；属性面板去除 UML 样式入口，仅保留 6 种线条样式与起点/终点箭头开关；默认不显示起终点箭头，显式勾选才渲染；携带 `uml` 的历史数据默认在终点渲染对应 UML 形态（编辑器与导出均支持空心三角 / 开放箭头 / 空心菱形 / 实心菱形 marker，颜色随线色 `context-stroke`）；双端吸附不同图形转普通连线继续保留文字 / 线型 / 箭头 / 路由 / 偏移。
- **Markdown On · 全选粘贴识别标题**：Ctrl+A 全选（标题+正文）后粘贴文本时整篇替换并自动识别标题行（`# 标题`、Setext 标题、首行纯标题；列表 / 引用 / 代码块 / 表格 / 多级标题 / 完整句末标点长句不误判），标题写入文档标题，其余 Markdown 正常渲染进正文并自动保存（纯函数 `extractPastedTitleAndBody` 抽至 `utils/markdownTool.js`）。
- **Markdown On · 新建代码块样式**：插入代码块即生成带 `<br>` 占位的 `<pre data-lang><code>`，配合 `min-height: 48px` 与透明 `code` 样式，新建时即呈现完整深色背景 / 圆角 / 高度，写入正文前后样式一致。
- **Markdown On · 行首按钮**：文档容器增加左侧留白并调整行首按钮偏移，按钮与正文、表格等块内容不再重合；行首按钮改为按住并移动超过 4px 即进入拖拽（无需长按等待），未移动松开仍弹出操作菜单。
- **测试**：`boardLineNode.spec.js`、`markdownTool.spec.js` 补齐默认无箭头 / 显式箭头 / UML 空心三角 / 渲染几何 / 箭头转换 / 标题识别用例；Vitest 233 项、服务端 Jest 134 项通过；浏览器 CDP QA `r32-drag-line.mjs` 39/39、`r31-full-check.mjs` 20/20 通过。

### 2026-12-30 移动端菜单与弹层适配、PC 文档/画板/图片交互与品牌细节
- **移动端菜单**：小屏非朴素主题点击一级菜单不跳转、仅在视口内展开二级菜单（`position: fixed` + 依据上下可用空间自动向上/下展开 + 最大高度限高内部滚动，底项可滚到并可点）；菜单栏保持展开直到点击菜单栏外部或菜单按钮；小屏去除菜单展开/收起的星尘坍缩特效（桌面端保留）；修复小屏 `.star-stage` 的 `translateY(-50%)` 使 fixed 子元素错位的问题。
- **朴素主题抽屉**：不透明深色背景（`#1e293b`）、合理层级与阴影分隔、移动端遮罩层、顶部标题与关闭按钮，点击遮罩/关闭按钮/菜单外部均可收起；抽屉宽度、最大宽度、内边距与底部安全区适配手机。
- **移动端弹层与页面**：HTTP 接口调试小屏发送按钮整行换行展示；磁力链接下载历史弹窗改为全屏层 + 主题不透明面板，头部固定、列表独立滚动、历史项列布局不再重叠；消息留存文件预览 PDF 可正常显示并支持下载；图片预览支持双指捏合缩放；AI 对话小屏工具栏默认折叠次要参数，消息区占满剩余高度；各弹层统一处理顶部状态栏、底部安全区与 `100dvh` 高度。
- **PC 端消息留存**：删除文件后对应消息标识「已删除」；右键/更多菜单「复制图片」统一转为 PNG 写入剪贴板（修复 JPEG 不支持 `Clipboard.write` 报错）。
- **PC 端 Markdown On 画板**：点击「插入画板」即插入文档并打开编辑器（取消保留已插入画板）；文档内画板默认按画布居中展示，拖动节点/连线或右键拖动平移后写入 `view.pinned/pan` 并按调整后位置展示与持久化；打开/关闭编辑器与聚焦光标时保持文档滚动位置不跳回文首。
- **PC 端 Markdown On 行前插入**：行前「＋」插入所有基础模块（文本/标题/列表/任务/引用/代码/高亮/链接等）、画板与图片后自动补可编辑空段落，光标可直接继续输入。
- **界面细节**：移除首次访问/登录后「点此切换主题」流光胶囊特效组件（保留引导状态逻辑，不再渲染浮层）；站点 favicon 更换为与顶栏 `brand-mark` 一致的圆角深底三竖条青色信号图标（`pc-web/public/favicon.svg`）；鼠标拖尾光束「拖尾寿命」默认值由 0.55s 调整为 0.2s（用户自定义值仍按持久化参数生效）。
- **测试**：Vitest 347 项、服务端 Jest 136 项全部通过，`vite build` 正常；CDP 探针覆盖 390×844 / 390×520 / 1600×900 下菜单二级展开与滚动、朴素抽屉、磁力历史、PDF 预览、双指缩放、聊天工具栏、图片复制、画板居中/拖动/平移持久化与行前插入换行。
