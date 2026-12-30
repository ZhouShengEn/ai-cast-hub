import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/browser_dao.dart';
import '../models/search_engine.dart';
import '../services/search_engine_service.dart';
import 'browser_dependencies.dart';

/// 搜索引擎配置 Provider（地址模板全部来自 SQLite）
class SearchEngineProvider extends StateNotifier<List<SearchEngine>> {
  SearchEngineProvider(this._dao, this._service) : super(const []);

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

  Future<void> setDefault(String id) async {
    await _dao.setDefaultEngine(id);
    await load(includeDisabled: true);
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
    ref.watch(browserDaoProvider),
    ref.watch(searchEngineServiceProvider),
  ),
);
