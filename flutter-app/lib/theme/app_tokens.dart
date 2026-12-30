import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// 全局外观模式（与现有 BackgroundStyle 一一对应，避免主题层反向依赖 app.dart）
enum AppAppearance { day, night, eyeCare }

/// 同步外观状态的通知器；由 MyApp 在初始化与切换主题时写入
final ValueNotifier<AppAppearance> appAppearanceNotifier =
    ValueNotifier(AppAppearance.day);

/// 统一设计 Token
///
/// 只定义视觉常量（颜色 / 字号 / 字重 / 间距 / 圆角 / 阴影 / 图标尺寸 / 动效），
/// 不包含任何业务逻辑或状态管理。
abstract final class AppTokens {
  // ---------- 间距 ----------
  static const double spaceXxs = 2;
  static const double spaceXs = 4;
  static const double spaceSm = 8;
  static const double spaceMd = 12;
  static const double spaceLg = 16;
  static const double spaceXl = 20;
  static const double spaceXxl = 24;
  static const double spaceXxxl = 32;

  /// 页面统一左右安全边距
  static const double screenPadding = 16;

  /// 卡片标准内边距
  static const double cardPadding = 16;
  static const double cardPaddingLg = 20;

  /// 卡片间距
  static const double itemGap = 10;
  static const double sectionGap = 24;
  static const double headerGap = 12;

  // ---------- 圆角（统一体系） ----------
  static const double radiusSm = 10;
  static const double radiusControl = 14;
  static const double radiusCard = 16;
  static const double radiusSheet = 20;
  static const double radiusPill = 999;

  // ---------- 字号 ----------
  static const double textCaption = 12;
  static const double textBodySm = 13;
  static const double textBody = 14;
  static const double textSubtitle = 15;
  static const double textTitle = 16;
  static const double textTitleLg = 18;
  static const double textHeadline = 22;

  // ---------- 字重 ----------
  static const FontWeight weightRegular = FontWeight.w400;
  static const FontWeight weightMedium = FontWeight.w500;
  static const FontWeight weightSemiBold = FontWeight.w600;

  // ---------- 尺寸 ----------
  static const double iconSm = 16;
  static const double iconMd = 20;
  static const double iconLg = 24;
  static const double iconXl = 32;

  /// 最小触控热区
  static const double touchTarget = 44;

  /// 顶部圆形图标按钮触控尺寸
  static const double iconButtonSize = 40;

  /// 标准控件高度
  static const double controlHeight = 46;

  /// 首页搜索框高度
  static const double searchHeight = 54;

  /// 常用网站图标尺寸
  static const double siteIconSize = 52;

  // ---------- 动效 ----------
  static const Duration motionFast = Duration(milliseconds: 180);
  static const Duration motionNormal = Duration(milliseconds: 220);
  static const Duration motionSlow = Duration(milliseconds: 320);
  static const Curve motionCurve = Curves.easeOutCubic;
  static const Curve motionEmphasized = Curves.easeInOutCubicEmphasized;

  /// 按压缩放比例
  static const double pressScale = 0.985;

  // ---------- 阴影 ----------
  static List<BoxShadow> shadows(Color color, {bool raised = false}) {
    if (raised) {
      return [
        BoxShadow(
          color: color.withValues(alpha: 0.10),
          blurRadius: 24,
          offset: const Offset(0, 6),
          spreadRadius: 0,
        ),
        BoxShadow(
          color: color.withValues(alpha: 0.04),
          blurRadius: 8,
          offset: const Offset(0, 2),
        ),
      ];
    }
    return [
      BoxShadow(
        color: color.withValues(alpha: 0.045),
        blurRadius: 16,
        offset: const Offset(0, 3),
      ),
      BoxShadow(
        color: color.withValues(alpha: 0.02),
        blurRadius: 4,
        offset: const Offset(0, 1),
      ),
    ];
  }
}

/// 语义化调色板（白天 / 深色 / 护眼各自独立定义，非简单反色）
class AppPalette {
  const AppPalette({
    required this.appearance,
    required this.primary,
    required this.primarySoft,
    required this.primaryText,
    required this.background,
    required this.backgroundEnd,
    required this.surface,
    required this.surfaceElevated,
    required this.surfaceMuted,
    required this.inputFill,
    required this.codeFill,
    required this.textPrimary,
    required this.textSecondary,
    required this.textTertiary,
    required this.border,
    required this.borderStrong,
    required this.danger,
    required this.dangerSoft,
    required this.dangerText,
    required this.success,
    required this.successSoft,
    required this.warning,
    required this.warningSoft,
    required this.glass,
    required this.scrim,
    required this.shadowBase,
    required this.focusGlow,
  });

  final AppAppearance appearance;
  final Color primary;
  final Color primarySoft;
  final Color primaryText;
  final Color background;
  final Color backgroundEnd;
  final Color surface;
  final Color surfaceElevated;
  final Color surfaceMuted;
  final Color inputFill;
  final Color codeFill;
  final Color textPrimary;
  final Color textSecondary;
  final Color textTertiary;
  final Color border;
  final Color borderStrong;
  final Color danger;
  final Color dangerSoft;
  final Color dangerText;
  final Color success;
  final Color successSoft;
  final Color warning;
  final Color warningSoft;
  final Color glass;
  final Color scrim;
  final Color shadowBase;
  final Color focusGlow;

  bool get isDark => appearance == AppAppearance.night;

  static AppPalette of(BuildContext context) {
    final brightness = Theme.of(context).brightness;
    switch (appAppearanceNotifier.value) {
      case AppAppearance.night:
        return dark;
      case AppAppearance.eyeCare:
        return eyeCare;
      case AppAppearance.day:
        // 系统深色衍生主题时使用深色令牌
        return brightness == Brightness.dark ? dark : light;
    }
  }

  static const AppPalette light = AppPalette(
    appearance: AppAppearance.day,
    primary: Color(0xFF2E6BFF),
    primarySoft: Color(0xFFEDF3FF),
    primaryText: Color(0xFF1F55D6),
    background: Color(0xFFF7F9FC),
    backgroundEnd: Color(0xFFF1F5FA),
    surface: Colors.white,
    surfaceElevated: Colors.white,
    surfaceMuted: Color(0xFFF1F4F9),
    inputFill: Colors.white,
    codeFill: Color(0xFFEFF3F8),
    textPrimary: Color(0xFF172033),
    textSecondary: Color(0xFF5B677D),
    textTertiary: Color(0xFF8894A8),
    border: Color(0xFFE7ECF4),
    borderStrong: Color(0xFFD5DEEB),
    danger: Color(0xFFE14B52),
    dangerSoft: Color(0xFFFFF1F1),
    dangerText: Color(0xFFC3343B),
    success: Color(0xFF2CA36C),
    successSoft: Color(0xFFEAF8F1),
    warning: Color(0xFFD38627),
    warningSoft: Color(0xFFFFF6E8),
    glass: Color(0xE8FFFFFF),
    scrim: Color(0x52000000),
    shadowBase: Color(0xFF1B2A4A),
    focusGlow: Color(0x262E6BFF),
  );

  static const AppPalette dark = AppPalette(
    appearance: AppAppearance.night,
    primary: Color(0xFF74A2FF),
    primarySoft: Color(0xFF1B2C4D),
    primaryText: Color(0xFFA8C4FF),
    background: Color(0xFF0F141D),
    backgroundEnd: Color(0xFF131924),
    surface: Color(0xFF181F2B),
    surfaceElevated: Color(0xFF202838),
    surfaceMuted: Color(0xFF222B3B),
    inputFill: Color(0xFF202838),
    codeFill: Color(0xFF131A26),
    textPrimary: Color(0xFFEEF2FA),
    textSecondary: Color(0xFFA4B0C4),
    textTertiary: Color(0xFF7A879D),
    border: Color(0xFF2A3446),
    borderStrong: Color(0xFF39455C),
    danger: Color(0xFFFF6E73),
    dangerSoft: Color(0xFF3A2227),
    dangerText: Color(0xFFFFA3A6),
    success: Color(0xFF4CCE8E),
    successSoft: Color(0xFF163527),
    warning: Color(0xFFE5A44C),
    warningSoft: Color(0xFF3A2C1A),
    glass: Color(0xDF181F2B),
    scrim: Color(0x66000000),
    shadowBase: Color(0xFF000000),
    focusGlow: Color(0x3374A2FF),
  );

  static const AppPalette eyeCare = AppPalette(
    appearance: AppAppearance.eyeCare,
    primary: Color(0xFF8D6E3F),
    primarySoft: Color(0xFFF2E9D8),
    primaryText: Color(0xFF6D5229),
    background: Color(0xFFF7F3EA),
    backgroundEnd: Color(0xFFF2EBDD),
    surface: Color(0xFFFFFBF2),
    surfaceElevated: Color(0xFFFFFBF2),
    surfaceMuted: Color(0xFFF0E8D9),
    inputFill: Color(0xFFFFFBF2),
    codeFill: Color(0xFFEDE4D3),
    textPrimary: Color(0xFF3B3126),
    textSecondary: Color(0xFF726450),
    textTertiary: Color(0xFF9A8B75),
    border: Color(0xFFE5DAC8),
    borderStrong: Color(0xFFD5C7B0),
    danger: Color(0xFFC95A52),
    dangerSoft: Color(0xFFFFECE7),
    dangerText: Color(0xFFAB4039),
    success: Color(0xFF4A8B62),
    successSoft: Color(0xFFE8F2E8),
    warning: Color(0xFFB98232),
    warningSoft: Color(0xFFFAF0DB),
    glass: Color(0xE8FFFBF2),
    scrim: Color(0x523B3126),
    shadowBase: Color(0xFF6B5436),
    focusGlow: Color(0x268D6E3F),
  );

  /// 解析 #RRGGBB 色串
  static Color? parseHex(String hex) => _parseHex(hex);

  /// 根据十六进制色串解析柔和标签色，自动适配深色模式
  Color softTagColor(String hex, {bool selected = false}) {
    final parsed = _parseHex(hex);
    if (parsed == null) return selected ? primarySoft : surfaceMuted;
    if (isDark) {
      return selected
          ? parsed.withValues(alpha: 0.30)
          : parsed.withValues(alpha: 0.16);
    }
    return parsed.withValues(alpha: selected ? 0.20 : 0.11);
  }

  Color tagTextColor(String hex) {
    final parsed = _parseHex(hex);
    if (parsed == null) return primaryText;
    if (isDark) return Color.lerp(parsed, Colors.white, 0.55)!;
    return Color.lerp(parsed, Colors.black, 0.30)!;
  }
}

Color? _parseHex(String hex) {
  final cleaned = hex.replaceAll('#', '');
  if (cleaned.length != 6) return null;
  final value = int.tryParse('FF$cleaned', radix: 16);
  return value == null ? null : Color(value);
}

/// 统一 ThemeData 构建器
abstract final class AppTheme {
  static ThemeData build(AppAppearance appearance) {
    final palette = switch (appearance) {
      AppAppearance.night => AppPalette.dark,
      AppAppearance.eyeCare => AppPalette.eyeCare,
      AppAppearance.day => AppPalette.light,
    };
    final brightness =
        appearance == AppAppearance.night ? Brightness.dark : Brightness.light;
    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: palette.primary,
      onPrimary: Colors.white,
      primaryContainer: palette.primarySoft,
      onPrimaryContainer: palette.primaryText,
      secondary: palette.primaryText,
      onSecondary: Colors.white,
      secondaryContainer: palette.surfaceMuted,
      onSecondaryContainer: palette.textPrimary,
      tertiary: palette.success,
      onTertiary: Colors.white,
      tertiaryContainer: palette.successSoft,
      onTertiaryContainer: palette.success,
      error: palette.danger,
      onError: Colors.white,
      errorContainer: palette.dangerSoft,
      onErrorContainer: palette.dangerText,
      surface: palette.surface,
      onSurface: palette.textPrimary,
      surfaceContainerLowest: palette.surface,
      surfaceContainerLow: palette.surface,
      surfaceContainer: palette.surfaceMuted,
      surfaceContainerHigh: palette.surfaceMuted,
      surfaceContainerHighest: palette.codeFill,
      onSurfaceVariant: palette.textSecondary,
      outline: palette.borderStrong,
      outlineVariant: palette.border,
      inverseSurface: palette.textPrimary,
      onInverseSurface: palette.surface,
      inversePrimary: palette.primaryText,
      shadow: palette.shadowBase,
      scrim: palette.scrim,
    );

    final textTheme = TextTheme(
      displaySmall: TextStyle(
        fontSize: AppTokens.textHeadline,
        fontWeight: AppTokens.weightSemiBold,
        color: palette.textPrimary,
        height: 1.25,
      ),
      headlineSmall: TextStyle(
        fontSize: AppTokens.textTitleLg,
        fontWeight: AppTokens.weightSemiBold,
        color: palette.textPrimary,
        height: 1.3,
      ),
      titleLarge: TextStyle(
        fontSize: AppTokens.textTitleLg,
        fontWeight: AppTokens.weightSemiBold,
        color: palette.textPrimary,
      ),
      titleMedium: TextStyle(
        fontSize: AppTokens.textTitle,
        fontWeight: AppTokens.weightSemiBold,
        color: palette.textPrimary,
      ),
      titleSmall: TextStyle(
        fontSize: AppTokens.textSubtitle,
        fontWeight: AppTokens.weightMedium,
        color: palette.textPrimary,
      ),
      bodyLarge: TextStyle(
        fontSize: AppTokens.textSubtitle,
        fontWeight: AppTokens.weightRegular,
        color: palette.textPrimary,
        height: 1.45,
      ),
      bodyMedium: TextStyle(
        fontSize: AppTokens.textBody,
        fontWeight: AppTokens.weightRegular,
        color: palette.textPrimary,
        height: 1.45,
      ),
      bodySmall: TextStyle(
        fontSize: AppTokens.textBodySm,
        fontWeight: AppTokens.weightRegular,
        color: palette.textSecondary,
        height: 1.4,
      ),
      labelLarge: TextStyle(
        fontSize: AppTokens.textBody,
        fontWeight: AppTokens.weightMedium,
        color: palette.textPrimary,
      ),
      labelMedium: TextStyle(
        fontSize: AppTokens.textCaption,
        fontWeight: AppTokens.weightMedium,
        color: palette.textSecondary,
      ),
      labelSmall: TextStyle(
        fontSize: AppTokens.textCaption,
        fontWeight: AppTokens.weightRegular,
        color: palette.textTertiary,
      ),
    );

    final radius = BorderRadius.circular(AppTokens.radiusControl);

    InputDecorationTheme inputDecorationTheme = InputDecorationTheme(
      filled: true,
      fillColor: palette.inputFill,
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceLg,
        vertical: AppTokens.spaceMd + 2,
      ),
      hintStyle: TextStyle(
        fontSize: AppTokens.textBody,
        color: palette.textTertiary,
      ),
      labelStyle: TextStyle(
        fontSize: AppTokens.textBody,
        color: palette.textSecondary,
      ),
      border: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: palette.border)),
      enabledBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: palette.border)),
      focusedBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: palette.primary, width: 1.5),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: palette.danger),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: palette.danger, width: 1.5),
      ),
      disabledBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: palette.border.withValues(alpha: 0.6)),
      ),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: palette.background,
      cardColor: palette.surface,
      canvasColor: palette.background,
      dividerColor: palette.border,
      textTheme: textTheme,
      typography: Typography.material2021(platform: defaultTargetPlatform),
      appBarTheme: AppBarTheme(
        centerTitle: true,
        elevation: 0,
        scrolledUnderElevation: 0,
        backgroundColor: Colors.transparent,
        foregroundColor: palette.textPrimary,
        titleTextStyle: textTheme.titleMedium?.copyWith(
          fontSize: AppTokens.textTitle,
          fontWeight: AppTokens.weightMedium,
          color: palette.textPrimary,
        ),
        iconTheme: IconThemeData(color: palette.textSecondary, size: AppTokens.iconLg),
      ),
      cardTheme: CardThemeData(
        color: palette.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusCard),
          side: BorderSide(color: palette.border, width: 1),
        ),
      ),
      inputDecorationTheme: inputDecorationTheme,
      listTileTheme: ListTileThemeData(
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppTokens.cardPadding,
          vertical: AppTokens.spaceXs,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusCard),
        ),
        iconColor: palette.textSecondary,
        textColor: palette.textPrimary,
        subtitleTextStyle: TextStyle(
          fontSize: AppTokens.textBodySm,
          color: palette.textSecondary,
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          foregroundColor: palette.textSecondary,
          minimumSize: const Size(AppTokens.iconButtonSize, AppTokens.iconButtonSize),
          shape: const CircleBorder(),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: palette.primary,
          foregroundColor: Colors.white,
          minimumSize: const Size(64, AppTokens.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceXl),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppTokens.radiusControl),
          ),
          textStyle: const TextStyle(
            fontSize: AppTokens.textBody,
            fontWeight: AppTokens.weightMedium,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: palette.textPrimary,
          minimumSize: const Size(64, AppTokens.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceLg),
          side: BorderSide(color: palette.borderStrong),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppTokens.radiusControl),
          ),
          textStyle: const TextStyle(
            fontSize: AppTokens.textBody,
            fontWeight: AppTokens.weightMedium,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: palette.primaryText,
          minimumSize: const Size(AppTokens.touchTarget, AppTokens.touchTarget),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppTokens.radiusControl),
          ),
          textStyle: const TextStyle(
            fontSize: AppTokens.textBody,
            fontWeight: AppTokens.weightMedium,
          ),
        ),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return Colors.white;
          return palette.surface;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return palette.primary;
          return palette.borderStrong;
        }),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return palette.primary;
          return Colors.transparent;
        }),
        checkColor: WidgetStateProperty.all(Colors.white),
        side: BorderSide(color: palette.borderStrong, width: 1.5),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(6),
        ),
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: palette.primary,
        inactiveTrackColor: palette.borderStrong.withValues(alpha: 0.7),
        thumbColor: Colors.white,
        overlayColor: palette.primarySoft,
        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
        overlayShape: const RoundSliderOverlayShape(overlayRadius: 16),
        trackHeight: 4,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: palette.surfaceMuted,
        selectedColor: palette.primarySoft,
        disabledColor: palette.surfaceMuted.withValues(alpha: 0.5),
        labelStyle: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textPrimary),
        secondaryLabelStyle: TextStyle(fontSize: AppTokens.textBodySm, color: palette.primaryText),
        side: BorderSide.none,
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceSm),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: palette.surfaceElevated,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusSheet),
          side: BorderSide(color: palette.border),
        ),
        titleTextStyle: textTheme.titleMedium,
        contentTextStyle: textTheme.bodyMedium,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: palette.surfaceElevated,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        modalBarrierColor: palette.scrim,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(AppTokens.radiusSheet),
          ),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: palette.surfaceElevated,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusCard),
          side: BorderSide(color: palette.border),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: palette.textPrimary,
        contentTextStyle: TextStyle(
          fontSize: AppTokens.textBody,
          color: palette.surface,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusControl),
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: palette.primary,
        foregroundColor: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.radiusControl),
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: palette.primaryText,
        unselectedLabelColor: palette.textSecondary,
        labelStyle: const TextStyle(
          fontSize: AppTokens.textBody,
          fontWeight: AppTokens.weightMedium,
        ),
        unselectedLabelStyle: const TextStyle(fontSize: AppTokens.textBody),
        indicatorSize: TabBarIndicatorSize.label,
        dividerColor: Colors.transparent,
        indicator: UnderlineTabIndicator(
          borderSide: BorderSide(color: palette.primary, width: 2),
          insets: const EdgeInsets.symmetric(horizontal: AppTokens.spaceLg),
        ),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: _AppPageTransition(),
          TargetPlatform.iOS: _AppPageTransition(),
          TargetPlatform.linux: _AppPageTransition(),
          TargetPlatform.macOS: _AppPageTransition(),
          TargetPlatform.windows: _AppPageTransition(),
        },
      ),
    );
  }
}

/// 轻量淡入 + 上移的页面切换（返回自动反向）
class _AppPageTransition extends PageTransitionsBuilder {
  const _AppPageTransition();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final reduced = MediaQuery.disableAnimationsOf(context);
    if (reduced) return child;
    final curved = CurvedAnimation(
      parent: animation,
      curve: AppTokens.motionCurve,
      reverseCurve: AppTokens.motionCurve,
    );
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(
        position: Tween<Offset>(
          begin: const Offset(0, 0.025),
          end: Offset.zero,
        ).animate(curved),
        child: child,
      ),
    );
  }
}

/// 柔和页面背景渐变（避免大面积脏灰纯色）
class AppPageBackground extends StatelessWidget {
  const AppPageBackground({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [palette.background, palette.backgroundEnd],
        ),
      ),
      child: child,
    );
  }
}
