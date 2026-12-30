import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';

import '../models/bookmark.dart';
import '../models/download.dart';
import '../models/history.dart';
import '../models/search_engine.dart';
import '../models/settings.dart';
import '../models/tab.dart';
import '../models/video.dart';
import 'browser_database.dart';

/// 浏览器数据访问层
///
/// 所有写操作使用异步事务，列表查询统一支持分页，避免一次性加载大量数据。
class BrowserDao {
  BrowserDao({BrowserDatabase? database})
      : _database = database ?? BrowserDatabase.instance;

  final BrowserDatabase _database;
  static const _uuid = Uuid();

  Future<Database> get _db => _database.database;

  String _newId() => _uuid.v4();

  String _now() => DateTime.now().toIso8601String();

  // ==================== 搜索引擎 ====================

  Future<void> seedDefaultEngines() async {
    final db = await _db;
    await db.transaction((txn) async {
      final count = Sqflite.firstIntValue(
        await txn.rawQuery('SELECT COUNT(*) FROM search_engines'),
      ) ?? 0;
      if (count > 0) return;
      for (final engine in SearchEngine.defaults()) {
        await txn.insert('search_engines', engine.toMap());
      }
    });
  }

  Future<List<SearchEngine>> getEngines({bool includeDisabled = false}) async {
    final db = await _db;
    final rows = await db.query(
      'search_engines',
      where: includeDisabled ? 'deleted = 0' : 'deleted = 0 AND enabled = 1',
      orderBy: 'sort_order ASC, created_at ASC',
    );
    return rows.map(SearchEngine.fromMap).toList();
  }

  Future<SearchEngine?> getEngine(String id) async {
    final db = await _db;
    final rows = await db.query(
      'search_engines',
      where: 'id = ? AND deleted = 0',
      whereArgs: [id],
      limit: 1,
    );
    return rows.isEmpty ? null : SearchEngine.fromMap(rows.first);
  }

  Future<void> upsertEngine(SearchEngine engine) async {
    final db = await _db;
    final map = engine.id.isEmpty
        ? engine.copyWith(id: _newId()).toMap()
        : engine.toMap();
    await db.transaction((txn) async {
      if (map['is_default'] == 1) {
        await txn.update(
          'search_engines',
          {'is_default': 0, 'updated_at': _now()},
          where: 'is_default = 1',
        );
      }
      await txn.insert(
        'search_engines',
        map..['updated_at'] = _now(),
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    });
  }

  Future<void> setDefaultEngine(String id) async {
    final db = await _db;
    await db.transaction((txn) async {
      await txn.update(
        'search_engines',
        {'is_default': 0, 'updated_at': _now()},
        where: 'is_default = 1',
      );
      await txn.update(
        'search_engines',
        {'is_default': 1, 'updated_at': _now()},
        where: 'id = ?',
        whereArgs: [id],
      );
    });
  }

  Future<void> deleteEngine(String id) async {
    final db = await _db;
    await db.update(
      'search_engines',
      {'deleted': 1, 'is_default': 0, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> reorderEngines(List<String> orderedIds) async {
    final db = await _db;
    await db.transaction((txn) async {
      for (var i = 0; i < orderedIds.length; i++) {
        await txn.update(
          'search_engines',
          {'sort_order': i + 1, 'updated_at': _now()},
          where: 'id = ?',
          whereArgs: [orderedIds[i]],
        );
      }
    });
  }

  // ==================== 标签 ====================

  Future<List<BrowserTag>> getTags() async {
    final db = await _db;
    final rows = await db.query(
      'tags',
      where: 'deleted = 0',
      orderBy: 'sort_order ASC, created_at ASC',
    );
    return rows.map(BrowserTag.fromMap).toList();
  }

  Future<void> upsertTag(BrowserTag tag) async {
    final db = await _db;
    final map = tag.id.isEmpty ? tag.copyWith(id: _newId()).toMap() : tag.toMap();
    await db.insert(
      'tags',
      map..['updated_at'] = _now(),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  /// 删除标签仅解除与书签的关联，不删除书签本身
  Future<void> deleteTag(String id) async {
    final db = await _db;
    await db.transaction((txn) async {
      await txn.update(
        'tags',
        {'deleted': 1, 'updated_at': _now()},
        where: 'id = ?',
        whereArgs: [id],
      );
      await txn.update(
        'bookmark_tags',
        {'deleted': 1, 'updated_at': _now()},
        where: 'tag_id = ?',
        whereArgs: [id],
      );
    });
  }

  Future<void> reorderTags(List<String> orderedIds) async {
    final db = await _db;
    await db.transaction((txn) async {
      for (var i = 0; i < orderedIds.length; i++) {
        await txn.update(
          'tags',
          {'sort_order': i, 'updated_at': _now()},
          where: 'id = ?',
          whereArgs: [orderedIds[i]],
        );
      }
    });
  }

  // ==================== 书签 ====================

  Future<Map<String, List<String>>> _bookmarkTagMap(Database db) async {
    final rows = await db.query(
      'bookmark_tags',
      columns: ['bookmark_id', 'tag_id'],
      where: 'deleted = 0',
    );
    final result = <String, List<String>>{};
    for (final row in rows) {
      result
          .putIfAbsent(row['bookmark_id'] as String, () => [])
          .add(row['tag_id'] as String);
    }
    return result;
  }

  Future<List<Bookmark>> getBookmarks({
    String? query,
    String? tagId,
    int limit = 50,
    int offset = 0,
  }) async {
    final db = await _db;
    final conditions = <String>['b.deleted = 0'];
    final args = <Object?>[];
    if (query != null && query.trim().isNotEmpty) {
      final like = '%${query.trim()}%';
      conditions.add('(b.title LIKE ? OR b.url LIKE ? OR b.summary LIKE ?)');
      args.addAll([like, like, like]);
    }
    if (tagId != null && tagId.isNotEmpty) {
      conditions.add(
        'EXISTS (SELECT 1 FROM bookmark_tags bt WHERE bt.bookmark_id = b.id AND bt.tag_id = ? AND bt.deleted = 0)',
      );
      args.add(tagId);
    }
    final rows = await db.rawQuery(
      '''
      SELECT b.* FROM bookmarks b
      WHERE ${conditions.join(' AND ')}
      ORDER BY b.pinned DESC, b.updated_at DESC
      LIMIT ? OFFSET ?
      ''',
      [...args, limit, offset],
    );
    final tagMap = await _bookmarkTagMap(db);
    return rows.map((r) => Bookmark.fromMap(r, tagIds: tagMap[r['id']] ?? const [])).toList();
  }

  Future<Bookmark?> getBookmark(String id) async {
    final db = await _db;
    final rows = await db.query(
      'bookmarks',
      where: 'id = ? AND deleted = 0',
      whereArgs: [id],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final tagMap = await _bookmarkTagMap(db);
    return Bookmark.fromMap(rows.first, tagIds: tagMap[id] ?? const []);
  }

  Future<int> countBookmarks() async {
    final db = await _db;
    return Sqflite.firstIntValue(
      await db.rawQuery('SELECT COUNT(*) FROM bookmarks WHERE deleted = 0'),
    ) ?? 0;
  }

  Future<String> upsertBookmark(Bookmark bookmark) async {
    final db = await _db;
    final id = bookmark.id.isEmpty ? _newId() : bookmark.id;
    final now = _now();
    await db.transaction((txn) async {
      await txn.insert(
        'bookmarks',
        bookmark.copyWith(id: id).toMap()
          ..['created_at'] = bookmark.createdAt?.toIso8601String() ?? now
          ..['updated_at'] = now,
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
      await txn.update(
        'bookmark_tags',
        {'deleted': 1, 'updated_at': now},
        where: 'bookmark_id = ?',
        whereArgs: [id],
      );
      for (final tagId in bookmark.tagIds.toSet()) {
        await txn.insert(
          'bookmark_tags',
          {
            'id': _newId(),
            'bookmark_id': id,
            'tag_id': tagId,
            'created_at': now,
            'updated_at': now,
            'deleted': 0,
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
    });
    return id;
  }

  Future<void> deleteBookmarks(List<String> ids) async {
    if (ids.isEmpty) return;
    final db = await _db;
    final now = _now();
    await db.transaction((txn) async {
      for (final id in ids) {
        await txn.update(
          'bookmarks',
          {'deleted': 1, 'updated_at': now},
          where: 'id = ?',
          whereArgs: [id],
        );
        await txn.update(
          'bookmark_tags',
          {'deleted': 1, 'updated_at': now},
          where: 'bookmark_id = ?',
          whereArgs: [id],
        );
      }
    });
  }

  Future<void> addTagsToBookmarks(List<String> bookmarkIds, List<String> tagIds) async {
    if (bookmarkIds.isEmpty || tagIds.isEmpty) return;
    final db = await _db;
    final now = _now();
    await db.transaction((txn) async {
      for (final bId in bookmarkIds) {
        for (final tId in tagIds) {
          final existing = await txn.query(
            'bookmark_tags',
            where: 'bookmark_id = ? AND tag_id = ?',
            whereArgs: [bId, tId],
            limit: 1,
          );
          if (existing.isEmpty) {
            await txn.insert('bookmark_tags', {
              'id': _newId(),
              'bookmark_id': bId,
              'tag_id': tId,
              'created_at': now,
              'updated_at': now,
              'deleted': 0,
            });
          } else {
            await txn.update(
              'bookmark_tags',
              {'deleted': 0, 'updated_at': now},
              where: 'id = ?',
              whereArgs: [existing.first['id']],
            );
          }
        }
      }
    });
  }

  Future<void> touchBookmark(String url, {String? title, String? favicon}) async {
    final db = await _db;
    final rows = await db.query(
      'bookmarks',
      where: 'url = ? AND deleted = 0',
      whereArgs: [url],
      limit: 1,
    );
    if (rows.isEmpty) return;
    final row = rows.first;
    await db.update(
      'bookmarks',
      {
        'visit_count': (row['visit_count'] as int? ?? 0) + 1,
        'last_visited_at': _now(),
        'title': title ?? row['title'],
        'favicon': favicon ?? row['favicon'],
        'updated_at': _now(),
      },
      where: 'id = ?',
      whereArgs: [row['id']],
    );
  }

  // ==================== 浏览历史 ====================

  /// 记录访问：同一 URL 合并更新最后访问时间与停留时长，避免无限重复插入
  Future<void> recordVisit(
    String url, {
    String? title,
    String? favicon,
    String? referrer,
    int dwellMs = 0,
  }) async {
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;
    final db = await _db;
    final now = _now();
    final existing = await db.query(
      'history',
      where: 'url = ? AND deleted = 0',
      whereArgs: [url],
      orderBy: 'visited_at DESC',
      limit: 1,
    );
    if (existing.isEmpty) {
      await db.insert('history', {
        'id': _newId(),
        'url': url,
        'title': title ?? url,
        'favicon': favicon,
        'visited_at': now,
        'dwell_ms': dwellMs,
        'referrer': referrer,
        'created_at': now,
        'updated_at': now,
        'deleted': 0,
      });
    } else {
      final row = existing.first;
      await db.update(
        'history',
        {
          'visited_at': now,
          'dwell_ms': (row['dwell_ms'] as int? ?? 0) + dwellMs,
          'title': title ?? row['title'],
          'favicon': favicon ?? row['favicon'],
          'referrer': referrer ?? row['referrer'],
          'updated_at': now,
        },
        where: 'id = ?',
        whereArgs: [row['id']],
      );
    }
  }

  Future<List<BrowserHistoryItem>> getHistory({
    String? query,
    int limit = 50,
    int offset = 0,
  }) async {
    final db = await _db;
    final conditions = <String>['deleted = 0'];
    final args = <Object?>[];
    if (query != null && query.trim().isNotEmpty) {
      final like = '%${query.trim()}%';
      conditions.add('(title LIKE ? OR url LIKE ?)');
      args.addAll([like, like]);
    }
    final rows = await db.query(
      'history',
      where: conditions.join(' AND '),
      whereArgs: args,
      orderBy: 'visited_at DESC',
      limit: limit,
      offset: offset,
    );
    return rows.map(BrowserHistoryItem.fromMap).toList();
  }

  Future<void> deleteHistory(String id) async {
    final db = await _db;
    await db.update(
      'history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> deleteHistoryByDate(DateTime day) async {
    final db = await _db;
    final start = DateTime(day.year, day.month, day.day);
    final end = start.add(const Duration(days: 1));
    await db.update(
      'history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'visited_at >= ? AND visited_at < ?',
      whereArgs: [start.toIso8601String(), end.toIso8601String()],
    );
  }

  Future<void> clearHistory() async {
    final db = await _db;
    await db.update(
      'history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  Future<void> pruneHistory(int retentionDays) async {
    if (retentionDays <= 0) return;
    final cutoff =
        DateTime.now().subtract(Duration(days: retentionDays)).toIso8601String();
    final db = await _db;
    await db.update(
      'history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'visited_at < ? AND deleted = 0',
      whereArgs: [cutoff],
    );
  }

  // ==================== 搜索历史 ====================

  Future<void> addSearchHistory(String keyword, String engineId) async {
    final trimmed = keyword.trim();
    if (trimmed.isEmpty) return;
    final db = await _db;
    final now = _now();
    final existing = await db.query(
      'search_history',
      where: 'keyword = ? AND engine_id = ? AND deleted = 0',
      whereArgs: [trimmed, engineId],
      limit: 1,
    );
    if (existing.isEmpty) {
      await db.insert('search_history', {
        'id': _newId(),
        'keyword': trimmed,
        'engine_id': engineId,
        'searched_at': now,
        'created_at': now,
        'updated_at': now,
        'deleted': 0,
      });
    } else {
      await db.update(
        'search_history',
        {'searched_at': now, 'updated_at': now},
        where: 'id = ?',
        whereArgs: [existing.first['id']],
      );
    }
  }

  Future<List<SearchHistoryItem>> getSearchHistory({
    String? query,
    int limit = 30,
    int offset = 0,
  }) async {
    final db = await _db;
    final conditions = <String>['deleted = 0'];
    final args = <Object?>[];
    if (query != null && query.trim().isNotEmpty) {
      conditions.add('keyword LIKE ?');
      args.add('%${query.trim()}%');
    }
    final rows = await db.query(
      'search_history',
      where: conditions.join(' AND '),
      whereArgs: args,
      orderBy: 'searched_at DESC',
      limit: limit,
      offset: offset,
    );
    return rows.map(SearchHistoryItem.fromMap).toList();
  }

  Future<void> deleteSearchHistory(String id) async {
    final db = await _db;
    await db.update(
      'search_history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> clearSearchHistory() async {
    final db = await _db;
    await db.update(
      'search_history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  Future<void> pruneSearchHistory(int retentionDays) async {
    if (retentionDays <= 0) return;
    final cutoff =
        DateTime.now().subtract(Duration(days: retentionDays)).toIso8601String();
    final db = await _db;
    await db.update(
      'search_history',
      {'deleted': 1, 'updated_at': _now()},
      where: 'searched_at < ? AND deleted = 0',
      whereArgs: [cutoff],
    );
  }

  // ==================== 标签页 ====================

  Future<List<BrowserTab>> getTabs() async {
    final db = await _db;
    final rows = await db.query(
      'tabs',
      where: 'deleted = 0',
      orderBy: 'position ASC',
    );
    return rows.map(BrowserTab.fromMap).toList();
  }

  /// 整体保存标签页列表（顺序、激活态、滚动位置、历史栈、视频识别结果）
  Future<void> saveTabs(List<BrowserTab> tabs) async {
    final db = await _db;
    final now = _now();
    await db.transaction((txn) async {
      await txn.update(
        'tabs',
        {'deleted': 1, 'updated_at': now},
        where: 'deleted = 0',
      );
      for (var i = 0; i < tabs.length; i++) {
        final map = tabs[i].copyWith(position: i).toMap()
          ..['created_at'] = tabs[i].createdAt?.toIso8601String() ?? now
          ..['updated_at'] = now;
        await txn.insert(
          'tabs',
          map,
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
    });
  }

  Future<void> clearTabs() async {
    final db = await _db;
    await db.update(
      'tabs',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  // ==================== 视频与播放进度 ====================

  /// 更新某页面识别到的视频：保留收藏与手动添加的视频，替换自动识别结果
  Future<void> replaceDetectedVideos(String pageUrl, List<DetectedVideo> videos) async {
    final db = await _db;
    final now = _now();
    await db.transaction((txn) async {
      await txn.update(
        'videos',
        {'deleted': 1, 'updated_at': now},
        where: 'page_url = ? AND source != ? AND deleted = 0',
        whereArgs: [pageUrl, 'manual'],
      );
      final seen = <String>{};
      for (final video in videos) {
        final key = video.url.split('#').first;
        if (!seen.add(key)) continue;
        await txn.insert(
          'videos',
          video.toMap()
            ..['created_at'] = video.createdAt?.toIso8601String() ?? now
            ..['updated_at'] = now,
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
    });
  }

  Future<void> upsertVideo(DetectedVideo video) async {
    final db = await _db;
    final map = video.id.isEmpty
        ? video.copyWith(id: _newId()).toMap()
        : video.toMap();
    await db.insert(
      'videos',
      map..['updated_at'] = _now(),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<DetectedVideo>> getVideos({
    String? pageUrl,
    bool favoriteOnly = false,
    String? query,
    int limit = 50,
    int offset = 0,
  }) async {
    final db = await _db;
    final conditions = <String>['deleted = 0'];
    final args = <Object?>[];
    if (pageUrl != null && pageUrl.isNotEmpty) {
      conditions.add('page_url = ?');
      args.add(pageUrl);
    }
    if (favoriteOnly) {
      conditions.add('is_favorite = 1');
    }
    if (query != null && query.trim().isNotEmpty) {
      final like = '%${query.trim()}%';
      conditions.add('(title LIKE ? OR source_url LIKE ? OR page_url LIKE ?)');
      args.addAll([like, like, like]);
    }
    final rows = await db.query(
      'videos',
      where: conditions.join(' AND '),
      whereArgs: args,
      orderBy: 'detected_at DESC',
      limit: limit,
      offset: offset,
    );
    return rows.map(DetectedVideo.fromMap).toList();
  }

  Future<void> setVideoFavorite(String id, bool favorite) async {
    final db = await _db;
    await db.update(
      'videos',
      {'is_favorite': favorite ? 1 : 0, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> deleteVideo(String id) async {
    final db = await _db;
    await db.update(
      'videos',
      {'deleted': 1, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> clearVideos() async {
    final db = await _db;
    await db.update(
      'videos',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  Future<VideoPlayProgress?> getProgress(String progressKey) async {
    final db = await _db;
    final rows = await db.query(
      'video_play_progress',
      where: 'progress_key = ? AND deleted = 0',
      whereArgs: [progressKey],
      limit: 1,
    );
    return rows.isEmpty ? null : VideoPlayProgress.fromMap(rows.first);
  }

  Future<void> saveProgress(VideoPlayProgress progress) async {
    final db = await _db;
    final now = _now();
    final existing = await db.query(
      'video_play_progress',
      where: 'progress_key = ?',
      whereArgs: [progress.progressKey],
      limit: 1,
    );
    final map = progress.toMap()
      ..['updated_at'] = now
      ..['last_played_at'] = now;
    if (existing.isEmpty) {
      await db.insert('video_play_progress', map..['created_at'] = now);
    } else {
      await db.update(
        'video_play_progress',
        map,
        where: 'id = ?',
        whereArgs: [existing.first['id']],
      );
    }
  }

  Future<void> clearProgress() async {
    final db = await _db;
    await db.update(
      'video_play_progress',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  // ==================== 下载任务 ====================

  Future<List<DownloadTask>> getDownloads({
    DownloadStatus? status,
    int limit = 100,
    int offset = 0,
  }) async {
    final db = await _db;
    final conditions = <String>['deleted = 0'];
    final args = <Object?>[];
    if (status != null) {
      conditions.add('status = ?');
      args.add(status.name);
    }
    final rows = await db.query(
      'downloads',
      where: conditions.join(' AND '),
      whereArgs: args,
      orderBy: 'created_at DESC',
      limit: limit,
      offset: offset,
    );
    return rows.map(DownloadTask.fromMap).toList();
  }

  Future<DownloadTask?> getDownload(String id) async {
    final db = await _db;
    final rows = await db.query(
      'downloads',
      where: 'id = ? AND deleted = 0',
      whereArgs: [id],
      limit: 1,
    );
    return rows.isEmpty ? null : DownloadTask.fromMap(rows.first);
  }

  Future<DownloadTask?> getDownloadByNativeTaskId(String taskId) async {
    final db = await _db;
    final rows = await db.query(
      'downloads',
      where: 'task_id = ? AND deleted = 0',
      whereArgs: [taskId],
      limit: 1,
    );
    return rows.isEmpty ? null : DownloadTask.fromMap(rows.first);
  }

  Future<void> upsertDownload(DownloadTask task) async {
    final db = await _db;
    final now = _now();
    final map = task.id.isEmpty
        ? task.copyWith(id: _newId()).toMap()
        : task.toMap();
    await db.insert(
      'downloads',
      map..['created_at'] = task.createdAt?.toIso8601String() ?? now
        ..['updated_at'] = now,
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<void> deleteDownload(String id) async {
    final db = await _db;
    await db.update(
      'downloads',
      {'deleted': 1, 'updated_at': _now()},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> clearDownloads() async {
    final db = await _db;
    await db.update(
      'downloads',
      {'deleted': 1, 'updated_at': _now()},
      where: 'deleted = 0',
    );
  }

  // ==================== 设置 ====================

  Future<BrowserSettings> getSettings() async {
    final db = await _db;
    final rows = await db.query(
      'browser_settings',
      where: 'id = ? AND deleted = 0',
      whereArgs: ['default'],
      limit: 1,
    );
    if (rows.isEmpty) return const BrowserSettings();
    return BrowserSettings.decode(rows.first['value'] as String);
  }

  Future<void> saveSettings(BrowserSettings settings) async {
    final db = await _db;
    final now = _now();
    await db.insert(
      'browser_settings',
      {
        'id': 'default',
        'value': settings.encode(),
        'created_at': now,
        'updated_at': now,
        'deleted': 0,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  // ==================== 清除数据（需用户在设置页二次确认范围） ====================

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
    final db = await _db;
    final now = _now();
    await db.transaction((txn) async {
      Future<void> softDelete(String table) async {
        await txn.update(
          table,
          {'deleted': 1, 'updated_at': now},
          where: 'deleted = 0',
        );
      }

      if (history) await softDelete('history');
      if (searchHistory) await softDelete('search_history');
      if (tabs) await softDelete('tabs');
      if (videos) await softDelete('videos');
      if (downloads) await softDelete('downloads');
      if (playProgress) await softDelete('video_play_progress');
      if (tags) {
        await softDelete('tags');
        await softDelete('bookmark_tags');
      }
      if (bookmarks) {
        await softDelete('bookmarks');
        await softDelete('bookmark_tags');
      }
    });
  }
}
