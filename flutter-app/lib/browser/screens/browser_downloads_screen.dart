import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../theme/app_components.dart';
import '../../theme/app_tokens.dart';
import '../models/download.dart';
import '../providers/download_provider.dart';
import '../services/url_parser.dart';
import '../widgets/browser_ui.dart';
import 'browser_args.dart';

/// 下载管理：进度/速度/剩余时间、暂停、恢复、取消、重试、打开、删除
class BrowserDownloadsScreen extends ConsumerStatefulWidget {
  const BrowserDownloadsScreen({super.key});

  @override
  ConsumerState<BrowserDownloadsScreen> createState() => _BrowserDownloadsScreenState();
}

class _BrowserDownloadsScreenState extends ConsumerState<BrowserDownloadsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(downloadProvider.notifier).load());
  }

  @override
  Widget build(BuildContext context) {
    final tasks = ref.watch(downloadProvider);
    return Scaffold(
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('下载管理'),
            const SizedBox(width: AppTokens.spaceSm),
            AppChip(label: '${tasks.length}', compact: true, selected: true),
          ],
        ),
        actions: [
          AppIconButton(
            icon: Icons.add_link,
            tooltip: '粘贴直链下载',
            onPressed: _showManualDownload,
          ),
        ],
      ),
      body: tasks.isEmpty
          ? const BrowserEmptyState(
              icon: Icons.download_outlined,
              title: '暂无下载任务',
              subtitle: '在播放器或视频列表点击下载，支持 MP4、自定义目录、边下边播与断点续传',
            )
          : ListView.builder(
              padding: const EdgeInsets.fromLTRB(
                AppTokens.screenPadding,
                AppTokens.spaceSm,
                AppTokens.screenPadding,
                24,
              ),
              itemCount: tasks.length,
              itemBuilder: (_, index) => _buildTaskCard(tasks[index]),
            ),
    );
  }

  Widget _buildTaskCard(DownloadTask task) {
    final palette = AppPalette.of(context);
    final notifier = ref.read(downloadProvider.notifier);
    final playback = notifier.playbackFor(task.id);
    final status = switch (task.status) {
      DownloadStatus.queued => ('排队中', palette.textSecondary, palette.surfaceMuted),
      DownloadStatus.downloading => ('下载中', palette.primaryText, palette.primarySoft),
      DownloadStatus.paused => ('已暂停', palette.warning, palette.warningSoft),
      DownloadStatus.completed => ('已完成', palette.success, palette.successSoft),
      DownloadStatus.failed => ('失败', palette.dangerText, palette.dangerSoft),
      DownloadStatus.canceled => ('已取消', palette.textSecondary, palette.surfaceMuted),
    };
    final speedText = task.status == DownloadStatus.downloading
        ? '${formatBytes(task.speedBps)}/s'
        : '';
    final etaText = task.remainingSeconds != null && task.remainingSeconds! > 0
        ? '剩余 ${formatDuration(Duration(seconds: task.remainingSeconds!))}'
        : '';

    return AppCard(
      margin: const EdgeInsets.only(bottom: AppTokens.itemGap),
      padding: const EdgeInsets.all(AppTokens.cardPadding),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: task.status == DownloadStatus.failed
                      ? palette.dangerSoft
                      : palette.primarySoft,
                  borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                ),
                child: Icon(
                  task.status == DownloadStatus.completed
                      ? Icons.check_circle_outline
                      : Icons.video_file_outlined,
                  size: 20,
                  color: task.status == DownloadStatus.failed
                      ? palette.danger
                      : palette.primary,
                ),
              ),
              const SizedBox(width: AppTokens.spaceMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      task.fileName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppTokens.textBody,
                        fontWeight: AppTokens.weightSemiBold,
                        color: palette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: AppTokens.spaceXs),
                    Text(
                      [
                        if (task.quality != null) task.quality!,
                        if (task.format != null) task.format!.toUpperCase(),
                        if (task.sizeTotal > 0) formatBytes(task.sizeTotal),
                      ].join(' · '),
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
              const SizedBox(width: AppTokens.spaceSm),
              if (playback != null) ...[
                AppChip(
                  label: '边下边播',
                  color: palette.primary,
                  compact: true,
                ),
                const SizedBox(width: AppTokens.spaceXs),
              ],
              AppChip(
                label: status.$1,
                color: status.$2,
                compact: true,
                selected: true,
              ),
            ],
          ),
          if (task.status == DownloadStatus.downloading ||
              task.status == DownloadStatus.paused) ...[
            const SizedBox(height: AppTokens.spaceLg),
            AppProgressBar(
              progress: task.progress,
              color: task.status == DownloadStatus.paused ? palette.warning : palette.primary,
            ),
            const SizedBox(height: AppTokens.spaceSm),
            Row(
              children: [
                Text(
                  '${(task.progress * 100).toStringAsFixed(1)}%',
                  style: TextStyle(
                    fontSize: AppTokens.textCaption,
                    fontWeight: AppTokens.weightSemiBold,
                    color: palette.textPrimary,
                  ),
                ),
                const Spacer(),
                Text(
                  '${formatBytes(task.sizeDownloaded)} / ${formatBytes(task.sizeTotal)}  $speedText  $etaText',
                  style: TextStyle(fontSize: AppTokens.textCaption, color: palette.textTertiary),
                ),
              ],
            ),
          ],
          if (task.error != null) ...[
            const SizedBox(height: AppTokens.spaceSm),
            Text(
              task.error!,
              style: TextStyle(fontSize: AppTokens.textBodySm, color: palette.dangerText),
            ),
          ],
          const SizedBox(height: AppTokens.spaceMd),
          Row(
            children: [
              if (playback != null && task.status != DownloadStatus.completed)
                AppButton(
                  label: '播放缓存',
                  icon: Icons.play_arrow_rounded,
                  variant: AppButtonVariant.primary,
                  small: true,
                  onPressed: () => Navigator.pushNamed(
                    context,
                    '/browser/player',
                    arguments: BrowserPlayerArgs(
                      proxyUrl: playback.proxyUrl.toString(),
                      progressiveTaskId: task.id,
                    ),
                  ),
                ),
              if (task.status == DownloadStatus.downloading)
                AppButton(
                  label: '暂停',
                  icon: Icons.pause,
                  variant: AppButtonVariant.tonal,
                  small: true,
                  onPressed: () => notifier.pause(task),
                ),
              if (task.status == DownloadStatus.paused)
                AppButton(
                  label: '继续',
                  icon: Icons.play_arrow,
                  variant: AppButtonVariant.tonal,
                  small: true,
                  onPressed: () => notifier.resume(task),
                ),
              if (task.status == DownloadStatus.failed ||
                  task.status == DownloadStatus.canceled)
                AppButton(
                  label: '重试',
                  icon: Icons.replay,
                  variant: AppButtonVariant.tonal,
                  small: true,
                  onPressed: () => notifier.retry(task),
                ),
              if (task.status == DownloadStatus.downloading ||
                  task.status == DownloadStatus.queued ||
                  task.status == DownloadStatus.paused)
                AppButton(
                  label: '取消',
                  variant: AppButtonVariant.ghost,
                  small: true,
                  onPressed: () => notifier.cancel(task),
                ),
              if (task.status == DownloadStatus.completed && task.filePath != null) ...[
                AppButton(
                  label: '离线播放',
                  icon: Icons.play_circle_outline,
                  variant: AppButtonVariant.tonal,
                  small: true,
                  onPressed: () => Navigator.pushNamed(
                    context,
                    '/browser/player',
                    arguments: BrowserPlayerArgs(filePath: task.filePath),
                  ),
                ),
                const SizedBox(width: AppTokens.spaceSm),
                AppButton(
                  label: '分享',
                  icon: Icons.share,
                  variant: AppButtonVariant.secondary,
                  small: true,
                  onPressed: () =>
                      SharePlus.instance.share(
                        ShareParams(files: [XFile(task.filePath!)]),
                      ),
                ),
              ],
              const Spacer(),
              AppIconButton(
                icon: Icons.delete_outline,
                size: 36,
                iconSize: 18,
                color: palette.danger,
                tooltip: '删除任务与文件',
                onPressed: () async {
                  final ok = await showBrowserConfirm(
                    context,
                    title: '删除下载任务',
                    message: '确定删除「${task.fileName}」及其本地文件吗？',
                    confirmText: '删除',
                    danger: true,
                  );
                  if (ok) await notifier.delete(task);
                },
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _showManualDownload() async {
    final urlCtrl = TextEditingController();
    final palette = AppPalette.of(context);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => Dialog(
        child: Padding(
          padding: const EdgeInsets.all(AppTokens.spaceXl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '粘贴视频直链',
                style: TextStyle(
                  fontSize: AppTokens.textTitle,
                  fontWeight: AppTokens.weightSemiBold,
                  color: palette.textPrimary,
                ),
              ),
              const SizedBox(height: AppTokens.spaceLg),
              AppTextField(
                controller: urlCtrl,
                hintText: 'MP4 / M3U8 下载链接',
              ),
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
                    label: '下载',
                    onPressed: () {
                      if (!BrowserUrlParser.isHttpUrl(urlCtrl.text.trim())) return;
                      Navigator.pop(ctx, true);
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    if (ok != true) return;
    final url = urlCtrl.text.trim();
    final fileName = BrowserUrlParser.fileNameFromUrl(url);
    try {
      await ref.read(downloadProvider.notifier).startFromVideo(DownloadTask(
            id: '',
            url: url,
            fileName: fileName,
          ));
      if (mounted) {
        AppToast.show(context, '下载任务已创建');
      }
    } catch (e) {
      if (mounted) {
        AppToast.show(context, '无法下载: $e', error: true);
      }
    }
  }
}
