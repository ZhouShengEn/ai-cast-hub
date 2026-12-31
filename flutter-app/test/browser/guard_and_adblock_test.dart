import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:ai_cast_hub/browser/models/settings.dart';
import 'package:ai_cast_hub/browser/providers/site_health_provider.dart';
import 'package:ai_cast_hub/browser/services/ad_block_service.dart';
import 'package:ai_cast_hub/browser/services/browser_error_mapper.dart';
import 'package:ai_cast_hub/browser/services/external_app_guard.dart';
import 'package:ai_cast_hub/browser/services/navigation_guard.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('广告规则与注入脚本', () {
    test('内置规则可解析且带启用状态、动作与选择器', () {
      final rules = AdBlockRuleSet.defaults();
      expect(rules.rules, isNotEmpty);
      expect(rules.rules.every((r) => r.id.isNotEmpty && r.enabled), isTrue);
      expect(rules.rules.any((r) => r.action == AdBlockAction.uncover), isTrue);
    });

    test('域名规则只在匹配域名生效，通用规则对所有域名生效', () {
      final set = AdBlockRuleSet([
        const AdBlockRule(id: 'site-only', domains: ['example.com'], selectors: ['.x-ad']),
        const AdBlockRule(id: 'wildcard', domains: ['ads.test'], selectors: ['.y-ad']),
        const AdBlockRule(id: 'generic', selectors: ['.generic-ad']),
      ]);
      final onExample = set.rulesFor('https://example.com/page').map((r) => r.id);
      expect(onExample, containsAll(['site-only', 'generic']));
      expect(onExample, isNot(contains('wildcard')));

      final onSub = set.rulesFor('https://cdn.ads.test/page').map((r) => r.id);
      expect(onSub, contains('wildcard'));

      final onOther = set.rulesFor('https://news.org/').map((r) => r.id);
      expect(onOther, equals(['generic']));
    });

    test('URL 匹配规则按片段筛选', () {
      final set = AdBlockRuleSet([
        const AdBlockRule(id: 'u', urlPatterns: ['/article/'], selectors: ['.ad-in-article']),
      ]);
      expect(set.rulesFor('https://site.com/article/1'), hasLength(1));
      expect(set.rulesFor('https://site.com/home'), isEmpty);
    });

    test('注入脚本包含持续扫描、遮罩恢复、保护选择器与配置', () {
      final script = AdBlockService.buildScript(
        AdBlockRuleSet.defaults(),
        'https://example.com/video',
      );
      expect(script, contains('MutationObserver'));
      expect(script, contains('setInterval'));
      expect(script, contains('BrowserAdBlockChannel'));
      expect(script, contains('restoreScroll'));
      expect(script, contains('__aiCastAdBlock'));
      expect(script, contains('.login'));
      expect(script, contains('video'));
      expect(script, isNot(contains('__CFG__')), reason: '占位符应已被替换');
    });
  });

  group('导航守卫与返回死循环', () {
    test('用户主动点击与白名单放行，黑名单拦截', () async {
      final guard = NavigationGuard();
      const from = 'https://news.com/1';
      final allowed = guard.check(
        tabId: 't1',
        fromUrl: from,
        toUrl: 'https://news.com/2',
        trigger: NavTrigger.userClick,
        isUserGesture: true,
      );
      expect(allowed.blocked, isFalse);

      await guard.addBlacklist('evil.com');
      final blocked = guard.check(
        tabId: 't1',
        fromUrl: from,
        toUrl: 'https://evil.com/x',
        trigger: NavTrigger.userClick,
        isUserGesture: true,
      );
      expect(blocked.blocked, isTrue);
      expect(blocked.reason, NavBlockReason.blacklisted);

      await guard.addWhitelist('trusted.com');
      final whitelisted = guard.check(
        tabId: 't1',
        fromUrl: from,
        toUrl: 'https://trusted.com/p',
        trigger: NavTrigger.redirect,
        isUserGesture: false,
      );
      expect(whitelisted.blocked, isFalse);
    });

    test('返回后短时间内又被自动带回原页面：识别为返回死循环', () {
      final now = DateTime(2026, 1, 1, 12, 0, 0);
      final guard = NavigationGuard(clock: () => now);
      guard.noteBack('t1', 'https://site.com/page-a');
      final decision = guard.check(
        tabId: 't1',
        fromUrl: 'https://site.com/page-b',
        toUrl: 'https://site.com/page-a',
        trigger: NavTrigger.script,
        isUserGesture: false,
      );
      expect(decision.blocked, isTrue);
      expect(decision.reason, NavBlockReason.backLoop);
      expect(decision.message, contains('重复跳转'));
    });

    test('2 秒内超过 3 次自动跳转识别为连续跳转', () {
      var now = DateTime(2026, 1, 1, 12, 0, 0);
      final guard = NavigationGuard(clock: () => now);
      NavGuardDecision? last;
      for (var i = 0; i < 4; i++) {
        last = guard.check(
          tabId: 't2',
          fromUrl: 'https://a.com',
          toUrl: 'https://hop$i.com/$i',
          trigger: NavTrigger.script,
          isUserGesture: false,
        );
      }
      expect(last?.blocked, isTrue);
      expect(last?.reason, NavBlockReason.rapidRedirect);
    });

    test('可疑协议与事件日志脱敏', () {
      final guard = NavigationGuard();
      final d = guard.check(
        tabId: 't1',
        fromUrl: 'https://a.com',
        toUrl: 'javascript:alert(1)',
        trigger: NavTrigger.script,
        isUserGesture: false,
      );
      expect(d.blocked, isTrue);
      expect(d.reason, NavBlockReason.suspiciousScheme);

      guard.check(
        tabId: 't1',
        fromUrl: 'https://a.com',
        toUrl: 'https://b.com/path?token=secret123',
        trigger: NavTrigger.userClick,
        isUserGesture: true,
      );
      final exported = guard.exportSanitized();
      expect(exported, contains('https://b.com/path'));
      expect(exported, isNot(contains('secret123')));
    });
  });

  group('外部 App 强制确认', () {
    test('http/https 不视为外部 App，自定义协议与电话短信均为外部', () {
      expect(ExternalAppGuard.isExternal('https://a.com'), isFalse);
      expect(ExternalAppGuard.isExternal('weixin://dl/business'), isTrue);
      expect(ExternalAppGuard.isExternal('tel:10086'), isTrue);
      expect(ExternalAppGuard.isExternal('intent://scan#Intent;scheme=demo;end'), isTrue);
    });

    test('协议分类、风险等级与脱敏链接', () {
      final tel = ExternalAppGuard.describe('tel:10086', sourceUrl: 'https://a.com');
      expect(tel.appName, '电话');
      expect(tel.isSensitive, isTrue);
      expect(tel.purpose, contains('拨打'));

      final pay = ExternalAppGuard.describe('alipays://platformapi/startapp?token=abc123',
          sourceUrl: 'https://shop.com');
      expect(pay.appName, '支付宝');
      expect(pay.isSensitive, isTrue);
      expect(pay.displayUrl, isNot(contains('abc123')));
      expect(pay.sourceHost, 'shop.com');
    });

    test('域名级始终允许/禁止规则，敏感操作仍每次确认', () async {
      final guard = ExternalAppGuard();
      await guard.load();
      await guard.setRule('shop.com', ExternalAppPolicy.allow);
      expect(guard.policyFor('shop.com'), ExternalAppPolicy.allow);
      expect(guard.policyFor('shop.com', sensitive: true), ExternalAppPolicy.ask);
      await guard.setRule('shop.com', ExternalAppPolicy.block);
      expect(guard.policyFor('shop.com', sensitive: true), ExternalAppPolicy.block);
    });
  });

  group('站点失败状态', () {
    test('记录失败、累计次数、成功访问后恢复与手动标记可访问', () async {
      final notifier = SiteHealthNotifier();
      await notifier.load();
      await notifier.recordFailure(
        url: 'https://bad.example.com/a',
        category: BrowserErrorCategory.timeout,
        code: '-8',
      );
      await notifier.recordFailure(
        url: 'https://bad.example.com/b',
        category: BrowserErrorCategory.dns,
      );
      var failure = notifier.state.failureFor('https://bad.example.com/c');
      expect(failure, isNotNull);
      expect(failure!.failCount, 2);
      expect(failure.label, 'DNS 解析失败');
      expect(failure.host, 'bad.example.com');

      await notifier.markAccessible('https://bad.example.com/');
      expect(notifier.state.failureFor('https://bad.example.com/'), isNull);
      expect(notifier.state.records['bad.example.com']!.manuallyAccessible, isTrue);
    });
  });

  group('新增设置项默认值与持久化', () {
    test('拦截与手势设置默认为开启，可编码解码', () {
      const s = BrowserSettings();
      expect(s.adBlockEnabled, isTrue);
      expect(s.redirectGuardEnabled, isTrue);
      expect(s.externalAppConfirmEnabled, isTrue);
      expect(s.playerLongPressSpeed, 2.0);
      expect(s.playerSwipeSeekEnabled, isTrue);
      expect(s.playerBrightnessGesture, isTrue);
      expect(s.playerVolumeGesture, isTrue);
      expect(s.playerDoubleTapPause, isTrue);
      expect(s.playerAutoFullscreen, isTrue);
      expect(s.playerGestureSensitivity, 1.0);
      expect(s.videoAutoOpenPlayer, isTrue);

      final next = s.copyWith(
        adBlockEnabled: false,
        redirectGuardEnabled: false,
        externalAppConfirmEnabled: false,
        playerLongPressSpeed: 3.0,
        playerGestureSensitivity: 1.5,
        videoAutoOpenPlayer: false,
      );
      final restored = BrowserSettings.decode(next.encode());
      expect(restored.adBlockEnabled, isFalse);
      expect(restored.redirectGuardEnabled, isFalse);
      expect(restored.externalAppConfirmEnabled, isFalse);
      expect(restored.playerLongPressSpeed, 3.0);
      expect(restored.playerGestureSensitivity, 1.5);
      expect(restored.videoAutoOpenPlayer, isFalse);
    });
  });
}
