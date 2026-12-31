import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/history.dart';
import '../providers/browser_dependencies.dart';
import '../providers/history_provider.dart';
import '../providers/site_health_provider.dart';
import '../services/url_parser.dart';
import '../widgets/browser_ui.dart';
import 'browser_args.dart';

/// 浏览历史与搜索历史：日期分组、搜索、单条/按日期/全部删除、重新打开
class BrowserHistoryScreen extends ConsumerStatefulWidget {
  const BrowserHistoryScreen({super.key});

  @override
  ConsumerState<BrowserHistoryScreen> createState() => _BrowserHistoryScreenState();
}

class _BrowserHistoryScreenState extends ConsumerState<BrowserHistoryScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  final TextEditingController _browseCtrl = TextEditingController();
  final TextEditingController _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    Future.microtask(() {
      ref.read(historyProvider.notifier).refreshBrowse();
      ref.read(historyProvider.notifier).refreshSearch();
    });
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _browseCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(historyProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('历史记录'),
        bottom: TabBar(
          controller: _tabCtrl,
          tabs: [
            Tab(text: '浏览历史 (${state.browse.length})'),
            Tab(text: '搜索历史 (${state.search.length})'),
          ],
        ),
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_horiz),
            onSelected: (action) async {
              final notifier = ref.read(historyProvider.notifier);
              if (action == 'clear_browse') {
                final ok = await showBrowserConfirm(
                  context,
                  title: '清空浏览历史',
                  message: '将删除本机全部浏览历史，书签与视频记录不受影响。',
                  confirmText: '清空',
                  danger: true,
                );
                if (ok) await notifier.clearBrowse();
              } else if (action == 'clear_search') {
                final ok = await showBrowserConfirm(
                  context,
                  title: '清空搜索历史',
                  message: '将删除本机全部搜索关键词记录。',
                  confirmText: '清空',
                  danger: true,
                );
                if (ok) await notifier.clearSearch();
              }
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'clear_browse', child: Text('清空浏览历史')),
              PopupMenuItem(value: 'clear_search', child: Text('清空搜索历史')),
            ],
          ),
        ],
      ),
      body: TabBarView(
        controller: _tabCtrl,
        children: [
          _buildBrowseTab(state),
          _buildSearchTab(state),
        ],
      ),
    );
  }

  Widget _buildSearchBar(TextEditingController controller, String hint) {
    // 浏览历史与搜索历史共用同一组件，左右边距、高度、圆角、清空按钮位置完全一致
    return BrowserSearchField(
      controller: controller,
      hintText: hint,
      onChanged: (value) {
        if (identical(controller, _browseCtrl)) {
          ref.read(historyProvider.notifier).refreshBrowse(query: value);
        } else {
          ref.read(historyProvider.notifier).refreshSearch(query: value);
        }
      },
    );
  }

  Widget _buildBrowseTab(HistoryState state) {
    final groups = HistoryProvider.groupByDate(state.browse);
    final palette = AppPalette.of(context);
    return Column(
      children: [
        _buildSearchBar(_browseCtrl, '搜索浏览历史'),
        Expanded(
          child: state.browse.isEmpty
              ? const BrowserEmptyState(
                  icon: Icons.history,
                  title: '暂无浏览历史',
                  subtitle: '访问网页后会自动按日期记录在本机',
                )
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: AppTokens.screenPadding),
                  itemCount: groups.length + (state.browseHasMore ? 1 : 0),
                  itemBuilder: (_, index) {
                    if (index == groups.length) {
                      return Padding(
                        padding: const EdgeInsets.all(AppTokens.spaceLg),
                        child: AppButton(
                          label: '加载更多',
                          variant: AppButtonVariant.secondary,
                          expanded: true,
                          onPressed: () => ref.read(historyProvider.notifier).loadMoreBrowse(),
                        ),
                      );
                    }
                    final day = groups.keys.elementAt(index);
                    final items = groups[day]!;
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(
                            AppTokens.spaceXs, AppTokens.spaceLg, AppTokens.spaceXs, AppTokens.spaceSm,
                          ),
                          child: Row(
                            children: [
                              Text(
                                formatDateLabel(day),
                                style: TextStyle(
                                  fontSize: AppTokens.textBodySm,
                                  fontWeight: AppTokens.weightSemiBold,
                                  color: palette.textSecondary,
                                ),
                              ),
                              const Spacer(),
                              AppPressable(
                                onTap: () async {
                                  final ok = await showBrowserConfirm(
                                    context,
                                    title: '删除当天记录',
                                    message: '确定删除 ${formatDateLabel(day)} 的全部浏览历史吗？',
                                    confirmText: '删除',
                                    danger: true,
                                  );
                                  if (ok) {
                                    await ref.read(historyProvider.notifier).deleteBrowseByDate(day);
                                  }
                                },
                                borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppTokens.spaceSm,
                                  vertical: AppTokens.spaceXs,
                                ),
                                child: Text(
                                  '删除当天',
                                  style: TextStyle(
                                    fontSize: AppTokens.textCaption,
                                    color: palette.dangerText,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        ...items.map(
                          (item) => _buildBrowseItem(item, palette),
                        ),
                      ],
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildBrowseItem(BrowserHistoryItem item, AppPalette palette) {
    final host = BrowserUrlParser.displayHost(item.url);
    final failure = ref.watch(siteHealthProvider).failureFor(item.url);
    final card = AppCard(
      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceMd,
        vertical: AppTokens.spaceSm + 2,
      ),
      onTap: () => Navigator.pushNamed(
        context,
        '/browser/view',
        arguments: BrowserViewArgs(url: item.url, newTab: true),
      ),
      child: Row(
        children: [
          AppFavicon(title: item.title.isEmpty ? host : item.title, size: 40, radius: AppTokens.radiusSm),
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
                  failure == null
                      ? '$host · ${formatRelativeTime(item.visitedAt)}'
                      : '$host · ${formatRelativeTime(item.visitedAt)} · ${failure.label}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: failure == null ? palette.textTertiary : palette.dangerText,
                  ),
                ),
              ],
            ),
          ),
          AppIconButton(
            icon: Icons.close,
            size: 36,
            iconSize: 17,
            tooltip: '删除此条',
            onPressed: () => ref.read(historyProvider.notifier).deleteBrowse(item.id),
          ),
        ],
      ),
    );
    // 最近访问失败的站点置灰显示（仍可点击重试）
    return failure == null ? card : Opacity(opacity: 0.58, child: card);
  }

  Widget _buildSearchTab(HistoryState state) {
    final palette = AppPalette.of(context);
    return Column(
      children: [
        _buildSearchBar(_searchCtrl, '搜索历史关键词'),
        Expanded(
          child: state.search.isEmpty
              ? const BrowserEmptyState(
                  icon: Icons.search,
                  title: '暂无搜索历史',
                  subtitle: '在浏览器首页搜索后会自动记录在本机',
                )
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: AppTokens.screenPadding),
                  itemCount: state.search.length + (state.searchHasMore ? 1 : 0),
                  itemBuilder: (_, index) {
                    if (index == state.search.length) {
                      return Padding(
                        padding: const EdgeInsets.all(AppTokens.spaceLg),
                        child: AppButton(
                          label: '加载更多',
                          variant: AppButtonVariant.secondary,
                          expanded: true,
                          onPressed: () => ref.read(historyProvider.notifier).loadMoreSearch(),
                        ),
                      );
                    }
                    final item = state.search[index];
                    return AppCard(
                      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppTokens.spaceMd,
                        vertical: AppTokens.spaceSm + 2,
                      ),
                      onTap: () async {
                        final target = await ref
                            .read(searchEngineServiceProvider)
                            .resolveInput(item.keyword, engineId: item.engineId);
                        if (!mounted) return;
                        Navigator.pushNamed(
                          context,
                          '/browser/view',
                          arguments: BrowserViewArgs(url: target.url, newTab: true),
                        );
                      },
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: palette.primarySoft,
                              borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                            ),
                            child: Icon(Icons.search, size: 18, color: palette.primary),
                          ),
                          const SizedBox(width: AppTokens.spaceMd),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  item.keyword,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: AppTokens.textBody,
                                    fontWeight: AppTokens.weightMedium,
                                    color: palette.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: AppTokens.spaceXs),
                                Text(
                                  '${item.engineId} · ${formatRelativeTime(item.searchedAt)}',
                                  style: TextStyle(
                                    fontSize: AppTokens.textCaption,
                                    color: palette.textTertiary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          AppIconButton(
                            icon: Icons.close,
                            size: 36,
                            iconSize: 17,
                            tooltip: '删除',
                            onPressed: () =>
                                ref.read(historyProvider.notifier).deleteSearch(item.id),
                          ),
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}
