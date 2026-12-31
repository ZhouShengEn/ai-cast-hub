import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 导航触发方式
enum NavTrigger {
  userClick, // 用户点击链接 / 主动输入
  script, // location.href / location.replace / window.open
  redirect, // 服务端重定向
  back, // 用户点击返回
  forward,
  initial,
}

/// 拦截原因
enum NavBlockReason {
  rapidRedirect,
  backLoop,
  blacklisted,
  suspiciousScheme,
  navigationStorm,
}

/// 导航事件模型
class NavEvent {
  NavEvent({
    required this.fromUrl,
    required this.toUrl,
    required this.trigger,
    required this.at,
    required this.isUserGesture,
    this.autoCount = 0,
    this.historyDelta = 0,
    this.blocked = false,
    this.blockReason,
  });

  final String fromUrl;
  final String toUrl;
  final NavTrigger trigger;
  final DateTime at;
  final bool isUserGesture;
  int autoCount;
  final int historyDelta;
  bool blocked;
  NavBlockReason? blockReason;

  Map<String, dynamic> toJson() => {
        'from': fromUrl,
        'to': toUrl,
        'trigger': trigger.name,
        'at': at.millisecondsSinceEpoch,
        'user': isUserGesture,
        'autoCount': autoCount,
        'historyDelta': historyDelta,
        'blocked': blocked,
        'reason': blockReason?.name,
      };
}

class NavGuardDecision {
  const NavGuardDecision.allow() : blocked = false, reason = null;
  const NavGuardDecision.block(this.reason) : blocked = true;

  final bool blocked;
  final NavBlockReason? reason;

  String get message => switch (reason) {
        NavBlockReason.rapidRedirect => '检测到连续跳转，已阻止异常跳转',
        NavBlockReason.backLoop => '检测到重复跳转，已停止返回死循环',
        NavBlockReason.blacklisted => '该域名已被标记为恶意，已阻止跳转',
        NavBlockReason.suspiciousScheme => '已阻止可疑协议跳转',
        NavBlockReason.navigationStorm => '页面跳转过于频繁，已阻止跳转',
        null => '',
      };
}

/// 恶意跳转与返回死循环守卫：记录导航事件链、检测异常并在白/黑名单基础上放行或阻止
class NavigationGuard {
  NavigationGuard({DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  final DateTime Function() _clock;
  final Map<String, List<NavEvent>> _eventsByHost = {};
  final Map<String, List<DateTime>> _recentByTab = {};
  final List<NavEvent> _log = [];
  final Set<String> _whitelist = <String>{};
  final Set<String> _blacklist = <String>{};

  // 返回死循环检测：tab -> (leftUrl, leftAt)
  final Map<String, ({String url, DateTime at})> _lastBack = {};

  static const int maxEvents = 200;
  static const Duration rapidWindow = Duration(seconds: 2);
  static const Duration backLoopWindow = Duration(seconds: 6);
  static const String whitelistKey = 'browser_nav_whitelist';
  static const String blacklistKey = 'browser_nav_blacklist';

  List<NavEvent> get events => List.unmodifiable(_log);
  Set<String> get whitelist => Set.unmodifiable(_whitelist);
  Set<String> get blacklist => Set.unmodifiable(_blacklist);

  static String hostOf(String url) {
    final uri = Uri.tryParse(url);
    return uri?.host.toLowerCase() ?? '';
  }

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      _whitelist
        ..clear()
        ..addAll(prefs.getStringList(whitelistKey) ?? const []);
      _blacklist
        ..clear()
        ..addAll(prefs.getStringList(blacklistKey) ?? const []);
    } catch (_) {}
  }

  Future<void> addWhitelist(String host) async {
    _whitelist.add(host.toLowerCase());
    _blacklist.remove(host.toLowerCase());
    await _persist();
  }

  Future<void> addBlacklist(String host) async {
    _blacklist.add(host.toLowerCase());
    _whitelist.remove(host.toLowerCase());
    await _persist();
  }

  Future<void> clearLists() async {
    _whitelist.clear();
    _blacklist.clear();
    await _persist();
  }

  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(whitelistKey, _whitelist.toList());
      await prefs.setStringList(blacklistKey, _blacklist.toList());
    } catch (_) {}
  }

  /// 记录用户点击返回：用于识别返回死循环
  void noteBack(String tabId, String leftUrl) {
    _lastBack[tabId] = (url: leftUrl, at: _clock());
  }

  void clearBack(String tabId) => _lastBack.remove(tabId);

  /// 判断一次导航是否应放行
  NavGuardDecision check({
    required String tabId,
    required String fromUrl,
    required String toUrl,
    required NavTrigger trigger,
    required bool isUserGesture,
  }) {
    final now = _clock();
    final target = Uri.tryParse(toUrl);
    final scheme = target?.scheme.toLowerCase() ?? '';
    final host = target?.host.toLowerCase() ?? '';

    // 1. 可疑协议直接阻止
    if (scheme == 'javascript' || scheme == 'data' || scheme == 'blob') {
      final ev = _record(fromUrl, toUrl, trigger, now, isUserGesture);
      ev.blocked = true;
      ev.blockReason = NavBlockReason.suspiciousScheme;
      return const NavGuardDecision.block(NavBlockReason.suspiciousScheme);
    }

    final whitelisted = _whitelist.any((d) => host == d || host.endsWith('.$d'));
    if (whitelisted) {
      _record(fromUrl, toUrl, trigger, now, isUserGesture);
      if (host.isNotEmpty) clearBack(tabId);
      return const NavGuardDecision.allow();
    }

    // 2. 黑名单（用户手动标记的恶意域名，即使点击也拦截）
    if (_blacklist.any((d) => host == d || host.endsWith('.$d'))) {
      final ev = _record(fromUrl, toUrl, trigger, now, isUserGesture);
      ev.blocked = true;
      ev.blockReason = NavBlockReason.blacklisted;
      return const NavGuardDecision.block(NavBlockReason.blacklisted);
    }

    // 用户主动点击的正常链接直接放行，避免误伤登录/支付/站内导航
    if (isUserGesture) {
      _record(fromUrl, toUrl, trigger, now, isUserGesture);
      if (host.isNotEmpty) clearBack(tabId);
      return const NavGuardDecision.allow();
    }

    // 3. 返回死循环：刚退回后短时间内又被自动带回原页面
    final lastBack = _lastBack[tabId];
    if (lastBack != null &&
        now.difference(lastBack.at) <= backLoopWindow &&
        _sameUrl(lastBack.url, toUrl)) {
      final ev = _record(fromUrl, toUrl, trigger, now, isUserGesture);
      ev.blocked = true;
      ev.blockReason = NavBlockReason.backLoop;
      return const NavGuardDecision.block(NavBlockReason.backLoop);
    }

    // 4. 短时间内高频自动跳转（广告中转 / 恶意循环）
    final key = tabId;
    final recent = _recentByTab.putIfAbsent(key, () => <DateTime>[]);
    recent.removeWhere((t) => now.difference(t) > rapidWindow);
    recent.add(now);
    if (recent.length > 3) {
      final ev = _record(fromUrl, toUrl, trigger, now, isUserGesture);
      ev.autoCount = recent.length;
      ev.blocked = true;
      ev.blockReason = NavBlockReason.rapidRedirect;
      return const NavGuardDecision.block(NavBlockReason.rapidRedirect);
    }

    _record(fromUrl, toUrl, trigger, now, isUserGesture);
    return const NavGuardDecision.allow();
  }

  NavEvent _record(
    String from,
    String to,
    NavTrigger trigger,
    DateTime now,
    bool userGesture,
  ) {
    final ev = NavEvent(
      fromUrl: from,
      toUrl: to,
      trigger: trigger,
      at: now,
      isUserGesture: userGesture,
      autoCount: 1,
    );
    _log.add(ev);
    if (_log.length > maxEvents) _log.removeAt(0);
    final host = hostOf(to);
    if (host.isNotEmpty) {
      _eventsByHost.putIfAbsent(host, () => []).add(ev);
    }
    return ev;
  }

  bool _sameUrl(String a, String b) {
    String norm(String u) {
      final uri = Uri.tryParse(u);
      if (uri == null) return u;
      final path = uri.path.endsWith('/') && uri.path.length > 1
          ? uri.path.substring(0, uri.path.length - 1)
          : uri.path;
      return '${uri.host.toLowerCase()}$path${uri.hasQuery ? '?${uri.query}' : ''}';
    }

    return norm(a) == norm(b);
  }

  /// 导出事件日志（脱敏：仅保留域名与路径，去掉查询参数，避免 token 外泄）
  String exportSanitized() {
    final list = _log.map((e) {
      String clean(String u) {
        final uri = Uri.tryParse(u);
        if (uri == null) return '';
        return '${uri.scheme}://${uri.host}${uri.path}';
      }

      return {
        'from': clean(e.fromUrl),
        'to': clean(e.toUrl),
        'trigger': e.trigger.name,
        'at': e.at.toIso8601String(),
        'user': e.isUserGesture,
        'blocked': e.blocked,
        'reason': e.blockReason?.name,
      };
    }).toList();
    return jsonEncode(list);
  }
}

/// 全局共享的导航守卫（浏览器页与设置页共用同一份白/黑名单内存状态）
final navigationGuardProvider = Provider<NavigationGuard>((ref) => NavigationGuard());
