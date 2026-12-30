import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'url_parser.dart';

/// 兜底能力：系统浏览器打开、复制链接、分享链接
class BrowserFallback {
  BrowserFallback._();

  static Future<bool> openInSystemBrowser(String url) async {
    if (!BrowserUrlParser.isHttpUrl(url)) return false;
    try {
      final uri = Uri.parse(url);
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }

  static Future<void> copyLink(String url) async {
    await Clipboard.setData(ClipboardData(text: url));
  }

  static Future<void> shareLink(String url, {String? title}) async {
    try {
      await SharePlus.instance.share(ShareParams(text: title == null ? url : '$title\n$url'));
    } catch (_) {}
  }
}
