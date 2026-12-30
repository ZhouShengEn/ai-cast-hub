import 'dart:convert';

/// 搜索引擎配置模型
///
/// 搜索地址模板使用 `{query}` 占位符，配置存于 SQLite 的 search_engines 表，
/// 页面不硬编码任何引擎地址，支持后续新增、编辑、禁用与排序。
class SearchEngine {
  const SearchEngine({
    required this.id,
    required this.name,
    required this.searchUrlTemplate,
    this.suggestionUrlTemplate,
    this.headers = const {},
    this.isDefault = false,
    this.enabled = true,
    this.sortOrder = 100,
    this.icon = 'search',
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String name;
  final String searchUrlTemplate;

  /// 搜索建议接口模板，同样支持 `{query}` 占位符；为空表示不启用联网建议
  final String? suggestionUrlTemplate;

  /// 特殊请求头（如部分引擎需要特定 Accept-Language）
  final Map<String, String> headers;
  final bool isDefault;
  final bool enabled;
  final int sortOrder;

  /// 图标标识（如 Google / Baidu / Bing / DuckDuckGo 或自定义单字）
  final String icon;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  String buildSearchUrl(String query) =>
      searchUrlTemplate.replaceAll('{query}', Uri.encodeComponent(query));

  String? buildSuggestionUrl(String query) => suggestionUrlTemplate?.replaceAll(
        '{query}',
        Uri.encodeComponent(query),
      );

  SearchEngine copyWith({
    String? id,
    String? name,
    String? searchUrlTemplate,
    String? suggestionUrlTemplate,
    Map<String, String>? headers,
    bool? isDefault,
    bool? enabled,
    int? sortOrder,
    String? icon,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return SearchEngine(
      id: id ?? this.id,
      name: name ?? this.name,
      searchUrlTemplate: searchUrlTemplate ?? this.searchUrlTemplate,
      suggestionUrlTemplate: suggestionUrlTemplate ?? this.suggestionUrlTemplate,
      headers: headers ?? this.headers,
      isDefault: isDefault ?? this.isDefault,
      enabled: enabled ?? this.enabled,
      sortOrder: sortOrder ?? this.sortOrder,
      icon: icon ?? this.icon,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory SearchEngine.fromMap(Map<String, dynamic> map) {
    return SearchEngine(
      id: map['id'] as String,
      name: map['name'] as String? ?? '',
      searchUrlTemplate: map['search_url_template'] as String? ?? '',
      suggestionUrlTemplate: map['suggestion_url_template'] as String?,
      headers: _decodeHeaders(map['headers_json'] as String?),
      isDefault: (map['is_default'] as int?) == 1,
      enabled: (map['enabled'] as int?) != 0,
      sortOrder: (map['sort_order'] as int?) ?? 100,
      icon: map['icon'] as String? ?? 'search',
      createdAt: _parseDate(map['created_at']),
      updatedAt: _parseDate(map['updated_at']),
      deleted: (map['deleted'] as int?) == 1,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'name': name,
        'search_url_template': searchUrlTemplate,
        'suggestion_url_template': suggestionUrlTemplate,
        'headers_json': headers.isEmpty ? null : _encodeHeaders(headers),
        'is_default': isDefault ? 1 : 0,
        'enabled': enabled ? 1 : 0,
        'sort_order': sortOrder,
        'icon': icon,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };

  /// 内置默认引擎（仅首次初始化数据库时写入，之后完全由 SQLite 配置驱动）
  static List<SearchEngine> defaults() => [
        const SearchEngine(
          id: 'google',
          name: 'Google',
          searchUrlTemplate: 'https://www.google.com/search?q={query}',
          suggestionUrlTemplate:
              'https://suggestqueries.google.com/complete/search?client=firefox&q={query}',
          enabled: true,
          sortOrder: 1,
          icon: 'G',
        ),
        const SearchEngine(
          id: 'baidu',
          name: '百度',
          searchUrlTemplate: 'https://www.baidu.com/s?wd={query}',
          suggestionUrlTemplate: 'https://suggestion.baidu.com/su?wd={query}',
          isDefault: true,
          enabled: true,
          sortOrder: 2,
          icon: '百',
        ),
        const SearchEngine(
          id: 'bing',
          name: 'Bing',
          searchUrlTemplate: 'https://www.bing.com/search?q={query}',
          suggestionUrlTemplate: 'https://api.bing.com/osjson.aspx?query={query}',
          enabled: true,
          sortOrder: 3,
          icon: 'B',
        ),
        const SearchEngine(
          id: 'duckduckgo',
          name: 'DuckDuckGo',
          searchUrlTemplate: 'https://duckduckgo.com/?q={query}',
          suggestionUrlTemplate: 'https://duckduckgo.com/ac/?q={query}&type=list',
          enabled: true,
          sortOrder: 4,
          icon: 'D',
        ),
      ];
}

DateTime? _parseDate(Object? value) {
  if (value == null) return null;
  return DateTime.tryParse(value.toString());
}

Map<String, String> _decodeHeaders(Object? raw) {
  if (raw == null) return const {};
  try {
    final decoded = jsonDecode(raw.toString()) as Map<String, dynamic>;
    return decoded.map((k, v) => MapEntry(k, v.toString()));
  } catch (_) {
    return const {};
  }
}

String _encodeHeaders(Map<String, String> headers) => jsonEncode(headers);
