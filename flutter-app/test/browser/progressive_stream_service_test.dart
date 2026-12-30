import 'dart:io';
import 'dart:typed_data' show BytesBuilder, Uint8List;

import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/models/download.dart';
import 'package:ai_cast_hub/browser/services/progressive_stream_service.dart';

void main() {
  group('ProgressiveStreamService Range 解析', () {
    test('支持起止、开区间与后缀 Range', () {
      expect(
        ProgressiveStreamService.parseRange('bytes=0-1023', 2048, 4096),
        (start: 0, end: 1023),
      );
      expect(
        ProgressiveStreamService.parseRange('bytes=1024-', 2048, 4096),
        (start: 1024, end: null),
      );
      expect(
        ProgressiveStreamService.parseRange('bytes=-500', 2048, 4096),
        (start: 3596, end: 4095),
      );
      expect(ProgressiveStreamService.parseRange(null, 2048, 4096), isNull);
      expect(ProgressiveStreamService.parseRange('items=0-1', 2048, 4096), isNull);
    });
  });

  group('ProgressiveStreamService 本地代理', () {
    test('请求尚未下载完成的字节范围时等待渐进下载并返回 206', () async {
      final payload = Uint8List.fromList(List<int>.generate(4096, (i) => i % 251));
      final remote = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      remote.listen((req) async {
        if (req.method == 'HEAD') {
          req.response.statusCode = 200;
          req.response.headers
            ..add('Accept-Ranges', 'bytes')
            ..contentLength = payload.length;
          await req.response.close();
          return;
        }
        final range = req.headers.value('range');
        var start = 0;
        var end = payload.length - 1;
        if (range != null && range.startsWith('bytes=')) {
          final parts = range.substring(6).split('-');
          start = int.parse(parts[0]);
          if (parts[1].isNotEmpty) end = int.parse(parts[1]);
          req.response.statusCode = 206;
          req.response.headers.add(
            'Content-Range',
            'bytes $start-$end/${payload.length}',
          );
        } else {
          req.response.statusCode = 200;
        }
        req.response.headers
          ..contentType = ContentType('video', 'mp4')
          ..add('Accept-Ranges', 'bytes')
          ..contentLength = end - start + 1;
        // 分两批推送，模拟渐进式网络下载
        final mid = start + ((end - start) ~/ 2);
        req.response.add(payload.sublist(start, mid + 1));
        await req.response.flush();
        await Future<void>.delayed(const Duration(milliseconds: 60));
        req.response.add(payload.sublist(mid + 1, end + 1));
        await req.response.close();
      });

      final dir = Directory.systemTemp.createTempSync('ai_cast_progressive_');
      final service = ProgressiveStreamService();
      final progressEvents = <DownloadTask>[];
      service.onUpdate = (task) => progressEvents.add(task);
      final client = HttpClient();
      try {
        final task = DownloadTask(
          id: 'test_task',
          url: 'http://127.0.0.1:${remote.port}/video.mp4',
          fileName: 'sample.mp4',
          format: 'mp4',
        );
        final playback = await service.start(
          task: task,
          dir: dir.path,
        );
        expect(playback.proxyUrl.host, '127.0.0.1');

        // 请求尾部范围，代理需等待下载推进到末尾后返回
        final req = await client.getUrl(playback.proxyUrl);
        req.headers.add('Range', 'bytes=3000-4095');
        final resp = await req.close();
        expect(resp.statusCode, 206);
        expect(resp.headers.value('content-range'), 'bytes 3000-4095/4096');
        final builder = BytesBuilder();
        await for (final chunk in resp) {
          builder.add(chunk);
        }
        final bytes = builder.takeBytes();
        expect(bytes.length, 1096);
        expect(bytes[0], payload[3000]);
        expect(bytes.last, payload[4095]);

        // 等到下载完成并落盘为最终 MP4
        final deadline = DateTime.now().add(const Duration(seconds: 5));
        while (!service.sessionFor('test_task')!.completed &&
            DateTime.now().isBefore(deadline)) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
        }
        expect(service.sessionFor('test_task')!.completed, isTrue);
        expect(File('${dir.path}/sample.mp4').existsSync(), isTrue);
        expect(
          File('${dir.path}/sample.mp4').readAsBytesSync(),
          equals(payload),
        );
        expect(
          progressEvents.any((t) => t.status == DownloadStatus.completed),
          isTrue,
        );
      } finally {
        client.close();
        await service.cancel('test_task');
        service.dispose();
        await remote.close(force: true);
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      }
    });
  });
}
