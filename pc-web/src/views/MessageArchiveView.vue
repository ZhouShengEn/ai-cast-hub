<template>
  <div class="p-2 md:p-4 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
    <!-- 头部：标题 + 手机端面板切换 -->
    <div class="flex items-center gap-2 shrink-0 px-1">
      <h1 class="text-base md:text-lg font-semibold text-surface-900">消息留存</h1>
      <span class="text-[11px] text-gray-400 hidden sm:inline">文字与文件保存在服务端，刷新不丢失</span>
      <!-- 手机：会话 / 消息 / 文件 三块同一时间只显示一块 -->
      <div class="md:hidden ml-auto flex items-center p-0.5 rounded-xl bg-surface-200/70" role="tablist" data-archive-mobile-tabs>
        <button
          v-for="tab in mobileTabs"
          :key="tab.id"
          type="button"
          role="tab"
          class="px-3 py-1.5 rounded-[10px] text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          :class="mobilePane === tab.id ? 'bg-white text-primary-700 font-medium shadow-sm' : 'text-gray-600'"
          :disabled="tab.id !== 'convs' && !activeId"
          :data-archive-mobile-tab="tab.id"
          @click="mobilePane = tab.id"
        >{{ tab.label }}</button>
      </div>
    </div>

    <div
      ref="columnsEl"
      class="flex flex-col md:flex-row gap-2 flex-1 min-h-0 overflow-hidden"
      :class="resizing ? 'select-none' : ''"
    >
      <!-- 会话列表：折叠后的窄条（仅桌面端） -->
      <aside
        v-if="!isMobile && convCollapsed"
        class="hidden md:flex w-9 shrink-0 rounded-2xl border border-surface-200 bg-white flex-col items-center justify-center gap-1 py-2 cursor-pointer hover:bg-surface-50"
        title="展开会话列表"
        data-expand-conv
        @click="convCollapsed = false"
      >
        <span class="text-xs text-gray-500">▸</span>
        <span class="text-[11px] text-gray-500 [writing-mode:vertical-rl]">会话列表</span>
      </aside>

      <!-- 左侧会话列表 -->
      <aside
        v-else
        v-show="showPane('convs')"
        class="flex-1 min-h-0 md:flex-none md:w-[var(--conv-w)] md:shrink-0 min-w-0 rounded-2xl border border-surface-200 bg-white flex flex-col overflow-hidden"
        :style="{ '--conv-w': convWidth + 'px' }"
        data-conv-panel
      >
        <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <span class="text-sm font-semibold text-surface-900">会话列表</span>
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-gray-400">{{ conversations.length }} 个会话</span>
            <button
              type="button"
              class="hidden md:flex w-6 h-6 rounded items-center justify-center text-gray-400 hover:bg-surface-100 hover:text-gray-700"
              title="收起会话列表"
              data-collapse-conv
              @click="convCollapsed = true"
            >◂</button>
          </div>
        </div>

        <!-- 新建会话入口 -->
        <div class="px-2 pt-2 shrink-0">
          <button
            type="button"
            class="w-full py-2 px-2 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-colors"
            data-new-conversation
            @click="createConversation"
          >＋ 新建会话</button>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1" data-archive-conv-list>
          <div
            v-for="conv in conversations"
            :key="conv.id"
            class="group flex items-center gap-1 px-2 py-2 rounded-lg cursor-pointer transition-colors"
            :class="String(conv.id) === String(activeId) ? 'bg-primary-50 ring-1 ring-primary-500' : 'hover:bg-surface-50'"
            :data-conversation-id="conv.id"
            @click="editingConvId === conv.id ? null : openConversation(conv.id)"
          >
            <div class="flex-1 min-w-0">
              <template v-if="editingConvId === conv.id">
                <input
                  ref="convInputEl"
                  v-model="convTitleDraft"
                  maxlength="80"
                  class="w-full px-1.5 py-0.5 text-sm text-gray-800 border border-primary-400 rounded outline-none bg-white"
                  data-archive-conv-input
                  @click.stop
                  @keydown.enter.prevent="submitConvRename(conv)"
                  @keydown.esc.prevent="cancelConvRename"
                  @blur="submitConvRename(conv)"
                />
              </template>
              <template v-else>
                <div class="text-sm text-gray-800 truncate" :title="conv.title" @dblclick.stop="startConvRename(conv)">{{ conv.title }}</div>
                <div class="text-[10px] text-gray-400">{{ formatTime(conv.updatedAt) }}</div>
              </template>
            </div>
            <div v-if="editingConvId !== conv.id" class="shrink-0 flex md:hidden md:group-hover:flex items-center gap-0.5">
              <button
                type="button"
                class="w-7 h-7 rounded text-gray-400 hover:text-primary-600 hover:bg-primary-50"
                :data-rename-archive-conv="conv.id"
                title="编辑会话名称"
                @click.stop="startConvRename(conv)"
              >✎</button>
              <button
                type="button"
                class="w-7 h-7 rounded text-gray-400 hover:text-red-500 hover:bg-red-50"
                :data-delete-conversation="conv.id"
                title="删除会话"
                @click.stop="removeConversation(conv.id)"
              >✕</button>
            </div>
          </div>
          <div v-if="!conversations.length" class="p-6 text-center text-xs text-gray-400">暂无会话，点击上方「新建会话」开始</div>
        </div>
      </aside>

      <div
        v-if="activeId && !convCollapsed"
        class="hidden md:block w-2 shrink-0 cursor-col-resize rounded-full bg-surface-100 hover:bg-primary-500"
        data-resize-conv
        @mousedown="startResize('conv', $event)"
      ></div>

      <!-- 中间消息区 -->
      <section
        v-show="showPane('chat')"
        class="flex-1 min-w-0 min-h-0 flex flex-col rounded-2xl border border-surface-200 bg-white overflow-hidden"
      >
        <div class="px-3 md:px-4 py-2 md:py-2.5 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <button
              v-if="isMobile"
              type="button"
              class="md:hidden w-8 h-8 -ml-1 rounded flex items-center justify-center text-gray-500 hover:bg-surface-100 shrink-0"
              title="返回会话列表"
              aria-label="返回会话列表"
              data-archive-back-convs
              @click="mobilePane = 'convs'"
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <h2 class="font-semibold text-surface-900 truncate text-sm md:text-base">{{ activeConversation?.title || '消息对话' }}</h2>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span v-if="activeId" class="text-[11px] text-gray-400">{{ messages.length }} 条</span>
            <button
              v-if="activeId"
              type="button"
              class="w-8 h-8 rounded flex items-center justify-center transition-colors"
              :class="searchOpen ? 'bg-primary-50 text-primary-600' : 'text-gray-400 hover:bg-surface-100 hover:text-gray-700'"
              :title="searchOpen ? '关闭搜索' : '搜索会话内容与文件名'"
              aria-label="搜索会话"
              data-archive-search-toggle
              @click="toggleSearch"
            >
              <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" />
              </svg>
            </button>
            <button
              v-if="isMobile && activeId"
              type="button"
              class="md:hidden w-8 h-8 rounded flex items-center justify-center text-gray-400 hover:bg-surface-100 hover:text-gray-700"
              title="查看文件列表"
              aria-label="查看文件列表"
              data-archive-open-files
              @click="mobilePane = 'files'"
            >
              <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z" /><path d="M13.5 3.5V9H19" />
              </svg>
            </button>
          </div>
        </div>

        <!-- 会话内搜索：消息内容 + 文件名 -->
        <div v-if="searchOpen && activeId" class="border-b border-surface-100 shrink-0" data-archive-search>
          <div class="px-3 pt-2 pb-1.5 flex items-center gap-2">
            <div class="flex-1 min-w-0 flex items-center gap-2 px-2.5 h-9 rounded-xl border border-surface-200 bg-surface-50 focus-within:border-primary-500 focus-within:bg-white">
              <svg class="w-4 h-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" />
              </svg>
              <input
                v-model="searchQuery"
                type="search"
                class="flex-1 min-w-0 bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400"
                :placeholder="searching ? '搜索中…' : '搜索消息内容或文件名'"
                aria-label="搜索会话内容"
                data-archive-search-input
              />
            </div>
            <button type="button" class="text-xs text-gray-500 px-2 py-1.5" @click="toggleSearch">取消</button>
          </div>
          <div v-if="searchQuery.trim()" class="max-h-56 overflow-y-auto border-t border-surface-100" data-archive-search-results>
            <div v-if="!searching && !searchResults.length" class="px-4 py-3 text-xs text-gray-400">没有找到「{{ searchQuery.trim() }}」相关的消息或文件</div>
            <button
              v-for="item in searchResults"
              :key="item.id"
              type="button"
              class="w-full text-left px-4 py-2 flex items-start gap-2 hover:bg-surface-50 border-b border-surface-50"
              :data-search-result="item.id"
              @click="jumpToMessage(item.id)"
            >
              <span class="mt-0.5 w-1.5 h-1.5 rounded-full bg-primary-400 shrink-0"></span>
              <span class="flex-1 min-w-0 text-xs text-gray-700 truncate">{{ searchSnippet(item) }}</span>
              <span class="text-[10px] text-gray-400 shrink-0">{{ formatTime(item.createdAt) }}</span>
            </button>
          </div>
        </div>

        <div ref="listEl" class="flex-1 min-h-0 overflow-y-auto px-3 md:p-4 py-3 space-y-3" data-archive-message-list>
          <div v-if="!messages.length && !uploadGroups.length" class="h-full flex flex-col items-center justify-center text-gray-400 gap-1">
            <span class="text-3xl">💬</span>
            <p class="text-sm">暂无消息，输入内容或上传文件开始</p>
          </div>

          <!-- 消息气泡 -->
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="flex justify-end"
            :class="isMobile ? 'select-none' : ''"
            :data-message-id="msg.id"
            @contextmenu.prevent="openMenu($event, msg)"
            @touchstart.passive="onTouchStart(msg, $event)"
            @touchend.passive="onTouchEnd"
            @touchmove.passive="onTouchEnd"
          >
            <div
              class="max-w-[88%] md:max-w-[80%] min-w-0 transition-shadow duration-300"
              :class="String(highlightId) === String(msg.id) ? 'message-highlight' : ''"
            >
              <div class="px-3 py-2 rounded-2xl rounded-br-md bg-primary-600 text-white text-sm break-words">
                <!-- 引用的消息 -->
                <button
                  v-if="msg.quote"
                  type="button"
                  class="mb-1.5 w-full text-left px-2 py-1.5 rounded-lg bg-white/15 border-l-2 border-white/70 text-[12px] text-white/85 hover:bg-white/25 transition-colors"
                  title="查看引用的原消息"
                  :data-quote-of="msg.quote.messageId"
                  @click.stop="jumpToMessage(msg.quote.messageId)"
                >
                  <span class="text-white/60">{{ quoteTitle(msg.quote) }}</span>
                  <span class="line-clamp-2">{{ quoteBody(msg.quote) }}</span>
                </button>

                <!-- 编辑文字 -->
                <template v-if="editingId === msg.id">
                  <textarea
                    v-model="editDraft"
                    class="w-full md:w-72 max-w-full h-20 p-2 rounded-lg text-gray-900 text-sm outline-none"
                    data-edit-input
                    @keydown.ctrl.enter.prevent="submitEdit"
                    @keydown.meta.enter.prevent="submitEdit"
                    @keydown.enter.exact.prevent="submitEdit"
                    @keydown.esc.prevent="editingId = null"
                  ></textarea>
                  <div class="flex justify-end gap-2 mt-1">
                    <button type="button" class="text-xs px-2 py-1 rounded bg-white/20 hover:bg-white/30" @click="editingId = null">取消</button>
                    <button type="button" class="text-xs px-2 py-1 rounded bg-white text-primary-700" data-confirm-edit @click="submitEdit">保存</button>
                  </div>
                </template>

                <template v-else>
                  <!-- 多张图片：网格展示在同一条消息内 -->
                  <div
                    v-if="imageFiles(msg).length"
                    class="gap-1.5"
                    :class="imageFiles(msg).length === 1 ? '' : 'grid grid-cols-3'"
                    data-archive-image-message
                  >
                    <button
                      v-for="f in imageFiles(msg)"
                      :key="f.id"
                      type="button"
                      class="relative overflow-hidden rounded-xl bg-black/10 disabled:cursor-default"
                      :class="imageFiles(msg).length === 1 ? 'block' : 'aspect-square'"
                      :disabled="f.cleared"
                      :title="f.cleared ? '文件已清除' : f.fileName"
                      @click.stop="f.cleared ? null : openImagePreview(msg, f)"
                    >
                      <img
                        v-if="!f.cleared && previewUrls[f.id]"
                        :src="previewUrls[f.id]"
                        :alt="f.fileName"
                        class="block max-h-64 max-w-full rounded-xl cursor-zoom-in object-cover"
                        :class="imageFiles(msg).length === 1 ? '' : 'w-full h-full'"
                        data-archive-image-preview
                      />
                      <span
                        v-else-if="!f.cleared"
                        class="flex items-center justify-center text-[11px] text-white/75 h-20 w-full"
                        data-archive-image-loading
                      >图片加载中…</span>
                      <span v-else class="flex items-center justify-center text-[11px] text-white/75 h-16 w-full">已清除</span>
                    </button>
                  </div>

                  <!-- 视频：点击后在消息内播放 -->
                  <div v-for="f in videoFiles(msg)" :key="'v' + f.id" class="mt-1.5 first:mt-0" :data-video-file="f.id">
                    <video
                      v-if="!f.cleared && videoUrls[f.id]"
                      :src="videoUrls[f.id]"
                      controls
                      playsinline
                      preload="metadata"
                      class="block max-h-72 max-w-full rounded-xl bg-black"
                    ></video>
                    <button
                      v-else
                      type="button"
                      class="w-full flex items-center gap-3 p-2 rounded-xl bg-white/15 hover:bg-white/25 transition-colors text-left disabled:cursor-default disabled:opacity-60"
                      :disabled="f.cleared"
                      @click.stop="playVideo(f)"
                    >
                      <span class="w-12 h-12 rounded-xl bg-black/25 flex items-center justify-center shrink-0">
                        <svg class="w-6 h-6 text-white" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 5.8v12.4c0 .8.9 1.3 1.6.9l9.6-6.2c.6-.4.6-1.4 0-1.8L10.1 4.9c-.7-.4-1.6.1-1.6.9z" /></svg>
                      </span>
                      <span class="min-w-0">
                        <span class="block text-xs truncate">{{ f.fileName }}</span>
                        <span class="block text-[10px] text-white/70">{{ f.cleared ? '文件已清除' : `${formatSize(f.size)} · 点击播放` }}</span>
                      </span>
                    </button>
                  </div>

                  <!-- 其它文件：txt / pdf / 音频等点击直接预览，其余点击下载 -->
                  <button
                    v-for="f in otherFiles(msg)"
                    :key="'o' + f.id"
                    type="button"
                    class="mt-1.5 first:mt-0 w-full flex items-center gap-2 text-left disabled:cursor-default disabled:opacity-60"
                    :disabled="f.cleared"
                    :data-file-bubble="f.id"
                    :title="f.cleared ? '文件已清除' : fileActionLabel(f)"
                    @click.stop="f.cleared ? null : openFile(f)"
                  >
                    <FileTypeIcon :name="f.fileName" :mime-type="f.mimeType" size="sm" />
                    <span class="truncate flex-1">{{ f.fileName }}</span>
                    <span class="text-[10px] text-white/70 shrink-0">{{ formatSize(f.size) }}</span>
                    <span v-if="!f.cleared" class="text-[10px] px-1.5 py-0.5 rounded bg-white/20 shrink-0">{{ fileActionLabel(f) }}</span>
                    <span
                      v-if="!f.cleared"
                      class="text-[10px] px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/30 shrink-0"
                      role="button"
                      :data-download-file="f.id"
                      title="下载"
                      @click.stop="download(f.id)"
                    >下载</span>
                  </button>

                  <!-- 文字内容 -->
                  <div v-if="hasText(msg)" class="whitespace-pre-wrap" :class="msgFiles(msg).length ? 'mt-1.5' : ''" data-message-text>{{ msg.content }}</div>
                </template>
              </div>
              <p v-if="msgFiles(msg).length && msg.fileCleared" class="text-[10px] text-gray-400 mt-0.5 text-right" data-msg-file-cleared>文件已清除</p>
              <p class="text-[10px] text-gray-400 mt-1 text-right">
                <span v-if="msg.editedAt" class="mr-1.5 text-amber-600" data-msg-edited>【已编辑】{{ formatTime(msg.editedAt) }}</span>
                <span>{{ formatTime(msg.createdAt) }}</span>
              </p>
            </div>
          </div>

          <!-- 正在上传：同一次发送的文件放在同一个气泡内，逐个显示进度 -->
          <div
            v-for="group in uploadGroups"
            :key="group.id"
            class="flex justify-end"
            data-upload-message
            :data-upload-percent="groupPercent(group)"
          >
            <div class="max-w-[88%] md:max-w-[80%] min-w-[200px] md:min-w-[230px]">
              <div class="px-3 py-2 rounded-2xl rounded-br-md bg-primary-600/80 text-white text-sm">
                <div v-for="task in group.tasks" :key="task.tempId" class="py-1.5 border-b border-white/10 last:border-0" :data-upload-task-percent="task.percent">
                  <img v-if="task.previewUrl" :src="task.previewUrl" :alt="task.name" class="max-h-32 max-w-full rounded-lg opacity-90 mb-1.5" />
                  <div class="flex items-center gap-2">
                    <FileTypeIcon :name="task.name" :mime-type="task.mimeType" size="sm" />
                    <div class="min-w-0 flex-1">
                      <div class="truncate text-xs" :title="task.name">{{ task.name }}</div>
                      <div class="text-[10px] text-white/70">{{ formatSize(task.loaded) }} / {{ formatSize(task.total) }}</div>
                    </div>
                    <span class="text-[11px] font-semibold shrink-0 tabular-nums">{{ task.percent }}%</span>
                  </div>
                  <div class="mt-1.5 h-1.5 w-full rounded-full bg-white/25 overflow-hidden" role="progressbar" :aria-valuenow="task.percent" aria-valuemin="0" aria-valuemax="100">
                    <div class="h-full rounded-full bg-white transition-[width] duration-150" :style="{ width: task.percent + '%' }"></div>
                  </div>
                </div>
                <div class="mt-1 text-[10px] text-white/75">正在上传…</div>
              </div>
            </div>
          </div>
        </div>

        <!-- 输入区 -->
        <div v-if="activeId" class="border-t border-surface-100 p-2.5 md:p-3 shrink-0">
          <!-- 引用的消息：显示在输入框上方，发送时自动带上 -->
          <div
            v-if="quoteTarget"
            class="mb-2 flex items-start gap-2 px-2.5 py-1.5 rounded-xl border-l-2 border-primary-500 bg-primary-50 text-xs"
            data-quote-preview
          >
            <div class="flex-1 min-w-0">
              <div class="text-primary-700">{{ quoteTitle(quoteTarget) }}</div>
              <div class="text-gray-600 line-clamp-2">{{ quoteBody(quoteTarget) }}</div>
            </div>
            <button type="button" class="shrink-0 w-6 h-6 rounded text-gray-400 hover:text-gray-700 hover:bg-white" title="取消引用" aria-label="取消引用" data-quote-cancel @click="quoteTarget = null">✕</button>
          </div>

          <!-- 待发送附件 -->
          <div v-if="pendingFiles.length" class="mb-2 flex flex-wrap gap-2" data-pending-files>
            <div
              v-for="pf in pendingFiles"
              :key="pf.id"
              class="relative flex items-center gap-2 max-w-[calc(50%-4px)] md:max-w-[230px] pl-1.5 pr-6 py-1.5 rounded-xl border border-surface-200 bg-surface-50"
              data-pending-file
            >
              <img v-if="pf.previewUrl" :src="pf.previewUrl" class="w-9 h-9 rounded-md object-cover shrink-0 bg-white" alt="" />
              <FileTypeIcon v-else :name="pf.file.name" :mime-type="pf.file.type" size="sm" />
              <div class="min-w-0">
                <div class="text-[11px] text-gray-800 truncate" :title="pf.file.name">{{ pf.file.name }}</div>
                <div class="text-[10px] text-gray-400">{{ formatSize(pf.file.size) }}</div>
              </div>
              <button
                type="button"
                class="absolute top-1 right-1 w-4 h-4 rounded-full bg-gray-200 text-gray-600 text-[10px] leading-none hover:bg-red-100 hover:text-red-500"
                title="移除"
                data-pending-remove
                @click="removePendingFile(pf.id)"
              >×</button>
            </div>
          </div>

          <div class="flex items-end gap-2">
            <textarea
              v-model="draft"
              rows="2"
              class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-surface-200 text-sm outline-none focus:border-primary-500 resize-none max-h-40"
              :placeholder="isMobile ? '输入消息，可粘贴图片/文件' : '输入消息，Enter 发送，Shift + Enter 换行，可粘贴图片/文件'"
              data-archive-input
              @input="autoGrow"
              @keydown="onInputKeydown"
            ></textarea>
            <input ref="fileInputEl" type="file" multiple class="hidden" data-archive-file-input @change="onPickFiles" />
            <UploadButton title="添加文件 / 图片（可多选，随消息一起发送）" data-upload-trigger @click="fileInputEl?.click()" />
            <button
              type="button"
              class="shrink-0 h-10 px-4 rounded-xl bg-primary-600 text-white text-sm font-medium shadow-sm hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              :disabled="sending || (!draft.trim() && !pendingFiles.length)"
              data-archive-send
              @click="sendAll"
            >
              {{ sending ? '发送中…' : '发送' }}
            </button>
          </div>
          <p v-if="status.text" class="mt-1 text-[11px]" :class="status.error ? 'text-red-500' : 'text-emerald-600'">{{ status.text }}</p>
        </div>
      </section>

      <!-- 文件列表：折叠后的窄条（仅桌面端） -->
      <aside
        v-if="!isMobile && activeId && filesCollapsed"
        class="hidden md:flex w-9 shrink-0 rounded-2xl border border-surface-200 bg-white flex-col items-center justify-center gap-1 py-2 cursor-pointer hover:bg-surface-50"
        title="展开文件列表"
        data-expand-files
        @click="filesCollapsed = false"
      >
        <span class="text-xs text-gray-500">◂</span>
        <span class="text-[11px] text-gray-500 [writing-mode:vertical-rl]">文件列表</span>
      </aside>

      <div
        v-if="activeId && !filesCollapsed"
        class="hidden md:block w-2 shrink-0 cursor-col-resize rounded-full bg-surface-100 hover:bg-primary-500"
        data-resize-files
        @mousedown="startResize('files', $event)"
      ></div>

      <!-- 右侧文件列表（仅当前选中会话关联文件） -->
      <aside
        v-if="!(!isMobile && activeId && filesCollapsed)"
        v-show="showPane('files') && activeId"
        class="flex-1 min-h-0 md:flex-none md:w-[var(--file-w)] md:shrink-0 min-w-0 rounded-2xl border border-surface-200 bg-white flex flex-col overflow-hidden"
        :style="{ '--file-w': fileWidth + 'px' }"
        data-files-panel
      >
        <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <button
            v-if="isMobile"
            type="button"
            class="md:hidden -ml-1 w-8 h-8 rounded flex items-center justify-center text-gray-500 hover:bg-surface-100 shrink-0"
            title="返回消息"
            aria-label="返回消息"
            @click="mobilePane = 'chat'"
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <span class="text-sm font-semibold text-surface-900 flex-1 min-w-0 truncate">文件列表</span>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-[11px] text-gray-400">{{ files.length }} 个</span>
            <button
              type="button"
              class="hidden md:flex w-6 h-6 rounded items-center justify-center text-gray-400 hover:bg-surface-100 hover:text-gray-700"
              title="收起文件列表"
              data-collapse-files
              @click="filesCollapsed = true"
            >▸</button>
          </div>
        </div>
        <!-- 文件名搜索 -->
        <div class="px-3 py-1.5 border-b border-surface-100 shrink-0">
          <div class="flex items-center gap-2 px-2.5 h-8 rounded-lg border border-surface-200 bg-surface-50 focus-within:border-primary-500 focus-within:bg-white">
            <svg class="w-3.5 h-3.5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" />
            </svg>
            <input
              v-model="fileQuery"
              type="search"
              class="flex-1 min-w-0 bg-transparent text-xs text-gray-800 outline-none placeholder:text-gray-400"
              placeholder="搜索文件名"
              aria-label="搜索文件名"
              data-file-search
            />
          </div>
        </div>
        <!-- 文件筛选：默认仅当前会话，可切换全部会话 -->
        <div class="px-3 py-1.5 border-b border-surface-100 flex items-center gap-2 shrink-0">
          <select
            v-model="fileScope"
            class="flex-1 min-w-0 h-7 px-1.5 text-[11px] border border-surface-200 rounded-lg bg-white text-gray-700 outline-none focus:border-primary-500"
            title="文件筛选范围"
            aria-label="文件筛选范围"
            data-file-filter
            @change="onFileScopeChange"
          >
            <option value="current">仅当前会话文件</option>
            <option value="all">全部会话文件</option>
          </select>
          <span v-if="selectedFileIds.length" class="text-[10px] text-primary-600 shrink-0">已选 {{ selectedFileIds.length }}</span>
        </div>
        <!-- 勾选 / 全选 / 清除 -->
        <div class="px-3 py-1.5 border-b border-surface-100 flex items-center justify-between gap-2 shrink-0">
          <label class="flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              class="accent-primary-600"
              data-file-check-all
              :checked="allFilesSelected"
              :disabled="!visibleFiles.length"
              @change="toggleAllFiles"
            />
            全选
          </label>
          <button
            type="button"
            class="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors"
            :class="selectedFileIds.length && !clearing ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-surface-100 text-gray-400 cursor-not-allowed'"
            :disabled="!selectedFileIds.length || clearing"
            data-clear-files
            @click="clearSelectedFiles"
          >{{ clearing ? '清除中…' : (selectedFileIds.length ? '清除所选' : '清除') }}</button>
        </div>
        <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          <div v-if="!visibleFiles.length" class="p-6 text-center text-xs text-gray-400">{{ files.length ? '没有匹配的文件' : (fileScope === 'all' ? '全部会话暂无文件' : '当前会话暂无文件') }}</div>
          <div
            v-for="file in visibleFiles"
            :key="file.id"
            class="flex items-center gap-2 px-2 py-2 rounded-lg min-w-0 transition-colors"
            :class="isFileSelected(file.id) ? 'bg-primary-50' : 'hover:bg-surface-50'"
            :data-file-id="file.id"
          >
            <input
              type="checkbox"
              class="shrink-0 accent-primary-600 cursor-pointer"
              :data-file-check="file.id"
              :checked="isFileSelected(file.id)"
              :aria-label="'选择文件 ' + file.name"
              @change="toggleFileCheck(file.id)"
            />
            <button type="button" class="flex-1 min-w-0 text-left" :title="file.name + '（点击预览或下载）'" @click="openFile({ id: file.id, fileName: file.name, mimeType: file.mimeType, size: file.size, cleared: false })">
              <div class="flex items-center gap-2 min-w-0">
                <FileTypeIcon :name="file.name" :mime-type="file.mimeType" size="sm" />
                <div class="flex-1 min-w-0">
                  <div class="text-xs text-gray-800 truncate">{{ file.name }}</div>
                  <div class="text-[10px] text-gray-400 truncate">
                    <template v-if="fileScope === 'all'">{{ conversationName(file.conversationId) }} · </template>{{ formatSize(file.size) }} · {{ formatTime(file.createdAt) }}
                  </div>
                </div>
              </div>
            </button>
            <button type="button" class="text-[11px] text-primary-600 hover:underline shrink-0" :data-download-browser="file.id" @click="download(file.id)">下载</button>
          </div>
        </div>
      </aside>
    </div>

    <!-- 右键 / 长按菜单 -->
    <div
      v-if="menu.open"
      class="fixed z-[80] py-1.5 min-w-[132px] rounded-xl border border-surface-200 bg-white shadow-xl overflow-hidden"
      :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
      data-archive-menu
      @click.stop
      @contextmenu.prevent
    >
      <button v-if="menu.message && hasText(menu.message)" type="button" class="archive-menu-item" data-menu-copy @click="copyText">复制</button>
      <button v-if="menu.message && imageFiles(menu.message).some((f) => !f.cleared)" type="button" class="archive-menu-item" data-menu-copy-image @click="copyImages">复制图片</button>
      <button type="button" class="archive-menu-item" data-menu-quote @click="quoteMessage">引用</button>
      <button v-if="menu.message && menu.message.type !== 'file'" type="button" class="archive-menu-item" data-menu-edit @click="startEdit">编辑</button>
      <button type="button" class="archive-menu-item archive-menu-danger" data-menu-delete @click="removeMessage">删除</button>
    </div>

    <!-- 图片放大预览弹窗（缩放/下载/裁剪/旋转） -->
    <ImagePreviewModal
      :open="previewModal.open"
      :src="previewModal.src"
      :name="previewModal.name"
      :mime-type="previewModal.mimeType"
      @close="closeImagePreview"
    />

    <!-- 文件在线预览：txt / pdf / 音频等 -->
    <FilePreviewModal
      :open="filePreview.open"
      :file="filePreview.file"
      :load-file="archiveApi.downloadFile"
      @close="filePreview.open = false"
      @download="onPreviewDownload"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import archiveApi from '../api/messageArchive'
import FileTypeIcon from '../components/common/FileTypeIcon.vue'
import ImagePreviewModal from '../components/common/ImagePreviewModal.vue'
import FilePreviewModal from '../components/common/FilePreviewModal.vue'
import UploadButton from '../components/common/UploadButton.vue'
import { getFileTypeInfo, isImageFile } from '../utils/fileType'
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
/** 手机等窄屏：会话 / 消息 / 文件三块只显示一块，由顶部切换 */
const isMobile = computed(() => (ui.viewportWidth > 0 ? ui.isMobile : window.innerWidth < 768))
const mobilePane = ref('convs')
const mobileTabs = [
  { id: 'convs', label: '会话' },
  { id: 'chat', label: '消息' },
  { id: 'files', label: '文件' },
]
function showPane(name) {
  if (!isMobile.value) return true
  if (name === 'files') return mobilePane.value === 'files' && !!activeId.value
  return mobilePane.value === name
}

const conversations = ref([])
const activeId = ref(null)
const messages = ref([])
const files = ref([])
/** 文件列表搜索关键词（按文件名过滤） */
const fileQuery = ref('')
/** 文件筛选：current 仅当前会话 / all 全部会话（默认当前会话） */
const fileScope = ref('current')
const selectedFileIds = ref([])
const clearing = ref(false)
/** 会话列表 / 文件列表各自独立折叠，默认展开（仅桌面端生效） */
const convCollapsed = ref(false)
const filesCollapsed = ref(false)
const draft = ref('')
const sending = ref(false)
/** 输入框中待发送的文件（含图片预览） */
const pendingFiles = ref([])
/** 正在上传的文件任务：同一次发送的文件归为一组 */
const uploadTasks = ref([])
/** 图片 / 视频的消息内预览 URL 缓存（fileId -> blob URL） */
const previewUrls = reactive({})
const previewLoading = reactive({})
const previewFailed = reactive({})
const videoUrls = reactive({})
const videoLoading = reactive({})
/** 图片放大弹窗状态 */
const previewModal = reactive({ open: false, fileId: null, src: '', name: '', mimeType: '' })
/** 文件在线预览弹窗 */
const filePreview = reactive({ open: false, file: null })
const editingId = ref(null)
const editDraft = ref('')
/** 输入框上方待发送的引用 */
const quoteTarget = ref(null)
/** 点击引用后短暂高亮的原消息 */
const highlightId = ref(null)
/** 会话内搜索 */
const searchOpen = ref(false)
const searchQuery = ref('')
const searchResults = ref([])
const searching = ref(false)
const status = ref({ text: '', error: false })
const menu = ref({ open: false, x: 0, y: 0, message: null })
const fileInputEl = ref(null)
const listEl = ref(null)
const columnsEl = ref(null)
const convWidth = ref(240)
const fileWidth = ref(260)
const resizing = ref(null)

/** 会话名称编辑状态 */
const editingConvId = ref(null)
const convTitleDraft = ref('')
const convInputEl = ref(null)

let statusTimer = null
function flash(text, error = false) {
  status.value = { text, error }
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => (status.value = { text: '', error: false }), 3200)
}

const activeConversation = computed(() => conversations.value.find((c) => String(c.id) === String(activeId.value)) || null)
const fileById = (id) => files.value.find((f) => String(f.id) === String(id))
const visibleFiles = computed(() => {
  const q = fileQuery.value.trim().toLowerCase()
  if (!q) return files.value
  return files.value.filter((f) => String(f.name || '').toLowerCase().includes(q))
})
const allFilesSelected = computed(() => visibleFiles.value.length > 0 && visibleFiles.value.every((f) => isFileSelected(f.id)))

/* ---------------- 消息内的文件 ---------------- */

/** 消息里的全部文件（兼容旧的单文件消息） */
function msgFiles(msg) {
  if (!msg || (msg.type !== 'file' && msg.type !== 'mixed' && !msg.fileId)) return []
  if (Array.isArray(msg.files) && msg.files.length) return msg.files
  if (msg.fileId) {
    return [{ id: msg.fileId, fileName: msgFileName(msg), mimeType: msgFileMime(msg), size: msgFileSize(msg), cleared: !!msg.fileCleared }]
  }
  return []
}
function fileKind(f) {
  return getFileTypeInfo(f?.fileName, f?.mimeType).key
}
const imageFiles = (msg) => msgFiles(msg).filter((f) => fileKind(f) === 'image')
const videoFiles = (msg) => msgFiles(msg).filter((f) => fileKind(f) === 'video')
const otherFiles = (msg) => msgFiles(msg).filter((f) => fileKind(f) !== 'image' && fileKind(f) !== 'video')
/** 是否带文字内容（纯文件消息的文字仅是旧版附注） */
const hasText = (msg) => !!msg && msg.type !== 'file' && !!msg.content
/** 文件点击行为：能预览的预览，其余下载 */
function fileActionLabel(f) {
  const key = fileKind(f)
  return key === 'pdf' || key === 'text' || key === 'audio' ? '预览' : '下载'
}
function msgFileName(msg) {
  return msg?.files?.[0]?.fileName || msg?.fileName || fileById(msg?.fileId)?.name || '文件'
}
function msgFileSize(msg) {
  return msg?.files?.[0]?.size ?? msg?.fileSize ?? fileById(msg?.fileId)?.size ?? 0
}
function msgFileMime(msg) {
  return msg?.files?.[0]?.mimeType || msg?.fileMimeType || fileById(msg?.fileId)?.mimeType || ''
}
/** 当前会话正在上传的任务，按发送批次分组 */
const uploadGroups = computed(() => {
  const groups = []
  const map = new Map()
  for (const t of uploadTasks.value) {
    if (String(t.convId) !== String(activeId.value)) continue
    let g = map.get(t.groupId)
    if (!g) {
      g = { id: t.groupId, tasks: [] }
      map.set(t.groupId, g)
      groups.push(g)
    }
    g.tasks.push(t)
  }
  return groups
})
const groupPercent = (group) => Math.min(...group.tasks.map((t) => t.percent))

function quoteTitle(quote) {
  if (!quote) return ''
  if (quote.type === 'file' && !quote.content) return quote.fileName ? `「${quote.fileName}」` : '「文件」'
  if (quote.fileName && quote.type !== 'text') return `「${quote.fileName}」`
  return ''
}
function quoteBody(quote) {
  if (!quote) return ''
  return quote.content || (quote.fileCount > 1 ? `[${quote.fileCount} 个文件]` : '')
}
function searchSnippet(item) {
  const names = msgFiles(item).map((f) => f.fileName).filter(Boolean)
  return [item.content, ...names].filter(Boolean).join(' · ').slice(0, 120) || '（无文字内容）'
}

/* ---------------- 图片 / 视频预览 ---------------- */

/** 为图片消息加载预览（带认证头拉取 Blob 后生成本地 URL） */
async function ensureImagePreview(fileId, name, mimeType) {
  if (!fileId || previewUrls[fileId] || previewLoading[fileId] || previewFailed[fileId]) return
  if (!isImageFile(name, mimeType)) return
  previewLoading[fileId] = true
  try {
    const blob = await archiveApi.downloadFile(fileId)
    if (!previewUrls[fileId]) previewUrls[fileId] = URL.createObjectURL(blob)
  } catch (_) {
    previewFailed[fileId] = true
  } finally {
    delete previewLoading[fileId]
  }
}
function scanImagePreviews() {
  for (const msg of messages.value) {
    for (const f of imageFiles(msg)) {
      if (!f.cleared) ensureImagePreview(f.id, f.fileName, f.mimeType)
    }
  }
}
function revokePreview(fileId) {
  const url = previewUrls[fileId]
  if (url) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
  delete previewUrls[fileId]
  delete previewLoading[fileId]
  delete previewFailed[fileId]
}
function openImagePreview(msg, file) {
  const target = file || imageFiles(msg)[0]
  if (!target || target.cleared) return
  if (!previewUrls[target.id]) {
    ensureImagePreview(target.id, target.fileName, target.mimeType)
    return
  }
  previewModal.open = true
  previewModal.fileId = target.id
  previewModal.src = previewUrls[target.id]
  previewModal.name = target.fileName
  previewModal.mimeType = target.mimeType
}
function closeImagePreview() {
  previewModal.open = false
  previewModal.fileId = null
  previewModal.src = ''
  previewModal.name = ''
  previewModal.mimeType = ''
}
/** 视频：首次点击时拉取文件并在消息内播放 */
async function playVideo(f) {
  if (!f || f.cleared || videoUrls[f.id] || videoLoading[f.id]) return
  videoLoading[f.id] = true
  flash('正在加载视频…')
  try {
    const blob = await archiveApi.downloadFile(f.id)
    if (!videoUrls[f.id]) videoUrls[f.id] = URL.createObjectURL(blob)
  } catch (err) {
    flash('视频加载失败：' + err.message, true)
  } finally {
    delete videoLoading[f.id]
  }
}
/** 打开文件：图片放大预览，txt / pdf / 音频在线预览，其余下载 */
function openFile(f) {
  if (!f || f.cleared) return
  const key = fileKind(f)
  if (key === 'image') {
    const item = { id: f.id, fileName: f.fileName, mimeType: f.mimeType, size: f.size }
    ensureImagePreview(f.id, f.fileName, f.mimeType).then(() => openImagePreview(null, item))
    return
  }
  if (key === 'video' || key === 'pdf' || key === 'text' || key === 'audio') {
    filePreview.file = { id: f.id, name: f.fileName, mimeType: f.mimeType, size: f.size }
    filePreview.open = true
    return
  }
  download(f.id)
}
function onPreviewDownload(file) {
  if (file?.id) download(file.id)
}

/* ---------------- 文件列表 ---------------- */

function conversationName(id) {
  if (id == null) return '未归属会话'
  return conversations.value.find((c) => String(c.id) === String(id))?.title || `会话 ${id}`
}
function isFileSelected(id) {
  return selectedFileIds.value.map(String).includes(String(id))
}
function toggleFileCheck(id) {
  const key = String(id)
  if (selectedFileIds.value.map(String).includes(key)) {
    selectedFileIds.value = selectedFileIds.value.filter((x) => String(x) !== key)
  } else {
    selectedFileIds.value = [...selectedFileIds.value, key]
  }
}
function toggleAllFiles() {
  selectedFileIds.value = allFilesSelected.value ? [] : visibleFiles.value.map((f) => String(f.id))
}
function onFileScopeChange() {
  selectedFileIds.value = []
  loadFiles()
}
async function clearSelectedFiles() {
  const ids = selectedFileIds.value.map(String)
  if (!ids.length || clearing.value) return
  clearing.value = true
  try {
    const data = await archiveApi.clearFiles(ids)
    const clearedSet = new Set((Array.isArray(data?.ids) && data.ids.length ? data.ids : ids).map(String))
    files.value = files.value.filter((f) => !clearedSet.has(String(f.id)))
    for (const id of clearedSet) {
      revokePreview(id)
      if (videoUrls[id]) {
        try { URL.revokeObjectURL(videoUrls[id]) } catch (_) {}
        delete videoUrls[id]
      }
    }
    selectedFileIds.value = []
    flash(`已清除 ${clearedSet.size} 个文件`)
    if (fileScope.value === 'all') await loadFiles()
  } catch (err) {
    flash('清除失败：' + err.message, true)
  } finally {
    clearing.value = false
  }
}

/* ---------------- 会话 ---------------- */

async function loadConversations() {
  try {
    const data = await archiveApi.listConversations()
    conversations.value = Array.isArray(data?.list) ? data.list : []
    if (!activeId.value && conversations.value.length) await openConversation(conversations.value[0].id)
  } catch (err) {
    flash('加载会话失败：' + err.message, true)
  }
}

async function loadFiles() {
  if (!activeId.value) {
    files.value = []
    selectedFileIds.value = []
    return
  }
  try {
    const scopeId = fileScope.value === 'all' ? undefined : activeId.value
    const data = await archiveApi.listFiles(scopeId)
    files.value = Array.isArray(data?.list) ? data.list : []
    const existing = new Set(files.value.map((f) => String(f.id)))
    selectedFileIds.value = selectedFileIds.value.filter((id) => existing.has(String(id)))
  } catch (err) {
    flash('加载文件失败：' + err.message, true)
  }
}

function scrollToBottom() {
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
  })
}

async function openConversation(id) {
  activeId.value = id
  editingId.value = null
  editingConvId.value = null
  quoteTarget.value = null
  selectedFileIds.value = []
  searchQuery.value = ''
  searchResults.value = []
  if (isMobile.value) mobilePane.value = 'chat'
  try {
    const [msgData] = await Promise.all([archiveApi.listMessages(id), loadFiles()])
    if (String(activeId.value) !== String(id)) return
    messages.value = Array.isArray(msgData?.list) ? msgData.list : []
    scanImagePreviews()
    scrollToBottom()
  } catch (err) {
    flash('加载消息失败：' + err.message, true)
  }
}

/** 跳转到某条消息（点击引用 / 搜索结果），并短暂高亮 */
function jumpToMessage(id) {
  if (id == null) return
  if (!messages.value.some((m) => String(m.id) === String(id))) {
    flash('原消息已被删除')
    return
  }
  searchOpen.value = false
  if (isMobile.value) mobilePane.value = 'chat'
  nextTick(() => {
    const el = listEl.value?.querySelector(`[data-message-id="${id}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    highlightId.value = String(id)
    setTimeout(() => {
      if (highlightId.value === String(id)) highlightId.value = null
    }, 1800)
  })
}

async function createConversation() {
  try {
    const data = await archiveApi.createConversation('')
    conversations.value.unshift(data.conversation)
    await openConversation(data.conversation.id)
    draft.value = ''
    flash('会话已创建')
  } catch (err) {
    flash('创建失败：' + err.message, true)
  }
}

async function removeConversation(id) {
  try {
    await archiveApi.deleteConversation(id)
    conversations.value = conversations.value.filter((c) => String(c.id) !== String(id))
    if (String(activeId.value) === String(id)) {
      activeId.value = null
      messages.value = []
      files.value = []
      quoteTarget.value = null
      if (conversations.value.length) {
        await openConversation(conversations.value[0].id)
      } else {
        mobilePane.value = 'convs'
      }
    }
    flash('会话已删除')
  } catch (err) {
    flash('删除失败：' + err.message, true)
  }
}

function startConvRename(conv) {
  editingConvId.value = conv.id
  convTitleDraft.value = conv.title || ''
  nextTick(() => {
    const el = Array.isArray(convInputEl.value) ? convInputEl.value[0] : convInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function cancelConvRename() {
  editingConvId.value = null
  convTitleDraft.value = ''
}
async function submitConvRename(conv) {
  if (String(editingConvId.value) !== String(conv.id)) return
  const name = convTitleDraft.value.replace(/\s+/g, ' ').trim().slice(0, 80)
  editingConvId.value = null
  convTitleDraft.value = ''
  if (!name || name === conv.title) return
  try {
    const data = await archiveApi.renameConversation(conv.id, name)
    const idx = conversations.value.findIndex((c) => String(c.id) === String(conv.id))
    if (idx !== -1) conversations.value.splice(idx, 1, data?.conversation || { ...conv, title: name })
    flash('会话名称已更新')
  } catch (err) {
    flash('改名失败：' + err.message, true)
  }
}

/* ---------------- 搜索 ---------------- */

function toggleSearch() {
  searchOpen.value = !searchOpen.value
  if (!searchOpen.value) {
    searchQuery.value = ''
    searchResults.value = []
  }
}
watch(searchQuery, runSearch)
let searchTimer = null
let searchSeq = 0
function runSearch() {
  clearTimeout(searchTimer)
  const q = searchQuery.value.trim()
  const convId = activeId.value
  if (!q) {
    searchResults.value = []
    return
  }
  searchTimer = setTimeout(async () => {
    const seq = ++searchSeq
    searching.value = true
    try {
      const data = await archiveApi.searchMessages(convId, q)
      if (seq !== searchSeq || String(convId) !== String(activeId.value)) return
      searchResults.value = Array.isArray(data?.list) ? data.list : []
    } catch (err) {
      if (seq === searchSeq) {
        searchResults.value = []
        flash('搜索失败：' + err.message, true)
      }
    } finally {
      if (seq === searchSeq) searching.value = false
    }
  }, 250)
}

/* ---------------- 发送 ---------------- */

function formatTimestampForName() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}
function extFromMime(mime) {
  const m = String(mime || '').toLowerCase()
  if (m === 'image/jpeg') return 'jpg'
  if (m === 'image/png') return 'png'
  if (m === 'image/gif') return 'gif'
  if (m === 'image/webp') return 'webp'
  if (m === 'image/bmp') return 'bmp'
  if (m === 'image/svg+xml') return 'svg'
  return 'png'
}

/** 添加待发送文件（来自粘贴或选择）到输入框预览区 */
function addPendingFiles(fileList) {
  const list = Array.from(fileList || [])
  if (!list.length) return 0
  let added = 0
  for (const raw of list) {
    if (!raw) continue
    if (raw.size > 10 * 1024 * 1024 * 1024) {
      flash(`「${raw.name || '文件'}」超过 10GB 限制`, true)
      continue
    }
    let file = raw
    const isImg = isImageFile(raw.name, raw.type)
    if (!file.name || file.name === 'image.png' || /^blob$/i.test(file.name)) {
      const suffix = isImg ? extFromMime(file.type) : 'bin'
      const base = isImg ? '粘贴图片' : '粘贴文件'
      try {
        file = new File([raw], `${base}-${formatTimestampForName()}.${suffix}`, {
          type: raw.type || (isImg ? 'image/png' : 'application/octet-stream'),
        })
      } catch (_) {
        file = raw
      }
    }
    const previewUrl = isImg ? URL.createObjectURL(file) : ''
    pendingFiles.value.push({
      id: `pf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl,
    })
    added += 1
  }
  if (added) flash(`已添加 ${added} 个文件，点击「发送」或按 Enter 一起发送`)
  return added
}

function removePendingFile(id) {
  const idx = pendingFiles.value.findIndex((p) => p.id === id)
  if (idx === -1) return
  const [removed] = pendingFiles.value.splice(idx, 1)
  if (removed?.previewUrl) {
    try { URL.revokeObjectURL(removed.previewUrl) } catch (_) {}
  }
}

/** 选择文件：先放入待发送区，和文字一起发送 */
function onPickFiles(event) {
  const picked = Array.from(event.target?.files || [])
  event.target.value = ''
  if (picked.length) addPendingFiles(picked)
}

/** 全局监听 Ctrl+V：从剪贴板提取图片/文件并放入输入区 */
function onWindowPaste(event) {
  if (!activeId.value) return
  const target = event.target
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && target.dataset?.archiveInput === undefined) {
    return
  }
  const dt = event.clipboardData
  if (!dt) return
  const picked = []
  if (dt.items && dt.items.length) {
    for (const item of dt.items) {
      if (item.kind === 'file') {
        const f = item.getAsFile()
        if (f) picked.push(f)
      }
    }
  }
  if (!picked.length && dt.files && dt.files.length) {
    for (const f of dt.files) picked.push(f)
  }
  if (!picked.length) return
  event.preventDefault()
  addPendingFiles(picked)
}

/** 输入框回车：电脑 Enter 发送、Shift+Enter 换行；手机软键盘 Enter 换行，用「发送」按钮发送 */
function onInputKeydown(event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    sendAll()
    return
  }
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!isMobile.value) {
    sendAll()
    return
  }
  const el = event.target
  const start = el.selectionStart
  const end = el.selectionEnd
  draft.value = `${draft.value.slice(0, start)}\n${draft.value.slice(end)}`
  nextTick(() => {
    el.selectionStart = el.selectionEnd = start + 1
    autoGrow()
  })
}
function autoGrow(event) {
  const el = event?.target || null
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
}

/**
 * 上传单个文件（仅上传，不创建消息）；任务期间在消息列表实时展示进度
 * @returns {Promise<{ok:boolean, fileId?:string, previewUrl?:string}>}
 */
async function uploadFileRecord(file, convId, existingPreviewUrl, groupId) {
  const isImg = isImageFile(file.name, file.type)
  let previewUrl = existingPreviewUrl
  if (isImg && !previewUrl) previewUrl = URL.createObjectURL(file)
  const task = reactive({
    convId,
    groupId,
    tempId: `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    size: file.size,
    loaded: 0,
    total: file.size,
    percent: 0,
    mimeType: file.type || '',
    previewUrl,
  })
  uploadTasks.value.push(task)
  try {
    const uploaded = await archiveApi.uploadFileStream(file, {
      conversationId: convId,
      onProgress: (percent, loaded, total) => {
        task.percent = percent
        task.loaded = loaded
        task.total = total || file.size
      },
    })
    task.percent = 100
    return { ok: true, fileId: uploaded.file.id, previewUrl }
  } catch (err) {
    flash('上传失败：' + err.message, true)
    return { ok: false }
  } finally {
    const idx = uploadTasks.value.findIndex((t) => t.tempId === task.tempId)
    if (idx !== -1) uploadTasks.value.splice(idx, 1)
  }
}

/** 发送：输入框文字 + 待发送文件（多个文件合并为一条消息）+ 引用 */
async function sendAll() {
  const convId = activeId.value
  if (!convId || sending.value) return
  const content = draft.value.trim()
  const picked = [...pendingFiles.value]
  const quote = quoteTarget.value ? { messageId: quoteTarget.value.messageId } : null
  if (!content && !picked.length) return
  sending.value = true
  try {
    const groupId = `g_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const fileIds = []
    const handedPreviews = {}
    let failedFrom = picked.length
    for (let i = 0; i < picked.length; i += 1) {
      const pf = picked[i]
      const res = await uploadFileRecord(pf.file, convId, pf.previewUrl || '', groupId)
      if (!res.ok) {
        failedFrom = i
        break
      }
      fileIds.push(res.fileId)
      handedPreviews[res.fileId] = res.previewUrl || ''
      const idx = pendingFiles.value.findIndex((x) => x.id === pf.id)
      if (idx !== -1) pendingFiles.value.splice(idx, 1)
    }
    const failedCount = picked.length - failedFrom
    if (picked.length && !fileIds.length) {
      flash('文件上传失败，已保留在输入区，可重试', true)
      return
    }
    try {
      const data = await archiveApi.sendMessage({
        conversationId: convId,
        content,
        type: fileIds.length ? undefined : 'text',
        fileIds: fileIds.length ? fileIds : undefined,
        quote,
      })
      // 图片：本地预览 URL 直接移交给新文件的消息预览，避免再下载一次
      for (const [fileId, url] of Object.entries(handedPreviews)) {
        if (!url) continue
        if (previewUrls[fileId]) revokePreview(fileId)
        previewUrls[fileId] = url
        delete previewFailed[fileId]
      }
      if (String(activeId.value) === String(convId)) {
        messages.value.push(data.message)
        scrollToBottom()
      }
      draft.value = ''
      quoteTarget.value = null
      nextTick(() => {
        const el = document.querySelector('[data-archive-input]')
        if (el) el.style.height = 'auto'
      })
      await Promise.all([loadConversations(), loadFiles()])
      if (failedCount > 0) flash(`${fileIds.length} 个文件已发送，${failedCount} 个上传失败已保留在输入区`)
      else if (fileIds.length > 1) flash(`${fileIds.length} 个文件已合并为一条消息发送`)
    } catch (err) {
      flash('发送失败：' + err.message, true)
    }
  } finally {
    sending.value = false
  }
}

async function download(id) {
  try {
    const blob = await archiveApi.downloadFile(id)
    const inMsg = msgFiles({ fileId: id })[0]
    const name = (inMsg && inMsg.fileName !== '文件' && inMsg.fileName) || fileById(id)?.name || 'download'
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    flash('已开始下载')
  } catch (err) {
    flash('下载失败：' + err.message, true)
  }
}

/* ---------------- 右键菜单：复制 / 引用 / 编辑 / 删除 ---------------- */

const MENU_WIDTH = 132
const MENU_MAX_HEIGHT = 220
function openMenu(event, msg) {
  const x = event.clientX ?? 0
  const y = event.clientY ?? 0
  menu.value = {
    open: true,
    x: Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - MENU_MAX_HEIGHT)),
    message: msg,
  }
}
function closeMenu() { menu.value = { open: false, x: 0, y: 0, message: null } }

/** 手机长按呼出菜单（桌面端用右键） */
let touchTimer = null
let touchPoint = { x: 0, y: 0 }
function onTouchStart(msg, event) {
  const t = event.touches?.[0]
  if (!t) return
  clearTimeout(touchTimer)
  touchPoint = { x: t.clientX, y: t.clientY }
  touchTimer = setTimeout(() => {
    touchTimer = null
    openMenu(touchPoint, msg)
  }, 520)
}
function onTouchEnd() {
  clearTimeout(touchTimer)
  touchTimer = null
}

async function copyText() {
  const msg = menu.value.message
  closeMenu()
  const text = msg?.content || ''
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    flash('已复制')
  } catch (_) {
    flash('复制失败，请手动选择文字复制', true)
  }
}
/** 复制图片：可直接粘贴到聊天窗口、文档等（浏览器需支持剪贴板写入） */
async function copyImages() {
  const msg = menu.value.message
  closeMenu()
  const items = imageFiles(msg).filter((f) => !f.cleared)
  if (!items.length) return
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      throw new Error('当前浏览器不支持复制图片')
    }
    const payloads = []
    for (const f of items.slice(0, 1)) {
      const blob = await archiveApi.downloadFile(f.id)
      payloads.push(new ClipboardItem({ [blob.type || 'image/png']: blob }))
    }
    await navigator.clipboard.write(payloads)
    flash('图片已复制，可直接粘贴')
  } catch (err) {
    flash('复制图片失败：' + (err.message || '浏览器不支持'), true)
  }
}
function quoteMessage() {
  const msg = menu.value.message
  closeMenu()
  if (!msg) return
  const first = msgFiles(msg)[0]
  quoteTarget.value = {
    messageId: msg.id,
    type: msg.type,
    content: hasText(msg) ? msg.content : '',
    fileName: first?.fileName || '',
    fileCount: msgFiles(msg).length,
  }
  if (isMobile.value) mobilePane.value = 'chat'
  nextTick(() => document.querySelector('[data-archive-input]')?.focus())
}
function startEdit() {
  const msg = menu.value.message
  closeMenu()
  if (!msg || msg.type === 'file') {
    flash('仅带文字的消息支持编辑', true)
    return
  }
  editingId.value = msg.id
  editDraft.value = msg.content
}
async function submitEdit() {
  if (!editingId.value) return
  try {
    const data = await archiveApi.updateMessage(editingId.value, editDraft.value)
    const index = messages.value.findIndex((m) => String(m.id) === String(data.message.id))
    if (index !== -1) messages.value.splice(index, 1, data.message)
    editingId.value = null
    flash('消息已更新')
  } catch (err) {
    flash('编辑失败：' + err.message, true)
  }
}
async function removeMessage() {
  const msg = menu.value.message
  closeMenu()
  if (!msg) return
  try {
    await archiveApi.deleteMessage(msg.id)
    messages.value = messages.value.filter((m) => String(m.id) !== String(msg.id))
    if (String(quoteTarget.value?.messageId) === String(msg.id)) quoteTarget.value = null
    flash('消息已删除')
    await loadFiles()
  } catch (err) {
    flash('删除失败：' + err.message, true)
  }
}

/* ---------------- 拖动调宽 ---------------- */

function startResize(which, event) {
  resizing.value = which
  event.preventDefault()
  window.addEventListener('mousemove', onResizeMove)
  window.addEventListener('mouseup', stopResize)
}
function onResizeMove(event) {
  const el = columnsEl.value
  if (!el || !resizing.value) return
  const rect = el.getBoundingClientRect()
  if (resizing.value === 'conv') {
    convWidth.value = Math.max(180, Math.min(360, event.clientX - rect.left))
  } else {
    fileWidth.value = Math.max(200, Math.min(420, rect.right - event.clientX))
  }
}
function stopResize() {
  resizing.value = null
  window.removeEventListener('mousemove', onResizeMove)
  window.removeEventListener('mouseup', stopResize)
}
function onGlobalDown(event) {
  if (!event.target?.closest?.('[data-archive-menu]')) closeMenu()
}
function onGlobalKeydown(event) {
  if (event.key === 'Escape') {
    closeMenu()
    editingId.value = null
  }
}

function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

onMounted(() => {
  loadConversations()
  window.addEventListener('mousedown', onGlobalDown)
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('paste', onWindowPaste)
})
onUnmounted(() => {
  stopResize()
  window.removeEventListener('mousedown', onGlobalDown)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('paste', onWindowPaste)
  for (const id of Object.keys(previewUrls)) revokePreview(id)
  for (const id of Object.keys(videoUrls)) {
    try { URL.revokeObjectURL(videoUrls[id]) } catch (_) {}
  }
  for (const pf of pendingFiles.value) {
    if (pf.previewUrl) {
      try { URL.revokeObjectURL(pf.previewUrl) } catch (_) {}
    }
  }
  for (const task of uploadTasks.value) {
    if (task.previewUrl) {
      try { URL.revokeObjectURL(task.previewUrl) } catch (_) {}
    }
  }
})
</script>

<style scoped>
/* 点击引用 / 搜索结果后原消息的高亮 */
.message-highlight > :first-child {
  box-shadow: 0 0 0 3px rgba(251, 191, 36, 0.9);
}
.archive-menu-item {
  @apply w-full text-left px-3.5 py-2 text-[13px] text-gray-700 hover:bg-surface-50 active:bg-surface-100 transition-colors;
}
.archive-menu-danger {
  @apply text-red-500 hover:bg-red-50;
}
</style>
