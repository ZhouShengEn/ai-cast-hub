import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:ai_cast_hub/browser/widgets/browser_ui.dart';

/// 浏览器模块 UI 冒烟测试（不触发真实网络与后台服务）
void main() {
  testWidgets('Browser UI smoke test', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: BrowserEmptyState(
            icon: Icons.public,
            title: '打开一个新标签页开始浏览',
            subtitle: '输入网址或搜索词',
          ),
        ),
      ),
    );
    expect(find.text('打开一个新标签页开始浏览'), findsOneWidget);
    expect(find.text('输入网址或搜索词'), findsOneWidget);
  });
}
