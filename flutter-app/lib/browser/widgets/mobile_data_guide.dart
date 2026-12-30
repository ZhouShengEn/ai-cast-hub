import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/browser_settings_provider.dart';

/// 移动网络下载前置引导
///
/// 当用户点击下载 / 边下边播时，若当前实际处于移动流量且未开启
/// 「允许移动网络下载」，立刻弹出引导：可一键开启，或前往浏览器设置页开启，
/// 而不是让请求静默失败后再提示一句「请在设置中开启」。
///
/// @return true = 允许继续下载；false = 用户取消或前往设置页
Future<bool> ensureMobileDataAllowed(
  BuildContext context,
  WidgetRef ref, {
  Future<List<ConnectivityResult>> Function()? connectivityProbe,
}) async {
  final settings = ref.read(browserSettingsProvider);
  if (kIsWeb || settings.allowDownloadOnMobileData) return true;

  List<ConnectivityResult> results;
  try {
    results = connectivityProbe != null
        ? await connectivityProbe()
        : await Connectivity().checkConnectivity();
  } catch (_) {
    return true;
  }
  final onWifi = results.contains(ConnectivityResult.wifi) ||
      results.contains(ConnectivityResult.ethernet);
  final onMobile = results.contains(ConnectivityResult.mobile);
  if (onWifi || !onMobile) return true;

  if (!context.mounted) return false;
  final choice = await showDialog<String>(
    context: context,
    builder: (dialogCtx) => AlertDialog(
      title: const Row(
        children: [
          Icon(Icons.cell_wifi_outlined, size: 20),
          SizedBox(width: 10),
          Text('当前正在使用移动流量'),
        ],
      ),
      content: const Text(
        '你尚未开启「允许移动网络下载」。开启后可在移动流量下下载视频或边下边播，'
        '可能产生运营商流量费用。',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogCtx, 'settings'),
          child: const Text('去设置'),
        ),
        TextButton(
          onPressed: () => Navigator.pop(dialogCtx),
          child: const Text('取消'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialogCtx, 'enable'),
          child: const Text('开启并下载'),
        ),
      ],
    ),
  );
  if (choice == 'enable') {
    await ref
        .read(browserSettingsProvider.notifier)
        .update(settings.copyWith(allowDownloadOnMobileData: true));
    return true;
  }
  if (choice == 'settings' && context.mounted) {
    await Navigator.pushNamed(context, '/browser/settings');
  }
  return false;
}
