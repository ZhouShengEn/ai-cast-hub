import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'browser_db_factory.dart';

/// 浏览器独立 SQLite 数据库
///
/// 与现有 ai_cast_hub.db 完全隔离，文件名为 browser.db。
/// 所有表均包含主键、created_at / updated_at / deleted 字段；
/// 升级只执行增量 migration，绝不删除已有用户数据。
class BrowserDatabase {
  BrowserDatabase._();

  static BrowserDatabase? _instance;
  static BrowserDatabase get instance {
    _instance ??= BrowserDatabase._();
    return _instance!;
  }

  static const String dbName = 'browser.db';

  /// 当前数据库版本
  static const int schemaVersion = 2;

  /// 测试可注入独立工厂（如内存库 / sqflite_common_ffi）
  DatabaseFactory? factoryOverride;
  String? pathOverride;

  Database? _db;

  Future<Database> get database async {
    final existing = _db;
    if (existing != null && existing.isOpen) return existing;
    _db = await _open();
    return _db!;
  }

  Future<Database> _open() async {
    final factory = factoryOverride ?? await resolvePlatformDatabaseFactory();
    final String path;
    if (factory == null) {
      path = pathOverride ??
          p.join(await databaseFactory.getDatabasesPath(), dbName);
    } else {
      // Web（IndexedDB）与注入工厂使用数据库名作为逻辑路径
      path = pathOverride ?? dbName;
    }
    return (factory ?? databaseFactory).openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: schemaVersion,
        onConfigure: (db) async {
          await db.execute('PRAGMA foreign_keys = ON');
        },
        onCreate: (db, version) async {
          await _migrateV1(db);
          if (version >= 2) await _migrateV2(db);
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          // 顺序执行增量 migration，禁止 DROP TABLE 或清空用户数据
          if (oldVersion < 1) await _migrateV1(db);
          if (oldVersion < 2 && newVersion >= 2) await _migrateV2(db);
        },
      ),
    );
  }

  /// v1：建立 11 张核心表及索引
  Future<void> _migrateV1(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS search_engines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        search_url_template TEXT NOT NULL,
        suggestion_url_template TEXT,
        headers_json TEXT,
        is_default INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 100,
        icon TEXT NOT NULL DEFAULT 'search',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_search_engines_sort ON search_engines(sort_order, enabled, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL,
        favicon TEXT,
        summary TEXT,
        cover TEXT,
        visit_count INTEGER NOT NULL DEFAULT 0,
        last_visited_at TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmarks_url ON bookmarks(url, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmarks_title ON bookmarks(title, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmarks_pinned ON bookmarks(pinned DESC, updated_at DESC)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#2196F3',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_tags_sort ON tags(sort_order, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS bookmark_tags (
        id TEXT PRIMARY KEY,
        bookmark_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        UNIQUE(bookmark_id, tag_id)
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmark_tags_bookmark_id ON bookmark_tags(bookmark_id, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmark_tags_tag_id ON bookmark_tags(tag_id, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS history (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        favicon TEXT,
        visited_at TEXT NOT NULL,
        dwell_ms INTEGER NOT NULL DEFAULT 0,
        referrer TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_history_url ON history(url, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_history_visited_at ON history(visited_at DESC, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS search_history (
        id TEXT PRIMARY KEY,
        keyword TEXT NOT NULL,
        engine_id TEXT NOT NULL DEFAULT '',
        searched_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_search_history_keyword ON search_history(keyword, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_search_history_searched_at ON search_history(searched_at DESC, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS tabs (
        id TEXT PRIMARY KEY,
        position INTEGER NOT NULL DEFAULT 0,
        url TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '新标签页',
        favicon TEXT,
        scroll_y INTEGER NOT NULL DEFAULT 0,
        history_stack_json TEXT NOT NULL DEFAULT '[]',
        history_index INTEGER NOT NULL DEFAULT -1,
        loading_state TEXT NOT NULL DEFAULT 'idle',
        error_message TEXT,
        error_code TEXT,
        video_results_json TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_tabs_position ON tabs(position, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS videos (
        id TEXT PRIMARY KEY,
        source_url TEXT NOT NULL,
        page_url TEXT NOT NULL,
        title TEXT,
        cover TEXT,
        duration_ms INTEGER,
        quality TEXT,
        format TEXT,
        subtitle_url TEXT,
        site_name TEXT,
        headers_json TEXT,
        referer TEXT,
        user_agent TEXT,
        cookies TEXT,
        variants_json TEXT,
        detected_at TEXT NOT NULL,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'dom',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_videos_source_url ON videos(source_url, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_videos_page_url ON videos(page_url, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_videos_detected_at ON videos(detected_at DESC)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS video_play_progress (
        id TEXT PRIMARY KEY,
        progress_key TEXT NOT NULL,
        video_url TEXT NOT NULL,
        page_url TEXT NOT NULL DEFAULT '',
        position_ms INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        last_played_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_progress_key ON video_play_progress(progress_key, deleted)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS downloads (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        file_name TEXT NOT NULL,
        page_url TEXT,
        file_path TEXT,
        format TEXT,
        quality TEXT,
        status TEXT NOT NULL DEFAULT 'queued',
        size_total INTEGER NOT NULL DEFAULT 0,
        size_downloaded INTEGER NOT NULL DEFAULT 0,
        speed_bps INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        headers_json TEXT,
        cookies TEXT,
        referer TEXT,
        user_agent TEXT,
        task_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status, deleted)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_downloads_created ON downloads(created_at DESC)');

    await db.execute('''
      CREATE TABLE IF NOT EXISTS browser_settings (
        id TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    ''');
  }

  /// v2：补充下载断点续传标记、视频收藏索引
  ///
  /// 通过列存在性检查保证从 v1 平滑升级，不触碰任何已有记录。
  Future<void> _migrateV2(Database db) async {
    final columns = await db.rawQuery('PRAGMA table_info(downloads)');
    final hasResume = columns.any((c) => c['name'] == 'resume_supported');
    if (!hasResume) {
      await db.execute(
          'ALTER TABLE downloads ADD COLUMN resume_supported INTEGER NOT NULL DEFAULT 1');
    }
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_videos_favorite ON videos(is_favorite, detected_at DESC)');
    await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_bookmark_tags_composite ON bookmark_tags(bookmark_id, tag_id)');
  }

  /// 关闭数据库（测试用）
  Future<void> close() async {
    final db = _db;
    _db = null;
    if (db != null && db.isOpen) await db.close();
  }
}
