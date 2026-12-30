import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// 浏览器模块通知服务
///
/// 用于下载完成提醒与 M3U8 分片下载的前台服务保活；不含任何敏感 URL/请求头。
class BrowserNotificationService {
  BrowserNotificationService._();

  static final BrowserNotificationService instance =
      BrowserNotificationService._();

  static const int _downloadChannelId = 9101;
  static const int _foregroundId = 9102;

  final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  bool _initialized = false;

  Future<void> init() async {
    if (_initialized) return;
    try {
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      await _plugin.initialize(
        settings: const InitializationSettings(android: androidInit),
      );
      if (Platform.isAndroid) {
        const channel = AndroidNotificationChannel(
          'browser_downloads',
          '浏览器下载',
          description: '视频下载进度与完成通知',
          importance: Importance.low,
        );
        await _plugin
            .resolvePlatformSpecificImplementation<
                AndroidFlutterLocalNotificationsPlugin>()
            ?.createNotificationChannel(channel);
        await _plugin
            .resolvePlatformSpecificImplementation<
                AndroidFlutterLocalNotificationsPlugin>()
            ?.requestNotificationsPermission();
      }
      _initialized = true;
    } catch (e) {
      debugPrint('[BrowserNotify] 初始化失败: $e');
    }
  }

  /// 启动/更新下载前台服务（M3U8 后台续传时保活）
  Future<void> startForeground(String fileName, int percent) async {
    if (!Platform.isAndroid) return;
    await init();
    try {
      await _plugin
          .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>()
          ?.startForegroundService(
            id: _foregroundId,
            title: '正在下载视频',
            body: '$fileName · $percent%',
            foregroundServiceTypes: const {
              AndroidServiceForegroundType.foregroundServiceTypeDataSync,
            },
          );
    } catch (e) {
      debugPrint('[BrowserNotify] 前台服务启动失败: $e');
    }
  }

  /// 后台音频播放前台服务通知（用户可见且可随时停止）
  Future<void> startMediaForeground(String title) async {
    if (!Platform.isAndroid) return;
    await init();
    try {
      await _plugin
          .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>()
          ?.startForegroundService(
            id: _foregroundId,
            title: '后台播放中',
            body: title,
            foregroundServiceTypes: const {
              AndroidServiceForegroundType.foregroundServiceTypeMediaPlayback,
            },
          );
    } catch (e) {
      debugPrint('[BrowserNotify] 后台播放前台服务启动失败: $e');
    }
  }

  Future<void> stopForeground() async {
    if (!Platform.isAndroid) return;
    try {
      await _plugin
          .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>()
          ?.stopForegroundService();
    } catch (e) {
      debugPrint('[BrowserNotify] 前台服务停止失败: $e');
    }
  }

  Future<void> showDownloadComplete(String fileName) async {
    await init();
    try {
      const details = AndroidNotificationDetails(
        'browser_downloads',
        '浏览器下载',
        channelDescription: '视频下载进度与完成通知',
        importance: Importance.defaultImportance,
        priority: Priority.defaultPriority,
      );
      await _plugin.show(
        id: _downloadChannelId,
        title: '下载完成',
        body: fileName,
        notificationDetails: const NotificationDetails(android: details),
      );
    } catch (e) {
      debugPrint('[BrowserNotify] 完成通知失败: $e');
    }
  }

  Future<void> showDownloadFailed(String fileName, String reason) async {
    await init();
    try {
      const details = AndroidNotificationDetails(
        'browser_downloads',
        '浏览器下载',
        channelDescription: '视频下载进度与完成通知',
        importance: Importance.defaultImportance,
        priority: Priority.defaultPriority,
      );
      await _plugin.show(
        id: _downloadChannelId + 1,
        title: '下载失败',
        body: '$fileName: $reason',
        notificationDetails: const NotificationDetails(android: details),
      );
    } catch (e) {
      debugPrint('[BrowserNotify] 失败通知失败: $e');
    }
  }
}
