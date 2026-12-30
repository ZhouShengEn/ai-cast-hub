import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../data/browser_dao.dart';
import '../models/tab.dart';
import '../models/video.dart';
import 'browser_dependencies.dart';

/// 标签页管理 Provider
///
/// 标签状态（URL、标题、滚动位置、历史栈、视频识别结果）与 WebView 实例解耦，
/// WebView 只挂载当前活动标签，切换标签时不重建已加载页面。
class TabManagerProvider extends StateNotifier<TabManagerState> {
  TabManagerProvider(this._dao) : super(const TabManagerState());

  final BrowserDao _dao;
  static const _uuid = Uuid();

  BrowserTab? get activeTab {
    for (final tab in state.tabs) {
      if (tab.id == state.activeId) return tab;
    }
    return state.tabs.isEmpty ? null : state.tabs.last;
  }

  BrowserTab? tab(String id) {
    for (final tab in state.tabs) {
      if (tab.id == id) return tab;
    }
    return null;
  }

  Future<void> restore() async {
    final tabs = await _dao.getTabs();
    if (tabs.isEmpty) {
      final tab = _newTab();
      state = TabManagerState(tabs: [tab], activeId: tab.id);
      await persist();
      return;
    }
    final active = tabs.firstWhere(
      (t) => t.isActive,
      orElse: () => tabs.first,
    );
    state = TabManagerState(tabs: tabs, activeId: active.id);
  }

  BrowserTab _newTab({String url = '', String title = '新标签页'}) => BrowserTab(
        id: _uuid.v4(),
        url: url,
        title: title,
        loadState: url.isEmpty ? TabLoadState.idle : TabLoadState.loading,
        historyStack: url.isEmpty ? const [] : [url],
        historyIndex: url.isEmpty ? -1 : 0,
        position: state.tabs.length,
        isActive: true,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

  Future<BrowserTab> createTab({
    String url = '',
    String title = '新标签页',
    bool activate = true,
  }) async {
    final tab = _newTab(url: url, title: title);
    final next = [
      ...state.tabs.map((t) => t.copyWith(isActive: false)),
      tab.copyWith(isActive: activate),
    ];
    state = TabManagerState(
      tabs: next,
      activeId: activate ? tab.id : state.activeId,
    );
    await persist();
    return tab;
  }

  Future<void> activate(String id) async {
    if (!state.tabs.any((t) => t.id == id)) return;
    state = TabManagerState(
      tabs: [
        for (final t in state.tabs) t.copyWith(isActive: t.id == id),
      ],
      activeId: id,
    );
    await persist();
  }

  Future<void> closeTab(String id) async {
    final remaining = state.tabs.where((t) => t.id != id).toList();
    if (remaining.isEmpty) {
      final fresh = _newTab();
      state = TabManagerState(tabs: [fresh], activeId: fresh.id);
    } else {
      final nextActive = state.activeId == id ? remaining.last.id : state.activeId;
      state = TabManagerState(
        tabs: [
          for (var i = 0; i < remaining.length; i++)
            remaining[i].copyWith(position: i, isActive: remaining[i].id == nextActive),
        ],
        activeId: nextActive,
      );
    }
    await persist();
  }

  Future<void> closeOthers(String id) async {
    final keep = state.tabs.where((t) => t.id == id).toList();
    if (keep.isEmpty) return;
    state = TabManagerState(
      tabs: [keep.first.copyWith(position: 0, isActive: true)],
      activeId: id,
    );
    await persist();
  }

  Future<void> closeAll() async {
    final fresh = _newTab();
    state = TabManagerState(tabs: [fresh], activeId: fresh.id);
    await persist();
  }

  Future<void> reorder(int oldIndex, int newIndex) async {
    final list = [...state.tabs];
    if (oldIndex < 0 || oldIndex >= list.length) return;
    final item = list.removeAt(oldIndex);
    final target = newIndex > oldIndex ? newIndex - 1 : newIndex;
    list.insert(target.clamp(0, list.length), item);
    state = TabManagerState(
      tabs: [
        for (var i = 0; i < list.length; i++) list[i].copyWith(position: i),
      ],
      activeId: state.activeId,
    );
    await persist();
  }

  /// 更新标签页运行时状态（不立即写库，由 persist() 在切换/退出时统一落盘）
  void updateTab(
    String id, {
    String? url,
    String? title,
    String? favicon,
    int? scrollY,
    TabLoadState? loadState,
    String? errorMessage,
    String? errorCode,
    List<DetectedVideo>? videos,
  }) {
    state = state.copyWith(
      tabs: [
        for (final t in state.tabs)
          if (t.id == id)
            t.copyWith(
              url: url,
              title: title,
              favicon: favicon,
              scrollY: scrollY,
              loadState: loadState,
              errorMessage: errorMessage,
              errorCode: errorCode,
              videos: videos,
              updatedAt: DateTime.now(),
            )
          else
            t,
      ],
    );
  }

  /// 记录一次导航并维护标签页自己的历史栈
  void recordNavigation(String id, String url) {
    state = state.copyWith(
      tabs: [
        for (final t in state.tabs)
          if (t.id == id) _pushHistory(t, url)
          else t,
      ],
    );
  }

  BrowserTab _pushHistory(BrowserTab tab, String url) {
    final stack = [...tab.historyStack];
    final truncated = tab.historyIndex >= 0
        ? stack.sublist(0, tab.historyIndex + 1)
        : <String>[];
    if (truncated.isEmpty || truncated.last != url) {
      truncated.add(url);
    }
    return tab.copyWith(
      url: url,
      historyStack: truncated,
      historyIndex: truncated.length - 1,
      loadState: TabLoadState.loading,
      errorMessage: null,
      errorCode: null,
    );
  }

  String? goBack(String id) {
    final tab = state.tabs.firstWhere(
      (t) => t.id == id,
      orElse: () => BrowserTab(id: id, url: ''),
    );
    if (!tab.canGoBack) return null;
    final index = tab.historyIndex - 1;
    final url = tab.historyStack[index];
    state = state.copyWith(
      tabs: [
        for (final t in state.tabs)
          if (t.id == id)
            t.copyWith(
              url: url,
              historyIndex: index,
              loadState: TabLoadState.loading,
              errorMessage: null,
            )
          else t,
      ],
    );
    return url;
  }

  String? goForward(String id) {
    final tab = state.tabs.firstWhere(
      (t) => t.id == id,
      orElse: () => BrowserTab(id: id, url: ''),
    );
    if (!tab.canGoForward) return null;
    final index = tab.historyIndex + 1;
    final url = tab.historyStack[index];
    state = state.copyWith(
      tabs: [
        for (final t in state.tabs)
          if (t.id == id)
            t.copyWith(
              url: url,
              historyIndex: index,
              loadState: TabLoadState.loading,
              errorMessage: null,
            )
          else t,
      ],
    );
    return url;
  }

  /// 应用退出或页面暂停时保存全部标签页状态
  Future<void> persist() => _dao.saveTabs(state.tabs);
}

class TabManagerState {
  const TabManagerState({this.tabs = const [], this.activeId});

  final List<BrowserTab> tabs;
  final String? activeId;

  TabManagerState copyWith({List<BrowserTab>? tabs, String? activeId}) =>
      TabManagerState(
        tabs: tabs ?? this.tabs,
        activeId: activeId ?? this.activeId,
      );

  BrowserTab? activeTab() {
    for (final t in tabs) {
      if (t.id == activeId) return t;
    }
    return tabs.isEmpty ? null : tabs.last;
  }
}

final tabManagerProvider =
    StateNotifierProvider<TabManagerProvider, TabManagerState>(
  (ref) => TabManagerProvider(ref.watch(browserDaoProvider)),
);
