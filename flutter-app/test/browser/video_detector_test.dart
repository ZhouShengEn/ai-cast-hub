import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/models/video.dart';
import 'package:ai_cast_hub/browser/services/video_detector.dart';

void main() {
  const pageUrl = 'https://example.com/watch/123';

  group('VideoDetector DOM 扫描', () {
    test('识别 video/source/data-src 与 M3U8/MP4，补全相对地址并去重', () {
      const html = '''
      <html><head><title>测试页面</title>
        <meta property="og:title" content="示例视频">
        <meta property="og:image" content="/cover.jpg">
      </head><body>
        <video poster="/poster.png"><source src="/media/a.mp4" type="video/mp4"></video>
        <div data-src="/media/b.m3u8"></div>
        <a href="https://cdn.example.com/a.mp4">重复地址</a>
        <a href="https://cdn.example.com/a.mp4">再来一次</a>
        <img src="https://ads.example.com/track.gif">
        <script>var u="https://cdn.example.com/c.webm";</script>
      </body></html>''';
      final videos = VideoDetector.detectFromHtml(html, pageUrl, pageTitle: '示例视频');
      final urls = videos.map((v) => v.url).toList();

      expect(urls, contains('https://example.com/media/a.mp4'));
      expect(urls, contains('https://example.com/media/b.m3u8'));
      expect(urls, contains('https://cdn.example.com/c.webm'));
      expect(urls, contains('https://cdn.example.com/a.mp4'));
      expect(urls.length, 4, reason: '同一 mp4 应去重，广告 gif 应过滤');
      expect(videos.firstWhere((v) => v.url.endsWith('b.m3u8')).format, 'm3u8');
    });

    test('解析 DOM 注入回传结果并过滤噪声', () {
      const payload = '''
      {
        "url": "https://example.com/watch/123",
        "title": "测试页",
        "videos": [
          {"url": "https://cdn.example.com/v.mp4", "title": "正片", "format": "mp4", "duration": 120000},
          {"url": "https://cdn.example.com/v.mp4", "title": "重复", "format": "mp4"},
          {"url": "https://google-analytics.com/collect.mp4", "title": "统计", "format": "mp4"}
        ]
      }''';
      final result = VideoDetector.parseDomPayload(payload);
      expect(result.videos.length, 1);
      expect(result.videos.first.title, '正片');
      expect(result.videos.first.durationMs, 120000);
    });

    test('JS 注入脚本包含 DOM 扫描、JSON-LD 与网络监听钩子', () {
      expect(VideoDetector.domScanScript, contains('MutationObserver'));
      expect(VideoDetector.domScanScript, contains('BrowserVideoChannel'));
      expect(VideoDetector.domScanScript, contains('data-play-url'));
      expect(VideoDetector.domScanScript, contains('application/ld+json'));
      expect(VideoDetector.domScanScript, contains('contentDocument'));
      expect(VideoDetector.networkMonitorScript, contains('BrowserNetworkChannel'));
      expect(VideoDetector.networkMonitorScript, contains('content-type'));
    });

    test('JSON-LD VideoObject 中的 contentUrl 可被识别', () {
      const html = '''
      <html><body><script type="application/ld+json">
      {"@type":"VideoObject","name":"纪录片","contentUrl":"https://cdn.example.com/play?id=9",
       "duration":"PT2M10S","thumbnailUrl":"https://cdn.example.com/cover.jpg"}
      </script></body></html>''';
      final videos = VideoDetector.detectFromHtml(html, pageUrl);
      expect(videos, hasLength(1));
      expect(videos.single.url, 'https://cdn.example.com/play?id=9');
    });

    test('噪声过滤不误伤合法 CDN 路径中的 logo/banner 字样', () {
      final videos = VideoDetector.filterAndDedupe([
        const DetectedVideo(
          id: 'ok',
          url: 'https://cdn.example.com/videos/logo-intro.mp4',
          pageUrl: pageUrl,
          format: 'mp4',
        ),
        const DetectedVideo(
          id: 'ts',
          url: 'https://cdn.example.com/hls/seg_01.ts',
          pageUrl: pageUrl,
          format: 'ts',
        ),
        const DetectedVideo(
          id: 'ad',
          url: 'https://google-analytics.com/collect.mp4',
          pageUrl: pageUrl,
          format: 'mp4',
        ),
      ]);
      expect(videos, hasLength(1));
      expect(videos.single.url, contains('logo-intro.mp4'));
    });

    test('网络监听可将无扩展名但 MIME 为视频的资源转成可播条目，并排除分片', () {
      const payload = '''
      {
        "url": "https://example.com/watch/123",
        "records": [
          {"url": "https://cdn.example.com/play?id=9527", "contentType": "video/mp4", "statusCode": "206", "contentLength": "1048576"},
          {"url": "https://cdn.example.com/hls/seg0.ts", "contentType": "video/mp2t"},
          {"url": "https://analytics.example.com/pixel.mp4", "contentType": "video/mp4"}
        ]
      }''';
      // 统计像素伪装的 mp4 应被噪声过滤
      final records = VideoDetector.parseNetworkPayload(payload);
      expect(records, hasLength(2));
      final videos = VideoDetector.videosFromNetworkRecords(
        records,
        pageUrl: pageUrl,
        pageTitle: '示例',
      );
      expect(videos, hasLength(1));
      expect(videos.single.url, 'https://cdn.example.com/play?id=9527');
      expect(videos.single.format, 'mp4');
      expect(videos.single.source, 'network');
      expect(records.first.statusCode, 206);
      expect(records.first.contentLength, 1048576);
    });

    test('网络监听记录可合并到视频列表', () {
      final videos = VideoDetector.filterAndDedupe([
        const DetectedVideo(id: '1', url: 'https://cdn.example.com/v.mp4', pageUrl: pageUrl),
      ]);
      final records = [
        const MediaNetworkRecord(
          url: 'https://cdn.example.com/v.mp4',
          statusCode: 200,
          contentType: 'video/mp4 1080p',
        ),
      ];
      final merged = VideoDetector.mergeNetworkRecords(videos, records);
      expect(merged.single.source, 'network');
      expect(merged.single.quality, '1080p');
    });
  });
}
