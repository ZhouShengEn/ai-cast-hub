import '../models/video.dart';

/// 浏览器各页面路由参数
class BrowserViewArgs {
  const BrowserViewArgs({
    this.url = '',
    this.title,
    this.tabId,
    this.newTab = false,
  });

  final String url;
  final String? title;
  final String? tabId;
  final bool newTab;
}

class BrowserBookmarksArgs {
  const BrowserBookmarksArgs({this.tagId});
  final String? tagId;
}

class BrowserPlayerArgs {
  const BrowserPlayerArgs({
    this.video,
    this.playlist = const [],
    this.filePath,
    this.proxyUrl,
    this.progressiveTaskId,
  });

  final DetectedVideo? video;
  final List<DetectedVideo> playlist;
  final String? filePath;
  final String? proxyUrl;
  final String? progressiveTaskId;
}
