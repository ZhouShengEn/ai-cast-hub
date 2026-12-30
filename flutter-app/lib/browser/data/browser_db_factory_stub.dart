import 'package:sqflite/sqflite.dart';

/// 非 Web 平台：不提供额外工厂，沿用 sqflite 默认实现。
Future<DatabaseFactory?> resolvePlatformDatabaseFactory() async => null;
