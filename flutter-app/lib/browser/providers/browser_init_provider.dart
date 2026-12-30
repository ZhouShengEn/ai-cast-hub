import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'browser_dependencies.dart';
import 'browser_settings_provider.dart';

/// 浏览器模块初始化：引擎种子、设置、历史保留策略、下载任务对齐
final browserInitProvider = FutureProvider<void>((ref) async {
  final dao = ref.watch(browserDaoProvider);
  await dao.seedDefaultEngines();
  final settings = await dao.getSettings();
  await dao.pruneHistory(settings.historyRetentionDays);
  await dao.pruneSearchHistory(settings.searchHistoryRetentionDays);
  await ref.read(browserSettingsProvider.notifier).load();
  await ref.read(downloadServiceProvider).init();
});
