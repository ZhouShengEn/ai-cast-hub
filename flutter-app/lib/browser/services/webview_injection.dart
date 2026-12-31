/// 辅助 JS 注入：新窗口打开、下载链接拦截
class WebViewInjection {
  WebViewInjection._();

  /// 拦截 window.open(target="_blank")，交给 App 在新标签页打开
  static const String openInNewTabScript = r'''
(function () {
  if (window.__aiCastOpenHook) return;
  window.__aiCastOpenHook = true;
  var origOpen = window.open;
  window.open = function (url) {
    try {
      if (url && window.BrowserOpenChannel) {
        window.BrowserOpenChannel.postMessage(String(url));
        return null;
      }
    } catch (e) {}
    return origOpen.apply(this, arguments);
  };
})();
''';

  /// 记录用户点击/触摸手势，供导航守卫区分「用户主动点击」与「脚本自动跳转」
  static const String userGestureHookScript = r'''
(function () {
  if (window.__aiCastGestureHook) return;
  window.__aiCastGestureHook = true;
  var report = function () {
    try {
      if (window.BrowserUserGestureChannel) window.BrowserUserGestureChannel.postMessage('1');
    } catch (e) {}
  };
  document.addEventListener('click', report, true);
  document.addEventListener('touchstart', report, { capture: true, passive: true });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') report(); }, true);
})();
''';

  /// 拦截 <a download> 与常见媒体/压缩包直链点击，交给 App 原生下载管理
  static const String downloadLinkScript = r'''
(function () {
  if (window.__aiCastDownloadHook) return;
  window.__aiCastDownloadHook = true;
  var FILE = /\.(mp4|m4v|webm|mov|mkv|m3u8|zip|rar|7z|apk|pdf|ts)(\?|#|$)/i;
  document.addEventListener('click', function (ev) {
    try {
      var el = ev.target;
      while (el && el.tagName && el.tagName.toLowerCase() !== 'a') el = el.parentElement;
      if (!el || !window.BrowserDownloadChannel) return;
      var href = el.getAttribute('href');
      var isDownload = el.hasAttribute('download') || (href && FILE.test(href));
      if (!isDownload) return;
      var url = new URL(href, location.href).href;
      if (!/^https?:\/\//i.test(url)) return;
      ev.preventDefault();
      window.BrowserDownloadChannel.postMessage(JSON.stringify({ url: url, pageUrl: location.href, name: el.getAttribute('download') || '' }));
    } catch (e) {}
  }, true);
})();
''';
}
