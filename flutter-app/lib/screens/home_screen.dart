import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/services.dart';

import '../app.dart';
import '../browser/widgets/browser_ui.dart';
import '../providers/device_provider.dart';
import '../providers/message_provider.dart';
import '../services/debug_service.dart';
import '../services/local_storage.dart';
import '../models/device.dart';
import '../theme/app_components.dart';
import '../theme/app_tokens.dart';
import '../utils/extensions.dart';

/// 首页 — 设备状态、已绑定 PC 列表、连接码绑定入口
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

/// 首页通过 RouteAware 在「从子页面返回」时强制退出消息浏览态
///
/// 作为消息页 dispose() 之外的兜底：只要首页重新可见，isViewing 必定为 false，
/// 从而保证首页未读红点正常显示、且不会提前向 PC 发送已读回执。
class _HomeScreenState extends ConsumerState<HomeScreen> with RouteAware {
  Timer? _deviceRefreshTimer;
  bool _hideFab = false;
  double _lastScroll = 0;

  @override
  void initState() {
    super.initState();
    // 先尝试获取已有设备信息，仅当设备未注册时才注册
    Future.microtask(() async {
      final notifier = ref.read(deviceProvider.notifier);
      final storage = LocalStorage.instance;

      // 首次安装：没有 UUID 则直接注册，避免 fetchDeviceInfo 吞掉异常
      final uuid = storage.getDeviceUuid();
      if (uuid == null || uuid.isEmpty) {
        // 等待 500ms 确保网络初始化完成
        await Future.delayed(const Duration(milliseconds: 500));
        await notifier.registerDevice();
        return;
      }

      try {
        await notifier.fetchDeviceInfo();
        await notifier.fetchDeviceList();
      } catch (_) {
        // 设备未注册或网络不通，尝试注册
        await notifier.registerDevice();
      }
    });
    // 启动消息监听（被动接收PC端连接邀请），App启动时就开始监听
    Future.microtask(() async {
      await ref.read(messageProvider.notifier).startListening();
    });
    // 每 60 秒刷新一次设备在线状态，保持与服务器同步
    _deviceRefreshTimer = Timer.periodic(const Duration(seconds: 60), (_) {
      ref.read(deviceProvider.notifier).fetchDeviceList();
    });
    // 兜底：首页显示时确保在非浏览态，未读红点才会正常计数
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(messageProvider.notifier).forceExitViewing();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    routeObserver.subscribe(this, ModalRoute.of(context)!);
  }

  /// 从任意子页面返回首页 — 强制退出消息浏览态
  @override
  void didPopNext() {
    DebugService().log('[HomeScreen] didPopNext → 退出消息浏览态', level: LogLevel.info);
    ref.read(messageProvider.notifier).forceExitViewing();
  }

  @override
  void dispose() {
    routeObserver.unsubscribe(this);
    _deviceRefreshTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final deviceState = ref.watch(deviceProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Cast Hub'),
        actions: [
          AppIconButton(
            icon: Icons.settings_outlined,
            tooltip: '设置',
            onPressed: () => Navigator.pushNamed(context, '/settings'),
          ),
          const SizedBox(width: AppTokens.spaceXs),
        ],
      ),
      body: AppPageBackground(
        child: NotificationListener<ScrollNotification>(
          onNotification: (notification) {
            if (notification is ScrollUpdateNotification) {
              final pixels = notification.metrics.pixels;
              final delta = pixels - _lastScroll;
              if (pixels < 60 || delta < -6) {
                if (_hideFab && mounted) setState(() => _hideFab = false);
              } else if (delta > 6) {
                if (!_hideFab && mounted) setState(() => _hideFab = true);
              }
              _lastScroll = pixels;
            }
            return false;
          },
          child: RefreshIndicator(
            onRefresh: () async {
              await ref.read(deviceProvider.notifier).fetchDeviceInfo();
              await ref.read(deviceProvider.notifier).fetchDeviceList();
            },
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceSm,
                AppTokens.screenPadding,
                104,
              ),
              children: [
                // 设备状态卡片
                _buildDeviceCard(deviceState),

                // 连接失败提示（任何时候错误都显示）
                if (deviceState.error != null) ...[
                  const SizedBox(height: AppTokens.spaceMd),
                  _buildNetworkTip(),
                ],

                const SizedBox(height: AppTokens.sectionGap),

                // 已绑定 PC 列表
                _buildPairedDevicesSection(deviceState),
                const SizedBox(height: AppTokens.sectionGap),

                // 功能入口
                const AppSectionHeader(title: '功能'),
                const SizedBox(height: AppTokens.headerGap),
                _buildFeatureCard(
                  context,
                  icon: Icons.chat_bubble_outline,
                  title: 'AI 对话',
                  subtitle: '与 AI 助手进行对话',
                  route: '/chat',
                ),
                _buildFeatureCard(
                  context,
                  icon: Icons.cast,
                  title: '投屏',
                  subtitle: '将屏幕投射到 PC 端',
                  route: '/cast',
                ),
                _buildFeatureCard(
                  context,
                  icon: Icons.message_outlined,
                  title: '消息',
                  subtitle: '发送消息和文件到 PC',
                  route: '/message',
                  badgeCount: ref.watch(messageProvider).unreadCount,
                ),
                _buildFeatureCard(
                  context,
                  icon: Icons.network_ping,
                  title: '网络工具',
                  subtitle: 'Ping 测试 · 本机 IP · HTTP 接口调试',
                  route: '/network-tools',
                ),
                _buildFeatureCard(
                  context,
                  icon: Icons.public,
                  title: '浏览器',
                  subtitle: '搜索 · 多标签 · 视频识别与播放',
                  route: '/browser',
                  isNew: true,
                ),
              ],
            ),
          ),
        ),
      ),
      // FAB: 输入连接码，滚动向下时收起避免遮挡最后一个功能入口
      floatingActionButton: AnimatedScale(
        scale: _hideFab ? 0.86 : 1.0,
        duration: AppTokens.motionNormal,
        curve: AppTokens.motionCurve,
        child: AnimatedOpacity(
          opacity: _hideFab ? 0.0 : 1.0,
          duration: AppTokens.motionFast,
          child: IgnorePointer(
            ignoring: _hideFab,
            child: FloatingActionButton.extended(
              onPressed: () async {
                final result = await Navigator.pushNamed(context, '/scan');
                // 绑定成功后刷新设备列表
                if (result == true) {
                  ref.read(deviceProvider.notifier).fetchDeviceList();
                }
              },
              icon: const Icon(Icons.link, size: 20),
              label: const Text('输入连接码'),
            ),
          ),
        ),
      ),
    );
  }

  /// 设备状态卡片
  Widget _buildDeviceCard(DeviceState state) {
    final palette = AppPalette.of(context);
    if (state.isLoading && state.device == null) {
      return const AppCard(
        padding: EdgeInsets.all(AppTokens.cardPaddingLg),
        child: Column(
          children: [
            AppSkeleton(width: 48, height: 48, borderRadius: AppTokens.radiusCard),
            SizedBox(height: AppTokens.spaceMd),
            AppSkeleton(width: 140, height: 16),
            SizedBox(height: AppTokens.spaceSm),
            AppSkeleton(width: 190, height: 12),
          ],
        ),
      );
    }

    final device = state.device;
    final isOnline = device?.isOnline() ?? false;
    final statusColor = state.error != null
        ? palette.danger
        : device == null
            ? palette.textTertiary
            : isOnline
                ? palette.success
                : palette.warning;
    final statusLabel = state.error != null
        ? '服务器异常'
        : device == null
            ? '未注册'
            : isOnline
                ? '在线'
                : '离线';

    return AppCard(
      padding: const EdgeInsets.all(AppTokens.cardPaddingLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: palette.primarySoft,
                  borderRadius: BorderRadius.circular(AppTokens.radiusCard),
                ),
                child: Icon(
                  device?.platform == 'ios' ? Icons.phone_iphone : Icons.phone_android,
                  size: 24,
                  color: palette.primary,
                ),
              ),
              const SizedBox(width: AppTokens.spaceMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      device?.deviceName ?? '未注册设备',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppTokens.textTitleLg,
                        fontWeight: AppTokens.weightSemiBold,
                        color: palette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: AppTokens.spaceXs),
                    Row(
                      children: [
                        AppStatusDot(color: statusColor, pulse: isOnline),
                        const SizedBox(width: AppTokens.spaceSm),
                        Text(
                          statusLabel,
                          style: TextStyle(
                            fontSize: AppTokens.textBodySm,
                            fontWeight: AppTokens.weightMedium,
                            color: statusColor,
                          ),
                        ),
                        if (state.hasPairedDevice) ...[
                          const SizedBox(width: AppTokens.spaceSm),
                          AppChip(
                            label: '已绑定 ${state.pairedDevices.length} 台',
                            compact: true,
                            selected: true,
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (device != null && !state.hasPairedDevice) ...[
            const SizedBox(height: AppTokens.spaceMd),
            Text(
              '输入 PC 端连接码完成设备绑定',
              style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.textSecondary),
            ),
          ],
          if (state.error != null) ...[
            const SizedBox(height: AppTokens.spaceMd),
            _buildCodeBlock(state.error!, isError: true),
          ],
        ],
      ),
    );
  }

  /// 网络连接失败提示卡片（柔和红底 + 主次分明的操作按钮）
  Widget _buildNetworkTip() {
    final palette = AppPalette.of(context);
    final serverUrl = LocalStorage.instance.getServerUrl();
    return AppCard(
      color: palette.dangerSoft,
      borderColor: palette.danger.withValues(alpha: 0.22),
      padding: const EdgeInsets.all(AppTokens.cardPadding),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: palette.danger.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                ),
                child: Icon(Icons.wifi_off, size: 20, color: palette.danger),
              ),
              const SizedBox(width: AppTokens.spaceMd),
              Text(
                '无法连接到服务器',
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.textPrimary,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppTokens.spaceMd),
          Text(
            '请确保手机和 PC 在同一局域网，然后在设置中修改为 PC 的 IP 地址',
            style: TextStyle(
              fontSize: AppTokens.textBodySm,
              color: palette.textSecondary,
              height: 1.45,
            ),
          ),
          const SizedBox(height: AppTokens.spaceSm),
          _buildCodeBlock('当前地址：$serverUrl', copyValue: serverUrl),
          const SizedBox(height: AppTokens.spaceLg),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: '重试',
                  icon: Icons.refresh,
                  variant: AppButtonVariant.secondary,
                  onPressed: () {
                    ref.read(deviceProvider.notifier).registerDevice();
                  },
                ),
              ),
              const SizedBox(width: AppTokens.spaceMd),
              Expanded(
                child: AppButton(
                  label: '设置服务器',
                  icon: Icons.settings_outlined,
                  variant: AppButtonVariant.primary,
                  onPressed: () => Navigator.pushNamed(context, '/settings'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCodeBlock(String text,
      {String? copyValue, bool isError = false}) {
    final palette = AppPalette.of(context);
    return AppPressable(
      onTap: copyValue == null
          ? null
          : () async {
              await Clipboard.setData(ClipboardData(text: copyValue));
              if (mounted) AppToast.show(context, '已复制地址');
            },
      borderRadius: BorderRadius.circular(AppTokens.radiusControl),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(
          horizontal: AppTokens.spaceMd,
          vertical: AppTokens.spaceSm + 2,
        ),
        decoration: BoxDecoration(
          color: isError
              ? palette.surface.withValues(alpha: palette.isDark ? 0.45 : 0.75)
              : palette.codeFill,
          borderRadius: BorderRadius.circular(AppTokens.radiusControl),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                text,
                style: TextStyle(
                  fontFamily: 'monospace',
                  fontSize: AppTokens.textCaption,
                  color: isError ? palette.dangerText : palette.textSecondary,
                  height: 1.45,
                ),
              ),
            ),
            if (copyValue != null) ...[
              const SizedBox(width: AppTokens.spaceSm),
              Icon(Icons.copy, size: 14, color: palette.textTertiary),
            ],
          ],
        ),
      ),
    );
  }

  /// 已绑定 PC 列表
  Widget _buildPairedDevicesSection(DeviceState state) {
    if (!state.hasPairedDevice) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const AppSectionHeader(title: '已绑定设备'),
        const SizedBox(height: AppTokens.headerGap),
        ...state.pairedDevices.map((device) {
          final online = device.isOnline();
          final palette = AppPalette.of(context);
          return AppCard(
            margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
            padding: const EdgeInsets.symmetric(
              horizontal: AppTokens.spaceMd,
              vertical: AppTokens.spaceSm + 2,
            ),
            onTap: () => _showDeviceDetail(device),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: palette.surfaceMuted,
                    borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                  ),
                  child: Icon(Icons.computer, size: 20, color: palette.textPrimary),
                ),
                const SizedBox(width: AppTokens.spaceMd),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        device.deviceName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: AppTokens.textBody,
                          fontWeight: AppTokens.weightMedium,
                          color: palette.textPrimary,
                        ),
                      ),
                      const SizedBox(height: AppTokens.spaceXs),
                      Row(
                        children: [
                          AppStatusDot(
                            color: online ? palette.success : palette.textTertiary,
                          ),
                          const SizedBox(width: AppTokens.spaceSm),
                          Text(
                            online ? '在线' : '离线 · ${device.lastSeenAt.timeAgo()}',
                            style: TextStyle(
                              fontSize: AppTokens.textCaption,
                              color: palette.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right, size: 20, color: palette.textTertiary),
              ],
            ),
          );
        }),
      ],
    );
  }

  void _showDeviceDetail(Device device) {
    final palette = AppPalette.of(context);
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        child: Padding(
          padding: const EdgeInsets.all(AppTokens.spaceXl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                device.deviceName,
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.textPrimary,
                ),
              ),
              const SizedBox(height: AppTokens.spaceLg),
              _detailRow('平台', device.platform, palette),
              _detailRow('UUID', device.deviceUuid.truncate(30), palette),
              _detailRow('状态', device.isOnline() ? '在线' : '离线', palette),
              _detailRow('最后活跃', device.lastSeenAt.timeAgo(), palette),
              const SizedBox(height: AppTokens.spaceLg),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  AppButton(
                    label: '解除绑定',
                    variant: AppButtonVariant.dangerSoft,
                    onPressed: () {
                      Navigator.pop(ctx);
                      _confirmUnbind(device);
                    },
                  ),
                  const SizedBox(width: AppTokens.spaceSm),
                  AppButton(
                    label: '关闭',
                    variant: AppButtonVariant.secondary,
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// 确认解除绑定对话框
  void _confirmUnbind(Device device) {
    showBrowserConfirm(
      context,
      title: '确认解除绑定',
      message: '确定要解除与「${device.deviceName}」的绑定吗？\n\n解除后需要重新输入连接码绑定才能恢复连接。',
      confirmText: '确定解除',
      danger: true,
    ).then((ok) {
      if (ok) ref.read(deviceProvider.notifier).unbindDevice(device.deviceUuid);
    });
  }

  Widget _detailRow(String label, String value, AppPalette palette) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppTokens.spaceXs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 68,
            child: Text(
              label,
              style: TextStyle(
                fontSize: AppTokens.textBodySm,
                color: palette.textTertiary,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                fontSize: AppTokens.textBodySm,
                color: palette.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFeatureCard(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String subtitle,
    required String route,
    int badgeCount = 0,
    bool isNew = false,
  }) {
    final palette = AppPalette.of(context);
    return AppCard(
      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
      padding: const EdgeInsets.symmetric(
        horizontal: AppTokens.cardPadding,
        vertical: AppTokens.spaceMd,
      ),
      onTap: () => Navigator.pushNamed(context, route),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: palette.primarySoft,
              borderRadius: BorderRadius.circular(AppTokens.radiusSm),
            ),
            child: Icon(icon, size: 21, color: palette.primary),
          ),
          const SizedBox(width: AppTokens.spaceMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: AppTokens.textSubtitle,
                          fontWeight: AppTokens.weightMedium,
                          color: palette.textPrimary,
                        ),
                      ),
                    ),
                    if (isNew) ...[
                      const SizedBox(width: AppTokens.spaceSm),
                      const AppChip(label: 'NEW', compact: true, selected: true),
                    ],
                    if (badgeCount > 0) ...[
                      const SizedBox(width: AppTokens.spaceSm),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                        decoration: BoxDecoration(
                          color: palette.danger,
                          borderRadius: BorderRadius.circular(AppTokens.radiusPill),
                        ),
                        child: Text(
                          badgeCount > 99 ? '99+' : badgeCount.toString(),
                          style: const TextStyle(
                            fontSize: 10,
                            color: Colors.white,
                            fontWeight: AppTokens.weightSemiBold,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: AppTokens.spaceXs),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: AppTokens.textCaption,
                    color: palette.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: AppTokens.spaceSm),
          Icon(Icons.chevron_right, size: 20, color: palette.textTertiary),
        ],
      ),
    );
  }
}
