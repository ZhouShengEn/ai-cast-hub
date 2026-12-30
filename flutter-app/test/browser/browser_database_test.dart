import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:ai_cast_hub/browser/data/browser_dao.dart';
import 'package:ai_cast_hub/browser/data/browser_database.dart';
import 'package:ai_cast_hub/browser/models/bookmark.dart';
import 'package:ai_cast_hub/browser/models/download.dart';
import 'package:ai_cast_hub/browser/models/settings.dart';
import 'package:ai_cast_hub/browser/models/tab.dart';
import 'package:ai_cast_hub/browser/models/video.dart';
import 'package:ai_cast_hub/browser/providers/history_provider.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  group('BrowserDatabase / BrowserDao', () {
    late String dbPath;
    late BrowserDao dao;

    setUp(() async {
      final dir = await Directory.systemTemp.createTemp('browser_db_test_');
      dbPath = '${dir.path}/browser.db';
      final db = BrowserDatabase.instance;
      db.factoryOverride = databaseFactoryFfi;
      db.pathOverride = dbPath;
      await db.close();
      dao = BrowserDao(database: db);
      await dao.seedDefaultEngines();
    });

    tearDown(() async {
      await BrowserDatabase.instance.close();
      final file = File(dbPath);
      if (file.existsSync()) await file.delete();
      final parent = file.parent;
      if (parent.existsSync()) await parent.delete(recursive: true);
    });

    test('建立 11 张独立表与关键索引', () async {
      final tables = await (await BrowserDatabase.instance.database).rawQuery(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
      );
      final names = tables.map((t) => t['name'] as String).toList();
      expect(names, containsAll([
        'search_engines',
        'bookmarks',
        'tags',
        'bookmark_tags',
        'history',
        'search_history',
        'tabs',
        'videos',
        'video_play_progress',
        'downloads',
        'browser_settings',
      ]));
      final indexes = await (await BrowserDatabase.instance.database).rawQuery(
        "SELECT name FROM sqlite_master WHERE type='index'",
      );
      final indexNames = indexes.map((i) => i['name'] as String).toList();
      expect(indexNames, containsAll([
        'idx_bookmarks_url',
        'idx_bookmarks_title',
        'idx_history_url',
        'idx_history_visited_at',
        'idx_search_history_keyword',
        'idx_bookmark_tags_bookmark_id',
        'idx_bookmark_tags_tag_id',
        'idx_videos_source_url',
        'idx_videos_page_url',
        'idx_downloads_status',
      ]));
    });

    test('搜索引擎默认配置、切换与排序', () async {
      final engines = await dao.getEngines();
      expect(engines.length, 4);
      expect(engines.first.id, 'google');
      await dao.setDefaultEngine('baidu');
      expect((await dao.getEngine('baidu'))!.isDefault, isTrue);
      expect((await dao.getEngine('google'))!.isDefault, isFalse);
      await dao.reorderEngines(['baidu', 'google', 'bing', 'duckduckgo']);
      expect((await dao.getEngines()).first.id, 'baidu');
    });

    test('书签与标签多对多关联、删除标签不删除书签', () async {
      const devId = 't1';
      await dao.upsertTag(BrowserTag(id: devId, name: '开发'));
      const mobileId = 't2';
      await dao.upsertTag(BrowserTag(id: mobileId, name: '移动'));
      final bookmarkId = await dao.upsertBookmark(Bookmark(
        id: 'b1',
        title: 'Flutter',
        url: 'https://flutter.dev',
        tagIds: [devId, mobileId],
      ));
      final loaded = await dao.getBookmark(bookmarkId);
      expect(loaded!.tagIds, unorderedEquals([devId, mobileId]));
      expect(await dao.getBookmarks(query: 'flutter').then((l) => l.length), 1);
      expect(await dao.getBookmarks(tagId: devId).then((l) => l.length), 1);

      await dao.deleteTag(devId);
      expect((await dao.getTags()).length, 1);
      final afterDelete = await dao.getBookmark(bookmarkId);
      expect(afterDelete, isNotNull, reason: '删除标签不应删除书签');
      expect(afterDelete!.tagIds, [mobileId]);
    });

    test('浏览历史按 URL 去重并支持按日期分组', () async {
      await dao.recordVisit('https://example.com/a', title: 'A', dwellMs: 1000);
      await dao.recordVisit('https://example.com/a', title: 'A2', dwellMs: 2000);
      final history = await dao.getHistory();
      expect(history.length, 1);
      expect(history.single.title, 'A2');
      expect(history.single.dwellMs, 3000);
      expect(HistoryProvider.groupByDate(history).length, 1);
      await dao.deleteHistoryByDate(DateTime.now());
      expect(await dao.getHistory(), isEmpty);
    });

    test('搜索历史去重、删除与清空', () async {
      await dao.addSearchHistory('flutter', 'google');
      await dao.addSearchHistory('flutter', 'google');
      expect((await dao.getSearchHistory()).length, 1);
      await dao.addSearchHistory('dart', 'baidu');
      expect((await dao.getSearchHistory()).length, 2);
      await dao.clearSearchHistory();
      expect(await dao.getSearchHistory(), isEmpty);
    });

    test('标签页持久化保留滚动位置、历史栈和视频识别结果', () async {
      final tab = BrowserTab(
        id: 'tab1',
        url: 'https://example.com/watch',
        title: '视频页',
        scrollY: 428,
        historyStack: ['https://example.com', 'https://example.com/watch'],
        historyIndex: 1,
        loadState: TabLoadState.loaded,
        isActive: true,
        videos: [
          DetectedVideo(id: 'v1', url: 'https://cdn.example.com/v.mp4', pageUrl: 'https://example.com/watch'),
        ],
      );
      await dao.saveTabs([tab]);
      final restored = await dao.getTabs();
      expect(restored.single.scrollY, 428);
      expect(restored.single.historyStack.length, 2);
      expect(restored.single.videos.single.url, 'https://cdn.example.com/v.mp4');
      expect(restored.single.isActive, isTrue);
    });

    test('视频去重、收藏与播放进度稳定 key', () async {
      final page = 'https://example.com/watch';
      await dao.replaceDetectedVideos(page, [
        DetectedVideo(id: 'v1', url: 'https://cdn.example.com/a.mp4', pageUrl: page),
        DetectedVideo(id: 'v2', url: 'https://cdn.example.com/a.mp4', pageUrl: page),
      ]);
      expect((await dao.getVideos(pageUrl: page)).length, 1);
      await dao.setVideoFavorite('v1', true);
      expect((await dao.getVideos(favoriteOnly: true)).length, 1);

      final key = VideoPlayProgress.buildKey('https://cdn.example.com/a.mp4', page);
      expect(key, VideoPlayProgress.buildKey('https://cdn.example.com/a.mp4', page));
      await dao.saveProgress(VideoPlayProgress(
        id: key,
        progressKey: key,
        videoUrl: 'https://cdn.example.com/a.mp4',
        pageUrl: page,
        positionMs: 12345,
      ));
      expect((await dao.getProgress(key))!.positionMs, 12345);
    });

    test('下载任务与设置持久化', () async {
      await dao.upsertDownload(DownloadTask(
        id: 'd1',
        url: 'https://cdn.example.com/a.mp4',
        fileName: 'a.mp4',
        status: DownloadStatus.downloading,
        sizeTotal: 1000,
        sizeDownloaded: 250,
      ));
      final downloads = await dao.getDownloads(status: DownloadStatus.downloading);
      expect(downloads.single.progress, 0.25);
      expect(downloads.single.resumeSupported, isTrue);

      const settings = BrowserSettings(historyRetentionDays: 30, defaultSpeed: 1.5);
      await dao.saveSettings(settings);
      expect((await dao.getSettings()).defaultSpeed, 1.5);
    });

    test('从 v1 升级到 v2 保留已有下载记录并补齐列', () async {
      await BrowserDatabase.instance.close();
      final raw = await databaseFactoryFfi.openDatabase(
        dbPath,
        options: OpenDatabaseOptions(
          version: 1,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE downloads (
                id TEXT PRIMARY KEY, url TEXT NOT NULL, file_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued', created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
              )
            ''');
          },
        ),
      );
      await raw.insert('downloads', {
        'id': 'legacy1',
        'url': 'https://cdn.example.com/legacy.mp4',
        'file_name': 'legacy.mp4',
        'status': 'completed',
        'created_at': DateTime.now().toIso8601String(),
        'updated_at': DateTime.now().toIso8601String(),
        'deleted': 0,
      });
      await raw.close();

      final upgraded = await BrowserDatabase.instance.database;
      final rows = await upgraded.query('downloads');
      expect(rows.length, 1);
      expect(rows.single['id'], 'legacy1');
      expect(rows.single['resume_supported'], 1);
    });
  });
}
