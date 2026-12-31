<template>
  <div class="p-4 md:p-6 w-full space-y-4">
    <!-- ==================== 输入区 ==================== -->
    <section class="tool-card tool-card-pad">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-lg">📥</span>
            <h2 class="tool-section-title">下载工具</h2>
            <span class="tool-chip">磁力 / 下载链接自动识别</span>
          </div>
          <p class="text-xs text-gray-500 mt-1 leading-relaxed">
            粘贴 <span class="font-mono">magnet:</span> 磁力链接由服务端 WebTorrent 代理下载（视频 / 音频支持边下边播）；
            粘贴 <span class="font-mono">http(s)://</span> 下载链接则由服务器代为访问并实时中转，点击后<span class="font-medium text-surface-900">立刻触发浏览器下载</span>，
            支持多路并发缓解源站限速。两类记录统一进入下方下载历史。
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <label
            class="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-surface-200 bg-white"
            title="任务下载完成后自动调用浏览器下载文件（单个任务仅触发一次）"
          >
            <input v-model="autoDownload" type="checkbox" class="rounded border-surface-200" />
            完成后自动用浏览器下载
          </label>
          <button type="button" class="tool-btn" @click="historyOpen = true">
            🕘 下载历史 <span class="ml-1 text-gray-400">({{ tasks.length }})</span>
          </button>
        </div>
      </div>

      <div class="mt-3 flex flex-col md:flex-row gap-2">
        <input
          v-model="linkInput"
          spellcheck="false"
          autocomplete="off"
          class="tool-input tool-input-mono flex-1 min-w-0"
          :placeholder="inputHint"
          @paste="onPaste"
          @keydown.enter="handleManualStart"
        />
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" class="tool-btn-primary" :disabled="submitting" @click="handleManualStart">
            {{ submitting ? '正在解析…' : '解析并下载' }}
          </button>
          <button type="button" class="tool-btn" :disabled="submitting" @click="fillExample">填入示例</button>
        </div>
      </div>

      <div class="mt-2 flex items-center gap-2 text-xs text-gray-500">
        <span class="tool-chip">{{ inputKind === 'magnet' ? '🧲 已识别：磁力链接' : inputKind === 'url' ? '⬇️ 已识别：下载链接' : '自动识别中' }}</span>
        <button type="button" class="tool-btn-ghost" @click="showHeaders = !showHeaders">
          {{ showHeaders ? '收起高级请求头' : '⚙ 高级请求头（需登录的链接）' }}
        </button>
      </div>

      <div v-if="showHeaders" class="mt-2 space-y-1.5">
        <textarea
          v-model="extraHeadersText"
          rows="3"
          spellcheck="false"
          class="tool-textarea tool-input-mono w-full"
          placeholder="每行一条，仅用于下载链接。例：&#10;Cookie: _gh_sess=...; logged_in=yes&#10;Authorization: Bearer ...&#10;凭据只驻留服务器内存，不写入历史或日志"
        ></textarea>
        <p class="text-[11px] text-gray-400 leading-relaxed">
          浏览器能下载但服务器 404/403，通常是目标站点依赖登录 Cookie。可从浏览器开发者工具的「复制为 cURL」中提取 Cookie 粘贴到这里；
          更安全的做法是粘贴浏览器点下载后生成的带签名真实直链。
        </p>
      </div>

      <div v-if="formError" class="mt-2.5 tool-alert-error">✗ {{ formError }}</div>

      <div class="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-gray-400">
        <span>示例：</span>
        <code class="px-1.5 py-0.5 rounded bg-surface-100 text-gray-600 break-all max-w-full">{{ EXAMPLES[0] }}</code>
        <button type="button" class="tool-btn-ghost text-primary-600 hover:text-primary-700" @click="startExample(0)">
          立即下载示例
        </button>
        <span class="hidden sm:inline text-gray-300">|</span>
        <button type="button" class="tool-btn-ghost text-primary-600 hover:text-primary-700" @click="fillUrlExample">
          填入下载链接示例
        </button>
      </div>
    </section>

    <!-- ==================== 播放器（边下边播） ==================== -->
    <section v-if="playing.taskId" class="tool-card overflow-hidden">
      <div class="flex items-center justify-between px-4 py-2.5 bg-surface-900 text-white text-sm">
        <span class="truncate">边下边播：{{ playing.name || '加载中…' }}</span>
        <div class="flex items-center gap-2 shrink-0 ml-3">
          <button
            v-if="playingFile"
            type="button"
            class="text-xs px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white transition-colors"
            @click="browserDownloadFile(playingTask, playingFile)"
          >
            ⬇ 浏览器下载
          </button>
          <button type="button" class="text-xs text-gray-300 hover:text-white shrink-0" @click="closePlayer">关闭播放器 ✕</button>
        </div>
      </div>

      <div v-if="playingFile && playingFile.isVideo" class="bg-black">
        <video
          :key="streamUrl"
          :src="streamUrl"
          controls
          autoplay
          playsinline
          class="w-full max-h-[460px] bg-black"
          @error="onPlayerError"
        ></video>
      </div>
      <div v-else-if="playingFile && playingFile.isAudio" class="p-4 bg-surface-50">
        <audio :key="streamUrl" :src="streamUrl" controls autoplay class="w-full" @error="onPlayerError"></audio>
      </div>
      <div v-else-if="playing.error" class="p-4 text-sm text-red-600">{{ playing.error }}</div>
      <div v-else class="p-4 text-sm text-gray-400">正在等待文件信息…</div>

      <div v-if="playing.error && playingFile" class="px-4 py-2 bg-red-50 border-t border-red-200 text-sm text-red-600">
        ✗ {{ playing.error }}
      </div>
      <div class="px-4 py-2 bg-surface-50 border-t border-surface-100 text-xs text-gray-500">
        播放时会优先下载视频所需分片，拖动进度条到未下载区域可能需要等待缓冲；若格式浏览器不支持（如 mkv / avi），可任务完成后用「浏览器下载」再本地播放。
      </div>
    </section>

    <!-- ==================== 下载任务列表 ==================== -->
    <section class="tool-card overflow-hidden">
      <div class="tool-card-header">
        <div class="flex items-center gap-2">
          <h2 class="tool-section-title">下载任务与历史</h2>
          <span class="text-[11px] text-gray-400">{{ tasks.length }} 条记录 · 进行中 {{ activeCount }} 个（磁力 + 下载链接）</span>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" class="tool-btn-ghost" :disabled="loading" @click="refreshTasks(false)">刷新</button>
        </div>
      </div>

      <div v-if="loadError" class="m-4 tool-alert-error">✗ {{ loadError }}</div>
      <div v-else-if="loading && !tasks.length" class="py-14 text-center text-sm text-gray-400">正在加载下载任务…</div>
      <div v-else-if="!tasks.length" class="py-14 text-center text-gray-400">
        <div class="text-3xl mb-2">📥</div>
        <p class="text-sm">暂无下载任务</p>
        <p class="text-xs mt-1">粘贴磁力链接或 http(s) 下载链接，系统会自动识别并开始下载</p>
      </div>

      <div v-else class="divide-y divide-surface-100">
        <template v-for="(task, taskIndex) in tasks" :key="task.id">
        <article v-if="task.kind === 'url'" class="p-4 md:p-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center justify-center min-w-[30px] h-6 px-1.5 rounded-lg bg-surface-100 text-xs font-semibold text-gray-500">#{{ taskIndex + 1 }}</span>
                <span class="tool-chip">⬇️ 下载链接</span>
                <span class="inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium" :class="statusMeta(task).cls">
                  {{ statusMeta(task).label }}
                </span>
                <h3 class="font-medium text-surface-900 truncate max-w-full">{{ taskTitle(task) }}</h3>
              </div>
              <div class="mt-1.5 text-xs text-gray-500 space-y-0.5">
                <div class="font-mono break-all" :title="task.url">{{ task.url }}</div>
                <div>大小 {{ formatSize(task.size) }}<template v-if="task.mode"> · {{ task.mode.startsWith('multi-') ? `服务器 ${task.mode.slice(6)} 路并发中转` : '服务器单流中转' }}</template> · 创建于 {{ formatTime(task.createdAt) }}<template v-if="task.updatedAt && task.updatedAt !== task.createdAt"> · 更新于 {{ formatTime(task.updatedAt) }}</template></div>
                <div v-if="task.status === 'ready'" class="text-amber-600">服务器已解析，点击「重新下载」即刻由浏览器原生下载并同步服务器中转。</div>
                <div v-if="task.error" class="text-red-500 break-words">✗ {{ task.error }}</div>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" class="tool-btn-sm-primary" :disabled="busyIds.has(task.id)" @click="retryUrlTask(task)">
                {{ busyIds.has(task.id) ? '解析中…' : '⬇ 立即下载 / 重新下载' }}
              </button>
              <button type="button" class="tool-btn-sm" @click="copyText(task.url)">🔗 复制链接</button>
              <button type="button" class="tool-btn-sm-danger" :disabled="busyIds.has(task.id)" @click="removeTask(task)">删除</button>
            </div>
          </div>
        </article>
        <article v-else class="p-4 md:p-5">
          <!-- 任务头部 -->
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="inline-flex items-center justify-center min-w-[30px] h-6 px-1.5 rounded-lg bg-surface-100 text-xs font-semibold text-gray-500"
                  title="任务编号"
                >#{{ taskIndex + 1 }}</span>
                <span class="inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium" :class="statusMeta(task).cls">
                  <span v-if="isActive(task)" class="inline-block w-1.5 h-1.5 rounded-full bg-current mr-1 animate-pulse"></span>
                  {{ statusMeta(task).label }}
                </span>
                <h3 class="font-medium text-surface-900 truncate max-w-full">{{ taskTitle(task) }}</h3>
              </div>
              <div class="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                <span class="font-mono" :title="task.infoHash">特征码 {{ shortHash(task.infoHash) }}</span>
                <span>创建于 {{ formatTime(task.createdAt) }}</span>
                <span v-if="task.status === 'downloading'">
                  速度 {{ formatSpeed(task.downloadSpeed) }} · 节点 {{ task.peers }} 个<template v-if="Number(task.discoveredPeers) > 0">（候选 {{ task.discoveredPeers }} 个）</template>
                </span>
                <span v-if="task.finishedAt && (task.status === 'done' || task.status === 'error')">
                  {{ task.status === 'done' ? '完成于' : '失败于' }} {{ formatTime(task.finishedAt) }}
                </span>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button
                v-if="isActive(task)"
                type="button"
                class="tool-btn-sm"
                :disabled="busyIds.has(task.id)"
                @click="pauseTask(task)"
              >
                暂停
              </button>
              <button
                v-if="task.status === 'paused'"
                type="button"
                class="tool-btn-sm-primary"
                :disabled="busyIds.has(task.id)"
                @click="resumeTask(task)"
              >
                {{ busyIds.has(task.id) ? '处理中…' : '继续' }}
              </button>
              <button
                v-if="task.status === 'error' || task.status === 'interrupted'"
                type="button"
                class="tool-btn-sm-primary"
                :disabled="busyIds.has(task.id)"
                @click="resumeTask(task)"
              >
                {{ busyIds.has(task.id) ? '处理中…' : '重试' }}
              </button>
              <button
                type="button"
                class="tool-btn-sm-danger"
                :disabled="busyIds.has(task.id)"
                @click="removeTask(task)"
              >
                删除
              </button>
            </div>
          </div>

          <!-- 失败 / 中断 / 暂停 状态提示 -->
          <div v-if="task.status === 'error'" class="mt-3 tool-alert-error">
            ✗ {{ task.error || '下载失败，请稍后重试' }}
          </div>
          <div v-else-if="task.status === 'interrupted'" class="mt-3 tool-alert-warn">
            ⚠ {{ task.error || '任务已中断，可点击「重试」继续下载' }}
          </div>
          <div v-else-if="task.status === 'paused'" class="mt-3 tool-alert-info">
            任务已暂停，点击「继续」恢复下载；已下载的分片会保留。
          </div>

          <!-- 进度条 / 元数据加载 -->
          <div v-if="showProgress(task)" class="mt-3">
            <div class="flex items-center justify-between text-xs text-gray-500 mb-1">
              <span>{{ formatSize(task.downloaded) }} / {{ formatSize(task.totalLength) }}</span>
              <span class="font-medium" :class="task.status === 'done' ? 'text-green-600' : 'text-primary-600'">
                {{ percent(task.progress) }}%
              </span>
            </div>
            <div class="h-2 rounded-full bg-surface-100 overflow-hidden">
              <div
                class="h-full rounded-full transition-all duration-300"
                :class="task.status === 'done' ? 'bg-green-500' : task.status === 'error' ? 'bg-red-400' : 'bg-primary-600'"
                :style="{ width: percent(task.progress) + '%' }"
              ></div>
            </div>
            <div
              v-if="task.status === 'downloading' && Number(task.progress) <= 0"
              class="mt-1.5 text-xs text-amber-600"
            >
              {{ task.peers > 0
                ? '已发现节点，等待开始传输数据，下载进度暂时为 0；请稍候…'
                : Number(task.discoveredPeers) > 0
                  ? `已发现 ${task.discoveredPeers} 个候选节点，正在尝试连接；若长时间无法连接，可能节点已离线或当前网络无法直连。`
                  : '暂未连接到可用节点，正在通过 Tracker / DHT 持续搜索；若长时间无进度，可能该资源在公共 BT 网络已无做种节点（部分客户端能下载通常因其云端已缓存该资源）。' }}
            </div>
          </div>
          <div v-else-if="task.status === 'metadata'" class="mt-3 flex items-center gap-2 text-xs text-gray-500">
            <span class="inline-block w-3.5 h-3.5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin"></span>
            正在获取种子元数据，若长时间无可用节点会自动判定失败…
          </div>

          <!-- 文件列表（可展开 / 收起） -->
          <div v-if="task.files && task.files.length" class="mt-4 border-t border-surface-100 pt-3">
            <button
              type="button"
              class="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-600 hover:text-surface-900 transition-colors select-none"
              :aria-expanded="isFilesExpanded(task.id)"
              :aria-controls="`task-files-${task.id}`"
              @click="toggleFiles(task.id)"
            >
              <svg
                class="w-3 h-3 shrink-0 transition-transform duration-200"
                :class="isFilesExpanded(task.id) ? 'rotate-90' : ''"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
              >
                <path d="M4.5 2.5L8 6l-3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>文件列表（{{ task.files.length }} 个）</span>
              <span class="text-gray-400 font-normal">共 {{ formatSize(task.totalLength) }}</span>
              <span class="text-[11px] text-gray-400 font-normal">{{ isFilesExpanded(task.id) ? '收起' : '展开' }}</span>
            </button>
            <div v-show="isFilesExpanded(task.id)" :id="`task-files-${task.id}`" class="mt-2 space-y-1.5">
              <div
                v-for="file in task.files"
                :key="file.index"
                class="flex flex-wrap items-center gap-2 px-2.5 py-2 rounded-xl bg-surface-50/70"
              >
                <span class="text-base shrink-0">{{ file.isVideo ? '🎬' : file.isAudio ? '🎵' : '📄' }}</span>
                <div class="min-w-0 flex-1">
                  <div class="text-sm text-surface-900 truncate" :title="file.name">{{ file.name }}</div>
                  <div class="text-[11px] text-gray-400">
                    {{ formatSize(file.length) }}
                    <span v-if="task.status === 'downloading' && file.progress < 1">
                      · 已下载 {{ percent(file.progress) }}%
                    </span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <template v-if="file.isVideo || file.isAudio">
                    <button
                      v-if="canAccessFile(task, file)"
                      type="button"
                      class="tool-btn-sm-primary"
                      @click="openPlayer(task, file)"
                    >
                      ▶ 播放
                    </button>
                    <button
                      v-else
                      type="button"
                      class="tool-btn-sm opacity-50 cursor-not-allowed"
                      disabled
                      title="元数据解析完成且任务正在下载 / 已完成时才可播放"
                    >
                      ▶ 播放
                    </button>
                  </template>
                  <button
                    v-if="canAccessFile(task, file)"
                    type="button"
                    class="tool-btn-sm"
                    title="通过浏览器直接下载该文件（服务端以附件流式返回）"
                    @click="browserDownloadFile(task, file)"
                  >
                    ⬇ 浏览器下载
                  </button>
                  <button
                    v-else
                    type="button"
                    class="tool-btn-sm opacity-50 cursor-not-allowed"
                    disabled
                    title="任务正在下载或已完成时才可下载"
                  >
                    ⬇ 浏览器下载
                  </button>
                  <button
                    v-if="canAccessFile(task, file)"
                    type="button"
                    class="tool-btn-sm"
                    title="复制可直接在浏览器打开的下载直链"
                    @click="copyStreamUrl(task, file)"
                  >
                    🔗 直链
                  </button>
                </div>
              </div>
            </div>
          </div>
        </article>
        </template>
      </div>
    </section>

    <!-- ==================== 下载历史弹窗 ==================== -->
    <Teleport to="body">
      <div
        v-if="historyOpen"
        class="magnet-history-overlay fixed inset-0 z-[2000] flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="下载历史"
        @click.self="historyOpen = false"
      >
        <div class="absolute inset-0 bg-black/50" @click="historyOpen = false"></div>
        <div class="magnet-history-panel relative bg-white rounded-2xl shadow-xl w-full max-w-4xl flex flex-col overflow-hidden">
          <div class="magnet-history-head flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-4 border-b border-surface-100">
            <div class="min-w-0">
              <h2 class="font-semibold text-surface-900">下载历史</h2>
              <p class="text-xs text-gray-500 mt-0.5">历史记录保存在服务端，共 {{ tasks.length }} 条（最多保留 100 条）</p>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                class="tool-btn-sm-danger"
                :disabled="historyBusy || !hasInactive"
                @click="clearHistory"
              >
                {{ historyBusy ? '清理中…' : '清空历史记录' }}
              </button>
              <button type="button" class="tool-btn-sm" @click="historyOpen = false">关闭</button>
            </div>
          </div>

          <div class="magnet-history-list flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
            <div v-if="!tasks.length" class="py-12 text-center text-sm text-gray-400">暂无下载历史</div>
            <div v-else class="space-y-2">
              <div
                v-for="(task, taskIndex) in tasks"
                :key="`history-${task.id}`"
                class="magnet-history-item flex flex-wrap items-start justify-between gap-2 sm:gap-3 p-3 rounded-xl border border-surface-200"
              >
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span class="inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded-md bg-surface-100 text-[11px] font-semibold text-gray-500">#{{ taskIndex + 1 }}</span>
                    <span class="px-2 py-0.5 rounded-full border text-[11px] font-medium shrink-0" :class="statusMeta(task).cls">
                      {{ statusMeta(task).label }}
                    </span>
                    <span class="magnet-history-title text-sm font-medium text-surface-900 break-words min-w-0">{{ taskTitle(task) }}</span>
                  </div>
                  <div class="mt-1 text-[11px] text-gray-500 space-y-0.5">
                    <div v-if="task.kind === 'url'" class="font-mono break-all" :title="task.url">
                      ⬇️ {{ task.url }} · {{ formatSize(task.size) }}
                    </div>
                    <div v-else class="font-mono break-all" :title="task.infoHash">
                      🧲 {{ task.infoHash }} · {{ formatSize(task.totalLength || task.downloaded) }} · {{ percent(task.progress) }}%
                    </div>
                    <div class="break-words">
                      创建：{{ formatTime(task.createdAt) }}
                      <span v-if="task.finishedAt"> · 结束：{{ formatTime(task.finishedAt) }}</span>
                    </div>
                    <div v-if="task.error" class="text-red-500 break-words">{{ task.error }}</div>
                  </div>
                </div>
                <div class="magnet-history-actions flex items-center gap-2 flex-wrap shrink-0">
                  <template v-if="task.kind === 'url'">
                    <button type="button" class="tool-btn-sm-primary" @click="retryUrlTask(task)">⬇ 下载</button>
                    <button type="button" class="tool-btn-sm" @click="copyText(task.url)">复制链接</button>
                  </template>
                  <template v-else>
                    <button v-if="isActive(task)" type="button" class="tool-btn-sm" @click="pauseTask(task)">暂停</button>
                    <button
                      v-if="task.status === 'paused' || task.status === 'error' || task.status === 'interrupted'"
                      type="button"
                      class="tool-btn-sm-primary"
                      @click="resumeTask(task)"
                    >
                      {{ task.status === 'paused' ? '继续' : '重试' }}
                    </button>
                  </template>
                  <button type="button" class="tool-btn-sm-danger" @click="removeTask(task)">删除</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import * as magnetApi from '../../api/magnetTool'
import proxyDownloadApi, { triggerProxyDownload } from '../../api/proxyDownload'
import { copyText } from '../../utils/clipboard'
import { detectInputKind, extractDownloadLink, parseExtraHeaders, INPUT_HINTS } from '../../utils/downloadInput'

const showToast = inject('showToast', null)
const toast = (message, type = 'info') => {
  if (typeof showToast === 'function') showToast(message, type)
}

const route = useRoute()

/** 产品指定示例（40 位十六进制特征码） */
// 示例使用公开无版权动画短片 Sintel（WebTorrent 官方示例资源，Tracker / DHT 节点活跃）
const EXAMPLES = ['magnet:?xt=urn:btih:08ADA5A7A6183AAE1E09D831DF6748D566095A10&dn=Sintel']
const URL_EXAMPLE = 'https://github.com/ZhouShengEn/ai-cast-hub/actions/runs/52748913620/artifacts/18240642225'
const MAGNET_IN_TEXT_RE = /magnet:\?[^\s"'<>]+/i
const URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>]+/i
const POLL_INTERVAL_MS = 2000

const STATUS_META = {
  metadata: { label: '获取元数据中', cls: 'bg-blue-50 text-blue-600 border-blue-200' },
  downloading: { label: '下载中', cls: 'bg-blue-50 text-blue-600 border-blue-200' },
  done: { label: '已完成', cls: 'bg-green-50 text-green-600 border-green-200' },
  paused: { label: '已暂停', cls: 'bg-gray-100 text-gray-500 border-gray-200' },
  error: { label: '下载失败', cls: 'bg-red-50 text-red-600 border-red-200' },
  interrupted: { label: '已中断', cls: 'bg-amber-50 text-amber-600 border-amber-200' },
  ready: { label: '待下载', cls: 'bg-blue-50 text-blue-600 border-blue-200' },
}


// ============================================================
// 状态
// ============================================================
const linkInput = ref('')
const showHeaders = ref(false)
const extraHeadersText = ref('')
const inputKind = computed(() => detectInputKind(linkInput.value))
const inputHint = computed(() => INPUT_HINTS[inputKind.value] || INPUT_HINTS.empty)
const formError = ref('')
const submitting = ref(false)
const tasks = ref([])
const loading = ref(false)
const loadError = ref('')
const busyIds = reactive(new Set())
/** 已展开文件列表的任务 id（默认收起，点击「文件列表」展开 / 收起） */
const expandedTaskIds = reactive(new Set())
function isFilesExpanded(taskId) {
  return expandedTaskIds.has(taskId)
}
function toggleFiles(taskId) {
  if (expandedTaskIds.has(taskId)) expandedTaskIds.delete(taskId)
  else expandedTaskIds.add(taskId)
}
const historyOpen = ref(false)
const historyBusy = ref(false)
const autoDownload = ref(true)

const playing = reactive({
  taskId: null,
  fileIndex: null,
  name: '',
  error: '',
})

const lastAutoStarted = ref('')
let autoTimer = null
let pollTimer = null
let refreshInFlight = false
let mounted = true

/** 记录任务上一次状态，用于识别「刚下载完成」并自动触发浏览器下载 */
const prevStatuses = new Map()
/** 本次会话已自动触发过浏览器下载的任务 */
const autoTriggered = new Set()

// ============================================================
// 链接校验 / 识别
// ============================================================

/** 与后端保持一致的本地校验，提前给出明确错误提示 */
function validateMagnetLocal(value) {
  const text = String(value ?? '').trim()
  if (!text) return '请输入磁力链接'
  if (!/^magnet:\?/i.test(text)) return '无效的磁力链接：链接必须以 magnet:? 开头'
  const match = /[?&]xt=urn:btih:([0-9a-zA-Z]+)/i.exec(text)
  if (!match) return '无效的磁力链接：缺少 xt=urn:btih 特征码'
  const hash = match[1]
  const isHex40 = /^[0-9a-fA-F]{40}$/.test(hash)
  const isBase32 = /^[a-zA-Z2-7]{32}$/.test(hash)
  if (!isHex40 && !isBase32) {
    return '无效的磁力链接：特征码需为 40 位十六进制或 32 位 Base32'
  }
  return ''
}

function extractMagnet(text) {
  const match = String(text ?? '').match(MAGNET_IN_TEXT_RE)
  return match ? match[0] : ''
}

// ============================================================
// 浏览器下载（核心：所有下载都经由浏览器触发 / 保存）
// ============================================================

/** 触发浏览器保存文件（隐藏 <a download> 点击；服务端以 Content-Disposition: attachment 返回） */
function triggerAnchorDownload(url, filename) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename || ''
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

/** 探测请求超时（毫秒）：下载中但无数据的文件流会等待分片，必须限制等待时间 */
const PROBE_TIMEOUT_MS = 6000

/** 预先探测流地址是否可用，返回可读错误信息（避免浏览器直接打开一段 JSON 错误页） */
async function probeStream(url) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (res.status === 200 || res.status === 206) return { ok: true }
    let message = `文件暂时不可下载（HTTP ${res.status}）`
    try {
      const data = await res.json()
      if (data && data.message) message = data.message
    } catch (_) {}
    return { ok: false, message }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, message: '等待文件数据超时：当前可能暂无可用节点或数据尚未就绪，请稍后重试' }
    }
    return { ok: false, message: '无法连接服务，请检查网络或服务状态后重试' }
  } finally {
    window.clearTimeout(timer)
  }
}

/** 用浏览器下载某个任务的某个文件 */
async function browserDownloadFile(task, file) {
  if (!task || !file) return
  if (!canAccessFile(task, file)) {
    toast?.('文件尚未下载完成或任务未在下载中，暂时无法下载', 'error')
    return
  }
  // 下载中但该文件还没有任何数据（进度 0%）：已发现节点时允许直接走流式下载（服务端按需拉取分片）；
  // 完全没有节点时服务端无数据可流出，提前提示避免探测请求长时间悬挂
  if (task.status === 'downloading' && Number(file.progress) <= 0 && !(Number(task.peers) > 0)) {
    toast?.('暂未连接到可用节点，文件还没有数据（进度 0%），暂时无法下载；请稍候重试', 'error')
    return
  }
  const url = magnetApi.getMagnetStreamUrl(task.id, file.index, true)
  const probe = await probeStream(url)
  if (!probe.ok) {
    toast?.(probe.message, 'error')
    return
  }
  triggerAnchorDownload(url, file.name)
  toast?.(`已触发浏览器下载：${file.name}`, 'success')
}

async function copyStreamUrl(task, file) {
  if (!task || !file) return
  let url = magnetApi.getMagnetStreamUrl(task.id, file.index, true)
  try {
    url = new URL(url, window.location.origin).href
  } catch (_) {}
  try {
    await copyText(url)
    toast?.('下载直链已复制，可直接粘贴到浏览器地址栏', 'success')
  } catch (err) {
    toast?.(err.message || '复制直链失败', 'error')
  }
}

/** 任务刚变为「已完成」时自动触发浏览器下载（需开启开关，单个任务只触发一次） */
function handleAutoDownload() {
  for (const task of tasks.value) {
    const prev = prevStatuses.get(task.id)
    const justFinished = prev && prev !== 'done' && task.status === 'done'
    prevStatuses.set(task.id, task.status)
    if (!justFinished || !autoDownload.value || autoTriggered.has(task.id)) continue
    autoTriggered.add(task.id)
    const files = task.files || []
    if (!files.length) continue
    const targets = files.slice(0, 5)
    toast?.(
      files.length > 1
        ? `下载完成：${taskTitle(task)}（共 ${files.length} 个文件，自动触发前 ${targets.length} 个）`
        : `下载完成：${taskTitle(task)}，已自动触发浏览器下载`,
      'success'
    )
    targets.forEach((file, index) => {
      window.setTimeout(() => {
        triggerAnchorDownload(magnetApi.getMagnetStreamUrl(task.id, file.index, true), file.name)
      }, 400 * index)
    })
  }
}

// ============================================================
// 任务列表刷新 / 轮询
// ============================================================
async function refreshTasks(silent = true) {
  if (!mounted) return
  if (silent && refreshInFlight) return
  refreshInFlight = true
  if (!silent) loading.value = true
  try {
    const [res, urlHistory] = await Promise.all([
      magnetApi.listMagnetTasks(),
      proxyDownloadApi.listHistory().catch(() => ({ list: [] })),
    ])
    if (!mounted) return
    const magnetTasks = (Array.isArray(res?.list) ? res.list : []).map((item) => ({ ...item, kind: 'magnet' }))
    const urlTasks = (Array.isArray(urlHistory?.list) ? urlHistory.list : []).map((item) => ({ ...item, kind: 'url' }))
    tasks.value = [...magnetTasks, ...urlTasks].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    loadError.value = ''
    syncPlayingState()
    handleAutoDownload()
    syncPolling()
  } catch (err) {
    if (!mounted) return
    loadError.value = err?.message || '获取下载任务失败，请检查服务是否正常'
  } finally {
    refreshInFlight = false
    if (mounted) loading.value = false
  }
}

function syncPlayingState() {
  if (!playing.taskId) return
  const task = tasks.value.find((item) => item.id === playing.taskId)
  if (!task) {
    closePlayer()
    return
  }
  const file = (task.files || []).find((item) => item.index === playing.fileIndex)
  if (!file) return
  if (Number(file.progress) < 1 && !['downloading', 'done'].includes(task.status)) {
    if (task.status === 'paused') {
      playing.error = '任务已暂停，继续下载后可恢复播放'
    } else if (task.status === 'metadata') {
      playing.error = '种子元数据尚未解析完成，请稍候再播放'
    } else {
      playing.error = task.error || '任务当前未在下载中，暂时无法播放'
    }
  } else if (playing.error && ['downloading', 'done'].includes(task.status)) {
    playing.error = ''
  }
}

function startPolling() {
  if (pollTimer) return
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return
    refreshTasks(true)
  }, POLL_INTERVAL_MS)
}

/** 仅当存在进行中任务时轮询；全部结束/中断后停止，避免空转请求 */
function syncPolling() {
  if (!mounted) return
  const hasActive = tasks.value.some((task) => isActive(task))
  if (hasActive) startPolling()
  else stopPolling()
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

// ============================================================
// 创建任务（自动识别 / 手动点击 / URL 参数）
// ============================================================
async function startDownload(rawMagnet) {
  let magnet = String(rawMagnet ?? '').trim()
  if (magnet && !/^magnet:\?/i.test(magnet)) {
    const extracted = extractMagnet(magnet)
    if (extracted) magnet = extracted
  }
  const localError = validateMagnetLocal(magnet)
  if (localError) {
    formError.value = localError
    lastAutoStarted.value = ''
    toast?.(localError, 'error')
    return
  }
  if (submitting.value) {
    // 正在创建上一个任务：放开自动触发标记，避免本次链接被吞掉
    lastAutoStarted.value = ''
    return
  }

  submitting.value = true
  formError.value = ''
  try {
    const res = await magnetApi.createMagnetTask(magnet)
    if (res?.shared) {
      const status = res?.task?.status
      if (status === 'done') toast?.('服务器上已有该文件，已直接加入你的历史记录（无需重复下载）', 'info')
      else if (status === 'metadata' || status === 'downloading') toast?.('该文件正在下载中，已加入你的历史记录，与其它下载共用进度', 'info')
      else toast?.('已加入你的历史记录，接着下载服务器上未完成的部分', 'info')
    } else if (res?.reused) {
      const status = res?.task?.status
      if (status === 'done') toast?.('该磁力链接已下载完成，已更新历史记录时间', 'info')
      else if (status === 'metadata' || status === 'downloading') toast?.('该磁力链接已在下载中，已更新历史记录时间', 'info')
      else toast?.('已重新开始下载并更新历史记录时间', 'info')
    } else {
      toast?.('已识别磁力链接，开始解析种子并下载', 'success')
    }
    if (linkInput.value.trim() === magnet) linkInput.value = ''
    lastAutoStarted.value = ''
    await refreshTasks(true)
  } catch (err) {
    const message = err?.message || '创建下载任务失败，请稍后重试'
    formError.value = message
    // 允许失败后再次对同一链接触发自动下载
    lastAutoStarted.value = ''
    toast?.(message, 'error')
  } finally {
    submitting.value = false
  }
}

/** 下载链接：服务器探测 + 同步签发凭证并立刻触发浏览器原生下载 */
async function startUrlDownload(rawUrl, { silent = false } = {}) {
  const url = extractDownloadLink(rawUrl)
  if (!/^https?:\/\//i.test(url)) {
    formError.value = '请输入有效的 http:// 或 https:// 下载链接'
    return
  }
  if (submitting.value) return
  submitting.value = true
  formError.value = ''
  try {
    const meta = await proxyDownloadApi.probe(url, parseExtraHeaders(extraHeadersText.value))
    if (!meta?.downloadUrl) {
      formError.value = meta?.warning || '目标地址不是可直接下载的文件链接'
      toast?.(formError.value, 'error')
      return
    }
    // 服务器已建立中转通道；同一时刻由客户端浏览器立刻发起原生下载
    triggerProxyDownload(meta.downloadUrl, meta.fileName)
    toast?.(`已触发浏览器下载：${meta.fileName}（服务器同步中转中）`, 'success')
    await refreshTasks(true)
  } catch (err) {
    const message = err?.response?.data?.message || err?.message || '下载链接解析失败'
    formError.value = message
    if (!silent) toast?.(message, 'error')
  } finally {
    submitting.value = false
  }
}

async function retryUrlTask(task) {
  if (!task?.url) return
  busyIds.add(task.id)
  try {
    await startUrlDownload(task.url)
  } finally {
    busyIds.delete(task.id)
  }
}

function handleManualStart() {
  const raw = linkInput.value
  const kind = detectInputKind(raw)
  if (kind === 'magnet') return startDownload(extractDownloadLink(raw))
  if (kind === 'url') return startUrlDownload(extractDownloadLink(raw))
  formError.value = '请输入有效的磁力链接（magnet:）或下载链接（http/https）'
}

function startExample(index = 0) {
  const magnet = EXAMPLES[index]
  linkInput.value = magnet
  formError.value = ''
  lastAutoStarted.value = magnet
  startDownload(magnet)
}

function fillExample() {
  linkInput.value = EXAMPLES[0]
  formError.value = ''
  lastAutoStarted.value = ''
  toast?.('已填入示例磁力链接，正在自动开始下载…', 'info')
}

function fillUrlExample() {
  linkInput.value = URL_EXAMPLE
  formError.value = ''
  lastAutoStarted.value = ''
  toast?.('已填入下载链接示例，点击「解析并下载」即可中转', 'info')
}

/** 粘贴时：磁力链接自动开始；下载链接仅自动识别并提示，便于先填写登录 Cookie */
function onPaste(event) {
  const clipboard = event.clipboardData || window.clipboardData
  const text = clipboard?.getData('text') || ''
  const link = extractDownloadLink(text)
  const kind = detectInputKind(link)
  if (kind !== 'magnet' && kind !== 'url') return
  event.preventDefault()
  linkInput.value = link
  formError.value = ''
  if (kind !== 'magnet') {
    toast?.('已识别为下载链接，点击「解析并下载」开始', 'info')
    return
  }
  const localError = validateMagnetLocal(link)
  if (localError) {
    formError.value = localError
    toast?.(localError, 'error')
    return
  }
  lastAutoStarted.value = link
  startDownload(link)
}

// 输入框键入完整磁力链接后自动触发（防抖；下载链接由用户点击触发，避免误下）
watch(linkInput, (value) => {
  formError.value = ''
  const text = String(value ?? '').trim()
  if (!text) {
    lastAutoStarted.value = ''
    return
  }
  const magnet = detectInputKind(text) === 'magnet' ? extractMagnet(text) : null
  if (!magnet) return
  if (autoTimer) clearTimeout(autoTimer)
  autoTimer = setTimeout(() => {
    if (!mounted) return
    if (magnet === lastAutoStarted.value) return
    if (validateMagnetLocal(magnet)) return
    lastAutoStarted.value = magnet
    startDownload(magnet)
  }, 700)
})

// ============================================================
// 任务操作
// ============================================================
async function withBusy(id, fn) {
  if (busyIds.has(id)) return
  busyIds.add(id)
  try {
    await fn()
  } catch (err) {
    const message = err?.message || '操作失败，请稍后重试'
    toast?.(message, 'error')
    await refreshTasks(true)
  } finally {
    busyIds.delete(id)
  }
}

async function pauseTask(task) {
  await withBusy(task.id, async () => {
    await magnetApi.pauseMagnetTask(task.id)
    toast?.('任务已暂停', 'info')
    if (playing.taskId === task.id) syncPlayingStateAfterPause(task.id)
    await refreshTasks(true)
  })
}

function syncPlayingStateAfterPause(taskId) {
  if (playing.taskId !== taskId) return
  const task = tasks.value.find((item) => item.id === taskId)
  const file = task?.files?.find((item) => item.index === playing.fileIndex)
  if (!file || Number(file.progress) < 1) playing.error = '任务已暂停，继续下载后可恢复播放'
}

async function resumeTask(task) {
  await withBusy(task.id, async () => {
    await magnetApi.resumeMagnetTask(task.id)
    toast?.('已重新开始下载', 'info')
    if (playing.taskId === task.id) playing.error = ''
    await refreshTasks(true)
  })
}

async function removeTask(task) {
  if (task.kind === 'url') {
    await withBusy(task.id, async () => {
      await proxyDownloadApi.deleteHistory(task.id)
      toast?.('下载记录已删除', 'success')
      await refreshTasks(true)
    })
    return
  }
  const name = task.name || shortHash(task.infoHash)
  const confirmed = window.confirm(`确定删除任务「${name}」吗？\n已下载的文件和这条历史记录会一并删除。`)
  if (!confirmed) return
  await withBusy(task.id, async () => {
    await magnetApi.deleteMagnetTask(task.id)
    if (playing.taskId === task.id) closePlayer()
    prevStatuses.delete(task.id)
    autoTriggered.delete(task.id)
    expandedTaskIds.delete(task.id)
    toast?.('任务已删除', 'success')
    await refreshTasks(true)
  })
}

async function clearHistory() {
  const confirmed = window.confirm('确定清空所有非进行中的下载历史吗？\n磁力对应的已下载文件也会一并删除，正在下载的任务不受影响。')
  if (!confirmed) return
  historyBusy.value = true
  try {
    const [res] = await Promise.all([
      magnetApi.clearMagnetHistory(),
      proxyDownloadApi.clearHistory().catch(() => null),
    ])
    if (playing.taskId && !tasks.value.some((t) => t.id === playing.taskId && isActive(t))) closePlayer()
    toast?.(res?.removed ? `已清理 ${res.removed} 条磁力历史及下载链接历史` : '已清空下载历史', 'success')
    await refreshTasks(true)
  } catch (err) {
    toast?.(err?.message || '清空历史失败', 'error')
  } finally {
    historyBusy.value = false
  }
}

// ============================================================
// 播放器
// ============================================================
const playingTask = computed(() => tasks.value.find((task) => task.id === playing.taskId) || null)
const playingFile = computed(
  () => (playingTask.value?.files || []).find((file) => file.index === playing.fileIndex) || null
)
const streamUrl = computed(() =>
  playing.taskId && playing.fileIndex !== null
    ? magnetApi.getMagnetStreamUrl(playing.taskId, playing.fileIndex)
    : ''
)

function canAccessFile(task, file) {
  if (!task || !file) return false
  if (task.status === 'downloading' || task.status === 'done') return true
  return Number(file.progress) >= 1
}

function openPlayer(task, file) {
  if (!canAccessFile(task, file)) {
    toast?.('文件尚未下载完成或任务未在下载中，暂时无法播放', 'error')
    return
  }
  playing.taskId = task.id
  playing.fileIndex = file.index
  playing.name = file.name
  playing.error = task.status === 'metadata' ? '种子元数据尚未解析完成，请稍候再播放' : ''
}

function closePlayer() {
  playing.taskId = null
  playing.fileIndex = null
  playing.name = ''
  playing.error = ''
}

function onPlayerError() {
  playing.error = '播放失败：文件格式不受支持，或所需数据尚未下载完成；可稍后重试，或下载完成后用本地播放器打开'
}

// ============================================================
// 展示辅助
// ============================================================
const activeCount = computed(() => tasks.value.filter((task) => isActive(task)).length)
const hasInactive = computed(() => tasks.value.some((task) => !isActive(task)))

function isActive(task) {
  return task.status === 'metadata' || task.status === 'downloading'
}

function statusMeta(task) {
  return STATUS_META[task.status] || { label: task.status || '未知状态', cls: 'bg-gray-100 text-gray-500 border-gray-200' }
}

function taskTitle(task) {
  if (task.kind === 'url') return task.fileName || task.url || '下载链接'
  if (task.name) return task.name
  if (task.status === 'error' && !task.totalLength) {
    return `未获取到种子信息（${shortHash(task.infoHash)}）`
  }
  return `等待解析名称（${shortHash(task.infoHash)}）`
}

function showProgress(task) {
  if (task.status === 'metadata') return false
  return task.totalLength > 0 || task.progress > 0 || task.status === 'done'
}

function shortHash(hash) {
  const value = String(hash || '')
  if (value.length <= 16) return value
  return `${value.slice(0, 10)}…${value.slice(-4)}`
}

function percent(progress) {
  const value = Number(progress) || 0
  return Math.max(0, Math.min(100, Math.floor(value * 100)))
}

function formatSize(bytes) {
  const value = Number(bytes) || 0
  if (value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index++
  }
  return `${index === 0 ? Math.round(size) : size.toFixed(size >= 100 ? 0 : 1)} ${units[index]}`
}

function formatSpeed(bytesPerSecond) {
  return `${formatSize(bytesPerSecond)}/s`
}

function formatTime(timestamp) {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n, len = 2) => String(n).padStart(len, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

// ============================================================
// 生命周期
// ============================================================
onMounted(() => {
  mounted = true
  // 支持通过 ?magnet= / ?url= 直接访问本页自动开始下载
  const queryLink = String(route.query.magnet ?? route.query.url ?? '').trim()
  if (queryLink) {
    const extracted = extractDownloadLink(queryLink)
    linkInput.value = extracted
    if (detectInputKind(extracted) === 'magnet') {
      lastAutoStarted.value = extracted
      startDownload(extracted)
    } else if (detectInputKind(extracted) === 'url') {
      startUrlDownload(extracted)
    }
  }
  refreshTasks(false)
})

onUnmounted(() => {
  mounted = false
  stopPolling()
  if (autoTimer) clearTimeout(autoTimer)
})
</script>

<style scoped src="./tools-ui.css"></style>

<style scoped>
/* 下载历史弹窗：固定视口居中、独立列表滚动、安全区适配、移动端条目纵向排布 */
.magnet-history-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100dvh;
  max-height: 100dvh;
  padding: max(12px, env(safe-area-inset-top, 0px)) 12px max(12px, env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
}
.magnet-history-panel {
  position: relative;
  z-index: 1;
  max-height: min(82dvh, calc(100dvh - 24px));
  background-color: var(--panel, #ffffff) !important;
  color: var(--text, #0f172a);
  border: 1px solid var(--line-strong, rgba(148, 163, 184, 0.35));
  box-shadow: 0 24px 60px rgba(2, 6, 23, 0.45);
}
.magnet-history-head {
  flex: 0 0 auto;
  min-height: 0;
  background-color: var(--panel, #ffffff);
}
.magnet-history-list {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  scrollbar-color: var(--line-strong, #cbd5e1) transparent;
}
.magnet-history-list::-webkit-scrollbar { width: 6px; }
.magnet-history-list::-webkit-scrollbar-thumb {
  background: var(--line-strong, #cbd5e1);
  border-radius: 3px;
}
.magnet-history-item {
  background-color: var(--panel, #ffffff);
  border-color: var(--line-strong, #e2e8f0);
}
.magnet-history-title { line-height: 1.35; }

@media (max-width: 640px) {
  .magnet-history-overlay {
    padding-left: 10px;
    padding-right: 10px;
  }
  .magnet-history-panel {
    width: 100%;
    max-height: calc(100dvh - max(24px, env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px) + 16px));
    border-radius: 16px;
  }
  .magnet-history-head {
    padding: 12px 14px;
  }
  .magnet-history-head > div:last-child {
    width: 100%;
  }
  .magnet-history-head .tool-btn-sm,
  .magnet-history-head .tool-btn-sm-danger {
    flex: 1 1 0;
    min-height: 38px;
  }
  .magnet-history-item {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 12px;
  }
  .magnet-history-actions {
    width: 100%;
    justify-content: flex-end;
    padding-top: 8px;
    border-top: 1px solid var(--line, rgba(148, 163, 184, 0.22));
  }
  .magnet-history-actions .tool-btn-sm,
  .magnet-history-actions .tool-btn-sm-primary,
  .magnet-history-actions .tool-btn-sm-danger {
    min-height: 38px;
    padding-left: 14px;
    padding-right: 14px;
  }
}
</style>
