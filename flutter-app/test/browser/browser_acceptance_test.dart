import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'package:ai_cast_hub/browser/data/browser_dao.dart';
import 'package:ai_cast_hub/browser/data/browser_database.dart';
import 'package:ai_cast_hub/browser/models/settings.dart';
import 'package:ai_cast_hub/browser/models/video.dart';
import 'package:ai_cast_hub/browser/providers/browser_dependencies.dart';
import 'package:ai_cast_hub/browser/providers/browser_settings_provider.dart';
import 'package:ai_cast_hub/browser/providers/search_engine_provider.dart';
import 'package:ai_cast_hub/browser/providers/tab_manager_provider.dart';
import 'package:ai_cast_hub/browser/services/search_engine_service.dart';
import 'package:ai_cast_hub/browser/services/search_reachability.dart';
import 'package:ai_cast_hub/browser/services/video_detector.dart';
import 'package:ai_cast_hub/browser/widgets/browser_ui.dart';
import 'package:ai_cast_hub/browser/widgets/mobile_data_guide.dart';

class _MemorySettingsProvider extends BrowserSettingsProvider {
  _MemorySettingsProvider(super.dao);

  @override
  Future<void> load() async => state = const BrowserSettings();

  @override
  Future<void> update(BrowserSettings settings) async => state = settings;
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  group('验收 7：系统未开 VPN 默认百度，Google 可达时自动切回', () {
    late String dbPath;
    late BrowserDao dao;

    setUp(() async {
      final dir = await Directory.systemTemp.createTemp('browser_accept_');
      dbPath = '${dir.path}/browser.db';
      final db = BrowserDatabase.instance;
      db.factoryOverride = databaseFactoryFfi;
      db.pathOverride = dbPath;
      await db.close();
      dao = BrowserDao(database: db);
      await dao.seedDefaultEngines();
    });

    tearDown(() async {
      await BrowserDatabase.instance.close();
      final file = File(dbPath);
      if (file.existsSync()) await file.delete();
      final parent = file.parent;
      if (parent.existsSync()) await parent.delete(recursive: true);
    });

    test('可达性策略映射：不可达百度 / 可达 Google', () {
      expect(SearchReachability.recommendedEngineId(false), 'baidu');
      expect(SearchReachability.recommendedEngineId(true), 'google');
    });

    test('短超时探测超时或 HTTP 错误判定为不可达，并缓存结果', () async {
      var calls = 0;
      final service = SearchReachability(
        probe: () async {
          calls++;
          return false;
        },
        cacheTtl: const Duration(minutes: 5),
      );
      expect(await service.isGoogleReachable(), isFalse);
      expect(await service.isGoogleReachable(), isFalse);
      expect(calls, 1, reason: '缓存期内不应重复探测');
      expect(await service.isGoogleReachable(force: true), isFalse);
      expect(calls, 2);
    });

    test('无 VPN（Google 不可达）时默认百度并可正常解析搜索词', () async {
      final container = ProviderContainer(overrides: [
        browserDaoProvider.overrideWithValue(dao),
        searchReachabilityProvider.overrideWithValue(
          SearchReachability(probe: () async => false),
        ),
      ]);
      addTearDown(container.dispose);

      await container.read(browserSettingsProvider.notifier).load();
      final selected = await container.read(searchEngineProvider.notifier).syncAutoDefault();
      expect(selected, 'baidu');
      expect((await container.read(searchEngineProvider.notifier).defaultEngine())?.id, 'baidu');
      expect(container.read(browserSettingsProvider).autoDefaultEngine, isTrue);

      final service = SearchEngineService(dao);
      final target = await service.resolveInput('Flutter 教程');
      expect(target.isSearch, isTrue);
      expect(target.engineId, 'baidu');
      expect(target.url, contains('www.baidu.com/s?wd='));

      final direct = await service.resolveInput('https://cdn.example.com/a.mp4');
      expect(direct.isSearch, isFalse);
      expect(direct.url, 'https://cdn.example.com/a.mp4');
    });

    test('VPN 恢复（Google 可达）时自动切回 Google', () async {
      final container = ProviderContainer(overrides: [
        browserDaoProvider.overrideWithValue(dao),
        searchReachabilityProvider.overrideWithValue(
          SearchReachability(probe: () async => true),
        ),
      ]);
      addTearDown(container.dispose);

      await container.read(browserSettingsProvider.notifier).load();
      expect(await container.read(searchEngineProvider.notifier).syncAutoDefault(), 'google');
      expect((await container.read(searchEngineProvider.notifier).defaultEngine())?.id, 'google');
    });

    test('用户手动选择后不再被自动策略覆盖', () async {
      final container = ProviderContainer(overrides: [
        browserDaoProvider.overrideWithValue(dao),
        searchReachabilityProvider.overrideWithValue(
          SearchReachability(probe: () async => true),
        ),
      ]);
      addTearDown(container.dispose);

      await container.read(browserSettingsProvider.notifier).load();
      await container.read(searchEngineProvider.notifier).setDefault('bing');
      expect(container.read(browserSettingsProvider).autoDefaultEngine, isFalse);

      expect(await container.read(searchEngineProvider.notifier).syncAutoDefault(force: true), 'bing');
      expect((await container.read(searchEngineProvider.notifier).defaultEngine())?.id, 'bing');
    });
  });

  group('验收 6 / 截图 1：网页链接不再被误判为视频，真实媒体仍可识别', () {
    test('已识别的 .html 页面链接在任意来源下都被过滤', () {
      const pageUrl = 'https://www.yxsh4.com/ppp/230826/2/1.html';
      for (final source in ['dom', 'html', 'jsonld', 'og', 'network', 'manual']) {
        final result = VideoDetector.filterAndDedupe([
          DetectedVideo(
            id: 'test',
            url: pageUrl,
            pageUrl: pageUrl,
            format: 'mp4',
            source: source,
          ),
        ]);
        expect(result, isEmpty, reason: '来源 $source 不应放行 .html 页面');
      }
    });

    test('HTML 扫描不把 .html / .tsx / 查询参数中的 .mp4 当视频', () {
      const html = '''
      <html><body>
        <a data-href="https://www.yxsh4.com/ppp/230826/2/1.html">观看页</a>
        <a href="https://cdn.example.com/player.tsx">脚本</a>
        <a href="https://cdn.example.com/redirect?next=https://v.example.com/a.mp4">跳转</a>
        <img src="https://cdn.example.com/cover.png">
        <video src="https://cdn.example.com/real.mp4"></video>
        <div data-src="/live/index.m3u8"></div>
      </body></html>''';
      final videos = VideoDetector.detectFromHtml(html, 'https://www.yxsh4.com/');
      expect(videos.map((v) => v.url), [
        'https://cdn.example.com/real.mp4',
        'https://www.yxsh4.com/live/index.m3u8',
      ]);
    });

    test('网络监听忽略 text/html 响应与文档路径，保留视频 MIME 资源', () {
      const payload = '''
      {
        "url": "https://www.yxsh4.com/ppp/230826/2/1.html",
        "records": [
          {"url": "https://www.yxsh4.com/ppp/230826/2/1.html", "contentType": "text/html; charset=utf-8"},
          {"url": "https://cdn.example.com/watch/123.html", "contentType": "video/mp4"},
          {"url": "https://cdn.example.com/playurl?vid=9", "contentType": "video/mp4", "statusCode": 200}
        ]
      }''';
      final records = VideoDetector.parseNetworkPayload(payload);
      expect(records.length, 1);
      expect(records.first.url, contains('/playurl'));
      final videos = VideoDetector.videosFromNetworkRecords(
        records,
        pageUrl: 'https://www.yxsh4.com/ppp/230826/2/1.html',
      );
      expect(videos.length, 1);
      expect(videos.first.format, 'mp4');
    });

    test('注入脚本按路径名判扩展名并排除网页/静态资源', () {
      expect(VideoDetector.domScanScript, contains('new URL(url).pathname'));
      expect(VideoDetector.domScanScript, contains(r'\.(gif|html?'));
      expect(VideoDetector.networkMonitorScript, contains("indexOf('text/html')"));
      expect(VideoDetector.networkMonitorScript, contains('new URL(url).pathname'));
    });

    test('JS 校验：MEDIA_EXT 只匹配 pathname，BAD 命中 .html', () {
      const mediaExt = r'/\.(mp4|m4v|webm|mov|mkv|ogv|m3u8|flv|ts|m4s)(\?|#|$)/i';
      const bad = r'/(google-analytics|googletagmanager|doubleclick|googlesyndication|facebook\.net|\/ads\/|\/advert\/|advertisement|\/analytics\/|analytics\.|\/tracking\/|favicon\.ico|pixel\.gif|pixel\.mp4|1x1\.gif|\.(gif|html?|php|aspx?|jsp|shtml|xhtml|json|xml|css|js|png|jpe?g|webp|svg|ico|woff2?)(\?|#|$))/i';
      final mediaReg = RegExp(mediaExt.substring(1, mediaExt.lastIndexOf('/')), caseSensitive: false);
      final badReg = RegExp(bad.substring(1, bad.lastIndexOf('/')), caseSensitive: false);

      // JS 先取 new URL(url).pathname 再匹配 MEDIA_EXT，查询串不参与判断
      expect(mediaReg.hasMatch(Uri.parse('https://www.yxsh4.com/ppp/230826/2/1.html').path), isFalse);
      expect(mediaReg.hasMatch(Uri.parse('https://cdn.example.com/redirect?next=/a.mp4').path), isFalse);
      expect(mediaReg.hasMatch(Uri.parse('https://cdn.example.com/video/a.mp4').path), isTrue);
      expect(badReg.hasMatch('https://www.yxsh4.com/ppp/230826/2/1.html'), isTrue);
      expect(badReg.hasMatch('https://cdn.example.com/v.mp4'), isFalse,
          reason: '合法 mp4 CDN 地址不应命中噪声规则');
    });
  });

  group('验收 5：网页内返回回到上一页面，而非退回搜索页', () {
    late String dbPath;
    late BrowserDao dao;

    setUp(() async {
      final dir = await Directory.systemTemp.createTemp('browser_tab_');
      dbPath = '${dir.path}/browser.db';
      final db = BrowserDatabase.instance;
      db.factoryOverride = databaseFactoryFfi;
      db.pathOverride = dbPath;
      await db.close();
      dao = BrowserDao(database: db);
    });

    tearDown(() async {
      await BrowserDatabase.instance.close();
      final file = File(dbPath);
      if (file.existsSync()) await file.delete();
      final parent = file.parent;
      if (parent.existsSync()) await parent.delete(recursive: true);
    });

    test('标签历史栈支持多级返回与前进，并能按 id 查找标签', () async {
      final notifier = TabManagerProvider(dao);
      final tab = await notifier.createTab(url: 'https://a.example.com');
      expect(notifier.tab(tab.id)?.url, 'https://a.example.com');

      notifier.recordNavigation(tab.id, 'https://b.example.com');
      notifier.recordNavigation(tab.id, 'https://c.example.com');
      expect(notifier.tab(tab.id)?.canGoBack, isTrue);

      expect(notifier.goBack(tab.id), 'https://b.example.com');
      expect(notifier.goBack(tab.id), 'https://a.example.com');
      expect(notifier.goBack(tab.id), isNull);
      expect(notifier.goForward(tab.id), 'https://b.example.com');
    });
  });

  group('验收 1 / 截图 1：移动流量下载前置引导', () {
    /// FakeAsync 下不触发 sqflite FFI，仅验证设置状态与弹窗引导
    ProviderContainer newContainer() => ProviderContainer(overrides: [
          browserSettingsProvider.overrideWith(
            (_) => _MemorySettingsProvider(
              BrowserDao(database: BrowserDatabase.instance),
            ),
          ),
        ]);

    testWidgets('移动流量未授权时弹窗引导，点击「开启并下载」后允许继续', (tester) async {
      final container = newContainer();
      addTearDown(container.dispose);

      bool? allowed;
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            home: Consumer(
              builder: (context, ref, _) => Scaffold(
                body: Center(
                  child: TextButton(
                    onPressed: () async {
                      allowed = await ensureMobileDataAllowed(
                        context,
                        ref,
                        connectivityProbe: () async => [ConnectivityResult.mobile],
                      );
                    },
                    child: const Text('下载'),
                  ),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('下载'));
      await tester.pumpAndSettle(
        const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 5),
      );
      expect(find.text('当前正在使用移动流量'), findsOneWidget);
      expect(find.text('开启并下载'), findsOneWidget);
      expect(find.text('去设置'), findsOneWidget);

      await tester.tap(find.text('开启并下载'));
      await tester.pumpAndSettle(
        const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 5),
      );
      expect(allowed, isTrue);
      expect(container.read(browserSettingsProvider).allowDownloadOnMobileData, isTrue);
    });

    testWidgets('Wi-Fi 环境直接放行，不弹窗', (tester) async {
      final container = newContainer();
      addTearDown(container.dispose);

      bool? allowed;
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            home: Consumer(
              builder: (context, ref, _) => Scaffold(
                body: Center(
                  child: TextButton(
                    onPressed: () async {
                      allowed = await ensureMobileDataAllowed(
                        context,
                        ref,
                        connectivityProbe: () async => [ConnectivityResult.wifi],
                      );
                    },
                    child: const Text('下载'),
                  ),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('下载'));
      await tester.pumpAndSettle(
        const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 5),
      );
      expect(allowed, isTrue);
      expect(find.text('当前正在使用移动流量'), findsNothing);
    });

    test('设置默认值关闭移动流量下载，且支持持久化', () async {
      const settings = BrowserSettings();
      expect(settings.allowDownloadOnMobileData, isFalse);
      expect(settings.autoDefaultEngine, isTrue);
      expect(settings.defaultEngineId, 'baidu');
      final restored = BrowserSettings.decode(settings.encode());
      expect(restored.autoDefaultEngine, isTrue);
      expect(restored.defaultEngineId, 'baidu');
    });
  });

  group('验收 2 / 3 / 4 / 8：播放器红屏与 UI 结构回归检查', () {
    String readSource(String relativePath) =>
        File('${Directory.current.path}/$relativePath').readAsStringSync();

    test('播放器不在 initState 中调用 ModalRoute.of', () {
      final src = readSource('lib/browser/screens/browser_video_player_screen.dart');
      final initStart = src.indexOf('void initState()');
      final initEnd = src.indexOf('@override', initStart);
      final initBody = src
          .substring(initStart, initEnd)
          .split('\n')
          .where((line) => !line.trimLeft().startsWith('//'))
          .join('\n');
      expect(initBody, isNot(contains('ModalRoute.of')));
      expect(initBody, isNot(contains('Theme.of')));
      expect(src, contains('void didChangeDependencies()'));
      expect(src, contains('ModalRoute.of(context)'));
      expect(src, contains('_playerReady'));
      expect(src, contains('ensureMobileDataAllowed'));
    });

    test('Android WebView 明文与混合内容、合成层兼容', () {
      final manifest = readSource('android/app/src/main/AndroidManifest.xml');
      expect(manifest, contains('android:usesCleartextTraffic="true"'));
      final view = readSource('lib/browser/screens/browser_view_screen.dart');
      expect(view, contains('setMixedContentMode(MixedContentMode.alwaysAllow)'));
      expect(view, contains('displayWithHybridComposition: false'));
      expect(view, contains('setMediaPlaybackRequiresUserGesture(false)'));
      expect(view, contains('_mobileChromeUserAgent'));
      expect(view, contains('_tryAlternateScheme'));
    });

    test('首页搜索框不压 AppBar，建议浮层不再使用固定坐标', () {
      final home = readSource('lib/browser/screens/browser_home_screen.dart');
      expect(home, isNot(contains('extendBodyBehindAppBar: true')));
      expect(home, isNot(contains('kToolbarHeight + 16 + AppTokens.searchHeight')));
      expect(home, contains('SafeArea('));
      expect(home, contains('_buildSearchHero'));
      expect(home, contains('centerTitle: false'));
    });

    test('地址栏分两行排布，视频面板使用独立胶囊输入框', () {
      final view = readSource('lib/browser/screens/browser_view_screen.dart');
      expect(view, contains('const double primaryRow = 54'));
      expect(view, contains('const double toolRow = 44'));
      expect(view, contains('_buildAddressField'));
      expect(view, contains('_buildManualInput'));
      expect(view, contains('_buildEmptyVideos'));
      expect(view, isNot(contains("hintText: '粘贴 MP4 / M3U8 视频地址',\n                    prefixIcon")));
    });
  });

  group('本轮修复：溢出 / 搜索栏对齐 / 书签页红屏 / 首页精简', () {
    String readSource(String relativePath) =>
        File('${Directory.current.path}/$relativePath').readAsStringSync();

    test('首页移除快捷入口与常用网站，右上角保留书签按钮', () {
      final home = readSource('lib/browser/screens/browser_home_screen.dart');
      expect(home, isNot(contains('常用网站')));
      expect(home, isNot(contains('快捷入口')));
      expect(home, isNot(contains('_buildQuickEntries')));
      expect(home, isNot(contains('_buildFrequentGrid')));
      expect(home, contains("tooltip: '书签'"));
      expect(home, contains("'/browser/bookmarks'"));
    });

    test('书签页不在 initState 中读取 ModalRoute，避免 ModalScopeStatus 红屏', () {
      final src = readSource('lib/browser/screens/browser_bookmarks_screen.dart');
      final initStart = src.indexOf('void initState()');
      final initEnd = src.indexOf('}', initStart);
      final initBody = src.substring(initStart, initEnd);
      expect(initBody, isNot(contains('ModalRoute.of')));
      expect(src, contains('void didChangeDependencies()'));
      expect(src, contains("ModalRoute.of(context)?.settings.arguments as BrowserBookmarksArgs?"));
    });

    test('浏览历史与搜索历史共用同一搜索框，高度/边距/清空按钮一致', () {
      final history = readSource('lib/browser/screens/browser_history_screen.dart');
      expect(history, contains('BrowserSearchField('));
      expect(history, contains("_buildSearchBar(_browseCtrl, '搜索浏览历史')"));
      expect(history, contains("_buildSearchBar(_searchCtrl, '搜索历史关键词')"));
      // 两个 tab 都走 _buildSearchBar → BrowserSearchField
      expect('_buildSearchBar('.allMatches(history).length, greaterThanOrEqualTo(3));
      final ui = readSource('lib/browser/widgets/browser_ui.dart');
      expect(ui, contains('class BrowserSearchField'));
      expect(ui, contains('height: 46'));
    });

    test('地址栏高度包含底部描边，播放器控制栏可缩放、轨道面板可滚动', () {
      final view = readSource('lib/browser/screens/browser_view_screen.dart');
      expect(view, contains('borderBottom'));
      expect(view, contains('primaryRow + toolRow + borderBottom'));
      final player = readSource('lib/browser/screens/browser_video_player_screen.dart');
      expect(player, contains('FittedBox'));
      expect(player, contains('fit: BoxFit.scaleDown'));
      expect(player, contains('isScrollControlled: true'));
      expect(player, contains('SingleChildScrollView'));
    });

    testWidgets('BrowserSearchField 在 320 宽窄屏不溢出且可清空', (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final controller = TextEditingController(text: '海贼王');
      addTearDown(controller.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Column(
              children: [
                BrowserSearchField(controller: controller, hintText: '搜索历史关键词'),
                const Expanded(child: SizedBox()),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);
      await tester.tap(find.byIcon(Icons.close_rounded));
      await tester.pumpAndSettle();
      expect(controller.text, isEmpty);
    });
  });

  group('长文档能力集成：广告拦截 / 跳转拦截 / 外部 App / 手势 / 失败置灰 / 视频浮层', () {
    String readSource(String relativePath) =>
        File('${Directory.current.path}/$relativePath').readAsStringSync();

    test('WebView 已接入广告拦截、跳转守卫、外部 App 确认与失败记录', () {
      final view = readSource('lib/browser/screens/browser_view_screen.dart');
      expect(view, contains('BrowserAdBlockChannel'));
      expect(view, contains('BrowserUserGestureChannel'));
      expect(view, contains('AdBlockService.buildScript'));
      expect(view, contains('navigationGuardProvider'));
      expect(view, contains('_handleExternalApp'));
      expect(view, contains('ExternalAppGuard.describe'));
      expect(view, contains('siteHealthProvider'));
      expect(view, contains('_showLightToast'));
      expect(view, contains('_buildVideoOverlay'));
      expect(view, contains('noteBack'));
    });

    test('播放器已实现长按倍速 / 双击 / 横竖滑动 / 亮度音量手势', () {
      final player = readSource('lib/browser/screens/browser_video_player_screen.dart');
      expect(player, contains('onLongPressStart'));
      expect(player, contains('onLongPressEnd'));
      expect(player, contains('onDoubleTap'));
      expect(player, contains('onHorizontalDragUpdate'));
      expect(player, contains('onVerticalDragUpdate'));
      expect(player, contains('playerLongPressSpeed'));
      expect(player, contains('playerBrightnessGesture'));
      expect(player, contains('playerVolumeGesture'));
      expect(player, contains('_buildGestureTipOverlay'));
      expect(player, contains('倍速播放中'));
    });

    test('设置页提供广告拦截 / 跳转拦截 / 外部 App / 手势开关', () {
      final settings = readSource('lib/browser/screens/browser_settings_screen.dart');
      expect(settings, contains('广告拦截'));
      expect(settings, contains('广告拦截统计'));
      expect(settings, contains('恶意跳转拦截'));
      expect(settings, contains('跳转白名单 / 黑名单'));
      expect(settings, contains('外部应用拉起确认'));
      expect(settings, contains('长按倍速'));
      expect(settings, contains('横向滑动调节进度'));
      expect(settings, contains('左侧上下滑动调节亮度'));
      expect(settings, contains('右侧上下滑动调节音量'));
      expect(settings, contains('双击暂停 / 继续播放'));
      expect(settings, contains('横屏自动全屏'));
      expect(settings, contains('手势灵敏度'));
      expect(settings, contains('自动拉起视频播放器'));
    });

    test('历史 / 书签 / 最近访问对失败站点置灰并保留点击', () {
      final history = readSource('lib/browser/screens/browser_history_screen.dart');
      final bookmarks = readSource('lib/browser/screens/browser_bookmarks_screen.dart');
      final home = readSource('lib/browser/screens/browser_home_screen.dart');
      expect(history, contains('siteHealthProvider'));
      expect(history, contains('failure.label'));
      expect(history, contains('Opacity(opacity: 0.58'));
      expect(bookmarks, contains('siteHealthProvider'));
      expect(bookmarks, contains('failure.label'));
      expect(home, contains('siteHealthProvider'));
    });
  });
}
