import 'dart:convert';

/// 浏览器设置（独立存储在 browser_settings 表，不污染业务 SharedPreferences）
class BrowserSettings {
  const BrowserSettings({
    this.defaultEngineId = 'baidu',
    this.autoDefaultEngine = true,
    this.searchSuggestionsEnabled = true,
    this.autocompleteEnabled = true,
    this.historyRetentionDays = 90,
    this.searchHistoryRetentionDays = 30,
    this.videoAutoDetection = true,
    this.videoNetworkMonitoring = true,
    this.playProgressMemory = true,
    this.backgroundPlayback = true,
    this.defaultQuality = '自动',
    this.defaultSpeed = 1.0,
    this.subtitleEnabled = true,
    this.subtitleFontSize = 16.0,
    this.subtitleColor = '#FFFFFF',
    this.downloadDir,
    this.allowDownloadOnMobileData = false,
    this.autoClearCache = false,
    this.maxActiveWebViews = 3,
    // ---- 能力开关（长文档：广告拦截 / 跳转拦截 / 外部 App 确认 / 播放器手势）----
    this.adBlockEnabled = true,
    this.redirectGuardEnabled = true,
    this.externalAppConfirmEnabled = true,
    this.playerLongPressSpeed = 2.0,
    this.playerSwipeSeekEnabled = true,
    this.playerBrightnessGesture = true,
    this.playerVolumeGesture = true,
    this.playerDoubleTapPause = true,
    this.playerAutoFullscreen = true,
    this.playerGestureSensitivity = 1.0,
    this.videoAutoOpenPlayer = true,
  });

  final String defaultEngineId;

  /// 是否根据网络可达性自动选择默认引擎（无 VPN 用百度，可用 Google）
  /// 用户手动指定默认引擎后自动关闭，避免覆盖手动选择
  final bool autoDefaultEngine;
  final bool searchSuggestionsEnabled;
  final bool autocompleteEnabled;
  final int historyRetentionDays;
  final int searchHistoryRetentionDays;
  final bool videoAutoDetection;
  final bool videoNetworkMonitoring;
  final bool playProgressMemory;
  final bool backgroundPlayback;
  final String defaultQuality;
  final double defaultSpeed;
  final bool subtitleEnabled;
  final double subtitleFontSize;
  final String subtitleColor;
  final String? downloadDir;
  final bool allowDownloadOnMobileData;
  final bool autoClearCache;
  final int maxActiveWebViews;

  /// 广告自动识别与清除
  final bool adBlockEnabled;

  /// 恶意跳转 / 返回死循环拦截
  final bool redirectGuardEnabled;

  /// 外部 App 拉起强制确认
  final bool externalAppConfirmEnabled;

  /// 长按倍速（默认 2.0x）
  final double playerLongPressSpeed;
  final bool playerSwipeSeekEnabled;
  final bool playerBrightnessGesture;
  final bool playerVolumeGesture;
  final bool playerDoubleTapPause;
  final bool playerAutoFullscreen;

  /// 手势灵敏度（0.5 ~ 2.0）
  final double playerGestureSensitivity;

  /// 识别到视频后自动拉起播放器（展示封面/播放浮层）
  final bool videoAutoOpenPlayer;

  BrowserSettings copyWith({
    String? defaultEngineId,
    bool? autoDefaultEngine,
    bool? searchSuggestionsEnabled,
    bool? autocompleteEnabled,
    int? historyRetentionDays,
    int? searchHistoryRetentionDays,
    bool? videoAutoDetection,
    bool? videoNetworkMonitoring,
    bool? playProgressMemory,
    bool? backgroundPlayback,
    String? defaultQuality,
    double? defaultSpeed,
    bool? subtitleEnabled,
    double? subtitleFontSize,
    String? subtitleColor,
    String? downloadDir,
    bool? allowDownloadOnMobileData,
    bool? autoClearCache,
    int? maxActiveWebViews,
    bool? adBlockEnabled,
    bool? redirectGuardEnabled,
    bool? externalAppConfirmEnabled,
    double? playerLongPressSpeed,
    bool? playerSwipeSeekEnabled,
    bool? playerBrightnessGesture,
    bool? playerVolumeGesture,
    bool? playerDoubleTapPause,
    bool? playerAutoFullscreen,
    double? playerGestureSensitivity,
    bool? videoAutoOpenPlayer,
    bool clearDownloadDir = false,
  }) {
    return BrowserSettings(
      defaultEngineId: defaultEngineId ?? this.defaultEngineId,
      autoDefaultEngine: autoDefaultEngine ?? this.autoDefaultEngine,
      searchSuggestionsEnabled:
          searchSuggestionsEnabled ?? this.searchSuggestionsEnabled,
      autocompleteEnabled: autocompleteEnabled ?? this.autocompleteEnabled,
      historyRetentionDays: historyRetentionDays ?? this.historyRetentionDays,
      searchHistoryRetentionDays:
          searchHistoryRetentionDays ?? this.searchHistoryRetentionDays,
      videoAutoDetection: videoAutoDetection ?? this.videoAutoDetection,
      videoNetworkMonitoring:
          videoNetworkMonitoring ?? this.videoNetworkMonitoring,
      playProgressMemory: playProgressMemory ?? this.playProgressMemory,
      backgroundPlayback: backgroundPlayback ?? this.backgroundPlayback,
      defaultQuality: defaultQuality ?? this.defaultQuality,
      defaultSpeed: defaultSpeed ?? this.defaultSpeed,
      subtitleEnabled: subtitleEnabled ?? this.subtitleEnabled,
      subtitleFontSize: subtitleFontSize ?? this.subtitleFontSize,
      subtitleColor: subtitleColor ?? this.subtitleColor,
      downloadDir: clearDownloadDir ? null : (downloadDir ?? this.downloadDir),
      allowDownloadOnMobileData:
          allowDownloadOnMobileData ?? this.allowDownloadOnMobileData,
      autoClearCache: autoClearCache ?? this.autoClearCache,
      maxActiveWebViews: maxActiveWebViews ?? this.maxActiveWebViews,
      adBlockEnabled: adBlockEnabled ?? this.adBlockEnabled,
      redirectGuardEnabled: redirectGuardEnabled ?? this.redirectGuardEnabled,
      externalAppConfirmEnabled:
          externalAppConfirmEnabled ?? this.externalAppConfirmEnabled,
      playerLongPressSpeed: playerLongPressSpeed ?? this.playerLongPressSpeed,
      playerSwipeSeekEnabled:
          playerSwipeSeekEnabled ?? this.playerSwipeSeekEnabled,
      playerBrightnessGesture:
          playerBrightnessGesture ?? this.playerBrightnessGesture,
      playerVolumeGesture: playerVolumeGesture ?? this.playerVolumeGesture,
      playerDoubleTapPause: playerDoubleTapPause ?? this.playerDoubleTapPause,
      playerAutoFullscreen: playerAutoFullscreen ?? this.playerAutoFullscreen,
      playerGestureSensitivity:
          playerGestureSensitivity ?? this.playerGestureSensitivity,
      videoAutoOpenPlayer: videoAutoOpenPlayer ?? this.videoAutoOpenPlayer,
    );
  }

  Map<String, dynamic> toJson() => {
        'defaultEngineId': defaultEngineId,
        'autoDefaultEngine': autoDefaultEngine,
        'searchSuggestionsEnabled': searchSuggestionsEnabled,
        'autocompleteEnabled': autocompleteEnabled,
        'historyRetentionDays': historyRetentionDays,
        'searchHistoryRetentionDays': searchHistoryRetentionDays,
        'videoAutoDetection': videoAutoDetection,
        'videoNetworkMonitoring': videoNetworkMonitoring,
        'playProgressMemory': playProgressMemory,
        'backgroundPlayback': backgroundPlayback,
        'defaultQuality': defaultQuality,
        'defaultSpeed': defaultSpeed,
        'subtitleEnabled': subtitleEnabled,
        'subtitleFontSize': subtitleFontSize,
        'subtitleColor': subtitleColor,
        'downloadDir': downloadDir,
        'allowDownloadOnMobileData': allowDownloadOnMobileData,
        'autoClearCache': autoClearCache,
        'maxActiveWebViews': maxActiveWebViews,
        'adBlockEnabled': adBlockEnabled,
        'redirectGuardEnabled': redirectGuardEnabled,
        'externalAppConfirmEnabled': externalAppConfirmEnabled,
        'playerLongPressSpeed': playerLongPressSpeed,
        'playerSwipeSeekEnabled': playerSwipeSeekEnabled,
        'playerBrightnessGesture': playerBrightnessGesture,
        'playerVolumeGesture': playerVolumeGesture,
        'playerDoubleTapPause': playerDoubleTapPause,
        'playerAutoFullscreen': playerAutoFullscreen,
        'playerGestureSensitivity': playerGestureSensitivity,
        'videoAutoOpenPlayer': videoAutoOpenPlayer,
      };

  factory BrowserSettings.fromJson(Map<String, dynamic> json) => BrowserSettings(
        defaultEngineId: json['defaultEngineId'] as String? ?? 'baidu',
        autoDefaultEngine: json['autoDefaultEngine'] as bool? ?? true,
        searchSuggestionsEnabled: json['searchSuggestionsEnabled'] as bool? ?? true,
        autocompleteEnabled: json['autocompleteEnabled'] as bool? ?? true,
        historyRetentionDays: (json['historyRetentionDays'] as num?)?.toInt() ?? 90,
        searchHistoryRetentionDays:
            (json['searchHistoryRetentionDays'] as num?)?.toInt() ?? 30,
        videoAutoDetection: json['videoAutoDetection'] as bool? ?? true,
        videoNetworkMonitoring: json['videoNetworkMonitoring'] as bool? ?? true,
        playProgressMemory: json['playProgressMemory'] as bool? ?? true,
        backgroundPlayback: json['backgroundPlayback'] as bool? ?? true,
        defaultQuality: json['defaultQuality'] as String? ?? '自动',
        defaultSpeed: (json['defaultSpeed'] as num?)?.toDouble() ?? 1.0,
        subtitleEnabled: json['subtitleEnabled'] as bool? ?? true,
        subtitleFontSize: (json['subtitleFontSize'] as num?)?.toDouble() ?? 16.0,
        subtitleColor: json['subtitleColor'] as String? ?? '#FFFFFF',
        downloadDir: json['downloadDir'] as String?,
        allowDownloadOnMobileData:
            json['allowDownloadOnMobileData'] as bool? ?? false,
        autoClearCache: json['autoClearCache'] as bool? ?? false,
        maxActiveWebViews: (json['maxActiveWebViews'] as num?)?.toInt() ?? 3,
        adBlockEnabled: json['adBlockEnabled'] as bool? ?? true,
        redirectGuardEnabled: json['redirectGuardEnabled'] as bool? ?? true,
        externalAppConfirmEnabled:
            json['externalAppConfirmEnabled'] as bool? ?? true,
        playerLongPressSpeed:
            (json['playerLongPressSpeed'] as num?)?.toDouble() ?? 2.0,
        playerSwipeSeekEnabled: json['playerSwipeSeekEnabled'] as bool? ?? true,
        playerBrightnessGesture:
            json['playerBrightnessGesture'] as bool? ?? true,
        playerVolumeGesture: json['playerVolumeGesture'] as bool? ?? true,
        playerDoubleTapPause: json['playerDoubleTapPause'] as bool? ?? true,
        playerAutoFullscreen: json['playerAutoFullscreen'] as bool? ?? true,
        playerGestureSensitivity:
            ((json['playerGestureSensitivity'] as num?)?.toDouble() ?? 1.0)
                .clamp(0.5, 2.0),
        videoAutoOpenPlayer: json['videoAutoOpenPlayer'] as bool? ?? true,
      );

  static BrowserSettings decode(String raw) {
    try {
      return BrowserSettings.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return const BrowserSettings();
    }
  }

  String encode() => jsonEncode(toJson());
}
