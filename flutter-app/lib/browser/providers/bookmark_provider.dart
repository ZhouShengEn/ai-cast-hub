import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../data/browser_dao.dart';
import '../models/bookmark.dart';
import '../services/bookmark_import_export.dart';
import 'browser_dependencies.dart';

/// 书签 Provider（分页加载、标签筛选、批量管理与导入导出）
class BookmarkProvider extends StateNotifier<List<Bookmark>> {
  BookmarkProvider(this._dao) : super(const []);

  final BrowserDao _dao;
  static const _uuid = Uuid();
  static const int _pageSize = 50;

  String _query = '';
  String? _tagId;
  int _offset = 0;
  bool _hasMore = false;
  bool _loading = false;

  bool get hasMore => _hasMore;
  bool get loading => _loading;
  String get query => _query;
  String? get tagId => _tagId;

  Future<void> refresh({String? query, String? tagId}) async {
    _query = query ?? _query;
    _tagId = tagId;
    _offset = 0;
    _loading = true;
    state = await _dao.getBookmarks(
      query: _query,
      tagId: _tagId,
      limit: _pageSize,
      offset: 0,
    );
    _hasMore = state.length == _pageSize;
    _offset = state.length;
    _loading = false;
  }

  Future<void> loadMore() async {
    if (!_hasMore || _loading) return;
    _loading = true;
    final next = await _dao.getBookmarks(
      query: _query,
      tagId: _tagId,
      limit: _pageSize,
      offset: _offset,
    );
    state = [...state, ...next];
    _offset += next.length;
    _hasMore = next.length == _pageSize;
    _loading = false;
  }

  Future<String> add({
    required String url,
    required String title,
    String? favicon,
    String? summary,
    String? cover,
    bool? pinned,
    List<String> tagIds = const [],
  }) async {
    final id = await _dao.upsertBookmark(Bookmark(
      id: _uuid.v4(),
      title: title.trim().isEmpty ? url : title.trim(),
      url: url,
      favicon: favicon,
      summary: summary,
      cover: cover,
      pinned: pinned ?? false,
      tagIds: tagIds,
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    ));
    await refresh();
    return id;
  }

  Future<void> update(Bookmark bookmark) async {
    await _dao.upsertBookmark(bookmark.copyWith(updatedAt: DateTime.now()));
    await refresh();
  }

  Future<void> delete(List<String> ids) async {
    await _dao.deleteBookmarks(ids);
    await refresh();
  }

  Future<void> togglePin(Bookmark bookmark) async {
    await _dao.upsertBookmark(bookmark.copyWith(pinned: !bookmark.pinned));
    await refresh();
  }

  Future<void> batchAddTags(List<String> bookmarkIds, List<String> tagIds) async {
    await _dao.addTagsToBookmarks(bookmarkIds, tagIds);
    await refresh();
  }

  Future<String> exportHtml(List<BrowserTag> tags) async =>
      BookmarkImportExport.exportNetscapeHtml(await _allBookmarks(), tags);

  Future<String> exportJson() async =>
      encodeBookmarksJson(await _allBookmarks());

  Future<List<Bookmark>> _allBookmarks() async {
    final all = <Bookmark>[];
    var offset = 0;
    while (true) {
      final page = await _dao.getBookmarks(limit: 200, offset: offset);
      all.addAll(page);
      if (page.length < 200) break;
      offset += page.length;
    }
    return all;
  }

  /// 导入并按 URL 去重，返回新增数量
  Future<int> import(String content, {bool isHtml = true}) async {
    final result = isHtml
        ? BookmarkImportExport.importNetscapeHtml(content)
        : BookmarkImportExport.importJson(content);
    final existing = await _allBookmarks();
    final existingUrls = existing.map((b) => b.url).toSet();
    final tagNameToId = <String, String>{};
    for (final tag in await _dao.getTags()) {
      tagNameToId[tag.name.toLowerCase()] = tag.id;
    }
    final normalizedTags = <String, String>{};
    for (final name in result.tagNames) {
      final lower = name.toLowerCase();
      if (tagNameToId.containsKey(lower)) continue;
      final tag = BrowserTag(
        id: const Uuid().v4(),
        name: name,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );
      await _dao.upsertTag(tag);
      tagNameToId[lower] = tag.id;
      normalizedTags[lower] = tag.id;
    }
    var added = 0;
    for (final bookmark in result.bookmarks) {
      if (!existingUrls.add(bookmark.url)) continue;
      final mappedTagIds = bookmark.tagIds.map((id) {
        final name = id.startsWith('tag:') ? id.substring(4).toLowerCase() : id.toLowerCase();
        return tagNameToId[name];
      }).whereType<String>().toList();
      await _dao.upsertBookmark(bookmark.copyWith(id: _uuid.v4(), tagIds: mappedTagIds));
      added++;
    }
    await refresh();
    return added;
  }
}

final bookmarkProvider =
    StateNotifierProvider<BookmarkProvider, List<Bookmark>>(
  (ref) => BookmarkProvider(ref.watch(browserDaoProvider)),
);
