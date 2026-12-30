import 'dart:convert';

import 'package:html/parser.dart' as html_parser;
import 'package:uuid/uuid.dart';

import '../models/bookmark.dart';

/// 书签导入导出：优先标准 Netscape Bookmark HTML，同时支持 JSON 备份
class BookmarkImportExport {
  BookmarkImportExport._();

  static const _uuid = Uuid();

  static String exportNetscapeHtml(List<Bookmark> bookmarks, List<BrowserTag> tags) {
    final tagById = {for (final t in tags) t.id: t.name};
    final buf = StringBuffer()
      ..writeln('<!DOCTYPE NETSCAPE-Bookmark-file-1>')
      ..writeln('<!-- This is an automatically generated file. -->')
      ..writeln('<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">')
      ..writeln('<TITLE>Bookmarks</TITLE>')
      ..writeln('<H1>Bookmarks</H1>')
      ..writeln('<DL><p>');

    for (final b in bookmarks) {
      final addDate = (b.createdAt ?? DateTime.now()).millisecondsSinceEpoch ~/ 1000;
      final tagNames = b.tagIds
          .map((id) => tagById[id])
          .whereType<String>()
          .join(',');
      final title = _escape(b.title.isEmpty ? b.url : b.title);
      final url = _escape(b.url);
      buf.writeln(
        '    <DT><A HREF="$url" ADD_DATE="$addDate"'
        '${b.favicon != null ? ' ICON="${_escape(b.favicon!)}"' : ''}'
        '${tagNames.isNotEmpty ? ' TAGS="${_escape(tagNames)}"' : ''}'
        '>$title</A>',
      );
      if (b.summary != null && b.summary!.isNotEmpty) {
        buf.writeln('        <DD>${_escape(b.summary!)}');
      }
    }
    buf.writeln('</DL><p>');
    return buf.toString();
  }

  /// 解析 Netscape Bookmark HTML，返回书签与其中出现的标签名
  static BookmarkImportResult importNetscapeHtml(String content) {
    final document = html_parser.parse(content);
    final bookmarks = <Bookmark>[];
    final tagNames = <String>{};
    final now = DateTime.now();
    final anchors = document.querySelectorAll('a[href]');
    for (final a in anchors) {
      final href = a.attributes['href']?.trim() ?? '';
      if (!href.startsWith('http://') && !href.startsWith('https://')) continue;
      final title = a.text.trim().isEmpty ? href : a.text.trim();
      final addDateSec = int.tryParse(a.attributes['add_date'] ?? '');
      final createdAt = addDateSec != null
          ? DateTime.fromMillisecondsSinceEpoch(addDateSec * 1000)
          : now;
      final rawTags = a.attributes['tags'] ?? '';
      final tags = rawTags
          .split(',')
          .map((s) => s.trim())
          .where((s) => s.isNotEmpty)
          .toList();
      tagNames.addAll(tags);
      final tagIds = tags.map((name) => 'tag:${name.toLowerCase()}').toList();
      bookmarks.add(Bookmark(
        id: _uuid.v4(),
        title: title,
        url: href,
        favicon: a.attributes['icon'],
        tagIds: tagIds,
        createdAt: createdAt,
        updatedAt: now,
      ));
    }
    return BookmarkImportResult(
      bookmarks: bookmarks,
      tagNames: tagNames.toList(),
    );
  }

  /// 解析 JSON 备份（兼容导出的书签对象数组或 {bookmarks: [...]} 结构）
  static BookmarkImportResult importJson(String content) {
    final decoded = jsonDecode(content);
    final list = decoded is List
        ? decoded
        : decoded is Map && decoded['bookmarks'] is List
            ? decoded['bookmarks'] as List
            : const [];
    final now = DateTime.now();
    final bookmarks = <Bookmark>[];
    final tagNames = <String>{};
    for (final item in list) {
      if (item is! Map<String, dynamic>) continue;
      final url = (item['url'] as String? ?? '').trim();
      if (!url.startsWith('http://') && !url.startsWith('https://')) continue;
      final rawTagIds = item['tagIds'];
      List<String> tagIds = const [];
      if (rawTagIds is List) {
        tagIds = rawTagIds.map((e) => e.toString()).toList();
        tagNames.addAll(tagIds);
      }
      bookmarks.add(Bookmark(
        id: _uuid.v4(),
        title: item['title'] as String? ?? url,
        url: url,
        favicon: item['favicon'] as String?,
        summary: item['summary'] as String?,
        cover: item['cover'] as String?,
        pinned: (item['pinned'] as bool?) ?? false,
        tagIds: tagIds,
        createdAt: DateTime.tryParse(item['created_at'] as String? ?? '') ?? now,
        updatedAt: now,
      ));
    }
    return BookmarkImportResult(bookmarks: bookmarks, tagNames: tagNames.toList());
  }

  static String _escape(String text) => text
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
}

class BookmarkImportResult {
  const BookmarkImportResult({
    required this.bookmarks,
    required this.tagNames,
  });

  final List<Bookmark> bookmarks;
  final List<String> tagNames;
}
