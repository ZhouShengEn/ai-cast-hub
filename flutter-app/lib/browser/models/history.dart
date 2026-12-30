/// 浏览历史记录
class BrowserHistoryItem {
  const BrowserHistoryItem({
    required this.id,
    required this.url,
    required this.title,
    this.favicon,
    required this.visitedAt,
    this.dwellMs = 0,
    this.referrer,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String url;
  final String title;
  final String? favicon;
  final DateTime visitedAt;
  final int dwellMs;
  final String? referrer;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  factory BrowserHistoryItem.fromMap(Map<String, dynamic> map) =>
      BrowserHistoryItem(
        id: map['id'] as String,
        url: map['url'] as String? ?? '',
        title: map['title'] as String? ?? '',
        favicon: map['favicon'] as String?,
        visitedAt: DateTime.tryParse(map['visited_at'] as String? ?? '') ??
            DateTime.fromMillisecondsSinceEpoch(0),
        dwellMs: (map['dwell_ms'] as int?) ?? 0,
        referrer: map['referrer'] as String?,
        createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
        updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
        deleted: (map['deleted'] as int?) == 1,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'url': url,
        'title': title,
        'favicon': favicon,
        'visited_at': visitedAt.toIso8601String(),
        'dwell_ms': dwellMs,
        'referrer': referrer,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

/// 搜索历史记录
class SearchHistoryItem {
  const SearchHistoryItem({
    required this.id,
    required this.keyword,
    required this.engineId,
    required this.searchedAt,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String keyword;
  final String engineId;
  final DateTime searchedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  factory SearchHistoryItem.fromMap(Map<String, dynamic> map) =>
      SearchHistoryItem(
        id: map['id'] as String,
        keyword: map['keyword'] as String? ?? '',
        engineId: map['engine_id'] as String? ?? '',
        searchedAt: DateTime.tryParse(map['searched_at'] as String? ?? '') ??
            DateTime.fromMillisecondsSinceEpoch(0),
        createdAt: DateTime.tryParse(map['created_at'] as String? ?? ''),
        updatedAt: DateTime.tryParse(map['updated_at'] as String? ?? ''),
        deleted: (map['deleted'] as int?) == 1,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'keyword': keyword,
        'engine_id': engineId,
        'searched_at': searchedAt.toIso8601String(),
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}
