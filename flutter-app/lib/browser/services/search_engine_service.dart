import 'dart:convert';

import 'package:dio/dio.dart';

import '../data/browser_dao.dart';
import '../models/search_engine.dart';
import 'url_parser.dart';

/// 搜索引擎配置与联想建议服务
///
/// 所有引擎地址均来自 SQLite search_engines 表；
/// Google 不可用时由 UI 层提供切换百度、重试、复制链接、系统浏览器打开等兜底。
class SearchEngineService {
  SearchEngineService(this._dao, {Dio? dio})
      : _dio = dio ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 4), receiveTimeout: const Duration(seconds: 4)));

  final BrowserDao _dao;
  final Dio _dio;

  Future<List<SearchEngine>> engines({bool includeDisabled = false}) =>
      _dao.getEngines(includeDisabled: includeDisabled);

  Future<SearchEngine?> defaultEngine() async {
    final all = await _dao.getEngines();
    for (final e in all) {
      if (e.isDefault) return e;
    }
    return all.isEmpty ? null : all.first;
  }

  /// 按名称或 id 查找引擎；找不到时回退到默认引擎
  Future<SearchEngine> resolveEngine(String? engineId) async {
    final all = await _dao.getEngines();
    if (engineId != null && engineId.isNotEmpty) {
      for (final e in all) {
        if (e.id == engineId) return e;
      }
    }
    for (final e in all) {
      if (e.isDefault) return e;
    }
    return all.first;
  }

  /// 根据用户输入生成最终访问地址
  Future<BrowserNavigationTarget> resolveInput(
    String input, {
    String? engineId,
  }) async {
    final parsed = BrowserUrlParser.parse(input);
    if (parsed.isUrl) {
      return BrowserNavigationTarget(url: parsed.url!, isSearch: false);
    }
    final keyword = parsed.keyword?.trim() ?? '';
    final engine = await resolveEngine(engineId);
    return BrowserNavigationTarget(
      url: engine.buildSearchUrl(keyword),
      isSearch: true,
      keyword: keyword,
      engineId: engine.id,
    );
  }

  /// 获取搜索建议：本地历史优先，联网建议在可用时增量合并
  Future<List<String>> suggestions(
    String input, {
    String? engineId,
    bool networkEnabled = true,
  }) async {
    final keyword = input.trim();
    if (keyword.isEmpty) return const [];
    final local = await _dao.getSearchHistory(query: keyword, limit: 8);
    final results = <String>[
      ...local.map((e) => e.keyword),
    ];
    if (!networkEnabled) return _dedupe(results);

    final engine = await resolveEngine(engineId);
    final url = engine.buildSuggestionUrl(keyword);
    if (url == null) return _dedupe(results);
    try {
      final response = await _dio.get<String>(
        url,
        options: Options(headers: engine.headers),
      );
      final parsed = parseSuggestionResponse(response.data ?? '', engine.id);
      for (final item in parsed) {
        if (item.toLowerCase().contains(keyword.toLowerCase())) {
          results.add(item);
        }
      }
    } catch (_) {
      // 联网建议失败不阻塞本地建议
    }
    return _dedupe(results).take(10).toList();
  }

  /// 兼容 JSON 数组、JSONP 及百度 `s:[]` 格式
  static List<String> parseSuggestionResponse(String raw, String engineId) {
    try {
      var text = raw.trim();
      if (text.isEmpty) return const [];
      if (engineId == 'baidu' && text.contains('s:')) {
        final start = text.indexOf('s:');
        final end = text.indexOf('}', start);
        if (start >= 0 && end > start) {
          text = text.substring(start + 2, end);
        }
      } else if (text.startsWith('(') || text.contains('(')) {
        final start = text.indexOf('(');
        final end = text.lastIndexOf(')');
        if (start >= 0 && end > start) {
          text = text.substring(start + 1, end);
        }
      }
      final decoded = jsonDecode(text);
      if (decoded is List) {
        if (decoded.isNotEmpty && decoded.first is List) {
          return (decoded.first as List)
              .map((e) => e.toString())
              .where((e) => e.isNotEmpty)
              .toList();
        }
        return decoded.map((e) => e.toString()).where((e) => e.isNotEmpty).toList();
      }
      if (decoded is Map && decoded['s'] is List) {
        return (decoded['s'] as List).map((e) => e.toString()).toList();
      }
    } catch (_) {}
    return const [];
  }

  static List<String> _dedupe(Iterable<String> items) {
    final seen = <String>{};
    final result = <String>[];
    for (final item in items) {
      final key = item.trim().toLowerCase();
      if (key.isNotEmpty && seen.add(key)) {
        result.add(item.trim());
      }
    }
    return result;
  }
}

class BrowserNavigationTarget {
  const BrowserNavigationTarget({
    required this.url,
    required this.isSearch,
    this.keyword,
    this.engineId,
  });

  final String url;
  final bool isSearch;
  final String? keyword;
  final String? engineId;
}
