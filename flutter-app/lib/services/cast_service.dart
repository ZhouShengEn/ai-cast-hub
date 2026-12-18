import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as webrtc;

import 'websocket_service.dart';
import 'webrtc_service.dart';
import 'screen_capture_service.dart';
import 'camera_capture_service.dart';
import 'remote_control_service.dart';
import 'system_audio_service.dart';
import 'api_client.dart';
import 'debug_service.dart';
import '../models/cast_session.dart';

/// 安全截取 ID 用于日志（避免 substring RangeError）
String _safeId(String? id) {
  if (id == null || id.isEmpty) return '(空)';
  if (id.length <= 8) return id;
  return '${id.substring(0, 8)}...';
}

/// 投屏调试日志
void _castLog(String msg, {LogLevel level = LogLevel.debug}) {
  debugPrint('[Cast] $msg');
  DebugService().log('[Cast] $msg', level: level);
}

/// 投屏服务
///
/// 管理投屏会话生命周期：房间创建、屏幕捕获、WebRTC 信令、房间管理。
///
/// 信令流程:
/// 1. App 发送 create_room → 服务器创建房间并通知 PC (room_invitation)
/// 2. App 收到 room_created（含真实 roomId）
/// 3. PC 收到 room_invitation → 发送 join_room → 服务器通知 App (peer_joined)
/// 4. App 收到 peer_joined → 捕获屏幕 → 添加轨道 → 创建 offer → 发送 offer
/// 5. PC 收到 offer → 创建 answer → 发送 answer
/// 6. 双方交换 ICE 候选 → 连接建立
class CastService {
  final WebSocketService _ws = WebSocketService.instance;
  final WebrtcService _webrtc = WebrtcService();
  final ScreenCaptureService _screenCapture = ScreenCaptureService();
  final CameraCaptureService _cameraCapture = CameraCaptureService();
  final SystemAudioService _systemAudio = SystemAudioService();

  StreamSubscription? _wsSubscription;

  /// 系统内录 PCM 转发订阅
  StreamSubscription<Uint8List>? _pcmSubscription;

  /// 音频旁路 DataChannel（PCM 二进制帧经此下发到 Web）
  webrtc.RTCDataChannel? _audioChannel;

  /// 系统内录是否已开启（由 Web 端开关控制）
  bool _systemAudioEnabled = false;

  /// PCM 转发失败是否已打过日志（避免高频刷屏）
  bool _pcmErrorLogged = false;
  CastSession? _currentSession;
  bool _isDisposed = false;
  String _captureMode = 'screen'; // 'screen' | 'camera'
  bool _cameraFacing = true; // true=前置, false=后置
  /// 摄像头模式下是否同步采集麦克风音频
  bool _cameraWithAudio = true;

  /// 用于等待 room_created 消息
  Completer<String>? _roomCreatedCompleter;

  /// 用于等待 peer_joined 消息
  Completer<void>? _peerJoinedCompleter;

  /// 远端 SDP(answer) 是否已应用。
  /// 投屏时序里 App 作为 offer 方，PC 的 answer 与它的 ICE 候选几乎是同时发来的，
  /// 候选常常「先于 answer」到达。若此时还没 setRemoteDescription，libwebrtc 会直接丢弃
  /// 这些候选，导致 ICE 协商慢（要等另一端候选或重试用时）甚至失败、需要重投。
  /// 这里把先到的候选缓存起来，answer 应用后再补加，显著提升一次投屏成功率与速度。
  bool _remoteDescriptionSet = false;
  final List<Map<String, dynamic>> _pendingRemoteCandidates = [];

  /// 状态变化回调
  void Function(String status)? onStatusChanged;

  /// 错误回调
  void Function(String error)? onError;

  /// 远程控制指令回调
  /// 执行一条远程控制指令，返回是否被系统受理（供上层回执失败原因）
  Future<bool> Function(Map<String, dynamic> command)? onControlCommand;

  /// 当前投屏会话
  CastSession? get currentSession => _currentSession;

  /// 视频帧看门狗：连接建立后若持续无帧输出则判定黑屏并尝试自愈
  Timer? _frameWatchTimer;
  int _lastFramesEncoded = -1;
  DateTime _lastFrameProgressAt = DateTime.now();
  int _frameRetryCount = 0;

  StreamSubscription? _dcSubscription;
  StreamSubscription? _remoteDcSubscription;
  Future<void>? _cleanupFuture;

  // ---- 投屏会话管理 ----

  /// 创建投屏会话
  /// [pcDeviceId] 目标 PC 设备的 UUID
  /// [captureMode] 'screen'（投屏）或 'camera'（手机摄像）
  /// [frontCamera] 摄像头模式下 true=前置, false=后置
  /// [withAudio] 摄像头模式下是否同步采集麦克风音频（默认开启）
  Future<CastSession> createCastSession(
    String pcDeviceId, {
    String captureMode = 'screen',
    bool frontCamera = true,
    bool withAudio = true,
  }) async {
    _captureMode = captureMode;
    _cameraFacing = frontCamera;
    _cameraWithAudio = withAudio;
    // 清理上一轮可能残留的订阅/通道（避免重复会话时旧监听继续处理消息）
    try { await _wsSubscription?.cancel(); } catch (_) {}
    _wsSubscription = null;
    try { await _dcSubscription?.cancel(); } catch (_) {}
    _dcSubscription = null;
    try { await _remoteDcSubscription?.cancel(); } catch (_) {}
    _remoteDcSubscription = null;
    try { await _audioChannel?.close(); } catch (_) {}
    _audioChannel = null;
    _roomCreatedCompleter = null;
    _peerJoinedCompleter = null;
    // 新一轮会话：复位 ICE 候选缓存状态（避免沿用上一次残留的候选）
    _remoteDescriptionSet = false;
    _pendingRemoteCandidates.clear();
    _castLog('═══════════════════════════════════════════');
    _castLog(
        '开始创建投屏会话, 目标PC: ${_safeId(pcDeviceId)}, 模式: $_captureMode'
        '${captureMode == 'camera' ? ', 音频: ${withAudio ? "开" : "关"}' : ''}',
        level: LogLevel.info);
    _isDisposed = false;

    try {
      // 0. 确保 WebSocket 已连接
      _castLog('步骤0: 确保WebSocket已连接...');
      await _ensureWebSocketConnected();
      _castLog('步骤0: WebSocket已连接 ✓');

      // 1. 从服务器获取 ICE 配置（STUN/TURN）
      _castLog('步骤1: 获取ICE配置...');
      final iceServers = await _fetchIceServers();
      _castLog('步骤1: ICE配置已获取, servers=${iceServers.length}');

      // 2. 创建 WebRTC PeerConnection
      _castLog('步骤2: 创建PeerConnection...');
      await _webrtc.createPeerConnection({
        'iceServers': iceServers,
        // Android 硬件编码偏好：H.264 优先以降低功耗
        'sdpSemantics': 'unified-plan',
      });
      // 设置 H.264 视频编码偏好（Android 硬编码支持，降低功耗提升帧率）
      await _webrtc.setH264Preference();
      _castLog('步骤2: PeerConnection已创建 ✓');

      // 3. 设置 ICE 候选回调和断开回调
      _castLog('步骤3: 设置ICE回调');
      // 仅 failed/closed 才销毁会话；disconnected 是「可恢复的瞬时断开」
      // （WiFi 抖动、ICE consent 短暂失败）。若在此也拆会话，重连后 DataChannel 已关、
      // _isDisposed 仍为 true，Web 端所有控制指令（含系统音频开关、画质切换）都会
      // 被 _handleDataChannelMessage 静默 return —— 表现就是「重连后按钮无响应」。
      _webrtc.onIceDisconnected((state) {
        _castLog('ICE连接状态: $state', level: LogLevel.warn);
        if (state == 'disconnected') {
          // ICE 瞬时断开（可恢复）：只通知 UI 断连，保留会话与控制通道
          _castLog('ICE 瞬时断开（可恢复），保留会话与控制通道', level: LogLevel.warn);
          _updateSessionStatus('disconnected');
          return;
        }
        // 不可恢复：发 'closed' 通知 Provider 彻底重置（区别于可恢复的 'disconnected'）
        _castLog('ICE连接不可恢复，清理投屏状态', level: LogLevel.warn);
        _isDisposed = true;
        _updateSessionStatus('closed');
        unawaited(_cleanupResources());
      });
      _webrtc.onIceCandidate((candidate) {
        if (_currentSession == null || _isDisposed) return;
        final candStr = candidate.candidate ?? '';
        final candShort =
            candStr.length > 40 ? '${candStr.substring(0, 40)}...' : candStr;
        _castLog('ICE候选: $candShort', level: LogLevel.debug);
        _ws.send({
          'type': 'signal',
          'roomId': _currentSession!.roomId,
          'payload': {
            'signalType': 'ice_candidate',
            'candidate': {
              'candidate': candidate.candidate,
              'sdpMid': candidate.sdpMid,
              'sdpMLineIndex': candidate.sdpMLineIndex,
            },
          },
        });
      });

      // 4. 开始监听 WS 消息（在发送 create_room 之前）
      _castLog('步骤4: 开始监听WS消息');
      _wsSubscription = _ws.messages.listen(_handleMessage);

      // 4.5. 监听远端DataChannel创建（PC端会创建control通道）
      _remoteDcSubscription = _webrtc.onRemoteDataChannel.listen((channel) {
        _castLog('收到远端DataChannel: ${channel.label}，设置消息监听');
        // 远端DataChannel的消息会通过onDataChannelMessage传递
      });

      // 4.6. 监听 DataChannel 消息（远程控制指令）
      _dcSubscription =
          _webrtc.onDataChannelMessage.listen(_handleDataChannelMessage);

      // 5. 发送 create_room，等待 room_created 响应
      _castLog('步骤5: 发送create_room...');
      _roomCreatedCompleter = Completer<String>();

      final sent = _ws.send({
        'type': 'create_room',
        'payload': {
          'targetDeviceUuid': pcDeviceId,
          'type': 'cast',
        },
      });
      _castLog('步骤5: create_room发送${sent ? "成功" : "失败"}，等待room_created...');

      final roomId = await _roomCreatedCompleter!.future.timeout(
        const Duration(seconds: 10),
        onTimeout: () => throw TimeoutException(
          '等待 room_created 超时\n'
          '可能原因:\n'
          '1. 服务器收到 create_room 但 PC 端不在线\n'
          '2. 服务器没有正确响应\n'
          '请查看 Flutter 控制台的 [WS] 日志确认消息收发情况',
        ),
      );

      _castLog('步骤5: 收到room_created, roomId=$roomId ✓');

      _currentSession = CastSession(
        roomId: roomId,
        pcDeviceId: pcDeviceId,
        status: 'connecting',
      );

      // 6. 等待 PC 加入房间 (peer_joined)
      _castLog('步骤6: 等待PC加入房间(peer_joined)...');
      _peerJoinedCompleter = Completer<void>();
      await _peerJoinedCompleter!.future.timeout(
        const Duration(seconds: 30),
        onTimeout: () => throw TimeoutException(
          '等待 PC 加入房间超时\n'
          '可能原因:\n'
          '1. PC 端未打开投屏接收页面\n'
          '2. PC 端 WebSocket 未连接',
        ),
      );
      _castLog('步骤6: peer_joined ✓');

      // 7. 根据模式捕获画面（屏幕或摄像头）
      _castLog('步骤7: 开始$_captureMode捕获...', level: LogLevel.info);
      onStatusChanged?.call('capturing');
      webrtc.MediaStream stream;
      try {
        stream = _captureMode == 'camera'
            ? await _cameraCapture.startCapture(
                frontCamera: _cameraFacing,
                withAudio: _cameraWithAudio,
              )
            : await _screenCapture.startCapture();
      } catch (captureError) {
        _castLog('步骤7: 捕获失败: $captureError', level: LogLevel.error);
        throw Exception('屏幕捕获失败: $captureError\n\n'
            '常见原因：\n'
            '1. 未授予屏幕录制权限\n'
            '2. 应用在后台运行（需要在前台）\n'
            '3. 系统版本不支持（Android 5.0+）\n'
            '请返回重试或检查系统设置');
      }
      final tracks = stream.getTracks();
      _castLog('步骤7: $_captureMode捕获完成, tracks=${tracks.length}',
          level: LogLevel.info);
      for (final t in tracks) {
        _castLog(
            '  track: kind=${t.kind}, enabled=${t.enabled}, muted=${t.muted}, id=${_safeId(t.id)}');
      }

      // 验证至少有一个视频轨道
      final videoTracks = tracks.where((t) => t.kind == 'video').toList();
      if (videoTracks.isEmpty) {
        _castLog('⚠ 未捕获到视频轨道，投屏将显示黑屏', level: LogLevel.error);
        throw Exception('屏幕捕获失败：未获取到视频轨道\n'
            '请确认已授权屏幕录制权限\n'
            '（Android: 请在系统录屏弹窗中选择“立即开始”）');
      }
      // 音频轨统计（摄像头模式下用于确认声音是否会被同步到 Web 端）
      final audioTracks = tracks.where((t) => t.kind == 'audio').toList();
      if (_captureMode == 'camera') {
        _castLog(
            '音频轨: ${audioTracks.length}'
            '${audioTracks.isEmpty ? " ⚠ 对端将听不到声音" : " ✓"}',
            level: audioTracks.isEmpty ? LogLevel.warn : LogLevel.info);
      }

      // 8. 将屏幕轨道添加到 PeerConnection
      _castLog('步骤8: 添加轨道到PeerConnection (视频轨: ${videoTracks.length})...');
      await _webrtc.addStream(stream);
      _castLog('步骤8: 轨道已添加 ✓');

      // 手机端是 offer 发起方，控制通道也必须在 createOffer() 前由手机端创建，
      // 否则 SDP 不包含 datachannel 的 m=application，Web 应答端无法补加。
      final controlChannel = await _webrtc.createDataChannel('control');
      _castLog('步骤8: 远程控制DataChannel已创建, state=${controlChannel.state}');

      // 系统内录音频通道：同样必须在 createOffer() 前创建，否则 SDP 中不含该通道。
      // 音频走「不保序 + 100ms 有限重传」：实时音频宁可丢包，也不要等待重传，
      // 否则一个丢包会把后续帧全堵住，听感是卡顿而不是轻微失真。
      _audioChannel = await _webrtc.createAuxDataChannel(
        'audio',
        ordered: false,
        maxRetransmitTime: 100,
      );
      _castLog('步骤8: 音频DataChannel已创建, state=${_audioChannel?.state}');

      // 9. 创建 offer 并发送
      _castLog('步骤9: 创建并发送offer...', level: LogLevel.info);
      final offer = await _webrtc.createOffer();
      _ws.send({
        'type': 'signal',
        'roomId': roomId,
        'payload': {
          'signalType': 'offer',
          'sdp': offer.sdp,
        },
      });
      _castLog('步骤9: offer已发送 ✓ SDP长度=${offer.sdp?.length ?? 0}',
          level: LogLevel.info);
      _castLog('═══════════════════════════════════════════',
          level: LogLevel.info);

      return _currentSession!;
    } catch (e) {
      // 失败时清理 WS 订阅、WebRTC 资源和捕获资源（含 MediaProjection 前台服务），避免泄漏
      _castLog('创建会话失败，清理资源: $e', level: LogLevel.error);
      _isDisposed = true;
      await _cleanupResources();
      _roomCreatedCompleter = null;
      _peerJoinedCompleter = null;
      _currentSession = null;
      rethrow;
    }
  }

  /// 结束投屏会话
  Future<void> endCastSession() async {
    _castLog('结束投屏会话', level: LogLevel.info);
    _isDisposed = true;

    if (_currentSession != null) {
      _ws.send({
        'type': 'close_room',
        'roomId': _currentSession!.roomId,
      });
    }

    await _cleanupResources();

    if (_currentSession != null) {
      _currentSession = CastSession(
        roomId: _currentSession!.roomId,
        pcDeviceId: _currentSession!.pcDeviceId,
        status: 'disconnected',
      );
    }
  }

  // ---- WebSocket 消息处理 ----

  void _handleMessage(Map<String, dynamic> message) {
    if (_isDisposed) return;

    final type = message['type'] as String?;
    _castLog('收到WS消息: type=$type', level: LogLevel.debug);

    switch (type) {
      case 'room_created':
        _onRoomCreated(message);
        break;
      case 'peer_joined':
        _onPeerJoined(message);
        break;
      case 'signal':
        _onSignal(message);
        break;
      case 'room_closed':
      case 'peer_disconnected':
        _onRoomClosed(message);
        break;
    }
  }

  // ---- 内部方法 ----

  /// 从服务器获取 ICE 服务器配置（STUN/TURN）
  Future<List<Map<String, dynamic>>> _fetchIceServers() async {
    try {
      final data = await ApiClient.instance.get('/webrtc/config');
      if (data is Map<String, dynamic> && data.containsKey('iceServers')) {
        final servers = data['iceServers'] as List<dynamic>;
        _castLog('从服务器获取ICE配置: ${servers.length}个服务器');
        return servers.cast<Map<String, dynamic>>();
      }
    } catch (e) {
      _castLog('获取ICE配置失败，使用默认STUN: $e', level: LogLevel.warn);
    }
    // 降级到 Google 公共 STUN
    return [
      {
        'urls': [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302'
        ]
      },
    ];
  }

  /// 确保 WebSocket 已连接
  Future<void> _ensureWebSocketConnected() async {
    if (_ws.connectionState != WsConnectionState.connected) {
      _castLog('WebSocket未连接，开始连接...');
      await _ws.connect().timeout(
            const Duration(seconds: 10),
            onTimeout: () => throw TimeoutException(
              'WebSocket 连接超时，请检查服务器是否在 http://localhost:3000 运行',
            ),
          );
      _castLog('WebSocket连接成功');
    }
  }

  void _onRoomCreated(Map<String, dynamic> message) {
    final roomId = message['roomId'] as String?;
    _castLog('收到room_created: roomId=$roomId', level: LogLevel.info);
    if (roomId != null &&
        _roomCreatedCompleter != null &&
        !_roomCreatedCompleter!.isCompleted) {
      _roomCreatedCompleter!.complete(roomId);
    }
  }

  void _onPeerJoined(Map<String, dynamic> message) {
    _castLog('收到peer_joined', level: LogLevel.info);
    if (_peerJoinedCompleter != null && !_peerJoinedCompleter!.isCompleted) {
      _peerJoinedCompleter!.complete();
    }
  }

  Future<void> _onSignal(Map<String, dynamic> message) async {
    final roomId = message['roomId'] as String?;
    if (roomId != _currentSession?.roomId) {
      _castLog('signal roomId不匹配: $roomId != ${_currentSession?.roomId}',
          level: LogLevel.warn);
      return;
    }

    final payload = message['payload'] as Map<String, dynamic>?;
    if (payload == null) return;

    final signalType =
        payload['signalType'] as String? ?? payload['type'] as String?;
    _castLog('收到signal: $signalType', level: LogLevel.debug);

    switch (signalType) {
      case 'answer':
        _castLog('收到PC的answer，设置远程SDP', level: LogLevel.info);
        // 必须先 await setRemoteDescription 成功再标记已连接：
        // 否则 SDP 不匹配/会话已被并发清理时，会在「没建连」的状态卡死且无法自愈。
        try {
          await _webrtc.handleAnswer(payload['sdp'] as String);
          // answer 已应用：标记远端描述就绪，并补加此前先于 answer 到达的 ICE 候选
          _remoteDescriptionSet = true;
          _flushPendingRemoteCandidates();
          _updateSessionStatus('connected');
          _castLog('✅ 投屏连接已建立!', level: LogLevel.info);
          // 投屏建立后立刻做三件事：
          // 1) 强制重新校验无障碍服务是否真正可用，并把真实状态推给 Web 端
          //    （避免「显示已开启、点了没反应」的误导）
          // 2) 启动视频帧看门狗，5 秒无帧即判定黑屏并自愈
          // 3) 屏幕模式下自动开启系统内录
          unawaited(_reportRemoteControlStatus());
          _startVideoFrameWatch();
          // 投屏建立后自动开启系统音频采集（用户仍需在手机上确认授权弹窗）。
          //
          // 仅【屏幕投屏】模式才开：摄像头模式走的是麦克风（getUserMedia 的 audio 约束），
          // 根本不需要 MediaProjection。之前这里无条件开启，导致开摄像头也会弹出
          // 「录制投射屏幕」系统授权，用户授予后又在摄像头场景下启动 AudioRecord 而崩溃。
          if (_captureMode == 'screen') {
            unawaited(_autoStartSystemAudio());
          } else {
            _castLog('摄像头模式：跳过系统内录（音源为麦克风）', level: LogLevel.info);
          }
        } catch (e) {
          _castLog('设置远端 SDP 失败: $e', level: LogLevel.error);
          _updateSessionStatus('disconnected');
          unawaited(_cleanupResources());
        }
        break;
      case 'ice_candidate':
        _castLog('收到PC的ice_candidate', level: LogLevel.debug);
        // 候选先于 answer 到达：先缓存，待 answer 应用后由 _flushPendingRemoteCandidates 补加，
        // 避免 libwebrtc 在「无远端描述」时直接丢弃候选（投屏慢/失败的主因）。
        if (!_remoteDescriptionSet) {
          final cand = payload['candidate'] as Map<String, dynamic>?;
          if (cand != null) {
            _pendingRemoteCandidates.add(cand);
            _castLog('ICE候选先于answer到达，已缓存(${_pendingRemoteCandidates.length})',
                level: LogLevel.debug);
          }
          break;
        }
        _webrtc
            .handleIceCandidate(payload['candidate'] as Map<String, dynamic>);
        break;
      default:
        _castLog('未知signalType: $signalType', level: LogLevel.warn);
    }
  }

  void _onRoomClosed(Map<String, dynamic> message) {
    _castLog('收到room_closed, 投屏结束', level: LogLevel.warn);
    _isDisposed = true;
    // 房间关闭=会话真正结束，发 'closed' 让 Provider 完全重置
    _updateSessionStatus('closed');
    unawaited(_cleanupResources());
  }

  /// answer 应用后补加此前先于 answer 到达的远端 ICE 候选，
  /// 避免「候选先于 remote description 被丢弃」导致的投屏慢/失败。
  void _flushPendingRemoteCandidates() {
    if (_pendingRemoteCandidates.isEmpty) return;
    _castLog('answer 已应用，补加 ${_pendingRemoteCandidates.length} 个缓存 ICE 候选',
        level: LogLevel.info);
    for (final c in _pendingRemoteCandidates) {
      try {
        _webrtc.handleIceCandidate(c);
      } catch (e) {
        _castLog('补加缓存 ICE 候选失败: $e', level: LogLevel.warn);
      }
    }
    _pendingRemoteCandidates.clear();
  }

  void _handleDataChannelMessage(webrtc.RTCDataChannelMessage message) {
    if (_isDisposed) return;
    try {
      final data = jsonDecode(message.text) as Map<String, dynamic>;
      final type = data['type'] as String?;
      _castLog('收到控制指令: $type', level: LogLevel.info);

      // 以下指令由本服务直接应答，不下发给手势层
      if (type == 'query_status') {
        unawaited(_reportRemoteControlStatus());
        return;
      }
      if (type == 'toggle_system_audio') {
        unawaited(_handleToggleSystemAudio(data));
        return;
      }
      if (type == 'set_quality') {
        unawaited(_handleSetQuality(data));
        return;
      }
      if (type == 'remote_touch') {
        _handleRemoteTouch(data);
        return;
      }

      // 其余指令（home/back/recent/volume_*/screenshot/power 等）执行后回执结果
      unawaited(_dispatchControlAndReport(data));
    } catch (e) {
      _castLog('DataChannel消息解析失败: $e', level: LogLevel.warn);
    }
  }

  /// 将 Web 端统一投屏触控协议 remote_touch 映射为底层指令并下发到 Kotlin 手势层。
  /// 协议: { type:'remote_touch', action:'down|move|up|scroll', nx, ny, scrollDeltaY }
  /// Kotlin 侧在 touch_end 且无位移时会自动补发一次点击，因此 down→up 即为点击。
  void _handleRemoteTouch(Map<String, dynamic> data) {
    final action = data['action'] as String?;
    final nx = (data['nx'] as num?)?.toDouble();
    final ny = (data['ny'] as num?)?.toDouble();
    if (action == null || nx == null || ny == null) {
      _castLog('remote_touch 参数缺失', level: LogLevel.warn);
      return;
    }
    Map<String, dynamic> cmd;
    bool report = false;
    switch (action) {
      case 'down':
        cmd = <String, dynamic>{'type': 'touch_start', 'x': nx, 'y': ny};
      case 'move':
        cmd = <String, dynamic>{'type': 'touch_move', 'x': nx, 'y': ny};
      case 'up':
        // up 是点击/拖拽的结束，受理结果最有诊断价值，回执给 Web
        cmd = <String, dynamic>{'type': 'touch_end', 'x': nx, 'y': ny};
        report = true;
      case 'scroll':
        final dy = (data['scrollDeltaY'] as num?)?.toDouble() ?? 0.0;
        cmd = <String, dynamic>{
          'type': 'scroll',
          'x': nx,
          'y': ny,
          'deltaX': 0.0,
          'deltaY': dy,
        };
        report = true;
      default:
        _castLog('remote_touch 未知 action: $action', level: LogLevel.warn);
        return;
    }
    if (report) {
      unawaited(_dispatchControlAndReport(cmd));
    } else {
      onControlCommand?.call(cmd);
    }
  }

  /// 执行一条控制指令并把受理结果回执给 Web 端（失败时附带可执行的失败原因）
  Future<void> _dispatchControlAndReport(Map<String, dynamic> cmd) async {
    final ok = await onControlCommand?.call(cmd) ?? false;
    String? reason;
    if (!ok) {
      _castLog('控制指令未被受理: ${cmd['type']}', level: LogLevel.warn);
      reason = await _diagnoseControlFailure();
      _castLog('控制失败原因: $reason', level: LogLevel.warn);
    }
    _sendControlMessage(<String, dynamic>{
      'type': 'control_result',
      'payload': <String, dynamic>{
        'ok': ok,
        'command': cmd['type'],
        if (reason != null) 'reason': reason,
      },
    });
  }

  // ---- 黑屏自愈：视频帧看门狗 ----

  /// 启动看门狗：每 2 秒采样一次 framesEncoded
  void _startVideoFrameWatch() {
    _frameWatchTimer?.cancel();
    _lastFramesEncoded = -1;
    _lastFrameProgressAt = DateTime.now();
    _frameRetryCount = 0;
    _frameWatchTimer =
        Timer.periodic(const Duration(seconds: 2), (_) => _checkVideoFrames());
  }

  void _stopVideoFrameWatch() {
    _frameWatchTimer?.cancel();
    _frameWatchTimer = null;
  }

  /// 5 秒内帧数无增长 → 判定黑屏：上报 Web 并逐级自愈
  Future<void> _checkVideoFrames() async {
    if (_isDisposed || _frameWatchTimer == null) return;
    final frames = await _webrtc.getVideoFramesEncoded();
    // 读不到统计（平台不支持）时不误报
    if (frames == null) return;

    if (_lastFramesEncoded < 0 || frames > _lastFramesEncoded) {
      if (_lastFramesEncoded >= 0 && frames > _lastFramesEncoded) {
        _frameRetryCount = 0; // 恢复出帧，重置自愈计数
      }
      _lastFramesEncoded = frames;
      _lastFrameProgressAt = DateTime.now();
      return;
    }

    if (DateTime.now().difference(_lastFrameProgressAt) <
        const Duration(seconds: 5)) {
      return;
    }

    _frameRetryCount++;
    _lastFrameProgressAt = DateTime.now();
    _castLog(
      '⚠ 连续 5 秒无视频帧（framesEncoded=$frames），第 $_frameRetryCount 次自愈',
      level: LogLevel.error,
    );
    _sendControlMessage(<String, dynamic>{
      'type': 'video_frame_timeout',
      'payload': <String, dynamic>{
        'framesEncoded': frames,
        'attempt': _frameRetryCount,
        'captureMode': _captureMode,
      },
    });

    try {
      if (_frameRetryCount == 1) {
        // 轻度自愈：重置编码参数，唤醒编码器（不打断采集）
        await _webrtc.setVideoEncoding(
          scaleResolutionDownBy: 1.0,
          maxFramerate: 30,
        );
      } else if (_frameRetryCount == 2) {
        // 重度自愈：重建采集轨道并替换发送轨
        await _restartVideoTrack();
      } else {
        // 已尽力，停止自愈避免无限打扰用户
        _stopVideoFrameWatch();
      }
    } catch (e) {
      _castLog('黑屏自愈失败: $e', level: LogLevel.error);
    }
  }

  /// 重建视频采集轨并替换 PeerConnection 上的发送轨
  Future<void> _restartVideoTrack() async {
    _castLog('重建视频轨（黑屏自愈）...', level: LogLevel.info);
    webrtc.MediaStream? stream;
    try {
      stream = _captureMode == 'camera'
          ? await _cameraCapture.restartCapture(
              frontCamera: _cameraFacing,
              withAudio: _cameraWithAudio,
            )
          : await _screenCapture.restartCapture();
    } catch (e) {
      _castLog('重建采集失败: $e', level: LogLevel.error);
      return;
    }
    if (stream == null) return;

    final videoTracks =
        stream.getTracks().where((t) => t.kind == 'video').toList();
    if (videoTracks.isEmpty) {
      _castLog('重建采集未获得视频轨，放弃替换', level: LogLevel.error);
      return;
    }
    final ok = await _webrtc.replaceVideoTrack(videoTracks.first);
    _castLog('视频轨替换${ok ? '成功' : '失败'}',
        level: ok ? LogLevel.info : LogLevel.error);
  }

  /// 判定控制失败的具体原因。
  ///
  /// 此前失败时 Web 端只能弹一句「请确认已开启无障碍服务」，而用户往往早就开了，
  /// 真正原因（服务实例未绑定 / 手势被系统拒绝）无从得知，问题极难定位。
  Future<String> _diagnoseControlFailure() async {
    try {
      final diag = await RemoteControlService().getControlDiagnostics();
      final state = diag['state'] as String?;
      if (state != null && state.isNotEmpty && state != 'ok') return state;
      return diag['connected'] == true ? 'gesture_rejected' : 'service_not_connected';
    } catch (_) {
      return 'unknown';
    }
  }

  /// 向 Web 端上报远程控制状态（无障碍服务是否可用等），供其做 UI 提示
  Future<void> _reportRemoteControlStatus() async {
    try {
      final status = await RemoteControlService().getStatus();
      final audioSupported = await _systemAudio.isSupported();
      _castLog(
        '上报状态: $status, 系统内录支持=$audioSupported',
        level: LogLevel.info,
      );
      _sendControlMessage(<String, dynamic>{
        'type': 'status',
        'payload': <String, dynamic>{
          ...status,
          'systemAudioSupported': audioSupported,
          'systemAudioActive': _systemAudioEnabled,
          // Web 端播放 PCM 需要知道格式
          'audioFormat': <String, dynamic>{
            'sampleRate': SystemAudioService.sampleRate,
            'channels': SystemAudioService.channels,
            'bitsPerSample': SystemAudioService.bitsPerSample,
            'frameMillis': SystemAudioService.frameMillis,
          },
        },
      });
    } catch (e) {
      _castLog('上报远程控制状态失败: $e', level: LogLevel.warn);
    }
  }

  /// 通过 control 通道向 Web 端发送消息
  void _sendControlMessage(Map<String, dynamic> message) {
    if (_isDisposed) return;
    try {
      _webrtc.sendViaDataChannel(
        webrtc.RTCDataChannelMessage(
          jsonEncode(<String, dynamic>{
            'id': 'ack_${DateTime.now().millisecondsSinceEpoch}',
            'timestamp': DateTime.now().millisecondsSinceEpoch,
            ...message,
          }),
        ),
      );
    } catch (e) {
      _castLog('发送控制通道消息失败: $e', level: LogLevel.warn);
    }
  }

  // ---- 系统内录（AudioPlaybackCapture → DataChannel → Web）----

  /// 处理 Web 端的系统音频开关
  Future<void> _handleToggleSystemAudio(Map<String, dynamic> data) async {
    final enabled = data['enabled'] == true;

    // 状态一致时仍回传一次，避免前端开关卡在中间态
    if (enabled == _systemAudioEnabled) {
      _reportSystemAudioState(enabled: _systemAudioEnabled);
      return;
    }

    if (enabled) {
      if (_audioChannel == null) {
        _castLog('音频通道未创建，无法开启系统内录', level: LogLevel.warn);
        _reportSystemAudioState(enabled: false, error: '音频通道未就绪');
        return;
      }
      final ok = await _systemAudio.start();
      if (!ok) {
        _castLog('系统内录启动失败', level: LogLevel.warn);
        _reportSystemAudioState(enabled: false, error: '系统内录启动失败');
        return;
      }
      _systemAudioEnabled = true;
      _pcmErrorLogged = false;
      await _bindPcmSubscription();
      _castLog('系统内录已开启，开始转发 PCM', level: LogLevel.info);
      _reportSystemAudioState(enabled: true);
    } else {
      await _stopSystemAudio();
      _castLog('系统内录已关闭', level: LogLevel.info);
      _reportSystemAudioState(enabled: false);
    }
  }

  /// 投屏建立成功后自动开启系统音频采集。
  /// 注意：Android MediaProjection 授权弹窗无法被程序自动同意，必须由用户在手机上点按确认；
  /// Web 端 AudioContext 也需用户手势才能 resume（已在触摸/开关手势中处理）。
  Future<void> _autoStartSystemAudio() async {
    // 双重保险：摄像头模式绝不申请 MediaProjection（会弹「录制投射屏幕」并可能崩溃）
    if (_captureMode != 'screen') {
      _castLog('非屏幕投屏模式，不申请系统内录', level: LogLevel.info);
      return;
    }
    if (_systemAudioEnabled) return;

    try {
      if (!await _systemAudio.isSupported()) {
        _castLog('系统音频不支持（API<29），跳过自动开启', level: LogLevel.info);
        return;
      }
      if (_audioChannel == null) {
        _castLog('音频通道未就绪，跳过自动开启系统音频', level: LogLevel.warn);
        return;
      }
      // 屏幕投屏场景：投影已由屏幕捕获授权并注入 flutter_webrtc，音频复用同一投影，
      // 切勿再 requestProjection（会弹第二次框并自消费令牌 → 荣耀闪退）。
      final ok = await _systemAudio.start(requestIfNeeded: false);
      if (ok) {
        _systemAudioEnabled = true;
        _pcmErrorLogged = false;
        await _bindPcmSubscription();
        _castLog('投屏建立后已自动开启系统音频', level: LogLevel.info);
        _reportSystemAudioState(enabled: true);
      } else {
        _castLog('自动开启系统音频失败（可能需用户在手机上授权）',
            level: LogLevel.warn);
      }
    } catch (e) {
      // 内录属于「锦上添花」，任何异常都不能让它冒泡中断投屏或导致崩溃
      _castLog('自动开启系统音频异常（已忽略，不影响投屏）: $e',
          level: LogLevel.error);
    }
  }

  /// 处理 Web 端下发的画质配置（分辨率 / 帧率 / 码率）
  ///
  /// 经 RTCRtpSender.setParameters 实时生效，不打断投屏：
  ///   - 分辨率：用当前视频轨高度 ÷ 目标高度 算出 scaleResolutionDownBy（编码端缩放）
  ///   - 帧率 / 码率：直接设置 encodings 的 maxFramerate / maxBitrate
  Future<void> _handleSetQuality(Map<String, dynamic> data) async {
    final payload = (data['payload'] as Map<String, dynamic>?) ?? data;
    final profile = payload['profile'] as String?;
    final targetHeight = payload['height'] as int?;
    final fps = payload['fps'] as int?;
    final bitrate = payload['bitrate'] as int?;

    double? scale;
    if (targetHeight != null && targetHeight > 0) {
      final current = await _webrtc.getVideoTrackHeight();
      // 只降不升（scale < 1 反而放大无意义），并夹紧到合理上限
      scale = (current / targetHeight).clamp(1.0, 4.0);
    }
    await _webrtc.setVideoEncoding(
      scaleResolutionDownBy: scale,
      maxFramerate: fps,
      maxBitrate: bitrate,
    );
    _reportQualityState(
      profile: profile,
      height: targetHeight,
      fps: fps,
      bitrate: bitrate,
    );
    _castLog(
      '画质已切换: profile=$profile, height=$targetHeight, fps=$fps, bitrate=$bitrate',
      level: LogLevel.info,
    );
  }

  /// 向 Web 回传当前生效画质，供其同步选择器显示
  void _reportQualityState({
    String? profile,
    int? height,
    int? fps,
    int? bitrate,
  }) {
    _sendControlMessage(<String, dynamic>{
      'type': 'quality_state',
      'payload': <String, dynamic>{
        'profile': profile,
        'height': height,
        'fps': fps,
        'bitrate': bitrate,
        'applied': true,
      },
    });
  }

  /// 停止系统内录并取消 PCM 转发
  /// 绑定 PCM 转发订阅（先取消旧订阅，避免重复订阅导致同一帧多次发送/泄漏）
  Future<void> _bindPcmSubscription() async {
    try {
      await _pcmSubscription?.cancel();
    } catch (e) {
      _castLog('取消旧 PCM 转发失败: $e', level: LogLevel.warn);
    } finally {
      _pcmSubscription = null;
    }
    _pcmSubscription = _systemAudio.pcmStream.listen(_forwardPcm);
  }

  Future<void> _stopSystemAudio() async {
    _systemAudioEnabled = false;
    try {
      await _pcmSubscription?.cancel();
    } catch (e) {
      _castLog('取消 PCM 转发失败: $e', level: LogLevel.warn);
    } finally {
      _pcmSubscription = null;
    }
    await _systemAudio.stop();
  }

  /// 将一帧 PCM 通过音频旁路通道下发（高频调用，避免打日志刷屏）
  void _forwardPcm(Uint8List pcm) {
    final channel = _audioChannel;
    if (_isDisposed || channel == null) return;
    if (channel.state != webrtc.RTCDataChannelState.RTCDataChannelOpen) return;
    try {
      channel.send(webrtc.RTCDataChannelMessage.fromBinary(pcm));
    } catch (e) {
      if (!_pcmErrorLogged) {
        _pcmErrorLogged = true;
        _castLog('转发 PCM 失败（后续同类错误不再打印）: $e', level: LogLevel.warn);
      }
    }
  }

  /// 向 Web 端回传系统内录状态，供其同步开关显示
  void _reportSystemAudioState({required bool enabled, String? error}) {
    _sendControlMessage(<String, dynamic>{
      'type': 'system_audio_state',
      'payload': <String, dynamic>{
        'enabled': enabled,
        if (error != null) 'error': error,
      },
    });
  }

  void _updateSessionStatus(String status) {
    if (_currentSession == null) return;
    _currentSession = _currentSession!.copyWith(status: status);
    onStatusChanged?.call(status);
  }

  Future<void> _cleanupResources() {
    final pendingCleanup = _cleanupFuture;
    if (pendingCleanup != null) {
      return pendingCleanup;
    }

    final cleanup = _performCleanup();
    _cleanupFuture = cleanup;
    cleanup.whenComplete(() {
      if (identical(_cleanupFuture, cleanup)) {
        _cleanupFuture = null;
      }
    });
    return cleanup;
  }

  Future<void> _performCleanup() async {
    // 停止黑屏看门狗，避免清理后仍在检测旧连接
    _stopVideoFrameWatch();

    // 释放原生手势运行态（未抬起的触点等），避免残留状态影响下次投屏
    try {
      await RemoteControlService().clearGestureState();
    } catch (e) {
      _castLog('清理手势状态失败: $e', level: LogLevel.warn);
    }

    // 释放系统内录：必须显式停止，否则 AudioRecord 会在后台持续采集造成泄漏
    try {
      await _stopSystemAudio();
      // dispose 关闭 PCM 事件控制器，确保每次新建会话完整重建音频链路、杜绝僵尸实例
      await _systemAudio.dispose();
    } catch (e) {
      _castLog('停止/释放系统内录失败: $e', level: LogLevel.warn);
    }

    // 关闭音频旁路通道
    try {
      await _audioChannel?.close();
    } catch (e) {
      _castLog('关闭音频通道失败: $e', level: LogLevel.warn);
    } finally {
      _audioChannel = null;
    }

    try {
      await _wsSubscription?.cancel();
    } catch (e) {
      _castLog('取消 WebSocket 监听失败: $e', level: LogLevel.warn);
    } finally {
      _wsSubscription = null;
    }

    try {
      await _dcSubscription?.cancel();
    } catch (e) {
      _castLog('取消 DataChannel 监听失败: $e', level: LogLevel.warn);
    } finally {
      _dcSubscription = null;
    }

    try {
      await _remoteDcSubscription?.cancel();
    } catch (e) {
      _castLog('取消远端 DataChannel 监听失败: $e', level: LogLevel.warn);
    } finally {
      _remoteDcSubscription = null;
    }

    try {
      if (_captureMode == 'camera') {
        await _cameraCapture.stopCapture();
      } else {
        await _screenCapture.stopCapture();
      }
    } catch (e) {
      _castLog('停止媒体捕获失败: $e', level: LogLevel.warn);
    }

    try {
      await _webrtc.close();
    } catch (e) {
      _castLog('关闭 WebRTC 连接失败: $e', level: LogLevel.warn);
    }
  }

  /// 释放资源
  void dispose() {
    _isDisposed = true;
    unawaited(_cleanupResources().whenComplete(() {
      _cameraCapture.dispose();
      _webrtc.dispose();
    }));
  }
}
