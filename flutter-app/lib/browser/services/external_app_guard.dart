import 'package:shared_preferences/shared_preferences.dart';

/// 外部 App 拉起的风险级别
enum ExternalAppRisk { normal, sensitive }

/// 拉起策略
enum ExternalAppPolicy { ask, allow, block }

/// 一次外部 App 拉起请求
class ExternalAppRequest {
  const ExternalAppRequest({
    required this.url,
    required this.scheme,
    required this.appName,
    required this.purpose,
    required this.risk,
    required this.sourceHost,
  });

  final String url;
  final String scheme;
  final String appName;
  final String purpose;
  final ExternalAppRisk risk;
  final String sourceHost;

  bool get isSensitive => risk == ExternalAppRisk.sensitive;

  /// 展示用链接：对可能含 token 的参数做脱敏
  String get displayUrl {
    final uri = Uri.tryParse(url);
    if (uri == null) return url;
    if (!uri.hasQuery) return url;
    final masked = uri.queryParameters.keys.map((k) {
      final lower = k.toLowerCase();
      if (lower.contains('token') ||
          lower.contains('key') ||
          lower.contains('code') ||
          lower.contains('auth') ||
          lower.contains('sign') ||
          lower.contains('ticket') ||
          lower.contains('password')) {
        return '$k=***';
      }
      return '$k=${uri.queryParameters[k]}';
    }).join('&');
    return '${uri.scheme}://${uri.host}${uri.path}?$masked';
  }
}

/// 外部 App 拉起强制确认守卫：协议识别 + 域名级「始终允许/禁止」规则
class ExternalAppGuard {
  ExternalAppGuard();

  static const String rulesKey = 'browser_external_app_rules';

  /// host -> 'allow' | 'block'
  final Map<String, String> _rules = {};

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(rulesKey);
      _rules.clear();
      if (raw != null && raw.isNotEmpty) {
        final map = Uri.splitQueryString(raw);
        _rules.addAll(map);
      }
    } catch (_) {}
  }

  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(rulesKey, _rules.entries.map((e) => '${e.key}=${e.value}').join('&'));
    } catch (_) {}
  }

  Future<void> setRule(String host, ExternalAppPolicy policy) async {
    final h = host.toLowerCase();
    if (policy == ExternalAppPolicy.allow) {
      _rules[h] = 'allow';
    } else if (policy == ExternalAppPolicy.block) {
      _rules[h] = 'block';
    } else {
      _rules.remove(h);
    }
    await _persist();
  }

  ExternalAppPolicy policyFor(String host, {bool sensitive = false}) {
    final rule = _rules[host.toLowerCase()];
    if (rule == 'block') return ExternalAppPolicy.block;
    // 电话 / 短信 / 支付等高风险操作仍每次确认
    if (rule == 'allow' && !sensitive) return ExternalAppPolicy.allow;
    return ExternalAppPolicy.ask;
  }

  /// 是否是需要在系统外部打开的协议
  static bool isExternal(String url) {
    final scheme = Uri.tryParse(url)?.scheme.toLowerCase() ?? '';
    if (scheme.isEmpty || scheme == 'http' || scheme == 'https') return false;
    if (scheme == 'about' || scheme == 'javascript' || scheme == 'data' || scheme == 'blob') {
      return false;
    }
    return true;
  }

  /// 解析目标 App 与用途
  static ExternalAppRequest describe(String url, {String sourceUrl = ''}) {
    final uri = Uri.tryParse(url);
    final scheme = uri?.scheme.toLowerCase() ?? '';
    final sourceHost = Uri.tryParse(sourceUrl)?.host ?? '';
    String appName = '外部应用';
    String purpose = '打开外部应用';
    var risk = ExternalAppRisk.normal;

    switch (scheme) {
      case 'tel':
        appName = '电话';
        purpose = '拨打电话';
        risk = ExternalAppRisk.sensitive;
      case 'sms':
      case 'smsto':
        appName = '短信';
        purpose = '发送短信';
        risk = ExternalAppRisk.sensitive;
      case 'mailto':
        appName = '邮件';
        purpose = '发送邮件';
      case 'weixin':
        appName = '微信';
        purpose = '打开微信';
      case 'alipays':
        appName = '支付宝';
        purpose = '打开支付页面';
        risk = ExternalAppRisk.sensitive;
      case 'intent':
        appName = 'Android 应用';
        purpose = '打开外部应用';
        final target = uri?.queryParameters['package'] ??
            uri?.queryParameters['scheme'] ??
            '';
        if (target.isNotEmpty) appName = target;
      case 'market':
        appName = '应用商店';
        purpose = '打开应用商店';
      case 'snssdk1128':
        appName = '抖音';
        purpose = '打开抖音';
      case 'taobao':
        appName = '淘宝';
        purpose = '打开淘宝';
      case 'mqq':
        appName = 'QQ';
        purpose = '打开 QQ';
      default:
        if (scheme.isNotEmpty) {
          appName = scheme;
        }
    }
    // 常见应用商店域名视为应用商店链接
    return ExternalAppRequest(
      url: url,
      scheme: scheme,
      appName: appName,
      purpose: purpose,
      risk: risk,
      sourceHost: sourceHost,
    );
  }
}
