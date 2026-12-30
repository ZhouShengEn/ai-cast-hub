import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/download.dart';
import '../models/settings.dart';
import '../services/download_service.dart';
import 'browser_dependencies.dart';
import 'browser_settings_provider.dart';

/// 下载任务 Provider（实时同步服务进度与数据库状态）
class DownloadProvider extends StateNotifier<List<DownloadTask>> {
  DownloadProvider(this._dao, this._service) : super(const []) {
    _subscription = _service.updates.listen(_onUpdate);
  }

  final BrowserDao _dao;
  final DownloadService _service;
  StreamSubscription<DownloadTask>? _subscription;

  Future<void> load() async {
    state = await _dao.getDownloads(limit: 100);
  }

  void _onUpdate(DownloadTask task) {
    state = [
      task,
      ...state.where((t) => t.id != task.id),
    ];
  }

  Future<DownloadTask> startFromVideo(DownloadTask request) {
    final settings = _settings;
    return _service.start(
      url: request.url,
      fileName: request.fileName,
      pageUrl: request.pageUrl,
      quality: request.quality,
      format: request.format,
      headers: request.headers,
      referer: request.referer,
      cookies: request.cookies,
      userAgent: request.userAgent,
      customDir: settings.downloadDir,
      allowMobileData: settings.allowDownloadOnMobileData,
    );
  }

  /// 启动边下边播（渐进式下载 + 本地 Range 代理）
  Future<ProgressivePlayback> startProgressiveFromVideo(DownloadTask request) {
    final settings = _settings;
    return _service.startProgressive(
      url: request.url,
      fileName: request.fileName,
      pageUrl: request.pageUrl,
      quality: request.quality,
      format: request.format,
      headers: request.headers,
      referer: request.referer,
      cookies: request.cookies,
      userAgent: request.userAgent,
      customDir: settings.downloadDir,
      allowMobileData: settings.allowDownloadOnMobileData,
    );
  }

  ProgressivePlayback? playbackFor(String taskId) => _service.playbackFor(taskId);

  BrowserSettings _settings = const BrowserSettings();

  void updateSettings(BrowserSettings settings) => _settings = settings;

  Future<void> pause(DownloadTask task) => _service.pause(task);
  Future<void> resume(DownloadTask task) => _service.resume(task);
  Future<void> cancel(DownloadTask task) => _service.cancel(task);
  Future<void> retry(DownloadTask task) => _service.retry(task);
  Future<void> delete(DownloadTask task) => _service.delete(task);
  Future<bool> openFile(DownloadTask task) => _service.openFile(task);

  Future<DownloadProbeInfo> probe(String url, {Map<String, String> headers = const {}}) =>
      _service.probe(url, headers: headers);

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }
}

final downloadProvider = StateNotifierProvider<DownloadProvider, List<DownloadTask>>(
  (ref) {
    final provider = DownloadProvider(
      ref.watch(browserDaoProvider),
      ref.watch(downloadServiceProvider),
    );
    provider.updateSettings(ref.read(browserSettingsProvider));
    ref.listen(browserSettingsProvider, (_, next) => provider.updateSettings(next));
    return provider;
  },
);
