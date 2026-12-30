import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/services/url_parser.dart';

void main() {
  group('BrowserUrlParser', () {
    test('关键词走搜索分支', () {
      final result = BrowserUrlParser.parse('Flutter WebView 教程');
      expect(result.type, BrowserInputType.search);
      expect(result.keyword, 'Flutter WebView 教程');
    });

    test('带协议网址直接访问', () {
      final result = BrowserUrlParser.parse('https://www.google.com/search?q=dart');
      expect(result.type, BrowserInputType.url);
      expect(result.url, 'https://www.google.com/search?q=dart');
    });

    test('不带协议网址自动补全 https://', () {
      final result = BrowserUrlParser.parse('example.com/path');
      expect(result.type, BrowserInputType.url);
      expect(result.url, 'https://example.com/path');
      expect(BrowserUrlParser.looksLikeUrl('example.com'), isTrue);
    });

    test('localhost 与 IP 地址识别为网址', () {
      expect(BrowserUrlParser.parse('localhost:8080').type, BrowserInputType.url);
      expect(BrowserUrlParser.parse('192.168.1.10:3000').type, BrowserInputType.url);
    });

    test('无效网址与危险协议回退为搜索词', () {
      expect(BrowserUrlParser.parse('ht!tp://bad').type, BrowserInputType.search);
      expect(BrowserUrlParser.parse('javascript:alert(1)').type, BrowserInputType.search);
      expect(BrowserUrlParser.parse('data:text/html,<script>').type, BrowserInputType.search);
    });

    test('空输入', () {
      expect(BrowserUrlParser.parse('   ').type, BrowserInputType.empty);
    });

    test('日志脱敏隐藏 Token、密码与敏感请求头', () {
      final url = BrowserUrlParser.sanitizeUrlForLog(
        'https://video.example.com/play.m3u8?token=SECRET123&title=Hello&api_key=ABC',
      );
      expect(url, isNot(contains('SECRET123')));
      expect(url, isNot(contains('ABC')));
      expect(url, contains('title=Hello'));

      final headers = BrowserUrlParser.sanitizeHeadersForLog({
        'Cookie': 'session=secret',
        'Authorization': 'Bearer xyz',
        'Referer': 'https://example.com',
      });
      expect(headers['Cookie'], '***');
      expect(headers['Authorization'], '***');
      expect(headers['Referer'], 'https://example.com');
    });

    test('媒体格式与文件名推导', () {
      expect(BrowserUrlParser.inferMediaFormat('https://a.com/v.m3u8?x=1'), 'm3u8');
      expect(BrowserUrlParser.isMediaUrl('https://a.com/v.mp4'), isTrue);
      expect(BrowserUrlParser.isMediaUrl('https://a.com/index.html'), isFalse);
      expect(BrowserUrlParser.fileNameFromUrl('https://a.com/media/movie.mp4?token=1'), 'movie.mp4');
      expect(BrowserUrlParser.displayHost('https://www.bilibili.com/video'), 'bilibili.com');
    });

    test('根据 Content-Type 推断媒体格式', () {
      expect(BrowserUrlParser.inferFormatFromContentType('video/mp4'), 'mp4');
      expect(BrowserUrlParser.inferFormatFromContentType('application/vnd.apple.mpegurl'), 'm3u8');
      expect(BrowserUrlParser.inferFormatFromContentType('video/webm; codecs=vp9'), 'webm');
      expect(BrowserUrlParser.inferFormatFromContentType('text/html'), isNull);
      expect(BrowserUrlParser.isVideoContentType('video/mp4 1080p'), isTrue);
      expect(BrowserUrlParser.isMediaUrl('https://cdn.example.com/play?id=1&format=mp4'), isTrue);
    });
  });
}
