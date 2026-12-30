import 'dart:convert';

import 'video.dart';

/// 标签页加载状态
enum TabLoadState {
  idle,
  loading,
  loaded,
  error,
}

/// 标签页数据模型（与 WebView 实例生命周期分离）
///
/// 持久化 URL、标题、favicon、滚动位置、历史栈、加载状态和视频识别结果；
/// WebView 实例仅由当前活动标签持有，切换标签时不重复创建／初始化。
class BrowserTab {
  const BrowserTab({
    required this.id,
    required this.url,
    this.title = '新标签页',
    this.favicon,
    this.scrollY = 0,
    this.historyStack = const [],
    this.historyIndex = -1,
    this.loadState = TabLoadState.idle,
    this.errorMessage,
    this.errorCode,
    this.videos = const [],
    this.position = 0,
    this.isActive = false,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String url;
  final String title;
  final String? favicon;
  final int scrollY;
  final List<String> historyStack;
  final int historyIndex;
  final TabLoadState loadState;
  final String? errorMessage;
  final String? errorCode;
  final List<DetectedVideo> videos;
  final int position;
  final bool isActive;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  bool get canGoBack => historyIndex > 0;
  bool get canGoForward =>
      historyIndex >= 0 && historyIndex < historyStack.length - 1;

  BrowserTab copyWith({
    String? id,
    String? url,
    String? title,
    String? favicon,
    int? scrollY,
    List<String>? historyStack,
    int? historyIndex,
    TabLoadState? loadState,
    String? errorMessage,
    String? errorCode,
    List<DetectedVideo>? videos,
    int? position,
    bool? isActive,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return BrowserTab(
      id: id ?? this.id,
      url: url ?? this.url,
      title: title ?? this.title,
      favicon: favicon ?? this.favicon,
      scrollY: scrollY ?? this.scrollY,
      historyStack: historyStack ?? this.historyStack,
      historyIndex: historyIndex ?? this.historyIndex,
      loadState: loadState ?? this.loadState,
      errorMessage: errorMessage ?? this.errorMessage,
      errorCode: errorCode ?? this.errorCode,
      videos: videos ?? this.videos,
      position: position ?? this.position,
      isActive: isActive ?? this.isActive,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory BrowserTab.fromMap(Map<String, dynamic> map) => BrowserTab(
        id: map['id'] as String,
        url: map['url'] as String? ?? '',
        title: map['title'] as String? ?? '新标签页',
        favicon: map['favicon'] as String?,
        scrollY: (map['scroll_y'] as int?) ?? 0,
        historyStack: _decodeStringList(map['history_stack_json']),
        historyIndex: (map['history_index'] as int?) ?? -1,
        loadState: TabLoadState.values.firstWhere(
          (e) => e.name == map['loading_state'],
          orElse: () => TabLoadState.idle,
        ),
        errorMessage: map['error_message'] as String?,
        errorCode: map['error_code'] as String?,
        videos: _decodeVideos(map['video_results_json']),
        position: (map['position'] as int?) ?? 0,
        isActive: (map['is_active'] as int?) == 1,
        createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
        updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
        deleted: (map['deleted'] as int?) == 1,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'url': url,
        'title': title,
        'favicon': favicon,
        'scroll_y': scrollY,
        'history_stack_json': jsonEncode(historyStack),
        'history_index': historyIndex,
        'loading_state': loadState.name,
        'error_message': errorMessage,
        'error_code': errorCode,
        'video_results_json': jsonEncode(videos.map((v) => v.toMap()).toList()),
        'position': position,
        'is_active': isActive ? 1 : 0,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

List<String> _decodeStringList(Object? raw) {
  if (raw == null) return const [];
  try {
    final list = jsonDecode(raw.toString()) as List<dynamic>;
    return list.map((e) => e.toString()).toList();
  } catch (_) {
    return const [];
  }
}

List<DetectedVideo> _decodeVideos(Object? raw) {
  if (raw == null) return const [];
  try {
    final list = jsonDecode(raw.toString()) as List<dynamic>;
    return list
        .map((e) => DetectedVideo.fromMap(Map<String, dynamic>.from(e as Map)))
        .toList();
  } catch (_) {
    return const [];
  }
}
