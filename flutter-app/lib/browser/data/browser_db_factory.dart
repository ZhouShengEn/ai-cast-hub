import 'package:sqflite/sqflite.dart';

import 'browser_db_factory_stub.dart'
    if (dart.library.html) 'browser_db_factory_web.dart' as impl;

/// 解析当前平台可用的数据库工厂。
///
/// Android/iOS 与测试环境返回 null（沿用 sqflite 默认工厂或注入工厂）；
/// Web 预览环境返回基于 sqlite3.wasm 的工厂，使浏览器模块数据库可用。
Future<DatabaseFactory?> resolvePlatformDatabaseFactory() =>
    impl.resolvePlatformDatabaseFactory();
