import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:path/path.dart' as p;

import '../models/download.dart';
import 'url_parser.dart';

/// 边下边播：渐进式下载 + 本地回环 HTTP Range 代理
///
/// 工作流程（参考夸克浏览器的「边下边播」）：
/// 1. 在用户配置的下载目录中创建 `.streaming/<taskId>.mp4` 临时文件；
/// 2. 后台用 Dio 流式拉取远端视频并持续追加落盘；
/// 3. 在本机 127.0.0.1 随机端口启动仅服务单一路径的 HTTP Range 代理；
/// 4. 播放器打开 `http://127.0.0.1:<port>/video.mp4`，请求尚未下载的范围时
///    代理阻塞等待下载推进，实现「下载多少播多少、拖动seek平滑等待」；
/// 5. 下载完成后重命名为最终 MP4 并保留任务记录，可离线播放与分享。
///
/// 安全边界：仅绑定 loopbackIPv4，不对外暴露；鉴权请求头始终留在下载器侧，
/// 不通过代理 URL 泄露到日志或剪贴板。
class ProgressiveStreamService {
  ProgressiveStreamService({Dio? dio})
      : _dio = dio ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 15)));

  final Dio _dio;
  final Map<String, StreamSession> _sessions = {};

  /// 任务进度回调（由 DownloadService 负责写库与通知）
  void Function(DownloadTask task)? onUpdate;
  void Function(DownloadTask task)? onCompleted;
  void Function(DownloadTask task, String reason)? onFailed;

  Map<String, StreamSession> get sessions => Map.unmodifiable(_sessions);

  StreamSession? sessionFor(String taskId) => _sessions[taskId];

  ProgressivePlayback? playbackFor(String taskId) {
    final s = _sessions[taskId];
    if (s == null || s.canceled || s.error != null) return null;
    return ProgressivePlayback(
      taskId: taskId,
      proxyUrl: s.proxyUrl,
      contentType: s.contentType,
    );
  }

  /// 启动边下边播会话
  Future<ProgressivePlayback> start({
    required DownloadTask task,
    required String dir,
    Map<String, String> headers = const {},
  }) async {
    final streamingDir = Directory(p.join(dir, '.streaming'));
    if (!streamingDir.existsSync()) await streamingDir.create(recursive: true);
    final tempPath = p.join(streamingDir.path, '${task.id}.part');
    final finalPath = p.join(dir, task.fileName);

    // 探测大小与类型，失败不阻断播放
    int? sizeTotal;
    String? contentType;
    try {
      final resp = await _dio.head<Object>(
        task.url,
        options: Options(
          headers: headers,
          receiveTimeout: const Duration(seconds: 8),
        ),
      );
      sizeTotal = int.tryParse(resp.headers.value('content-length') ?? '');
      contentType = resp.headers.value('content-type');
    } catch (_) {
      try {
        final resp = await _dio.get<List<int>>(
          task.url,
          options: Options(
            headers: {...headers, 'Range': 'bytes=0-0'},
            responseType: ResponseType.bytes,
            receiveTimeout: const Duration(seconds: 8),
          ),
        );
        final range = resp.headers.value('content-range');
        if (range != null) {
          final match = RegExp(r'/(\d+|\*)').firstMatch(range);
          sizeTotal = match != null && match.group(1) != '*'
              ? int.tryParse(match.group(1)!)
              : null;
        } else {
          sizeTotal = int.tryParse(resp.headers.value('content-length') ?? '');
        }
        contentType = resp.headers.value('content-type');
      } catch (_) {}
    }

    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final proxyUrl = Uri.http('127.0.0.1:${server.port}', '/video.mp4');

    final session = StreamSession(
      task: task.copyWith(
        status: DownloadStatus.downloading,
        sizeTotal: sizeTotal ?? 0,
        sizeDownloaded: 0,
        format: task.format ?? BrowserUrlParser.inferFormatFromContentType(contentType),
      ),
      dir: dir,
      tempPath: tempPath,
      finalPath: finalPath,
      headers: headers,
      server: server,
      proxyUrl: proxyUrl,
      contentType: contentType,
      sizeTotal: sizeTotal,
    );
    _sessions[task.id] = session;
    unawaited(_serve(session));
    onUpdate?.call(session.task);
    unawaited(_downloadLoop(session));
    return ProgressivePlayback(
      taskId: task.id,
      proxyUrl: proxyUrl,
      contentType: contentType,
    );
  }

  /// 从已下载字节续传（暂停后恢复）
  Future<void> resume(String taskId) async {
    final s = _sessions[taskId];
    if (s == null || s.completed || s.canceled) return;
    final file = File(s.tempPath);
    if (file.existsSync()) {
      s.downloadedBytes = file.lengthSync();
    }
    s.paused = false;
    s.error = null;
    s.cancelToken = CancelToken();
    s.task = s.task.copyWith(status: DownloadStatus.downloading, speedBps: 0, error: null);
    onUpdate?.call(s.task);
    unawaited(_downloadLoop(s));
  }

  Future<void> pause(String taskId) async {
    final s = _sessions[taskId];
    if (s == null || s.completed || s.canceled) return;
    s.paused = true;
    s.cancelToken.cancel('paused');
    await s.writeHandle?.close();
    s.writeHandle = null;
    s.task = s.task.copyWith(status: DownloadStatus.paused, speedBps: 0);
    onUpdate?.call(s.task);
  }

  Future<void> cancel(String taskId) async {
    final s = _sessions.remove(taskId);
    if (s == null) return;
    s.canceled = true;
    s.cancelToken.cancel('canceled');
    await s.writeHandle?.close();
    s.writeHandle = null;
    _wakeWaiters(s);
    try {
      await s.server.close(force: true);
    } catch (_) {}
    final file = File(s.tempPath);
    if (file.existsSync()) {
      try {
        await file.delete();
      } catch (_) {}
    }
    s.task = s.task.copyWith(status: DownloadStatus.canceled, speedBps: 0);
    onUpdate?.call(s.task);
  }

  void dispose() {
    for (final id in _sessions.keys.toList()) {
      unawaited(cancel(id));
    }
  }

  // ==================== 本地 Range 代理 ====================

  Future<void> _serve(StreamSession s) async {
    try {
      await for (final request in s.server) {
        unawaited(_handleRequest(s, request));
      }
    } catch (_) {
      // 服务关闭属于正常生命周期
    }
  }

  Future<void> _handleRequest(StreamSession s, HttpRequest request) async {
    final response = request.response;
    try {
      if (request.uri.path != '/video.mp4') {
        response.statusCode = HttpStatus.notFound;
        await response.close();
        return;
      }
      final source = File(s.completed ? s.finalPath : s.tempPath);
      if (!s.completed && !source.existsSync()) {
        // 下载尚未写出首个分片，短暂等待
        await _waitForBytes(s, 1);
      }
      final available = s.downloadedBytes;
      final parsed = parseRange(request.headers.value('range'), available, s.sizeTotal);
      final mime = s.contentType ?? 'video/mp4';
      response.headers
        ..add('Accept-Ranges', 'bytes')
        ..add('Access-Control-Allow-Origin', '*')
        ..contentType = ContentType.parse(mime.contains(';') ? mime.split(';').first : mime);

      if (request.method == 'HEAD') {
        response.headers.contentLength = s.sizeTotal ?? available;
        response.statusCode = HttpStatus.ok;
        await response.close();
        return;
      }

      if (parsed == null) {
        // 无 Range：若已完成返回整文件，否则返回目前已缓存部分
        final end = available - 1;
        if (end < 0) {
          response.statusCode = HttpStatus.serviceUnavailable;
          await response.close();
          return;
        }
        response.statusCode = s.completed ? HttpStatus.ok : HttpStatus.partialContent;
        response.headers.contentLength = available;
        if (!s.completed) {
          response.headers.add(
            'Content-Range',
            'bytes 0-$end/${s.sizeTotal ?? '*'}',
          );
        }
        await response.addStream(source.openRead(0, available));
        await response.close();
        return;
      }

      final start = parsed.start;
      var requestedEnd = parsed.end;
      if (requestedEnd == null || requestedEnd >= (s.sizeTotal ?? 1 << 40)) {
        requestedEnd = (s.sizeTotal ?? 0) > 0 ? s.sizeTotal! - 1 : start + 1024 * 1024;
      }
      if (start >= (s.sizeTotal ?? 1 << 40)) {
        response.statusCode = HttpStatus.requestedRangeNotSatisfiable;
        if (s.sizeTotal != null) {
          response.headers.add('Content-Range', 'bytes */${s.sizeTotal}');
        }
        await response.close();
        return;
      }
      // 等待下载推进到请求范围的末尾（或全部完成）
      if (requestedEnd + 1 > available) {
        final ok = await _waitForBytes(s, requestedEnd + 1);
        if (!ok) {
          response.statusCode = HttpStatus.requestedRangeNotSatisfiable;
          await response.close();
          return;
        }
      }
      final safeEnd = requestedEnd.clamp(start, s.downloadedBytes - 1);
      final length = safeEnd - start + 1;
      if (length <= 0) {
        response.statusCode = HttpStatus.serviceUnavailable;
        await response.close();
        return;
      }
      response.statusCode = HttpStatus.partialContent;
      response.headers.contentLength = length;
      response.headers.add(
        'Content-Range',
        'bytes $start-$safeEnd/${s.sizeTotal ?? '*'}',
      );
      await response.addStream(source.openRead(start, safeEnd + 1));
      await response.close();
    } catch (e) {
      // 播放器 seek 或退出时主动断开连接属于常见情况
      try {
        response.statusCode = HttpStatus.internalServerError;
        await response.close();
      } catch (_) {}
    }
  }

  /// 解析 HTTP Range 头，返回 (start, end)
  static ({int start, int? end})? parseRange(
    String? header,
    int available,
    int? total,
  ) {
    if (header == null || !header.startsWith('bytes=')) return null;
    final spec = header.substring(6).split(',').first.trim();
    final parts = spec.split('-');
    if (parts.length != 2) return null;
    if (parts[0].isEmpty) {
      // bytes=-500 表示最后 500 字节
      final suffix = int.tryParse(parts[1]);
      if (suffix == null || suffix <= 0) return null;
      final base = total ?? available;
      final start = (base - suffix).clamp(0, base - 1);
      return (start: start, end: base - 1);
    }
    final start = int.tryParse(parts[0]);
    if (start == null || start < 0) return null;
    final end = parts[1].isEmpty ? null : int.tryParse(parts[1]);
    return (start: start, end: end);
  }

  Future<bool> _waitForBytes(StreamSession s, int needed, {Duration timeout = const Duration(seconds: 45)}) async {
    if (s.canceled || s.error != null) return false;
    if (s.downloadedBytes >= needed || (s.completed && s.downloadedBytes > 0)) return true;
    final completer = Completer<bool>();
    final waiters = s.waiters.putIfAbsent(needed, () => <Completer<bool>>[]);
    waiters.add(completer);
    final timer = Timer(timeout, () {
      if (!completer.isCompleted) completer.complete(false);
    });
    final ok = await completer.future;
    timer.cancel();
    return ok;
  }

  void _wakeWaiters(StreamSession s) {
    final ready = <int>[];
    for (final entry in s.waiters.entries) {
      if (s.downloadedBytes >= entry.key ||
          s.completed ||
          s.canceled ||
          s.error != null) {
        for (final c in entry.value) {
          if (!c.isCompleted) c.complete(!s.canceled && s.error == null && s.downloadedBytes > 0);
        }
        ready.add(entry.key);
      }
    }
    for (final key in ready) {
      s.waiters.remove(key);
    }
  }

  // ==================== 后台渐进下载 ====================

  Future<void> _downloadLoop(StreamSession s) async {
    var retries = 0;
    var windowBytes = 0;
    var lastReport = DateTime.now();

    while (!s.canceled && !s.paused && !s.completed) {
      try {
        final headers = Map<String, String>.from(s.headers);
        final canResume = s.downloadedBytes > 0;
        if (canResume) headers['Range'] = 'bytes=${s.downloadedBytes}-';
        final resp = await _dio.get<ResponseBody>(
          s.task.url,
          options: Options(
            headers: headers,
            responseType: ResponseType.stream,
            receiveTimeout: const Duration(seconds: 30),
          ),
          cancelToken: s.cancelToken,
        );
        final isPartial = resp.statusCode == 206;
        s.contentType ??= resp.headers.value('content-type');
        final sizeHeader = resp.headers.value('content-range') ??
            resp.headers.value('content-length');
        if (sizeHeader != null) {
          s.sizeTotal = _parseTotal(sizeHeader) ?? s.sizeTotal;
        }
        if (canResume && !isPartial && s.downloadedBytes > 0) {
          // 服务器忽略 Range，从头重写
          await s.writeHandle?.close();
          s.writeHandle = null;
          final f = File(s.tempPath);
          if (f.existsSync()) await f.writeAsBytes(const <int>[], flush: true);
          s.downloadedBytes = 0;
        }
        s.writeHandle ??= await File(s.tempPath).open(mode: FileMode.writeOnlyAppend);

        await for (final chunk in resp.data!.stream) {
          if (s.canceled || s.paused) break;
          await s.writeHandle!.writeFrom(chunk);
          s.downloadedBytes += chunk.length;
          windowBytes += chunk.length;
          _wakeWaiters(s);
          final now = DateTime.now();
          final elapsed = now.difference(lastReport).inMilliseconds;
          if (elapsed >= 400) {
            final speed = elapsed > 0 ? windowBytes * 1000 ~/ elapsed : 0;
            s.task = s.task.copyWith(
              status: DownloadStatus.downloading,
              sizeDownloaded: s.downloadedBytes,
              sizeTotal: s.sizeTotal ?? 0,
              speedBps: speed,
              error: null,
            );
            onUpdate?.call(s.task);
            windowBytes = 0;
            lastReport = now;
          }
        }
        if (s.canceled) {
          await s.writeHandle?.close();
          s.writeHandle = null;
          return;
        }
        if (s.paused) {
          await s.writeHandle?.close();
          s.writeHandle = null;
          return;
        }
        await s.writeHandle?.close();
        s.writeHandle = null;
        await _finish(s);
        return;
      } on DioException catch (e) {
        if (s.canceled || s.paused) {
          await s.writeHandle?.close();
          s.writeHandle = null;
          return;
        }
        retries++;
        if (retries <= 3) {
          s.cancelToken = CancelToken();
          await Future<void>.delayed(Duration(seconds: retries));
          continue;
        }
        _fail(s, '下载中断：${_shortError(e)}');
        return;
      } catch (e) {
        if (s.canceled || s.paused) {
          await s.writeHandle?.close();
          s.writeHandle = null;
          return;
        }
        _fail(s, '下载失败：${_shortError(e)}');
        return;
      }
    }
  }

  Future<void> _finish(StreamSession s) async {
    final temp = File(s.tempPath);
    final target = File(s.finalPath);
    if (target.existsSync()) {
      try {
        await target.delete();
      } catch (_) {}
    }
    var moved = false;
    for (var attempt = 0; attempt < 3 && !moved; attempt++) {
      try {
        await temp.rename(s.finalPath);
        moved = true;
      } catch (_) {
        // Windows 下代理读取句柄可能尚未释放，短暂等待后重试
        await Future<void>.delayed(const Duration(milliseconds: 60));
      }
    }
    if (!moved && temp.existsSync()) {
      // 仍被占用时流式复制，避免大文件一次性进内存
      final sink = target.openWrite();
      await sink.addStream(temp.openRead());
      await sink.close();
      try {
        await temp.delete();
      } catch (_) {}
    }
    s.completed = true;
    s.task = s.task.copyWith(
      status: DownloadStatus.completed,
      filePath: s.finalPath,
      sizeTotal: s.sizeTotal ?? s.downloadedBytes,
      sizeDownloaded: s.downloadedBytes,
      speedBps: 0,
      error: null,
    );
    _wakeWaiters(s);
    onUpdate?.call(s.task);
    onCompleted?.call(s.task);
  }

  void _fail(StreamSession s, String reason) {
    s.error = reason;
    s.task = s.task.copyWith(
      status: DownloadStatus.failed,
      speedBps: 0,
      error: reason,
    );
    _wakeWaiters(s);
    onUpdate?.call(s.task);
    onFailed?.call(s.task, reason);
  }

  static int? _parseTotal(String? header) {
    if (header == null) return null;
    final match = RegExp(r'/(\d+)').firstMatch(header);
    return int.tryParse(match?.group(1) ?? header.trim());
  }

  static String _shortError(Object e) {
    final text = e.toString().replaceAll(RegExp(r'https?://\S+'), '<url>');
    return text.length > 120 ? text.substring(0, 120) : text;
  }
}

/// 单个边下边播会话状态
class StreamSession {
  StreamSession({
    required this.task,
    required this.dir,
    required this.tempPath,
    required this.finalPath,
    required this.headers,
    required this.server,
    required this.proxyUrl,
    this.contentType,
    this.sizeTotal,
  });

  DownloadTask task;
  final String dir;
  final String tempPath;
  final String finalPath;
  final Map<String, String> headers;
  final HttpServer server;
  final Uri proxyUrl;
  String? contentType;
  int? sizeTotal;
  int downloadedBytes = 0;
  RandomAccessFile? writeHandle;
  CancelToken cancelToken = CancelToken();
  bool paused = false;
  bool canceled = false;
  bool completed = false;
  String? error;
  final Map<int, List<Completer<bool>>> waiters = {};
}
