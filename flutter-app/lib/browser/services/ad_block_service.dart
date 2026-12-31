import 'dart:convert';

/// 广告拦截动作
enum AdBlockAction {
  /// 直接隐藏（保留占位，避免布局塌陷）
  hide,

  /// 从 DOM 移除
  remove,

  /// 仅恢复滚动 / 解除遮罩（不删除元素）
  uncover,
}

/// 可扩展的广告规则（域名 / URL / CSS 选择器 / 元素特征 / 动作 / 启用状态）
class AdBlockRule {
  const AdBlockRule({
    required this.id,
    this.domains = const [],
    this.urlPatterns = const [],
    this.selectors = const [],
    this.features = const [],
    this.action = AdBlockAction.hide,
    this.enabled = true,
  });

  final String id;

  /// 仅在这些域名生效；为空表示通用规则
  final List<String> domains;

  /// 页面 URL 包含任一片段时生效；为空表示不限制
  final List<String> urlPatterns;

  /// CSS 选择器
  final List<String> selectors;

  /// 元素特征（class/id/data-* 关键字，JS 侧启发式匹配）
  final List<String> features;

  final AdBlockAction action;
  final bool enabled;

  Map<String, dynamic> toJson() => {
        'id': id,
        'domains': domains,
        'urlPatterns': urlPatterns,
        'selectors': selectors,
        'features': features,
        'action': action.name,
        'enabled': enabled,
      };

  factory AdBlockRule.fromJson(Map<String, dynamic> json) => AdBlockRule(
        id: (json['id'] ?? '').toString(),
        domains: (json['domains'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        urlPatterns:
            (json['urlPatterns'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        selectors: (json['selectors'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        features: (json['features'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        action: AdBlockAction.values.firstWhere(
          (a) => a.name == json['action'],
          orElse: () => AdBlockAction.hide,
        ),
        enabled: json['enabled'] as bool? ?? true,
      );
}

/// 广告拦截规则集：内置默认 JSON 规则 + 支持外部覆盖与追加
class AdBlockRuleSet {
  AdBlockRuleSet(this.rules);

  final List<AdBlockRule> rules;

  /// 内置默认规则（JSON 文本，方便后续扩展/替换，不把选择器散落在 JS 里）
  static const String defaultRulesJson = '''
[
  {
    "id": "generic-banner",
    "selectors": [
      ".ad", ".ads", ".advert", ".advertisement", ".adsbygoogle",
      "[id^=\\"ad-\\"]", "[id^=\\"ads-\\"]", "[id^=\\"advert\\"]",
      "[class*=\\"ad-banner\\"]", "[class*=\\"ad_wrapper\\"]", "[class*=\\"adsbox\\"]",
      "[data-ad]", "[data-ad-slot]", "[data-ad-unit]", "[data-ad-client]", "[data-adsbygoogle]"
    ],
    "features": ["ad-banner", "ad-banner-top", "sponsor-ad"],
    "action": "hide",
    "enabled": true
  },
  {
    "id": "generic-float",
    "selectors": [
      "div[style*=\\"position: fixed\\"][style*=\\"z-index\\"]",
      ".float-ad", ".floating-ad", ".fixed-ad", ".sticky-ad",
      ".popup-ad", ".popup_ad", ".interstitial-ad", ".overlay-ad"
    ],
    "features": ["float-ad", "fixed-ad", "popup-ad", "interstitial"],
    "action": "remove",
    "enabled": true
  },
  {
    "id": "ad-iframe",
    "domains": [],
    "selectors": [
      "iframe[src*=\\"doubleclick.net\\"]",
      "iframe[src*=\\"googlesyndication.com\\"]",
      "iframe[src*=\\"adservice.google\\"]",
      "iframe[src*=\\"adnxs.com\\"]",
      "iframe[src*=\\"taboola.com\\"]",
      "iframe[src*=\\"outbrain.com\\"]",
      "iframe[src*=\\"criteo.com\\"]",
      "iframe[src*=\\"amazon-adsystem.com\\"]",
      "iframe[id*=\\"google_ads\\"]",
      "iframe[name*=\\"google_ads\\"]"
    ],
    "features": ["ad-iframe", "ad-frame"],
    "action": "remove",
    "enabled": true
  },
  {
    "id": "ad-script",
    "selectors": [
      "script[src*=\\"doubleclick.net\\"]",
      "script[src*=\\"googlesyndication.com\\"]",
      "script[src*=\\"adservice.google\\"]",
      "script[src*=\\"taboola.com\\"]",
      "script[src*=\\"outbrain.com\\"]"
    ],
    "features": [],
    "action": "remove",
    "enabled": true
  },
  {
    "id": "uncover-overlay",
    "selectors": [
      ".ad-mask", ".ad-overlay", ".overlay-mask", ".mask-layer",
      "[class*=\\"ad-mask\\"]", "[class*=\\"ad-overlay\\"]"
    ],
    "features": ["ad-mask", "ad-overlay", "ad-mask-layer"],
    "action": "uncover",
    "enabled": true
  }
]
''';

  /// 默认规则集
  static AdBlockRuleSet defaults() => AdBlockRuleSet(parseRules(defaultRulesJson));

  static List<AdBlockRule> parseRules(String json) {
    try {
      final list = jsonDecode(json);
      if (list is! List) return const [];
      return list
          .whereType<Map>()
          .map((e) => AdBlockRule.fromJson(Map<String, dynamic>.from(e)))
          .where((r) => r.enabled && r.id.isNotEmpty)
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  static String encodeRules(List<AdBlockRule> rules) =>
      jsonEncode(rules.map((r) => r.toJson()).toList());

  /// 取当前页面命中的规则
  List<AdBlockRule> rulesFor(String pageUrl) {
    final Uri? uri = Uri.tryParse(pageUrl);
    final host = uri?.host.toLowerCase() ?? '';
    return rules.where((r) {
      if (!r.enabled) return false;
      if (r.domains.isNotEmpty) {
        final hit = r.domains.any((d) {
          final dom = d.toLowerCase();
          return host == dom || host.endsWith('.$dom');
        });
        if (!hit) return false;
      }
      if (r.urlPatterns.isNotEmpty) {
        final lower = pageUrl.toLowerCase();
        if (!r.urlPatterns.any((p) => lower.contains(p.toLowerCase()))) return false;
      }
      return true;
    }).toList(growable: false);
  }
}

/// 广告拦截 JS 注入构建器
class AdBlockService {
  AdBlockService._();

  static const String channelName = 'BrowserAdBlockChannel';

  /// 广告清除后需要保护的正常业务组件（命中这些不处理，避免误伤）
  static const List<String> protectedSelectors = [
    '#login', '.login', '.login-form', '[class*="login-form"]',
    '#pay', '.pay', '.payment', '[class*="payment"]',
    'iframe[src*="captcha"]', '[class*="captcha"]', '[id*="captcha"]',
    'video', 'audio', '.video-player', '#player', '.player',
    'article', 'main', '[role="main"]',
  ];

  /// 生成注入脚本：持续扫描 + 启发式识别 + 遮罩恢复 + 上报
  static String buildScript(AdBlockRuleSet ruleSet, String pageUrl) {
    final active = ruleSet.rulesFor(pageUrl);
    final selectors = <String>{
      for (final r in active.where((r) => r.action != AdBlockAction.uncover))
        ...r.selectors,
    }.toList();
    final uncoverSelectors = <String>{
      for (final r in active.where((r) => r.action == AdBlockAction.uncover))
        ...r.selectors,
    }.toList();
    final features = <String>{
      for (final r in active)
        ...r.features,
    }.toList();
    final removeSelectors = <String>{
      for (final r in active.where((r) => r.action == AdBlockAction.remove)) ...r.selectors,
    }.toList();

    final cfg = jsonEncode({
      'channel': channelName,
      'selectors': selectors,
      'removeSelectors': removeSelectors,
      'uncoverSelectors': uncoverSelectors,
      'features': features,
      'protected': protectedSelectors,
    });

    return _scriptTemplate.replaceFirst('__CFG__', cfg);
  }

  static const String _scriptTemplate = r'''
(function () {
  var cfg = __CFG__;
  if (window.__aiCastAdBlock && window.__aiCastAdBlock.pageUrl === location.href) {
    window.__aiCastAdBlock.rescan();
    return;
  }
  var PROTECTED = cfg.protected || [];
  var SAMPLES = [];
  var COUNT = 0;

  function isProtected(el) {
    try {
      for (var i = 0; i < PROTECTED.length; i++) {
        if (el.closest && el.closest(PROTECTED[i])) return true;
      }
    } catch (e) {}
    return false;
  }

  function normalizeText(el) {
    try {
      return ((el.className && el.className.toString && el.className.toString()) || '') + ' ' +
        (el.id || '') + ' ' + (el.getAttribute('data-ad') || '') + ' ' +
        (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('alt') || '');
    } catch (e) { return ''; }
  }

  function looksLikeAd(el) {
    var text = normalizeText(el).toLowerCase();
    if (!text) return false;
    for (var i = 0; i < cfg.features.length; i++) {
      if (text.indexOf(String(cfg.features[i]).toLowerCase()) >= 0) return true;
    }
    if (/(^|[\s_-])(ad|ads|advert|advertisement|sponsor)([\s_-]|$)/.test(text)) return true;
    if (/google_ads|adsbygoogle|doubleclick/.test(text)) return true;
    return false;
  }

  function removeEl(el, action) {
    if (!el || !el.style) return false;
    if (isProtected(el)) return false;
    try {
      if (action === 'remove') {
        if (el.tagName && el.tagName.toLowerCase() === 'script') { return false; }
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
        if (el.parentNode) el.parentNode.removeChild(el);
      } else if (action === 'hide') {
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
      } else if (action === 'uncover') {
        el.style.setProperty('display', 'none', 'important');
      }
      COUNT++;
      if (SAMPLES.length < 30) {
        SAMPLES.push({ action: action || 'hide', selector: (el.tagName || '').toLowerCase(), cls: (el.className || '').toString().slice(0, 80) });
      }
      return true;
    } catch (e) { return false; }
  }

  function restoreScroll() {
    try {
      if (document.body) {
        document.body.style.setProperty('overflow', 'auto', 'important');
        document.body.style.setProperty('position', 'static', 'important');
      }
      if (document.documentElement) {
        document.documentElement.style.setProperty('overflow', 'auto', 'important');
      }
    } catch (e) {}
  }

  function scan(selectorList, action) {
    for (var i = 0; i < selectorList.length; i++) {
      var nodes;
      try { nodes = document.querySelectorAll(selectorList[i]); } catch (e) { continue; }
      for (var j = 0; j < nodes.length; j++) {
        var el = nodes[j];
        if (!el || !el.style || el.getAttribute('data-aicast-hidden') === '1') continue;
        if (removeEl(el, action)) el.setAttribute('data-aicast-hidden', '1');
      }
    }
  }

  function scanHeuristic() {
    try {
      var all = document.querySelectorAll('div,section,aside,iframe,ins');
      for (var i = 0; i < all.length && i < 1500; i++) {
        var el = all[i];
        if (!el || !el.style || el.getAttribute('data-aicast-hidden') === '1') continue;
        if (!looksLikeAd(el)) continue;
        if (isProtected(el)) continue;
        var action = (el.tagName && el.tagName.toLowerCase() === 'iframe') ? 'remove' : 'hide';
        if (removeEl(el, action)) el.setAttribute('data-aicast-hidden', '1');
      }
    } catch (e) {}
  }

  function report() {
    if (COUNT <= 0) return;
    try {
      if (window.BrowserAdBlockChannel) {
        window.BrowserAdBlockChannel.postMessage(JSON.stringify({
          pageUrl: location.href,
          removed: COUNT,
          samples: SAMPLES.slice(0, 10)
        }));
      }
    } catch (e) {}
    COUNT = 0;
    SAMPLES = [];
  }

  var timer = setInterval(function () {
    try {
      scan(cfg.removeSelectors, 'remove');
      scan(cfg.selectors, 'hide');
      scan(cfg.uncoverSelectors, 'uncover');
      scanHeuristic();
      restoreScroll();
      report();
    } catch (e) {}
  }, 1800);

  function rescan() {
    try {
      scan(cfg.removeSelectors, 'remove');
      scan(cfg.selectors, 'hide');
      scan(cfg.uncoverSelectors, 'uncover');
      scanHeuristic();
      restoreScroll();
      report();
    } catch (e) {}
  }

  try {
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { rescan(); });
      mo.observe(document.documentElement || document.body, { childList: true, subtree: true });
    }
    var _push = history.pushState, _replace = history.replaceState;
    history.pushState = function () { var r = _push.apply(this, arguments); rescan(); return r; };
    history.replaceState = function () { var r = _replace.apply(this, arguments); rescan(); return r; };
    window.addEventListener('scroll', function () { rescan(); }, { passive: true });
  } catch (e) {}

  window.__aiCastAdBlock = { pageUrl: location.href, rescan: rescan, stop: function () { clearInterval(timer); } };
  rescan();
})();
''';
}
