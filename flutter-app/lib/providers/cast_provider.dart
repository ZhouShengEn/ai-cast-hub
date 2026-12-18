import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/cast_service.dart';
import '../services/debug_service.dart';
import '../services/remote_control_service.dart';

/// 投屏状态
class CastState {
  final bool isCasting;
  final String
      connectionState; // 'disconnected' | 'connecting' | 'connected' | 'error'
  final String? roomId;
  final String? error;
  final String captureMode; // 'screen' | 'camera'
  final bool frontCamera; // true=前置, false=后置
  /// 摄像头模式下是否同步采集麦克风音频
  final bool withAudio;

  const CastState({
    this.isCasting = false,
    this.connectionState = 'disconnected',
    this.roomId,
    this.error,
    this.captureMode = 'screen',
    this.frontCamera = true,
    this.withAudio = true,
  });

  CastState copyWith({
    bool? isCasting,
    String? connectionState,
    String? roomId,
    String? error,
    String? captureMode,
    bool? frontCamera,
    bool? withAudio,
  }) {
    return CastState(
      isCasting: isCasting ?? this.isCasting,
      connectionState: connectionState ?? this.connectionState,
      roomId: roomId ?? this.roomId,
      error: error,
      captureMode: captureMode ?? this.captureMode,
      frontCamera: frontCamera ?? this.frontCamera,
      withAudio: withAudio ?? this.withAudio,
    );
  }

  bool get isConnected => connectionState == 'connected';
}

/// 投屏状态管理
class CastNotifier extends StateNotifier<CastState> {
  CastService? _service;

  CastNotifier() : super(const CastState());

  /// 开始投屏
  Future<void> startCasting(String pcDeviceId) async {
    if (state.isCasting) return;

    final mode = state.captureMode;
    final frontCamera = state.frontCamera;
    final withAudio = state.withAudio;

    // 清理可能残留的旧 service（异常中断路径未释放时）
    final stale = _service;
    _service = null;
    if (stale != null) {
      try { stale.dispose(); } catch (_) {}
    }

    state = state.copyWith(
      isCasting: true,
      connectionState: 'connecting',
      error: null,
    );

    final service = CastService();
    _service = service;
    service.onStatusChanged = (status) {
      // 已被替换/停止的旧 service 或 Notifier 已销毁：忽略其迟到回调，避免覆盖新会话状态
      if (!mounted || !identical(_service, service)) return;
      if (status == 'closed') {
        // 会话真正结束（ICE failed/closed 或房间关闭）：完全重置
        _service = null;
        state = state.copyWith(
          connectionState: 'disconnected',
          isCasting: false,
          roomId: null,
        );
        service.dispose();
      } else if (status == 'disconnected') {
        // ICE 瞬时断开是可恢复的，只更新连接态，不要拆会话/清空 roomId，
        // 否则弱网下会话会被误清，重连后控制通道失效（按钮无响应）。
        state = state.copyWith(connectionState: 'disconnected');
      } else if (state.isCasting) {
        state = state.copyWith(connectionState: status);
      }
    };
    service.onControlCommand = (command) async {
      if (!mounted) return false;
      return RemoteControlService().executeCommand(command);
    };

    try {
      final session = await service.createCastSession(
        pcDeviceId,
        captureMode: mode,
        frontCamera: frontCamera,
        withAudio: withAudio,
      );
      // 会话创建期间被停止或替换：立即释放本次创建的 service
      if (!mounted || !identical(_service, service)) {
        service.dispose();
        return;
      }
      state = state.copyWith(
        roomId: session.roomId,
        connectionState: session.status,
      );
    } catch (e) {
      DebugService().error('[CastProvider] 投屏失败: $e');
      if (identical(_service, service)) _service = null;
      service.dispose();
      if (!mounted) return;
      state = state.copyWith(
        isCasting: false,
        connectionState: 'error',
        error: '投屏失败: $e',
      );
    }
  }

  /// 切换到屏幕投屏模式
  void setScreenMode() {
    state = state.copyWith(captureMode: 'screen');
  }

  /// 切换到摄像头模式
  void setCameraMode() {
    state = state.copyWith(
      captureMode: 'camera',
      frontCamera: state.frontCamera, // 保持当前摄像头朝向
    );
  }

  /// 切换摄像头朝向（仅摄像头模式有效，即使在非投屏中也可预设）
  void toggleCamera() {
    state = state.copyWith(frontCamera: !state.frontCamera);
  }

  /// 开关麦克风音频同步（摄像头模式下生效，下次开始传输时应用）
  void toggleAudio() {
    state = state.copyWith(withAudio: !state.withAudio);
    DebugService().log(
      '[CastProvider] 音频同步: ${state.withAudio ? "开" : "关"}',
      level: LogLevel.info,
    );
  }

  /// 停止投屏
  Future<void> stopCasting() async {
    final service = _service;
    _service = null;
    try {
      await service?.endCastSession();
    } catch (_) {
      // 忽略停止时的错误
    } finally {
      service?.dispose();
    }
    if (!mounted) return;
    state = state.copyWith(
      isCasting: false,
      connectionState: 'disconnected',
      roomId: null,
    );
  }

  @override
  void dispose() {
    final service = _service;
    _service = null;
    service?.dispose();
    super.dispose();
  }
}

/// 投屏 Provider
final castProvider = StateNotifierProvider<CastNotifier, CastState>((ref) {
  return CastNotifier();
});
