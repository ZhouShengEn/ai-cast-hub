import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../data/browser_database.dart';
import '../services/download_service.dart';
import '../services/search_engine_service.dart';
import '../services/search_reachability.dart';

/// 浏览器模块共享基础依赖（全部本地，不依赖服务端登录）
final browserDaoProvider = Provider<BrowserDao>((ref) {
  return BrowserDao(database: BrowserDatabase.instance);
});

final searchEngineServiceProvider = Provider<SearchEngineService>((ref) {
  return SearchEngineService(ref.watch(browserDaoProvider));
});

final searchReachabilityProvider = Provider<SearchReachability>((ref) {
  return SearchReachability();
});

final downloadServiceProvider = Provider<DownloadService>((ref) {
  final service = DownloadService(ref.watch(browserDaoProvider));
  ref.onDispose(service.dispose);
  return service;
});
