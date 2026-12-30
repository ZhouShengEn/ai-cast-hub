import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/models/bookmark.dart';
import 'package:ai_cast_hub/browser/services/bookmark_import_export.dart';

void main() {
  group('BookmarkImportExport', () {
    test('Netscape HTML 导出与导入往返保留标签与地址', () {
      final bookmarks = [
        Bookmark(
          id: 'b1',
          title: 'Flutter & Dart',
          url: 'https://flutter.dev',
          summary: '官方文档',
          tagIds: ['tag:dev', 'tag:mobile'],
        ),
        Bookmark(id: 'b2', title: '百度', url: 'https://www.baidu.com'),
      ];
      final tags = [
        BrowserTag(id: 'tag:dev', name: '开发'),
        BrowserTag(id: 'tag:mobile', name: '移动'),
      ];
      final html = BookmarkImportExport.exportNetscapeHtml(bookmarks, tags);
      expect(html, contains('<!DOCTYPE NETSCAPE-Bookmark-file-1>'));
      expect(html, contains('Flutter &amp; Dart'));
      expect(html, contains('TAGS="开发,移动"'));

      final parsed = BookmarkImportExport.importNetscapeHtml(html);
      expect(parsed.bookmarks.length, 2);
      expect(parsed.bookmarks.first.title, 'Flutter & Dart');
      expect(parsed.bookmarks.first.url, 'https://flutter.dev');
      expect(parsed.tagNames, containsAll(['开发', '移动']));
    });

    test('JSON 备份导入忽略非法 URL', () {
      const json = '''
      [
        {"title": "GitHub", "url": "https://github.com", "tagIds": ["tag:dev"]},
        {"title": "Bad", "url": "javascript:alert(1)"}
      ]''';
      final parsed = BookmarkImportExport.importJson(json);
      expect(parsed.bookmarks.length, 1);
      expect(parsed.bookmarks.first.url, 'https://github.com');
    });
  });
}
