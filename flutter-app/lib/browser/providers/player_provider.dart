import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/settings.dart';
import '../models/video.dart';
import 'browser_dependencies.dart';
import 'browser_settings_provider.dart';

/// 播放器 Provider：播放列表、进度记忆、清晰度/倍速/字幕偏好
class PlayerProvider extends StateNotifier<PlayerState> {
  PlayerProvider(this._dao, BrowserSettings settings)
      : super(PlayerState(settings: settings));

  final BrowserDao _dao;

  Future<void> open(
    DetectedVideo video, {
    List<DetectedVideo> playlist = const [],
  }) async {
    final settings = state.settings;
    final progress = settings.playProgressMemory
        ? await _dao.getProgress(video.progressKey)
        : null;
    state = state.copyWith(
      current: video,
      playlist: playlist.isEmpty ? [video] : playlist,
      resumePositionMs: progress != null && !progress.completed ? progress.positionMs : 0,
      speed: settings.defaultSpeed,
      subtitleEnabled: settings.subtitleEnabled,
      subtitleFontSize: settings.subtitleFontSize,
      subtitleColor: settings.subtitleColor,
      quality: settings.defaultQuality,
    );
  }

  Future<void> saveProgress({
    required int positionMs,
    required int durationMs,
    bool completed = false,
  }) async {
    final video = state.current;
    if (video == null || !state.settings.playProgressMemory) return;
    final progress = VideoPlayProgress(
      id: video.progressKey,
      progressKey: video.progressKey,
      videoUrl: video.url,
      pageUrl: video.pageUrl,
      positionMs: positionMs,
      durationMs: durationMs,
      completed: completed,
      lastPlayedAt: DateTime.now(),
    );
    await _dao.saveProgress(progress);
    state = state.copyWith(resumePositionMs: positionMs, completed: completed);
  }

  Future<VideoPlayProgress?> loadProgress(DetectedVideo video) =>
      _dao.getProgress(video.progressKey);

  void next() {
    final list = state.playlist;
    if (list.isEmpty || state.current == null) return;
    final index = list.indexWhere((v) => v.url == state.current!.url);
    if (index >= 0 && index + 1 < list.length) {
      open(list[index + 1], playlist: list);
    }
  }

  void previous() {
    final list = state.playlist;
    if (list.isEmpty || state.current == null) return;
    final index = list.indexWhere((v) => v.url == state.current!.url);
    if (index > 0) {
      open(list[index - 1], playlist: list);
    }
  }

  void setSpeed(double speed) => state = state.copyWith(speed: speed);
  void setQuality(String quality) => state = state.copyWith(quality: quality);
  void setSubtitleEnabled(bool enabled) =>
      state = state.copyWith(subtitleEnabled: enabled);
  void setSubtitleStyle({double? fontSize, String? color}) => state = state.copyWith(
        subtitleFontSize: fontSize ?? state.subtitleFontSize,
        subtitleColor: color ?? state.subtitleColor,
      );
  void setVolume(double volume) => state = state.copyWith(volume: volume.clamp(0.0, 1.0));
  void setBrightness(double brightness) =>
      state = state.copyWith(brightness: brightness.clamp(0.0, 1.0));
}

class PlayerState {
  const PlayerState({
    this.current,
    this.playlist = const [],
    this.resumePositionMs = 0,
    this.completed = false,
    this.speed = 1.0,
    this.quality = '自动',
    this.volume = 1.0,
    this.brightness = 1.0,
    this.subtitleEnabled = true,
    this.subtitleFontSize = 16.0,
    this.subtitleColor = '#FFFFFF',
    this.settings = const BrowserSettings(),
  });

  final DetectedVideo? current;
  final List<DetectedVideo> playlist;
  final int resumePositionMs;
  final bool completed;
  final double speed;
  final String quality;
  final double volume;
  final double brightness;
  final bool subtitleEnabled;
  final double subtitleFontSize;
  final String subtitleColor;
  final BrowserSettings settings;

  bool get hasNext {
    if (current == null || playlist.length < 2) return false;
    final index = playlist.indexWhere((v) => v.url == current!.url);
    return index >= 0 && index + 1 < playlist.length;
  }

  bool get hasPrevious {
    if (current == null || playlist.length < 2) return false;
    final index = playlist.indexWhere((v) => v.url == current!.url);
    return index > 0;
  }

  PlayerState copyWith({
    DetectedVideo? current,
    List<DetectedVideo>? playlist,
    int? resumePositionMs,
    bool? completed,
    double? speed,
    String? quality,
    double? volume,
    double? brightness,
    bool? subtitleEnabled,
    double? subtitleFontSize,
    String? subtitleColor,
    BrowserSettings? settings,
  }) =>
      PlayerState(
        current: current ?? this.current,
        playlist: playlist ?? this.playlist,
        resumePositionMs: resumePositionMs ?? this.resumePositionMs,
        completed: completed ?? this.completed,
        speed: speed ?? this.speed,
        quality: quality ?? this.quality,
        volume: volume ?? this.volume,
        brightness: brightness ?? this.brightness,
        subtitleEnabled: subtitleEnabled ?? this.subtitleEnabled,
        subtitleFontSize: subtitleFontSize ?? this.subtitleFontSize,
        subtitleColor: subtitleColor ?? this.subtitleColor,
        settings: settings ?? this.settings,
      );
}

final playerProvider = StateNotifierProvider<PlayerProvider, PlayerState>(
  (ref) => PlayerProvider(
    ref.watch(browserDaoProvider),
    ref.watch(browserSettingsProvider),
  ),
);
