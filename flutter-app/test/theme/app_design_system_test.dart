import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:ai_cast_hub/theme/app_components.dart';
import 'package:ai_cast_hub/theme/app_tokens.dart';

/// 统一设计 Token 与基础组件的视觉/响应式冒烟测试
void main() {
  setUp(() => appAppearanceNotifier.value = AppAppearance.day);

  test('设计 Token 保持统一圆角、最小触控区与动效时长', () {
    expect(AppTokens.radiusCard, 16);
    expect(AppTokens.radiusSheet, 20);
    expect(AppTokens.radiusControl, 14);
    expect(AppTokens.touchTarget, greaterThanOrEqualTo(44));
    expect(AppTokens.iconButtonSize, greaterThanOrEqualTo(40));
    expect(AppTokens.screenPadding, 16);
    expect(AppTokens.searchHeight, greaterThanOrEqualTo(52));
    expect(AppTokens.motionFast.inMilliseconds, allOf(greaterThanOrEqualTo(150), lessThanOrEqualTo(260)));
    expect(AppTokens.motionNormal.inMilliseconds, allOf(greaterThanOrEqualTo(180), lessThanOrEqualTo(260)));
    expect(AppTokens.motionSlow.inMilliseconds, allOf(greaterThanOrEqualTo(260), lessThanOrEqualTo(360)));
  });

  test('白天 / 深色 / 护眼主题各自定义独立调色板', () {
    expect(AppPalette.light.isDark, isFalse);
    expect(AppPalette.dark.isDark, isTrue);
    expect(AppPalette.eyeCare.isDark, isFalse);
    expect(AppPalette.light.surface, isNot(AppPalette.eyeCare.surface));
    expect(AppTheme.build(AppAppearance.day).brightness, Brightness.light);
    expect(AppTheme.build(AppAppearance.night).brightness, Brightness.dark);
    expect(AppTheme.build(AppAppearance.eyeCare).brightness, Brightness.light);
  });

  for (final appearance in AppAppearance.values) {
    testWidgets('${appearance.name} 模式下基础组件在小屏无溢出', (tester) async {
      appAppearanceNotifier.value = appearance;
      await tester.binding.setSurfaceSize(const Size(320, 640));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      var switched = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.build(appearance),
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(AppTokens.screenPadding),
              child: Column(
                children: [
                  const AppTextField(
                    hintText: '搜索关键词或输入网址',
                    height: AppTokens.searchHeight,
                    prefixIcon: Icons.search,
                  ),
                  const SizedBox(height: AppTokens.spaceLg),
                  const Row(
                    children: [
                      AppChip(label: 'Google', selected: true, compact: true),
                      SizedBox(width: AppTokens.spaceSm),
                      AppChip(label: '百度', compact: true),
                    ],
                  ),
                  const SizedBox(height: AppTokens.spaceLg),
                  AppCard(
                    child: Row(
                      children: [
                        const Icon(Icons.public),
                        const SizedBox(width: AppTokens.spaceSm),
                        const Expanded(child: Text('常用网站卡片内容')),
                        AppSwitch(value: switched, onChanged: (v) => switched = v),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppTokens.spaceLg),
                  const AppProgressBar(progress: 0.42, label: '42%'),
                  const SizedBox(height: AppTokens.spaceLg),
                  Row(
                    children: [
                      AppButton(label: '重试', variant: AppButtonVariant.secondary,
                          onPressed: () {}),
                      const SizedBox(width: AppTokens.spaceSm),
                      AppButton(label: '设置服务器', onPressed: () {}),
                    ],
                  ),
                  const SizedBox(height: AppTokens.spaceLg),
                  const AppEmptyState(
                    icon: Icons.bookmark_border,
                    title: '还没有常用网站',
                    subtitle: '添加书签后会以图标网格展示在这里',
                    compact: true,
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('搜索关键词或输入网址'), findsOneWidget);
      expect(find.text('还没有常用网站'), findsOneWidget);

      await tester.tap(find.byType(AppSwitch));
      await tester.pumpAndSettle();
      expect(switched, isTrue);
    });
  }
}
