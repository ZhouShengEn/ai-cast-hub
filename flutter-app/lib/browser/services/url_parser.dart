/// URL / 搜索词解析与日志脱敏工具
///
/// 纯函数实现，便于单元测试与在首页、地址栏、历史记录中复用。
class BrowserUrlParser {
  BrowserUrlParser._();

  /// 禁止直接加载的危险协议（避免 javascript: / data: 注入）
  static const _blockedSchemes = {'javascript', 'data', 'file', 'vbscript', 'about'};

  static final RegExp _schemeRegExp = RegExp(r'^[a-zA-Z][a-zA-Z0-9+.-]*://');
  static final RegExp _hostRegExp = RegExp(
    r'^(localhost|(\d{1,3}\.){3}\d{1,3}|\[[0-9a-fA-F:]+\]|'
    r'([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})(:\d+)?([/?#].*)?$',
  );
  static final RegExp _sensitiveParamRegExp = RegExp(
    r'(token|access_token|id_token|refresh_token|api[_-]?key|key|secret|'
    r'password|passwd|pwd|auth|authorization|session|sig|signature|code|otp)',
    caseSensitive: false,
  );

  /// 解析用户输入：符合 URL 格式直接访问，否则作为搜索词
  static BrowserInput parse(String raw) {
    final input = raw.trim();
    if (input.isEmpty) {
      return const BrowserInput(type: BrowserInputType.empty);
    }

    // 含空格且无协议 → 视为搜索词
    if (input.contains(RegExp(r'\s')) && !_schemeRegExp.hasMatch(input)) {
      return BrowserInput(type: BrowserInputType.search, keyword: input);
    }

    // 显式协议：仅允许 http / https
    if (_schemeRegExp.hasMatch(input)) {
      final uri = Uri.tryParse(input);
      final scheme = uri?.scheme.toLowerCase() ?? '';
      if (_blockedSchemes.contains(scheme) ||
          !{'http', 'https'}.contains(scheme) ||
          uri!.host.isEmpty) {
        return BrowserInput(type: BrowserInputType.search, keyword: input);
      }
      return BrowserInput(
        type: BrowserInputType.url,
        url: uri.toString(),
        keyword: input,
      );
    }

    // 相对协议 //
    if (input.startsWith('//')) {
      final uri = Uri.tryParse('https:$input');
      if (uri != null && uri.host.isNotEmpty) {
        return BrowserInput(
          type: BrowserInputType.url,
          url: uri.toString(),
          keyword: input,
        );
      }
    }

    // 无协议：自动补全 https://，校验域名/IP/localhost
    final candidate = 'https://$input';
    final uri = Uri.tryParse(candidate);
    if (uri != null && _isValidHost(uri.host)) {
      return BrowserInput(
        type: BrowserInputType.url,
        url: uri.toString(),
        keyword: input,
      );
    }

    return BrowserInput(type: BrowserInputType.search, keyword: input);
  }

  static bool _isValidHost(String host) {
    if (host.isEmpty) return false;
    return _hostRegExp.hasMatch(host);
  }

  /// 判断字符串是否看起来是网址（用于地址栏自动补全提示）
  static bool looksLikeUrl(String input) =>
      parse(input).type == BrowserInputType.url;

  static bool isHttpUrl(String url) {
    final uri = Uri.tryParse(url);
    return uri != null &&
        {'http', 'https'}.contains(uri.scheme.toLowerCase()) &&
        uri.host.isNotEmpty;
  }

  /// 从 URL 提取可显示域名（去除 www.）
  static String displayHost(String url) {
    final host = Uri.tryParse(url)?.host ?? '';
    return host.startsWith('www.') ? host.substring(4) : host;
  }

  /// 推断媒体格式，未知返回 null
  static String? inferMediaFormat(String url) {
    final uri = Uri.tryParse(url);
    final path = (uri?.path ?? url).toLowerCase();
    if (path.contains('.m3u8')) return 'm3u8';
    if (path.contains('.mp4')) return 'mp4';
    if (path.contains('.m4v')) return 'm4v';
    if (path.contains('.webm')) return 'webm';
    if (path.contains('.mov')) return 'mov';
    if (path.contains('.mkv')) return 'mkv';
    if (path.contains('.ogv')) return 'ogv';
    if (path.contains('.flv')) return 'flv';
    if (path.contains('.m4s')) return 'm4s';
    if (path.contains('.ts')) return 'ts';
    // 部分站点把格式放在查询参数中（如 ?format=mp4 / ?mime=video/mp4）
    final query = (uri?.query ?? '').toLowerCase();
    final paramFormat = RegExp(r'(?:format|mime|type)=[^&]*?(mp4|m4v|webm|mkv|mov|m3u8|ogv|flv)')
        .firstMatch(query)
        ?.group(1);
    return paramFormat;
  }

  /// 根据 HTTP Content-Type 推断媒体格式，未知返回 null
  static String? inferFormatFromContentType(String? contentType) {
    if (contentType == null || contentType.isEmpty) return null;
    final lower = contentType.toLowerCase();
    if (lower.contains('mpegurl') || lower.contains('x-mpegurl')) return 'm3u8';
    if (lower.contains('video/mp4') || lower.contains('video/x-m4v')) return 'mp4';
    if (lower.contains('video/webm')) return 'webm';
    if (lower.contains('quicktime')) return 'mov';
    if (lower.contains('video/x-matroska') || lower.contains('video/mkv')) return 'mkv';
    if (lower.contains('video/ogg')) return 'ogv';
    if (lower.contains('video/x-flv')) return 'flv';
    if (lower.contains('video/mp2t')) return 'ts';
    if (lower.startsWith('video/')) {
      final match = RegExp(r'video/([a-z0-9.+-]+)').firstMatch(lower);
      return match?.group(1);
    }
    return null;
  }

  /// 判断 Content-Type 是否明确为视频或 HLS 清单
  static bool isVideoContentType(String? contentType) =>
      inferFormatFromContentType(contentType) != null;

  /// 从下载链接推导安全文件名
  static String fileNameFromUrl(String url) {
    final path = Uri.tryParse(url)?.path ?? '';
    final name = path.split('/').lastWhere((s) => s.isNotEmpty, orElse: () => '');
    if (name.isEmpty || !name.contains('.')) return 'video.mp4';
    return name;
  }

  /// 判断是否为可识别的视频资源 URL（含带签名的无扩展名资源）
  static bool isMediaUrl(String url) {
    if (!isHttpUrl(url)) return false;
    if (inferMediaFormat(url) != null) return true;
    final lower = url.toLowerCase();
    return lower.contains('/video/') ||
        lower.contains('/videos/') ||
        lower.contains('/stream/') ||
        lower.contains('/vod/') ||
        lower.contains('/playurl') ||
        lower.contains('videoplayback') ||
        lower.contains('media=') ||
        lower.contains('mime=video') ||
        lower.contains('format=mp4') ||
        lower.contains('format=m3u8');
  }

  /// 日志脱敏：移除 userinfo 与敏感查询参数值
  static String sanitizeUrlForLog(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null) return '<invalid-url>';
    final scheme = uri.scheme;
    final host = uri.host;
    if (host.isEmpty) return '$scheme://<redacted-host>';
    final cleanQuery = uri.hasQuery
        ? uri.queryParameters.entries.map((e) {
            final value = _sensitiveParamRegExp.hasMatch(e.key)
                ? '***'
                : e.value.length > 80
                    ? '${e.value.substring(0, 80)}...'
                    : e.value;
            return '${Uri.encodeComponent(e.key)}=${Uri.encodeComponent(value)}';
          }).join('&')
        : '';
    final path = uri.path.length > 120 ? '${uri.path.substring(0, 120)}...' : uri.path;
    return '$scheme://$host${uri.hasPort ? ':${uri.port}' : ''}$path${cleanQuery.isEmpty ? '' : '?$cleanQuery'}';
  }

  /// 日志脱敏：禁止输出 Cookie / Authorization / API Key 等请求头
  static Map<String, String> sanitizeHeadersForLog(Map<String, String> headers) {
    return headers.map((key, value) {
      final lower = key.toLowerCase();
      final sensitive = lower.contains('cookie') ||
          lower.contains('authorization') ||
          lower.contains('api-key') ||
          lower.contains('apikey') ||
          lower.contains('token') ||
          lower.contains('password') ||
          lower == 'x-transfer-key';
      return MapEntry(key, sensitive ? '***' : value);
    });
  }
}

enum BrowserInputType { empty, url, search }

class BrowserInput {
  const BrowserInput({
    required this.type,
    this.url,
    this.keyword,
  });

  final BrowserInputType type;
  final String? url;
  final String? keyword;

  bool get isUrl => type == BrowserInputType.url;
}
