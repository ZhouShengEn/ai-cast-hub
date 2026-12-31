import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:share_plus/share_plus.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../../utils/file_download.dart';
import '../../utils/navigator_key.dart';
import '../models/search_engine.dart';
import '../models/settings.dart';
import '../providers/ad_block_provider.dart';
import '../providers/bookmark_provider.dart';
import '../providers/browser_dependencies.dart';
import '../providers/browser_home_provider.dart';
import '../providers/browser_settings_provider.dart';
import '../providers/download_provider.dart';
import '../providers/history_provider.dart';
import '../providers/search_engine_provider.dart';
import '../providers/tag_provider.dart';
import '../services/browser_fallback.dart';
import '../services/download_service.dart';
import '../services/navigation_guard.dart';
import '../widgets/browser_ui.dart';

/// 浏览器设置：按「搜索 / 视频与播放 / 下载 / 数据与备份 / 高级」分组
class BrowserSettingsScreen extends ConsumerStatefulWidget {
  const BrowserSettingsScreen({super.key});

  @override
  ConsumerState<BrowserSettingsScreen> createState() => _BrowserSettingsScreenState();
}

class _BrowserSettingsScreenState extends ConsumerState<BrowserSettingsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      await ref.read(searchEngineProvider.notifier).load(includeDisabled: true);
      await ref.read(browserSettingsProvider.notifier).load();
    });
  }

  Future<void> _update(BrowserSettings next) =>
      ref.read(browserSettingsProvider.notifier).update(next);

  /// 展示广告拦截统计（当前页面 / 当前标签 / 累计）
  Future<void> _showAdBlockStats() async {
    final stats = ref.read(adBlockProvider);
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('广告拦截统计'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('当前页面：已拦截 ${stats.pageRemoved} 个广告'),
            const SizedBox(height: 6),
            Text('当前页面地址：${stats.pageUrl.isEmpty ? "无" : stats.pageUrl}',
                maxLines: 2, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 6),
            Text('累计拦截：${stats.totalRemoved} 个广告'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () {
              ref.read(adBlockProvider.notifier).reset();
              Navigator.pop(ctx);
            },
            child: const Text('清空统计'),
          ),
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('知道了')),
        ],
      ),
    );
  }

  /// 跳转白名单 / 黑名单管理
  Future<void> _showNavRulesDialog() async {
    final guard = ref.read(navigationGuardProvider);
    await guard.load();
    if (!mounted) return;
    final inputCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('跳转白名单 / 黑名单'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('白名单（${guard.whitelist.length}）：${guard.whitelist.isEmpty ? "无" : guard.whitelist.join("、")}'),
                const SizedBox(height: 6),
                Text('黑名单（${guard.blacklist.length}）：${guard.blacklist.isEmpty ? "无" : guard.blacklist.join("、")}'),
                const SizedBox(height: 12),
                TextField(
                  controller: inputCtrl,
                  keyboardType: TextInputType.url,
                  decoration: const InputDecoration(
                    hintText: '输入域名，例如 example.com',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    TextButton(
                      onPressed: () async {
                        final host = inputCtrl.text.trim();
                        if (host.isEmpty) return;
                        await guard.addWhitelist(host);
                        inputCtrl.clear();
                        setDialogState(() {});
                      },
                      child: const Text('加入白名单'),
                    ),
                    TextButton(
                      onPressed: () async {
                        final host = inputCtrl.text.trim();
                        if (host.isEmpty) return;
                        await guard.addBlacklist(host);
                        inputCtrl.clear();
                        setDialogState(() {});
                      },
                      child: const Text('加入黑名单'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () async {
                await guard.clearLists();
                setDialogState(() {});
              },
              child: const Text('清空规则'),
            ),
            FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('完成')),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(browserSettingsProvider);
    final engines = ref.watch(searchEngineProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('浏览器设置')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.screenPadding,
          AppTokens.spaceSm,
          AppTokens.screenPadding,
          40,
        ),
        children: [
          _groupTitle('搜索'),
          _groupCard([
            _switchTile(
              icon: Icons.manage_search_outlined,
              title: '默认搜索引擎',
              subtitle: _engineName(engines, settings.defaultEngineId),
              value: null,
              onTap: () => _showEngineManager(engines),
            ),
            _switchTile(
              icon: Icons.wifi_tethering_outlined,
              title: '随网络自动选引擎',
              subtitle: '未开 VPN 默认百度，Google 可用时自动切回',
              value: settings.autoDefaultEngine,
              onChanged: (v) async {
                await _update(settings.copyWith(autoDefaultEngine: v));
                if (v) {
                  await ref.read(searchEngineProvider.notifier).syncAutoDefault(force: true);
                }
              },
            ),
            _switchTile(
              icon: Icons.auto_awesome_outlined,
              title: '搜索建议',
              subtitle: '输入时展示本地历史与联网联想',
              value: settings.searchSuggestionsEnabled,
              onChanged: (v) =>
                  _update(settings.copyWith(searchSuggestionsEnabled: v)),
            ),
            _switchTile(
              icon: Icons.link,
              title: '网址自动补全',
              subtitle: '输入域名时自动补全 https://',
              value: settings.autocompleteEnabled,
              onChanged: (v) => _update(settings.copyWith(autocompleteEnabled: v)),
            ),
          ]),
          _groupCard([
            _stepperTile(
              icon: Icons.history,
              title: '浏览历史保留天数',
              subtitle: '0 表示永久保留',
              value: settings.historyRetentionDays,
              min: 0,
              max: 3650,
              onChanged: (v) => _update(settings.copyWith(historyRetentionDays: v)),
            ),
            _divider,
            _stepperTile(
              icon: Icons.search,
              title: '搜索历史保留天数',
              subtitle: '0 表示永久保留',
              value: settings.searchHistoryRetentionDays,
              min: 0,
              max: 3650,
              onChanged: (v) => _update(settings.copyWith(searchHistoryRetentionDays: v)),
            ),
          ]),

          _groupTitle('视频与播放'),
          _groupCard([
            _switchTile(
              icon: Icons.video_file_outlined,
              title: '视频自动识别',
              subtitle: 'DOM 扫描 video / source / M3U8 等资源',
              value: settings.videoAutoDetection,
              onChanged: (v) => _update(settings.copyWith(videoAutoDetection: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.network_check_outlined,
              title: '视频网络监听',
              subtitle: '记录媒体请求与鉴权信息（仅本地）',
              value: settings.videoNetworkMonitoring,
              onChanged: (v) => _update(settings.copyWith(videoNetworkMonitoring: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.play_circle_outline,
              title: '播放进度记忆',
              subtitle: '下次打开视频时从上次位置继续',
              value: settings.playProgressMemory,
              onChanged: (v) => _update(settings.copyWith(playProgressMemory: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.headphones_outlined,
              title: '后台音频播放',
              value: settings.backgroundPlayback,
              onChanged: (v) => _update(settings.copyWith(backgroundPlayback: v)),
            ),
          ]),
          _groupCard([
            _selectTile(
              icon: Icons.high_quality_outlined,
              title: '默认清晰度',
              value: settings.defaultQuality,
              options: ['自动', '1080p', '720p', '480p', '360p'],
              labelOf: (v) => v,
              onSelected: (v) => _update(settings.copyWith(defaultQuality: v)),
            ),
            _divider,
            _selectTile<double>(
              icon: Icons.speed_outlined,
              title: '默认倍速',
              value: settings.defaultSpeed,
              options: [0.5, 0.75, 1.0, 1.25, 1.5, 2.0],
              labelOf: (v) => '${v}x',
              onSelected: (v) => _update(settings.copyWith(defaultSpeed: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.subtitles_outlined,
              title: '默认开启字幕',
              value: settings.subtitleEnabled,
              onChanged: (v) => _update(settings.copyWith(subtitleEnabled: v)),
            ),
            _divider,
            _stepperTile(
              icon: Icons.text_fields,
              title: '字幕字号',
              value: settings.subtitleFontSize.toInt(),
              min: 10,
              max: 36,
              suffix: 'px',
              onChanged: (v) => _update(settings.copyWith(subtitleFontSize: v.toDouble())),
            ),
          ]),

          _groupTitle('手势与播放控制'),
          _groupCard([
            _switchTile(
              icon: Icons.auto_awesome_motion_outlined,
              title: '自动拉起视频播放器',
              subtitle: '识别到视频时在网页上方展示播放浮层',
              value: settings.videoAutoOpenPlayer,
              onChanged: (v) => _update(settings.copyWith(videoAutoOpenPlayer: v)),
            ),
            _divider,
            _selectTile<double>(
              icon: Icons.touch_app_outlined,
              title: '长按倍速',
              value: settings.playerLongPressSpeed,
              options: const [1.5, 2.0, 2.5, 3.0],
              labelOf: (v) => '${v}x',
              onSelected: (v) => _update(settings.copyWith(playerLongPressSpeed: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.swipe_outlined,
              title: '横向滑动调节进度',
              value: settings.playerSwipeSeekEnabled,
              onChanged: (v) => _update(settings.copyWith(playerSwipeSeekEnabled: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.brightness_low_outlined,
              title: '左侧上下滑动调节亮度',
              value: settings.playerBrightnessGesture,
              onChanged: (v) => _update(settings.copyWith(playerBrightnessGesture: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.volume_down_outlined,
              title: '右侧上下滑动调节音量',
              value: settings.playerVolumeGesture,
              onChanged: (v) => _update(settings.copyWith(playerVolumeGesture: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.touch_app,
              title: '双击暂停 / 继续播放',
              value: settings.playerDoubleTapPause,
              onChanged: (v) => _update(settings.copyWith(playerDoubleTapPause: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.screen_rotation_outlined,
              title: '横屏自动全屏',
              value: settings.playerAutoFullscreen,
              onChanged: (v) => _update(settings.copyWith(playerAutoFullscreen: v)),
            ),
            _divider,
            _selectTile<double>(
              icon: Icons.tune,
              title: '手势灵敏度',
              value: settings.playerGestureSensitivity,
              options: const [0.5, 1.0, 1.5, 2.0],
              labelOf: (v) => '${v}x',
              onSelected: (v) => _update(settings.copyWith(playerGestureSensitivity: v)),
            ),
          ]),

          _groupTitle('拦截与安全'),
          _groupCard([
            _switchTile(
              icon: Icons.block_outlined,
              title: '广告拦截',
              subtitle: '自动识别并清除横幅 / 弹窗 / 悬浮广告，默认开启',
              value: settings.adBlockEnabled,
              onChanged: (v) => _update(settings.copyWith(adBlockEnabled: v)),
            ),
            _divider,
            AppSettingsTile(
              icon: Icons.bar_chart_outlined,
              title: '广告拦截统计',
              subtitle: '查看当前页面 / 当前标签 / 累计拦截数量',
              onTap: _showAdBlockStats,
            ),
            _divider,
            _switchTile(
              icon: Icons.shield_outlined,
              title: '恶意跳转拦截',
              subtitle: '拦截连续跳转、返回死循环与可疑协议跳转',
              value: settings.redirectGuardEnabled,
              onChanged: (v) async {
                await _update(settings.copyWith(redirectGuardEnabled: v));
                if (!v) _notify('已关闭跳转拦截，访问陌生站点时可能存在风险');
              },
            ),
            _divider,
            AppSettingsTile(
              icon: Icons.rule_outlined,
              title: '跳转白名单 / 黑名单',
              subtitle: '可信域名放行，恶意域名拦截',
              onTap: _showNavRulesDialog,
            ),
            _divider,
            _switchTile(
              icon: Icons.open_in_new_outlined,
              title: '外部应用拉起确认',
              subtitle: '拉起微信 / 支付宝 / 电话等外部 App 前必须确认',
              value: settings.externalAppConfirmEnabled,
              onChanged: (v) => _update(settings.copyWith(externalAppConfirmEnabled: v)),
            ),
          ]),

          _groupTitle('下载'),
          _groupCard([
            AppSettingsTile(
              icon: Icons.folder_open_outlined,
              title: '下载目录',
              subtitle: settings.downloadDir ?? '应用默认下载目录',
              trailing: PopupMenuButton<String>(
                tooltip: '目录操作',
                icon: Icon(Icons.more_horiz, color: AppPalette.of(context).textSecondary),
                onSelected: (action) async {
                  if (action == 'copy') {
                    await BrowserFallback.copyLink(
                      settings.downloadDir ?? '应用默认下载目录',
                    );
                    _notify('已复制下载目录');
                  } else if (action == 'reset') {
                    await _update(settings.copyWith(clearDownloadDir: true));
                    _notify('已恢复默认下载目录');
                  }
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'copy', child: Text('复制路径')),
                  PopupMenuItem(value: 'reset', child: Text('恢复默认目录')),
                ],
              ),
              onTap: () => _showDownloadDirPicker(settings),
            ),
            _divider,
            _switchTile(
              icon: Icons.cell_wifi_outlined,
              title: '允许移动网络下载',
              value: settings.allowDownloadOnMobileData,
              onChanged: (v) =>
                  _update(settings.copyWith(allowDownloadOnMobileData: v)),
            ),
          ]),

          _groupTitle('数据与备份'),
          _groupCard([
            AppSettingsTile(
              icon: Icons.backup_outlined,
              title: '导出书签（Netscape HTML）',
              onTap: () => _exportBookmarks(isHtml: true),
            ),
            _divider,
            AppSettingsTile(
              icon: Icons.backup,
              title: '导出书签（JSON）',
              onTap: () => _exportBookmarks(isHtml: false),
            ),
            _divider,
            AppSettingsTile(
              icon: Icons.restore_outlined,
              title: '从 HTML / JSON 恢复书签',
              subtitle: '会新增导入的书签，不会覆盖现有数据',
              onTap: _importBookmarks,
            ),
          ]),

          _groupTitle('高级'),
          _groupCard([
            _stepperTile(
              icon: Icons.layers_outlined,
              title: '后台 WebView 数量上限',
              subtitle: '限制保活标签数，降低内存占用',
              value: settings.maxActiveWebViews,
              min: 1,
              max: 6,
              onChanged: (v) => _update(settings.copyWith(maxActiveWebViews: v)),
            ),
            _divider,
            _switchTile(
              icon: Icons.cleaning_services_outlined,
              title: '自动清除缓存',
              subtitle: '退出浏览器时清理 WebView 缓存',
              value: settings.autoClearCache,
              onChanged: (v) => _update(settings.copyWith(autoClearCache: v)),
            ),
          ]),
          const SizedBox(height: AppTokens.spaceLg),
          _groupTitle('清除浏览数据'),
          AppCard(
            padding: const EdgeInsets.fromLTRB(
              AppTokens.cardPadding,
              AppTokens.spaceSm,
              AppTokens.cardPadding,
              AppTokens.spaceSm,
            ),
            child: Column(
              children: [
                AppSettingsTile(
                  icon: Icons.delete_forever_outlined,
                  title: '清除指定数据...',
                  subtitle: '所有数据仅保存在本机 SQLite，不上传服务端',
                  isDanger: true,
                  contentPadding: const EdgeInsets.symmetric(
                    vertical: AppTokens.spaceSm + 2,
                  ),
                  onTap: _showClearDataDialog,
                ),
                _divider,
                AppSettingsTile(
                  icon: Icons.cookie_outlined,
                  title: '清除 Cookie 与缓存',
                  subtitle: '仅清理 WebView Cookie，不影响书签与历史',
                  contentPadding: const EdgeInsets.symmetric(
                    vertical: AppTokens.spaceSm + 2,
                  ),
                  onTap: () async {
                    if (kIsWeb) {
                      AppToast.show(context, 'Web 预览环境无内嵌 WebView，无需清理 Cookie');
                      return;
                    }
                    await WebViewCookieManager().clearCookies();
                    if (!context.mounted) return;
                    AppToast.show(context, '已清除浏览器 Cookie');
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget get _divider => Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppTokens.cardPadding),
        child: Divider(height: 1, color: AppPalette.of(context).border, thickness: 0.8),
      );

  Widget _groupTitle(String title) => Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceXs,
          AppTokens.spaceLg,
          AppTokens.spaceXs,
          AppTokens.spaceSm,
        ),
        child: Text(
          title,
          style: TextStyle(
            fontSize: AppTokens.textBodySm,
            fontWeight: AppTokens.weightSemiBold,
            color: AppPalette.of(context).textSecondary,
          ),
        ),
      );

  Widget _groupCard(List<Widget> children) => AppCard(
        padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceXs),
        child: Column(children: children),
      );

  Widget _switchTile({
    required IconData icon,
    required String title,
    String? subtitle,
    bool? value,
    ValueChanged<bool>? onChanged,
    VoidCallback? onTap,
  }) {
    return AppSettingsTile(
      icon: icon,
      title: title,
      subtitle: subtitle,
      onTap: onTap,
      trailing: value != null && onChanged != null
          ? AppSwitch(value: value, onChanged: onChanged)
          : null,
    );
  }

  Widget _selectTile<T>({
    required IconData icon,
    required String title,
    required T value,
    required List<T> options,
    required String Function(T) labelOf,
    required ValueChanged<T> onSelected,
  }) {
    return AppSettingsTile(
      icon: icon,
      title: title,
      subtitle: labelOf(value),
      onTap: () async {
        final picked = await AppBottomSheet.show<T>(
          context,
          title: title,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppTokens.spaceMd, 0, AppTokens.spaceMd, AppTokens.spaceLg,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: options.map((opt) {
                final selected = opt == value;
                return AppPressable(
                  onTap: () => Navigator.pop(context, opt),
                  borderRadius: BorderRadius.circular(AppTokens.radiusControl),
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppTokens.spaceMd,
                    vertical: AppTokens.spaceMd,
                  ),
                  child: Row(
                    children: [
                      Text(
                        labelOf(opt),
                        style: TextStyle(
                          fontSize: AppTokens.textBody,
                          fontWeight: selected
                              ? AppTokens.weightSemiBold
                              : AppTokens.weightRegular,
                          color: selected
                              ? AppPalette.of(context).primaryText
                              : AppPalette.of(context).textPrimary,
                        ),
                      ),
                      const Spacer(),
                      if (selected)
                        Icon(
                          Icons.check,
                          size: AppTokens.iconMd,
                          color: AppPalette.of(context).primary,
                        ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ),
        );
        if (picked != null) onSelected(picked);
      },
    );
  }

  Widget _stepperTile({
    required IconData icon,
    required String title,
    String? subtitle,
    required int value,
    required int min,
    required int max,
    String suffix = '',
    required ValueChanged<int> onChanged,
  }) {
    final palette = AppPalette.of(context);
    return AppSettingsTile(
      icon: icon,
      title: title,
      subtitle: subtitle,
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppIconButton(
            icon: Icons.remove,
            size: 34,
            iconSize: 18,
            tooltip: '减少',
            onPressed: value > min ? () => onChanged(value - 1) : null,
          ),
          SizedBox(
            width: 52,
            child: Text(
              '$value$suffix',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: AppTokens.textBody,
                fontWeight: AppTokens.weightMedium,
                color: palette.textPrimary,
              ),
            ),
          ),
          AppIconButton(
            icon: Icons.add,
            size: 34,
            iconSize: 18,
            tooltip: '增加',
            onPressed: value < max ? () => onChanged(value + 1) : null,
          ),
        ],
      ),
      onTap: () => _showNumberInput(title, value, min, max, onChanged),
    );
  }

  Future<void> _showNumberInput(
    String title,
    int value,
    int min,
    int max,
    ValueChanged<int> onChanged,
  ) async {
    final ctrl = TextEditingController(text: '$value');
    final palette = AppPalette.of(context);
    String? error;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setStateDialog) => Dialog(
          child: Padding(
            padding: const EdgeInsets.all(AppTokens.spaceXl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: AppTokens.textTitle,
                    fontWeight: AppTokens.weightSemiBold,
                    color: palette.textPrimary,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceLg),
                AppTextField(
                  controller: ctrl,
                  hintText: '$min ~ $max',
                  keyboardType: TextInputType.number,
                ),
                if (error != null) ...[
                  const SizedBox(height: AppTokens.spaceSm),
                  Text(error!, style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.dangerText)),
                ],
                const SizedBox(height: AppTokens.spaceXl),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    AppButton(
                      label: '取消',
                      variant: AppButtonVariant.secondary,
                      onPressed: () => Navigator.pop(ctx, false),
                    ),
                    const SizedBox(width: AppTokens.spaceSm),
                    AppButton(
                      label: '保存',
                      onPressed: () {
                        final parsed = int.tryParse(ctrl.text.trim());
                        if (parsed == null || parsed < min || parsed > max) {
                          setStateDialog(() => error = '请输入 $min 到 $max 之间的整数');
                          return;
                        }
                        onChanged(parsed);
                        Navigator.pop(ctx, true);
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (ok == true && mounted) setState(() {});
  }

  void _notify(String message) {
    final ctx = navigatorKey.currentContext;
    if (ctx != null) AppToast.show(ctx, message);
  }

  Future<bool> _applyDownloadDir(String dir) async {
    if (dir.startsWith('content://')) {
      _notify('系统文档 URI 无法直接写入，请选择下方推荐目录');
      return false;
    }
    try {
      final d = Directory(dir);
      if (!d.existsSync()) await d.create(recursive: true);
      final test = File(p.join(dir, '.write_test'));
      await test.writeAsString('ok');
      await test.delete();
      await _update(ref.read(browserSettingsProvider).copyWith(downloadDir: dir));
      _notify('下载目录已更新');
      return true;
    } catch (_) {
      _notify('该目录不可写，请选择推荐目录或开启「所有文件访问」权限');
      return false;
    }
  }

  Future<void> _showDownloadDirPicker(BrowserSettings settings) async {
    if (kIsWeb) {
      _notify('Web 预览环境固定下载到浏览器默认目录');
      return;
    }
    final palette = AppPalette.of(context);
    final suggested = DownloadService.suggestedDownloadDirs();
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: palette.surfaceElevated,
      barrierColor: palette.scrim,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppTokens.radiusSheet)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppTokens.spaceLg, AppTokens.spaceMd, AppTokens.spaceLg, AppTokens.spaceLg,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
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
              const SizedBox(height: AppTokens.spaceMd),
              Text(
                '下载目录',
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.textPrimary,
                ),
              ),
              const SizedBox(height: AppTokens.spaceXs),
              Text(
                'MP4 将直接保存到手机本地该目录，可在文件管理器中查看',
                style: TextStyle(fontSize: AppTokens.textCaption, color: palette.textSecondary),
              ),
              const SizedBox(height: AppTokens.spaceSm),
              ...suggested.map(
                (dir) => AppSettingsTile(
                  icon: Icons.folder_outlined,
                  title: dir.replaceFirst('/storage/emulated/0', '内部存储'),
                  subtitle: settings.downloadDir == dir ? '当前目录' : null,
                  onTap: () async {
                    if (await _applyDownloadDir(dir) && ctx.mounted) {
                      Navigator.pop(ctx);
                    }
                  },
                ),
              ),
              AppSettingsTile(
                icon: Icons.folder_open_outlined,
                title: '从系统文件管理器选择',
                subtitle: '部分机型返回文档 URI，可能无法直接写入',
                onTap: () async {
                  final dir = await FilePicker.platform.getDirectoryPath();
                  if (dir != null && await _applyDownloadDir(dir) && ctx.mounted) {
                    Navigator.pop(ctx);
                  }
                },
              ),
              AppSettingsTile(
                icon: Icons.restore_outlined,
                title: '恢复默认目录',
                onTap: () async {
                  await _update(ref.read(browserSettingsProvider).copyWith(clearDownloadDir: true));
                  _notify('已恢复默认下载目录');
                  if (ctx.mounted) Navigator.pop(ctx);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _engineName(List<SearchEngine> engines, String id) {
    for (final e in engines) {
      if (e.id == id) return e.name;
    }
    return 'Google';
  }

  Future<void> _showEngineManager(List<SearchEngine> engines) async {
    final notifier = ref.read(searchEngineProvider.notifier);
    final palette = AppPalette.of(context);
    await AppBottomSheet.show<void>(
      context,
      title: '搜索引擎配置',
      trailing: AppButton(
        label: '新增',
        icon: Icons.add,
        small: true,
        variant: AppButtonVariant.tonal,
        onPressed: () => _showEngineEditor(context, null),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppTokens.spaceLg, 0, AppTokens.spaceLg, AppTokens.spaceLg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: engines.map((engine) => Padding(
                padding: const EdgeInsets.only(bottom: AppTokens.spaceSm),
                child: AppCard(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppTokens.spaceMd,
                    vertical: AppTokens.spaceSm,
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 36,
                        height: 36,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: palette.primarySoft,
                          borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                        ),
                        child: Text(
                          engine.icon.substring(0, 1),
                          style: TextStyle(
                            fontSize: AppTokens.textBody,
                            fontWeight: AppTokens.weightSemiBold,
                            color: palette.primaryText,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppTokens.spaceMd),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Text(
                                  engine.name,
                                  style: TextStyle(
                                    fontSize: AppTokens.textBody,
                                    fontWeight: AppTokens.weightMedium,
                                    color: palette.textPrimary,
                                  ),
                                ),
                                if (engine.isDefault) ...[
                                  const SizedBox(width: AppTokens.spaceSm),
                                  const AppChip(label: '默认', compact: true, selected: true),
                                ],
                              ],
                            ),
                            const SizedBox(height: AppTokens.spaceXs),
                            Text(
                              engine.searchUrlTemplate,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: AppTokens.textCaption,
                                color: palette.textTertiary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      AppSwitch(
                        value: engine.enabled,
                        onChanged: (v) => notifier.save(engine.copyWith(enabled: v)),
                      ),
                      AppIconButton(
                        icon: Icons.edit_outlined,
                        size: 36,
                        iconSize: 18,
                        tooltip: '编辑',
                        onPressed: () => _showEngineEditor(context, engine),
                      ),
                      PopupMenuButton<String>(
                        onSelected: (action) async {
                          switch (action) {
                            case 'default':
                              await notifier.setDefault(engine.id);
                            case 'up':
                              await _reorderEngine(engines, engine.id, -1);
                            case 'down':
                              await _reorderEngine(engines, engine.id, 1);
                            case 'delete':
                              final ok = await showBrowserConfirm(
                                context,
                                title: '删除搜索引擎',
                                message: '确定删除「${engine.name}」配置吗？',
                                confirmText: '删除',
                                danger: true,
                              );
                              if (ok) await notifier.delete(engine.id);
                          }
                        },
                        itemBuilder: (_) => const [
                          PopupMenuItem(value: 'default', child: Text('设为默认')),
                          PopupMenuItem(value: 'up', child: Text('上移')),
                          PopupMenuItem(value: 'down', child: Text('下移')),
                          PopupMenuItem(value: 'delete', child: Text('删除')),
                        ],
                      ),
                    ],
                  ),
                ),
              )).toList(),
        ),
      ),
    );
  }

  Future<void> _reorderEngine(List<SearchEngine> engines, String id, int delta) async {
    final list = engines.map((e) => e.id).toList();
    final index = list.indexOf(id);
    final target = index + delta;
    if (index < 0 || target < 0 || target >= list.length) return;
    final item = list.removeAt(index);
    list.insert(target, item);
    await ref.read(searchEngineProvider.notifier).reorder(list);
  }

  Future<void> _showEngineEditor(BuildContext ctx, SearchEngine? existing) async {
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final templateCtrl = TextEditingController(text: existing?.searchUrlTemplate ?? '');
    final suggestCtrl = TextEditingController(text: existing?.suggestionUrlTemplate ?? '');
    final iconCtrl = TextEditingController(text: existing?.icon ?? '');
    final palette = AppPalette.of(ctx);
    final saved = await showDialog<bool>(
      context: ctx,
      builder: (dialogCtx) => Dialog(
        child: Padding(
          padding: const EdgeInsets.all(AppTokens.spaceXl),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  existing == null ? '新增搜索引擎' : '编辑搜索引擎',
                  style: TextStyle(
                    fontSize: AppTokens.textTitle,
                    fontWeight: AppTokens.weightSemiBold,
                    color: palette.textPrimary,
                  ),
                ),
                const SizedBox(height: AppTokens.spaceLg),
                AppTextField(controller: nameCtrl, hintText: '名称', height: 44),
                const SizedBox(height: AppTokens.spaceMd),
                AppTextField(controller: templateCtrl, hintText: '搜索 URL 模板（含 {query}）', height: 44),
                const SizedBox(height: AppTokens.spaceMd),
                AppTextField(controller: suggestCtrl, hintText: '搜索建议接口（可选）', height: 44),
                const SizedBox(height: AppTokens.spaceMd),
                AppTextField(controller: iconCtrl, hintText: '图标标识', height: 44),
                const SizedBox(height: AppTokens.spaceXl),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    AppButton(
                      label: '取消',
                      variant: AppButtonVariant.secondary,
                      onPressed: () => Navigator.pop(dialogCtx, false),
                    ),
                    const SizedBox(width: AppTokens.spaceSm),
                    AppButton(
                      label: '保存',
                      onPressed: () {
                        if (nameCtrl.text.trim().isEmpty ||
                            !templateCtrl.text.contains('{query}')) {
                          return;
                        }
                        Navigator.pop(dialogCtx, true);
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (saved != true) return;
    final engine = SearchEngine(
      id: existing?.id ?? 'engine_${DateTime.now().millisecondsSinceEpoch}',
      name: nameCtrl.text.trim(),
      searchUrlTemplate: templateCtrl.text.trim(),
      suggestionUrlTemplate: suggestCtrl.text.trim().isEmpty ? null : suggestCtrl.text.trim(),
      icon: iconCtrl.text.trim().isEmpty ? 'S' : iconCtrl.text.trim().substring(0, 1),
      headers: existing?.headers ?? const {},
      enabled: existing?.enabled ?? true,
      isDefault: existing?.isDefault ?? false,
      sortOrder: existing?.sortOrder ?? 100,
    );
    await ref.read(searchEngineProvider.notifier).save(engine);
  }

  Future<void> _exportBookmarks({required bool isHtml}) async {
    final notifier = ref.read(bookmarkProvider.notifier);
    final content = isHtml
        ? await notifier.exportHtml(ref.read(tagProvider))
        : await notifier.exportJson();
    final fileName = 'bookmarks.${isHtml ? 'html' : 'json'}';
    if (kIsWeb) {
      await downloadFile(Uint8List.fromList(utf8.encode(content)), fileName);
      if (mounted) {
        AppToast.show(context, '已开始下载 $fileName');
      }
      return;
    }
    final dir = Directory('${(await ref.read(downloadServiceProvider).ensureDownloadDir())}/exports')
      ..createSync(recursive: true);
    final file = File('${dir.path}/$fileName')
      ..writeAsStringSync(content);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path)], text: '浏览器书签备份'));
  }

  Future<void> _importBookmarks() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['html', 'htm', 'json'],
      withData: kIsWeb,
    );
    if (result == null || result.files.isEmpty) return;
    final picked = result.files.single;
    final String content;
    final String name;
    if (kIsWeb) {
      final bytes = picked.bytes;
      if (bytes == null) return;
      content = utf8.decode(bytes);
      name = picked.name;
    } else {
      if (picked.path == null) return;
      content = await File(picked.path!).readAsString();
      name = picked.path!;
    }
    final isHtml = !name.toLowerCase().endsWith('.json');
    final added = await ref
        .read(bookmarkProvider.notifier)
        .import(content, isHtml: isHtml);
    await ref.read(tagProvider.notifier).load();
    if (mounted) {
      AppToast.show(context, '恢复完成，新增 $added 条书签');
    }
  }

  Future<void> _showClearDataDialog() async {
    final history = ValueNotifier(true);
    final searchHistory = ValueNotifier(true);
    final bookmarks = ValueNotifier(false);
    final tags = ValueNotifier(false);
    final videos = ValueNotifier(false);
    final downloads = ValueNotifier(false);
    final playProgress = ValueNotifier(false);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => Dialog(
        child: Padding(
          padding: const EdgeInsets.all(AppTokens.spaceXl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                '选择清除范围',
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                ),
              ),
              const SizedBox(height: AppTokens.spaceMd),
              SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _clearOption('浏览历史', history),
                    _clearOption('搜索历史', searchHistory),
                    _clearOption('书签（含与标签的关联）', bookmarks),
                    _clearOption('标签（仅解除与书签关联，不删除书签）', tags),
                    _clearOption('视频识别记录与收藏', videos),
                    _clearOption('下载记录（不删除已下载文件）', downloads),
                    _clearOption('播放进度', playProgress),
                  ],
                ),
              ),
              const SizedBox(height: AppTokens.spaceLg),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  AppButton(
                    label: '取消',
                    variant: AppButtonVariant.secondary,
                    onPressed: () => Navigator.pop(ctx, false),
                  ),
                  const SizedBox(width: AppTokens.spaceSm),
                  AppButton(
                    label: '下一步',
                    variant: AppButtonVariant.dangerSoft,
                    onPressed: () => Navigator.pop(ctx, true),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    if (ok != true) return;

    // 二次确认，明确列出范围及关联关系说明
    final scopes = <String>[
      if (history.value) '浏览历史',
      if (searchHistory.value) '搜索历史',
      if (bookmarks.value) '书签及其标签关联',
      if (tags.value) '标签及其关联',
      if (videos.value) '视频记录',
      if (downloads.value) '下载记录',
      if (playProgress.value) '播放进度',
    ];
    if (scopes.isEmpty) return;
    if (!context.mounted) return;
    final navCtx = navigatorKey.currentContext;
    if (navCtx == null) return;
    final confirmed = await showBrowserConfirm(
      navCtx,
      title: '再次确认清除',
      message: '即将永久清除：${scopes.join('、')}。\n\n'
          '清除书签或标签会同时删除 bookmark_tags 关联关系，此操作无法撤销。',
      confirmText: '确认清除',
      danger: true,
    );
    if (!confirmed) return;

    await ref.read(browserSettingsProvider.notifier).clearData(
          history: history.value,
          searchHistory: searchHistory.value,
          bookmarks: bookmarks.value,
          tags: tags.value,
          videos: videos.value,
          downloads: downloads.value,
          playProgress: playProgress.value,
          tabs: false,
        );
    await Future.wait([
      ref.read(browserHomeProvider.notifier).load(),
      ref.read(historyProvider.notifier).refreshBrowse(),
      ref.read(historyProvider.notifier).refreshSearch(),
      ref.read(bookmarkProvider.notifier).refresh(),
      ref.read(tagProvider.notifier).load(),
      ref.read(downloadProvider.notifier).load(),
    ]);
    if (mounted) {
      AppToast.show(context, '已按所选范围清除数据');
    }
  }

  Widget _clearOption(String label, ValueNotifier<bool> value) =>
      ValueListenableBuilder<bool>(
        valueListenable: value,
        builder: (_, checked, __) => AppPressable(
          onTap: () => value.value = !checked,
          padding: const EdgeInsets.symmetric(
            horizontal: AppTokens.spaceXs,
            vertical: AppTokens.spaceSm,
          ),
          borderRadius: BorderRadius.circular(AppTokens.radiusSm),
          child: Row(
            children: [
              Icon(
                checked ? Icons.check_box : Icons.check_box_outline_blank,
                size: 22,
                color: checked
                    ? AppPalette.of(context).primary
                    : AppPalette.of(context).textTertiary,
              ),
              const SizedBox(width: AppTokens.spaceMd),
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: AppTokens.textBodySm,
                    color: AppPalette.of(context).textPrimary,
                  ),
                ),
              ),
            ],
          ),
        ),
      );
}
