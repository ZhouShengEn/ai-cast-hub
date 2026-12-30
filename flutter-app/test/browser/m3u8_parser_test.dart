import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/services/m3u8_parser.dart';

void main() {
  group('M3u8Parser', () {
    test('解析主播放列表的清晰度、码率、音轨与字幕', () {
      const master = '''
#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="中文",LANGUAGE="zh",URI="audio/zh.m3a8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="中文字幕",LANGUAGE="zh",URI="sub/zh.vtt"
#EXT-X-STREAM-INF:BANDWIDTH=4800000,RESOLUTION=1920x1080,AUDIO="audio",SUBTITLES="subs"
video/1080p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=1280x720
video/720p/index.m3u8
''';
      final playlist = M3u8Parser.parse(master, baseUrl: 'https://cdn.example.com/live/master.m3u8');
      expect(playlist.isMaster, isTrue);
      expect(playlist.variants.length, 2);
      expect(playlist.variants.first.quality, '1080p');
      expect(playlist.variants.first.bandwidth, 4800000);
      expect(playlist.variants.first.url, 'https://cdn.example.com/live/video/1080p/index.m3u8');
      expect(playlist.variants.last.quality, '720p');
      expect(playlist.audioTracks.single.url, 'https://cdn.example.com/live/audio/zh.m3a8');
      expect(playlist.subtitleTracks.single.url, 'https://cdn.example.com/live/sub/zh.vtt');
    });

    test('解析分片播放列表并识别加密与 VOD', () {
      const media = '''
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXT-X-MAP:URI="init.mp4"
#EXTINF:9.5,
seg0.ts
#EXTINF:10.0,
seg1.ts
#EXT-X-ENDLIST
''';
      final playlist = M3u8Parser.parse(media, baseUrl: 'https://cdn.example.com/v/index.m3u8');
      expect(playlist.isMaster, isFalse);
      expect(playlist.isVod, isTrue);
      expect(playlist.segments, [
        'https://cdn.example.com/v/seg0.ts',
        'https://cdn.example.com/v/seg1.ts',
      ]);
      expect(playlist.initSegmentUrl, 'https://cdn.example.com/v/init.mp4');
      expect(playlist.estimatedDurationSec, 19.5);
      expect(playlist.isEncrypted, isFalse);
    });

    test('识别加密流，不尝试绕过 DRM', () {
      const encrypted = '''
#EXTM3U
#EXT-X-KEY:METHOD=AES-128,URI="key.bin"
#EXTINF:6,
seg0.ts
#EXT-X-ENDLIST
''';
      final playlist = M3u8Parser.parse(encrypted, baseUrl: 'https://cdn.example.com/v/m.m3u8');
      expect(playlist.isEncrypted, isTrue);
      expect(playlist.encryptionMethod, 'AES-128');
    });
  });
}
