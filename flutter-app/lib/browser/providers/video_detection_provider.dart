import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../data/browser_dao.dart';
import '../models/video.dart';
import '../services/video_detector.dart';
import 'browser_dependencies.dart';

enum VideoDetectionStatus { idle, detecting, success, failed }

/// 视频识别 Provider（DOM 扫描 + 网络监听合并、去重、手动添加、收藏）
class VideoDetectionProvider extends StateNotifier<VideoDetectionState> {
  VideoDetectionProvider(this._dao) : super(const VideoDetectionState());

  final BrowserDao _dao;
  static const _uuid = Uuid();

  String? _pageCookies;
  String? _pageReferer;
  String? _pageUserAgent;

  /// 保存当前页面的鉴权上下文（仅用于授权范围内的视频播放/下载，不写入日志）
  void setPageAuthContext({
    required String pageUrl,
    String? cookies,
    String? referer,
    String? userAgent,
  }) {
    // 由当前活跃页面的 onPageFinished 调用；页面可能重定向，
    // 因此不严格比对 URL 字符串，避免鉴权上下文丢失。
    _pageCookies = cookies;
    _pageReferer = referer;
    _pageUserAgent = userAgent;
    state = state.copyWith(videos: _withAuth(state.videos));
  }

  List<DetectedVideo> _withAuth(List<DetectedVideo> videos) => videos
      .map(
        (v) => v.copyWith(
          cookies: v.cookies ?? _pageCookies,
          referer: v.referer ?? _pageReferer,
          userAgent: v.userAgent ?? _pageUserAgent,
        ),
      )
      .toList();

  void beginDetection(String pageUrl) {
    final changed = state.pageUrl != pageUrl;
    state = state.copyWith(
      pageUrl: pageUrl,
      status: VideoDetectionStatus.detecting,
      error: null,
      videos: changed ? const [] : state.videos,
      networkRecords: changed ? const [] : state.networkRecords,
      hasMse: changed ? false : state.hasMse,
    );
  }

  /// DOM 扫描回传：去重、过滤并合并先前网络记录，异步写库
  Future<void> applyDomResult(VideoDetectionResult result) async {
    final merged = _withAuth(VideoDetector.mergeNetworkRecords(
      result.videos,
      state.networkRecords,
    ));
    state = state.copyWith(
      pageUrl: result.pageUrl.isNotEmpty ? result.pageUrl : state.pageUrl,
      pageTitle: result.title,
      videos: merged,
      hasMse: result.hasMse,
      status: VideoDetectionStatus.success,
      error: null,
      detectedAt: DateTime.now(),
    );
    if (result.pageUrl.isNotEmpty) {
      await _dao.replaceDetectedVideos(result.pageUrl, merged);
    }
  }

  /// 网络监听回传：补全鉴权请求头与 MIME 信息，并将纯网络命中的资源转为可播条目
  Future<void> applyNetworkRecords(
    String pageUrl,
    List<MediaNetworkRecord> records,
  ) async {
    final existing = [...state.networkRecords];
    final seen = existing.map((e) => e.url.split('#').first).toSet();
    for (final record in records) {
      final key = record.url.split('#').first;
      if (seen.add(key)) existing.add(record);
    }
    final effectivePageUrl = pageUrl.isNotEmpty ? pageUrl : state.pageUrl;
    final fromNetwork = VideoDetector.videosFromNetworkRecords(
      existing,
      pageUrl: effectivePageUrl,
      pageTitle: state.pageTitle,
    );
    // DOM 结果优先，网络探测结果作为补充
    final byUrl = {for (final v in state.videos) v.url.split('#').first: v};
    for (final v in fromNetwork) {
      byUrl.putIfAbsent(v.url.split('#').first, () => v);
    }
    final merged = _withAuth(
      VideoDetector.mergeNetworkRecords(byUrl.values.toList(), existing),
    );
    state = state.copyWith(
      pageUrl: effectivePageUrl,
      networkRecords: existing,
      videos: merged,
      status: merged.isEmpty ? state.status : VideoDetectionStatus.success,
    );
    if (effectivePageUrl.isNotEmpty && merged.isNotEmpty) {
      await _dao.replaceDetectedVideos(effectivePageUrl, merged);
    }
  }

  Future<void> failDetection(String reason) async {
    state = state.copyWith(
      status: VideoDetectionStatus.failed,
      error: reason,
    );
  }

  /// 用户手动粘贴视频地址
  Future<DetectedVideo> addManualVideo(
    String url, {
    String? pageUrl,
    String? title,
    Map<String, String> headers = const {},
    String? referer,
    String? cookies,
  }) async {
    final video = DetectedVideo(
      id: _uuid.v4(),
      url: url,
      pageUrl: pageUrl ?? state.pageUrl,
      title: title ?? url,
      format: _formatOf(url),
      siteName: _hostOf(pageUrl ?? state.pageUrl),
      headers: headers,
      referer: referer,
      cookies: cookies,
      detectedAt: DateTime.now(),
      source: 'manual',
    );
    await _dao.upsertVideo(video);
    state = state.copyWith(
      videos: [...state.videos, video],
      status: VideoDetectionStatus.success,
    );
    return video;
  }

  Future<void> toggleFavorite(DetectedVideo video) async {
    final next = !video.isFavorite;
    await _dao.setVideoFavorite(video.id, next);
    state = state.copyWith(
      videos: [
        for (final v in state.videos)
          if (v.id == video.id) v.copyWith(isFavorite: next)
          else v,
      ],
    );
  }

  Future<void> loadFavorites() async {
    final favorites = await _dao.getVideos(favoriteOnly: true, limit: 50);
    state = state.copyWith(favorites: favorites);
  }

  static String? _formatOf(String url) {
    final lower = url.toLowerCase();
    for (final ext in ['m3u8', 'mp4', 'm4v', 'webm', 'mov', 'ogv', 'flv', 'ts']) {
      if (lower.contains('.$ext')) return ext;
    }
    return null;
  }

  static String _hostOf(String url) {
    final uri = Uri.tryParse(url);
    return uri?.host ?? '';
  }
}

class VideoDetectionState {
  const VideoDetectionState({
    this.pageUrl = '',
    this.pageTitle = '',
    this.videos = const [],
    this.networkRecords = const [],
    this.favorites = const [],
    this.status = VideoDetectionStatus.idle,
    this.error,
    this.detectedAt,
    this.hasMse = false,
  });

  final String pageUrl;
  final String pageTitle;
  final List<DetectedVideo> videos;
  final List<MediaNetworkRecord> networkRecords;
  final List<DetectedVideo> favorites;
  final VideoDetectionStatus status;
  final String? error;
  final DateTime? detectedAt;
  final bool hasMse;

  VideoDetectionState copyWith({
    String? pageUrl,
    String? pageTitle,
    List<DetectedVideo>? videos,
    List<MediaNetworkRecord>? networkRecords,
    List<DetectedVideo>? favorites,
    VideoDetectionStatus? status,
    String? error,
    DateTime? detectedAt,
    bool? hasMse,
  }) =>
      VideoDetectionState(
        pageUrl: pageUrl ?? this.pageUrl,
        pageTitle: pageTitle ?? this.pageTitle,
        videos: videos ?? this.videos,
        networkRecords: networkRecords ?? this.networkRecords,
        favorites: favorites ?? this.favorites,
        status: status ?? this.status,
        error: error ?? this.error,
        detectedAt: detectedAt ?? this.detectedAt,
        hasMse: hasMse ?? this.hasMse,
      );
}

final videoDetectionProvider =
    StateNotifierProvider<VideoDetectionProvider, VideoDetectionState>(
  (ref) => VideoDetectionProvider(ref.watch(browserDaoProvider)),
);
