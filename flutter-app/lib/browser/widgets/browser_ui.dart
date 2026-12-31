import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/video.dart';
import '../providers/browser_settings_provider.dart';
import '../providers/player_provider.dart';

/// 浏览器模块通用 UI 组件与格式化工具（沿用统一设计 Token）

String formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var value = bytes.toDouble();
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return '${value.toStringAsFixed(unit == 0 ? 0 : 1)} ${units[unit]}';
}

String formatDuration(Duration d) {
  final hours = d.inHours;
  final minutes = d.inMinutes.remainder(60);
  final seconds = d.inSeconds.remainder(60);
  String two(int n) => n.toString().padLeft(2, '0');
  return hours > 0
      ? '$hours:${two(minutes)}:${two(seconds)}'
      : '${two(minutes)}:${two(seconds)}';
}

String formatRelativeTime(DateTime? time) {
  if (time == null) return '';
  final diff = DateTime.now().difference(time);
  if (diff.inMinutes < 1) return '刚刚';
  if (diff.inMinutes < 60) return '${diff.inMinutes} 分钟前';
  if (diff.inHours < 24) return '${diff.inHours} 小时前';
  if (diff.inDays < 7) return '${diff.inDays} 天前';
  return '${time.year}-${time.month.toString().padLeft(2, '0')}-${time.day.toString().padLeft(2, '0')}';
}

String formatDateLabel(DateTime day) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final yesterday = today.subtract(const Duration(days: 1));
  if (day == today) return '今天';
  if (day == yesterday) return '昨天';
  return '${day.year}年${day.month}月${day.day}日';
}

/// 网站 / 书签图标：优先 favicon，其次首字母柔和渐变底
class AppFavicon extends StatelessWidget {
  const AppFavicon({
    super.key,
    this.url,
    this.title,
    this.size = AppTokens.siteIconSize,
    this.radius = AppTokens.radiusCard,
    this.showBorder = true,
  });

  final String? url;
  final String? title;
  final double size;
  final double radius;
  final bool showBorder;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final label = (title?.trim().isNotEmpty == true)
        ? title!.trim().substring(0, 1).toUpperCase()
        : '网';
    final gradient = _gradientFor(title ?? url ?? '', palette);

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: url == null || url!.isEmpty ? gradient : null,
        color: url == null || url!.isEmpty ? null : palette.surfaceMuted,
        border: showBorder ? Border.all(color: palette.border, width: 1) : null,
      ),
      clipBehavior: Clip.antiAlias,
      alignment: Alignment.center,
      child: url != null && url!.isNotEmpty
          ? Image.network(
              url!,
              width: size * 0.62,
              height: size * 0.62,
              fit: BoxFit.contain,
              errorBuilder: (_, __, ___) => Text(
                label,
                style: TextStyle(
                  fontSize: size * 0.38,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.primaryText,
                ),
              ),
            )
          : Text(
              label,
              style: TextStyle(
                fontSize: size * 0.38,
                fontWeight: AppTokens.weightSemiBold,
                color: palette.isDark ? Colors.white : Colors.white,
              ),
            ),
    );
  }

  static LinearGradient _gradientFor(String seed, AppPalette palette) {
    final palettes = palette.isDark
        ? [
            const [Color(0xFF3C5FA8), Color(0xFF2E4580)],
            const [Color(0xFF4D6E73), Color(0xFF355359)],
            const [Color(0xFF7A5C79), Color(0xFF5C4361)],
            const [Color(0xFF84634D), Color(0xFF644836)],
          ]
        : [
            const [Color(0xFF6D9BFF), Color(0xFF4676F5)],
            const [Color(0xFF62B7A6), Color(0xFF3F9888)],
            const [Color(0xFFB88CD8), Color(0xFF986BC0)],
            const [Color(0xFFE5A371), Color(0xFFCB8050)],
          ];
    var hash = 0;
    for (final codeUnit in seed.codeUnits) {
      hash = (hash * 31 + codeUnit) & 0x7fffffff;
    }
    final pair = palettes[hash % palettes.length];
    return LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: pair,
    );
  }
}

/// 浏览器统一搜索输入框（书签 / 浏览历史 / 搜索历史共用）
///
/// 用自绘 Row 取代 InputDecoration 的 prefix/suffix，
/// 保证图标、光标、文字、清空按钮纵向严格居中，且各页面左右边距完全一致。
class BrowserSearchField extends StatefulWidget {
  const BrowserSearchField({
    super.key,
    required this.controller,
    required this.hintText,
    this.onChanged,
    this.padding = const EdgeInsets.fromLTRB(
      AppTokens.screenPadding,
      AppTokens.spaceMd,
      AppTokens.screenPadding,
      AppTokens.spaceSm,
    ),
    this.autofocus = false,
  });

  final TextEditingController controller;
  final String hintText;
  final ValueChanged<String>? onChanged;
  final EdgeInsetsGeometry padding;
  final bool autofocus;

  @override
  State<BrowserSearchField> createState() => _BrowserSearchFieldState();
}

class _BrowserSearchFieldState extends State<BrowserSearchField> {
  late final FocusNode _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(_onFocus);
    widget.controller.addListener(_onText);
  }

  @override
  void didUpdateWidget(covariant BrowserSearchField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onText);
      widget.controller.addListener(_onText);
    }
  }

  void _onFocus() {
    if (mounted) setState(() {});
  }

  void _onText() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _focus.removeListener(_onFocus);
    widget.controller.removeListener(_onText);
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final focused = _focus.hasFocus;
    final hasText = widget.controller.text.isNotEmpty;
    return Padding(
      padding: widget.padding,
      child: AnimatedContainer(
        duration: AppTokens.motionFast,
        curve: AppTokens.motionCurve,
        height: 46,
        padding: const EdgeInsets.only(left: 14, right: 6),
        decoration: BoxDecoration(
          color: palette.inputFill,
          borderRadius: BorderRadius.circular(AppTokens.radiusPill),
          border: Border.all(
            color: focused ? palette.primary : palette.border,
            width: focused ? 1.3 : 1,
          ),
          boxShadow: focused
              ? [BoxShadow(color: palette.focusGlow, blurRadius: 14, spreadRadius: 1)]
              : AppTokens.shadows(palette.shadowBase),
        ),
        child: Row(
          children: [
            Icon(
              Icons.search_rounded,
              size: 19,
              color: focused ? palette.primary : palette.textTertiary,
            ),
            const SizedBox(width: AppTokens.spaceSm + 2),
            Expanded(
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                autofocus: widget.autofocus,
                textInputAction: TextInputAction.search,
                textAlignVertical: TextAlignVertical.center,
                onChanged: widget.onChanged,
                style: TextStyle(
                  fontSize: AppTokens.textBodySm,
                  color: palette.textPrimary,
                  height: 1.2,
                ),
                decoration: InputDecoration(
                  isCollapsed: true,
                  isDense: true,
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  errorBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  contentPadding: EdgeInsets.zero,
                  hintText: widget.hintText,
                  hintStyle: TextStyle(
                    fontSize: AppTokens.textBodySm,
                    color: palette.textTertiary,
                    height: 1.2,
                  ),
                ),
              ),
            ),
            SizedBox(
              width: 34,
              height: 34,
              child: hasText
                  ? AppPressable(
                      onTap: widget.controller.clear,
                      borderRadius: BorderRadius.circular(17),
                      semanticLabel: '清空搜索内容',
                      child: Center(
                        child: Icon(Icons.close_rounded, size: 17, color: palette.textTertiary),
                      ),
                    )
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}

/// 统一空状态引导（精致图标底托 + 标题 + 说明 + 行动按钮）
class BrowserEmptyState extends StatelessWidget {
  const BrowserEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.action,
    this.compact = false,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? action;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return AppEmptyState(
      icon: icon,
      title: title,
      subtitle: subtitle,
      action: action,
      compact: compact,
    );
  }
}

/// 视频列表项（16:9 封面、时长角标、清晰度标签、播放按钮与进度记忆）
class VideoTile extends ConsumerStatefulWidget {
  const VideoTile({
    super.key,
    required this.video,
    required this.onPlay,
    required this.onDownload,
    required this.onCopy,
    required this.onFavorite,
    this.onDetail,
  });

  final DetectedVideo video;
  final VoidCallback onPlay;
  final VoidCallback onDownload;
  final VoidCallback onCopy;
  final VoidCallback onFavorite;
  final VoidCallback? onDetail;

  @override
  ConsumerState<VideoTile> createState() => _VideoTileState();
}

class _VideoTileState extends ConsumerState<VideoTile> {
  VideoPlayProgress? _progress;

  @override
  void initState() {
    super.initState();
    final settings = ref.read(browserSettingsProvider);
    if (settings.playProgressMemory) {
      ref
          .read(playerProvider.notifier)
          .loadProgress(widget.video)
          .then((value) {
        if (mounted && value != null && value.positionMs > 0 && !value.completed) {
          setState(() => _progress = value);
        }
      }).catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final palette = AppPalette.of(context);
    final video = widget.video;
    final meta = [
      if (video.quality != null && video.quality!.isNotEmpty) video.quality!,
      if (video.format != null && video.format!.isNotEmpty) video.format!.toUpperCase(),
      if (video.siteName != null && video.siteName!.isNotEmpty) video.siteName!,
    ].join(' · ');

    final progressRatio = _progress != null && (_progress!.durationMs > 0)
        ? (_progress!.positionMs / _progress!.durationMs).clamp(0.0, 1.0)
        : 0.0;
    final resumeText = _progress != null && _progress!.positionMs > 0
        ? '继续播放 ${formatDuration(Duration(milliseconds: _progress!.positionMs))} · ${(progressRatio * 100).round()}%'
        : null;

    return AppCard(
      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
      padding: const EdgeInsets.all(AppTokens.spaceMd),
      onTap: widget.onPlay,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildCover(theme, palette, progressRatio),
          const SizedBox(width: AppTokens.spaceMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  video.title?.trim().isNotEmpty == true ? video.title! : video.url,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textBody,
                    fontWeight: AppTokens.weightSemiBold,
                    color: palette.textPrimary,
                    height: 1.35,
                  ),
                ),
                if (meta.isNotEmpty) ...[
                  const SizedBox(height: AppTokens.spaceXs),
                  Text(
                    meta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: AppTokens.textCaption,
                      color: palette.textSecondary,
                    ),
                  ),
                ],
                if (resumeText != null) ...[
                  const SizedBox(height: AppTokens.spaceXs),
                  Text(
                    resumeText,
                    style: TextStyle(
                      fontSize: AppTokens.textCaption,
                      color: palette.primaryText,
                      fontWeight: AppTokens.weightMedium,
                    ),
                  ),
                ],
                const SizedBox(height: AppTokens.spaceSm),
                Row(
                  children: [
                    _miniAction(Icons.play_arrow, widget.onPlay, '播放'),
                    _miniAction(Icons.download_outlined, widget.onDownload, '下载'),
                    _miniAction(Icons.copy, widget.onCopy, '复制链接'),
                    AppIconButton(
                      icon: video.isFavorite ? Icons.favorite : Icons.favorite_border,
                      size: 32,
                      iconSize: AppTokens.iconSm,
                      color: video.isFavorite ? palette.danger : palette.textSecondary,
                      tooltip: video.isFavorite ? '取消收藏' : '收藏',
                      onPressed: widget.onFavorite,
                    ),
                    if (widget.onDetail != null)
                      AppIconButton(
                        icon: Icons.more_horiz,
                        size: 32,
                        iconSize: AppTokens.iconSm,
                        tooltip: '查看详情',
                        onPressed: widget.onDetail,
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCover(ThemeData theme, AppPalette palette, double progressRatio) {
    final video = widget.video;
    final duration = video.durationMs != null && video.durationMs! > 0
        ? formatDuration(Duration(milliseconds: video.durationMs!))
        : null;
    return AppPressable(
      onTap: widget.onPlay,
      borderRadius: BorderRadius.circular(AppTokens.radiusSm),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppTokens.radiusSm),
        child: Container(
          width: 112,
          height: 63,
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
                    size: AppTokens.iconLg,
                  ),
                )
              else
                Icon(
                  Icons.video_library_outlined,
                  color: palette.textTertiary,
                  size: AppTokens.iconLg,
                ),
              Container(
                color: Colors.black.withValues(alpha: 0.16),
                alignment: Alignment.center,
                child: Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.42),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.play_arrow, size: 18, color: Colors.white),
                ),
              ),
              if (duration != null)
                Positioned(
                  right: 4,
                  bottom: progressRatio > 0 ? 8 : 4,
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
              if (progressRatio > 0)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: SizedBox(
                    height: 3,
                    child: Align(
                      alignment: Alignment(progressRatio * 2 - 1, 0),
                      child: FractionallySizedBox(
                        widthFactor: progressRatio,
                        child: Container(color: palette.primary),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _miniAction(IconData icon, VoidCallback onTap, String tooltip) =>
      AppIconButton(
        icon: icon,
        size: 32,
        iconSize: AppTokens.iconSm,
        tooltip: tooltip,
        onPressed: onTap,
      );
}

/// 二次确认弹窗（统一圆角、阴影与操作按钮风格）
Future<bool> showBrowserConfirm(
  BuildContext context, {
  required String title,
  required String message,
  String confirmText = '确定',
  bool danger = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) => Dialog(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceXl,
          AppTokens.spaceXl,
          AppTokens.spaceXl,
          AppTokens.spaceLg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: TextStyle(
                fontSize: AppTokens.textTitle,
                fontWeight: AppTokens.weightSemiBold,
                color: AppPalette.of(ctx).textPrimary,
              ),
            ),
            const SizedBox(height: AppTokens.spaceMd),
            Text(
              message,
              style: TextStyle(
                fontSize: AppTokens.textBody,
                color: AppPalette.of(ctx).textSecondary,
                height: 1.5,
              ),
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
                  label: confirmText,
                  variant: danger
                      ? AppButtonVariant.dangerSoft
                      : AppButtonVariant.primary,
                  onPressed: () => Navigator.pop(ctx, true),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
  return result ?? false;
}
