import 'dart:convert';

/// 视频清晰度变体（M3U8 子播放列表或同一视频的多清晰度源）
class VideoVariant {
  const VideoVariant({
    required this.url,
    this.quality,
    this.bandwidth,
    this.format,
    this.audioTrack,
    this.subtitleUrl,
  });

  final String url;
  final String? quality;
  final int? bandwidth;
  final String? format;
  final String? audioTrack;
  final String? subtitleUrl;

  Map<String, dynamic> toMap() => {
        'url': url,
        'quality': quality,
        'bandwidth': bandwidth,
        'format': format,
        'audio_track': audioTrack,
        'subtitle_url': subtitleUrl,
      };

  factory VideoVariant.fromMap(Map<String, dynamic> map) => VideoVariant(
        url: map['url'] as String? ?? '',
        quality: map['quality'] as String?,
        bandwidth: map['bandwidth'] as int?,
        format: map['format'] as String?,
        audioTrack: map['audio_track'] as String?,
        subtitleUrl: map['subtitle_url'] as String?,
      );
}

/// 网络监听采集到的媒体资源记录（第二阶段）
class MediaNetworkRecord {
  const MediaNetworkRecord({
    required this.url,
    this.method = 'GET',
    this.statusCode,
    this.contentType,
    this.contentLength,
    this.referer,
    this.userAgent,
    this.requestHeaders = const {},
    this.capturedAt,
  });

  final String url;
  final String method;
  final int? statusCode;
  final String? contentType;
  final int? contentLength;
  final String? referer;
  final String? userAgent;
  final Map<String, String> requestHeaders;
  final DateTime? capturedAt;

  Map<String, dynamic> toMap() => {
        'url': url,
        'method': method,
        'status_code': statusCode,
        'content_type': contentType,
        'content_length': contentLength,
        'referer': referer,
        'user_agent': userAgent,
        'request_headers': requestHeaders,
        'captured_at': (capturedAt ?? DateTime.now()).toIso8601String(),
      };

  factory MediaNetworkRecord.fromMap(Map<String, dynamic> map) =>
      MediaNetworkRecord(
        url: map['url'] as String? ?? '',
        method: map['method'] as String? ?? 'GET',
        statusCode: map['status_code'] as int?,
        contentType: map['content_type'] as String?,
        contentLength: map['content_length'] as int?,
        referer: map['referer'] as String?,
        userAgent: map['user_agent'] as String?,
        requestHeaders: (map['request_headers'] as Map<String, dynamic>? ?? const {})
            .map((k, v) => MapEntry(k, v.toString())),
        capturedAt: DateTime.tryParse(map['captured_at'] as String? ?? ''),
      );
}

/// 识别到的视频资源
class DetectedVideo {
  const DetectedVideo({
    required this.id,
    required this.url,
    required this.pageUrl,
    this.title,
    this.cover,
    this.durationMs,
    this.quality,
    this.format,
    this.subtitleUrl,
    this.siteName,
    this.headers = const {},
    this.referer,
    this.userAgent,
    this.cookies,
    this.variants = const [],
    this.detectedAt,
    this.isFavorite = false,
    this.source = 'dom',
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String url;

  /// 视频源地址（与表中的 source_url 对应）
  final String pageUrl;
  final String? title;
  final String? cover;
  final int? durationMs;
  final String? quality;
  final String? format;
  final String? subtitleUrl;
  final String? siteName;
  final Map<String, String> headers;
  final String? referer;
  final String? userAgent;
  final String? cookies;
  final List<VideoVariant> variants;
  final DateTime? detectedAt;
  final bool isFavorite;

  /// dom / network / manual
  final String source;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  /// 按视频 URL + 来源页面生成稳定 key（不含用户标识，本地单用户场景）
  String get progressKey => VideoPlayProgress.buildKey(url, pageUrl);

  DetectedVideo copyWith({
    String? id,
    String? url,
    String? pageUrl,
    String? title,
    String? cover,
    int? durationMs,
    String? quality,
    String? format,
    String? subtitleUrl,
    String? siteName,
    Map<String, String>? headers,
    String? referer,
    String? userAgent,
    String? cookies,
    List<VideoVariant>? variants,
    DateTime? detectedAt,
    bool? isFavorite,
    String? source,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return DetectedVideo(
      id: id ?? this.id,
      url: url ?? this.url,
      pageUrl: pageUrl ?? this.pageUrl,
      title: title ?? this.title,
      cover: cover ?? this.cover,
      durationMs: durationMs ?? this.durationMs,
      quality: quality ?? this.quality,
      format: format ?? this.format,
      subtitleUrl: subtitleUrl ?? this.subtitleUrl,
      siteName: siteName ?? this.siteName,
      headers: headers ?? this.headers,
      referer: referer ?? this.referer,
      userAgent: userAgent ?? this.userAgent,
      cookies: cookies ?? this.cookies,
      variants: variants ?? this.variants,
      detectedAt: detectedAt ?? this.detectedAt,
      isFavorite: isFavorite ?? this.isFavorite,
      source: source ?? this.source,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory DetectedVideo.fromMap(Map<String, dynamic> map) {
    final variantsRaw = map['variants_json'] ?? map['variants'];
    List<VideoVariant> variants = const [];
    if (variantsRaw is String && variantsRaw.isNotEmpty) {
      try {
        variants = (jsonDecode(variantsRaw) as List<dynamic>)
            .map((e) => VideoVariant.fromMap(Map<String, dynamic>.from(e as Map)))
            .toList();
      } catch (_) {}
    } else if (variantsRaw is List) {
      variants = variantsRaw
          .map((e) => VideoVariant.fromMap(Map<String, dynamic>.from(e as Map)))
          .toList();
    }
    return DetectedVideo(
      id: map['id'] as String? ?? '',
      url: map['source_url'] as String? ?? map['url'] as String? ?? '',
      pageUrl: map['page_url'] as String? ?? '',
      title: map['title'] as String?,
      cover: map['cover'] as String?,
      durationMs: map['duration_ms'] as int?,
      quality: map['quality'] as String?,
      format: map['format'] as String?,
      subtitleUrl: map['subtitle_url'] as String?,
      siteName: map['site_name'] as String?,
      headers: _decodeMap(map['headers_json']),
      referer: map['referer'] as String?,
      userAgent: map['user_agent'] as String?,
      cookies: map['cookies'] as String?,
      variants: variants,
      detectedAt: DateTime.tryParse(map['detected_at'] as String? ?? ''),
      isFavorite: (map['is_favorite'] as int?) == 1,
      source: map['source'] as String? ?? 'dom',
      createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
      updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
      deleted: (map['deleted'] as int?) == 1,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'source_url': url,
        'page_url': pageUrl,
        'title': title,
        'cover': cover,
        'duration_ms': durationMs,
        'quality': quality,
        'format': format,
        'subtitle_url': subtitleUrl,
        'site_name': siteName,
        'headers_json': headers.isEmpty ? null : jsonEncode(headers),
        'referer': referer,
        'user_agent': userAgent,
        'cookies': cookies,
        'variants_json': variants.isEmpty ? null : jsonEncode(variants.map((v) => v.toMap()).toList()),
        'detected_at': (detectedAt ?? DateTime.now()).toIso8601String(),
        'is_favorite': isFavorite ? 1 : 0,
        'source': source,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

/// 播放进度记录（按视频 URL + 来源页面 + 用户标识生成稳定 key）
class VideoPlayProgress {
  const VideoPlayProgress({
    required this.id,
    required this.progressKey,
    required this.videoUrl,
    required this.pageUrl,
    this.positionMs = 0,
    this.durationMs = 0,
    this.completed = false,
    this.lastPlayedAt,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String progressKey;
  final String videoUrl;
  final String pageUrl;
  final int positionMs;
  final int durationMs;
  final bool completed;
  final DateTime? lastPlayedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  static String buildKey(String videoUrl, String pageUrl, {String userId = 'local'}) {
    final bytes = utf8.encode('$userId|$videoUrl|$pageUrl');
    // 稳定短哈希（DJB2 变体），避免日志与主键暴露原始带 Token 的 URL
    var hash = 5381;
    for (final b in bytes) {
      hash = ((hash << 5) + hash + b) & 0xffffffff;
    }
    return 'p_${hash.toRadixString(16).padLeft(8, '0')}';
  }

  factory VideoPlayProgress.fromMap(Map<String, dynamic> map) =>
      VideoPlayProgress(
        id: map['id'] as String,
        progressKey: map['progress_key'] as String? ?? '',
        videoUrl: map['video_url'] as String? ?? '',
        pageUrl: map['page_url'] as String? ?? '',
        positionMs: (map['position_ms'] as int?) ?? 0,
        durationMs: (map['duration_ms'] as int?) ?? 0,
        completed: (map['completed'] as int?) == 1,
        lastPlayedAt: DateTime.tryParse(map['last_played_at'] as String? ?? ''),
        createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
        updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
        deleted: (map['deleted'] as int?) == 1,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'progress_key': progressKey,
        'video_url': videoUrl,
        'page_url': pageUrl,
        'position_ms': positionMs,
        'duration_ms': durationMs,
        'completed': completed ? 1 : 0,
        'last_played_at': lastPlayedAt?.toIso8601String(),
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

Map<String, String> _decodeMap(Object? raw) {
  if (raw == null) return const {};
  try {
    final decoded = jsonDecode(raw.toString()) as Map<String, dynamic>;
    return decoded.map((k, v) => MapEntry(k, v.toString()));
  } catch (_) {
    return const {};
  }
}
