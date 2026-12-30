import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/bookmark.dart';
import '../providers/browser_home_provider.dart';
import '../providers/tag_provider.dart';
import '../widgets/browser_ui.dart';

const List<String> _presetColors = [
  '#4B83F0', '#3FA981', '#E29A4B', '#DF6C8A', '#9C7AD8', '#3AA8B8', '#A28563',
];

/// 标签管理：新增、重命名、颜色、排序、删除（仅解除关联，不删除书签）
class BrowserTagsScreen extends ConsumerStatefulWidget {
  const BrowserTagsScreen({super.key});

  @override
  ConsumerState<BrowserTagsScreen> createState() => _BrowserTagsScreenState();
}

class _BrowserTagsScreenState extends ConsumerState<BrowserTagsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(tagProvider.notifier).load());
  }

  @override
  Widget build(BuildContext context) {
    final tags = ref.watch(tagProvider);
    final palette = AppPalette.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('标签管理')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showEditDialog(null),
        icon: const Icon(Icons.add),
        label: const Text('新建标签'),
      ),
      body: tags.isEmpty
          ? BrowserEmptyState(
              icon: Icons.label_outline,
              title: '暂无标签',
              subtitle: '创建标签后可给书签分类筛选',
              action: AppButton(
                label: '新建标签',
                icon: Icons.add,
                variant: AppButtonVariant.tonal,
                small: true,
                onPressed: () => _showEditDialog(null),
              ),
            )
          : ReorderableListView.builder(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceSm,
                AppTokens.screenPadding,
                96,
              ),
              itemCount: tags.length,
              onReorder: (oldIndex, newIndex) {
                final list = [...tags];
                final item = list.removeAt(oldIndex);
                list.insert(newIndex > oldIndex ? newIndex - 1 : newIndex, item);
                ref.read(tagProvider.notifier).reorder(list.map((t) => t.id).toList());
              },
              itemBuilder: (_, index) {
                final tag = tags[index];
                final color = AppPalette.parseHex(tag.color) ?? palette.primary;
                return Padding(
                  key: ValueKey(tag.id),
                  padding: const EdgeInsets.only(bottom: AppTokens.itemGap),
                  child: AppCard(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppTokens.spaceMd,
                      vertical: AppTokens.spaceSm,
                    ),
                    onLongPress: () => _confirmDelete(tag),
                    child: Row(
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: color.withValues(alpha: palette.isDark ? 0.24 : 0.14),
                            borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                          ),
                          child: Icon(Icons.label_outlined, color: color, size: 20),
                        ),
                        const SizedBox(width: AppTokens.spaceMd),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                tag.name,
                                style: TextStyle(
                                  fontSize: AppTokens.textBody,
                                  fontWeight: AppTokens.weightMedium,
                                  color: palette.textPrimary,
                                ),
                              ),
                              const SizedBox(height: AppTokens.spaceXs),
                              Text(
                                '排序 ${tag.sortOrder + 1} · 长按可删除',
                                style: TextStyle(
                                  fontSize: AppTokens.textCaption,
                                  color: palette.textTertiary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        AppIconButton(
                          icon: Icons.edit_outlined,
                          tooltip: '编辑',
                          onPressed: () => _showEditDialog(tag),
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

  Future<void> _showEditDialog(BrowserTag? tag) async {
    final nameCtrl = TextEditingController(text: tag?.name ?? '');
    var color = tag?.color ?? _presetColors.first;
    final palette = AppPalette.of(context);
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          child: Padding(
            padding: const EdgeInsets.all(AppTokens.spaceXl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tag == null ? '新建标签' : '编辑标签',
                  style: TextStyle(
                    fontSize: AppTokens.textTitle,
                    fontWeight: AppTokens.weightSemiBold,
                    color: palette.textPrimary,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceLg),
                AppTextField(
                  controller: nameCtrl,
                  autofocus: true,
                  hintText: '标签名称',
                ),
                const SizedBox(height: AppTokens.spaceLg),
                Text(
                  '标签颜色',
                  style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textSecondary),
                ),
                const SizedBox(height: AppTokens.spaceMd),
                Wrap(
                  spacing: AppTokens.spaceMd,
                  runSpacing: AppTokens.spaceMd,
                  children: _presetColors.map((c) {
                    final dotColor = AppPalette.parseHex(c) ?? palette.primary;
                    return AppPressable(
                      onTap: () => setDialogState(() => color = c),
                      borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                      child: Container(
                        width: 36,
                        height: 36,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: dotColor,
                          shape: BoxShape.circle,
                          boxShadow: color == c
                              ? [
                                  BoxShadow(
                                    color: dotColor.withValues(alpha: 0.35),
                                    blurRadius: 12,
                                  ),
                                ]
                              : null,
                        ),
                        child: color == c
                            ? const Icon(Icons.check, color: Colors.white, size: 18)
                            : null,
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: AppTokens.spaceXl),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    AppButton(
                      label: '取消',
                      variant: AppButtonVariant.secondary,
                      onPressed: () => Navigator.pop(ctx, false),
                    ),
                    const SizedBox(width: AppTokens.spaceSm),
                    AppButton(
                      label: '保存',
                      onPressed: () {
                        if (nameCtrl.text.trim().isEmpty) return;
                        Navigator.pop(ctx, true);
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (saved != true) return;
    final notifier = ref.read(tagProvider.notifier);
    if (tag == null) {
      await notifier.add(nameCtrl.text.trim(), color: color);
    } else {
      await notifier.rename(tag.id, nameCtrl.text.trim(), color: color);
    }
    await ref.read(browserHomeProvider.notifier).load();
  }

  Future<void> _confirmDelete(BrowserTag tag) async {
    final ok = await showBrowserConfirm(
      context,
      title: '删除标签「${tag.name}」',
      message: '删除标签只会解除它与书签的关联关系，不会删除任何书签。确定继续吗？',
      confirmText: '删除标签',
      danger: true,
    );
    if (!ok) return;
    await ref.read(tagProvider.notifier).delete(tag.id);
    await ref.read(browserHomeProvider.notifier).load();
  }
}
