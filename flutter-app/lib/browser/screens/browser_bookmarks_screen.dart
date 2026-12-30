import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../../utils/file_download.dart';
import '../models/bookmark.dart';
import '../providers/bookmark_provider.dart';
import '../providers/browser_home_provider.dart';
import '../providers/tag_provider.dart';
import '../services/browser_fallback.dart';
import '../services/url_parser.dart';
import '../widgets/browser_ui.dart';
import 'browser_args.dart';

/// 书签管理：增删改查、标签关联/筛选、置顶、批量操作、导入导出
class BrowserBookmarksScreen extends ConsumerStatefulWidget {
  const BrowserBookmarksScreen({super.key});

  @override
  ConsumerState<BrowserBookmarksScreen> createState() => _BrowserBookmarksScreenState();
}

class _BrowserBookmarksScreenState extends ConsumerState<BrowserBookmarksScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  String? _tagFilter;
  final Set<String> _selected = {};
  bool _selectionMode = false;
  bool _hasMore = false;

  Future<void> _refresh() async {
    await ref.read(bookmarkProvider.notifier).refresh(
          query: _searchCtrl.text,
          tagId: _tagFilter,
        );
    _hasMore = ref.read(bookmarkProvider.notifier).hasMore;
  }

  @override
  void initState() {
    super.initState();
    final args = ModalRoute.of(context)?.settings.arguments as BrowserBookmarksArgs?;
    _tagFilter = args?.tagId;
    Future.microtask(() async {
      await ref.read(tagProvider.notifier).load();
      await _refresh();
    });
    _searchCtrl.addListener(_refresh);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final bookmarks = ref.watch(bookmarkProvider);
    final tags = ref.watch(tagProvider);

    return PopScope(
      canPop: !_selectionMode,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _selectionMode) {
          setState(() {
            _selectionMode = false;
            _selected.clear();
          });
        }
      },
      child: Scaffold(
        appBar: _selectionMode
            ? AppBar(
                title: Text('已选择 ${_selected.length} 项'),
                leading: IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => setState(() {
                    _selectionMode = false;
                    _selected.clear();
                  }),
                ),
                actions: [
                  AppIconButton(
                    icon: Icons.label_outline,
                    tooltip: '批量添加标签',
                    onPressed: _selected.isEmpty ? null : _batchAddTags,
                  ),
                  AppIconButton(
                    icon: Icons.delete_outline,
                    tooltip: '批量删除',
                    color: _selected.isEmpty ? null : palette.danger,
                    onPressed: _selected.isEmpty ? null : _batchDelete,
                  ),
                ],
              )
            : AppBar(
                title: const Text('书签'),
                actions: [
                  AppIconButton(
                    icon: Icons.add,
                    tooltip: '新增书签',
                    onPressed: () => _showEditDialog(null),
                  ),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz),
                    onSelected: _onMenu,
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'import_html', child: Text('导入 Netscape HTML')),
                      PopupMenuItem(value: 'import_json', child: Text('导入 JSON 备份')),
                      PopupMenuItem(value: 'export_html', child: Text('导出 Netscape HTML')),
                      PopupMenuItem(value: 'export_json', child: Text('导出 JSON 备份')),
                      PopupMenuItem(value: 'manage_tags', child: Text('管理标签')),
                    ],
                  ),
                ],
              ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceMd,
                AppTokens.screenPadding,
                AppTokens.spaceSm,
              ),
              child: AppTextField(
                controller: _searchCtrl,
                hintText: '按标题、网址或摘要搜索',
                prefixIcon: Icons.search,
                height: 44,
                suffix: _searchCtrl.text.isNotEmpty
                    ? AppIconButton(
                        icon: Icons.close,
                        size: 32,
                        iconSize: 16,
                        tooltip: '清空',
                        onPressed: () => _searchCtrl.clear(),
                      )
                    : null,
              ),
            ),
            if (tags.isNotEmpty)
              SizedBox(
                height: 40,
                child: ListView.separated(
                  padding: const EdgeInsets.symmetric(horizontal: AppTokens.screenPadding),
                  scrollDirection: Axis.horizontal,
                  itemCount: tags.length + 1,
                  separatorBuilder: (_, __) => const SizedBox(width: AppTokens.spaceSm),
                  itemBuilder: (_, index) {
                    if (index == 0) {
                      return AppChip(
                        label: '全部',
                        selected: _tagFilter == null,
                        checkmark: true,
                        compact: true,
                        onTap: () => setState(() {
                          _tagFilter = null;
                          _refresh();
                        }),
                      );
                    }
                    final tag = tags[index - 1];
                    return AppChip(
                      label: tag.name,
                      color: AppPalette.parseHex(tag.color),
                      selected: _tagFilter == tag.id,
                      compact: true,
                      onTap: () => setState(() {
                        _tagFilter = tag.id;
                        _refresh();
                      }),
                    );
                  },
                ),
              ),
            const SizedBox(height: AppTokens.spaceSm),
            Expanded(
              child: bookmarks.isEmpty
                  ? const BrowserEmptyState(
                      icon: Icons.bookmark_border,
                      title: '暂无书签',
                      subtitle: '点击右上角「+」添加，或从浏览器菜单一键收藏',
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(
                        AppTokens.screenPadding,
                        0,
                        AppTokens.screenPadding,
                        24,
                      ),
                      itemCount: bookmarks.length + (_hasMore ? 1 : 0),
                      itemBuilder: (_, index) {
                        if (index == bookmarks.length) {
                          return Padding(
                            padding: const EdgeInsets.all(AppTokens.spaceLg),
                            child: AppButton(
                              label: '加载更多',
                              variant: AppButtonVariant.secondary,
                              expanded: true,
                              onPressed: () async {
                                await ref.read(bookmarkProvider.notifier).loadMore();
                                _hasMore = ref.read(bookmarkProvider.notifier).hasMore;
                              },
                            ),
                          );
                        }
                        final bookmark = bookmarks[index];
                        final selected = _selected.contains(bookmark.id);
                        return AppCard(
                          margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
                          color: selected ? palette.primarySoft : palette.surface,
                          borderColor: selected
                              ? palette.primary.withValues(alpha: 0.35)
                              : palette.border,
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppTokens.spaceMd,
                            vertical: AppTokens.spaceSm + 2,
                          ),
                          onTap: () {
                            if (_selectionMode) {
                              setState(() {
                                if (selected) {
                                  _selected.remove(bookmark.id);
                                } else {
                                  _selected.add(bookmark.id);
                                }
                              });
                            } else {
                              Navigator.pushNamed(
                                context,
                                '/browser/view',
                                arguments: BrowserViewArgs(url: bookmark.url, newTab: true),
                              );
                            }
                          },
                          onLongPress: () => setState(() {
                            _selectionMode = true;
                            _selected.add(bookmark.id);
                          }),
                          child: Row(
                            children: [
                              if (_selectionMode)
                                Padding(
                                  padding: const EdgeInsets.only(right: AppTokens.spaceSm),
                                  child: Icon(
                                    selected
                                        ? Icons.check_circle
                                        : Icons.radio_button_unchecked,
                                    size: 22,
                                    color: selected ? palette.primary : palette.textTertiary,
                                  ),
                                )
                              else
                                Stack(
                                  children: [
                                    AppFavicon(
                                      url: bookmark.favicon,
                                      title: bookmark.title,
                                      size: 40,
                                      radius: AppTokens.radiusSm,
                                    ),
                                    if (bookmark.pinned)
                                      Positioned(
                                        right: -2,
                                        top: -2,
                                        child: Container(
                                          width: 16,
                                          height: 16,
                                          decoration: BoxDecoration(
                                            color: palette.primary,
                                            shape: BoxShape.circle,
                                            border: Border.all(color: palette.surface, width: 1.5),
                                          ),
                                          child: const Icon(
                                            Icons.push_pin,
                                            size: 9,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              const SizedBox(width: AppTokens.spaceMd),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      bookmark.title,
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
                                      [
                                        BrowserUrlParser.displayHost(bookmark.url),
                                        if (bookmark.summary != null && bookmark.summary!.isNotEmpty)
                                          bookmark.summary!,
                                        if (bookmark.tagIds.isNotEmpty)
                                          '${bookmark.tagIds.length} 个标签',
                                      ].join(' · '),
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
                              PopupMenuButton<String>(
                                onSelected: (action) async {
                                  final notifier = ref.read(bookmarkProvider.notifier);
                                  switch (action) {
                                    case 'edit':
                                      { _showEditDialog(bookmark); }
                                    case 'pin':
                                      { await notifier.togglePin(bookmark); }
                                    case 'copy':
                                      { await BrowserFallback.copyLink(bookmark.url); }
                                    case 'system':
                                      { await BrowserFallback.openInSystemBrowser(bookmark.url); }
                                    case 'delete':
                                      {
                                        final ok = await showBrowserConfirm(
                                          context,
                                          title: '删除书签',
                                          message: '确定删除「${bookmark.title}」吗？',
                                          confirmText: '删除',
                                          danger: true,
                                        );
                                        if (ok) await notifier.delete([bookmark.id]);
                                      }
                                  }
                                },
                                itemBuilder: (_) => const [
                                  PopupMenuItem(value: 'edit', child: Text('编辑')),
                                  PopupMenuItem(value: 'pin', child: Text('置顶 / 取消置顶')),
                                  PopupMenuItem(value: 'copy', child: Text('复制链接')),
                                  PopupMenuItem(value: 'system', child: Text('系统浏览器打开')),
                                  PopupMenuItem(value: 'delete', child: Text('删除')),
                                ],
                              ),
                            ],
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showEditDialog(Bookmark? existing) async {
    final tags = ref.read(tagProvider);
    final palette = AppPalette.of(context);
    final titleCtrl = TextEditingController(text: existing?.title ?? '');
    final urlCtrl = TextEditingController(text: existing?.url ?? '');
    final summaryCtrl = TextEditingController(text: existing?.summary ?? '');
    final coverCtrl = TextEditingController(text: existing?.cover ?? '');
    var pinned = existing?.pinned ?? false;
    final tagIds = {...?existing?.tagIds};
    var error = '';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          child: Padding(
            padding: const EdgeInsets.all(AppTokens.spaceXl),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    existing == null ? '新增书签' : '编辑书签',
                    style: TextStyle(
                      fontSize: AppTokens.textTitle,
                      fontWeight: AppTokens.weightSemiBold,
                      color: palette.textPrimary,
                    ),
                  ),
                  const SizedBox(height: AppTokens.spaceLg),
                  AppTextField(controller: titleCtrl, hintText: '标题', height: 44),
                  const SizedBox(height: AppTokens.spaceMd),
                  AppTextField(controller: urlCtrl, hintText: '网址（https://）', height: 44),
                  const SizedBox(height: AppTokens.spaceMd),
                  AppTextField(controller: summaryCtrl, hintText: '备注', height: 44),
                  const SizedBox(height: AppTokens.spaceMd),
                  AppTextField(controller: coverCtrl, hintText: '封面 URL（可选）', height: 44),
                  const SizedBox(height: AppTokens.spaceMd),
                  Row(
                    children: [
                      Text('置顶', style: TextStyle(fontSize: AppTokens.textBody, color: palette.textPrimary)),
                      const Spacer(),
                      AppSwitch(
                        value: pinned,
                        onChanged: (v) => setDialogState(() => pinned = v),
                      ),
                    ],
                  ),
                  if (tags.isNotEmpty) ...[
                    const SizedBox(height: AppTokens.spaceMd),
                    Text('标签', style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textSecondary)),
                    const SizedBox(height: AppTokens.spaceSm),
                    Wrap(
                      spacing: AppTokens.spaceSm,
                      runSpacing: AppTokens.spaceSm,
                      children: tags.map((tag) {
                        return AppChip(
                          label: tag.name,
                          color: AppPalette.parseHex(tag.color),
                          selected: tagIds.contains(tag.id),
                          compact: true,
                          onTap: () => setDialogState(() {
                            if (tagIds.contains(tag.id)) {
                              tagIds.remove(tag.id);
                            } else {
                              tagIds.add(tag.id);
                            }
                          }),
                        );
                      }).toList(),
                    ),
                  ],
                  if (error.isNotEmpty) ...[
                    const SizedBox(height: AppTokens.spaceMd),
                    Text(error, style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.dangerText)),
                  ],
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
                          final parsed = BrowserUrlParser.parse(urlCtrl.text);
                          if (!parsed.isUrl) {
                            setDialogState(() => error = '请输入有效的 http/https 网址');
                            return;
                          }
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
      ),
    );
    if (saved != true) return;
    final parsed = BrowserUrlParser.parse(urlCtrl.text);
    final notifier = ref.read(bookmarkProvider.notifier);
    if (existing == null) {
      await notifier.add(
        url: parsed.url!,
        title: titleCtrl.text.trim().isEmpty ? BrowserUrlParser.displayHost(parsed.url!) : titleCtrl.text.trim(),
        summary: summaryCtrl.text.trim().isEmpty ? null : summaryCtrl.text.trim(),
        cover: coverCtrl.text.trim().isEmpty ? null : coverCtrl.text.trim(),
        pinned: pinned,
        tagIds: tagIds.toList(),
      );
    } else {
      await notifier.update(existing.copyWith(
        title: titleCtrl.text.trim(),
        url: parsed.url!,
        summary: summaryCtrl.text.trim().isEmpty ? null : summaryCtrl.text.trim(),
        cover: coverCtrl.text.trim().isEmpty ? null : coverCtrl.text.trim(),
        pinned: pinned,
        tagIds: tagIds.toList(),
      ));
    }
    await ref.read(browserHomeProvider.notifier).load();
  }

  Future<void> _batchDelete() async {
    final ok = await showBrowserConfirm(
      context,
      title: '批量删除书签',
      message: '将删除选中的 ${_selected.length} 个书签及其标签关联，此操作无法撤销。',
      confirmText: '删除',
      danger: true,
    );
    if (!ok) return;
    await ref.read(bookmarkProvider.notifier).delete(_selected.toList());
    setState(() {
      _selectionMode = false;
      _selected.clear();
    });
  }

  Future<void> _batchAddTags() async {
    final tags = ref.read(tagProvider);
    if (tags.isEmpty) {
      AppToast.show(context, '请先创建标签');
      return;
    }
    final chosen = <String>{};
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setStateDialog) => Dialog(
          child: Padding(
            padding: const EdgeInsets.all(AppTokens.spaceXl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '批量添加标签',
                  style: TextStyle(
                    fontSize: AppTokens.textTitle,
                    fontWeight: AppTokens.weightSemiBold,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceLg),
                Wrap(
                  spacing: AppTokens.spaceSm,
                  runSpacing: AppTokens.spaceSm,
                  children: tags.map((tag) {
                    return AppChip(
                      label: tag.name,
                      color: AppPalette.parseHex(tag.color),
                      selected: chosen.contains(tag.id),
                      compact: true,
                      onTap: () => setStateDialog(() {
                        if (chosen.contains(tag.id)) {
                          chosen.remove(tag.id);
                        } else {
                          chosen.add(tag.id);
                        }
                      }),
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
                      onPressed: () => Navigator.pop(ctx),
                    ),
                    const SizedBox(width: AppTokens.spaceSm),
                    AppButton(
                      label: '确定',
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (chosen.isEmpty) return;
    await ref.read(bookmarkProvider.notifier).batchAddTags(_selected.toList(), chosen.toList());
    setState(() {
      _selectionMode = false;
      _selected.clear();
    });
  }

  Future<void> _onMenu(String action) async {
    final notifier = ref.read(bookmarkProvider.notifier);
    switch (action) {
      case 'manage_tags':
        Navigator.pushNamed(context, '/browser/tags');
      case 'import_html':
      case 'import_json':
        final isHtml = action == 'import_html';
        final result = await FilePicker.platform.pickFiles(
          type: FileType.custom,
          allowedExtensions: isHtml ? ['html', 'htm'] : ['json'],
          withData: kIsWeb,
        );
        if (result == null || result.files.isEmpty) return;
        final picked = result.files.single;
        final String content;
        if (kIsWeb) {
          final bytes = picked.bytes;
          if (bytes == null) return;
          content = utf8.decode(bytes);
        } else {
          if (picked.path == null) return;
          content = await File(picked.path!).readAsString();
        }
        final added = await notifier.import(content, isHtml: isHtml);
        await ref.read(tagProvider.notifier).load();
        if (mounted) {
          AppToast.show(context, '导入完成，新增 $added 条书签');
        }
      case 'export_html':
      case 'export_json':
        final isHtml = action == 'export_html';
        final content = isHtml
            ? await notifier.exportHtml(ref.read(tagProvider))
            : await notifier.exportJson();
        final fileName = isHtml ? 'bookmarks.html' : 'bookmarks.json';
        if (kIsWeb) {
          await downloadFile(Uint8List.fromList(utf8.encode(content)), fileName);
          if (mounted) {
            AppToast.show(context, '已开始下载 $fileName');
          }
          return;
        }
        final dir = await getApplicationDocumentsDirectory();
        final exportDir = Directory(p.join(dir.path, 'browser', 'exports'))
          ..createSync(recursive: true);
        final file = File(p.join(exportDir.path, fileName))
          ..writeAsStringSync(content);
        await SharePlus.instance.share(ShareParams(files: [XFile(file.path)], text: '浏览器书签备份'));
        if (mounted) {
          AppToast.show(context, '已导出到 ${file.path}');
        }
    }
  }
}
