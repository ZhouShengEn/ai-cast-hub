import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 广告拦截统计（页面 / 当前标签 / 累计）
class AdBlockState {
  const AdBlockState({
    this.totalRemoved = 0,
    this.pageRemoved = 0,
    this.pageUrl = '',
    this.lastSamples = const [],
  });

  final int totalRemoved;
  final int pageRemoved;
  final String pageUrl;
  final List<String> lastSamples;

  AdBlockState copyWith({
    int? totalRemoved,
    int? pageRemoved,
    String? pageUrl,
    List<String>? lastSamples,
  }) =>
      AdBlockState(
        totalRemoved: totalRemoved ?? this.totalRemoved,
        pageRemoved: pageRemoved ?? this.pageRemoved,
        pageUrl: pageUrl ?? this.pageUrl,
        lastSamples: lastSamples ?? this.lastSamples,
      );
}

class AdBlockNotifier extends StateNotifier<AdBlockState> {
  AdBlockNotifier() : super(const AdBlockState());

  /// 页面切换时重置当前页面计数
  void onPageChanged(String pageUrl) {
    state = state.copyWith(pageUrl: pageUrl, pageRemoved: 0, lastSamples: const []);
  }

  /// 记录一次广告清除结果；返回本次是否确实清除了广告（用于轻提示）
  bool recordRemoved(String pageUrl, int removed, List<String> samples) {
    if (removed <= 0) return false;
    final samePage = state.pageUrl == pageUrl;
    state = state.copyWith(
      totalRemoved: state.totalRemoved + removed,
      pageRemoved: (samePage ? state.pageRemoved : 0) + removed,
      pageUrl: pageUrl,
      lastSamples: [
        ...samples,
        ...state.lastSamples,
      ].take(20).toList(growable: false),
    );
    return true;
  }

  void reset() => state = const AdBlockState();
}

final adBlockProvider = StateNotifierProvider<AdBlockNotifier, AdBlockState>(
  (ref) => AdBlockNotifier(),
);
