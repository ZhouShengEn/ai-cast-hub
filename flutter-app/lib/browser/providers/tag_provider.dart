import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../data/browser_dao.dart';
import '../models/bookmark.dart';
import 'browser_dependencies.dart';

/// 标签管理 Provider
class TagProvider extends StateNotifier<List<BrowserTag>> {
  TagProvider(this._dao) : super(const []);

  final BrowserDao _dao;
  static const _uuid = Uuid();

  Future<void> load() async {
    state = await _dao.getTags();
  }

  Future<String> add(String name, {String color = '#2196F3'}) async {
    final trimmed = name.trim();
    final existing = state.firstWhere(
      (t) => t.name.toLowerCase() == trimmed.toLowerCase(),
      orElse: () => const BrowserTag(id: '', name: ''),
    );
    if (existing.id.isNotEmpty) return existing.id;
    final tag = BrowserTag(
      id: _uuid.v4(),
      name: trimmed,
      color: color,
      sortOrder: state.length,
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    );
    await _dao.upsertTag(tag);
    await load();
    return tag.id;
  }

  Future<void> rename(String id, String name, {String? color}) async {
    final tag = state.firstWhere((t) => t.id == id);
    await _dao.upsertTag(tag.copyWith(
      name: name.trim(),
      color: color,
      updatedAt: DateTime.now(),
    ));
    await load();
  }

  /// 删除标签仅解除书签关联，不删除书签
  Future<void> delete(String id) async {
    await _dao.deleteTag(id);
    await load();
  }

  Future<void> reorder(List<String> orderedIds) async {
    await _dao.reorderTags(orderedIds);
    await load();
  }
}

final tagProvider = StateNotifierProvider<TagProvider, List<BrowserTag>>(
  (ref) => TagProvider(ref.watch(browserDaoProvider)),
);
