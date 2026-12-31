import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/browser_error_mapper.dart';

/// 单个网站的访问失败记录
class SiteFailure {
  const SiteFailure({
    required this.host,
    required this.url,
    this.title = '',
    required this.category,
    this.code,
    this.httpStatus,
    required this.failCount,
    required this.lastFailureAt,
    this.lastSuccessAt,
    this.manuallyAccessible = false,
  });

  final String host;
  final String url;
  final String title;
  final BrowserErrorCategory category;
  final String? code;
  final int? httpStatus;
  final int failCount;
  final DateTime lastFailureAt;
  final DateTime? lastSuccessAt;
  final bool manuallyAccessible;

  /// 简短状态标签
  String get label => switch (category) {
        BrowserErrorCategory.timeout => '访问超时',
        BrowserErrorCategory.dns => 'DNS 解析失败',
        BrowserErrorCategory.certificate => '证书错误',
        BrowserErrorCategory.http => 'HTTP ${httpStatus ?? ''} 无法访问',
        BrowserErrorCategory.network => '连接失败',
        BrowserErrorCategory.blocked => '访问被拦截',
        BrowserErrorCategory.webviewInit => '浏览器初始化失败',
        BrowserErrorCategory.unknown => '无法访问',
      };

  bool get repeated => failCount >= 3;

  SiteFailure copyWith({
    String? url,
    String? title,
    BrowserErrorCategory? category,
    String? code,
    int? httpStatus,
    int? failCount,
    DateTime? lastFailureAt,
    DateTime? lastSuccessAt,
    bool? manuallyAccessible,
  }) =>
      SiteFailure(
        host: host,
        url: url ?? this.url,
        title: title ?? this.title,
        category: category ?? this.category,
        code: code ?? this.code,
        httpStatus: httpStatus ?? this.httpStatus,
        failCount: failCount ?? this.failCount,
        lastFailureAt: lastFailureAt ?? this.lastFailureAt,
        lastSuccessAt: lastSuccessAt ?? this.lastSuccessAt,
        manuallyAccessible: manuallyAccessible ?? this.manuallyAccessible,
      );

  Map<String, dynamic> toJson() => {
        'host': host,
        'url': url,
        'title': title,
        'category': category.name,
        'code': code,
        'httpStatus': httpStatus,
        'failCount': failCount,
        'lastFailureAt': lastFailureAt.millisecondsSinceEpoch,
        'lastSuccessAt': lastSuccessAt?.millisecondsSinceEpoch,
        'manuallyAccessible': manuallyAccessible,
      };

  static SiteFailure? fromJson(Map<String, dynamic> json) {
    final host = (json['host'] ?? '').toString();
    if (host.isEmpty) return null;
    final cat = BrowserErrorCategory.values.firstWhere(
      (c) => c.name == json['category'],
      orElse: () => BrowserErrorCategory.unknown,
    );
    return SiteFailure(
      host: host,
      url: (json['url'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      category: cat,
      code: json['code']?.toString(),
      httpStatus: (json['httpStatus'] as num?)?.toInt(),
      failCount: (json['failCount'] as num?)?.toInt() ?? 1,
      lastFailureAt: DateTime.fromMillisecondsSinceEpoch(
        (json['lastFailureAt'] as num?)?.toInt() ?? 0,
      ),
      lastSuccessAt: json['lastSuccessAt'] == null
          ? null
          : DateTime.fromMillisecondsSinceEpoch((json['lastSuccessAt'] as num).toInt()),
      manuallyAccessible: json['manuallyAccessible'] as bool? ?? false,
    );
  }
}

class SiteHealthState {
  const SiteHealthState({this.records = const {}, this.retentionDays = 7});

  final Map<String, SiteFailure> records;

  /// 失败状态有效期（天）；超过后置灰减弱但仍保留记录
  final int retentionDays;

  SiteFailure? failureFor(String url) {
    final host = Uri.tryParse(url)?.host.toLowerCase() ?? '';
    if (host.isEmpty) return null;
    final r = records[host];
    if (r == null) return null;
    if (r.manuallyAccessible) return null;
    final age = DateTime.now().difference(r.lastFailureAt);
    if (age.inDays > retentionDays) return null;
    return r;
  }
}

class SiteHealthNotifier extends StateNotifier<SiteHealthState> {
  SiteHealthNotifier() : super(const SiteHealthState());

  static const String _storageKey = 'browser_site_health';

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_storageKey);
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return;
      final map = <String, SiteFailure>{};
      decoded.forEach((k, v) {
        if (v is Map) {
          final rec = SiteFailure.fromJson(Map<String, dynamic>.from(v));
          if (rec != null) map[k.toString()] = rec;
        }
      });
      state = SiteHealthState(records: map, retentionDays: state.retentionDays);
    } catch (_) {}
  }

  Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = jsonEncode(
        state.records.map((k, v) => MapEntry(k, v.toJson())),
      );
      await prefs.setString(_storageKey, raw);
    } catch (_) {}
  }

  Future<void> recordFailure({
    required String url,
    required BrowserErrorCategory category,
    String title = '',
    String? code,
    int? httpStatus,
  }) async {
    final host = Uri.tryParse(url)?.host.toLowerCase() ?? '';
    if (host.isEmpty) return;
    final prev = state.records[host];
    final next = SiteFailure(
      host: host,
      url: url,
      title: title.isNotEmpty ? title : (prev?.title ?? ''),
      category: category,
      code: code,
      httpStatus: httpStatus,
      failCount: (prev?.failCount ?? 0) + 1,
      lastFailureAt: DateTime.now(),
      lastSuccessAt: prev?.lastSuccessAt,
      manuallyAccessible: false,
    );
    state = SiteHealthState(
      records: {...state.records, host: next},
      retentionDays: state.retentionDays,
    );
    await _persist();
  }

  Future<void> recordSuccess(String url, {String title = ''}) async {
    final host = Uri.tryParse(url)?.host.toLowerCase() ?? '';
    if (host.isEmpty) return;
    final prev = state.records[host];
    if (prev == null) return;
    final next = prev.copyWith(
      lastSuccessAt: DateTime.now(),
      manuallyAccessible: false,
      title: title.isNotEmpty ? title : prev.title,
    );
    state = SiteHealthState(
      records: {...state.records, host: next},
      retentionDays: state.retentionDays,
    );
    await _persist();
  }

  Future<void> markAccessible(String url) async {
    final host = Uri.tryParse(url)?.host.toLowerCase() ?? '';
    final prev = state.records[host];
    if (prev == null) return;
    state = SiteHealthState(
      records: {...state.records, host: prev.copyWith(manuallyAccessible: true)},
      retentionDays: state.retentionDays,
    );
    await _persist();
  }

  Future<void> clear(String url) async {
    final host = Uri.tryParse(url)?.host.toLowerCase() ?? '';
    if (!state.records.containsKey(host)) return;
    final map = {...state.records}..remove(host);
    state = SiteHealthState(records: map, retentionDays: state.retentionDays);
    await _persist();
  }
}

final siteHealthProvider =
    StateNotifierProvider<SiteHealthNotifier, SiteHealthState>(
  (ref) => SiteHealthNotifier(),
);
