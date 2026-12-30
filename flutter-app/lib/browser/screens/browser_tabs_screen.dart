import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/tab.dart';
import '../providers/tab_manager_provider.dart';
import '../services/url_parser.dart';
import '../widgets/browser_ui.dart';

/// 多标签页管理：新建、切换、排序、关闭、关闭其他、关闭全部
class BrowserTabsScreen extends ConsumerStatefulWidget {
  const BrowserTabsScreen({super.key});

  @override
  ConsumerState<BrowserTabsScreen> createState() => _BrowserTabsScreenState();
}

class _BrowserTabsScreenState extends ConsumerState<BrowserTabsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(tabManagerProvider.notifier).restore());
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(tabManagerProvider);
    final tabs = state.tabs;
    final palette = AppPalette.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('标签页'),
            const SizedBox(width: AppTokens.spaceSm),
            AppChip(label: '${tabs.length}', compact: true, selected: true),
          ],
        ),
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_horiz),
            onSelected: (action) async {
              final notifier = ref.read(tabManagerProvider.notifier);
              if (action == 'close_all') {
                await notifier.closeAll();
              } else if (state.activeId != null) {
                await notifier.closeOthers(state.activeId!);
              }
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'close_others', child: Text('关闭其他标签页')),
              PopupMenuItem(value: 'close_all', child: Text('关闭全部标签页')),
            ],
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final tab = await ref.read(tabManagerProvider.notifier).createTab();
          if (!context.mounted) return;
          Navigator.pop(context, tab.id);
        },
        icon: const Icon(Icons.add),
        label: const Text('新建标签页'),
      ),
      body: tabs.isEmpty
          ? BrowserEmptyState(
              icon: Icons.tab,
              title: '暂无标签页',
              subtitle: '点击右下角新建标签页开始浏览',
              action: AppButton(
                label: '新建标签页',
                icon: Icons.add,
                variant: AppButtonVariant.tonal,
                small: true,
                onPressed: () async {
                  final tab = await ref.read(tabManagerProvider.notifier).createTab();
                  if (context.mounted) Navigator.pop(context, tab.id);
                },
              ),
            )
          : ReorderableListView.builder(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceSm,
                AppTokens.screenPadding,
                96,
              ),
              itemCount: tabs.length,
              onReorder: (oldIndex, newIndex) =>
                  ref.read(tabManagerProvider.notifier).reorder(oldIndex, newIndex),
              itemBuilder: (_, index) {
                final tab = tabs[index];
                final active = tab.id == state.activeId;
                return Padding(
                  key: ValueKey(tab.id),
                  padding: const EdgeInsets.only(bottom: AppTokens.itemGap),
                  child: AppCard(
                    color: active ? palette.primarySoft : palette.surface,
                    borderColor: active
                        ? palette.primary.withValues(alpha: 0.28)
                        : palette.border,
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppTokens.spaceMd,
                      vertical: AppTokens.spaceSm + 2,
                    ),
                    onTap: () => Navigator.pop(context, tab.id),
                    child: Row(
                      children: [
                        _buildLeading(tab, palette),
                        const SizedBox(width: AppTokens.spaceMd),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                tab.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: AppTokens.textBody,
                                  fontWeight: active
                                      ? AppTokens.weightSemiBold
                                      : AppTokens.weightMedium,
                                  color: active ? palette.primaryText : palette.textPrimary,
                                ),
                              ),
                              const SizedBox(height: AppTokens.spaceXs),
                              Text(
                                tab.url.isEmpty ? '新标签页' : BrowserUrlParser.displayHost(tab.url),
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
                        if (tab.videos.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(right: AppTokens.spaceXs),
                            child: AppChip(
                              label: '${tab.videos.length}',
                              icon: Icons.video_library_outlined,
                              compact: true,
                              selected: true,
                            ),
                          ),
                        AppIconButton(
                          icon: Icons.close,
                          size: 36,
                          iconSize: 18,
                          tooltip: '关闭标签页',
                          onPressed: () =>
                              ref.read(tabManagerProvider.notifier).closeTab(tab.id),
                        ),
                        Icon(Icons.drag_handle, size: 18, color: palette.textTertiary),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }

  Widget _buildLeading(BrowserTab tab, AppPalette palette) {
    if (tab.loadState == TabLoadState.loading) {
      return const SizedBox(
        width: 20,
        height: 20,
        child: CircularProgressIndicator(strokeWidth: 2),
      );
    }
    if (tab.loadState == TabLoadState.error) {
      return Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          color: palette.dangerSoft,
          borderRadius: BorderRadius.circular(AppTokens.radiusSm),
        ),
        child: Icon(Icons.error_outline, color: palette.danger, size: 18),
      );
    }
    return AppFavicon(
      title: tab.title.isEmpty ? '新' : tab.title,
      size: 36,
      radius: AppTokens.radiusSm,
    );
  }
}
