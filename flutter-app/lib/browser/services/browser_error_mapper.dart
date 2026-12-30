import 'package:webview_flutter/webview_flutter.dart';

import 'url_parser.dart';

/// 网页加载失败分类
enum BrowserErrorCategory {
  timeout,
  dns,
  certificate,
  http,
  network,
  webviewInit,
  blocked,
  unknown,
}

/// 结构化加载错误，驱动浏览器错误页的文案与兜底操作
class BrowserLoadError {
  const BrowserLoadError({
    required this.category,
    required this.reason,
    this.code,
    this.httpStatus,
  });

  final BrowserErrorCategory category;
  final String reason;
  final String? code;
  final int? httpStatus;

  /// 是否提供「切换搜索引擎」按钮（搜索结果页或 DNS/超时场景适用）
  bool get canSwitchEngine =>
      category == BrowserErrorCategory.timeout ||
      category == BrowserErrorCategory.dns ||
      category == BrowserErrorCategory.network ||
      category == BrowserErrorCategory.unknown;
}

/// 将 WebView / HTTP 异常映射为可读、可操作的错误
class BrowserErrorMapper {
  BrowserErrorMapper._();

  static BrowserLoadError fromWebResourceError(WebResourceError error) {
    final description = error.description.trim();
    final safeDescription = description.isEmpty ? '' : '（$description）';
    switch (error.errorType) {
      case WebResourceErrorType.timeout:
        return BrowserLoadError(
          category: BrowserErrorCategory.timeout,
          reason: '网页请求超时，请检查网络后重试$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.hostLookup:
        return BrowserLoadError(
          category: BrowserErrorCategory.dns,
          reason: '域名解析失败（DNS），请确认网址是否正确$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.failedSslHandshake:
        return BrowserLoadError(
          category: BrowserErrorCategory.certificate,
          reason: '证书校验失败，该网站安全证书可能已过期或不受信任$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.connect:
      case WebResourceErrorType.io:
        return BrowserLoadError(
          category: BrowserErrorCategory.network,
          reason: '无法连接到服务器，请检查网络或代理设置$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.badUrl:
      case WebResourceErrorType.unsupportedScheme:
        return BrowserLoadError(
          category: BrowserErrorCategory.blocked,
          reason: '网址格式无效或协议不受支持$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.authentication:
      case WebResourceErrorType.proxyAuthentication:
      case WebResourceErrorType.unsupportedAuthScheme:
        return BrowserLoadError(
          category: BrowserErrorCategory.certificate,
          reason: '网站或代理需要身份鉴权，无法自动打开$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.webContentProcessTerminated:
      case WebResourceErrorType.webViewInvalidated:
        return BrowserLoadError(
          category: BrowserErrorCategory.webviewInit,
          reason: '浏览器内核进程异常终止，可点击重试重新初始化$safeDescription',
          code: '${error.errorCode}',
        );
      case WebResourceErrorType.tooManyRequests:
        return BrowserLoadError(
          category: BrowserErrorCategory.http,
          reason: '请求过于频繁（HTTP 429），请稍后再试$safeDescription',
          code: '${error.errorCode}',
          httpStatus: 429,
        );
      default:
        return BrowserLoadError(
          category: BrowserErrorCategory.unknown,
          reason: description.isEmpty ? '网页加载失败，请重试' : '网页加载失败：$description',
          code: '${error.errorCode}',
        );
    }
  }

  static BrowserLoadError fromHttpStatus(int status, String url) {
    String reason;
    switch (status) {
      case 400:
        reason = '请求参数错误（HTTP 400）';
      case 401:
      case 403:
        reason = '该页面需要登录或没有访问权限（HTTP $status）';
      case 404:
        reason = '页面不存在（HTTP 404）';
      case 408:
        reason = '服务器响应超时（HTTP 408）';
      case 429:
        reason = '请求过于频繁（HTTP 429）';
      case 500:
      case 502:
      case 503:
      case 504:
        reason = '网站服务器暂时不可用（HTTP $status）';
      default:
        reason = '服务器返回 HTTP $status';
    }
    return BrowserLoadError(
      category: BrowserErrorCategory.http,
      reason: '$reason · ${BrowserUrlParser.sanitizeUrlForLog(url)}',
      code: 'HTTP $status',
      httpStatus: status,
    );
  }

  static BrowserLoadError fromException(Object exception) {
    final text = exception.toString();
    if (text.contains('TimeoutException') || text.contains('timeout')) {
      return const BrowserLoadError(
        category: BrowserErrorCategory.timeout,
        reason: '连接超时，请重试或切换搜索引擎',
      );
    }
    if (text.contains('SocketException') || text.contains('Failed host lookup')) {
      return const BrowserLoadError(
        category: BrowserErrorCategory.dns,
        reason: '网络不可用或域名解析失败',
      );
    }
    if (text.contains('HandshakeException') || text.contains('CERTIFICATE')) {
      return const BrowserLoadError(
        category: BrowserErrorCategory.certificate,
        reason: '安全证书验证失败',
      );
    }
    return BrowserLoadError(
      category: BrowserErrorCategory.webviewInit,
      reason: '浏览器初始化失败：${text.length > 160 ? text.substring(0, 160) : text}',
    );
  }
}
