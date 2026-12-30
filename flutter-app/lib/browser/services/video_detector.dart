import 'dart:convert';

import '../models/video.dart';
import 'url_parser.dart';

/// 视频自动识别：第一阶段 JS 注入 + DOM/JSON-LD 扫描，第二阶段网络资源监听
///
/// 识别逻辑异步防抖执行，不阻塞页面渲染；所有结果在 Dart 侧去重、过滤并补全元信息。
/// 覆盖常见直链（MP4/M3U8/WebM 等）、DOM 属性、meta/JSON-LD、同源 iframe、
/// fetch/XHR/Performance 网络请求（含无扩展名但 Content-Type 为 video/* 的资源）。
/// DRM、跨域 iframe 内部资源与强混淆签名站点受浏览器沙箱限制，无法可靠识别。
class VideoDetector {
  VideoDetector._();

  /// 注入到页面的 DOM / JSON-LD 扫描脚本（通过 JavaScriptChannel 回传）
  static const String domScanScript = r'''
(function () {
  if (window.__aiCastVideoScanReady) {
    if (window.__aiCastVideoRescan) window.__aiCastVideoRescan();
    return;
  }
  window.__aiCastVideoScanReady = true;
  var CHANNEL = 'BrowserVideoChannel';
  var MEDIA_EXT = /\.(mp4|m4v|webm|mov|mkv|ogv|m3u8|flv|ts|m4s)(\?|#|$)/i;
  var STRONG_PATH = /\/playurl|videoplayback|mime=video|format=(mp4|m3u8|webm)/i;
  var BAD = /(google-analytics|googletagmanager|doubleclick|googlesyndication|facebook\.net|\/ads\/|\/advert\/|advertisement|\/analytics\/|analytics\.|\/tracking\/|favicon\.ico|pixel\.gif|pixel\.mp4|1x1\.gif|\.(gif|html?|php|aspx?|jsp|shtml|xhtml|json|xml|css|js|png|jpe?g|webp|svg|ico|woff2?)(\?|#|$))/i;
  var ATTRS = [
    'src', 'data-src', 'data-url', 'data-video', 'data-video-url', 'data-play-url',
    'data-playurl', 'data-mp4', 'data-mp4-url', 'data-m3u8', 'data-m3u8-url',
    'data-media', 'data-source', 'data-file', 'data-href', 'data-original',
    'poster'
  ];
  var lastSignature = '';
  var timer = null;

  function resolve(u) {
    if (!u || typeof u !== 'string') return null;
    u = u.trim();
    if (u.startsWith('blob:') || u.startsWith('data:') || u.startsWith('javascript:')) return null;
    try {
      var url = new URL(u, location.href).href;
      return /^https?:\/\//i.test(url) ? url : null;
    } catch (e) { return null; }
  }

  function meta(name) {
    var el = document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]');
    return el ? el.getAttribute('content') : null;
  }

  function isMedia(url) {
    // 扩展名只认路径部分，避免 ?next=/foo.mp4 之类的网页链接被误判为视频
    var pathname = url;
    try { pathname = new URL(url).pathname; } catch (e) {}
    return MEDIA_EXT.test(pathname) || STRONG_PATH.test(url);
  }

  function durationToMs(raw) {
    if (raw == null) return null;
    if (typeof raw === 'number' && isFinite(raw)) return raw > 1000 ? Math.round(raw) : Math.round(raw * 1000);
    if (typeof raw !== 'string') return null;
    var m = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (!m) return null;
    var ms = (parseInt(m[1] || '0', 10) * 3600 + parseInt(m[2] || '0', 10) * 60 + parseFloat(m[3] || '0')) * 1000;
    return ms > 0 ? Math.round(ms) : null;
  }

  function collect() {
    var map = {};
    var ogTitle = meta('og:title') || document.title || '';
    var ogImage = meta('og:image') || meta('twitter:image') || '';

    function add(raw, extra) {
      var url = resolve(raw);
      if (!url || !isMedia(url) || BAD.test(url)) return;
      var item = map[url];
      if (!item) {
        item = map[url] = {
          url: url,
          title: (extra && extra.title) || '',
          cover: (extra && extra.cover) || '',
          duration: (extra && extra.duration != null) ? extra.duration : null,
          source: (extra && extra.source) || 'dom'
        };
      } else {
        if (extra) {
          if (extra.title && !item.title) item.title = extra.title;
          if (extra.cover && !item.cover) item.cover = extra.cover;
          if (extra.duration != null && item.duration == null) item.duration = extra.duration;
        }
      }
    }

    function scanRoot(root, sourceHint) {
      if (!root || !root.querySelectorAll) return;
      var tags = root.querySelectorAll('video, source, iframe, embed, object, a, meta, div, script');
      for (var i = 0; i < tags.length; i++) {
        var el = tags[i];
        var tag = el.tagName.toLowerCase();
        if (tag === 'meta') {
          var prop = (el.getAttribute('property') || el.getAttribute('name') || '').toLowerCase();
          var content = el.getAttribute('content');
          if (content && /^(og:video|twitter:player(?:_stream)?|itemprop=contenturl)$/i.test(prop)) {
            add(content, { title: ogTitle, cover: ogImage, source: 'og' });
          }
          continue;
        }
        var dur = null;
        var poster = el.getAttribute('poster') || el.getAttribute('data-poster');
        if (tag === 'video') {
          try { if (isFinite(el.duration) && el.duration > 0) dur = Math.round(el.duration * 1000); } catch (e) {}
        }
        for (var j = 0; j < ATTRS.length; j++) {
          var key = ATTRS[j];
          var val = el.getAttribute(key);
          if (!val) continue;
          if (key === 'poster' || key === 'data-poster') continue;
          add(val, {
            title: el.getAttribute('title') || (tag === 'video' ? ogTitle : ''),
            cover: poster ? resolve(poster) : '',
            duration: dur,
            source: sourceHint || tag
          });
        }
        if (tag === 'object' || tag === 'embed') {
          add(el.getAttribute('data'), { source: tag });
        }
        // 同源 iframe 可读取内部文档，跨域访问将被浏览器安全策略拦截
        if (tag === 'iframe') {
          try {
            var inner = el.contentDocument;
            if (inner) scanRoot(inner, 'iframe');
          } catch (e) {}
        }
      }
    }

    scanRoot(document, null);

    // JSON-LD VideoObject：结构化数据常包含contentUrl与缩略图
    var ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
    function walkLd(node) {
      if (!node) return;
      if (Array.isArray(node)) { for (var n = 0; n < node.length; n++) walkLd(node[n]); return; }
      if (typeof node !== 'object') return;
      var type = node['@type'];
      var isVideo = type === 'VideoObject' ||
        (Array.isArray(type) && type.indexOf('VideoObject') !== -1);
      if (isVideo) {
        var cover = node.thumbnailUrl;
        if (typeof cover === 'object' && cover.url) cover = cover.url;
        var extra = {
          title: node.name || ogTitle,
          cover: resolve(cover) || ogImage,
          duration: durationToMs(node.duration),
          source: 'jsonld'
        };
        add(node.contentUrl, extra);
        add(node.embedUrl, extra);
      }
      for (var k in node) {
        if (Object.prototype.hasOwnProperty.call(node, k)) walkLd(node[k]);
      }
    }
    for (var l = 0; l < ldScripts.length; l++) {
      try { walkLd(JSON.parse(ldScripts[l].textContent || '{}')); } catch (e) {}
    }

    // 扫描 HTML 文本中的媒体地址（含内联脚本与延迟加载配置）
    var html = document.documentElement ? document.documentElement.outerHTML : '';
    var matches = html.match(/https?:\/\/[^\s"'<>\\]+/g) || [];
    for (var k = 0; k < matches.length; k++) {
      var cleaned = matches[k].replace(/[;,\]\}]+$/, '');
      if (MEDIA_EXT.test(cleaned)) add(cleaned, { source: 'html' });
    }

    var ogVideo = meta('og:video') || meta('og:video:url') ||
      meta('og:video:secure_url') || meta('twitter:player:stream');
    if (ogVideo) add(ogVideo, { title: ogTitle, cover: ogImage, source: 'og' });

    var list = [];
    for (var key in map) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
      var item = map[key];
      list.push({
        url: item.url,
        title: item.title || ogTitle || '',
        cover: item.cover || ogImage || '',
        duration: item.duration || null,
        format: (item.url.match(/\.(mp4|m4v|webm|mov|mkv|ogv|m3u8|flv|ts|m4s)(\?|#|$)/i) || [])[1] || '',
        source: item.source || 'dom'
      });
    }
    var hasMse = typeof window.MediaSource !== 'undefined' ||
      /blob:/i.test((document.querySelector('video') || {}).currentSrc || '');
    return { url: location.href, title: document.title || '', videos: list, hasMse: hasMse };
  }

  function post() {
    try {
      if (!window[CHANNEL]) return;
      var payload = collect();
      var signature = payload.url + '|' + payload.videos.length + '|' +
        (payload.videos.length ? payload.videos[payload.videos.length - 1].url : '');
      if (signature !== lastSignature || payload.videos.length > 0) {
        lastSignature = signature;
        window[CHANNEL].postMessage(JSON.stringify(payload));
      }
    } catch (e) {}
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(post, 300);
  }

  window.__aiCastVideoRescan = schedule;
  schedule();
  if (window.MutationObserver) {
    var observer = new MutationObserver(schedule);
    observer.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-src', 'data-url', 'data-video', 'data-video-url',
        'data-play-url', 'data-playurl', 'data-mp4', 'data-m3u8', 'data-href', 'poster']
    });
  }
  window.addEventListener('popstate', schedule);
  setTimeout(post, 1500);
})();
''';

  /// 第二阶段：网络媒体请求监听（Performance API + fetch/XHR 钩子）
  ///
  /// 同时依据 URL 特征与 Content-Type 捕获视频，包括无扩展名的 CDN 直链。
  static const String networkMonitorScript = r'''
(function () {
  if (window.__aiCastNetMonitorReady) return;
  window.__aiCastNetMonitorReady = true;
  var CHANNEL = 'BrowserNetworkChannel';
  var MEDIA = /\.(mp4|m4v|webm|mov|mkv|ogv|m3u8|flv|ts|m4s)(\?|#|$)/i;
  var STRONG = /\/playurl|videoplayback|mime=video|format=(mp4|m3u8|webm)/i;
  var MEDIA_PATH = /\/video\/|\/videos\/|\/stream\/|\/vod\/|\/playurl/i;
  var BAD = /(google-analytics|googletagmanager|doubleclick|googlesyndication|facebook\.net|\/ads\/|\/advert\/|advertisement|\/analytics\/|analytics\.|\/tracking\/|favicon\.ico|pixel\.gif|pixel\.mp4|1x1\.gif|\.(gif|html?|php|aspx?|jsp|shtml|xhtml|json|xml|css|js|png|jpe?g|webp|svg|ico|woff2?)(\?|#|$))/i;
  var CT = /video\/|mpegurl|vnd\.apple\.mpegurl/i;
  var seen = {};
  var timer = null;
  var pending = [];

  function relevant(url, ct, isResponse) {
    if (!url || !/^https?:\/\//i.test(url) || BAD.test(url)) return false;
    var lowerCt = (ct || '').toLowerCase();
    // HTML 页面响应永远不是视频资源
    if (lowerCt.indexOf('text/html') !== -1) return false;
    if (CT.test(lowerCt)) return true;
    var pathname = url;
    try { pathname = new URL(url).pathname; } catch (e) {}
    if (MEDIA.test(pathname) || STRONG.test(url)) return true;
    // 泛化路径仅在响应阶段采集，避免把页面导航链接当成视频
    return isResponse === true && MEDIA_PATH.test(pathname);
  }

  function push(rec, isResponse) {
    if (!rec || !rec.url || !relevant(rec.url, rec.contentType, isResponse)) return;
    var key = rec.url.split('#')[0];
    var prev = seen[key];
    if (prev) {
      // 响应阶段补全状态与 Content-Type，覆盖请求阶段的占位记录
      for (var f in rec) {
        if (rec[f] != null && rec[f] !== '') prev[f] = rec[f];
      }
      return;
    }
    var copy = { url: key };
    for (var k in rec) { if (rec[k] != null && rec[k] !== '') copy[k] = rec[k]; }
    seen[key] = copy;
    pending.push(copy);
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 350);
  }

  function flush() {
    if (!window[CHANNEL] || pending.length === 0) return;
    try {
      window[CHANNEL].postMessage(JSON.stringify({ url: location.href, records: pending }));
      pending = [];
    } catch (e) {}
  }

  // PerformanceResourceTiming 捕获已发生的媒体请求
  try {
    var entries = performance.getEntriesByType ? performance.getEntriesByType('resource') : [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (MEDIA.test(e.name) || STRONG.test(e.name)) {
        push({ url: e.name, method: 'GET', initiator: e.initiatorType || '', transferSize: e.transferSize || 0 }, false);
      }
    }
  } catch (e) {}

  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = (init && init.method) || (input && input.method) || 'GET';
      push({ url: url, method: method, initiator: 'fetch',
        contentType: (init && init.headers && init.headers['Content-Type']) || undefined }, false);
      return origFetch.apply(this, arguments).then(function (resp) {
        var ct = resp && resp.headers ? resp.headers.get('content-type') : '';
        push({
          url: (resp && resp.url) || url,
          method: method,
          statusCode: resp ? resp.status : null,
          contentType: ct,
          contentLength: resp && resp.headers ? resp.headers.get('content-length') : null,
          initiator: 'fetch'
        }, true);
        return resp;
      });
    };
  }

  var origOpen = XMLHttpRequest.prototype.open;
  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__aiCastMethod = method;
    this.__aiCastUrl = url;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    var self = this;
    this.addEventListener('load', function () {
      try {
        var ct = self.getResponseHeader('content-type') || '';
        var len = self.getResponseHeader('content-length');
        push({
          url: self.responseURL || self.__aiCastUrl,
          method: self.__aiCastMethod || 'GET',
          statusCode: self.status,
          contentType: ct,
          contentLength: len,
          initiator: 'xhr'
        }, true);
      } catch (e) {}
    });
    return origSend.apply(this, arguments);
  };
})();
''';

  /// 解析 DOM 扫描回传的 JSON
  static VideoDetectionResult parseDomPayload(String payload) {
    try {
      final map = jsonDecode(payload) as Map<String, dynamic>;
      final pageUrl = map['url'] as String? ?? '';
      final title = map['title'] as String? ?? '';
      final rawVideos = (map['videos'] as List<dynamic>?) ?? const [];
      final videos = <DetectedVideo>[];
      for (final item in rawVideos) {
        if (item is! Map<String, dynamic>) continue;
        final url = item['url'] as String?;
        if (url == null) continue;
        final duration = item['duration'] as num?;
        videos.add(DetectedVideo(
          id: _videoId(url, pageUrl),
          url: url,
          pageUrl: pageUrl,
          title: item['title'] as String? ?? title,
          cover: item['cover'] as String?,
          durationMs: duration?.toInt(),
          format: item['format'] as String? ?? BrowserUrlParser.inferMediaFormat(url),
          siteName: BrowserUrlParser.displayHost(pageUrl),
          detectedAt: DateTime.now(),
          source: item['source'] as String? ?? 'dom',
        ));
      }
      return VideoDetectionResult(
        pageUrl: pageUrl,
        title: title,
        videos: filterAndDedupe(videos),
        hasMse: map['hasMse'] == true,
      );
    } catch (_) {
      return const VideoDetectionResult(pageUrl: '', title: '', videos: []);
    }
  }

  /// 解析网络监听回传的 JSON
  static List<MediaNetworkRecord> parseNetworkPayload(String payload) {
    try {
      final map = jsonDecode(payload) as Map<String, dynamic>;
      final raw = (map['records'] as List<dynamic>?) ?? const [];
      final result = <MediaNetworkRecord>[];
      for (final item in raw) {
        if (item is! Map<String, dynamic>) continue;
        final url = item['url'] as String?;
        if (url == null || url.isEmpty) continue;
        final contentType = item['contentType'] as String?;
        final normalized = url.split('#').first;
        if (contentType != null && contentType.toLowerCase().contains('text/html')) {
          continue;
        }
        if (!BrowserUrlParser.isMediaUrl(normalized) &&
            !BrowserUrlParser.isVideoContentType(contentType)) {
          continue;
        }
        if (_isNoise(normalized) || _isDocumentUrl(normalized)) continue;
        result.add(MediaNetworkRecord(
          url: normalized,
          method: item['method'] as String? ?? 'GET',
          statusCode: _asInt(item['statusCode']),
          contentType: contentType,
          contentLength: _asInt(item['contentLength']) ??
              _asInt(item['transferSize']),
          capturedAt: DateTime.now(),
        ));
      }
      return result;
    } catch (_) {
      return const [];
    }
  }

  /// 将纯网络监听命中的资源转换为可播放/可下载的独立视频条目
  ///
  /// 过滤 TS/M4S 分片与噪声，避免把 HLS 分片当成完整视频列出。
  static List<DetectedVideo> videosFromNetworkRecords(
    List<MediaNetworkRecord> records, {
    required String pageUrl,
    String? pageTitle,
  }) {
    final videos = <DetectedVideo>[];
    for (final rec in records) {
      final url = rec.url.split('#').first;
      if (_isSegment(url)) continue;
      if (_isNoise(url)) continue;
      final format = BrowserUrlParser.inferMediaFormat(url) ??
          BrowserUrlParser.inferFormatFromContentType(rec.contentType);
      if (format == null || format == 'ts' || format == 'm4s') continue;
      if (!BrowserUrlParser.isHttpUrl(url)) continue;
      videos.add(DetectedVideo(
        id: _videoId(url, pageUrl),
        url: url,
        pageUrl: pageUrl,
        title: (pageTitle != null && pageTitle.isNotEmpty)
            ? pageTitle
            : BrowserUrlParser.displayHost(url),
        format: format,
        quality: _qualityFromContentType(rec.contentType) ?? _qualityFromUrl(url),
        siteName: BrowserUrlParser.displayHost(pageUrl),
        detectedAt: rec.capturedAt ?? DateTime.now(),
        source: 'network',
      ));
    }
    return filterAndDedupe(videos);
  }

  /// 纯 Dart HTML 扫描兜底（用于单元测试或脚本注入失败时的静态解析）
  static List<DetectedVideo> detectFromHtml(
    String html,
    String baseUrl, {
    String? pageTitle,
  }) {
    final raw = <Map<String, String?>>[];
    final attrRegExp = RegExp(
      r'(?:src|data-src|data-url|data-video|data-video-url|data-play-url|data-playurl|'
      r'data-mp4|data-mp4-url|data-m3u8|data-m3u8-url|data-media|data-source|'
      r'data-file|data-href|data-original|content)\s*=\s*[\x22\x27]([^\x22\x27]+)[\x22\x27]',
      caseSensitive: false,
    );
    for (final m in attrRegExp.allMatches(html)) {
      raw.add({'url': m.group(1)});
    }
    final urlRegExp = RegExp(r'https?://[^\s\x22\x27<>\\]+');
    for (final m in urlRegExp.allMatches(html)) {
      var candidate = m.group(0)!.replaceAll(RegExp(r'[;,\]\}]+$'), '');
      if (BrowserUrlParser.inferMediaFormat(candidate) != null) {
        raw.add({'url': candidate});
      }
    }
    // JSON-LD 中的 contentUrl / embedUrl
    for (final m in RegExp(r'"(?:contentUrl|embedUrl)"\s*:\s*"([^"]+)"')
        .allMatches(html)) {
      raw.add({'url': m.group(1), 'source': 'jsonld'});
    }
    final videos = <DetectedVideo>[];
    for (final item in raw) {
      final resolved = _resolveUrl(item['url'], baseUrl);
      if (resolved == null) continue;
      videos.add(DetectedVideo(
        id: _videoId(resolved, baseUrl),
        url: resolved,
        pageUrl: baseUrl,
        title: pageTitle ?? '',
        format: BrowserUrlParser.inferMediaFormat(resolved),
        siteName: BrowserUrlParser.displayHost(baseUrl),
        detectedAt: DateTime.now(),
        source: item['source'] ?? 'dom',
      ));
    }
    return filterAndDedupe(videos);
  }

  static String? _resolveUrl(String? raw, String baseUrl) {
    if (raw == null || raw.trim().isEmpty) return null;
    final value = raw.trim();
    if (value.startsWith('blob:') ||
        value.startsWith('data:') ||
        value.startsWith('javascript:')) {
      return null;
    }
    final base = Uri.tryParse(baseUrl);
    final uri = Uri.tryParse(value);
    if (uri == null) return null;
    if (uri.hasScheme) {
      return {'http', 'https'}.contains(uri.scheme.toLowerCase())
          ? uri.toString()
          : null;
    }
    if (base == null) return null;
    return base.resolveUri(uri).toString();
  }

  /// 判断是否为 HLS/DASH 分片而非完整视频
  static bool _isSegment(String url) {
    final path = Uri.tryParse(url)?.path.toLowerCase() ?? url.toLowerCase();
    return path.contains('.ts') ||
        path.contains('.m4s') ||
        path.contains('.m4i') ||
        path.contains('.aac') ||
        path.contains('.vtt');
  }

  /// 过滤广告/统计/图标/分片/非视频资源，并按 URL 去重
  static List<DetectedVideo> filterAndDedupe(Iterable<DetectedVideo> videos) {
    final seen = <String>{};
    final result = <DetectedVideo>[];
    for (final v in videos) {
      final normalized = v.url.split('#').first;
      if (!BrowserUrlParser.isHttpUrl(normalized)) continue;
      // 网页链接、静态资源与分片一律排除，即便来自 JSON-LD / og:video / 手动输入
      if (_isSegment(normalized) ||
          _isDocumentUrl(normalized) ||
          _isStaticAsset(normalized)) {
        continue;
      }
      final hasFormat = v.format != null && v.format!.isNotEmpty;
      // 结构化数据、og:video 与手动粘贴明确声明为视频，无需依赖 URL 扩展名
      final trusted = const {'jsonld', 'og', 'manual'}.contains(v.source);
      if (!trusted && !BrowserUrlParser.isMediaUrl(normalized) && !hasFormat) {
        continue;
      }
      if (_isNoise(normalized)) continue;
      if (!seen.add(normalized)) continue;
      result.add(v.url == normalized ? v : v.copyWith(url: normalized));
    }
    return result;
  }

  /// 网页/接口文档类地址不是视频直链（无论识别来源是否可信）
  static bool _isDocumentUrl(String url) {
    final uri = Uri.tryParse(url);
    final path = (uri?.path ?? url).toLowerCase();
    return RegExp(r'\.(html?|php|aspx?|jsp|shtml|xhtml|json|xml)(\?|#|$)')
        .hasMatch(path);
  }

  /// 图片、脚本、字体等静态资源不是视频
  static bool _isStaticAsset(String url) {
    final uri = Uri.tryParse(url);
    final path = (uri?.path ?? url).toLowerCase();
    return RegExp(
            r'\.(css|js|mjs|png|jpe?g|webp|gif|svg|ico|bmp|woff2?|ttf|eot|txt|pdf|zip|rar)(\?|#|$)')
        .hasMatch(path);
  }

  static bool _isNoise(String url) {
    final lower = url.toLowerCase();
    const noise = [
      'google-analytics',
      'googletagmanager',
      'doubleclick',
      'googlesyndication',
      'facebook.net',
      '/ads/',
      '/advert/',
      'advertisement',
      '/analytics/',
      'analytics.',
      '/tracking/',
      'favicon.ico',
      'pixel.gif',
      'pixel.mp4',
      '1x1.gif',
      '.gif',
    ];
    for (final word in noise) {
      if (lower.contains(word)) return true;
    }
    return false;
  }

  /// 将网络监听采集到的请求头/Referer/Content-Type 合并到已识别视频
  static List<DetectedVideo> mergeNetworkRecords(
    List<DetectedVideo> videos,
    List<MediaNetworkRecord> records,
  ) {
    final byUrl = <String, MediaNetworkRecord>{};
    for (final r in records) {
      byUrl[r.url.split('#').first] = r;
    }
    return videos.map((v) {
      final rec = byUrl[v.url.split('#').first];
      if (rec == null) return v;
      return v.copyWith(
        quality: v.quality ??
            _qualityFromContentType(rec.contentType) ??
            _qualityFromUrl(v.url),
        format: (v.format == null || v.format!.isEmpty)
            ? BrowserUrlParser.inferFormatFromContentType(rec.contentType)
            : v.format,
        source: 'network',
      );
    }).toList();
  }

  static int? _asInt(Object? value) {
    if (value is num) return value.toInt();
    if (value is String) return int.tryParse(value.trim());
    return null;
  }

  static String? _qualityFromContentType(String? contentType) {
    if (contentType == null) return null;
    final match = RegExp(r'(240|360|480|720|1080|1440|2160)p', caseSensitive: false)
        .firstMatch(contentType);
    return match?.group(0);
  }

  static String? _qualityFromUrl(String url) {
    final match = RegExp(r'(240|360|480|720|1080|1440|2160)p', caseSensitive: false)
        .firstMatch(url);
    return match?.group(0);
  }

  static String _videoId(String url, String pageUrl) {
    return VideoPlayProgress.buildKey(url, pageUrl);
  }
}

class VideoDetectionResult {
  const VideoDetectionResult({
    required this.pageUrl,
    required this.title,
    required this.videos,
    this.hasMse = false,
  });

  final String pageUrl;
  final String title;
  final List<DetectedVideo> videos;

  /// 页面是否使用 MediaSource Extensions / blob 动态流（无法直接提取地址）
  final bool hasMse;
}
