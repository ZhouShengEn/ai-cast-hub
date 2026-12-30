import '../models/video.dart';

/// M3U8 播放列表解析结果
class M3u8Playlist {
  const M3u8Playlist({
    required this.isMaster,
    required this.variants,
    this.segments = const [],
    this.initSegmentUrl,
    this.audioTracks = const [],
    this.subtitleTracks = const [],
    this.targetDurationSec,
    this.isVod = false,
    this.encryptionMethod,
    this.estimatedDurationSec,
  });

  final bool isMaster;
  final List<VideoVariant> variants;
  final List<String> segments;
  final String? initSegmentUrl;
  final List<VideoVariant> audioTracks;
  final List<VideoVariant> subtitleTracks;
  final double? targetDurationSec;
  final bool isVod;
  final String? encryptionMethod;
  final double? estimatedDurationSec;

  bool get isEncrypted =>
      encryptionMethod != null && encryptionMethod!.toUpperCase() != 'NONE';
}

/// 轻量 M3U8 解析器
///
/// 用于清晰度切换、码率/音轨/字幕轨道提取与分片下载。
/// 对 DRM / 加密流只做识别与提示，不尝试绕过任何版权保护。
class M3u8Parser {
  M3u8Parser._();

  static M3u8Playlist parse(String content, {required String baseUrl}) {
    final lines = content
        .split(RegExp(r'\r?\n'))
        .map((l) => l.trim())
        .where((l) => l.isNotEmpty)
        .toList();
    if (lines.isEmpty || !lines.first.startsWith('#EXTM3U')) {
      return const M3u8Playlist(isMaster: false, variants: []);
    }

    final variants = <VideoVariant>[];
    final audioTracks = <VideoVariant>[];
    final subtitleTracks = <VideoVariant>[];
    final segments = <String>[];
    String? initSegmentUrl;
    double? targetDuration;
    String? encryptionMethod;
    double? totalDuration;
    var isVod = false;
    String? pendingStreamInfo;
    double? pendingSegmentDuration;

    for (final line in lines) {
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        pendingStreamInfo = line.substring('#EXT-X-STREAM-INF:'.length);
      } else if (line.startsWith('#EXT-X-MEDIA:')) {
        final attrs = _parseAttributes(line.substring('#EXT-X-MEDIA:'.length));
        final type = attrs['TYPE']?.toUpperCase();
        final uri = _resolve(attrs['URI'], baseUrl);
        if (uri == null) continue;
        final track = VideoVariant(
          url: uri,
          quality: attrs['NAME'],
          audioTrack: attrs['LANGUAGE'],
          subtitleUrl: type == 'SUBTITLES' ? uri : null,
        );
        if (type == 'AUDIO') {
          audioTracks.add(track);
        } else if (type == 'SUBTITLES') {
          subtitleTracks.add(track);
        }
      } else if (line.startsWith('#EXT-X-MAP:')) {
        final attrs = _parseAttributes(line.substring('#EXT-X-MAP:'.length));
        initSegmentUrl = _resolve(attrs['URI'], baseUrl);
      } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
        targetDuration =
            double.tryParse(line.substring('#EXT-X-TARGETDURATION:'.length).trim());
      } else if (line.startsWith('#EXT-X-KEY:')) {
        final attrs = _parseAttributes(line.substring('#EXT-X-KEY:'.length));
        encryptionMethod = attrs['METHOD'];
      } else if (line.startsWith('#EXT-X-ENDLIST')) {
        isVod = true;
      } else if (line.startsWith('#EXTINF:')) {
        pendingSegmentDuration =
            double.tryParse(line.substring('#EXTINF:'.length).split(',').first.trim());
      } else if (!line.startsWith('#')) {
        final url = _resolve(line, baseUrl);
        if (url == null) continue;
        if (pendingStreamInfo != null) {
          final attrs = _parseAttributes(pendingStreamInfo);
          final bandwidth = int.tryParse(attrs['BANDWIDTH'] ?? '');
          final resolution = attrs['RESOLUTION'];
          final quality = _qualityFromResolution(resolution) ??
              _qualityFromBandwidth(bandwidth);
          variants.add(VideoVariant(
            url: url,
            quality: quality,
            bandwidth: bandwidth,
            format: 'm3u8',
            audioTrack: attrs['AUDIO'],
            subtitleUrl: attrs['SUBTITLES'],
          ));
          pendingStreamInfo = null;
        } else {
          segments.add(url);
          if (pendingSegmentDuration != null) {
            totalDuration = (totalDuration ?? 0) + pendingSegmentDuration;
            pendingSegmentDuration = null;
          }
        }
      }
    }

    // 已加密资源不做下载/绕过，仅标记
    return M3u8Playlist(
      isMaster: variants.isNotEmpty,
      variants: variants,
      segments: segments,
      initSegmentUrl: initSegmentUrl,
      audioTracks: audioTracks,
      subtitleTracks: subtitleTracks,
      targetDurationSec: targetDuration,
      isVod: isVod,
      encryptionMethod: encryptionMethod,
      estimatedDurationSec: totalDuration,
    );
  }

  static Map<String, String> _parseAttributes(String raw) {
    final attrs = <String, String>{};
    // 支持带引号与不含引号的 KEY=VALUE 对，兼容引号内逗号
    final regex = RegExp(r'([A-Z0-9-]+)=("[^"]*"|[^,]*)');
    for (final m in regex.allMatches(raw)) {
      var value = m.group(2) ?? '';
      if (value.startsWith('"') && value.endsWith('"')) {
        value = value.substring(1, value.length - 1);
      }
      attrs[m.group(1)!] = value.trim();
    }
    return attrs;
  }

  static String? _resolve(String? ref, String baseUrl) {
    if (ref == null || ref.trim().isEmpty) return null;
    final uri = Uri.tryParse(ref.trim());
    if (uri == null) return null;
    if (uri.hasScheme && {'http', 'https'}.contains(uri.scheme.toLowerCase())) {
      return uri.toString();
    }
    final base = Uri.tryParse(baseUrl);
    return base?.resolveUri(uri).toString();
  }

  static String? _qualityFromResolution(String? resolution) {
    if (resolution == null) return null;
    final m = RegExp(r'(\d{3,4})x(\d{3,4})').firstMatch(resolution);
    if (m == null) return null;
    final height = int.tryParse(m.group(2)!) ?? 0;
    return height > 0 ? '${height}p' : null;
  }

  static String? _qualityFromBandwidth(int? bandwidth) {
    if (bandwidth == null) return null;
    if (bandwidth >= 8000000) return '2160p';
    if (bandwidth >= 4500000) return '1080p';
    if (bandwidth >= 2500000) return '720p';
    if (bandwidth >= 1200000) return '480p';
    return '360p';
  }
}
