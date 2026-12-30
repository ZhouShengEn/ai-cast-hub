import 'dart:async' show unawaited;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/bookmark.dart';
import '../models/history.dart';
import '../models/search_engine.dart';
import '../models/video.dart';
import '../providers/browser_dependencies.dart';
import '../providers/browser_home_provider.dart';
import '../providers/browser_init_provider.dart';
import '../providers/browser_settings_provider.dart';
import '../providers/history_provider.dart';
import '../providers/search_engine_provider.dart';
import '../providers/tag_provider.dart';
import '../services/browser_fallback.dart';
import '../services/url_parser.dart';
import '../widgets/browser_ui.dart';
import 'browser_args.dart';

/// 浏览器首页：醒目搜索框 + 搜索引擎切换 + 搜索历史 + 常用网站 + 标签/最近访问/视频收藏/下载入口
class BrowserHomeScreen extends ConsumerStatefulWidget {
  const BrowserHomeScreen({super.key});

  @override
  ConsumerState<BrowserHomeScreen> createState() => _BrowserHomeScreenState();
}

class _BrowserHomeScreenState extends ConsumerState<BrowserHomeScreen>
    with WidgetsBindingObserver {
  final TextEditingController _inputCtrl = TextEditingController();
  final FocusNode _focusNode = FocusNode();
  List<String> _suggestions = [];
  bool _showSuggestions = false;
  bool _submitting = false;
  bool _scrolled = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(() async {
      ref.read(browserInitProvider);
      await Future.wait([
        ref.read(browserHomeProvider.notifier).load(),
        ref.read(searchEngineProvider.notifier).load(),
        ref.read(tagProvider.notifier).load(),
        ref.read(historyProvider.notifier).refreshBrowse(),
      ]);
    });
    _focusNode.addListener(() {
      if (!_focusNode.hasFocus && mounted) {
        setState(() => _showSuggestions = false);
      }
    });
    _inputCtrl.addListener(_updateSuggestions);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // 从后台返回时重新判定 VPN / Google 可达性，无 VPN 自动回落百度
      ref.read(searchReachabilityProvider).invalidate();
      unawaited(
        ref.read(searchEngineProvider.notifier).syncAutoDefault(force: true),
      );
    }
  }

  Future<void> _updateSuggestions() async {
    final text = _inputCtrl.text.trim();
    if (text.isEmpty) {
      if (mounted) setState(() => _suggestions = []);
      return;
    }
    final enabled = ref.read(browserSettingsProvider).searchSuggestionsEnabled;
    final items = await ref
        .read(browserHomeProvider.notifier)
        .suggestions(text, network: enabled);
    if (mounted) {
      setState(() {
        _suggestions = items;
        _showSuggestions = items.isNotEmpty;
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _inputCtrl.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  Future<void> _submit([String? override]) async {
    final text = (override ?? _inputCtrl.text).trim();
    if (text.isEmpty || _submitting) return;
    setState(() {
      _submitting = true;
      _showSuggestions = false;
    });
    try {
      final target = await ref
          .read(searchEngineProvider.notifier)
          .resolveInput(text);
      if (target.isSearch && target.keyword != null) {
        await ref
            .read(historyProvider.notifier)
            .recordSearch(target.keyword!, target.engineId ?? '');
      }
      _inputCtrl.clear();
      _focusNode.unfocus();
      if (!mounted) return;
      Navigator.pushNamed(
        context,
        '/browser/view',
        arguments: BrowserViewArgs(url: target.url, newTab: true),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _openUrl(String url, {String? title}) async {
    if (!mounted) return;
    Navigator.pushNamed(
      context,
      '/browser/view',
      arguments: BrowserViewArgs(url: url, title: title, newTab: true),
    );
  }

  @override
  Widget build(BuildContext context) {
    final home = ref.watch(browserHomeProvider);
    final engines = ref.watch(searchEngineProvider);
    final settings = ref.watch(browserSettingsProvider);
    final defaultEngine = home.defaultEngine;
    final palette = AppPalette.of(context);

    final searching = _showSuggestions && _suggestions.isNotEmpty;
    return Scaffold(
      appBar: _buildAppBar(context, home.activeDownloads, palette),
      body: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.translucent,
          onTap: () => _focusNode.unfocus(),
          child: NotificationListener<ScrollNotification>(
            onNotification: (notification) {
              final scrolled = notification.metrics.pixels > 4;
              if (scrolled != _scrolled && mounted) {
                setState(() => _scrolled = scrolled);
              }
              return false;
            },
            child: ListView(
              key: const PageStorageKey('browser_home_list'),
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceLg,
                AppTokens.screenPadding,
                40,
              ),
              children: [
                _buildSearchHero(palette),
                if (searching) ...[
                  const SizedBox(height: AppTokens.spaceMd),
                  _buildSuggestionsOverlay(settings.autocompleteEnabled),
                ] else ...[
                  const SizedBox(height: AppTokens.spaceLg + 4),
                  _buildEngineSwitcher(engines, defaultEngine, settings.autoDefaultEngine),
                  if (home.searchHistory.isNotEmpty) ...[
                    const SizedBox(height: AppTokens.sectionGap),
                    _buildSearchHistory(home.searchHistory),
                  ],
                  _sectionGap(),
                  AppSectionHeader(
                    title: '常用网站',
                    actionLabel: '全部书签',
                    onAction: () => Navigator.pushNamed(context, '/browser/bookmarks'),
                  ),
                  const SizedBox(height: AppTokens.headerGap),
                  if (home.quickSites.isEmpty)
                    _compactHint(Icons.bookmark_border, '添加书签后，常用网站会出现在这里')
                  else
                    _buildFrequentGrid(home.quickSites),
                  _sectionGap(),
                  const AppSectionHeader(title: '快捷入口'),
                  const SizedBox(height: AppTokens.headerGap),
                  _buildQuickEntries(),
                  if (home.tags.isNotEmpty) ...[
                    _sectionGap(),
                    AppSectionHeader(
                      title: '标签',
                      actionLabel: '管理',
                      onAction: () => Navigator.pushNamed(context, '/browser/tags'),
                    ),
                    const SizedBox(height: AppTokens.headerGap),
                    Wrap(
                      spacing: AppTokens.spaceSm,
                      runSpacing: AppTokens.spaceSm,
                      children: home.tags.map((tag) {
                        final color = AppPalette.parseHex(tag.color);
                        return AppChip(
                          label: tag.name,
                          icon: Icons.label_outlined,
                          color: color,
                          onTap: () => Navigator.pushNamed(
                            context,
                            '/browser/bookmarks',
                            arguments: BrowserBookmarksArgs(tagId: tag.id),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                  if (home.recentVisits.isNotEmpty) ...[
                    _sectionGap(),
                    AppSectionHeader(
                      title: '最近访问',
                      actionLabel: '查看全部',
                      onAction: () => Navigator.pushNamed(context, '/browser/history'),
                    ),
                    const SizedBox(height: AppTokens.headerGap),
                    ...home.recentVisits.take(6).map(_buildRecentTile),
                  ],
                  if (home.favoriteVideos.isNotEmpty) ...[
                    _sectionGap(),
                    AppSectionHeader(
                      title: '视频收藏',
                      actionLabel: '更多',
                      onAction: () => Navigator.pushNamed(context, '/browser/history'),
                    ),
                    const SizedBox(height: AppTokens.headerGap),
                    _buildFavoriteVideos(home.favoriteVideos),
                  ],
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _sectionGap() => const SizedBox(height: AppTokens.sectionGap);

  Widget _compactHint(IconData icon, String text) {
    final palette = AppPalette.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceMd,
        vertical: AppTokens.spaceLg,
      ),
      decoration: BoxDecoration(
        color: palette.surfaceMuted.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(AppTokens.radiusControl),
      ),
      child: Row(
        children: [
          Icon(icon, size: AppTokens.iconMd, color: palette.textTertiary),
          const SizedBox(width: AppTokens.spaceSm),
          Expanded(
            child: Text(
              text,
              style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textTertiary),
            ),
          ),
        ],
      ),
    );
  }

  PreferredSizeWidget _buildAppBar(
    BuildContext context,
    int activeDownloads,
    AppPalette palette,
  ) {
    return AppBar(
      toolbarHeight: 56,
      centerTitle: false,
      titleSpacing: AppTokens.screenPadding,
      title: Text(
        '浏览器',
        style: TextStyle(
          fontSize: AppTokens.textTitleLg,
          fontWeight: AppTokens.weightSemiBold,
          color: palette.textPrimary,
        ),
      ),
      flexibleSpace: ClipRect(
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
          child: AnimatedContainer(
            duration: AppTokens.motionNormal,
            curve: AppTokens.motionCurve,
            decoration: BoxDecoration(
              color: _scrolled ? palette.glass : Colors.transparent,
              border: Border(
                bottom: BorderSide(
                  color: _scrolled ? palette.border : Colors.transparent,
                ),
              ),
            ),
          ),
        ),
      ),
      actions: [
        AppIconButton(
          icon: Icons.download_outlined,
          badgeCount: activeDownloads,
          tooltip: '下载管理',
          onPressed: () => Navigator.pushNamed(context, '/browser/downloads'),
        ),
        AppIconButton(
          icon: Icons.history,
          tooltip: '历史记录',
          onPressed: () => Navigator.pushNamed(context, '/browser/history'),
        ),
        AppIconButton(
          icon: Icons.settings_outlined,
          tooltip: '浏览器设置',
          onPressed: () => Navigator.pushNamed(context, '/browser/settings'),
        ),
        const SizedBox(width: AppTokens.spaceXs),
      ],
    );
  }

  Widget _buildSearchHero(AppPalette palette) {
    final focused = _focusNode.hasFocus;
    return AnimatedContainer(
      duration: AppTokens.motionFast,
      curve: AppTokens.motionCurve,
      height: 56,
      padding: const EdgeInsets.fromLTRB(
        AppTokens.spaceLg,
        0,
        AppTokens.spaceSm,
        0,
      ),
      decoration: BoxDecoration(
        color: palette.surfaceElevated,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: focused ? palette.primary : palette.border,
          width: focused ? 1.3 : 1,
        ),
        boxShadow: AppTokens.shadows(
          palette.shadowBase,
          raised: focused,
        ),
      ),
      child: Row(
        children: [
          Icon(
            Icons.search_rounded,
            size: 21,
            color: focused ? palette.primary : palette.textTertiary,
          ),
          const SizedBox(width: AppTokens.spaceMd),
          Expanded(
            child: TextField(
              controller: _inputCtrl,
              focusNode: _focusNode,
              keyboardType: TextInputType.url,
              textInputAction: TextInputAction.search,
              style: TextStyle(
                fontSize: AppTokens.textBody,
                color: palette.textPrimary,
              ),
              decoration: InputDecoration(
                isDense: true,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                hintText: '搜索或输入网址',
                hintStyle: TextStyle(
                  fontSize: AppTokens.textBody,
                  color: palette.textTertiary,
                ),
              ),
              onSubmitted: (_) => _submit(),
            ),
          ),
          if (_inputCtrl.text.isNotEmpty)
            IconButton(
              visualDensity: VisualDensity.compact,
              constraints: const BoxConstraints(minWidth: 34, minHeight: 34),
              padding: EdgeInsets.zero,
              tooltip: '清空输入',
              icon: Icon(Icons.close, size: 17, color: palette.textTertiary),
              onPressed: () {
                _inputCtrl.clear();
                _focusNode.requestFocus();
              },
            ),
          const SizedBox(width: AppTokens.spaceXs),
          _buildSubmitButton(),
        ],
      ),
    );
  }

  Widget _buildSubmitButton() {
    final palette = AppPalette.of(context);
    return AppPressable(
      onTap: _submitting ? null : () => _submit(),
      borderRadius: BorderRadius.circular(AppTokens.radiusPill),
      child: Container(
        width: 40,
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: palette.primary,
          shape: BoxShape.circle,
          boxShadow: [
            BoxShadow(
              color: palette.primary.withValues(alpha: 0.20),
              blurRadius: 10,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: _submitting
            ? const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            : const Icon(Icons.arrow_forward, size: 20, color: Colors.white),
      ),
    );
  }

  Widget _buildSuggestionsOverlay(bool autocomplete) {
    final palette = AppPalette.of(context);
    return AppCard(
      raised: true,
      padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceSm),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: _suggestions.take(6).map((item) {
          final isUrl = autocomplete && BrowserUrlParser.looksLikeUrl(item);
          final isHistory = ref
              .read(browserHomeProvider)
              .searchHistory
              .any((h) => h.keyword == item);
          return AppPressable(
            onTap: () => _submit(item),
            borderRadius: BorderRadius.circular(AppTokens.radiusSm),
            padding: const EdgeInsets.symmetric(
              horizontal: AppTokens.spaceMd,
              vertical: AppTokens.spaceSm + 2,
            ),
            child: Row(
              children: [
                Icon(
                  isUrl ? Icons.link : (isHistory ? Icons.history : Icons.search),
                  size: AppTokens.iconMd,
                  color: palette.textTertiary,
                ),
                const SizedBox(width: AppTokens.spaceMd),
                Expanded(
                  child: RichText(
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    text: TextSpan(
                      style: TextStyle(
                        fontSize: AppTokens.textBody,
                        color: palette.textPrimary,
                      ),
                      children: _highlightMatch(item, _inputCtrl.text.trim(), palette),
                    ),
                  ),
                ),
                if (isHistory)
                  const AppChip(
                    label: '历史',
                    compact: true,
                    selected: true,
                  ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  List<InlineSpan> _highlightMatch(String text, String query, AppPalette palette) {
    if (query.isEmpty) return [TextSpan(text: text)];
    final index = text.toLowerCase().indexOf(query.toLowerCase());
    if (index < 0) return [TextSpan(text: text)];
    return [
      TextSpan(text: text.substring(0, index)),
      TextSpan(
        text: text.substring(index, index + query.length),
        style: TextStyle(
          color: palette.primaryText,
          fontWeight: AppTokens.weightSemiBold,
        ),
      ),
      TextSpan(text: text.substring(index + query.length)),
    ];
  }

  Widget _buildEngineSwitcher(
    List<SearchEngine> engines,
    SearchEngine? defaultEngine,
    bool autoDefaultEngine,
  ) {
    final palette = AppPalette.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: AppTokens.spaceSm),
          child: Row(
            children: [
              Text(
                '搜索引擎',
                style: TextStyle(
                  fontSize: AppTokens.textCaption,
                  color: palette.textTertiary,
                ),
              ),
              const SizedBox(width: AppTokens.spaceSm),
              if (autoDefaultEngine)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: palette.primarySoft,
                    borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                  ),
                  child: Text(
                    '随网络自动',
                    style: TextStyle(
                      fontSize: 10,
                      color: palette.primaryText,
                      fontWeight: AppTokens.weightMedium,
                    ),
                  ),
                ),
            ],
          ),
        ),
        Stack(
          children: [
            SizedBox(
              height: 38,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(vertical: 1),
                itemCount: engines.length,
                separatorBuilder: (_, __) => const SizedBox(width: AppTokens.spaceSm),
                itemBuilder: (_, index) {
                  final engine = engines[index];
                  final selected = engine.id == defaultEngine?.id;
                  return AppChip(
                    label: engine.name,
                    selected: selected,
                    checkmark: selected,
                    compact: true,
                    leading: _engineMark(engine, selected, palette),
                    onTap: () async {
                      await ref.read(searchEngineProvider.notifier).setDefault(engine.id);
                      await ref.read(browserHomeProvider.notifier).load();
                    },
                  );
                },
              ),
            ),
            Positioned(
              right: 0,
              top: 0,
              bottom: 0,
              width: 24,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                      colors: [
                        palette.background.withValues(alpha: 0),
                        palette.background,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _engineMark(SearchEngine engine, bool selected, AppPalette palette) {
    final bg = switch (engine.id) {
      'google' => const Color(0xFFE8F0FE),
      'baidu' => const Color(0xFFE6F0FF),
      'bing' => const Color(0xFFE5F6F2),
      'duckduckgo' => const Color(0xFFFFEDE6),
      _ => palette.primarySoft,
    };
    final fg = switch (engine.id) {
      'google' => const Color(0xFF4285F4),
      'baidu' => const Color(0xFF2B6BFF),
      'bing' => const Color(0xFF008373),
      'duckduckgo' => const Color(0xFFDE5833),
      _ => palette.primaryText,
    };
    return Container(
      width: 20,
      height: 20,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: selected ? fg : bg,
        shape: BoxShape.circle,
      ),
      child: Text(
        engine.icon.length > 1 ? engine.icon.substring(0, 1) : engine.icon,
        style: TextStyle(
          fontSize: 11,
          fontWeight: AppTokens.weightSemiBold,
          color: selected ? Colors.white : fg,
        ),
      ),
    );
  }

  Widget _buildSearchHistory(List<SearchHistoryItem> history) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppSectionHeader(
          title: '搜索历史',
          actionLabel: '清空',
          onAction: () async {
            final confirmed = await showBrowserConfirm(
              context,
              title: '清空搜索历史',
              message: '将删除本机全部搜索历史，此操作无法撤销。',
              confirmText: '清空',
              danger: true,
            );
            if (confirmed) await ref.read(browserHomeProvider.notifier).clearSearchHistory();
          },
        ),
        const SizedBox(height: AppTokens.spaceSm),
        Wrap(
          spacing: AppTokens.spaceSm,
          runSpacing: AppTokens.spaceSm,
          children: history.take(12).map((item) {
            return AppChip(
              label: item.keyword,
              icon: Icons.history,
              compact: true,
              onTap: () => _submit(item.keyword),
              onDeleted: () =>
                  ref.read(browserHomeProvider.notifier).deleteSearchHistory(item.id),
              onLongPress: () => _showSearchHistoryMenu(item),
            );
          }).toList(),
        ),
      ],
    );
  }

  Future<void> _showSearchHistoryMenu(SearchHistoryItem item) async {
    await AppBottomSheet.show(
      context,
      title: item.keyword,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceLg, 0, AppTokens.spaceLg, AppTokens.spaceLg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _sheetAction(Icons.search, '搜索此关键词', () {
              Navigator.pop(context);
              _submit(item.keyword);
            }),
            _sheetAction(Icons.copy, '复制关键词', () async {
              Navigator.pop(context);
              await BrowserFallback.copyLink(item.keyword);
              if (mounted) AppToast.show(context, '已复制关键词');
            }),
            _sheetAction(Icons.delete_outline, '删除此条记录', () async {
              Navigator.pop(context);
              await ref.read(browserHomeProvider.notifier).deleteSearchHistory(item.id);
            }, danger: true),
            _sheetAction(Icons.delete_sweep_outlined, '清空全部搜索历史', () async {
              Navigator.pop(context);
              final confirmed = await showBrowserConfirm(
                context,
                title: '清空搜索历史',
                message: '将删除本机全部搜索历史，此操作无法撤销。',
                confirmText: '清空',
                danger: true,
              );
              if (confirmed) {
                await ref.read(browserHomeProvider.notifier).clearSearchHistory();
              }
            }, danger: true),
          ],
        ),
      ),
    );
  }

  Widget _sheetAction(IconData icon, String label, VoidCallback onTap,
      {bool danger = false}) {
    final palette = AppPalette.of(context);
    return AppPressable(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppTokens.radiusControl),
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceMd,
        vertical: AppTokens.spaceMd,
      ),
      child: Row(
        children: [
          Icon(icon, size: AppTokens.iconMd,
              color: danger ? palette.danger : palette.textSecondary),
          const SizedBox(width: AppTokens.spaceMd),
          Text(
            label,
            style: TextStyle(
              fontSize: AppTokens.textBody,
              color: danger ? palette.dangerText : palette.textPrimary,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFrequentGrid(List<Bookmark> sites) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = constraints.maxWidth >= 640 ? 6 : 4;
        return GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            mainAxisSpacing: AppTokens.spaceMd,
            crossAxisSpacing: AppTokens.spaceSm,
            childAspectRatio: 0.86,
          ),
          itemCount: sites.length,
          itemBuilder: (_, index) {
            final site = sites[index];
            return AppCard(
              padding: const EdgeInsets.symmetric(
                horizontal: AppTokens.spaceXs,
                vertical: AppTokens.spaceMd,
              ),
              onTap: () => _openUrl(site.url, title: site.title),
              onLongPress: () => _showSiteMenu(site),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  AppFavicon(
                    url: site.favicon,
                    title: site.title.isEmpty
                        ? (BrowserUrlParser.displayHost(site.url).isNotEmpty
                            ? BrowserUrlParser.displayHost(site.url)
                            : '网')
                        : site.title,
                    size: AppTokens.siteIconSize,
                    radius: AppTokens.radiusCard,
                  ),
                  const SizedBox(height: AppTokens.spaceSm),
                  Text(
                    site.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: AppTokens.textCaption,
                      color: AppPalette.of(context).textPrimary,
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _showSiteMenu(Bookmark site) async {
    await AppBottomSheet.show(
      context,
      title: site.title,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceLg, 0, AppTokens.spaceLg, AppTokens.spaceLg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _sheetAction(Icons.open_in_new, '打开网站', () {
              Navigator.pop(context);
              _openUrl(site.url, title: site.title);
            }),
            _sheetAction(Icons.copy, '复制网址', () async {
              Navigator.pop(context);
              await BrowserFallback.copyLink(site.url);
              if (mounted) AppToast.show(context, '已复制网址');
            }),
            _sheetAction(Icons.bookmark_border, '管理全部书签', () {
              Navigator.pop(context);
              Navigator.pushNamed(context, '/browser/bookmarks');
            }),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickEntries() {
    final entries = <MapEntry<String, IconData>, VoidCallback>{
      const MapEntry('标签页', Icons.tab): () => Navigator.pushNamed(context, '/browser/tabs'),
      const MapEntry('书签', Icons.bookmark_border): () => Navigator.pushNamed(context, '/browser/bookmarks'),
      const MapEntry('浏览历史', Icons.history): () => Navigator.pushNamed(context, '/browser/history'),
      const MapEntry('下载管理', Icons.download_outlined): () => Navigator.pushNamed(context, '/browser/downloads'),
    };
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        separatorBuilder: (_, __) => const SizedBox(width: AppTokens.spaceSm),
        itemCount: entries.length,
        itemBuilder: (_, index) {
          final entry = entries.entries.elementAt(index);
          return AppChip(
            label: entry.key.key,
            icon: entry.key.value,
            compact: true,
            onTap: entry.value,
          );
        },
      ),
    );
  }

  Widget _buildRecentTile(BrowserHistoryItem item) {
    final palette = AppPalette.of(context);
    final host = BrowserUrlParser.displayHost(item.url);
    return AppCard(
      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceMd,
        vertical: AppTokens.spaceSm + 2,
      ),
      onTap: () => _openUrl(item.url, title: item.title),
      child: Row(
        children: [
          AppFavicon(
            title: item.title.isEmpty ? host : item.title,
            size: 40,
            radius: AppTokens.radiusSm,
          ),
          const SizedBox(width: AppTokens.spaceMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.title.isEmpty ? host : item.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textBody,
                    fontWeight: AppTokens.weightMedium,
                    color: palette.textPrimary,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceXs),
                Text(
                  '$host · ${formatRelativeTime(item.visitedAt)}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: palette.textTertiary,
                  ),
                ),
              ],
            ),
          ),
          AppIconButton(
            icon: Icons.more_horiz,
            size: 36,
            iconSize: AppTokens.iconMd,
            tooltip: '更多操作',
            onPressed: () => _showRecentMenu(item),
          ),
        ],
      ),
    );
  }

  Future<void> _showRecentMenu(BrowserHistoryItem item) async {
    await AppBottomSheet.show(
      context,
      title: item.title.isEmpty ? item.url : item.title,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceLg, 0, AppTokens.spaceLg, AppTokens.spaceLg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _sheetAction(Icons.open_in_new, '重新打开', () {
              Navigator.pop(context);
              _openUrl(item.url, title: item.title);
            }),
            _sheetAction(Icons.copy, '复制链接', () async {
              Navigator.pop(context);
              await BrowserFallback.copyLink(item.url);
              if (mounted) AppToast.show(context, '已复制链接');
            }),
            _sheetAction(Icons.share_outlined, '分享链接', () async {
              Navigator.pop(context);
              await BrowserFallback.shareLink(item.url, title: item.title);
            }),
            _sheetAction(Icons.delete_outline, '删除此条记录', () async {
              Navigator.pop(context);
              await ref.read(historyProvider.notifier).deleteBrowse(item.id);
            }, danger: true),
          ],
        ),
      ),
    );
  }

  Widget _buildFavoriteVideos(List<DetectedVideo> videos) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = constraints.maxWidth >= 680 ? 3 : 2;
        return GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            mainAxisSpacing: AppTokens.itemGap,
            crossAxisSpacing: AppTokens.itemGap,
            childAspectRatio: 0.92,
          ),
          itemCount: videos.length,
          itemBuilder: (_, index) {
            final video = videos[index];
            return _buildVideoCard(video);
          },
        );
      },
    );
  }

  Widget _buildVideoCard(DetectedVideo video) {
    final palette = AppPalette.of(context);
    final duration = video.durationMs != null && video.durationMs! > 0
        ? formatDuration(Duration(milliseconds: video.durationMs!))
        : null;
    return AppCard(
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceSm,
        vertical: AppTokens.spaceSm,
      ),
      onTap: () => Navigator.pushNamed(
        context,
        '/browser/player',
        arguments: BrowserPlayerArgs(video: video),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(AppTokens.radiusSm),
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: Container(
                color: palette.surfaceMuted,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    if (video.cover != null && video.cover!.isNotEmpty)
                      Image.network(
                        video.cover!,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Icon(
                          Icons.video_library_outlined,
                          color: palette.textTertiary,
                        ),
                      )
                    else
                      Icon(Icons.video_library_outlined, color: palette.textTertiary),
                    Center(
                      child: Container(
                        width: 32,
                        height: 32,
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.45),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.play_arrow, size: 18, color: Colors.white),
                      ),
                    ),
                    if (duration != null)
                      Positioned(
                        right: 6,
                        bottom: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.62),
                            borderRadius: BorderRadius.circular(5),
                          ),
                          child: Text(
                            duration,
                            style: const TextStyle(fontSize: 10, color: Colors.white),
                          ),
                        ),
                      ),
                    Positioned(
                      left: 6,
                      top: 6,
                      child: Icon(
                        Icons.favorite,
                        size: 14,
                        color: palette.danger.withValues(alpha: 0.9),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: AppTokens.spaceSm),
          Text(
            video.title ?? video.url,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: AppTokens.textBodySm,
              fontWeight: AppTokens.weightMedium,
              color: palette.textPrimary,
              height: 1.3,
            ),
          ),
          const SizedBox(height: AppTokens.spaceXs),
          Text(
            video.siteName ?? '',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: AppTokens.textCaption, color: palette.textTertiary),
          ),
        ],
      ),
    );
  }

}
