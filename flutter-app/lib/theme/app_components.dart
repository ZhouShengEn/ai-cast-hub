import 'package:flutter/material.dart';

import 'app_tokens.dart';

/// 统一基础组件库
///
/// 所有组件只处理视觉、间距、动效与交互反馈，不承载任何业务逻辑。

/// 按压反馈容器：缩放 + 柔和背景变化，尊重系统「减少动态效果」
class AppPressable extends StatefulWidget {
  const AppPressable({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.borderRadius,
    this.highlightColor,
    this.padding,
    this.semanticLabel,
    this.scale = AppTokens.pressScale,
  });

  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final BorderRadius? borderRadius;
  final Color? highlightColor;
  final EdgeInsetsGeometry? padding;
  final String? semanticLabel;
  final double scale;

  @override
  State<AppPressable> createState() => _AppPressableState();
}

class _AppPressableState extends State<AppPressable> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final reduced = MediaQuery.disableAnimationsOf(context);
    final interactive = widget.onTap != null || widget.onLongPress != null;
    final radius = widget.borderRadius ??
        BorderRadius.circular(AppTokens.radiusCard);

    Widget result = AnimatedScale(
      scale: !reduced && interactive && _pressed ? widget.scale : 1.0,
      duration: AppTokens.motionFast,
      curve: AppTokens.motionCurve,
      child: AnimatedContainer(
        duration: AppTokens.motionFast,
        curve: AppTokens.motionCurve,
        padding: widget.padding,
        decoration: BoxDecoration(
          borderRadius: radius,
          color: _pressed
              ? (widget.highlightColor ??
                  palette.primary.withValues(alpha: palette.isDark ? 0.10 : 0.05))
              : Colors.transparent,
        ),
        child: widget.child,
      ),
    );

    if (!interactive) return result;

    return Semantics(
      button: widget.onTap != null,
      label: widget.semanticLabel,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) => setState(() => _pressed = false),
        onTapCancel: () => setState(() => _pressed = false),
        onTap: widget.onTap,
        onLongPress: widget.onLongPress,
        child: MouseRegion(
          cursor: SystemMouseCursors.click,
          child: result,
        ),
      ),
    );
  }
}

/// 统一卡片：纯白/深色表面、极浅描边、轻柔阴影、16px 圆角
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.padding = const EdgeInsets.all(AppTokens.cardPadding),
    this.margin = EdgeInsets.zero,
    this.color,
    this.borderColor,
    this.borderRadius = AppTokens.radiusCard,
    this.raised = false,
    this.showBorder = true,
  });

  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  final Color? color;
  final Color? borderColor;
  final double borderRadius;
  final bool raised;
  final bool showBorder;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final radius = BorderRadius.circular(borderRadius);
    final bg = color ?? palette.surface;

    return Container(
      margin: margin,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: radius,
        border: showBorder
            ? Border.all(color: borderColor ?? palette.border, width: 1)
            : null,
        boxShadow: AppTokens.shadows(palette.shadowBase, raised: raised),
      ),
      child: AppPressable(
        onTap: onTap,
        onLongPress: onLongPress,
        borderRadius: radius,
        padding: padding,
        child: child,
      ),
    );
  }
}

/// 按钮风格
enum AppButtonVariant { primary, secondary, tonal, ghost, danger, dangerSoft }

/// 统一按钮：44px 高度、14px 圆角、按压缩放反馈
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.variant = AppButtonVariant.primary,
    this.expanded = false,
    this.small = false,
    this.borderRadius,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final AppButtonVariant variant;
  final bool expanded;
  final bool small;
  final double? borderRadius;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final radius = BorderRadius.circular(
      borderRadius ?? (small ? AppTokens.radiusSm : AppTokens.radiusControl),
    );
    final height = small ? 36.0 : AppTokens.controlHeight;
    final fg = switch (variant) {
      AppButtonVariant.primary => Colors.white,
      AppButtonVariant.secondary => palette.textPrimary,
      AppButtonVariant.tonal => palette.primaryText,
      AppButtonVariant.ghost => palette.primaryText,
      AppButtonVariant.danger => Colors.white,
      AppButtonVariant.dangerSoft => palette.dangerText,
    };
    final bg = switch (variant) {
      AppButtonVariant.primary => palette.primary,
      AppButtonVariant.secondary => palette.surface,
      AppButtonVariant.tonal => palette.primarySoft,
      AppButtonVariant.ghost => Colors.transparent,
      AppButtonVariant.danger => palette.danger,
      AppButtonVariant.dangerSoft => palette.dangerSoft,
    };
    final BoxBorder? border = switch (variant) {
      AppButtonVariant.secondary => Border.all(color: palette.borderStrong),
      AppButtonVariant.dangerSoft =>
        Border.all(color: palette.danger.withValues(alpha: 0.25)),
      _ => null,
    };

    final content = Row(
      mainAxisSize: expanded ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[
          Icon(icon, size: small ? AppTokens.iconSm : AppTokens.iconMd, color: fg),
          const SizedBox(width: AppTokens.spaceSm),
        ],
        Text(
          label,
          style: TextStyle(
            fontSize: small ? AppTokens.textBodySm : AppTokens.textBody,
            fontWeight: AppTokens.weightMedium,
            color: fg,
          ),
        ),
      ],
    );

    return AppPressable(
      onTap: onPressed,
      borderRadius: radius,
      highlightColor: palette.shadowBase.withValues(alpha: 0.06),
      child: AnimatedContainer(
        duration: AppTokens.motionFast,
        curve: AppTokens.motionCurve,
        height: height,
        width: expanded ? double.infinity : null,
        padding: EdgeInsets.symmetric(
          horizontal: small ? AppTokens.spaceMd : AppTokens.spaceLg,
        ),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: onPressed == null
              ? bg.withValues(alpha: 0.45)
              : bg,
          borderRadius: radius,
          border: border,
          boxShadow: variant == AppButtonVariant.primary && onPressed != null
              ? [
                  BoxShadow(
                    color: palette.primary.withValues(alpha: 0.18),
                    blurRadius: 12,
                    offset: const Offset(0, 3),
                  ),
                ]
              : null,
        ),
        child: content,
      ),
    );
  }
}

/// 圆形图标按钮：统一触控热区与按压反馈
class AppIconButton extends StatelessWidget {
  const AppIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.tooltip,
    this.size = AppTokens.iconButtonSize,
    this.iconSize = AppTokens.iconLg,
    this.color,
    this.badgeCount = 0,
    this.filled = false,
    this.semanticLabel,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final double size;
  final double iconSize;
  final Color? color;
  final int badgeCount;
  final bool filled;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final iconColor = color ?? (filled ? palette.primary : palette.textSecondary);
    Widget child = Icon(icon, size: iconSize, color: iconColor);
    if (badgeCount > 0) {
      child = Badge(
        isLabelVisible: badgeCount > 0,
        smallSize: 7,
        label: Text('$badgeCount'),
        child: child,
      );
    }
    return Tooltip(
      message: tooltip ?? semanticLabel ?? '',
      child: AppPressable(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(size / 2),
        highlightColor: palette.primary.withValues(alpha: 0.09),
        semanticLabel: semanticLabel ?? tooltip,
        child: SizedBox(
          width: size >= AppTokens.touchTarget ? size : AppTokens.touchTarget,
          height: size >= AppTokens.touchTarget ? size : AppTokens.touchTarget,
          child: Center(child: child),
        ),
      ),
    );
  }
}

/// 统一输入框：54px 主搜索框 / 46px 标准控件、聚焦主题色光晕
class AppTextField extends StatefulWidget {
  const AppTextField({
    super.key,
    this.controller,
    this.focusNode,
    this.hintText,
    this.labelText,
    this.prefixIcon,
    this.prefixWidget,
    this.suffix,
    this.onSubmitted,
    this.onChanged,
    this.onTap,
    this.autofocus = false,
    this.keyboardType,
    this.textInputAction,
    this.maxLines = 1,
    this.height = AppTokens.controlHeight,
    this.contentPadding,
    this.selectAllOnTap = false,
    this.currentText,
    this.enabled = true,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? hintText;
  final String? labelText;
  final IconData? prefixIcon;
  final Widget? prefixWidget;
  final Widget? suffix;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onTap;
  final bool autofocus;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final int maxLines;
  final double height;
  final EdgeInsetsGeometry? contentPadding;
  final bool selectAllOnTap;
  final String? currentText;
  final bool enabled;

  @override
  State<AppTextField> createState() => _AppTextFieldState();
}

class _AppTextFieldState extends State<AppTextField> {
  late final FocusNode _localFocus = FocusNode();
  bool _focused = false;

  FocusNode get _focus => widget.focusNode ?? _localFocus;

  @override
  void initState() {
    super.initState();
    _focus.addListener(_onFocusChange);
  }

  void _onFocusChange() {
    if (mounted) setState(() => _focused = _focus.hasFocus);
  }

  @override
  void dispose() {
    _focus.removeListener(_onFocusChange);
    _localFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final radius = BorderRadius.circular(AppTokens.radiusControl);
    final defaultPadding = widget.maxLines > 1
        ? const EdgeInsets.symmetric(horizontal: AppTokens.spaceLg, vertical: AppTokens.spaceMd)
        : EdgeInsets.symmetric(
            horizontal: widget.prefixIcon != null || widget.prefixWidget != null
                ? AppTokens.spaceSm
                : AppTokens.spaceLg,
            vertical: 0,
          );
    Widget? prefix = widget.prefixWidget;
    if (prefix == null && widget.prefixIcon != null) {
      prefix = SizedBox(
        width: 40,
        child: Icon(
          widget.prefixIcon,
          size: AppTokens.iconMd,
          color: _focused ? palette.primary : palette.textTertiary,
        ),
      );
    }

    return AnimatedContainer(
      duration: AppTokens.motionNormal,
      curve: AppTokens.motionCurve,
      decoration: BoxDecoration(
        color: widget.enabled ? palette.inputFill : palette.surfaceMuted,
        borderRadius: radius,
        border: Border.all(
          color: _focused ? palette.primary : palette.border,
          width: _focused ? 1.5 : 1,
        ),
        boxShadow: _focused
            ? [
                BoxShadow(color: palette.focusGlow, blurRadius: 16, spreadRadius: 1),
              ]
            : AppTokens.shadows(palette.shadowBase),
      ),
      child: SizedBox(
        height: widget.maxLines > 1 ? null : widget.height,
        child: TextField(
          controller: widget.controller,
          focusNode: _focus,
          autofocus: widget.autofocus,
          enabled: widget.enabled,
          keyboardType: widget.keyboardType,
          textInputAction: widget.textInputAction,
          maxLines: widget.maxLines,
          onSubmitted: widget.onSubmitted,
          onChanged: widget.onChanged,
          onTap: widget.onTap != null
              ? () {
                  final text = widget.currentText ?? widget.controller?.text;
                  if (widget.selectAllOnTap && text != null && text.isNotEmpty) {
                    widget.controller?.selection =
                        TextSelection(baseOffset: 0, extentOffset: text.length);
                  }
                  widget.onTap?.call();
                }
              : (widget.selectAllOnTap
                  ? () {
                      final text = widget.currentText ?? widget.controller?.text;
                      if (text != null && text.isNotEmpty) {
                        widget.controller?.selection =
                            TextSelection(baseOffset: 0, extentOffset: text.length);
                      }
                    }
                  : null),
          style: TextStyle(
            fontSize: AppTokens.textSubtitle,
            fontWeight: AppTokens.weightRegular,
            color: palette.textPrimary,
            height: widget.maxLines > 1 ? 1.45 : 1,
          ),
          decoration: InputDecoration(
            hintText: widget.hintText,
            labelText: widget.labelText,
            labelStyle: TextStyle(fontSize: AppTokens.textBody, color: palette.textSecondary),
            hintStyle: TextStyle(fontSize: AppTokens.textBody, color: palette.textTertiary),
            prefixIcon: prefix,
            prefixIconConstraints: const BoxConstraints(minWidth: 40),
            suffixIcon: widget.suffix,
            filled: false,
            isDense: true,
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            errorBorder: InputBorder.none,
            disabledBorder: InputBorder.none,
            contentPadding: widget.contentPadding ?? defaultPadding,
          ),
        ),
      ),
    );
  }
}

/// 统一胶囊标签 Chip
class AppChip extends StatelessWidget {
  const AppChip({
    super.key,
    required this.label,
    this.icon,
    this.leading,
    this.selected = false,
    this.color,
    this.onTap,
    this.onDeleted,
    this.onLongPress,
    this.compact = false,
    this.checkmark = false,
  });

  final String label;
  final IconData? icon;
  final Widget? leading;
  final bool selected;
  final Color? color;
  final VoidCallback? onTap;
  final VoidCallback? onDeleted;
  final VoidCallback? onLongPress;
  final bool compact;
  final bool checkmark;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final accent = color ?? palette.primary;
    final bg = color != null
        ? accent.withValues(alpha: selected ? 0.24 : 0.12)
        : (selected ? palette.primary : palette.surface);
    final fg = color != null
        ? Color.lerp(accent, palette.isDark ? Colors.white : Colors.black,
            palette.isDark ? 0.55 : 0.28)!
        : (selected ? Colors.white : palette.textSecondary);

    final content = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (checkmark && selected) ...[
          Icon(Icons.check, size: AppTokens.iconSm, color: fg),
          const SizedBox(width: AppTokens.spaceXs),
        ] else if (leading != null) ...[
          leading!,
          const SizedBox(width: AppTokens.spaceXs),
        ] else if (icon != null) ...[
          Icon(icon, size: AppTokens.iconSm, color: fg),
          const SizedBox(width: AppTokens.spaceXs),
        ],
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 220),
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: compact ? AppTokens.textBodySm : AppTokens.textBody,
              fontWeight: selected ? AppTokens.weightMedium : AppTokens.weightRegular,
              color: fg,
            ),
          ),
        ),
        if (onDeleted != null) ...[
          const SizedBox(width: AppTokens.spaceXs),
          GestureDetector(
            onTap: onDeleted,
            child: Padding(
              padding: const EdgeInsets.all(2),
              child: Icon(Icons.close, size: 14, color: fg.withValues(alpha: 0.75)),
            ),
          ),
        ],
      ],
    );

    return AppPressable(
      onTap: onTap,
      onLongPress: onLongPress,
      borderRadius: BorderRadius.circular(AppTokens.radiusPill),
      padding: EdgeInsets.symmetric(
        horizontal: compact ? AppTokens.spaceMd : AppTokens.spaceLg,
        vertical: compact ? AppTokens.spaceXs + 2 : AppTokens.spaceSm,
      ),
      child: AnimatedContainer(
        duration: AppTokens.motionFast,
        curve: AppTokens.motionCurve,
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppTokens.radiusPill),
          border: Border.all(
            color: selected
                ? accent.withValues(alpha: 0.35)
                : palette.border.withValues(alpha: palette.isDark ? 1 : 0.8),
            width: 1,
          ),
          boxShadow: selected
              ? [
                  BoxShadow(
                    color: accent.withValues(alpha: 0.12),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ]
              : null,
        ),
        child: content,
      ),
    );
  }
}

/// 统一开关：轻微弹性动画
class AppSwitch extends StatelessWidget {
  const AppSwitch({
    super.key,
    required this.value,
    required this.onChanged,
  });

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final reduced = MediaQuery.disableAnimationsOf(context);
    return Semantics(
      label: '开关',
      toggled: value,
      child: GestureDetector(
        onTap: () => onChanged(!value),
        child: AnimatedContainer(
          duration: AppTokens.motionNormal,
          curve: AppTokens.motionCurve,
          width: 48,
          height: 28,
          padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppTokens.radiusPill),
            color: value ? palette.primary : palette.borderStrong,
          ),
          child: AnimatedAlign(
            duration: reduced ? Duration.zero : AppTokens.motionNormal,
            curve: reduced ? Curves.linear : Curves.easeOutBack,
            alignment: value ? Alignment.centerRight : Alignment.centerLeft,
            child: Container(
              width: 22,
              height: 22,
              decoration: BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: palette.shadowBase.withValues(alpha: 0.16),
                    blurRadius: 4,
                    offset: const Offset(0, 1),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 统一模块标题栏
class AppSectionHeader extends StatelessWidget {
  const AppSectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
    this.icon,
    this.trailing,
  });

  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final IconData? icon;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return Row(
      children: [
        if (icon != null) ...[
          Icon(icon, size: AppTokens.iconMd, color: palette.primary),
          const SizedBox(width: AppTokens.spaceSm),
        ],
        Text(
          title,
          style: TextStyle(
            fontSize: AppTokens.textTitle,
            fontWeight: AppTokens.weightSemiBold,
            color: palette.textPrimary,
          ),
        ),
        const Spacer(),
        if (trailing != null)
          trailing!
        else if (actionLabel != null && onAction != null)
          AppPressable(
            onTap: onAction,
            borderRadius: BorderRadius.circular(AppTokens.radiusSm),
            padding: const EdgeInsets.symmetric(
              horizontal: AppTokens.spaceSm,
              vertical: AppTokens.spaceXs,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  actionLabel!,
                  style: TextStyle(
                    fontSize: AppTokens.textBodySm,
                    fontWeight: AppTokens.weightMedium,
                    color: palette.primaryText,
                  ),
                ),
                Icon(
                  Icons.chevron_right,
                  size: AppTokens.iconSm,
                  color: palette.primaryText,
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// 状态点（不同状态使用不同颜色 + 可选呼吸过渡）
class AppStatusDot extends StatefulWidget {
  const AppStatusDot({
    super.key,
    required this.color,
    this.pulse = false,
    this.size = 8,
  });

  final Color color;
  final bool pulse;
  final double size;

  @override
  State<AppStatusDot> createState() => _AppStatusDotState();
}

class _AppStatusDotState extends State<AppStatusDot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1600),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduced = MediaQuery.disableAnimationsOf(context);
    return AnimatedContainer(
      duration: AppTokens.motionNormal,
      width: widget.size,
      height: widget.size,
      decoration: BoxDecoration(
        color: widget.color,
        shape: BoxShape.circle,
        boxShadow: [
          BoxShadow(
            color: widget.color.withValues(alpha: 0.28),
            blurRadius: widget.pulse && !reduced ? 6 : 3,
          ),
        ],
      ),
      child: widget.pulse && !reduced
          ? AnimatedBuilder(
              animation: _ctrl,
              builder: (_, __) => Container(
                margin: EdgeInsets.all(1 + _ctrl.value * 2),
                decoration: BoxDecoration(
                  color: widget.color,
                  shape: BoxShape.circle,
                ),
              ),
            )
          : null,
    );
  }
}

/// 统一空状态：精致线性图标底托 + 主标题 + 辅助说明 + 可选行动按钮
class AppEmptyState extends StatelessWidget {
  const AppEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
    this.action,
    this.compact = false,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Widget? action;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return Center(
      child: Padding(
        padding: EdgeInsets.all(compact ? AppTokens.spaceLg : AppTokens.spaceXxxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Container(
              width: compact ? 56 : 72,
              height: compact ? 56 : 72,
              decoration: BoxDecoration(
                color: palette.primarySoft,
                shape: BoxShape.circle,
              ),
              child: Icon(
                icon,
                size: compact ? 26 : 32,
                color: palette.primary.withValues(alpha: 0.85),
              ),
            ),
            SizedBox(height: compact ? AppTokens.spaceMd : AppTokens.spaceLg),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: compact ? AppTokens.textBody : AppTokens.textTitle,
                fontWeight: AppTokens.weightSemiBold,
                color: palette.textPrimary,
              ),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: AppTokens.spaceXs + 2),
              Text(
                subtitle!,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: AppTokens.textBodySm,
                  color: palette.textSecondary,
                  height: 1.45,
                ),
              ),
            ],
            if (action != null || (actionLabel != null && onAction != null)) ...[
              const SizedBox(height: AppTokens.spaceLg),
              action ??
                  AppButton(
                    label: actionLabel!,
                    onPressed: onAction,
                    variant: AppButtonVariant.tonal,
                    small: true,
                  ),
            ],
          ],
        ),
      ),
    );
  }
}

/// 骨架屏占位（与真实卡片圆角、间距一致）
class AppSkeleton extends StatefulWidget {
  const AppSkeleton({
    super.key,
    this.width,
    this.height = 14,
    this.borderRadius = AppTokens.radiusSm,
  });

  final double? width;
  final double height;
  final double borderRadius;

  @override
  State<AppSkeleton> createState() => _AppSkeletonState();
}

class _AppSkeletonState extends State<AppSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    )..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final reduced = MediaQuery.disableAnimationsOf(context);
    final base = palette.surfaceMuted;
    final highlight = palette.surfaceElevated.withValues(alpha: 0.9);
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, __) {
        final t = reduced
            ? 0.5
            : 0.5 + 0.5 * ((_ctrl.value * 2 - 1).abs() * 2 - 1);
        return Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            color: Color.lerp(base, highlight, t.clamp(0.0, 1.0)),
            borderRadius: BorderRadius.circular(widget.borderRadius),
          ),
        );
      },
    );
  }
}

/// 页面加载骨架（卡片列表）
class AppSkeletonList extends StatelessWidget {
  const AppSkeletonList({super.key, this.count = 4});

  final int count;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppTokens.screenPadding),
      child: Column(
        children: [
          const AppSkeleton(height: AppTokens.searchHeight, borderRadius: AppTokens.radiusControl),
          const SizedBox(height: AppTokens.sectionGap),
          ...List.generate(count, (index) => Padding(
                padding: const EdgeInsets.only(bottom: AppTokens.itemGap),
                child: AppCard(
                  padding: const EdgeInsets.all(AppTokens.cardPadding),
                  child: Row(
                    children: [
                      const AppSkeleton(width: 44, height: 44, borderRadius: AppTokens.radiusControl),
                      const SizedBox(width: AppTokens.spaceLg),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AppSkeleton(width: 120 + (index % 3) * 40, height: 14),
                            const SizedBox(height: AppTokens.spaceSm),
                            const AppSkeleton(width: 180, height: 11),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              )),
        ],
      ),
    );
  }
}

/// 统一进度条：细轨道、主题色填充、圆角端点
class AppProgressBar extends StatelessWidget {
  const AppProgressBar({
    super.key,
    required this.progress,
    this.height = 5,
    this.color,
    this.trackColor,
    this.label,
  });

  final double progress;
  final double height;
  final Color? color;
  final Color? trackColor;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final clamped = progress.clamp(0.0, 1.0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(AppTokens.radiusPill),
          child: Container(
            height: height,
            color: trackColor ?? palette.surfaceMuted,
            child: AnimatedAlign(
              duration: AppTokens.motionNormal,
              curve: AppTokens.motionCurve,
              alignment: Alignment(clamped * 2 - 1, 0),
              child: FractionallySizedBox(
                widthFactor: clamped,
                heightFactor: 1,
                child: Container(
                  decoration: BoxDecoration(
                    color: color ?? palette.primary,
                    borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                  ),
                ),
              ),
            ),
          ),
        ),
        if (label != null) ...[
          const SizedBox(height: AppTokens.spaceXs),
          Text(
            label!,
            style: TextStyle(fontSize: AppTokens.textCaption, color: palette.textTertiary),
          ),
        ],
      ],
    );
  }
}

/// 统一底部抽屉：20px 顶部圆角、拖拽把手、柔和遮罩与滑入动画
class AppBottomSheet {
  AppBottomSheet._();

  static Future<T?> show<T>(
    BuildContext context, {
    required Widget child,
    String? title,
    Widget? trailing,
    bool showHandle = true,
    bool isScrollControlled = true,
    Color? backgroundColor,
  }) {
    final palette = AppPalette.of(context);
    return showModalBottomSheet<T>(
      context: context,
      isScrollControlled: isScrollControlled,
      backgroundColor: backgroundColor ?? palette.surfaceElevated,
      barrierColor: palette.scrim,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppTokens.radiusSheet),
        ),
      ),
      builder: (ctx) => SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (showHandle) ...[
                const SizedBox(height: AppTokens.spaceSm),
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: palette.borderStrong,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ],
              if (title != null || trailing != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppTokens.spaceLg,
                    AppTokens.spaceMd,
                    AppTokens.spaceSm,
                    AppTokens.spaceSm,
                  ),
                  child: Row(
                    children: [
                      if (title != null)
                        Expanded(
                          child: Text(
                            title,
                            style: TextStyle(
                              fontSize: AppTokens.textTitle,
                              fontWeight: AppTokens.weightSemiBold,
                              color: palette.textPrimary,
                            ),
                          ),
                        ),
                      if (trailing != null) trailing,
                    ],
                  ),
                ),
              child,
            ],
          ),
        ),
      ),
    );
  }
}

/// 统一轻提示（自动消失，避免频繁打断）
class AppToast {
  AppToast._();

  static void show(
    BuildContext context,
    String message, {
    bool error = false,
    Duration duration = const Duration(seconds: 2),
  }) {
    final palette = AppPalette.of(context);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(
                error ? Icons.error_outline : Icons.check_circle_outline,
                size: AppTokens.iconMd,
                color: error ? palette.dangerText : palette.success,
              ),
              const SizedBox(width: AppTokens.spaceSm),
              Expanded(
                child: Text(
                  message,
                  style: TextStyle(
                    fontSize: AppTokens.textBody,
                    color: palette.isDark ? palette.textPrimary : Colors.white,
                  ),
                ),
              ),
            ],
          ),
          duration: duration,
          margin: const EdgeInsets.all(AppTokens.spaceLg),
          padding: const EdgeInsets.symmetric(
            horizontal: AppTokens.spaceLg,
            vertical: AppTokens.spaceMd,
          ),
          backgroundColor: palette.isDark ? palette.surfaceElevated : palette.textPrimary,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppTokens.radiusControl),
            side: BorderSide(
              color: palette.isDark ? palette.border : Colors.transparent,
            ),
          ),
        ),
      );
  }
}

/// 统一设置项行（图标 + 标题 + 说明 + 右侧控件）
class AppSettingsTile extends StatelessWidget {
  const AppSettingsTile({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.trailing,
    this.onTap,
    this.isDanger = false,
    this.contentPadding = const EdgeInsets.symmetric(
      horizontal: AppTokens.cardPadding,
      vertical: AppTokens.spaceSm + 2,
    ),
  });

  final String title;
  final String? subtitle;
  final IconData? icon;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool isDanger;
  final EdgeInsetsGeometry contentPadding;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final row = Row(
      children: [
        if (icon != null) ...[
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: isDanger ? palette.dangerSoft : palette.surfaceMuted,
              borderRadius: BorderRadius.circular(AppTokens.radiusSm),
            ),
            child: Icon(
              icon,
              size: AppTokens.iconMd,
              color: isDanger ? palette.danger : palette.primary,
            ),
          ),
          const SizedBox(width: AppTokens.spaceMd),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontSize: AppTokens.textSubtitle,
                  fontWeight: AppTokens.weightMedium,
                  color: isDanger ? palette.dangerText : palette.textPrimary,
                ),
              ),
              if (subtitle != null) ...[
                const SizedBox(height: AppTokens.spaceXs),
                Text(
                  subtitle!,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: palette.textSecondary,
                    height: 1.35,
                  ),
                ),
              ],
            ],
          ),
        ),
        if (trailing != null) ...[
          const SizedBox(width: AppTokens.spaceMd),
          trailing!,
        ] else if (onTap != null)
          Icon(Icons.chevron_right, size: AppTokens.iconMd, color: palette.textTertiary),
      ],
    );

    if (onTap == null) {
      return Padding(padding: contentPadding, child: row);
    }
    return AppPressable(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppTokens.radiusCard),
      padding: contentPadding,
      child: row,
    );
  }
}
