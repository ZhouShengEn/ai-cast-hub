import 'dart:convert';

/// 书签模型
class Bookmark {
  const Bookmark({
    required this.id,
    required this.title,
    required this.url,
    this.favicon,
    this.summary,
    this.cover,
    this.visitCount = 0,
    this.lastVisitedAt,
    this.pinned = false,
    this.tagIds = const [],
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String title;
  final String url;
  final String? favicon;
  final String? summary;
  final String? cover;
  final int visitCount;
  final DateTime? lastVisitedAt;
  final bool pinned;
  final List<String> tagIds;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  Bookmark copyWith({
    String? id,
    String? title,
    String? url,
    String? favicon,
    String? summary,
    String? cover,
    int? visitCount,
    DateTime? lastVisitedAt,
    bool? pinned,
    List<String>? tagIds,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return Bookmark(
      id: id ?? this.id,
      title: title ?? this.title,
      url: url ?? this.url,
      favicon: favicon ?? this.favicon,
      summary: summary ?? this.summary,
      cover: cover ?? this.cover,
      visitCount: visitCount ?? this.visitCount,
      lastVisitedAt: lastVisitedAt ?? this.lastVisitedAt,
      pinned: pinned ?? this.pinned,
      tagIds: tagIds ?? this.tagIds,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory Bookmark.fromMap(Map<String, dynamic> map, {List<String>? tagIds}) {
    return Bookmark(
      id: map['id'] as String,
      title: map['title'] as String? ?? '',
      url: map['url'] as String? ?? '',
      favicon: map['favicon'] as String?,
      summary: map['summary'] as String?,
      cover: map['cover'] as String?,
      visitCount: (map['visit_count'] as int?) ?? 0,
      lastVisitedAt: _parseDate(map['last_visited_at']),
      pinned: (map['pinned'] as int?) == 1,
      tagIds: tagIds ?? const [],
      createdAt: _parseDate(map['created_at']),
      updatedAt: _parseDate(map['updated_at']),
      deleted: (map['deleted'] as int?) == 1,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'title': title,
        'url': url,
        'favicon': favicon,
        'summary': summary,
        'cover': cover,
        'visit_count': visitCount,
        'last_visited_at': lastVisitedAt?.toIso8601String(),
        'pinned': pinned ? 1 : 0,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

/// 标签模型
class BrowserTag {
  const BrowserTag({
    required this.id,
    required this.name,
    this.color = '#2196F3',
    this.sortOrder = 0,
    this.createdAt,
    this.updatedAt,
    this.deleted = false,
  });

  final String id;
  final String name;
  final String color;
  final int sortOrder;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool deleted;

  BrowserTag copyWith({
    String? id,
    String? name,
    String? color,
    int? sortOrder,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? deleted,
  }) {
    return BrowserTag(
      id: id ?? this.id,
      name: name ?? this.name,
      color: color ?? this.color,
      sortOrder: sortOrder ?? this.sortOrder,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      deleted: deleted ?? this.deleted,
    );
  }

  factory BrowserTag.fromMap(Map<String, dynamic> map) => BrowserTag(
        id: map['id'] as String,
        name: map['name'] as String? ?? '',
        color: map['color'] as String? ?? '#2196F3',
        sortOrder: (map['sort_order'] as int?) ?? 0,
        createdAt: _parseDate(map['created_at']),
        updatedAt: _parseDate(map['updated_at']),
        deleted: (map['deleted'] as int?) == 1,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'name': name,
        'color': color,
        'sort_order': sortOrder,
        'created_at': (createdAt ?? DateTime.now()).toIso8601String(),
        'updated_at': (updatedAt ?? DateTime.now()).toIso8601String(),
        'deleted': deleted ? 1 : 0,
      };
}

DateTime? _parseDate(Object? value) {
  if (value == null) return null;
  return DateTime.tryParse(value.toString());
}

/// 常用网站默认配置（空库时初始化，用户可自行增删书签）
List<Bookmark> defaultFrequentSites() => [
      const Bookmark(id: 'site-google', title: 'Google', url: 'https://www.google.com'),
      const Bookmark(id: 'site-baidu', title: '百度', url: 'https://www.baidu.com'),
      const Bookmark(id: 'site-bilibili', title: '哔哩哔哩', url: 'https://www.bilibili.com'),
      const Bookmark(id: 'site-zhihu', title: '知乎', url: 'https://www.zhihu.com'),
      const Bookmark(id: 'site-github', title: 'GitHub', url: 'https://github.com'),
      const Bookmark(id: 'site-youtube', title: 'YouTube', url: 'https://www.youtube.com'),
    ];

/// 将书签列表编码为 JSON 备份
String encodeBookmarksJson(List<Bookmark> bookmarks) =>
    jsonEncode(bookmarks.map((b) => b.toMap()).toList());
