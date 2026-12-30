import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/settings.dart';
import 'browser_dependencies.dart';

/// 浏览器设置 Provider
class BrowserSettingsProvider extends StateNotifier<BrowserSettings> {
  BrowserSettingsProvider(this._dao) : super(const BrowserSettings());

  final BrowserDao _dao;

  Future<void> load() async {
    state = await _dao.getSettings();
  }

  Future<void> update(BrowserSettings settings) async {
    state = settings;
    await _dao.saveSettings(settings);
    if (settings.historyRetentionDays > 0) {
      await _dao.pruneHistory(settings.historyRetentionDays);
    }
    if (settings.searchHistoryRetentionDays > 0) {
      await _dao.pruneSearchHistory(settings.searchHistoryRetentionDays);
    }
  }

  /// 明确作用域的清除浏览数据（由设置页二次确认后调用）
  Future<void> clearData({
    bool history = false,
    bool searchHistory = false,
    bool bookmarks = false,
    bool tags = false,
    bool videos = false,
    bool downloads = false,
    bool tabs = false,
    bool playProgress = false,
  }) async {
    await _dao.clearData(
      history: history,
      searchHistory: searchHistory,
      bookmarks: bookmarks,
      tags: tags,
      videos: videos,
      downloads: downloads,
      tabs: tabs,
      playProgress: playProgress,
    );
  }
}

final browserSettingsProvider =
    StateNotifierProvider<BrowserSettingsProvider, BrowserSettings>(
  (ref) => BrowserSettingsProvider(ref.watch(browserDaoProvider)),
);
