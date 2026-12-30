import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/search_engine.dart';
import '../services/search_engine_service.dart';
import 'browser_dependencies.dart';
import 'browser_settings_provider.dart';

/// 搜索引擎配置 Provider（地址模板全部来自 SQLite）
class SearchEngineProvider extends StateNotifier<List<SearchEngine>> {
  SearchEngineProvider(this._ref, this._dao, this._service) : super(const []);

  final Ref _ref;
  final BrowserDao _dao;
  final SearchEngineService _service;

  Future<void> load({bool includeDisabled = false}) async {
    await _dao.seedDefaultEngines();
    state = await _dao.getEngines(includeDisabled: includeDisabled);
  }

  Future<SearchEngine?> defaultEngine() => _service.defaultEngine();

  Future<BrowserNavigationTarget> resolveInput(
    String input, {
    String? engineId,
  }) =>
      _service.resolveInput(input, engineId: engineId);

  Future<void> save(SearchEngine engine) async {
    await _dao.upsertEngine(engine);
    await load(includeDisabled: true);
  }

  Future<void> setDefault(String id, {bool manual = true}) async {
    await _dao.setDefaultEngine(id);
    if (manual) {
      final notifier = _ref.read(browserSettingsProvider.notifier);
      await notifier.update(
        notifier.state.copyWith(
          defaultEngineId: id,
          autoDefaultEngine: false,
        ),
      );
    }
    await load(includeDisabled: true);
  }

  /// 恢复自动策略：随网络状态在无 VPN 百度 / 可用 Google 之间切换
  Future<void> restoreAutoDefault() async {
    final notifier = _ref.read(browserSettingsProvider.notifier);
    await notifier.update(notifier.state.copyWith(autoDefaultEngine: true));
  }

  /// 根据 Google 可达性自动选择默认引擎：无 VPN 用百度，可用 Google。
  /// 用户手动指定过默认引擎（autoDefaultEngine == false）时不干预。
  Future<String?> syncAutoDefault({bool force = false}) async {
    final settingsNotifier = _ref.read(browserSettingsProvider.notifier);
    final settings = settingsNotifier.current;
    if (!settings.autoDefaultEngine) return settings.defaultEngineId;

    final reachability = _ref.read(searchReachabilityProvider);
    final recommended = await reachability.recommendedEngine(force: force);
    final engines = await _dao.getEngines();
    if (!engines.any((e) => e.id == recommended && e.enabled)) return null;

    final current = engines.where((e) => e.isDefault);
    if (current.length == 1 && current.first.id == recommended) {
      return recommended;
    }
    await _dao.setDefaultEngine(recommended);
    await settingsNotifier.update(settings.copyWith(defaultEngineId: recommended));
    await load();
    return recommended;
  }

  Future<void> delete(String id) async {
    await _dao.deleteEngine(id);
    await load(includeDisabled: true);
  }

  Future<void> reorder(List<String> orderedIds) async {
    await _dao.reorderEngines(orderedIds);
    await load(includeDisabled: true);
  }
}

final searchEngineProvider =
    StateNotifierProvider<SearchEngineProvider, List<SearchEngine>>(
  (ref) => SearchEngineProvider(
    ref,
    ref.watch(browserDaoProvider),
    ref.watch(searchEngineServiceProvider),
  ),
);
