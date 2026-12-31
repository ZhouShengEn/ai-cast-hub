import 'dart:async';
import 'dart:convert';
import 'dart:ui' show ImageFilter;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../../utils/navigator_key.dart';
import '../models/bookmark.dart';
import '../models/download.dart';
import '../models/tab.dart';
import '../models/video.dart';
import '../providers/ad_block_provider.dart';
import '../providers/bookmark_provider.dart';
import '../providers/browser_dependencies.dart';
import '../providers/browser_home_provider.dart';
import '../providers/browser_init_provider.dart';
import '../providers/browser_settings_provider.dart';
import '../providers/download_provider.dart';
import '../providers/history_provider.dart';
import '../providers/search_engine_provider.dart';
import '../providers/site_health_provider.dart';
import '../providers/tab_manager_provider.dart';
import '../providers/video_detection_provider.dart';
import '../services/ad_block_service.dart';
import '../services/browser_error_mapper.dart';
import '../services/browser_fallback.dart';
import '../services/download_service.dart';
import '../services/external_app_guard.dart';
import '../services/navigation_guard.dart';
import '../services/url_parser.dart';
import '../services/video_detector.dart';
import '../services/webview_injection.dart';
import '../widgets/browser_ui.dart';
import '../widgets/mobile_data_guide.dart';
import 'browser_args.dart';

/// 浏览器主容器：地址栏 + 多标签 WebView（IndexedStack 保活）+ 视频面板 + 错误兜底
class BrowserViewScreen extends ConsumerStatefulWidget {
  const BrowserViewScreen({super.key});

  @override
  ConsumerState<BrowserViewScreen> createState() => _BrowserViewScreenState();
}

class _BrowserViewScreenState extends ConsumerState<BrowserViewScreen>
    with WidgetsBindingObserver {
  final TextEditingController _addressCtrl = TextEditingController();
  final FocusNode _addressFocus = FocusNode();

  /// 每个标签页对应一个 WebViewController；非活动标签保留实例不重建
  final Map<String, WebViewController> _controllers = {};
  final Map<String, DateTime> _lastUsed = {};
  final Map<String, int> _scrollRestore = {};
  final Map<String, DateTime> _visitStartedAt = {};
  final Map<String, DateTime> _scrollUpdates = {};
  final Set<String> _schemeFallbackTried = {};

  BrowserLoadError? _error;
  double _progress = 0;
  bool _isLoading = false;
  BrowserLoadError? _initError;
  bool _webCanGoBack = false;
  bool _webCanGoForward = false;

  // 广告拦截规则 / 导航守卫 / 外部 App 守卫
  final AdBlockRuleSet _adRules = AdBlockRuleSet.defaults();
  NavigationGuard get _navGuard => ref.read(navigationGuardProvider);
  final ExternalAppGuard _externalGuard = ExternalAppGuard();
  DateTime? _lastUserGestureAt;
  bool _guardsLoaded = false;
  bool _showingExternalDialog = false;
  String? _dismissedVideoOverlayUrl;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // 地址栏聚焦态与清空按钮需要随焦点/文本变化重建
    _addressFocus.addListener(_onAddressFieldChanged);
    _addressCtrl.addListener(_onAddressFieldChanged);
    Future.microtask(_bootstrap);
  }

  void _onAddressFieldChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _bootstrap() async {
    ref.read(browserInitProvider);
    if (!_guardsLoaded) {
      _guardsLoaded = true;
      try {
        await _navGuard.load();
        await _externalGuard.load();
        await ref.read(siteHealthProvider.notifier).load();
      } catch (e) {
        debugPrint('[BrowserView] 守卫初始化异常: $e');
      }
    }
    if (!mounted) return;
    final args = ModalRoute.of(context)?.settings.arguments as BrowserViewArgs?;
    final tabsNotifier = ref.read(tabManagerProvider.notifier);
    await tabsNotifier.restore();

    BrowserTab? tab;
    final requested = args;
    final requestedTabId = requested?.tabId;
    if (requestedTabId != null) {
      await tabsNotifier.activate(requestedTabId);
      tab = tabsNotifier.activeTab;
    } else if (requested != null && requested.newTab && requested.url.isNotEmpty) {
      tab = await tabsNotifier.createTab(
        url: requested.url,
        title: requested.title ?? '新标签页',
      );
    } else {
      tab = tabsNotifier.activeTab;
      if (tab != null && requested != null && requested.url.isNotEmpty) {
        tabsNotifier.recordNavigation(tab.id, requested.url);
        _ensureController(tabsNotifier.activeTab!);
      }
    }
    tab ??= await tabsNotifier.createTab();
    _ensureController(tab);
    if (mounted) setState(() {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.detached) {
      unawaited(_saveState());
    }
  }

  Future<void> _saveState() async {
    await ref.read(tabManagerProvider.notifier).persist();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_saveState());
    for (final controller in _controllers.values) {
      unawaited(controller.clearCache());
    }
    _controllers.clear();
    _addressCtrl.dispose();
    _addressFocus.dispose();
    super.dispose();
  }

  // ==================== WebView 生命周期 ====================

  WebViewController? _ensureController(BrowserTab tab) {
    // Web 预览环境没有 webview_flutter 实现，展示提示页而非内嵌网页
    if (kIsWeb) return null;
    final existing = _controllers[tab.id];
    if (existing != null) {
      _lastUsed[tab.id] = DateTime.now();
      return existing;
    }
    try {
      final tabId = tab.id;
      final controller = WebViewController(
        onPermissionRequest: (request) => _handlePermissionRequest(tabId, request),
      );
      controller
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(Colors.white)
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageStarted: (url) => _onPageStarted(tabId, url),
            onProgress: (progress) => _onProgress(tabId, progress),
            onPageFinished: (url) => _onPageFinished(tabId, url, controller),
            onWebResourceError: (error) => _onWebResourceError(tabId, error),
            onHttpError: (error) => _onHttpError(tabId, error),
            onNavigationRequest: (request) => _onNavigationRequest(tabId, request),
          ),
        )
        ..setOnScrollPositionChange((change) {
          final now = DateTime.now();
          final last = _scrollUpdates[tabId];
          if (last != null && now.difference(last).inMilliseconds < 400) return;
          _scrollUpdates[tabId] = now;
          ref.read(tabManagerProvider.notifier).updateTab(tabId, scrollY: change.y.round());
        })
        ..addJavaScriptChannel(
          'BrowserVideoChannel',
          onMessageReceived: (message) => _onVideoMessage(tabId, message.message),
        )
        ..addJavaScriptChannel(
          'BrowserNetworkChannel',
          onMessageReceived: (message) => _onNetworkMessage(tabId, message.message),
        )
        ..addJavaScriptChannel(
          'BrowserOpenChannel',
          onMessageReceived: (message) => _openInNewTab(tabId, message.message),
        )
        ..addJavaScriptChannel(
          'BrowserDownloadChannel',
          onMessageReceived: (message) => _onDownloadLinkMessage(tabId, message.message),
        )
        ..addJavaScriptChannel(
          'BrowserAdBlockChannel',
          onMessageReceived: (message) => _onAdBlockMessage(tabId, message.message),
        )
        ..addJavaScriptChannel(
          'BrowserUserGestureChannel',
          onMessageReceived: (_) => _lastUserGestureAt = DateTime.now(),
        );

      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
        final android = controller.platform as AndroidWebViewController;
        android.setOnShowFileSelector(_handleFileSelector);
        android.setGeolocationEnabled(true);
        android.setGeolocationPermissionsPromptCallbacks(
          onShowPrompt: (params) => _handleGeolocationRequest(params),
        );
        // 现代视频站点常校验 UA、禁止被动自动播放并依赖 DOM Storage / 多窗口
        unawaited(controller.setUserAgent(_mobileChromeUserAgent));
        unawaited(android.setMediaPlaybackRequiresUserGesture(false));
        unawaited(android.setAllowContentAccess(true));
        unawaited(android.setAllowFileAccess(true));
        // 部分视频站点 HTTPS 页面引用 HTTP 清晰度清单/分片，放行混合内容避免黑屏
        unawaited(android.setMixedContentMode(MixedContentMode.alwaysAllow));
      }

      if (tab.url.isNotEmpty) {
        controller.loadRequest(Uri.parse(tab.url));
      } else {
        controller.loadHtmlString(_blankPageHtml);
      }
      _controllers[tabId] = controller;
      _lastUsed[tabId] = DateTime.now();
      _releaseExcessControllers(except: tabId);
      return controller;
    } catch (e) {
      _initError = BrowserErrorMapper.fromException(e);
      return null;
    }
  }

  /// 限制后台 WebView 数量，避免内存持续增长
  void _releaseExcessControllers({required String except}) {
    final max = ref.read(browserSettingsProvider).maxActiveWebViews;
    if (_controllers.length <= max) return;
    final candidates = _controllers.keys
        .where((id) => id != except)
        .toList()
      ..sort((a, b) => (_lastUsed[a] ?? DateTime(0)).compareTo(_lastUsed[b] ?? DateTime(0)));
    while (_controllers.length > max && candidates.isNotEmpty) {
      final oldest = candidates.removeAt(0);
      final controller = _controllers.remove(oldest);
      _lastUsed.remove(oldest);
      // 释放原生 WebView 实例；再次切换回该标签时按需重新加载
      controller?.loadHtmlString('');
      ref.read(tabManagerProvider.notifier).updateTab(oldest, loadState: TabLoadState.idle);
    }
  }

  Future<void> _navigate(String input, {required String tabId, bool pushHistory = true}) async {
    final target = await ref.read(searchEngineServiceProvider).resolveInput(input);
    if (target.isSearch && target.keyword != null) {
      await ref.read(historyProvider.notifier).recordSearch(
            target.keyword!,
            target.engineId ?? '',
          );
    }
    final controller = _controllers[tabId] ??
        _ensureController(ref.read(tabManagerProvider.notifier).activeTab!);
    _error = null;
    _progress = 0;
    _isLoading = true;
    if (pushHistory) {
      ref.read(tabManagerProvider.notifier).recordNavigation(tabId, target.url);
    }
    _visitStartedAt[tabId] = DateTime.now();
    if (controller != null) {
      try {
        await controller.loadRequest(Uri.parse(target.url));
      } catch (e) {
        _error = BrowserErrorMapper.fromException(e);
        ref.read(tabManagerProvider.notifier).updateTab(
              tabId,
              loadState: TabLoadState.error,
              errorMessage: _error!.reason,
            );
      }
    }
    if (mounted) setState(() {});
  }

  void _onPageStarted(String tabId, String url) {
    _isLoading = true;
    _progress = 0.05;
    _error = null;
    _visitStartedAt[tabId] = DateTime.now();
    // 网页内部点击跳转（含重定向、表单提交、返回上一页）不经过 _navigate，
    // 在这里按真实历史栈位置同步，否则返回键会误判「无上一页」而直接退出到首页/搜索页
    _syncTabHistory(tabId, url);
    final notifier = ref.read(tabManagerProvider.notifier);
    final controller = _controllers[tabId];
    if (controller != null && tabId == notifier.activeTab?.id) {
      unawaited(_refreshNavigationFlags(controller));
    }
    if (mounted) setState(() {});
  }

  void _syncTabHistory(String tabId, String url) {
    final notifier = ref.read(tabManagerProvider.notifier);
    final tab = notifier.tab(tabId);
    if (tab == null) return;
    final idx = tab.historyIndex;
    if (idx > 0 && tab.historyStack[idx - 1] == url) {
      notifier.goBack(tabId);
    } else if (idx >= 0 && idx + 1 < tab.historyStack.length && tab.historyStack[idx + 1] == url) {
      notifier.goForward(tabId);
    } else if (idx < 0 || tab.historyStack[idx] != url) {
      notifier.recordNavigation(tabId, url);
    }
  }

  Future<void> _refreshNavigationFlags(WebViewController controller) async {
    final back = await controller.canGoBack().catchError((_) => false);
    final forward = await controller.canGoForward().catchError((_) => false);
    if (!mounted) return;
    if (_webCanGoBack != back || _webCanGoForward != forward) {
      setState(() {
        _webCanGoBack = back;
        _webCanGoForward = forward;
      });
    }
  }

  /// 返回上一页面：优先 WebView 自身的真实历史栈，只有无历史时才退出浏览器页
  Future<void> _goBack() async {
    final tab = _activeTab();
    if (tab == null) return;
    final controller = _controllers[tab.id];
    if (controller != null) {
      final canBack = await controller.canGoBack().catchError((_) => false);
      if (canBack) {
        // 记录「从哪里离开」，用于识别返回后又被自动带回的返回死循环
        _navGuard.noteBack(tab.id, tab.url);
        await controller.goBack();
        return;
      }
    }
    final stackUrl = ref.read(tabManagerProvider.notifier).goBack(tab.id);
    if (stackUrl == null && mounted && Navigator.of(context).canPop()) {
      Navigator.pop(context);
    }
  }

  /// 前进到下一页面
  Future<void> _goForward() async {
    final tab = _activeTab();
    if (tab == null) return;
    final controller = _controllers[tab.id];
    if (controller != null) {
      final canForward = await controller.canGoForward().catchError((_) => false);
      if (canForward) {
        await controller.goForward();
        return;
      }
    }
    ref.read(tabManagerProvider.notifier).goForward(tab.id);
  }

  void _onProgress(String tabId, int progress) {
    _progress = progress / 100.0;
    if (mounted) setState(() {});
  }

  Future<void> _onPageFinished(
    String tabId,
    String url,
    WebViewController controller,
  ) async {
    _isLoading = false;
    _progress = 1.0;
    _error = null;
    if (!mounted) return;
    try {
      unawaited(_refreshNavigationFlags(controller));
      final title = await controller.getTitle();
      final currentUrl = await controller.currentUrl() ?? url;
      final notifier = ref.read(tabManagerProvider.notifier);
      notifier.updateTab(
        tabId,
        url: currentUrl,
        title: (title == null || title.trim().isEmpty)
            ? BrowserUrlParser.displayHost(currentUrl)
            : title.trim(),
        loadState: TabLoadState.loaded,
        errorMessage: null,
      );
      final dwell = _visitStartedAt[tabId] != null
          ? DateTime.now().difference(_visitStartedAt[tabId]!).inMilliseconds
          : 0;
      await ref.read(historyProvider.notifier).recordVisit(
            currentUrl,
            title: title,
            dwellMs: dwell,
          );
      await ref.read(browserDaoProvider).touchBookmark(currentUrl, title: title);

      final restoreY = _scrollRestore.remove(tabId);
      if (restoreY != null && restoreY > 0) {
        unawaited(controller.scrollTo(0, restoreY));
      }

      final settings = ref.read(browserSettingsProvider);
      final detection = ref.read(videoDetectionProvider.notifier);
      detection.beginDetection(currentUrl);
      if (settings.videoAutoDetection || settings.videoNetworkMonitoring) {
        String? cookieHeader;
        try {
          final uri = Uri.parse(currentUrl);
          final cookies = await WebViewCookieManager().getCookies(domain: uri);
          if (cookies.isNotEmpty) {
            cookieHeader = cookies.map((c) => '${c.name}=${c.value}').join('; ');
          }
        } catch (_) {}
        final ua = await controller.getUserAgent().catchError((_) => null);
        detection.setPageAuthContext(
          pageUrl: currentUrl,
          cookies: cookieHeader,
          referer: currentUrl,
          userAgent: ua,
        );
      }
      if (settings.videoAutoDetection) {
        unawaited(controller.runJavaScript(VideoDetector.domScanScript).catchError((_) {}));
      }
      if (settings.videoNetworkMonitoring) {
        unawaited(controller.runJavaScript(VideoDetector.networkMonitorScript).catchError((_) {}));
      }
      unawaited(controller.runJavaScript(WebViewInjection.openInNewTabScript).catchError((_) {}));
      unawaited(controller.runJavaScript(WebViewInjection.downloadLinkScript).catchError((_) {}));
      unawaited(controller.runJavaScript(WebViewInjection.userGestureHookScript).catchError((_) {}));
      if (settings.adBlockEnabled) {
        ref.read(adBlockProvider.notifier).onPageChanged(currentUrl);
        try {
          final adScript = AdBlockService.buildScript(_adRules, currentUrl);
          unawaited(controller.runJavaScript(adScript).catchError((_) {}));
        } catch (e) {
          debugPrint('[BrowserView] 广告拦截注入失败: $e');
        }
      }
      // 页面打开成功即清除该站点之前的失败置灰标记
      unawaited(ref.read(siteHealthProvider.notifier).recordSuccess(currentUrl, title: title ?? ''));
      await notifier.persist();
    } catch (e) {
      debugPrint('[BrowserView] onPageFinished 异常: $e');
    } finally {
      if (mounted) setState(() {});
    }
  }

  void _onWebResourceError(String tabId, WebResourceError error) {
    if (error.isForMainFrame == false) return;
    final mapped = BrowserErrorMapper.fromWebResourceError(error);
    // 大量视频站点仅提供 http 或 https 单边服务：主框架证书/连接失败时自动互换协议重试一次
    if (_tryAlternateScheme(tabId, error.description, mapped)) return;
    _applyError(tabId, mapped);
  }

  bool _tryAlternateScheme(
    String tabId,
    String description,
    BrowserLoadError mapped,
  ) {
    final tab = _activeTab();
    final controller = _controllers[tabId];
    if (tab == null || tab.id != tabId || controller == null) return false;
    final retryable = mapped.category == BrowserErrorCategory.certificate ||
        mapped.category == BrowserErrorCategory.network ||
        mapped.category == BrowserErrorCategory.dns ||
        description.toLowerCase().contains('ssl') ||
        description.toLowerCase().contains('certificate');
    if (!retryable) return false;
    final uri = Uri.tryParse(tab.url);
    if (uri == null || !{'http', 'https'}.contains(uri.scheme.toLowerCase())) {
      return false;
    }
    final alternate = uri.replace(
      scheme: uri.scheme.toLowerCase() == 'https' ? 'http' : 'https',
    ).toString();
    final key = '$tabId|${tab.url}';
    if (!_schemeFallbackTried.add(key)) return false;
    _error = null;
    _isLoading = true;
    ref.read(tabManagerProvider.notifier).recordNavigation(tabId, alternate);
    unawaited(controller.loadRequest(Uri.parse(alternate)));
    return true;
  }

  void _onHttpError(String tabId, HttpResponseError error) {
    final status = error.response?.statusCode;
    if (status == null || status < 400) return;
    final url = error.response?.uri?.toString() ?? error.request?.uri.toString() ?? '';
    _applyError(tabId, BrowserErrorMapper.fromHttpStatus(status, url));
  }

  void _applyError(String tabId, BrowserLoadError error) {
    _error = error;
    _isLoading = false;
    ref.read(tabManagerProvider.notifier).updateTab(
          tabId,
          loadState: TabLoadState.error,
          errorMessage: error.reason,
          errorCode: error.code,
        );
    final failedUrl = ref.read(tabManagerProvider.notifier).tab(tabId)?.url ?? '';
    if (failedUrl.isNotEmpty) {
      unawaited(ref.read(siteHealthProvider.notifier).recordFailure(
            url: failedUrl,
            category: error.category,
            code: error.code,
            httpStatus: error.httpStatus,
          ));
    }
    if (mounted) setState(() {});
  }

  NavigationDecision _onNavigationRequest(String tabId, NavigationRequest request) {
    final target = request.url;
    if (BrowserUrlParser.isHttpUrl(target)) {
      if (!request.isMainFrame) return NavigationDecision.navigate;
      final settings = ref.read(browserSettingsProvider);
      if (!settings.redirectGuardEnabled) return NavigationDecision.navigate;
      final fromUrl = ref.read(tabManagerProvider.notifier).tab(tabId)?.url ?? '';
      final lastGesture = _lastUserGestureAt;
      final userGesture = lastGesture != null &&
          DateTime.now().difference(lastGesture) < const Duration(milliseconds: 1800);
      final decision = _navGuard.check(
        tabId: tabId,
        fromUrl: fromUrl,
        toUrl: target,
        trigger: userGesture ? NavTrigger.userClick : NavTrigger.redirect,
        isUserGesture: userGesture,
      );
      if (decision.blocked) {
        final reason = decision.reason?.name ?? 'blocked';
        debugPrint('[BrowserView] 跳转拦截 reason=$reason');
        _showLightToast(decision.message);
        return NavigationDecision.prevent;
      }
      return NavigationDecision.navigate;
    }
    if (target.startsWith('about:') || target.startsWith('javascript:') || target.startsWith('data:')) {
      return NavigationDecision.prevent;
    }
    if (ExternalAppGuard.isExternal(target)) {
      unawaited(_handleExternalApp(target));
      return NavigationDecision.prevent;
    }
    unawaited(BrowserFallback.openInSystemBrowser(target));
    return NavigationDecision.prevent;
  }

  /// 外部 App 拉起：强制确认弹窗 + 域名级始终允许/禁止
  Future<void> _handleExternalApp(String url) async {
    final settings = ref.read(browserSettingsProvider);
    if (!settings.externalAppConfirmEnabled) {
      await BrowserFallback.openInSystemBrowser(url);
      return;
    }
    if (_showingExternalDialog || !mounted) return;
    final sourceUrl = _activeTab()?.url ?? '';
    final req = ExternalAppGuard.describe(url, sourceUrl: sourceUrl);
    final sourceHost = Uri.tryParse(sourceUrl)?.host ?? '';
    final policy = _externalGuard.policyFor(sourceHost, sensitive: req.isSensitive);
    if (policy == ExternalAppPolicy.allow) {
      await BrowserFallback.openInSystemBrowser(url);
      return;
    }
    if (policy == ExternalAppPolicy.block) {
      _showLightToast('已阻止打开外部应用');
      return;
    }
    _showingExternalDialog = true;
    try {
      final choice = await showDialog<String>(
        context: context,
        builder: (dialogCtx) {
          final palette = AppPalette.of(dialogCtx);
          return AlertDialog(
            title: Row(
              children: [
                Icon(Icons.open_in_new, size: 20, color: palette.primary),
                const SizedBox(width: 8),
                const Expanded(child: Text('打开外部应用？')),
              ],
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('目标应用：${req.appName}'),
                const SizedBox(height: 6),
                Text('用途：${req.purpose}'),
                const SizedBox(height: 6),
                Text('来源网站：${req.sourceHost.isEmpty ? "未知" : req.sourceHost}'),
                const SizedBox(height: 6),
                Text('目标链接：${req.displayUrl}', maxLines: 3, overflow: TextOverflow.ellipsis),
                if (req.isSensitive) ...[
                  const SizedBox(height: 8),
                  Text(
                    '该操作涉及电话 / 短信 / 支付等敏感能力，请确认来源可信。',
                    style: TextStyle(fontSize: 12, color: palette.dangerText),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(dialogCtx, 'cancel'), child: const Text('取消')),
              TextButton(onPressed: () => Navigator.pop(dialogCtx, 'copy'), child: const Text('复制链接')),
              TextButton(
                onPressed: () => Navigator.pop(dialogCtx, 'always_block'),
                child: const Text('始终禁止该网站'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(dialogCtx, 'block'),
                child: const Text('禁止'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(dialogCtx, 'always_allow'),
                child: const Text('始终允许'),
              ),
              FilledButton(onPressed: () => Navigator.pop(dialogCtx, 'allow'), child: const Text('允许')),
            ],
          );
        },
      );
      if (choice == null || choice == 'cancel') return;
      if (choice == 'allow' || choice == 'always_allow') {
        if (choice == 'always_allow' && sourceHost.isNotEmpty) {
          await _externalGuard.setRule(sourceHost, ExternalAppPolicy.allow);
        }
        try {
          await BrowserFallback.openInSystemBrowser(url);
        } catch (e) {
          _showLightToast('未找到可打开该链接的应用');
        }
        return;
      }
      if (choice == 'always_block' && sourceHost.isNotEmpty) {
        await _externalGuard.setRule(sourceHost, ExternalAppPolicy.block);
      }
      _showLightToast('已阻止打开外部应用');
    } catch (e) {
      debugPrint('[BrowserView] 外部应用确认弹窗异常: $e');
    } finally {
      _showingExternalDialog = false;
    }
  }

  void _onAdBlockMessage(String tabId, String message) {
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      final removed = (data['removed'] as num?)?.toInt() ?? 0;
      final pageUrl = (data['pageUrl'] as String?) ?? _activeTab()?.url ?? '';
      final rawSamples = data['samples'];
      final samples = rawSamples is List
          ? rawSamples.map((e) => e?.toString() ?? '').where((e) => e.isNotEmpty).toList()
          : const <String>[];
      final changed = ref
          .read(adBlockProvider.notifier)
          .recordRemoved(pageUrl, removed, samples);
      if (changed && removed > 0) {
        _showLightToast('已拦截 $removed 个广告');
      }
    } catch (_) {}
  }

  void _showLightToast(String message) {
    if (!mounted || message.isEmpty) return;
    final overlay = Overlay.maybeOf(context);
    if (overlay == null) return;
    late OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => Positioned(
        left: 0,
        right: 0,
        bottom: 96 + MediaQuery.of(context).padding.bottom,
        child: IgnorePointer(
          child: Center(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.78),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                message,
                style: const TextStyle(color: Colors.white, fontSize: 13),
              ),
            ),
          ),
        ),
      ),
    );
    overlay.insert(entry);
    Future.delayed(const Duration(milliseconds: 2000), () {
      try {
        entry.remove();
      } catch (_) {}
    });
  }

  void _onVideoMessage(String tabId, String message) {
    // JS 通道与具体 WebView 绑定，只接受当前活跃标签的回传；
    // 页面重定向后 location.href 与标签 URL 可能不同，不再按字符串严格比对。
    if (tabId != _activeTab()?.id) return;
    final result = VideoDetector.parseDomPayload(message);
    if (result.pageUrl.isEmpty) return;
    unawaited(ref.read(videoDetectionProvider.notifier).applyDomResult(result));
  }

  void _onNetworkMessage(String tabId, String message) {
    if (tabId != _activeTab()?.id) return;
    final records = VideoDetector.parseNetworkPayload(message);
    if (records.isEmpty) return;
    final detectionState = ref.read(videoDetectionProvider);
    final pageUrl = detectionState.pageUrl.isNotEmpty
        ? detectionState.pageUrl
        : (_activeTab()?.url ?? '');
    unawaited(ref.read(videoDetectionProvider.notifier).applyNetworkRecords(
          pageUrl,
          records,
        ));
  }

  Future<void> _openInNewTab(String tabId, String url) async {
    if (!BrowserUrlParser.isHttpUrl(url)) return;
    final newTab = await ref.read(tabManagerProvider.notifier).createTab(url: url);
    _ensureController(newTab);
    if (mounted) setState(() {});
  }

  Future<void> _onDownloadLinkMessage(String tabId, String message) async {
    try {
      final map = jsonDecode(message) as Map<String, dynamic>;
      final url = map['url'] as String?;
      if (url == null || !BrowserUrlParser.isHttpUrl(url)) return;
      final name = (map['name'] as String?)?.trim();
      await _startDownload(
        url: url,
        fileName: name?.isNotEmpty == true
            ? name!
            : BrowserUrlParser.fileNameFromUrl(url),
        pageUrl: map['pageUrl'] as String?,
      );
    } catch (_) {}
  }

  Future<List<String>> _handleFileSelector(FileSelectorParams params) async {
    final ctx = navigatorKey.currentContext;
    if (ctx == null) return const [];
    final result = await FilePicker.platform.pickFiles(
      allowMultiple: params.mode == FileSelectorMode.openMultiple,
      type: params.acceptTypes.isEmpty ? FileType.any : FileType.custom,
      allowedExtensions: params.acceptTypes.isEmpty
          ? null
          : params.acceptTypes
              .map((e) => e.replaceFirst('.', '').replaceFirst('*/*', ''))
              .where((e) => e.isNotEmpty)
              .toList(),
    );
    return result?.paths.whereType<String>().toList() ?? const [];
  }

  /// 网页权限由用户主动授权，拒绝后给出提示
  Future<void> _handlePermissionRequest(
    String tabId,
    WebViewPermissionRequest request,
  ) async {
    final ctx = navigatorKey.currentContext;
    if (ctx == null || !mounted) {
      request.deny();
      return;
    }
    final resource = request.types.map(_permissionName).join('、');
    final granted = await showDialog<bool>(
      context: ctx,
      builder: (dialogCtx) => AlertDialog(
        title: const Text('网页权限请求'),
        content: Text('当前网页请求使用「$resource」权限，是否允许？'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx, false),
            child: const Text('拒绝'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogCtx, true),
            child: const Text('允许'),
          ),
        ],
      ),
    );
    if (granted == true) {
      if (request.types.contains(WebViewPermissionResourceType.camera)) {
        await Permission.camera.request();
      }
      if (request.types.contains(WebViewPermissionResourceType.microphone)) {
        await Permission.microphone.request();
      }
      request.grant();
    } else {
      request.deny();
      if (!ctx.mounted) return;
      {
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(content: Text('已拒绝「$resource」权限，网页相关功能可能不可用')),
        );
      }
    }
  }

  static String _permissionName(WebViewPermissionResourceType type) {
    if (type == WebViewPermissionResourceType.camera) return '相机';
    if (type == WebViewPermissionResourceType.microphone) return '麦克风';
    if (type.name == 'midiSysex') return 'MIDI';
    if (type.name == 'protectedMediaId') return '受保护媒体标识';
    return '设备能力';
  }

  /// 网页地理位置权限由用户明确授权
  Future<GeolocationPermissionsResponse> _handleGeolocationRequest(
    GeolocationPermissionsRequestParams params,
  ) async {
    final ctx = navigatorKey.currentContext;
    if (ctx == null) {
      return const GeolocationPermissionsResponse(allow: false, retain: false);
    }
    final granted = await showDialog<bool>(
      context: ctx,
      builder: (dialogCtx) => AlertDialog(
        title: const Text('网页位置权限'),
        content: Text('是否允许「${params.origin}」获取位置信息？'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx, false),
            child: const Text('拒绝'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogCtx, true),
            child: const Text('允许'),
          ),
        ],
      ),
    );
    if (granted != true) {
      return const GeolocationPermissionsResponse(allow: false, retain: false);
    }
    final status = await Permission.location.request();
    return GeolocationPermissionsResponse(
      allow: status.isGranted,
      retain: status.isGranted,
    );
  }

  Future<void> _startDownload({
    required String url,
    required String fileName,
    String? pageUrl,
    String? quality,
    String? format,
    Map<String, String> headers = const {},
    String? referer,
    String? cookies,
  }) async {
    final ctx = navigatorKey.currentContext;
    if (ctx == null) return;
    // 下载前校验移动流量开关：未开启时弹窗引导用户一键开启或前往设置
    if (!await ensureMobileDataAllowed(ctx, ref)) return;
    try {
      final probe = await ref.read(downloadProvider.notifier).probe(url, headers: headers);
      final sizeText = probe.sizeBytes > 0 ? formatBytes(probe.sizeBytes) : '未知大小';
      final etaText = probe.estimatedSeconds != null
          ? '约 ${probe.estimatedSeconds} 秒'
          : '取决于网络速度';
      if (!ctx.mounted) return;
      final detectedFormat = format ?? probe.format;
      final action = await showDialog<String>(
        context: ctx,
        builder: (dialogCtx) => AlertDialog(
          title: const Text('下载视频'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(fileName, maxLines: 2, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 8),
              Text('格式: ${(detectedFormat ?? '未知').toUpperCase()}'),
              if (quality != null || probe.quality != null)
                Text('清晰度: ${quality ?? probe.quality}'),
              Text('大小: $sizeText'),
              Text('预计耗时: $etaText'),
              if (probe.segmentCount > 0) Text('分片数: ${probe.segmentCount}'),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogCtx),
              child: const Text('取消'),
            ),
            if (detectedFormat != 'm3u8')
              OutlinedButton.icon(
                onPressed: () => Navigator.pop(dialogCtx, 'stream'),
                icon: const Icon(Icons.play_circle_outlined, size: 18),
                label: const Text('边下边播'),
              ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogCtx, 'download'),
              child: const Text('开始下载'),
            ),
          ],
        ),
      );
      if (action == null || !ctx.mounted) return;
      final request = DownloadTask(
        id: '',
        url: url,
        fileName: fileName,
        pageUrl: pageUrl,
        format: detectedFormat,
        quality: quality ?? probe.quality,
        headers: headers,
        referer: referer,
        cookies: cookies,
      );
      final notifier = ref.read(downloadProvider.notifier);
      if (action == 'stream') {
        final playback = await notifier.startProgressiveFromVideo(request);
        if (!ctx.mounted) return;
        final video = DetectedVideo(
          id: VideoPlayProgress.buildKey(url, pageUrl ?? ''),
          url: url,
          pageUrl: pageUrl ?? '',
          title: fileName,
          format: detectedFormat,
          quality: quality ?? probe.quality,
          siteName: BrowserUrlParser.displayHost(pageUrl ?? url),
          headers: headers,
          referer: referer,
        );
        Navigator.pushNamed(
          ctx,
          '/browser/player',
          arguments: BrowserPlayerArgs(
            video: video,
            proxyUrl: playback.proxyUrl.toString(),
            progressiveTaskId: playback.taskId,
          ),
        );
        return;
      }
      await notifier.startFromVideo(request);
      if (ctx.mounted) {
        ScaffoldMessenger.of(ctx).showSnackBar(
          const SnackBar(content: Text('下载任务已加入下载管理')),
        );
      }
    } on DownloadNotAllowedException catch (e) {
      if (ctx.mounted) {
        ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(e.message)));
      }
    } catch (e) {
      if (ctx.mounted) {
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(content: Text('无法开始下载: ${_shortError(e)}')),
        );
      }
    }
  }

  static String _shortError(Object e) {
    final text = e.toString().replaceAll(RegExp(r'https?://\S+'), '<url>');
    return text.length > 100 ? text.substring(0, 100) : text;
  }

  // ==================== UI ====================

  BrowserTab? _activeTab() => ref.read(tabManagerProvider.notifier).activeTab;

  void _activateTab(String id) async {
    final previous = _activeTab();
    if (previous != null && _controllers.containsKey(previous.id)) {
      _lastUsed[previous.id] = DateTime.now();
    }
    await ref.read(tabManagerProvider.notifier).activate(id);
    final tab = _activeTab();
    if (tab != null) _ensureController(tab);
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final tabState = ref.watch(tabManagerProvider);
    final detection = ref.watch(videoDetectionProvider);
    final active = tabState.activeTab();
    final settings = ref.watch(browserSettingsProvider);

    if (_initError != null) {
      return Scaffold(
        appBar: AppBar(title: const Text('浏览器')),
        body: _buildErrorView(
          BrowserLoadError(
            category: BrowserErrorCategory.webviewInit,
            reason: _initError!.reason,
          ),
          active?.url ?? '',
        ),
      );
    }

    final hasBack = _webCanGoBack || (active?.canGoBack ?? false);
    final hasForward = _webCanGoForward || (active?.canGoForward ?? false);
    return PopScope(
      canPop: !hasBack,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop || !hasBack) return;
        _error = null;
        await _goBack();
      },
      child: Scaffold(
        appBar: _buildAddressBar(
          context,
          active,
          tabState.tabs.length,
          detection.videos.length,
          hasBack: hasBack,
          hasForward: hasForward,
        ),
        body: SafeArea(
          child: Column(
            children: [
              if (_isLoading)
                SizedBox(
                  height: 2.5,
                  child: LinearProgressIndicator(
                    value: _progress > 0 ? _progress : null,
                    minHeight: 2.5,
                    backgroundColor: Colors.transparent,
                    valueColor: AlwaysStoppedAnimation<Color>(AppPalette.of(context).primary),
                  ),
                ),
              Expanded(
                child: Stack(
                  children: [
                    Positioned.fill(
                      child: _buildTabStack(tabState.tabs, active, settings.maxActiveWebViews),
                    ),
                    if (settings.videoAutoOpenPlayer &&
                        _error == null &&
                        active != null &&
                        detection.videos.isNotEmpty &&
                        _dismissedVideoOverlayUrl != active.url)
                      Positioned(
                        left: 12,
                        right: 12,
                        bottom: 12,
                        child: _buildVideoOverlay(detection.videos),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  PreferredSizeWidget _buildAddressBar(
    BuildContext context,
    BrowserTab? tab,
    int tabCount,
    int videoCount, {
    required bool hasBack,
    required bool hasForward,
  }) {
    final palette = AppPalette.of(context);
    final url = tab?.url ?? '';
    final isSecure = url.startsWith('https://');
    final display = _addressFocus.hasFocus
        ? url
        : (tab?.title != null && tab!.title.isNotEmpty && tab.title != '新标签页'
            ? '${tab.title}  ·  ${BrowserUrlParser.displayHost(url)}'
            : url);
    if (!_addressFocus.hasFocus && _addressCtrl.text != display) {
      _addressCtrl.text = display;
    }
    const double primaryRow = 54;
    const double toolRow = 44;
    // +1 为底部 1px 描边：Container 的边框会叠加在子组件高度之外，
    // 原先 54 + 44 = 98 会导致 BOTTOM OVERFLOWED BY 1.00 PIXELS。
    const double borderBottom = 1;
    return PreferredSize(
      preferredSize: const Size.fromHeight(primaryRow + toolRow + borderBottom),
      child: ClipRect(
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
          child: Container(
            decoration: BoxDecoration(
              color: palette.glass,
              border: Border(bottom: BorderSide(color: palette.border, width: 1)),
            ),
            child: SafeArea(
              bottom: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    height: primaryRow,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceSm),
                      child: Row(
                        children: [
                          _navButton(
                            icon: Icons.arrow_back_ios_new,
                            tooltip: '返回上一页',
                            enabled: hasBack,
                            onPressed: () {
                              _error = null;
                              unawaited(_goBack());
                            },
                          ),
                          _navButton(
                            icon: Icons.arrow_forward_ios,
                            tooltip: '前进',
                            enabled: hasForward,
                            onPressed: () => unawaited(_goForward()),
                          ),
                          const SizedBox(width: AppTokens.spaceXs),
                          Expanded(child: _buildAddressField(context, tab, url, isSecure)),
                          const SizedBox(width: AppTokens.spaceXs),
                          PopupMenuButton<String>(
                            tooltip: '更多',
                            icon: Icon(Icons.more_vert, size: 20, color: palette.textSecondary),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(
                              minWidth: AppTokens.iconButtonSize,
                              minHeight: AppTokens.iconButtonSize,
                            ),
                            onSelected: (value) => _onMoreSelected(value, tab),
                            itemBuilder: (_) => [
                              const PopupMenuItem(value: 'home', child: ListTile(
                                dense: true, leading: Icon(Icons.home_outlined), title: Text('浏览器首页'))),
                              const PopupMenuItem(value: 'bookmark', child: ListTile(
                                dense: true, leading: Icon(Icons.bookmark_add_outlined), title: Text('加入书签'))),
                              const PopupMenuItem(value: 'add_video', child: ListTile(
                                dense: true, leading: Icon(Icons.add_link), title: Text('手动添加视频地址'))),
                              const PopupMenuItem(value: 'downloads', child: ListTile(
                                dense: true, leading: Icon(Icons.download_outlined), title: Text('下载管理'))),
                              const PopupMenuItem(value: 'history', child: ListTile(
                                dense: true, leading: Icon(Icons.history), title: Text('历史记录'))),
                              const PopupMenuItem(value: 'settings', child: ListTile(
                                dense: true, leading: Icon(Icons.settings), title: Text('浏览器设置'))),
                              const PopupMenuItem(value: 'copy', child: ListTile(
                                dense: true, leading: Icon(Icons.copy), title: Text('复制链接'))),
                              const PopupMenuItem(value: 'share', child: ListTile(
                                dense: true, leading: Icon(Icons.share), title: Text('分享链接'))),
                              const PopupMenuItem(value: 'system', child: ListTile(
                                dense: true, leading: Icon(Icons.open_in_browser), title: Text('用系统浏览器打开'))),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  SizedBox(
                    height: toolRow,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceSm),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceAround,
                        children: [
                          _toolButton(
                            icon: _isLoading ? Icons.close : Icons.refresh,
                            tooltip: _isLoading ? '停止加载' : '刷新',
                            onPressed: () async {
                              if (tab == null) return;
                              if (_isLoading) {
                                await _controllers[tab.id]?.runJavaScript('window.stop()');
                                _isLoading = false;
                                if (mounted) setState(() {});
                              } else {
                                _error = null;
                                _isLoading = true;
                                await _controllers[tab.id]?.reload();
                                if (mounted) setState(() {});
                              }
                            },
                          ),
                          _toolButton(
                            icon: Icons.home_outlined,
                            tooltip: '浏览器首页',
                            onPressed: () => Navigator.pushNamed(context, '/browser/home'),
                          ),
                          _toolButton(
                            icon: Icons.bookmark_border,
                            tooltip: '加入书签',
                            onPressed: () => _onMoreSelected('bookmark', tab),
                          ),
                          _toolButton(
                            icon: Icons.video_library_outlined,
                            tooltip: '识别到的视频 ($videoCount)',
                            badge: videoCount,
                            highlighted: videoCount > 0,
                            onPressed: () => _openVideoPanel(context, tab),
                          ),
                          _toolButton(
                            icon: Icons.tab,
                            tooltip: '标签页 ($tabCount)',
                            badge: tabCount,
                            onPressed: () async {
                              final selected = await Navigator.pushNamed(context, '/browser/tabs');
                              if (selected is String && mounted) _activateTab(selected);
                            },
                          ),
                          _toolButton(
                            icon: Icons.download_outlined,
                            tooltip: '下载管理',
                            onPressed: () => _onMoreSelected('downloads', tab),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAddressField(
    BuildContext context,
    BrowserTab? tab,
    String url,
    bool isSecure,
  ) {
    final palette = AppPalette.of(context);
    final focused = _addressFocus.hasFocus;
    // 自绘 Row（图标 + 输入框 + 清空按钮），避免 InputDecoration 的
    // prefix/suffix 约束导致图标与文字基线错位、胶囊被裁切。
    return AnimatedContainer(
      duration: AppTokens.motionFast,
      curve: AppTokens.motionCurve,
      height: 40,
      padding: const EdgeInsets.only(left: 12, right: 4),
      decoration: BoxDecoration(
        color: palette.inputFill,
        borderRadius: BorderRadius.circular(AppTokens.radiusPill),
        border: Border.all(
          color: focused ? palette.primary : palette.border,
          width: focused ? 1.2 : 1,
        ),
      ),
      child: Row(
        children: [
          Icon(
            isSecure ? Icons.lock_outline : Icons.public,
            size: 14,
            color: isSecure ? palette.success : palette.textTertiary,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: TextField(
              controller: _addressCtrl,
              focusNode: _addressFocus,
              textInputAction: TextInputAction.go,
              textAlignVertical: TextAlignVertical.center,
              maxLines: 1,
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
                contentPadding: EdgeInsets.zero,
                hintText: '搜索或输入网址',
                hintStyle: TextStyle(
                  fontSize: AppTokens.textBodySm,
                  color: palette.textTertiary,
                  height: 1.2,
                ),
              ),
              onTap: () {
                _addressCtrl.text = url;
                _addressCtrl.selection =
                    TextSelection(baseOffset: 0, extentOffset: url.length);
              },
              onSubmitted: (value) {
                _addressFocus.unfocus();
                if (tab != null) _navigate(value, tabId: tab.id);
              },
            ),
          ),
          SizedBox(
            width: 32,
            height: 32,
            child: focused && _addressCtrl.text.isNotEmpty
                ? AppPressable(
                    onTap: () {
                      _addressCtrl.clear();
                      _addressFocus.requestFocus();
                    },
                    borderRadius: BorderRadius.circular(16),
                    semanticLabel: '清除地址',
                    child: Center(
                      child: Icon(Icons.close_rounded, size: 16, color: palette.textTertiary),
                    ),
                  )
                : null,
          ),
        ],
      ),
    );
  }

  Widget _navButton({
    required IconData icon,
    required String tooltip,
    required bool enabled,
    required VoidCallback onPressed,
  }) {
    final palette = AppPalette.of(context);
    return SizedBox(
      width: 38,
      height: AppTokens.iconButtonSize,
      child: IconButton(
        visualDensity: VisualDensity.compact,
        padding: EdgeInsets.zero,
        constraints: const BoxConstraints(),
        tooltip: tooltip,
        icon: Icon(
          icon,
          size: 18,
          color: enabled ? palette.textPrimary : palette.textTertiary.withValues(alpha: 0.35),
        ),
        onPressed: enabled ? onPressed : null,
      ),
    );
  }

  Widget _toolButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback onPressed,
    int? badge,
    bool highlighted = false,
  }) {
    final palette = AppPalette.of(context);
    final count = (badge != null && badge > 0) ? badge : 0;
    return AppIconButton(
      icon: icon,
      size: AppTokens.iconButtonSize,
      iconSize: 19,
      color: highlighted ? palette.primary : palette.textSecondary,
      badgeCount: count,
      tooltip: tooltip,
      onPressed: onPressed,
    );
  }

  Widget _buildTabStack(List<BrowserTab> tabs, BrowserTab? active, int maxWebViews) {
    if (kIsWeb) return _buildWebPreviewNotice(active);
    if (tabs.isEmpty) {
      return const BrowserEmptyState(
        icon: Icons.public,
        title: '打开一个新标签页开始浏览',
      );
    }
    final activeIndex = tabs.indexWhere((t) => t.id == active?.id);
    return Stack(
      children: [
        IndexedStack(
          index: activeIndex < 0 ? 0 : activeIndex,
          children: tabs.map((tab) {
            final controller = _controllers[tab.id];
            if (controller == null) {
              return _buildReleasedTabPlaceholder(tab);
            }
            return _webViewWidget(controller);
          }).toList(),
        ),
        if (_error != null && active != null)
          _buildErrorView(_error!, active.url),
        if (_initError != null)
          _buildErrorView(
            BrowserLoadError(
              category: BrowserErrorCategory.webviewInit,
              reason: _initError!.reason,
            ),
            active?.url ?? '',
          ),
      ],
    );
  }

  /// Web 预览占位：说明内嵌 WebView 的平台限制，并提供系统浏览器打开当前地址
  Widget _buildWebPreviewNotice(BrowserTab? tab) {
    final palette = AppPalette.of(context);
    final url = tab?.url ?? '';
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppTokens.spaceXxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: palette.primarySoft,
                shape: BoxShape.circle,
              ),
              child: Icon(Icons.public_off, size: 32, color: palette.primary),
            ),
            const SizedBox(height: AppTokens.spaceLg),
            Text(
              'Web 预览模式',
              style: TextStyle(
                fontSize: AppTokens.textTitleLg,
                fontWeight: AppTokens.weightSemiBold,
                color: palette.textPrimary,
              ),
            ),
            const SizedBox(height: AppTokens.spaceMd),
            Text(
              '内嵌 WebView 仅支持 Android，网页内容无法在 Web 端渲染。\n'
              '首页、书签、标签、历史、视频识别结果、下载列表与设置均可正常预览；'
              '视频播放、后台下载与 M3U8 分片请使用 Android 版。',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: AppTokens.textBodySm,
                color: palette.textSecondary,
                height: 1.5,
              ),
            ),
            if (url.isNotEmpty) ...[
              const SizedBox(height: AppTokens.spaceLg),
              _buildUrlChip(url),
            ],
            const SizedBox(height: AppTokens.spaceXl),
            Wrap(
              spacing: AppTokens.spaceSm,
              runSpacing: AppTokens.spaceSm,
              alignment: WrapAlignment.center,
              children: [
                if (url.isNotEmpty)
                  AppButton(
                    label: '在浏览器新标签打开',
                    icon: Icons.open_in_browser,
                    onPressed: () => BrowserFallback.openInSystemBrowser(url),
                  ),
                if (url.isNotEmpty)
                  AppButton(
                    label: '复制链接',
                    icon: Icons.copy,
                    variant: AppButtonVariant.secondary,
                    onPressed: () => BrowserFallback.copyLink(url),
                  ),
                AppButton(
                  label: '返回首页',
                  variant: AppButtonVariant.ghost,
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _webViewWidget(WebViewController controller) {
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return WebViewWidget.fromPlatformCreationParams(
        params: AndroidWebViewWidgetCreationParams
            .fromPlatformWebViewWidgetCreationParams(
          PlatformWebViewWidgetCreationParams(controller: controller.platform),
          // 使用 SurfaceTexture 合成（false）：保证视频抽屉/弹窗始终绘制在 WebView 之上，
          // 避免 hybrid composition 下网页浮层水印穿透到底部面板
          displayWithHybridComposition: false,
        ),
      );
    }
    return WebViewWidget(controller: controller);
  }

  Widget _buildReleasedTabPlaceholder(BrowserTab tab) {
    return BrowserEmptyState(
      icon: Icons.public,
      title: tab.title,
      subtitle: '该标签页已释放以节省内存，点此重新加载',
      action: FilledButton.icon(
        onPressed: () {
          _ensureController(tab);
          if (mounted) setState(() {});
        },
        icon: const Icon(Icons.refresh),
        label: const Text('重新加载'),
      ),
    );
  }

  Widget _buildErrorView(BrowserLoadError error, String url) {
    final palette = AppPalette.of(context);
    final icon = error.category == BrowserErrorCategory.certificate
        ? Icons.verified_user_outlined
        : error.category == BrowserErrorCategory.dns ||
                error.category == BrowserErrorCategory.network
            ? Icons.wifi_off
            : Icons.error_outline;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppTokens.spaceXxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: palette.dangerSoft,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 32, color: palette.danger),
            ),
            const SizedBox(height: AppTokens.spaceLg),
            Text(
              '网页无法加载',
              style: TextStyle(
                fontSize: AppTokens.textTitleLg,
                fontWeight: AppTokens.weightSemiBold,
                color: palette.textPrimary,
              ),
            ),
            const SizedBox(height: AppTokens.spaceSm),
            Text(
              error.reason,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: AppTokens.textBody,
                color: palette.textSecondary,
                height: 1.45,
              ),
            ),
            if (url.isNotEmpty) ...[
              const SizedBox(height: AppTokens.spaceLg),
              _buildUrlChip(url),
            ],
            const SizedBox(height: AppTokens.spaceXxl),
            Wrap(
              spacing: AppTokens.spaceSm,
              runSpacing: AppTokens.spaceSm,
              alignment: WrapAlignment.center,
              children: [
                AppButton(
                  label: '重试',
                  icon: Icons.refresh,
                  onPressed: () {
                    final tab = _activeTab();
                    if (tab != null) _navigate(url, tabId: tab.id, pushHistory: false);
                  },
                ),
                if (error.canSwitchEngine)
                  AppButton(
                    label: '切换搜索引擎',
                    icon: Icons.swap_horiz,
                    variant: AppButtonVariant.secondary,
                    onPressed: () => _switchEngineAndRetry(url),
                  ),
                AppButton(
                  label: '复制链接',
                  icon: Icons.copy,
                  variant: AppButtonVariant.secondary,
                  onPressed: () => BrowserFallback.copyLink(url),
                ),
                AppButton(
                  label: '系统浏览器打开',
                  icon: Icons.open_in_browser,
                  variant: AppButtonVariant.secondary,
                  onPressed: () => BrowserFallback.openInSystemBrowser(url),
                ),
                AppButton(
                  label: '返回首页',
                  variant: AppButtonVariant.ghost,
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildUrlChip(String url) {
    final palette = AppPalette.of(context);
    return AppPressable(
      onTap: () {
        BrowserFallback.copyLink(url);
        if (mounted) AppToast.show(context, '已复制链接');
      },
      borderRadius: BorderRadius.circular(AppTokens.radiusControl),
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.spaceMd,
        vertical: AppTokens.spaceSm,
      ),
      child: Container(
        constraints: const BoxConstraints(maxWidth: 420),
        padding: const EdgeInsets.symmetric(
          horizontal: AppTokens.spaceMd,
          vertical: AppTokens.spaceSm,
        ),
        decoration: BoxDecoration(
          color: palette.codeFill,
          borderRadius: BorderRadius.circular(AppTokens.radiusControl),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                BrowserUrlParser.sanitizeUrlForLog(url),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontSize: AppTokens.textCaption,
                  color: palette.textSecondary,
                ),
              ),
            ),
            const SizedBox(width: AppTokens.spaceSm),
            Icon(Icons.copy, size: 14, color: palette.textTertiary),
          ],
        ),
      ),
    );
  }

  Future<void> _switchEngineAndRetry(String url) async {
    final engines = ref.read(searchEngineProvider);
    final defaultEngine = engines.firstWhere(
      (e) => e.isDefault,
      orElse: () => engines.first,
    );
    final next = defaultEngine.id == 'google'
        ? engines.firstWhere((e) => e.id == 'baidu', orElse: () => defaultEngine)
        : engines.firstWhere((e) => e.id == 'google', orElse: () => defaultEngine);
    await ref.read(searchEngineProvider.notifier).setDefault(next.id, manual: false);
    final keyword = _extractKeywordFromSearchUrl(url) ?? url;
    final tab = _activeTab();
    if (tab != null) await _navigate(keyword, tabId: tab.id);
  }

  static String? _extractKeywordFromSearchUrl(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null) return null;
    for (final key in ['q', 'wd', 'query']) {
      final value = uri.queryParameters[key];
      if (value != null && value.isNotEmpty) return value;
    }
    return null;
  }

  Future<void> _onMoreSelected(String action, BrowserTab? tab) async {
    final url = tab?.url ?? '';
    switch (action) {
      case 'home':
        if (context.mounted) Navigator.pop(context);
        await ref.read(browserHomeProvider.notifier).load();
      case 'bookmark':
        if (url.isEmpty) return;
        final existing = await ref.read(browserDaoProvider).getBookmarks(query: url, limit: 20);
        final matched = existing.firstWhere(
          (b) => b.url == url,
          orElse: () => Bookmark(id: '', title: tab?.title ?? url, url: url),
        );
        if (matched.id.isEmpty) {
          await ref.read(bookmarkProvider.notifier).add(
                url: url,
                title: tab?.title ?? url,
                favicon: tab?.favicon,
              );
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('已加入书签')),
            );
          }
        } else {
          final navCtx = navigatorKey.currentContext;
          if (navCtx == null) return;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            Navigator.pushNamed(navCtx, '/browser/bookmarks');
          });
        }
      case 'add_video':
        _openVideoPanel(context, tab, focusManualInput: true);
      case 'downloads':
        Navigator.pushNamed(context, '/browser/downloads');
      case 'history':
        Navigator.pushNamed(context, '/browser/history');
      case 'settings':
        Navigator.pushNamed(context, '/browser/settings');
      case 'copy':
        await BrowserFallback.copyLink(url);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已复制链接')));
        }
      case 'share':
        await BrowserFallback.shareLink(url, title: tab?.title);
      case 'system':
        await BrowserFallback.openInSystemBrowser(url);
    }
  }

  // ==================== 视频自动拉起浮层 ====================

  /// 识别到视频后在当前网页上方展示轻量浮层，不离开网页即可一键打开自定义播放器
  Widget _buildVideoOverlay(List<DetectedVideo> videos) {
    final palette = AppPalette.of(context);
    final first = videos.first;
    final title = (first.title ?? '').trim().isNotEmpty
        ? first.title!.trim()
        : BrowserUrlParser.fileNameFromUrl(first.url);
    return AppCard(
      raised: true,
      padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceMd, vertical: AppTokens.spaceSm + 2),
      child: Row(
        children: [
          AppPressable(
            onTap: () => _openDetectedVideo(first, videos),
            borderRadius: BorderRadius.circular(AppTokens.radiusPill),
            semanticLabel: '播放识别到的视频',
            child: Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(color: palette.primary, shape: BoxShape.circle),
              child: const Icon(Icons.play_arrow_rounded, color: Colors.white, size: 24),
            ),
          ),
          const SizedBox(width: AppTokens.spaceSm + 2),
          Expanded(
            child: AppPressable(
              onTap: () => _openDetectedVideo(first, videos),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '已识别到 ${videos.length} 个视频 · 点击播放',
                    style: TextStyle(
                      fontSize: AppTokens.textCaption,
                      fontWeight: AppTokens.weightMedium,
                      color: palette.primary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textPrimary),
                  ),
                ],
              ),
            ),
          ),
          AppPressable(
            onTap: () => setState(() => _dismissedVideoOverlayUrl = _activeTab()?.url),
            borderRadius: BorderRadius.circular(AppTokens.radiusPill),
            padding: const EdgeInsets.all(AppTokens.spaceSm),
            semanticLabel: '关闭视频提示',
            child: Icon(Icons.close_rounded, size: 18, color: palette.textTertiary),
          ),
        ],
      ),
    );
  }

  void _openDetectedVideo(DetectedVideo video, List<DetectedVideo> playlist) {
    Navigator.pushNamed(
      context,
      '/browser/player',
      arguments: BrowserPlayerArgs(video: video, playlist: playlist),
    );
  }

  // ==================== 视频列表面板 ====================

  void _openVideoPanel(BuildContext context, BrowserTab? tab, {bool focusManualInput = false}) {
    final settings = ref.read(browserSettingsProvider);
    final detectionNotifier = ref.read(videoDetectionProvider.notifier);
    if (settings.videoAutoDetection && tab?.url.isNotEmpty == true) {
      detectionNotifier.beginDetection(tab!.url);
      unawaited(_controllers[tab.id]
          ?.runJavaScript(VideoDetector.domScanScript)
          .catchError((_) {}));
    }
    if (settings.videoNetworkMonitoring && tab?.url.isNotEmpty == true) {
      unawaited(_controllers[tab!.id]
          ?.runJavaScript(VideoDetector.networkMonitorScript)
          .catchError((_) {}));
    }
    final palette = AppPalette.of(context);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: palette.surfaceElevated,
      barrierColor: palette.scrim,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppTokens.radiusSheet),
        ),
      ),
      builder: (sheetCtx) => _VideoPanelSheet(
        focusManualInput: focusManualInput,
        onPlay: (video, playlist) {
          Navigator.pop(sheetCtx);
          Navigator.pushNamed(
            context,
            '/browser/player',
            arguments: BrowserPlayerArgs(video: video, playlist: playlist),
          );
        },
        onDownload: (video) {
          Navigator.pop(sheetCtx);
          _startDownload(
            url: video.url,
            fileName: '${video.title ?? 'video'}.${video.format ?? 'mp4'}',
            pageUrl: video.pageUrl,
            quality: video.quality,
            format: video.format,
            headers: video.headers,
            referer: video.referer,
            cookies: video.cookies,
          );
        },
        onAddManual: (url) async {
          if (!BrowserUrlParser.isHttpUrl(url)) return;
          await detectionNotifier.addManualVideo(
            url.trim(),
            pageUrl: tab?.url,
            referer: tab?.url,
          );
        },
        onRescan: () {
          if (tab == null) return;
          detectionNotifier.beginDetection(tab.url);
          unawaited(_controllers[tab.id]
              ?.runJavaScript(VideoDetector.domScanScript)
              .catchError((_) {}));
          if (ref.read(browserSettingsProvider).videoNetworkMonitoring) {
            unawaited(_controllers[tab.id]
                ?.runJavaScript(VideoDetector.networkMonitorScript)
                .catchError((_) {}));
          }
        },
      ),
    );
  }
}

/// 底部抽屉视频面板：拖拽把手 + 标题 + 数量 + 手动添加 + 视频列表
class _VideoPanelSheet extends ConsumerStatefulWidget {
  const _VideoPanelSheet({
    required this.onPlay,
    required this.onDownload,
    required this.onAddManual,
    required this.onRescan,
    this.focusManualInput = false,
  });

  final void Function(DetectedVideo video, List<DetectedVideo> playlist) onPlay;
  final void Function(DetectedVideo video) onDownload;
  final Future<void> Function(String url) onAddManual;
  final VoidCallback onRescan;
  final bool focusManualInput;

  @override
  ConsumerState<_VideoPanelSheet> createState() => _VideoPanelSheetState();
}

class _VideoPanelSheetState extends ConsumerState<_VideoPanelSheet> {
  bool _expanded = false;
  final TextEditingController _manualCtrl = TextEditingController();

  @override
  void dispose() {
    _manualCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ref = this.ref;
    final focusManualInput = widget.focusManualInput;
    final onRescan = widget.onRescan;
    final onAddManual = widget.onAddManual;
    final onPlay = widget.onPlay;
    final onDownload = widget.onDownload;
    final state = ref.watch(videoDetectionProvider);
    final palette = AppPalette.of(context);

    return Padding(
      padding: EdgeInsets.only(
        left: AppTokens.screenPadding,
        right: AppTokens.screenPadding,
        bottom: MediaQuery.of(context).viewInsets.bottom + AppTokens.spaceLg,
      ),
      child: SizedBox(
        height: MediaQuery.of(context).size.height * (_expanded ? 0.94 : 0.68),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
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
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.spaceSm, AppTokens.spaceMd, AppTokens.spaceXs, AppTokens.spaceMd,
              ),
              child: Row(
                children: [
                  Text(
                    '识别到的视频',
                    style: TextStyle(
                      fontSize: AppTokens.textTitle,
                      fontWeight: AppTokens.weightSemiBold,
                      color: palette.textPrimary,
                    ),
                  ),
                  const SizedBox(width: AppTokens.spaceSm),
                  AppChip(label: '${state.videos.length}', compact: true, selected: true),
                  const Spacer(),
                  AppIconButton(
                    icon: _expanded ? Icons.expand_more : Icons.expand_less,
                    tooltip: _expanded ? '半屏显示' : '全屏显示',
                    onPressed: () => setState(() => _expanded = !_expanded),
                  ),
                  AppIconButton(
                    icon: Icons.refresh,
                    tooltip: '重新识别',
                    onPressed: onRescan,
                  ),
                  AppIconButton(
                    icon: Icons.close,
                    tooltip: '收起',
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
            if (state.status == VideoDetectionStatus.detecting)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceSm),
                child: Row(
                  children: [
                    const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                    const SizedBox(width: AppTokens.spaceSm),
                    Text('正在识别页面视频...',
                        style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textSecondary)),
                  ],
                ),
              ),
            if (state.status == VideoDetectionStatus.failed)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceSm),
                child: Text(
                  '识别失败：${state.error ?? '未知错误'}',
                  style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.dangerText),
                ),
              ),
            _buildManualInput(palette, focusManualInput, onAddManual),
            const SizedBox(height: AppTokens.spaceLg),
            Expanded(
              child: state.videos.isEmpty
                  ? _buildEmptyVideos(palette, state.hasMse, onRescan)
                  : ListView.builder(
                      itemCount: state.videos.length,
                      itemBuilder: (_, index) {
                        final video = state.videos[index];
                        return VideoTile(
                          video: video,
                          onPlay: () => onPlay(video, state.videos),
                          onDownload: () => onDownload(video),
                          onCopy: () => BrowserFallback.copyLink(video.url),
                          onFavorite: () => ref
                              .read(videoDetectionProvider.notifier)
                              .toggleFavorite(video),
                          onDetail: () => _showVideoDetail(context, video),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildManualInput(
    AppPalette palette,
    bool autofocus,
    Future<void> Function(String) onAddManual,
  ) {
    Future<void> submit() async {
      final value = _manualCtrl.text.trim();
      if (value.isEmpty) return;
      await onAddManual(value);
      if (mounted) _manualCtrl.clear();
    }

    return Container(
      height: 46,
      padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceMd),
      decoration: BoxDecoration(
        color: palette.surfaceMuted,
        borderRadius: BorderRadius.circular(AppTokens.radiusControl),
        border: Border.all(color: palette.border, width: 1),
      ),
      child: Row(
        children: [
          Icon(Icons.add_link_rounded, size: 18, color: palette.textTertiary),
          const SizedBox(width: AppTokens.spaceSm),
          Expanded(
            child: TextField(
              controller: _manualCtrl,
              autofocus: autofocus,
              style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textPrimary),
              decoration: InputDecoration(
                isDense: true,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                hintText: '粘贴 MP4 / M3U8 视频地址',
                hintStyle: TextStyle(
                  fontSize: AppTokens.textBodySm,
                  color: palette.textTertiary,
                ),
              ),
              onSubmitted: (_) => unawaited(submit()),
            ),
          ),
          const SizedBox(width: AppTokens.spaceXs),
          AppPressable(
            onTap: () => unawaited(submit()),
            borderRadius: BorderRadius.circular(AppTokens.radiusPill),
            child: Container(
              width: 34,
              height: 34,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: palette.primary,
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.add, size: 18, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyVideos(
    AppPalette palette,
    bool hasMse,
    VoidCallback onRescan,
  ) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: AppTokens.spaceXxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: palette.primarySoft,
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.video_library_outlined,
                size: 24,
                color: palette.primary,
              ),
            ),
            const SizedBox(height: AppTokens.spaceMd),
            Text(
              '未识别到可播放视频',
              style: TextStyle(
                fontSize: AppTokens.textBody,
                fontWeight: AppTokens.weightSemiBold,
                color: palette.textPrimary,
              ),
            ),
            const SizedBox(height: AppTokens.spaceXs),
            Text(
              hasMse
                  ? '该站点可能使用动态流或加密分片，可粘贴直链或用系统浏览器打开'
                  : '点击右上角重新识别，或在上方粘贴视频直链',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: AppTokens.textCaption,
                color: palette.textTertiary,
                height: 1.5,
              ),
            ),
            const SizedBox(height: AppTokens.spaceLg),
            AppButton(
              label: '重新识别',
              variant: AppButtonVariant.tonal,
              small: true,
              onPressed: onRescan,
            ),
          ],
        ),
      ),
    );
  }

  void _showVideoDetail(BuildContext context, DetectedVideo video) {
    final palette = AppPalette.of(context);
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        child: Padding(
          padding: const EdgeInsets.all(AppTokens.spaceXl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '视频详情',
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.textPrimary,
                ),
              ),
              const SizedBox(height: AppTokens.spaceMd),
              SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _detailLine('标题', video.title ?? '-', palette),
                    _detailLine('来源页面', video.pageUrl, palette),
                    _detailLine('视频地址', BrowserUrlParser.sanitizeUrlForLog(video.url), palette),
                    _detailLine('格式', video.format ?? '-', palette),
                    _detailLine('清晰度', video.quality ?? '-', palette),
                    _detailLine('识别方式', video.source, palette),
                    if (video.detectedAt != null)
                      _detailLine('识别时间', formatRelativeTime(video.detectedAt), palette),
                    if (video.variants.isNotEmpty)
                      _detailLine('清晰度/轨道数', '${video.variants.length}', palette),
                  ],
                ),
              ),
              const SizedBox(height: AppTokens.spaceLg),
              Align(
                alignment: Alignment.centerRight,
                child: AppButton(
                  label: '关闭',
                  variant: AppButtonVariant.tonal,
                  onPressed: () => Navigator.pop(ctx),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _detailLine(String label, String value, AppPalette palette) => Padding(
        padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceXs),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 72,
              child: Text(label, style: TextStyle(
                fontSize: AppTokens.textBodySm,
                color: palette.textTertiary,
              )),
            ),
            Expanded(
              child: Text(value, style: TextStyle(
                fontSize: AppTokens.textBodySm,
                color: palette.textPrimary,
              )),
            ),
          ],
        ),
      );
}

/// 去除 WebView 特征标识的现代移动端 Chrome UA，提升视频站点兼容率
const String _mobileChromeUserAgent =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

/// 空白标签页 HTML（不加载外部资源）
const String _blankPageHtml = '''
<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;
font-family:system-ui,-apple-system,sans-serif;color:#888;background:transparent}
</style></head><body><div>输入网址或搜索词开始浏览</div></body></html>
''';
