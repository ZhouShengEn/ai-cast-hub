import 'dart:async';
import 'dart:io';
import 'dart:isolate';
import 'dart:ui' show IsolateNameServer;

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_downloader/flutter_downloader.dart' as fd;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import '../data/browser_dao.dart';
import '../../utils/file_download.dart';
import '../models/download.dart';
import 'browser_notification_service.dart';
import 'm3u8_parser.dart';
import 'progressive_stream_service.dart';
import 'url_parser.dart';

/// 下载服务
///
/// - 普通 MP4/MKV/WebM 等直链：使用 flutter_downloader（独立后台服务，退到后台仍继续）
/// - M3U8/TS 分片：并发分片下载、失败补下载、断点续传、合并为本地文件并支持离线播放
/// - 严格拒绝 DRM / 加密 / 明确禁止下载的内容，不绕过任何鉴权或版权保护
class DownloadService {
  DownloadService(this._dao, {Dio? dio})
      : _dio = dio ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 30)));

  final BrowserDao _dao;
  final Dio _dio;
  late final ProgressiveStreamService _progressive = ProgressiveStreamService(dio: _dio);
  static const _uuid = Uuid();
  static const String _portName = 'ai_cast_browser_download_port';
  static const int _segmentConcurrency = 4;
  static const int _segmentRetries = 3;

  final StreamController<DownloadTask> _updates =
      StreamController<DownloadTask>.broadcast();
  /// 原生平台用于接收 flutter_downloader 回调；Web 不创建
  ReceivePort? _nativePort;
  Stream<DownloadTask> get updates => _updates.stream;

  final Map<String, bool> _pauseFlags = {};
  final Map<String, bool> _cancelFlags = {};
  final Map<String, CancelToken> _cancelTokens = {};
  final Map<String, int> _activeSpeeds = {};
  final Map<String, int> _lastNativeBytes = {};
  final Map<String, DateTime> _lastNativeTime = {};
  bool _initialized = false;

  Future<void> init() async {
    if (_initialized) return;
    _bindProgressiveCallbacks();
    if (kIsWeb) {
      // Web 预览没有 flutter_downloader / 本地通知原生插件，改为浏览器直下
      _initialized = true;
      return;
    }
    try {
      await fd.FlutterDownloader.initialize(debug: false, ignoreSsl: false);
      fd.FlutterDownloader.registerCallback(_nativeDownloadCallback);
      IsolateNameServer.removePortNameMapping(_portName);
      final nativePort = ReceivePort();
      _nativePort = nativePort;
      IsolateNameServer.registerPortWithName(nativePort.sendPort, _portName);
      nativePort.listen(_onNativeProgress);
      await BrowserNotificationService.instance.init();
      _initialized = true;
      await syncNativeTasks();
      // 进程重启后，M3U8 自定义下载任务不会自动续跑：标记为已暂停，
      // 用户点击「继续」后可从 checkpoint 断点恢复分片。
      final interrupted = await _dao.getDownloads(limit: 100);
      for (final task in interrupted) {
        if (task.taskId == null &&
            (task.status == DownloadStatus.downloading ||
                task.status == DownloadStatus.queued)) {
          await _dao.upsertDownload(task.copyWith(status: DownloadStatus.paused, speedBps: 0));
        }
      }
    } catch (e) {
      debugPrint('[BrowserDownload] 初始化失败: $e');
    }
  }

  void _bindProgressiveCallbacks() {
    _progressive.onUpdate = (task) async {
      await _dao.upsertDownload(task);
      _emit(task);
    };
    _progressive.onCompleted = (task) async {
      await BrowserNotificationService.instance.stopForeground();
      await BrowserNotificationService.instance.showDownloadComplete(task.fileName);
    };
    _progressive.onFailed = (task, _) async {
      await BrowserNotificationService.instance.stopForeground();
      await BrowserNotificationService.instance.showDownloadFailed(
        task.fileName,
        task.error ?? '下载失败',
      );
    };
  }

  /// 推荐的手机本地可见目录（Android 11+ 配合「所有文件访问」权限可直接写入）
  static List<String> suggestedDownloadDirs() {
    if (kIsWeb) return const [];
    final root = _externalStorageRootOrNull();
    if (root == null) return const [];
    return [
      p.join(root, 'Download', 'AI-Cast-Hub'),
      p.join(root, 'Movies', 'AI-Cast-Hub'),
      p.join(root, 'DCIM', 'AI-Cast-Hub'),
    ];
  }

  static String? _externalStorageRootOrNull() =>
      defaultTargetPlatform == TargetPlatform.android ? '/storage/emulated/0' : null;

  /// 获取可写的下载目录（优先用户设置，其次应用外部下载目录，最后应用文档目录）
  Future<String> ensureDownloadDir({String? customDir}) async {
    final configured = customDir ?? (await _dao.getSettings()).downloadDir;
    final candidates = <String>[];
    if (configured != null && configured.isNotEmpty && !configured.startsWith('content://')) {
      candidates.add(configured);
    }
    try {
      final extDir = await getExternalStorageDirectory();
      if (extDir != null) {
        candidates.add(p.join(extDir.path, 'Download', 'AI-Cast-Hub'));
      }
    } catch (_) {}
    candidates.add(p.join(
      (await getApplicationDocumentsDirectory()).path,
      'browser',
      'downloads',
    ));

    for (final candidate in candidates) {
      try {
        final d = Directory(candidate);
        if (!d.existsSync()) await d.create(recursive: true);
        final probeFile = File(p.join(candidate, '.write_test'));
        await probeFile.writeAsString('ok');
        await probeFile.delete();
        return candidate;
      } catch (_) {
        continue;
      }
    }
    return p.join(
      (await getApplicationDocumentsDirectory()).path,
      'browser',
      'downloads',
    );
  }

  /// 下载前探测大小、格式、清晰度与预计耗时所需信息
  Future<DownloadProbeInfo> probe(String url, {Map<String, String> headers = const {}}) async {
    final format = BrowserUrlParser.inferMediaFormat(url);
    if (format == 'm3u8') {
      final response = await _dio.get<String>(url, options: Options(headers: headers));
      final playlist = M3u8Parser.parse(response.data ?? '', baseUrl: url);
      if (playlist.isEncrypted) {
        throw const DownloadNotAllowedException('该视频使用加密/DRM 保护，不支持下载');
      }
      return DownloadProbeInfo(
        format: 'm3u8',
        quality: playlist.variants.isNotEmpty ? playlist.variants.first.quality : null,
        estimatedDurationSec: playlist.estimatedDurationSec?.toInt(),
        segmentCount: playlist.segments.length,
        variantCount: playlist.variants.length,
      );
    }
    Response? response;
    try {
      response = await _dio.head<Object>(
        url,
        options: Options(headers: headers, receiveTimeout: const Duration(seconds: 8)),
      );
    } catch (_) {
      // 部分站点禁用 HEAD，改用 1 字节 Range GET 探测元信息（流式，避免整文件进内存）
      try {
        response = await _dio.get<ResponseBody>(
          url,
          options: Options(
            headers: {...headers, 'Range': 'bytes=0-0'},
            responseType: ResponseType.stream,
            receiveTimeout: const Duration(seconds: 8),
          ),
        );
      } catch (_) {}
    }
    if (response == null) return DownloadProbeInfo(format: format);
    final rangeHeader = response.headers.value('content-range');
    final size = rangeHeader != null
        ? int.tryParse(RegExp(r'/(\d+)').firstMatch(rangeHeader)?.group(1) ?? '') ?? 0
        : int.tryParse(response.headers.value('content-length') ?? '') ?? 0;
    final contentType = response.headers.value('content-type');
    return DownloadProbeInfo(
      sizeBytes: size,
      contentType: contentType,
      format: format ?? BrowserUrlParser.inferFormatFromContentType(contentType),
      acceptRanges: (response.headers.value('accept-ranges')?.contains('bytes') ?? false) ||
          (rangeHeader != null),
    );
  }

  /// 创建并开始下载任务
  Future<DownloadTask> start({
    required String url,
    required String fileName,
    String? pageUrl,
    String? quality,
    String? format,
    Map<String, String> headers = const {},
    String? referer,
    String? cookies,
    String? userAgent,
    String? customDir,
    bool allowMobileData = false,
  }) async {
    if (!BrowserUrlParser.isHttpUrl(url)) {
      throw ArgumentError('仅支持 http/https 下载链接');
    }
    final connectivity = await Connectivity().checkConnectivity();
    final isMobile = connectivity.contains(ConnectivityResult.mobile);
    if (isMobile && !allowMobileData) {
      throw const DownloadNotAllowedException('当前为移动网络，请在设置中允许移动网络下载');
    }

    final requestedFormat = format ?? BrowserUrlParser.inferMediaFormat(url);
    if (kIsWeb && requestedFormat == 'm3u8') {
      throw const DownloadNotAllowedException('Web 预览环境不支持 M3U8 分片下载，请在 Android 端使用');
    }
    final dir = kIsWeb ? '' : await ensureDownloadDir(customDir: customDir);
    final requestHeaders = _buildHeaders(
      headers: headers,
      referer: referer,
      cookies: cookies,
      userAgent: userAgent,
    );
    DownloadProbeInfo? probeResult;
    try {
      probeResult = await probe(url, headers: requestHeaders);
    } catch (_) {}
    final resolvedFormat = format ??
        BrowserUrlParser.inferMediaFormat(url) ??
        probeResult?.format;
    final safeName = _normalizeVideoFileName(fileName, format: resolvedFormat);

    final task = DownloadTask(
      id: _uuid.v4(),
      url: url,
      fileName: safeName,
      pageUrl: pageUrl,
      format: resolvedFormat,
      quality: quality,
      sizeTotal: probeResult?.sizeBytes ?? 0,
      status: DownloadStatus.queued,
      headers: requestHeaders,
      cookies: cookies,
      referer: referer,
      userAgent: userAgent,
      createdAt: DateTime.now(),
    );
    await _dao.upsertDownload(task);
    _emit(task);

    try {
      if (kIsWeb) {
        unawaited(_runWebDownload(task));
        return task;
      }
      if (resolvedFormat == 'm3u8') {
        unawaited(_runM3u8Download(task, dir));
      } else {
        final nativeId = await fd.FlutterDownloader.enqueue(
          url: url,
          savedDir: dir,
          fileName: safeName,
          headers: requestHeaders,
          showNotification: true,
          openFileFromNotification: false,
          allowCellular: allowMobileData,
        );
        if (nativeId == null) {
          throw const DownloadException('系统下载服务创建任务失败');
        }
        final updated = task.copyWith(status: DownloadStatus.downloading, taskId: nativeId);
        await _dao.upsertDownload(updated);
        _emit(updated);
      }
      return task;
    } catch (e) {
      final failed = task.copyWith(status: DownloadStatus.failed, error: '$e');
      await _dao.upsertDownload(failed);
      _emit(failed);
      rethrow;
    }
  }

  /// 启动「边下边播」：本地渐进下载 + 127.0.0.1 Range 代理
  ///
  /// 仅支持单文件渐进式格式（MP4/WebM/MOV/MKV 等直链）；
  /// HLS/M3U8 分片流本身已支持边下边播，请用播放器直接打开并按需后台转存。
  Future<ProgressivePlayback> startProgressive({
    required String url,
    required String fileName,
    String? pageUrl,
    String? quality,
    String? format,
    Map<String, String> headers = const {},
    String? referer,
    String? cookies,
    String? userAgent,
    String? customDir,
    bool allowMobileData = false,
  }) async {
    if (kIsWeb) {
      throw const DownloadNotAllowedException('Web 预览环境不支持边下边播，请在 Android 端使用');
    }
    if (!BrowserUrlParser.isHttpUrl(url)) {
      throw ArgumentError('仅支持 http/https 视频链接');
    }
    final inferred = format ?? BrowserUrlParser.inferMediaFormat(url);
    if (inferred == 'm3u8') {
      throw const DownloadNotAllowedException('HLS 流已支持边下边播，可直接使用播放器播放或后台转存');
    }
    final connectivity = await Connectivity().checkConnectivity();
    if (connectivity.contains(ConnectivityResult.mobile) && !allowMobileData) {
      throw const DownloadNotAllowedException('当前为移动网络，请在设置中允许移动网络下载');
    }

    final dir = await ensureDownloadDir(customDir: customDir);
    final requestHeaders = _buildHeaders(
      headers: headers,
      referer: referer,
      cookies: cookies,
      userAgent: userAgent,
    );
    DownloadProbeInfo? probeResult;
    try {
      probeResult = await probe(url, headers: requestHeaders);
    } catch (_) {}
    final resolvedFormat = inferred ?? probeResult?.format;
    final safeName = _normalizeVideoFileName(fileName, format: resolvedFormat);
    final task = DownloadTask(
      id: _uuid.v4(),
      url: url,
      fileName: safeName,
      pageUrl: pageUrl,
      format: resolvedFormat,
      quality: quality,
      sizeTotal: probeResult?.sizeBytes ?? 0,
      status: DownloadStatus.downloading,
      headers: requestHeaders,
      cookies: cookies,
      referer: referer,
      userAgent: userAgent,
      createdAt: DateTime.now(),
    );
    await _dao.upsertDownload(task);
    _emit(task);
    unawaited(BrowserNotificationService.instance.startForeground(
      task.fileName,
      0,
    ));
    try {
      return await _progressive.start(
        task: task,
        dir: dir,
        headers: requestHeaders,
      );
    } catch (e) {
      final failed = task.copyWith(status: DownloadStatus.failed, error: '$e');
      await _dao.upsertDownload(failed);
      _emit(failed);
      rethrow;
    }
  }

  /// 查询仍在进行（或已完成）的边下边播会话代理地址
  ProgressivePlayback? playbackFor(String taskId) => _progressive.playbackFor(taskId);

  Future<void> pause(DownloadTask task) async {
    if (_progressive.sessionFor(task.id) != null) {
      await _progressive.pause(task.id);
      return;
    }
    if (task.taskId != null) {
      await fd.FlutterDownloader.pause(taskId: task.taskId!);
    } else {
      _pauseFlags[task.id] = true;
    }
    final updated = task.copyWith(status: DownloadStatus.paused, speedBps: 0);
    await _dao.upsertDownload(updated);
    _emit(updated);
  }

  Future<void> resume(DownloadTask task) async {
    if (task.status == DownloadStatus.completed) return;
    if (_progressive.sessionFor(task.id) != null) {
      await _progressive.resume(task.id);
      return;
    }
    if (kIsWeb) {
      _pauseFlags[task.id] = false;
      _cancelFlags[task.id] = false;
      unawaited(_runWebDownload(task));
      return;
    }
    if (task.taskId != null) {
      await fd.FlutterDownloader.resume(taskId: task.taskId!);
    } else {
      _pauseFlags[task.id] = false;
      _cancelFlags[task.id] = false;
      final dir = await ensureDownloadDir(customDir: (await _dao.getSettings()).downloadDir);
      unawaited(_runM3u8Download(task, dir, resume: true));
    }
    final updated = task.copyWith(status: DownloadStatus.downloading, error: null);
    await _dao.upsertDownload(updated);
    _emit(updated);
  }

  Future<void> cancel(DownloadTask task) async {
    if (_progressive.sessionFor(task.id) != null) {
      await _progressive.cancel(task.id);
      return;
    }
    _cancelTokens[task.id]?.cancel('canceled');
    if (task.taskId != null) {
      await fd.FlutterDownloader.cancel(taskId: task.taskId!);
    } else {
      _cancelFlags[task.id] = true;
    }
    final updated = task.copyWith(status: DownloadStatus.canceled, speedBps: 0);
    await _dao.upsertDownload(updated);
    _emit(updated);
  }

  Future<DownloadTask> retry(DownloadTask task) async {
    return start(
      url: task.url,
      fileName: task.fileName,
      pageUrl: task.pageUrl,
      quality: task.quality,
      format: task.format,
      headers: task.headers,
      referer: task.referer,
      cookies: task.cookies,
      userAgent: task.userAgent,
      customDir: task.filePath != null ? p.dirname(task.filePath!) : null,
    );
  }

  Future<void> delete(DownloadTask task) async {
    await cancel(task);
    if (task.taskId != null) {
      try {
        await fd.FlutterDownloader.remove(taskId: task.taskId!);
      } catch (_) {}
    }
    if (task.filePath != null) {
      final file = File(task.filePath!);
      if (file.existsSync()) {
        try {
          await file.delete();
        } catch (_) {}
      }
    }
    await _dao.deleteDownload(task.id);
  }

  Future<bool> openFile(DownloadTask task) async {
    if (task.filePath == null || !File(task.filePath!).existsSync()) return false;
    if (task.taskId != null) {
      try {
        return await fd.FlutterDownloader.open(taskId: task.taskId!);
      } catch (_) {}
    }
    return false;
  }

  /// Web 预览：Dio 拉取完整响应后交由浏览器保存（无后台服务、无断点续传）
  Future<void> _runWebDownload(DownloadTask task) async {
    final running = task.copyWith(status: DownloadStatus.downloading);
    await _dao.upsertDownload(running);
    _emit(running);
    try {
      final response = await _dio.get<List<int>>(
        task.url,
        options: Options(
          responseType: ResponseType.bytes,
          headers: task.headers.isEmpty ? null : task.headers,
        ),
      );
      final bytes = Uint8List.fromList(response.data ?? const <int>[]);
      await downloadFile(bytes, task.fileName);
      final done = running.copyWith(status: DownloadStatus.completed);
      await _dao.upsertDownload(done);
      _emit(done);
    } catch (e) {
      final failed = running.copyWith(status: DownloadStatus.failed, error: '$e');
      await _dao.upsertDownload(failed);
      _emit(failed);
    }
  }

  /// App 启动时对齐原生下载任务状态，避免重启后状态丢失
  Future<void> syncNativeTasks() async {
    if (kIsWeb) return;
    try {
      final nativeTasks = await fd.FlutterDownloader.loadTasks();
      if (nativeTasks == null) return;
      for (final native in nativeTasks) {
        final task = await _dao.getDownloadByNativeTaskId(native.taskId);
        if (task == null) continue;
        final updated = task.copyWith(
          status: _mapNativeStatus(native.status),
          sizeDownloaded: ((task.sizeTotal * native.progress) / 100).round(),
          error: native.status == fd.DownloadTaskStatus.failed ? '下载失败，请重试' : null,
          filePath: native.status == fd.DownloadTaskStatus.complete
              ? p.join(native.savedDir, native.filename)
              : task.filePath,
        );
        await _dao.upsertDownload(updated);
        _emit(updated);
      }
    } catch (e) {
      debugPrint('[BrowserDownload] 同步原生任务失败: $e');
    }
  }

  // ==================== M3U8 分片下载 ====================

  Future<void> _runM3u8Download(DownloadTask task, String dir, {bool resume = false}) async {
    final partDir = Directory(p.join(dir, '.parts', task.id));
    if (!partDir.existsSync()) await partDir.create(recursive: true);
    _pauseFlags[task.id] = false;
    _cancelFlags[task.id] = false;
    _cancelToken(task.id);

    var downloadedBytes = 0;
    final completed = <int>{};
    // 每个分片完成标记独立文件，避免并发 worker 写同一 checkpoint.json 冲突
    if (resume) {
      for (final entity in partDir.listSync()) {
        final name = p.basename(entity.path);
        final done = RegExp(r'^done_(\d+)$').firstMatch(name);
        if (done != null) {
          completed.add(int.parse(done.group(1)!));
          final seg = File(p.join(partDir.path, 'seg_${done.group(1)}.ts'));
          if (seg.existsSync()) downloadedBytes += seg.lengthSync();
        }
      }
    }

    try {
      final masterResp = await _dio.get<String>(
        task.url,
        options: Options(headers: task.headers),
        cancelToken: _cancelToken(task.id),
      );
      final master = M3u8Parser.parse(masterResp.data ?? '', baseUrl: task.url);
      if (master.isEncrypted) {
        throw const DownloadNotAllowedException('该视频使用加密/DRM 保护，不支持下载');
      }
      String mediaPlaylistUrl = task.url;
      if (master.isMaster && master.variants.isNotEmpty) {
        final chosen = master.variants.firstWhere(
          (v) => v.quality == task.quality,
          orElse: () => master.variants.first,
        );
        mediaPlaylistUrl = chosen.url;
      }
      final mediaResp = await _dio.get<String>(
        mediaPlaylistUrl,
        options: Options(headers: task.headers),
        cancelToken: _cancelToken(task.id),
      );
      final media = M3u8Parser.parse(mediaResp.data ?? '', baseUrl: mediaPlaylistUrl);
      if (media.isEncrypted) {
        throw const DownloadNotAllowedException('该视频使用加密/DRM 保护，不支持下载');
      }
      if (!media.isVod) {
        throw const DownloadException('直播流不支持完整下载');
      }
      if (media.segments.isEmpty) {
        throw const DownloadException('未解析到可下载的视频分片');
      }

      final segments = <String>[
        if (media.initSegmentUrl != null) media.initSegmentUrl!,
        ...media.segments,
      ];
      final total = segments.length;
      var bytes = downloadedBytes;
      var lastReport = DateTime.now();
      final sizes = <int>[];

      // 并发分片下载 + 失败重试 + 失败分片补下载
      var cursor = 0;
      Future<void> worker() async {
        while (true) {
          if (_cancelFlags[task.id] == true || _pauseFlags[task.id] == true) return;
          final index = cursor++;
          if (index >= total) return;
          if (completed.contains(index)) return;
          final segmentFile = File(p.join(partDir.path, 'seg_$index.ts'));
          final url = segments[index];
          var success = false;
          for (var attempt = 0; attempt < _segmentRetries && !success; attempt++) {
            if (_cancelFlags[task.id] == true || _pauseFlags[task.id] == true) return;
            try {
              final resp = await _dio.get<List<int>>(
                url,
                options: Options(
                  headers: task.headers,
                  responseType: ResponseType.bytes,
                  receiveTimeout: const Duration(seconds: 30),
                ),
                cancelToken: _cancelToken(task.id),
              );
              final data = resp.data ?? const <int>[];
              await segmentFile.writeAsBytes(data, flush: true);
              await File(p.join(partDir.path, 'done_$index')).writeAsString('1');
              sizes.add(data.length);
              bytes += data.length;
              completed.add(index);
              success = true;
            } catch (e) {
              if (attempt == _segmentRetries - 1) {
                rethrow;
              }
            }
          }
          final now = DateTime.now();
          final elapsed = now.difference(lastReport).inMilliseconds;
          if (elapsed >= 400) {
            final speed = elapsed > 0 ? (bytes - downloadedBytes) * 1000 ~/ elapsed : 0;
            final avg = sizes.isEmpty ? 0 : sizes.reduce((a, b) => a + b) ~/ sizes.length;
            final totalBytes = avg * total;
            _activeSpeeds[task.id] = speed;
            final updated = task.copyWith(
              status: DownloadStatus.downloading,
              sizeDownloaded: bytes,
              sizeTotal: totalBytes,
              speedBps: speed,
            );
            await _dao.upsertDownload(updated);
            _emit(updated);
            if (completed.length % 4 == 0 || completed.length == total) {
              await BrowserNotificationService.instance.startForeground(
                task.fileName,
                ((completed.length / total) * 100).round(),
              );
            }
            downloadedBytes = bytes;
            lastReport = now;
          }
        }
      }

      await Future.wait(
        List.generate(_segmentConcurrency, (_) => worker()),
        eagerError: true,
      );

      if (_cancelFlags[task.id] == true) return;
      if (_pauseFlags[task.id] == true) {
        final paused = task.copyWith(status: DownloadStatus.paused, speedBps: 0);
        await _dao.upsertDownload(paused);
        _emit(paused);
        await BrowserNotificationService.instance.stopForeground();
        return;
      }

      // fMP4/CMAF（存在 initSegment）按序拼接即为标准 MP4；传统 TS 分片输出 .ts
      final isFmp4 = media.initSegmentUrl != null;
      final outputExt = isFmp4 ? 'mp4' : 'ts';
      final outputName = _withExtension(task.fileName, outputExt);
      final targetPath = p.join(dir, outputName);
      final target = File(targetPath);
      final sink = target.openWrite();
      for (var i = 0; i < total; i++) {
        final seg = File(p.join(partDir.path, 'seg_$i.ts'));
        if (seg.existsSync()) {
          await sink.addStream(seg.openRead());
        }
      }
      await sink.close();
      try {
        await partDir.delete(recursive: true);
      } catch (_) {}

      final completedTask = task.copyWith(
        fileName: outputName,
        format: outputExt,
        status: DownloadStatus.completed,
        filePath: targetPath,
        sizeDownloaded: bytes,
        sizeTotal: bytes,
        speedBps: 0,
      );
      await _dao.upsertDownload(completedTask);
      _emit(completedTask);
      await BrowserNotificationService.instance.stopForeground();
      await BrowserNotificationService.instance.showDownloadComplete(outputName);
    } catch (e) {
      if (_cancelFlags[task.id] == true) return;
      await BrowserNotificationService.instance.stopForeground();
      final failed = task.copyWith(
        status: DownloadStatus.failed,
        error: e is DownloadNotAllowedException ? e.message : 'M3U8 下载失败：${_shortError(e)}',
        speedBps: 0,
      );
      await _dao.upsertDownload(failed);
      _emit(failed);
      await BrowserNotificationService.instance.showDownloadFailed(task.fileName, failed.error ?? '');
    } finally {
      _activeSpeeds.remove(task.id);
    }
  }

  CancelToken _cancelToken(String id) {
    final token = CancelToken();
    _cancelTokens[id] = token;
    _cancelFlags[id] = false;
    return token;
  }

  static String _shortError(Object e) {
    final text = e.toString().replaceAll(RegExp(r'https?://\S+'), '<url>');
    return text.length > 140 ? text.substring(0, 140) : text;
  }

  static String _safeFileName(String name) {
    final cleaned = name
        .replaceAll(RegExp(r'[\\/:*?"<>|\r\n]'), '_')
        .trim();
    return cleaned.isEmpty ? 'video.mp4' : cleaned;
  }

  /// 将下载文件名统一规范化为可识别的视频扩展名（MP4 优先）
  static String _normalizeVideoFileName(String raw, {String? format}) {
    var name = _safeFileName(raw);
    final dot = name.lastIndexOf('.');
    final ext = dot >= 0 ? name.substring(dot + 1).toLowerCase() : '';
    const known = {'mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv', 'flv', 'ts'};
    if (!known.contains(ext)) {
      return '$name.${format == 'webm' || format == 'mkv' || format == 'ogv' || format == 'flv' ? format : 'mp4'}';
    }
    // m4v/mov 统一成 mp4，方便手机本地播放器与分享
    if (const {'m4v', 'mov'}.contains(ext)) {
      return '${name.substring(0, dot)}.mp4';
    }
    return name;
  }

  static String _withExtension(String name, String ext) {
    final dot = name.lastIndexOf('.');
    final base = dot > 0 ? name.substring(0, dot) : name;
    return '$base.$ext';
  }

  static Map<String, String> _buildHeaders({
    Map<String, String> headers = const {},
    String? referer,
    String? cookies,
    String? userAgent,
  }) {
    final result = <String, String>{...headers};
    if (referer != null && referer.isNotEmpty) result['Referer'] = referer;
    if (cookies != null && cookies.isNotEmpty) result['Cookie'] = cookies;
    if (userAgent != null && userAgent.isNotEmpty) result['User-Agent'] = userAgent;
    return result;
  }

  DownloadStatus _mapNativeStatus(fd.DownloadTaskStatus status) {
    switch (status) {
      case fd.DownloadTaskStatus.enqueued:
        return DownloadStatus.queued;
      case fd.DownloadTaskStatus.running:
        return DownloadStatus.downloading;
      case fd.DownloadTaskStatus.complete:
        return DownloadStatus.completed;
      case fd.DownloadTaskStatus.failed:
        return DownloadStatus.failed;
      case fd.DownloadTaskStatus.canceled:
        return DownloadStatus.canceled;
      case fd.DownloadTaskStatus.paused:
        return DownloadStatus.paused;
      case fd.DownloadTaskStatus.undefined:
        return DownloadStatus.queued;
    }
  }

  Future<void> _onNativeProgress(dynamic message) async {
    if (message is! List || message.length < 3) return;
    final nativeTaskId = message[0] as String;
    final status = _mapNativeStatus(fd.DownloadTaskStatus.fromInt(message[1] as int));
    final progress = (message[2] as int).clamp(0, 100);
    final task = await _dao.getDownloadByNativeTaskId(nativeTaskId);
    if (task == null) return;
    String? filePath = task.filePath;
    if (status == DownloadStatus.completed && filePath == null) {
      final natives = await fd.FlutterDownloader.loadTasks();
      for (final native in natives ?? const <fd.DownloadTask>[]) {
        if (native.taskId == nativeTaskId) {
          filePath = p.join(native.savedDir, native.filename);
          break;
        }
      }
    }
    final now = DateTime.now();
    final bytes = task.sizeTotal > 0
        ? (task.sizeTotal * progress / 100).round()
        : task.sizeDownloaded;
    final prevBytes = _lastNativeBytes[task.id] ?? task.sizeDownloaded;
    final prevTime = _lastNativeTime[task.id];
    int speed = 0;
    if (status == DownloadStatus.downloading && prevTime != null) {
      final elapsed = now.difference(prevTime).inMilliseconds;
      if (elapsed >= 200 && bytes >= prevBytes) {
        speed = (bytes - prevBytes) * 1000 ~/ elapsed;
      } else {
        speed = task.speedBps;
      }
    }
    _lastNativeBytes[task.id] = bytes;
    _lastNativeTime[task.id] = now;
    if (status != DownloadStatus.downloading) {
      _lastNativeBytes.remove(task.id);
      _lastNativeTime.remove(task.id);
    }
    final updated = task.copyWith(
      status: status,
      sizeDownloaded: bytes,
      speedBps: status == DownloadStatus.downloading ? speed : 0,
      filePath: filePath,
      error: status == DownloadStatus.failed ? '下载失败，请重试' : null,
    );
    await _dao.upsertDownload(updated);
    _emit(updated);
    if (status == DownloadStatus.completed) {
      await BrowserNotificationService.instance.showDownloadComplete(task.fileName);
    }
  }

  void _emit(DownloadTask task) {
    if (!_updates.isClosed) _updates.add(task);
  }

  void dispose() {
    if (!kIsWeb) {
      _progressive.dispose();
      IsolateNameServer.removePortNameMapping(_portName);
      _nativePort?.close();
    }
    _updates.close();
  }
}

/// 顶层回调（flutter_downloader 要求在独立 Dart 入口可调用）
@pragma('vm:entry-point')
void _nativeDownloadCallback(String id, int status, int progress) {
  final port = IsolateNameServer.lookupPortByName('ai_cast_browser_download_port');
  port?.send(<dynamic>[id, status, progress]);
}

class DownloadProbeInfo {
  const DownloadProbeInfo({
    this.sizeBytes = 0,
    this.contentType,
    this.format,
    this.quality,
    this.estimatedDurationSec,
    this.segmentCount = 0,
    this.variantCount = 0,
    this.acceptRanges = false,
  });

  final int sizeBytes;
  final String? contentType;
  final String? format;
  final String? quality;
  final int? estimatedDurationSec;
  final int segmentCount;
  final int variantCount;
  final bool acceptRanges;

  /// 预计耗时（秒，按 2MB/s 保守估算，未知返回 null）
  int? get estimatedSeconds =>
      sizeBytes > 0 ? (sizeBytes / (2 * 1024 * 1024)).ceil() : null;
}

class DownloadException implements Exception {
  const DownloadException(this.message);
  final String message;
  @override
  String toString() => message;
}

class DownloadNotAllowedException implements Exception {
  const DownloadNotAllowedException(this.message);
  final String message;
  @override
  String toString() => message;
}
