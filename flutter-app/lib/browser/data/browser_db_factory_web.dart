import 'package:sqflite/sqflite.dart';
import 'package:sqflite_common_ffi_web/sqflite_ffi_web.dart';

/// Web 预览平台：IndexedDB + sqlite3.wasm 实现的数据库工厂。
Future<DatabaseFactory?> resolvePlatformDatabaseFactory() async =>
    databaseFactoryFfiWeb;
