import 'package:dio/dio.dart';

/// 搜索引擎网络可达性判定
///
/// 国内无代理/VPN 环境下 Google 通常不可达，此时自动使用百度作为默认引擎；
/// 网络恢复可达后自动切回 Google。用户手动选择引擎后停止自动切换。
class SearchReachability {
  SearchReachability({
    Dio? dio,
    this.cacheTtl = const Duration(minutes: 3),
    Future<bool> Function()? probe,
    this.endpoint = 'https://www.google.com/generate_204',
  })  : _dio = dio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 2),
              receiveTimeout: const Duration(seconds: 2),
            )),
        _probe = probe;

  final Dio _dio;
  final Future<bool> Function()? _probe;
  final Duration cacheTtl;
  final String endpoint;

  bool? _cached;
  DateTime? _checkedAt;

  /// Google 是否可达（带短缓存，避免每次输入都探测）
  Future<bool> isGoogleReachable({bool force = false}) async {
    final checkedAt = _checkedAt;
    if (!force && _cached != null && checkedAt != null) {
      if (DateTime.now().difference(checkedAt) < cacheTtl) return _cached!;
    }
    final probe = _probe;
    final result = probe != null ? await probe() : await _probeHttp();
    _cached = result;
    _checkedAt = DateTime.now();
    return result;
  }

  Future<bool> _probeHttp() async {
    try {
      final response = await _dio.get<dynamic>(
        endpoint,
        options: Options(
          followRedirects: false,
          validateStatus: (status) => status != null && status < 500,
          headers: {'Cache-Control': 'no-cache'},
        ),
      );
      final code = response.statusCode ?? 0;
      // Google generate_204 正常返回 204；部分网络会返回 200/302 到 consent 页，
      // 只要不是 4xx/5xx 且不是 captive portal 的 HTML 响应即视为可达。
      if (code >= 400) return false;
      final data = response.data;
      if (data is String && data.trimLeft().startsWith('<!')) return false;
      return code == 204 || code == 200 || code == 301 || code == 302;
    } catch (_) {
      return false;
    }
  }

  /// 无 VPN / Google 不可达时默认百度，可达时默认 Google
  static String recommendedEngineId(bool googleReachable) =>
      googleReachable ? 'google' : 'baidu';

  /// 推荐默认引擎（忽略缓存探测一次）
  Future<String> recommendedEngine({bool force = false}) async =>
      recommendedEngineId(await isGoogleReachable(force: force));

  void invalidate() {
    _cached = null;
    _checkedAt = null;
  }
}
