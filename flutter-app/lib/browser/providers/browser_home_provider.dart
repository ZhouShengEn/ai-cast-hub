import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/bookmark.dart';
import '../models/download.dart';
import '../models/history.dart';
import '../models/search_engine.dart';
import '../models/video.dart';
import '../services/search_engine_service.dart';
import 'browser_dependencies.dart';

/// 首页聚合 Provider：搜索历史、常用网站、标签、最近访问、视频收藏、下载数
class BrowserHomeProvider extends StateNotifier<BrowserHomeState> {
  BrowserHomeProvider(this._dao, this._service) : super(const BrowserHomeState());

  final BrowserDao _dao;
  final SearchEngineService _service;

  Future<void> load() async {
    final results = await Future.wait([
      _dao.getSearchHistory(limit: 12),
      _dao.getBookmarks(limit: 8),
      _dao.getTags(),
      _dao.getHistory(limit: 8),
      _dao.getVideos(favoriteOnly: true, limit: 6),
      _dao.getDownloads(limit: 100),
      _service.defaultEngine(),
    ]);
    state = BrowserHomeState(
      searchHistory: results[0] as List<SearchHistoryItem>,
      frequentSites: results[1] as List<Bookmark>,
      tags: results[2] as List<BrowserTag>,
      recentVisits: results[3] as List<BrowserHistoryItem>,
      favoriteVideos: results[4] as List<DetectedVideo>,
      activeDownloads: (results[5] as List<DownloadTask>)
          .where((d) =>
              d.status == DownloadStatus.downloading ||
              d.status == DownloadStatus.queued ||
              d.status == DownloadStatus.paused)
          .length,
      defaultEngine: results[6] as SearchEngine?,
    );
  }

  Future<List<String>> suggestions(String input, {bool network = true}) =>
      _service.suggestions(input, networkEnabled: network);

  Future<void> deleteSearchHistory(String id) async {
    await _dao.deleteSearchHistory(id);
    await load();
  }

  Future<void> clearSearchHistory() async {
    await _dao.clearSearchHistory();
    await load();
  }
}

class BrowserHomeState {
  const BrowserHomeState({
    this.searchHistory = const [],
    this.frequentSites = const [],
    this.tags = const [],
    this.recentVisits = const [],
    this.favoriteVideos = const [],
    this.activeDownloads = 0,
    this.defaultEngine,
  });

  final List<SearchHistoryItem> searchHistory;
  final List<Bookmark> frequentSites;
  final List<BrowserTag> tags;
  final List<BrowserHistoryItem> recentVisits;
  final List<DetectedVideo> favoriteVideos;
  final int activeDownloads;
  final SearchEngine? defaultEngine;

  /// 常用网站优先取置顶书签，不足时按最近更新补齐
  List<Bookmark> get quickSites {
    final pinned = frequentSites.where((b) => b.pinned).toList();
    final others = frequentSites.where((b) => !b.pinned).toList();
    return [...pinned, ...others].take(8).toList();
  }
}

final browserHomeProvider =
    StateNotifierProvider<BrowserHomeProvider, BrowserHomeState>(
  (ref) => BrowserHomeProvider(
    ref.watch(browserDaoProvider),
    ref.watch(searchEngineServiceProvider),
  ),
);
