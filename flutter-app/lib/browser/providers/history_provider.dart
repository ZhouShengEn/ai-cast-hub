import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/history.dart';
import 'browser_dependencies.dart';

/// 浏览历史 + 搜索历史 Provider（分页、按日期分组、去重与保留策略）
class HistoryProvider extends StateNotifier<HistoryState> {
  HistoryProvider(this._dao) : super(const HistoryState());

  final BrowserDao _dao;
  static const int _pageSize = 50;

  int _browseOffset = 0;
  int _searchOffset = 0;
  bool _browseHasMore = false;
  bool _searchHasMore = false;

  Future<void> refreshBrowse({String? query}) async {
    final items = await _dao.getHistory(query: query, limit: _pageSize, offset: 0);
    _browseOffset = items.length;
    _browseHasMore = items.length == _pageSize;
    state = state.copyWith(
      browseQuery: query ?? state.browseQuery,
      browse: items,
      browseHasMore: _browseHasMore,
    );
  }

  Future<void> loadMoreBrowse() async {
    if (!_browseHasMore) return;
    final next = await _dao.getHistory(
      query: state.browseQuery,
      limit: _pageSize,
      offset: _browseOffset,
    );
    _browseOffset += next.length;
    _browseHasMore = next.length == _pageSize;
    state = state.copyWith(browse: [...state.browse, ...next], browseHasMore: _browseHasMore);
  }

  Future<void> refreshSearch({String? query}) async {
    final items = await _dao.getSearchHistory(query: query, limit: 50, offset: 0);
    _searchOffset = items.length;
    _searchHasMore = items.length == 50;
    state = state.copyWith(
      searchQuery: query ?? state.searchQuery,
      search: items,
      searchHasMore: _searchHasMore,
    );
  }

  Future<void> loadMoreSearch() async {
    if (!_searchHasMore) return;
    final next = await _dao.getSearchHistory(
      query: state.searchQuery,
      limit: 50,
      offset: _searchOffset,
    );
    _searchOffset += next.length;
    _searchHasMore = next.length == 50;
    state = state.copyWith(search: [...state.search, ...next], searchHasMore: _searchHasMore);
  }

  Future<void> recordVisit(
    String url, {
    String? title,
    String? favicon,
    String? referrer,
    int dwellMs = 0,
  }) async {
    await _dao.recordVisit(
      url,
      title: title,
      favicon: favicon,
      referrer: referrer,
      dwellMs: dwellMs,
    );
    await refreshBrowse();
  }

  Future<void> recordSearch(String keyword, String engineId) async {
    await _dao.addSearchHistory(keyword, engineId);
    await refreshSearch();
  }

  Future<void> deleteBrowse(String id) async {
    await _dao.deleteHistory(id);
    await refreshBrowse();
  }

  Future<void> deleteBrowseByDate(DateTime day) async {
    await _dao.deleteHistoryByDate(day);
    await refreshBrowse();
  }

  Future<void> clearBrowse() async {
    await _dao.clearHistory();
    await refreshBrowse();
  }

  Future<void> deleteSearch(String id) async {
    await _dao.deleteSearchHistory(id);
    await refreshSearch();
  }

  Future<void> clearSearch() async {
    await _dao.clearSearchHistory();
    await refreshSearch();
  }

  /// 按本地日期分组浏览历史
  static Map<DateTime, List<BrowserHistoryItem>> groupByDate(
    List<BrowserHistoryItem> items,
  ) {
    final groups = <DateTime, List<BrowserHistoryItem>>{};
    for (final item in items) {
      final day = DateTime(item.visitedAt.year, item.visitedAt.month, item.visitedAt.day);
      groups.putIfAbsent(day, () => []).add(item);
    }
    return groups;
  }
}

class HistoryState {
  const HistoryState({
    this.browse = const [],
    this.search = const [],
    this.browseQuery = '',
    this.searchQuery = '',
    this.browseHasMore = false,
    this.searchHasMore = false,
  });

  final List<BrowserHistoryItem> browse;
  final List<SearchHistoryItem> search;
  final String browseQuery;
  final String searchQuery;
  final bool browseHasMore;
  final bool searchHasMore;

  HistoryState copyWith({
    List<BrowserHistoryItem>? browse,
    List<SearchHistoryItem>? search,
    String? browseQuery,
    String? searchQuery,
    bool? browseHasMore,
    bool? searchHasMore,
  }) =>
      HistoryState(
        browse: browse ?? this.browse,
        search: search ?? this.search,
        browseQuery: browseQuery ?? this.browseQuery,
        searchQuery: searchQuery ?? this.searchQuery,
        browseHasMore: browseHasMore ?? this.browseHasMore,
        searchHasMore: searchHasMore ?? this.searchHasMore,
      );
}

final historyProvider = StateNotifierProvider<HistoryProvider, HistoryState>(
  (ref) => HistoryProvider(ref.watch(browserDaoProvider)),
);
