import 'dart:convert';

/// 下载任务状态
enum DownloadStatus {
  queued,
  downloading,
  paused,
  completed,
  failed,
  canceled,
}

/// 下载任务模型（包含普通 HTTP 与 M3U8 分片下载）
class DownloadTask {
  const DownloadTask({
    required this.id,
    required this.url,
    required this.fileName,
    this.pageUrl,
    this.filePath,
    this.format,
    this.quality,
    this.status = DownloadStatus.queued,
    this.sizeTotal = 0,
    this.sizeDownloaded = 0,
    this.speedBps = 0,
    this.error,
    this.headers = const {},
    this.cookies,
    this.referer,
    this.userAgent,
    this.taskId,
    this.resumeSupported = true,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String url;
  final String fileName;
  final String? pageUrl;
  final String? filePath;
  final String? format;
  final String? quality;
  final DownloadStatus status;
  final int sizeTotal;
  final int sizeDownloaded;
  final int speedBps;
  final String? error;
  final Map<String, String> headers;
  final String? cookies;
  final String? referer;
  final String? userAgent;

  /// flutter_downloader 返回的原生任务 ID（普通 HTTP 下载）
  final String? taskId;
  final bool resumeSupported;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  double get progress =>
      sizeTotal > 0 ? (sizeDownloaded / sizeTotal).clamp(0.0, 1.0) : 0.0;

  /// 预计剩余秒数，未知返回 null
  int? get remainingSeconds {
    if (status == DownloadStatus.completed) return 0;
    if (speedBps <= 0 || sizeTotal <= sizeDownloaded) return null;
    return ((sizeTotal - sizeDownloaded) / speedBps).round();
  }

  DownloadTask copyWith({
    String? id,
    String? url,
    String? fileName,
    String? pageUrl,
    String? filePath,
    String? format,
    String? quality,
    DownloadStatus? status,
    int? sizeTotal,
    int? sizeDownloaded,
    int? speedBps,
    String? error,
    Map<String, String>? headers,
    String? cookies,
    String? referer,
    String? userAgent,
    String? taskId,
    bool? resumeSupported,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return DownloadTask(
      id: id ?? this.id,
      url: url ?? this.url,
      fileName: fileName ?? this.fileName,
      pageUrl: pageUrl ?? this.pageUrl,
      filePath: filePath ?? this.filePath,
      format: format ?? this.format,
      quality: quality ?? this.quality,
      status: status ?? this.status,
      sizeTotal: sizeTotal ?? this.sizeTotal,
      sizeDownloaded: sizeDownloaded ?? this.sizeDownloaded,
      speedBps: speedBps ?? this.speedBps,
      error: error ?? this.error,
      headers: headers ?? this.headers,
      cookies: cookies ?? this.cookies,
      referer: referer ?? this.referer,
      userAgent: userAgent ?? this.userAgent,
      taskId: taskId ?? this.taskId,
      resumeSupported: resumeSupported ?? this.resumeSupported,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory DownloadTask.fromMap(Map<String, dynamic> map) {
    Map<String, String> headers = const {};
    try {
      final raw = map['headers_json'] as String?;
      if (raw != null && raw.isNotEmpty) {
        headers = (jsonDecode(raw) as Map<String, dynamic>)
            .map((k, v) => MapEntry(k, v.toString()));
      }
    } catch (_) {}
    return DownloadTask(
      id: map['id'] as String,
      url: map['url'] as String? ?? '',
      fileName: map['file_name'] as String? ?? 'download',
      pageUrl: map['page_url'] as String?,
      filePath: map['file_path'] as String?,
      format: map['format'] as String?,
      quality: map['quality'] as String?,
      status: DownloadStatus.values.firstWhere(
        (e) => e.name == map['status'],
        orElse: () => DownloadStatus.queued,
      ),
      sizeTotal: (map['size_total'] as int?) ?? 0,
      sizeDownloaded: (map['size_downloaded'] as int?) ?? 0,
      speedBps: (map['speed_bps'] as int?) ?? 0,
      error: map['error'] as String?,
      headers: headers,
      cookies: map['cookies'] as String?,
      referer: map['referer'] as String?,
      userAgent: map['user_agent'] as String?,
      taskId: map['task_id'] as String?,
      resumeSupported: (map['resume_supported'] as int?) != 0,
      createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
      updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
      deleted: (map['deleted'] as int?) == 1,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'url': url,
        'file_name': fileName,
        'page_url': pageUrl,
        'file_path': filePath,
        'format': format,
        'quality': quality,
        'status': status.name,
        'size_total': sizeTotal,
        'size_downloaded': sizeDownloaded,
        'speed_bps': speedBps,
        'error': error,
        'headers_json': headers.isEmpty ? null : jsonEncode(headers),
        'cookies': cookies,
        'referer': referer,
        'user_agent': userAgent,
        'task_id': taskId,
        'resume_supported': resumeSupported ? 1 : 0,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

/// 边下边播会话句柄：本地回环 HTTP 代理地址（仅监听 127.0.0.1）
class ProgressivePlayback {
  const ProgressivePlayback({
    required this.taskId,
    required this.proxyUrl,
    this.contentType,
  });

  final String taskId;
  final Uri proxyUrl;
  final String? contentType;
}
