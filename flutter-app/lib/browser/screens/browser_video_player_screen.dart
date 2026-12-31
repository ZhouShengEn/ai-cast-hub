import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:media_kit/media_kit.dart' as mk;
import 'package:media_kit_video/media_kit_video.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/download.dart';
import '../models/video.dart';
import '../providers/browser_settings_provider.dart';
import '../providers/download_provider.dart';
import '../providers/player_provider.dart';
import '../services/browser_fallback.dart';
import '../services/browser_notification_service.dart';
import '../services/m3u8_parser.dart';
import '../widgets/browser_ui.dart';
import '../widgets/mobile_data_guide.dart';
import 'browser_args.dart';

/// 自定义视频播放器（media_kit / libmpv）
///
/// 支持 HLS/MP4/MKV、倍速、清晰度/音轨/字幕切换、进度记忆、画中画、
/// 后台播放、播放列表连播、下载与兜底操作。
class BrowserVideoPlayerScreen extends ConsumerStatefulWidget {
  const BrowserVideoPlayerScreen({super.key});

  @override
  ConsumerState<BrowserVideoPlayerScreen> createState() =>
      _BrowserVideoPlayerScreenState();
}

class _BrowserVideoPlayerScreenState extends ConsumerState<BrowserVideoPlayerScreen> {
  late final mk.Player _player;
  late final VideoController _videoController;
  final List<StreamSubscription<dynamic>> _subs = [];
  static const MethodChannel _appChannel = MethodChannel('ai_cast_hub/app');

  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  Duration _buffer = Duration.zero;
  bool _playing = false;
  bool _buffering = false;
  bool _fullscreen = false;
  String? _errorMessage;
  mk.Tracks _tracks = const mk.Tracks();
  mk.Track _track = const mk.Track();
  List<VideoVariant> _variants = const [];
  double _brightness = 1.0;
  bool _controlsVisible = true;
  bool _progressRestored = false;
  double? _dragRatio;
  Timer? _progressSaveTimer;

  // ---- 手势层状态 ----
  String? _gestureTip;
  double? _gestureProgress;
  IconData? _gestureTipIcon;
  Timer? _gestureTipTimer;
  IconData? _centerFlashIcon;
  Timer? _centerFlashTimer;
  bool _longPressing = false;
  double _longPressPrevSpeed = 1.0;
  bool _dragSeeking = false;
  double _dragSeekStartRatio = 0;
  double _dragSeekRatio = 0;
  double _dragSeekDelta = 0;
  double _volumeLevel = 1.0;
  bool _gestureIsBrightness = true;
  DetectedVideo? _video;
  String? _filePath;
  String? _proxyUrl;
  String? _progressiveTaskId;
  bool _playerReady = false;

  @override
  void initState() {
    super.initState();
    // 注意：不能在 initState 中调用 ModalRoute.of(context) / Theme.of(context) 等
    // 依赖 InheritedWidget 的方法，否则 Flutter 抛出 ModalScopeStatus 红屏错误。
    // 统一延后到 didChangeDependencies 完成初始化。
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_playerReady || kIsWeb) return;
    _playerReady = true;
    _player = mk.Player();
    _videoController = VideoController(_player);
    final args = ModalRoute.of(context)?.settings.arguments as BrowserPlayerArgs?;
    _video = args?.video;
    _filePath = args?.filePath;
    _proxyUrl = args?.proxyUrl;
    _progressiveTaskId = args?.progressiveTaskId;
    if (_video != null) {
      ref.read(playerProvider.notifier).open(
            _video!,
            playlist: args?.playlist.isNotEmpty == true ? args!.playlist : [_video!],
          );
    }

    _bindStreams();
    if (ref.read(browserSettingsProvider).backgroundPlayback) {
      unawaited(BrowserNotificationService.instance.startMediaForeground(
        _video?.title ?? '视频播放',
      ));
    }
    _openCurrent();
  }

  void _bindStreams() {
    _subs.addAll([
      _player.stream.playing.listen((v) => setState(() => _playing = v)),
      _player.stream.buffering.listen((v) => setState(() => _buffering = v)),
      _player.stream.position.listen((v) {
        _position = v;
        _scheduleProgressSave();
        if (mounted) setState(() {});
      }),
      _player.stream.duration.listen((v) => setState(() => _duration = v)),
      _player.stream.buffer.listen((v) => setState(() => _buffer = v)),
      _player.stream.error.listen((msg) {
        setState(() => _errorMessage = _classifyPlayerError(msg));
      }),
      _player.stream.tracks.listen((t) => setState(() => _tracks = t)),
      _player.stream.track.listen((t) => setState(() => _track = t)),
      _player.stream.completed.listen((done) {
        if (!done) return;
        unawaited(_saveProgress(completed: true));
        if (ref.read(playerProvider).playlist.length > 1) {
          ref.read(playerProvider.notifier).next();
          _openCurrent();
        }
      }),
    ]);
  }

  String _classifyPlayerError(String raw) {
    final lower = raw.toLowerCase();
    if (lower.contains('403') || lower.contains('401') || lower.contains('cookie')) {
      return '鉴权失败：资源需要有效的 Cookie / Referer / Token，请重新打开来源页面或复制链接用系统浏览器播放';
    }
    if (lower.contains('drm') || lower.contains('encrypted')) {
      return 'DRM 或版权保护限制：无法在自定义播放器中播放';
    }
    if (lower.contains('404') || lower.contains('410') || lower.contains('expired')) {
      return '资源不存在或已过期，请重新识别页面视频';
    }
    if (lower.contains('format') || lower.contains('codec') || lower.contains('demux')) {
      return '格式不支持或解码失败，可尝试复制链接用系统浏览器打开';
    }
    if (lower.contains('network') || lower.contains('timeout') || lower.contains('failed')) {
      return '网络错误：请检查连接或重试';
    }
    return '播放失败：${raw.length > 160 ? raw.substring(0, 160) : raw}';
  }

  Future<void> _openCurrent() async {
    final state = ref.read(playerProvider);
    final video = state.current;
    _errorMessage = null;
    _progressRestored = false;
    _variants = const [];
    if (_filePath != null) {
      await _player.open(mk.Media('file://$_filePath'), play: true);
      if (mounted) setState(() {});
      return;
    }
    if (_proxyUrl != null) {
      // 本地回环代理已持有鉴权头，播放器无需再携带远端 Cookie/Referer
      await _player.setRate(state.speed);
      await _player.setVolume(state.volume);
      await _player.open(mk.Media(_proxyUrl!), play: true);
      if (mounted) setState(() {});
      return;
    }
    if (video == null) return;
    final headers = <String, String>{...video.headers};
    if (video.referer != null && video.referer!.isNotEmpty) {
      headers['Referer'] = video.referer!;
    }
    if (video.cookies != null && video.cookies!.isNotEmpty) {
      headers['Cookie'] = video.cookies!;
    }
    if (video.userAgent != null && video.userAgent!.isNotEmpty) {
      headers['User-Agent'] = video.userAgent!;
    }
    await _player.setRate(state.speed);
    await _player.setVolume(state.volume);
    await _player.open(
      mk.Media(video.url, httpHeaders: headers.isEmpty ? null : headers),
      play: true,
    );
    if (state.resumePositionMs > 0) {
      unawaited(_player.seek(Duration(milliseconds: state.resumePositionMs)));
      _progressRestored = true;
    }
    if (video.format == 'm3u8') {
      unawaited(_loadM3u8Variants(video, headers));
    }
    if (video.subtitleUrl != null) {
      unawaited(_player.setSubtitleTrack(
        mk.SubtitleTrack(video.subtitleUrl!, '在线字幕', null),
      ));
    }
    if (mounted) setState(() {});
  }

  Future<void> _loadM3u8Variants(DetectedVideo video, Map<String, String> headers) async {
    try {
      final response = await Dio().get<String>(
        video.url,
        options: Options(headers: headers, receiveTimeout: const Duration(seconds: 8)),
      );
      final playlist = M3u8Parser.parse(response.data ?? '', baseUrl: video.url);
      final variants = playlist.isMaster && playlist.variants.isNotEmpty
          ? playlist.variants
          : [VideoVariant(url: video.url, quality: video.quality ?? '默认', format: 'm3u8')];
      if (mounted) setState(() => _variants = variants);
    } catch (_) {}
  }

  void _scheduleProgressSave() {
    _progressSaveTimer?.cancel();
    _progressSaveTimer = Timer(const Duration(seconds: 3), () {
      unawaited(_saveProgress());
    });
  }

  Future<void> _saveProgress({bool completed = false}) async {
    if (_filePath != null || _video == null || _position <= Duration.zero) return;
    await ref.read(playerProvider.notifier).saveProgress(
          positionMs: completed ? 0 : _position.inMilliseconds,
          durationMs: _duration.inMilliseconds,
          completed: completed,
        );
  }

  Future<void> _toggleFullscreen() async {
    setState(() => _fullscreen = !_fullscreen);
    if (_fullscreen) {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
      await SystemChrome.setPreferredOrientations([
        DeviceOrientation.landscapeLeft,
        DeviceOrientation.landscapeRight,
      ]);
    } else {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
      await SystemChrome.setPreferredOrientations(DeviceOrientation.values);
    }
  }

  Future<void> _enterPip() async {
    try {
      final ok = await _appChannel.invokeMethod<bool>('enterPictureInPicture');
      if (ok != true && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('当前设备不支持画中画')),
        );
      }
    } catch (_) {}
  }

  DownloadTask? _buildDownloadRequest() {
    final video = _video;
    if (video == null) return null;
    final safeTitle = (video.title ?? 'video')
        .replaceAll(RegExp(r'[\\/:*?"<>|\r\n]'), '_')
        .trim();
    final ext = video.format == 'webm' || video.format == 'mkv'
        ? video.format!
        : 'mp4';
    return DownloadTask(
      id: '',
      url: video.url,
      fileName: '${safeTitle.isEmpty ? 'video' : safeTitle}.$ext',
      pageUrl: video.pageUrl,
      quality: video.quality,
      format: video.format,
      headers: _buildHeaders(),
      referer: video.referer,
      cookies: video.cookies,
      userAgent: video.userAgent,
    );
  }

  Future<void> _downloadCurrent() async {
    final request = _buildDownloadRequest();
    if (request == null) return;
    if (!await ensureMobileDataAllowed(context, ref)) return;
    try {
      await ref.read(downloadProvider.notifier).startFromVideo(request);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('已加入下载管理，完成后可在手机本地查看 MP4')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('无法下载: $e')),
        );
      }
    }
  }

  /// 边下边播：渐进缓存到本地并切换播放器到本机 Range 代理
  Future<void> _startProgressivePlayback() async {
    final request = _buildDownloadRequest();
    if (request == null) return;
    final notifier = ref.read(downloadProvider.notifier);
    final existingId = _progressiveTaskId;
    if (existingId != null) {
      final playback = notifier.playbackFor(existingId);
      if (playback != null) {
        setState(() {
          _proxyUrl = playback.proxyUrl.toString();
          _errorMessage = null;
        });
        await _player.open(mk.Media(_proxyUrl!), play: true);
        return;
      }
    }
    final savedPosition = _position;
    try {
      final playback = await notifier.startProgressiveFromVideo(request);
      if (!mounted) return;
      setState(() {
        _proxyUrl = playback.proxyUrl.toString();
        _progressiveTaskId = playback.taskId;
        _errorMessage = null;
      });
      await _player.open(mk.Media(_proxyUrl!), play: true);
      if (savedPosition > Duration.zero) {
        await _player.seek(savedPosition);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('无法开启边下边播: $e')),
        );
      }
    }
  }

  /// 夸克风格下载面板：边下边播 / 下载 MP4 / 自定义目录 / 实时进度
  Future<void> _showDownloadSheet() async {
    final video = _video;
    final request = _buildDownloadRequest();
    if (video == null || request == null) return;
    if (!await ensureMobileDataAllowed(context, ref)) return;
    if (!mounted) return;
    final isHls = video.format == 'm3u8';
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF1C222D),
      barrierColor: const Color(0x66000000),
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppTokens.radiusSheet),
        ),
      ),
      builder: (sheetCtx) => Consumer(
        builder: (ctx, ref, _) {
          final tasks = ref.watch(downloadProvider);
          DownloadTask? activeTask;
          for (final t in tasks) {
            if (t.id == _progressiveTaskId || t.url == video.url) {
              activeTask = t;
              break;
            }
          }
          final settings = ref.watch(browserSettingsProvider);
          final dirLabel = settings.downloadDir ?? '应用默认下载目录';
          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                AppTokens.spaceLg,
                AppTokens.spaceMd,
                AppTokens.spaceLg,
                AppTokens.spaceLg + MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 36,
                      height: 4,
                      decoration: BoxDecoration(
                        color: Colors.white24,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppTokens.spaceMd),
                  const Row(
                    children: [
                      Icon(Icons.download_rounded, color: Colors.white, size: 20),
                      SizedBox(width: AppTokens.spaceSm),
                      Text(
                        '下载与缓存',
                        style: TextStyle(
                          fontSize: AppTokens.textTitle,
                          fontWeight: AppTokens.weightSemiBold,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppTokens.spaceMd),
                  Container(
                    padding: const EdgeInsets.all(AppTokens.cardPadding),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.06),
                      borderRadius: BorderRadius.circular(AppTokens.radiusCard),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          request.fileName,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: AppTokens.textBody,
                            fontWeight: AppTokens.weightMedium,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: AppTokens.spaceSm),
                        Text(
                          [
                            (video.format ?? 'mp4').toUpperCase(),
                            if (video.quality != null) video.quality!,
                            video.siteName ?? '',
                          ].where((s) => s.isNotEmpty).join(' · '),
                          style: const TextStyle(
                            fontSize: AppTokens.textCaption,
                            color: Colors.white60,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (activeTask != null &&
                      (activeTask.status == DownloadStatus.downloading ||
                          activeTask.status == DownloadStatus.paused)) ...[
                    const SizedBox(height: AppTokens.spaceMd),
                    Row(
                      children: [
                        Expanded(
                          child: LinearProgressIndicator(
                            value: activeTask.progress,
                            minHeight: 4,
                            backgroundColor: Colors.white24,
                            valueColor: AlwaysStoppedAnimation<Color>(
                              activeTask.status == DownloadStatus.paused
                                  ? Colors.amber
                                  : const Color(0xFF4C8DFF),
                            ),
                          ),
                        ),
                        const SizedBox(width: AppTokens.spaceSm),
                        Text(
                          '${(activeTask.progress * 100).toStringAsFixed(0)}% ${formatBytes(activeTask.speedBps)}/s',
                          style: const TextStyle(
                            fontSize: AppTokens.textCaption,
                            color: Colors.white70,
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: AppTokens.spaceLg),
                  if (!isHls)
                    SizedBox(
                      height: AppTokens.touchTarget + 6,
                      child: FilledButton.icon(
                        onPressed: () {
                          Navigator.pop(ctx);
                          unawaited(_startProgressivePlayback());
                        },
                        icon: const Icon(Icons.play_circle_outline),
                        label: const Text('边下边播 · 缓存到本地'),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF4C8DFF),
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius:
                                BorderRadius.circular(AppTokens.radiusControl),
                          ),
                        ),
                      ),
                    ),
                  if (!isHls) const SizedBox(height: AppTokens.spaceSm),
                  SizedBox(
                    height: AppTokens.touchTarget + 6,
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        unawaited(_downloadCurrent());
                      },
                      icon: const Icon(Icons.download_outlined),
                      label: Text(isHls ? '后台转存为本地文件' : '仅下载 MP4 到手机本地'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: const BorderSide(color: Colors.white30),
                        shape: RoundedRectangleBorder(
                          borderRadius:
                              BorderRadius.circular(AppTokens.radiusControl),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppTokens.spaceMd),
                  Row(
                    children: [
                      const Icon(Icons.folder_open_outlined,
                          size: 16, color: Colors.white60),
                      const SizedBox(width: AppTokens.spaceXs),
                      Expanded(
                        child: Text(
                          '保存位置：$dirLabel',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: AppTokens.textCaption,
                            color: Colors.white60,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          Navigator.pop(ctx);
                          Navigator.pushNamed(context, '/browser/settings');
                        },
                        child: const Text('更改',
                            style: TextStyle(color: Color(0xFF7CB0FF))),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppTokens.spaceXs),
                  const Text(
                    '边下边播先缓存到本地再播放，支持拖动与断点续传；HLS 流本身已为流式播放，TS 分片转存输出 .ts，fMP4 分片输出 .mp4。仅下载您有权保存的内容。',
                    style: TextStyle(
                      fontSize: 11,
                      color: Colors.white54,
                      height: 1.4,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  void dispose() {
    if (kIsWeb) {
      super.dispose();
      return;
    }
    _progressSaveTimer?.cancel();
    _gestureTipTimer?.cancel();
    _centerFlashTimer?.cancel();
    unawaited(_saveProgress());
    for (final sub in _subs) {
      sub.cancel();
    }
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    SystemChrome.setPreferredOrientations(DeviceOrientation.values);
    unawaited(BrowserNotificationService.instance.stopForeground());
    if (_playerReady) _player.dispose();
    super.dispose();
  }

  /// Web 预览占位：media_kit 仅在原生平台可用
  Widget _buildWebUnsupported(BuildContext context) {
    final theme = Theme.of(context);
    final video = _video;
    return Scaffold(
      appBar: AppBar(title: Text(video?.title ?? '视频播放')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.videocam_off_outlined, size: 56, color: theme.colorScheme.primary),
              const SizedBox(height: 16),
              Text('Web 预览不支持视频播放', style: theme.textTheme.titleLarge),
              const SizedBox(height: 8),
              Text(
                '播放器内核 media_kit 仅支持 Android 端。\n可复制视频地址到系统播放器，或使用 Android 版体验完整播放能力。',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              if (video != null && video.url.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  video.title ?? video.url,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleSmall,
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: [
                    FilledButton.icon(
                      onPressed: () => BrowserFallback.copyLink(video.url),
                      icon: const Icon(Icons.copy),
                      label: const Text('复制视频地址'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => BrowserFallback.openInSystemBrowser(video.url),
                      icon: const Icon(Icons.open_in_browser),
                      label: const Text('系统浏览器打开'),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (kIsWeb) return _buildWebUnsupported(context);
    final theme = Theme.of(context);
    final playerState = ref.watch(playerProvider);
    final video = _video;

    return PopScope(
      canPop: !_fullscreen,
      onPopInvokedWithResult: (didPop, _) async {
        if (!didPop && _fullscreen) await _toggleFullscreen();
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        appBar: _fullscreen
            ? null
            : AppBar(
                title: Text(
                  video?.title ?? '视频播放',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                backgroundColor: Colors.black,
                foregroundColor: Colors.white,
                iconTheme: const IconThemeData(color: Colors.white),
                titleTextStyle: const TextStyle(
                  fontSize: AppTokens.textBody,
                  fontWeight: AppTokens.weightMedium,
                  color: Colors.white,
                ),
                actions: [
                  IconButton(
                    icon: const Icon(Icons.picture_in_picture_alt),
                    tooltip: '画中画',
                    onPressed: _enterPip,
                  ),
                  IconButton(
                    icon: const Icon(Icons.download_outlined),
                    tooltip: '下载与边下边播',
                    onPressed: _showDownloadSheet,
                  ),
                  IconButton(
                    icon: const Icon(Icons.copy),
                    tooltip: '复制视频地址',
                    onPressed: () => BrowserFallback.copyLink(video?.url ?? ''),
                  ),
                  IconButton(
                    icon: const Icon(Icons.open_in_browser),
                    tooltip: '系统浏览器打开',
                    onPressed: () => BrowserFallback.openInSystemBrowser(video?.url ?? ''),
                  ),
                ],
              ),
        body: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => setState(() => _controlsVisible = !_controlsVisible),
          onDoubleTap: _onDoubleTap,
          onLongPressStart: _onLongPressStart,
          onLongPressEnd: _onLongPressEnd,
          onHorizontalDragStart: _onHorizontalDragStart,
          onHorizontalDragUpdate: _onHorizontalDragUpdate,
          onHorizontalDragEnd: _onHorizontalDragEnd,
          onVerticalDragStart: _onVerticalDragStart,
          onVerticalDragUpdate: _onVerticalDragUpdate,
          onVerticalDragEnd: _onVerticalDragEnd,
          child: Stack(
            children: [
              Positioned.fill(
                child: ColorFiltered(
                  colorFilter: ColorFilter.matrix(_brightnessMatrix(_brightness)),
                  child: Video(
                    controller: _videoController,
                    controls: NoVideoControls,
                  ),
                ),
              ),
              if (_buffering && _errorMessage == null)
                const Center(child: CircularProgressIndicator()),
              if (_errorMessage != null)
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(AppTokens.spaceXxl),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 72,
                          height: 72,
                          decoration: BoxDecoration(
                            color: const Color(0xFFFF6E73).withValues(alpha: 0.16),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.error_outline,
                              color: Color(0xFFFF6E73), size: 32),
                        ),
                        const SizedBox(height: AppTokens.spaceLg),
                        const Text(
                          '播放失败',
                          style: TextStyle(
                            fontSize: AppTokens.textTitleLg,
                            fontWeight: AppTokens.weightSemiBold,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: AppTokens.spaceSm),
                        Text(
                          _errorMessage!,
                          style: const TextStyle(
                            fontSize: AppTokens.textBodySm,
                            color: Colors.white70,
                            height: 1.45,
                          ),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: AppTokens.spaceXl),
                        Wrap(
                          spacing: AppTokens.spaceSm,
                          runSpacing: AppTokens.spaceSm,
                          alignment: WrapAlignment.center,
                          children: [
                            FilledButton.icon(
                              onPressed: _openCurrent,
                              icon: const Icon(Icons.refresh),
                              label: const Text('重试'),
                            ),
                            if (video != null)
                              OutlinedButton.icon(
                                onPressed: () => BrowserFallback.copyLink(video.url),
                                icon: const Icon(Icons.copy),
                                label: const Text('复制视频地址'),
                              ),
                            if (video != null)
                              OutlinedButton.icon(
                                onPressed: () =>
                                    BrowserFallback.openInSystemBrowser(video.url),
                                icon: const Icon(Icons.open_in_browser),
                                label: const Text('系统浏览器打开'),
                              ),
                            if (video != null)
                              TextButton(
                                onPressed: _showDownloadSheet,
                                child: const Text('下载视频',
                                    style: TextStyle(color: Colors.white70)),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              if (_gestureTip != null) _buildGestureTipOverlay(),
              if (_centerFlashIcon != null)
                Center(
                  child: IgnorePointer(
                    child: Container(
                      width: 84,
                      height: 84,
                      decoration: const BoxDecoration(
                        color: Color(0x99000000),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(_centerFlashIcon, size: 46, color: Colors.white),
                    ),
                  ),
                ),
              if (_controlsVisible && _errorMessage == null)
                _buildControls(theme, playerState),
            ],
          ),
        ),
      ),
    );
  }

  // ==================== 手势控制 ====================

  void _showGestureTip({
    required IconData icon,
    required String text,
    double? progress,
    int dismissMs = 900,
  }) {
    if (!mounted) return;
    _gestureTipTimer?.cancel();
    setState(() {
      _gestureTipIcon = icon;
      _gestureTip = text;
      _gestureProgress = progress;
    });
    _gestureTipTimer = Timer(Duration(milliseconds: dismissMs), () {
      if (!mounted) return;
      setState(() {
        _gestureTip = null;
        _gestureProgress = null;
        _gestureTipIcon = null;
      });
    });
  }

  Widget _buildGestureTipOverlay() {
    return Center(
      child: IgnorePointer(
        child: Container(
          constraints: const BoxConstraints(minWidth: 160, maxWidth: 260),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
          decoration: BoxDecoration(
            color: Colors.black.withValues(alpha: 0.72),
            borderRadius: BorderRadius.circular(AppTokens.radiusCard),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_gestureTipIcon != null) ...[
                    Icon(_gestureTipIcon, color: Colors.white, size: 20),
                    const SizedBox(width: 8),
                  ],
                  Flexible(
                    child: Text(
                      _gestureTip ?? '',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: AppTokens.textBodySm,
                        fontWeight: AppTokens.weightMedium,
                      ),
                    ),
                  ),
                ],
              ),
              if (_gestureProgress != null) ...[
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: _gestureProgress!.clamp(0.0, 1.0),
                    minHeight: 4,
                    backgroundColor: Colors.white24,
                    valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  void _onDoubleTap() {
    final settings = ref.read(browserSettingsProvider);
    if (!settings.playerDoubleTapPause) return;
    _player.playOrPause();
    final playingNow = !_playing;
    _centerFlashTimer?.cancel();
    setState(() => _centerFlashIcon =
        playingNow ? Icons.play_arrow_rounded : Icons.pause_rounded);
    _centerFlashTimer = Timer(const Duration(milliseconds: 650), () {
      if (mounted) setState(() => _centerFlashIcon = null);
    });
  }

  Future<void> _onLongPressStart(LongPressStartDetails details) async {
    if (_errorMessage != null) return;
    final settings = ref.read(browserSettingsProvider);
    final current = ref.read(playerProvider).speed;
    _longPressPrevSpeed = current <= 0 ? 1.0 : current;
    _longPressing = true;
    final target = settings.playerLongPressSpeed;
    await _player.setRate(target);
    _showGestureTip(
      icon: Icons.fast_forward_rounded,
      text: '${target.toStringAsFixed(1)}x 倍速播放中',
      dismissMs: 4000,
    );
  }

  Future<void> _onLongPressEnd(LongPressEndDetails details) async {
    if (!_longPressing) return;
    _longPressing = false;
    await _player.setRate(_longPressPrevSpeed);
    _showGestureTip(
      icon: Icons.play_arrow_rounded,
      text: '已恢复 ${_longPressPrevSpeed.toStringAsFixed(2)}x 播放',
    );
  }

  void _onHorizontalDragStart(DragStartDetails details) {
    final settings = ref.read(browserSettingsProvider);
    if (!settings.playerSwipeSeekEnabled || _duration.inMilliseconds <= 0) {
      _dragSeeking = false;
      return;
    }
    _dragSeeking = true;
    _dragSeekStartRatio =
        (_position.inMilliseconds / _duration.inMilliseconds).clamp(0.0, 1.0);
    _dragSeekRatio = _dragSeekStartRatio;
    _dragSeekDelta = 0;
  }

  void _onHorizontalDragUpdate(DragUpdateDetails details) {
    if (!_dragSeeking) return;
    final settings = ref.read(browserSettingsProvider);
    final width = MediaQuery.of(context).size.width;
    if (width <= 0) return;
    final sensitivity = settings.playerGestureSensitivity.clamp(0.5, 2.0);
    _dragSeekDelta += details.primaryDelta ?? 0;
    final deltaRatio = (_dragSeekDelta / (width * 0.9)) * sensitivity;
    _dragSeekRatio = (_dragSeekStartRatio + deltaRatio).clamp(0.0, 1.0);
    final targetMs = (_dragSeekRatio * _duration.inMilliseconds).round();
    final label = _dragSeekDelta >= 0 ? '快进' : '快退';
    _showGestureTip(
      icon: _dragSeekDelta >= 0 ? Icons.fast_forward_rounded : Icons.fast_rewind_rounded,
      text: '$label ${formatDuration(Duration(milliseconds: targetMs))} / ${formatDuration(_duration)} · ${(_dragSeekRatio * 100).round()}%',
      progress: _dragSeekRatio,
      dismissMs: 6000,
    );
  }

  void _onHorizontalDragEnd(DragEndDetails details) {
    if (!_dragSeeking) return;
    _dragSeeking = false;
    final ms = (_dragSeekRatio * _duration.inMilliseconds).round();
    if (_duration.inMilliseconds > 0) {
      _player.seek(Duration(milliseconds: ms));
    }
  }

  void _onVerticalDragStart(DragStartDetails details) {
    final settings = ref.read(browserSettingsProvider);
    final width = MediaQuery.of(context).size.width;
    _gestureIsBrightness = details.localPosition.dx < width / 2;
    if (_gestureIsBrightness) {
      if (!settings.playerBrightnessGesture) return;
    } else {
      if (!settings.playerVolumeGesture) return;
      _volumeLevel = ref.read(playerProvider).volume;
    }
  }

  void _onVerticalDragUpdate(DragUpdateDetails details) {
    final settings = ref.read(browserSettingsProvider);
    final height = MediaQuery.of(context).size.height;
    if (height <= 0) return;
    final sensitivity = settings.playerGestureSensitivity.clamp(0.5, 2.0);
    final delta = -(details.primaryDelta ?? 0) / (height * 0.65) * sensitivity;
    if (_gestureIsBrightness) {
      if (!settings.playerBrightnessGesture) return;
      final next = (_brightness + delta).clamp(0.2, 1.5);
      setState(() => _brightness = next);
      _showGestureTip(
        icon: Icons.brightness_6,
        text: '亮度 ${((next - 0.2) / 1.3 * 100).round()}%',
        progress: ((next - 0.2) / 1.3).clamp(0.0, 1.0),
      );
    } else {
      if (!settings.playerVolumeGesture) return;
      final next = (_volumeLevel + delta).clamp(0.0, 1.0);
      _volumeLevel = next;
      unawaited(_player.setVolume(next));
      ref.read(playerProvider.notifier).setVolume(next);
      _showGestureTip(
        icon: next <= 0.01 ? Icons.volume_off : Icons.volume_up,
        text: '音量 ${(next * 100).round()}%',
        progress: next,
      );
    }
  }

  void _onVerticalDragEnd(DragEndDetails details) {}

  Widget _buildControls(ThemeData theme, PlayerState playerState) {
    final maxMs = _duration.inMilliseconds > 0 ? _duration.inMilliseconds.toDouble() : 1.0;
    final posMs = _position.inMilliseconds.clamp(0, maxMs).toDouble();
    final progress = maxMs > 0 ? (posMs / maxMs).clamp(0.0, 1.0) : 0.0;
    final bufferRatio = maxMs > 0
        ? (_buffer.inMilliseconds.clamp(0, maxMs) / maxMs).clamp(0.0, 1.0)
        : 0.0;
    final palette = AppPalette.of(context);

    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: LayoutBuilder(
        builder: (ctx, boxConstraints) {
          // 窄屏时收紧按钮与左右边距，避免 9 个控制按钮横向溢出（RIGHT OVERFLOWED）
          final compact = boxConstraints.maxWidth < 420;
          return _buildControlsContent(
            theme, playerState, maxMs, progress, bufferRatio, palette, compact,
          );
        },
      ),
    );
  }

  Widget _buildControlsContent(
    ThemeData theme,
    PlayerState playerState,
    double maxMs,
    double progress,
    double bufferRatio,
    AppPalette palette,
    bool compact,
  ) {
    final horizontalPad = compact ? AppTokens.spaceMd : AppTokens.spaceLg;
    final iconMinWidth = compact ? 32.0 : 40.0;
    return Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Colors.transparent, Color(0x99000000), Color(0xE6000000)],
          ),
        ),
        padding: EdgeInsets.fromLTRB(
          horizontalPad,
          40,
          horizontalPad,
          AppTokens.spaceMd + MediaQuery.of(context).padding.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (_progressRestored && _position < const Duration(seconds: 2))
              Padding(
                padding: const EdgeInsets.only(bottom: AppTokens.spaceMd),
                child: AppPressable(
                  onTap: () {
                    _player.seek(Duration(milliseconds: playerState.resumePositionMs));
                    setState(() => _progressRestored = false);
                  },
                  borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppTokens.spaceLg,
                      vertical: AppTokens.spaceSm,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.history, size: 16, color: Colors.white),
                        SizedBox(width: AppTokens.spaceSm),
                        Text(
                          '从上次位置继续播放',
                          style: TextStyle(fontSize: AppTokens.textBodySm, color: Colors.white),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            Consumer(
              builder: (ctx, ref, _) {
                final tasks = ref.watch(downloadProvider);
                DownloadTask? active;
                for (final t in tasks) {
                  if ((_progressiveTaskId != null && t.id == _progressiveTaskId) ||
                      (_video != null && t.url == _video!.url)) {
                    active = t;
                    break;
                  }
                }
                if (active == null ||
                    (active.status != DownloadStatus.downloading &&
                        active.status != DownloadStatus.paused &&
                        active.status != DownloadStatus.completed)) {
                  return const SizedBox.shrink();
                }
                final label = switch (active.status) {
                  DownloadStatus.completed => '已保存到本地',
                  DownloadStatus.paused => '下载已暂停 · ${(active.progress * 100).toStringAsFixed(0)}%',
                  _ => '边下边播 · ${(active.progress * 100).toStringAsFixed(0)}% · ${formatBytes(active.speedBps)}/s',
                };
                return Padding(
                  padding: const EdgeInsets.only(bottom: AppTokens.spaceSm),
                  child: AppPressable(
                    onTap: _showDownloadSheet,
                    borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppTokens.spaceMd,
                        vertical: AppTokens.spaceXs,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            active.status == DownloadStatus.completed
                                ? Icons.check_circle_outline
                                : Icons.downloading_rounded,
                            size: 14,
                            color: Colors.white,
                          ),
                          const SizedBox(width: AppTokens.spaceXs),
                          Text(
                            label,
                            style: const TextStyle(
                              fontSize: AppTokens.textCaption,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
            Row(
              children: [
                Text(
                  formatDuration(_position),
                  style: const TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: Colors.white,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
                const SizedBox(width: AppTokens.spaceSm),
                Expanded(
                  child: _buildProgressTrack(
                    context,
                    _dragRatio ?? progress,
                    bufferRatio,
                    maxMs,
                    palette.primary,
                  ),
                ),
                const SizedBox(width: AppTokens.spaceSm),
                Text(
                  formatDuration(_duration),
                  style: const TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: Colors.white70,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppTokens.spaceSm),
            Row(
              children: [
                _controlIcon(
                  playerState.hasPrevious ? Icons.skip_previous : const IconData(0xe045, fontFamily: 'MaterialIcons'),
                  playerState.hasPrevious
                      ? () {
                          ref.read(playerProvider.notifier).previous();
                          _openCurrent();
                        }
                      : null,
                  minWidth: iconMinWidth,
                ),
                _controlIcon(
                  _playing ? Icons.pause : Icons.play_arrow,
                  () => _player.playOrPause(),
                  size: compact ? 26 : 30,
                  minWidth: iconMinWidth,
                ),
                _controlIcon(
                  Icons.skip_next,
                  playerState.hasNext
                      ? () {
                          ref.read(playerProvider.notifier).next();
                          _openCurrent();
                        }
                      : null,
                  minWidth: iconMinWidth,
                ),
                // 右侧工具组放进可缩放的 FittedBox：窄屏再多按钮也不会横向溢出（RIGHT OVERFLOWED）
                Expanded(
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerRight,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          _controlIcon(Icons.speed, _showSpeedMenu,
                              tooltip: '倍速', minWidth: iconMinWidth),
                          _controlIcon(Icons.high_quality_outlined, _showTracksMenu,
                              tooltip: '清晰度 / 轨道', minWidth: iconMinWidth),
                          _controlIcon(
                            playerState.subtitleEnabled ? Icons.subtitles : Icons.subtitles_off,
                            () async {
                              final enabled = !playerState.subtitleEnabled;
                              ref.read(playerProvider.notifier).setSubtitleEnabled(enabled);
                              await _player.setSubtitleTrack(
                                enabled
                                    ? const mk.SubtitleTrack('auto', null, null)
                                    : const mk.SubtitleTrack('no', null, null),
                              );
                            },
                            tooltip: '字幕',
                            minWidth: iconMinWidth,
                          ),
                          _controlIcon(Icons.brightness_6, _showBrightnessMenu,
                              tooltip: '亮度', minWidth: iconMinWidth),
                          _controlIcon(Icons.volume_up, _showVolumeMenu,
                              tooltip: '音量', minWidth: iconMinWidth),
                          _controlIcon(
                            _fullscreen ? Icons.fullscreen_exit : Icons.fullscreen,
                            _toggleFullscreen,
                            tooltip: '全屏 / 横屏锁定',
                            minWidth: iconMinWidth,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
  }

  Widget _controlIcon(IconData icon, VoidCallback? onPressed,
      {double size = 22, String? tooltip, double minWidth = 40}) {
    return Tooltip(
      message: tooltip ?? '',
      child: IconButton(
        icon: Icon(icon, size: size),
        color: onPressed == null ? Colors.white38 : Colors.white,
        onPressed: onPressed,
        constraints: BoxConstraints(minWidth: minWidth, minHeight: 36),
        padding: EdgeInsets.zero,
      ),
    );
  }

  Widget _buildProgressTrack(
    BuildContext context,
    double progress,
    double bufferRatio,
    double maxMs,
    Color accent,
  ) {
    return LayoutBuilder(
      builder: (ctx, constraints) {
        final width = constraints.maxWidth;
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (details) {
            final ratio = (details.localPosition.dx / width).clamp(0.0, 1.0);
            _player.seek(Duration(milliseconds: (ratio * maxMs).round()));
          },
          onHorizontalDragStart: (details) {
            final ratio = (details.localPosition.dx / width).clamp(0.0, 1.0);
            setState(() => _dragRatio = ratio);
          },
          onHorizontalDragUpdate: (details) {
            final ratio = (details.localPosition.dx / width).clamp(0.0, 1.0);
            setState(() => _dragRatio = ratio);
            _player.seek(Duration(milliseconds: (ratio * maxMs).round()));
          },
          onHorizontalDragEnd: (_) {
            setState(() => _dragRatio = null);
          },
          onHorizontalDragCancel: () {
            setState(() => _dragRatio = null);
          },
          child: SizedBox(
            height: 28,
            child: Stack(
              alignment: Alignment.centerLeft,
              children: [
                Container(
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.28),
                    borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                  ),
                ),
                Align(
                  alignment: Alignment(bufferRatio * 2 - 1, 0),
                  child: FractionallySizedBox(
                    widthFactor: bufferRatio,
                    child: Container(
                      height: 4,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.48),
                        borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                      ),
                    ),
                  ),
                ),
                Align(
                  alignment: Alignment(progress * 2 - 1, 0),
                  child: FractionallySizedBox(
                    widthFactor: progress,
                    child: Container(
                      height: 4,
                      decoration: BoxDecoration(
                        color: accent,
                        borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                      ),
                    ),
                  ),
                ),
                Align(
                  alignment: Alignment(progress * 2 - 1, 0),
                  child: Container(
                    width: 12,
                    height: 12,
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
                if (_dragRatio != null)
                  Positioned(
                    left: ((width - 68) * _dragRatio!).clamp(0.0, width - 68),
                    bottom: 28,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppTokens.spaceSm,
                        vertical: AppTokens.spaceXs,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.82),
                        borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                      ),
                      child: Text(
                        formatDuration(
                          Duration(milliseconds: (_dragRatio! * maxMs).round()),
                        ),
                        style: const TextStyle(
                          fontSize: AppTokens.textCaption,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _showSpeedMenu() async {
    final picked = await showModalBottomSheet<double>(
      context: context,
      backgroundColor: const Color(0xFF1C222D),
      barrierColor: const Color(0x66000000),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppTokens.radiusSheet),
        ),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppTokens.spaceLg, AppTokens.spaceMd, AppTokens.spaceLg, AppTokens.spaceLg,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white24,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: AppTokens.spaceMd),
              const Align(
                alignment: Alignment.centerLeft,
                child: Text('播放倍速',
                    style: TextStyle(
                        fontSize: AppTokens.textTitle,
                        fontWeight: AppTokens.weightSemiBold,
                        color: Colors.white)),
              ),
              const SizedBox(height: AppTokens.spaceSm),
              ...[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((s) => ListTile(
                    dense: true,
                    title: Text('${s}x',
                        style: TextStyle(
                          color: s == ref.read(playerProvider).speed
                              ? Colors.white
                              : Colors.white70,
                          fontWeight: s == ref.read(playerProvider).speed
                              ? AppTokens.weightSemiBold
                              : AppTokens.weightRegular,
                        )),
                    trailing: s == ref.read(playerProvider).speed
                        ? const Icon(Icons.check, color: Colors.white)
                        : null,
                    onTap: () => Navigator.pop(ctx, s),
                  )),
            ],
          ),
        ),
      ),
    );
    if (picked == null || !mounted) return;
    ref.read(playerProvider.notifier).setSpeed(picked);
    await _player.setRate(picked);
  }

  Future<void> _showTracksMenu() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF1C222D),
      barrierColor: const Color(0x66000000),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTokens.radiusSheet)),
      ),
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          // 限制最大高度并允许滚动，避免多轨道时 Bottom overflowed by 47px
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.8),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Padding(
                  padding: EdgeInsets.fromLTRB(
                    AppTokens.spaceLg, AppTokens.spaceMd, AppTokens.spaceLg, AppTokens.spaceSm,
                  ),
                  child: Text(
                    '清晰度 / 音轨 / 字幕',
                    style: TextStyle(
                      fontSize: AppTokens.textTitle,
                      fontWeight: AppTokens.weightSemiBold,
                      color: Colors.white,
                    ),
                  ),
                ),
                if (_tracks.video.length > 1)
                  _trackSection(
                    '清晰度',
                    _tracks.video.asMap().entries.map((e) {
                      final t = e.value;
                      final label = t.title ?? (t.w != null && t.h != null && t.w! > 0 && t.h! > 0
                          ? '${t.w}x${t.h}' : '画质 ${e.key + 1}');
                      return MapEntry(t.id, label);
                    }).toList(),
                    _track.video.id,
                    (id) => _player.setVideoTrack(
                      _tracks.video.firstWhere((t) => t.id == id),
                    ),
                  ),
                if (_tracks.audio.length > 1)
                  _trackSection(
                    '音轨',
                    _tracks.audio
                        .map((t) => MapEntry(t.id, _trackLabel(t.title ?? t.language ?? t.id)))
                        .toList(),
                    _track.audio.id,
                    (id) => _player.setAudioTrack(
                      _tracks.audio.firstWhere((t) => t.id == id),
                    ),
                  ),
                if (_tracks.subtitle.length > 1)
                  _trackSection(
                    '字幕',
                    _tracks.subtitle
                        .map((t) => MapEntry(t.id, _trackLabel(t.title ?? t.language ?? t.id)))
                        .toList(),
                    _track.subtitle.id,
                    (id) => _player.setSubtitleTrack(
                      _tracks.subtitle.firstWhere((t) => t.id == id),
                    ),
                  ),
                if (_variants.isNotEmpty)
                  _trackSection(
                    'M3U8 清晰度',
                    _variants.map((v) => MapEntry(v.url, v.quality ?? '默认')).toList(),
                    _video?.url ?? '',
                    (url) async {
                      final headers = _buildHeaders();
                      await _player.open(mk.Media(url, httpHeaders: headers), play: true);
                    },
                  ),
                const SizedBox(height: 8),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// 轨道原始 id 常为 auto / no，转换为可读中文标签
  String _trackLabel(String raw) {
    switch (raw.toLowerCase()) {
      case 'auto': return '自动';
      case 'no': return '关闭';
      case 'default': return '默认';
      default: return raw;
    }
  }

  Widget _trackSection(
    String title,
    List<MapEntry<String, String>> options,
    String selectedId,
    Future<void> Function(String id) onSelect,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Text(title, style: const TextStyle(color: Colors.white70, fontSize: 12)),
        ),
        ...options.map(
          (opt) => ListTile(
            dense: true,
            title: Text(opt.value, style: const TextStyle(color: Colors.white)),
            trailing: opt.key == selectedId
                ? const Icon(Icons.check, color: Colors.white)
                : null,
            onTap: () async {
              Navigator.pop(context);
              await onSelect(opt.key);
            },
          ),
        ),
      ],
    );
  }

  Future<void> _showBrightnessMenu() async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF1C222D),
      barrierColor: const Color(0x66000000),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTokens.radiusSheet)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: StatefulBuilder(
            builder: (ctx, setStateSheet) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Align(
                  alignment: Alignment.centerLeft,
                  child: Text('亮度',
                      style: TextStyle(
                        fontSize: AppTokens.textTitle,
                        fontWeight: AppTokens.weightSemiBold,
                        color: Colors.white)),
                ),
                Slider(
                  value: _brightness,
                  min: 0.3,
                  max: 1.3,
                  onChanged: (v) {
                    setStateSheet(() => _brightness = v);
                    setState(() => _brightness = v);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showVolumeMenu() async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF1C222D),
      barrierColor: const Color(0x66000000),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTokens.radiusSheet)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppTokens.spaceLg, AppTokens.spaceMd, AppTokens.spaceLg, AppTokens.spaceXl,
          ),
          child: StatefulBuilder(
            builder: (ctx, setStateSheet) => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white24,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: AppTokens.spaceMd),
                const Text('音量',
                    style: TextStyle(
                      fontSize: AppTokens.textTitle,
                      fontWeight: AppTokens.weightSemiBold,
                      color: Colors.white)),
                Slider(
                  value: _player.state.volume,
                  onChanged: (v) async {
                    setStateSheet(() {});
                    await _player.setVolume(v);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Map<String, String> _buildHeaders() {
    final video = _video;
    final headers = <String, String>{...?video?.headers};
    if (video?.referer != null && video!.referer!.isNotEmpty) {
      headers['Referer'] = video.referer!;
    }
    if (video?.cookies != null && video!.cookies!.isNotEmpty) {
      headers['Cookie'] = video.cookies!;
    }
    if (video?.userAgent != null && video!.userAgent!.isNotEmpty) {
      headers['User-Agent'] = video.userAgent!;
    }
    return headers;
  }

  /// 亮度调节矩阵（0.3 ~ 1.3）
  static List<double> _brightnessMatrix(double factor) => [
        factor, 0, 0, 0, 0,
        0, factor, 0, 0, 0,
        0, 0, factor, 0, 0,
        0, 0, 0, 1, 0,
      ];
}
