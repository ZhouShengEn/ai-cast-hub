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
            :class="[String(conv.id) === String(activeId) ? 'bg-primary-50 ring-1 ring-primary-500' : 'hover:bg-surface-50', { 'is-query-hit': String(convHighlightId) === String(conv.id), 'is-dragging': String(convDragId) === String(conv.id), 'is-drop-target': String(convDropId) === String(conv.id) }]"
            :data-conversation-id="conv.id"
            @pointerdown="onConvPointerDown($event, conv)"
            @contextmenu.prevent="openConvMenu($event, conv)"
            @click="editingConvId === conv.id || convSuppressClick ? null : openConversation(conv.id)"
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
                <div class="text-sm text-gray-800 truncate flex items-center gap-1" :title="conv.title" @dblclick.stop="startConvRename(conv)">
                  <span v-if="conv.pinned" class="text-[10px] text-primary-600 shrink-0" title="已置顶" data-conv-pinned>★</span>
                  <span class="truncate">{{ conv.title }}</span>
                </div>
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
            <div v-if="activeId" class="relative" data-chat-bg-menu>
              <button
                type="button"
                class="w-8 h-8 rounded flex items-center justify-center transition-colors"
                :class="bgMenuOpen ? 'bg-primary-50 text-primary-600' : 'text-gray-400 hover:bg-surface-100 hover:text-gray-700'"
                title="对话背景"
                aria-label="对话背景"
                data-chat-bg-toggle
                @click="bgMenuOpen = !bgMenuOpen"
              >🎨</button>
              <div
                v-if="bgMenuOpen"
                class="absolute right-0 top-9 z-40 w-36 rounded-xl border border-surface-200 bg-white shadow-lg p-1.5"
                data-chat-bg-picker
              >
                <div class="px-2 py-1 text-[10px] text-gray-400">背景与气泡配色</div>
                <button
                  v-for="t in CHAT_BACKGROUNDS"
                  :key="t.id"
                  type="button"
                  class="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-50 text-left"
                  :class="t.id === bgId ? 'bg-primary-50' : ''"
                  :data-chat-bg-option="t.id"
                  @click="pickBackground(t.id)"
                >
                  <span class="w-4 h-4 rounded border border-gray-200 shrink-0" :style="{ background: t.css }"></span>
                  <span class="text-xs text-gray-700">{{ t.label }}</span>
                  <span v-if="t.id === bgId" class="ml-auto text-primary-600 text-xs">✓</span>
                </button>
                <div class="mt-1 border-t border-surface-200 pt-1">
                  <div class="px-2 py-1 text-[10px] text-gray-400">气泡样式</div>
                  <button
                    v-for="b in ARCHIVE_BUBBLE_STYLES"
                    :key="b.id"
                    type="button"
                    class="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-50 text-left"
                    :class="b.id === bubbleStyle ? 'bg-primary-50' : ''"
                    :data-archive-bubble-option="b.id"
                    @click="pickBubbleStyle(b.id)"
                  >
                    <span class="w-4 h-4 rounded border border-gray-200 shrink-0" :style="{ background: b.swatch }"></span>
                    <span class="text-xs text-gray-700">{{ b.label }}</span>
                    <span v-if="b.id === bubbleStyle" class="ml-auto text-primary-600 text-xs">✓</span>
                  </button>
                </div>
              </div>
            </div>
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

        <div ref="listEl" class="archive-chat flex-1 min-h-0 overflow-y-auto px-3 md:px-6 py-4" :style="chatBgStyle" :data-chat-bg="bgId" :data-chat-dark="CHAT_BACKGROUNDS.find(t=>t.id===bgId)?.dark ? 'true' : undefined" :data-bubble-style="bubbleStyle" data-archive-message-list>
          <div v-if="!messages.length && !outgoing.length" class="archive-empty">
            <span class="archive-empty-icon">
              <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M40 22.5c0 8-7.2 14.5-16 14.5-1.9 0-3.8-.3-5.5-.8L11 39l1.9-5.4A13.6 13.6 0 0 1 8 22.5C8 14.4 15.2 8 24 8s16 6.4 16 14.5z" />
                <path d="M17 20.5h14M17 26h8" />
              </svg>
            </span>
            <p class="text-sm text-gray-500">这里还很安静</p>
            <p class="text-xs text-gray-400">输入文字、粘贴图片或选择文件，按 Enter 发送</p>
          </div>

          <template v-for="(msg, idx) in messages" :key="msg.id">
            <!-- 日期分隔线 -->
            <div v-if="showDayDivider(idx)" class="archive-day" data-archive-day-divider><span>{{ dayLabel(msg.createdAt) }}</span></div>

            <!-- 一条消息：气泡 + 下方时间/操作 -->
            <div
              class="archive-row"
              :class="{
                'is-highlight': String(highlightId) === String(msg.id),
                'is-entering': String(enteringId) === String(msg.id),
              }"
              :data-message-id="msg.id"
              @contextmenu.prevent="openMenu($event, msg)"
              @touchstart.passive="onTouchStart(msg, $event)"
              @touchend.passive="onTouchEnd"
              @touchmove.passive="onTouchEnd"
            >
              <div class="archive-bubble" :class="bubbleClass(msg)">
                <!-- 引用的消息 -->
                <button
                  v-if="msg.quote"
                  type="button"
                  class="archive-quote"
                  title="查看引用的原消息"
                  :data-quote-of="msg.quote.messageId"
                  @click.stop="jumpToMessage(msg.quote.messageId)"
                >
                  <span class="archive-quote-title">{{ quoteTitle(msg.quote) || '引用' }}</span>
                  <span class="archive-quote-body">{{ quoteBody(msg.quote) }}</span>
                  <svg class="archive-quote-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
                </button>

                <!-- 编辑文字 -->
                <div v-if="editingId === msg.id" class="archive-editing">
                  <textarea
                    v-model="editDraft"
                    class="w-full md:w-72 max-w-full h-20 p-2.5 rounded-xl text-gray-900 text-sm outline-none focus:ring-2 focus:ring-primary-300 bg-white/95"
                    data-edit-input
                    @keydown.enter.exact.prevent="submitEdit"
                    @keydown.esc.prevent="editingId = null"
                  ></textarea>
                  <div class="flex justify-end gap-2 mt-1.5">
                    <button type="button" class="archive-edit-btn" @click="editingId = null">取消</button>
                    <button type="button" class="archive-edit-btn is-primary" data-confirm-edit @click="submitEdit">保存</button>
                  </div>
                </div>

                <template v-else>
                  <!-- 图片：单张大图 / 多张宫格 -->
                  <div
                    v-if="imageFiles(msg).length"
                    class="archive-images"
                    :class="'is-' + Math.min(imageFiles(msg).length, 4)"
                    data-archive-image-message
                  >
                    <button
                      v-for="f in imageFiles(msg)"
                      :key="f.id"
                      type="button"
                      class="archive-image"
                      :class="{ 'is-disabled': f.cleared }"
                      :disabled="f.cleared"
                      :title="f.cleared ? '文件已删除' : f.fileName"
                      :aria-label="f.cleared ? f.fileName + '（已删除）' : f.fileName"
                      @click.stop="f.cleared ? null : openImagePreview(msg, f)"
                    >
                      <img
                        v-if="!f.cleared && previewUrls[f.id]"
                        :src="previewUrls[f.id]"
                        :alt="f.fileName"
                        class="block w-full h-full object-cover"
                        data-archive-image-preview
                      />
                      <span v-else-if="!f.cleared" class="archive-image-skeleton" data-archive-image-loading></span>
                      <span v-else class="archive-image-cleared" data-file-cleared>已删除</span>
                    </button>
                  </div>

                  <!-- 视频：点击后在消息内播放 -->
                  <div v-for="f in videoFiles(msg)" :key="'v' + f.id" class="archive-video" :data-video-file="f.id">
                    <video
                      v-if="!f.cleared && videoUrls[f.id]"
                      :src="videoUrls[f.id]"
                      controls
                      playsinline
                      preload="metadata"
                      class="block max-h-72 w-full rounded-2xl bg-black"
                    ></video>
                    <button
                      v-else
                      type="button"
                      class="archive-file is-video"
                      :class="{ 'is-disabled': f.cleared }"
                      :disabled="f.cleared"
                      :title="f.cleared ? '文件已删除' : f.fileName"
                      @click.stop="playVideo(f)"
                    >
                      <span class="archive-play">
                        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 5.8v12.4c0 .8.9 1.3 1.6.9l9.6-6.2c.6-.4.6-1.4 0-1.8L10.1 4.9c-.7-.4-1.6.1-1.6.9z" /></svg>
                      </span>
                      <span class="archive-file-main">
                        <span class="archive-file-name">{{ f.fileName }}</span>
                        <span class="archive-file-meta">{{ f.cleared ? '文件已删除' : formatSize(f.size) + ' · 点击播放' }}</span>
                      </span>
                      <span v-if="f.cleared" class="archive-chip is-deleted" data-file-cleared>已删除</span>
                    </button>
                  </div>

                  <!-- 其它文件：白色卡片，txt / pdf / 音频在线预览，其余下载 -->
                  <div
                    v-for="f in otherFiles(msg)"
                    :key="'o' + f.id"
                    class="archive-file"
                    :class="{ 'is-disabled': f.cleared }"
                    :data-file-bubble="f.id"
                    :title="f.cleared ? '文件已删除' : fileActionLabel(f)"
                    :aria-disabled="f.cleared ? 'true' : null"
                    role="button"
                    :tabindex="f.cleared ? -1 : 0"
                    @click.stop="f.cleared ? null : openFile(f)"
                    @keydown.enter.stop.prevent="f.cleared ? null : openFile(f)"
                  >
                    <FileTypeIcon :name="f.fileName" :mime-type="f.mimeType" size="sm" />
                    <span class="archive-file-main">
                      <span class="archive-file-name">{{ f.fileName }}</span>
                      <span class="archive-file-meta">{{ f.cleared ? '文件已删除' : formatSize(f.size) }}</span>
                    </span>
                    <span v-if="f.cleared" class="archive-chip is-deleted" data-file-cleared>已删除</span>
                    <template v-else>
                      <button
                        type="button"
                        class="archive-chip"
                        title="下载"
                        :data-download-file="f.id"
                        @click.stop="download(f.id)"
                      >下载</button>
                      <span class="archive-chip is-ghost">{{ fileActionLabel(f) }}</span>
                    </template>
                  </div>

                  <!-- 文字内容 -->
                  <div v-if="hasText(msg)" class="archive-text" data-message-text v-html="linkifyText(msg.content)"></div>
                </template>
              </div>

              <!-- 时间 / 已编辑 / 更多操作：悬停或与上一条间隔较大时显示 -->
              <div class="archive-meta" :class="{ 'is-visible': showTime(idx) }">
                <button type="button" class="archive-more" title="复制 / 引用 / 编辑" aria-label="消息操作" @click.stop="openMenuAt($event, msg)">
                  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="15.5" cy="10" r="1.6" /></svg>
                </button>
                <span v-if="msg.editedAt" class="archive-edited" data-msg-edited :title="'编辑于 ' + clockLabel(msg.editedAt)">已编辑</span>
                <span>{{ clockLabel(msg.createdAt) }}</span>
              </div>
            </div>
          </template>

          <!-- 发送中的消息：先以本地内容上屏，文件并发上传并显示实时进度，完成后无缝替换为已保存的消息 -->
          <div
            v-for="group in outgoing"
            :key="group.id"
            class="archive-row is-outgoing"
            :class="{ 'is-failed': group.state === 'failed' }"
            data-upload-message
            :data-upload-state="group.state"
            :data-upload-percent="groupPercent(group)"
          >
            <div class="archive-bubble" :class="{ 'is-media': !group.content && !group.quote, 'is-sending': group.state !== 'failed' }">
              <button
                v-if="group.quote && quoteTargetInfo(group)"
                type="button"
                class="archive-quote"
                @click.stop="jumpToMessage(group.quote.messageId)"
              >
                <span class="archive-quote-title">{{ quoteTitle(quoteTargetInfo(group)) || '引用' }}</span>
                <span class="archive-quote-body">{{ quoteBody(quoteTargetInfo(group)) }}</span>
              </button>

              <div v-if="imageItems(group).length" class="archive-images" :class="'is-' + Math.min(imageItems(group).length, 4)">
                <div v-for="item in imageItems(group)" :key="item.id" class="archive-image" :data-upload-task-percent="Math.round(item.shown)">
                  <img v-if="item.previewUrl" :src="item.previewUrl" alt="" class="block w-full h-full object-cover" />
                  <span class="archive-overlay" :class="{ 'is-error': item.state === 'error' }">
                    <svg v-if="item.state !== 'error'" class="archive-ring" viewBox="0 0 44 44" aria-hidden="true">
                      <circle class="ring-track" cx="22" cy="22" r="18" />
                      <circle class="ring-value" cx="22" cy="22" r="18" :style="{ strokeDashoffset: 113.1 * (1 - item.shown / 100) }" />
                    </svg>
                    <b>{{ item.state === 'error' ? '!' : Math.min(99, Math.round(item.shown)) + '%' }}</b>
                  </span>
                </div>
              </div>

              <div
                v-for="item in fileItems(group)"
                :key="item.id"
                class="archive-file"
                :class="{ 'is-error': item.state === 'error' }"
                :data-upload-task-percent="Math.round(item.shown)"
              >
                <FileTypeIcon :name="item.file.name" :mime-type="item.file.type" size="sm" />
                <span class="archive-file-main">
                  <span class="archive-file-name">{{ item.file.name }}</span>
                  <span class="archive-file-meta">{{ uploadItemLabel(item) }}</span>
                  <span v-if="item.state !== 'done'" class="archive-progress" role="progressbar" :aria-valuenow="Math.round(item.shown)" aria-valuemin="0" aria-valuemax="100">
                    <i :style="{ width: item.shown + '%' }"></i>
                  </span>
                </span>
                <b class="archive-percent" :class="{ 'is-done': item.state === 'done' }">{{ item.state === 'done' ? '✓' : item.state === 'error' ? '!' : Math.min(99, Math.round(item.shown)) + '%' }}</b>
              </div>

              <div v-if="group.content" class="archive-text" data-message-text v-html="linkifyText(group.content)"></div>

              <div class="archive-state">
                <template v-if="group.state === 'failed'">
                  <span class="archive-state-icon is-error" aria-hidden="true">!</span>
                  <span class="archive-state-text">{{ group.error || '发送失败' }}</span>
                  <button type="button" class="archive-state-btn" data-upload-retry @click.stop="retryUploadGroup(group)">重试</button>
                  <button type="button" class="archive-state-btn is-ghost" data-upload-discard @click.stop="discardUploadGroup(group)">移除</button>
                </template>
                <template v-else>
                  <span class="archive-spinner" aria-hidden="true"></span>
                  <span class="archive-state-text">{{ group.state === 'uploading' ? groupSummary(group) : '发送中' }}</span>
                </template>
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

          <div class="archive-composer">
            <textarea
              v-model="draft"
              rows="2"
              :placeholder="isMobile ? '输入消息，可粘贴图片/文件' : '输入消息，Enter 发送，可粘贴图片/文件'"
              data-archive-input
              @input="autoGrow"
              @keydown="onInputKeydown"
            ></textarea>
            <input ref="fileInputEl" type="file" multiple class="hidden" data-archive-file-input @change="onPickFiles" />
            <UploadButton title="添加文件 / 图片（可多选，随消息一起发送）" data-upload-trigger @click="fileInputEl?.click()" />
            <button
              type="button"
              class="shrink-0 h-10 px-4 rounded-xl bg-primary-600 text-white text-sm font-medium shadow-sm hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              :disabled="!canSend"
              data-archive-send
              @click="sendAll"
            >发送</button>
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
            :class="[isFileSelected(file.id) ? 'bg-primary-50' : 'hover:bg-surface-50', { 'is-query-hit': String(fileHighlightId) === String(file.id) }]"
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

    <!-- 图片放大预览弹窗（上一张/下一张/缩放/下载/裁剪/旋转） -->
    <ImagePreviewModal
      :open="previewModal.open"
      :src="previewModal.src"
      :name="previewModal.name"
      :mime-type="previewModal.mimeType"
      :has-prev="previewHasPrev"
      :has-next="previewHasNext"
      :index-label="previewIndexLabel"
      @close="closeImagePreview"
      @prev="stepImagePreview(-1)"
      @next="stepImagePreview(1)"
    />

    <!-- 会话列表右键菜单：置顶 / 重命名 / 删除 -->
    <div
      v-if="convMenu.visible"
      class="fixed z-[95] w-36 py-1 rounded-lg border border-surface-200 bg-white shadow-xl text-xs text-gray-700"
      :style="{ left: convMenu.left + 'px', top: convMenu.top + 'px' }"
      data-archive-conv-menu
      @click.stop
      @contextmenu.prevent
    >
      <button
        type="button"
        class="w-full px-3 py-2 text-left hover:bg-surface-100 flex items-center gap-2"
        data-conv-menu-pin
        @click="toggleConvPinned(convMenu.conv)"
      >{{ convMenu.conv?.pinned ? '☆ 取消置顶' : '★ 置顶会话' }}</button>
      <button
        type="button"
        class="w-full px-3 py-2 text-left hover:bg-surface-100 flex items-center gap-2"
        data-conv-menu-rename
        @click="startConvRename(convMenu.conv)"
      >✎ 重命名</button>
      <button
        type="button"
        class="w-full px-3 py-2 text-left text-red-600 hover:bg-red-50 flex items-center gap-2"
        data-conv-menu-delete
        @click="removeConversation(convMenu.conv?.id)"
      >✕ 删除</button>
    </div>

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
import { useRoute, useRouter } from 'vue-router'
import archiveApi, { triggerBrowserDownload } from '../api/messageArchive'
import { CHAT_BACKGROUNDS, ARCHIVE_BUBBLE_STYLES, getChatBackgroundId, setChatBackgroundId, getArchiveBubbleStyle, setArchiveBubbleStyle, chatBackgroundStyle } from '../utils/chatBackground'
import FileTypeIcon from '../components/common/FileTypeIcon.vue'
import ImagePreviewModal from '../components/common/ImagePreviewModal.vue'
import FilePreviewModal from '../components/common/FilePreviewModal.vue'
import UploadButton from '../components/common/UploadButton.vue'
import { getFileTypeInfo, isImageFile } from '../utils/fileType'
import {
  getOutgoingGroups, getUploadRevision, configureArchiveUploadHooks,
  enqueueUploadGroup, retryUploadGroup, discardUploadGroup,
} from '../composables/useArchiveUploads'
import { linkifyText } from '../utils/linkify'
import { applyFilesCleared } from '../utils/archiveFiles'
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
const route = useRoute()
const router = useRouter()
/** 由全局搜索带 query 跳转时的目标高亮（会话 / 文件） */
const convHighlightId = ref(null)
const fileHighlightId = ref(null)
let convHighlightTimer = 0
let fileHighlightTimer = 0
const queryApplied = { mounted: false }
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
/** 输入框中待发送的文件（含图片预览） */
const pendingFiles = ref([])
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

// 对话背景样式（与 AI 对话共用主题与持久化）
const bgMenuOpen = ref(false)
const bgId = ref(getChatBackgroundId())
const bubbleStyle = ref(getArchiveBubbleStyle())
const chatBgStyle = computed(() => chatBackgroundStyle(bgId.value))
function pickBackground(id) {
  bgId.value = id
  setChatBackgroundId(id)
}
function pickBubbleStyle(style) {
  bubbleStyle.value = style
  setArchiveBubbleStyle(style)
}
function onBgDocClick(event) {
  if (convMenu.visible && !event.target?.closest?.('[data-archive-conv-menu]')) closeConvMenu()
  if (!bgMenuOpen.value) return
  if (!event.target?.closest?.('[data-chat-bg-menu]')) bgMenuOpen.value = false
}
const columnsEl = ref(null)
const convWidth = ref(240)
const fileWidth = ref(260)
const resizing = ref(null)

/** 会话名称编辑状态 */
const editingConvId = ref(null)
const convTitleDraft = ref('')
const convInputEl = ref(null)

/** 会话列表拖拽排序与右键菜单状态 */
const convDragId = ref(null)
const convDropId = ref(null)
const convSuppressClick = ref(false)
const convMenu = reactive({ visible: false, conv: null, left: 0, top: 0 })
let convDrag = null
let convSuppressTimer = 0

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
/** 文件从右侧文件列表删除后，同步消息气泡内对应文件为「已删除」并关闭其预览 */
function markMessageFilesCleared(ids) {
  const wanted = new Set(Array.from(ids || [], String))
  if (!wanted.size) return
  applyFilesCleared(messages.value, wanted)
  applyFilesCleared(searchResults.value, wanted)
  if (previewModal.open && wanted.has(String(previewModal.fileId))) closeImagePreview()
  if (filePreview.open && wanted.has(String(filePreview.file?.id))) {
    filePreview.open = false
    filePreview.file = null
  }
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
  return ['pdf', 'text', 'audio', 'word', 'excel', 'markdown', 'json', 'config', 'code'].includes(key) ? '预览' : '下载'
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
/** 发送中的消息：先以本地内容上屏，文件并发上传并显示实时进度，完成后替换为已保存的消息 */
/** 与页面生命周期解耦的全局上传队列（切换页面后继续上传、返回仍可见） */
const outgoing = getOutgoingGroups()
const groupPercent = (group) => (group.items.length ? Math.round(group.items.reduce((sum, t) => sum + t.shown, 0) / group.items.length) : 100)
const imageItems = (group) => group.items.filter((t) => isImageFile(t.file.name, t.file.type))
const fileItems = (group) => group.items.filter((t) => !isImageFile(t.file.name, t.file.type))
function uploadItemLabel(item) {
  if (item.state === 'queued') return `${formatSize(item.total)} · 等待上传`
  if (item.state === 'error') return item.error || '上传失败'
  if (item.state === 'done') return `${formatSize(item.total)} · 已上传`
  const parts = [`${formatSize(item.loaded)} / ${formatSize(item.total)}`]
  if (item.speed > 0) parts.push(`${formatSize(item.speed)}/s`)
  if (item.eta > 0 && item.eta < 600) parts.push(`剩余 ${Math.max(1, Math.round(item.eta))} 秒`)
  return parts.join(' · ')
}
function groupSummary(group) {
  const total = group.items.length
  const done = group.items.filter((t) => t.state === 'done').length
  return total > 1 ? `上传中 ${done}/${total}` : '上传中'
}
/** 发送中消息上展示的引用（发送时已快照，不随输入区变化） */
const quoteTargetInfo = (group) => group.quoteInfo || null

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
  }
  previewModal.open = true
  previewModal.fileId = target.id
  previewModal.src = previewUrls[target.id] || ''
  previewModal.name = target.fileName
  previewModal.mimeType = target.mimeType
}

/** 当前会话/文件范围内的全部图片，用于预览弹窗上一张 / 下一张 */
const previewImages = computed(() => files.value.filter((f) => !f.cleared && fileKind(f) === 'image'))
const previewIndex = computed(() => previewImages.value.findIndex((f) => String(f.id) === String(previewModal.fileId)))
const previewHasPrev = computed(() => previewIndex.value > 0)
const previewHasNext = computed(() => previewIndex.value >= 0 && previewIndex.value < previewImages.value.length - 1)
const previewIndexLabel = computed(() => (
  previewIndex.value >= 0 ? `${previewIndex.value + 1} / ${previewImages.value.length}` : ''
))
function stepImagePreview(delta) {
  const next = previewImages.value[previewIndex.value + delta]
  if (!next) return
  openImagePreview(null, next)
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
  if (['video', 'pdf', 'text', 'audio', 'word', 'excel', 'markdown', 'json', 'config', 'code'].includes(key)) {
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
    markMessageFilesCleared(clearedSet)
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
    const conv = data.conversation
    conversations.value.unshift(conv)
    await openConversation(conv.id)
    draft.value = ''
    // 与 Markdown On 新增目录一致：创建后立即在列表中内联编辑会话名称（默认标题已选中，直接输入覆盖）
    if (isMobile.value) mobilePane.value = 'convs'
    startConvRename(conv)
    flash('会话已创建，可直接修改名称')
  } catch (err) {
    flash('创建失败：' + err.message, true)
  }
}

async function removeConversation(id) {
  closeConvMenu()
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

function sortPinnedFirst(list) {
  return [...list.filter((c) => c.pinned), ...list.filter((c) => !c.pinned)]
}
function closeConvMenu() {
  convMenu.visible = false
  convMenu.conv = null
}
function openConvMenu(ev, conv) {
  convMenu.conv = conv
  convMenu.left = Math.max(8, Math.min(ev.clientX || 0, window.innerWidth - 160))
  convMenu.top = Math.max(8, Math.min(ev.clientY || 0, window.innerHeight - 130))
  convMenu.visible = true
}
async function toggleConvPinned(conv) {
  closeConvMenu()
  if (!conv) return
  try {
    const next = !conv.pinned
    const data = await archiveApi.setConversationPinned(conv.id, next)
    const idx = conversations.value.findIndex((c) => String(c.id) === String(conv.id))
    if (idx !== -1) conversations.value.splice(idx, 1, data?.conversation || { ...conv, pinned: next })
    conversations.value = sortPinnedFirst(conversations.value)
    try { await archiveApi.reorderConversations(conversations.value.map((c) => c.id)) } catch (_) {}
    flash(next ? '会话已置顶' : '已取消置顶')
  } catch (err) {
    flash('操作失败：' + err.message, true)
  }
}
function onConvPointerDown(ev, conv) {
  closeConvMenu()
  if (ev.button !== 0 || editingConvId.value === conv.id) return
  if (ev.target?.closest?.('button, input')) return
  convDrag = { id: conv.id, sx: ev.clientX, sy: ev.clientY, active: false }
  window.addEventListener('pointermove', onConvPointerMove)
  window.addEventListener('pointerup', onConvPointerUp)
}
function onConvPointerMove(ev) {
  if (!convDrag) return
  if (!convDrag.active) {
    if (Math.hypot(ev.clientX - convDrag.sx, ev.clientY - convDrag.sy) < 5) return
    convDrag.active = true
    convDragId.value = convDrag.id
    convSuppressClick.value = true
  }
  const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-conversation-id]')
  const overId = el?.getAttribute('data-conversation-id')
  convDropId.value = overId || null
  if (!overId || String(overId) === String(convDrag.id)) return
  const from = conversations.value.findIndex((c) => String(c.id) === String(convDrag.id))
  const to = conversations.value.findIndex((c) => String(c.id) === String(overId))
  if (from < 0 || to < 0 || from === to) return
  // 置顶会话始终在普通会话之前
  if (!!conversations.value[from].pinned !== !!conversations.value[to].pinned) return
  const list = conversations.value.slice()
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  conversations.value = list
}
async function onConvPointerUp() {
  window.removeEventListener('pointermove', onConvPointerMove)
  window.removeEventListener('pointerup', onConvPointerUp)
  const drag = convDrag
  convDrag = null
  convDragId.value = null
  convDropId.value = null
  if (!drag?.active) return
  clearTimeout(convSuppressTimer)
  convSuppressTimer = setTimeout(() => { convSuppressClick.value = false }, 160)
  try { await archiveApi.reorderConversations(conversations.value.map((c) => c.id)) } catch (_) {}
}
function cleanupConvDrag() {
  window.removeEventListener('pointermove', onConvPointerMove)
  window.removeEventListener('pointerup', onConvPointerUp)
  convDrag = null
  clearTimeout(convSuppressTimer)
}

function startConvRename(conv) {
  closeConvMenu()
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

/* ---------------- 发送（先上屏，再上传 / 落库） ---------------- */

/** 粘贴的图片 / 文件没有名字时，用时间戳生成文件名 */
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

/** 添加待发送文件（来自粘贴或选择）到输入框预览区：一次性写入，选中后立即展示 */
function addPendingFiles(fileList) {
  const list = Array.from(fileList || [])
  if (!list.length) return 0
  const stamp = formatTimestampForName()
  const next = []
  let skipped = 0
  for (const raw of list) {
    if (!raw) continue
    if (raw.size > 10 * 1024 * 1024 * 1024) {
      flash(`「${raw.name || '文件'}」超过 10GB 限制`, true)
      skipped += 1
      continue
    }
    let file = raw
    const isImg = isImageFile(raw.name, raw.type)
    if (!file.name || file.name === 'image.png' || /^blob$/i.test(file.name)) {
      const suffix = isImg ? extFromMime(file.type) : 'bin'
      const base = isImg ? '粘贴图片' : '粘贴文件'
      try {
        file = new File([raw], `${base}-${stamp}.${suffix}`, {
          type: raw.type || (isImg ? 'image/png' : 'application/octet-stream'),
        })
      } catch (_) {
        file = raw
      }
    }
    next.push({
      id: `pf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: isImg ? URL.createObjectURL(file) : '',
    })
  }
  if (next.length) {
    pendingFiles.value = [...pendingFiles.value, ...next]
    if (!skipped) flash(`已添加 ${next.length} 个文件，点击「发送」或按 Enter 一起发送`)
  }
  return next.length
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

/** 输入框回车：电脑 Enter 发送；Shift+Enter / Ctrl+Enter（或 ⌘+Enter）均执行换行；手机软键盘 Enter 换行，用「发送」按钮发送 */
function onInputKeydown(event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || event.shiftKey)) {
    // 不阻止默认行为，让 textarea 原生插入换行
    return
  }
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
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
function resetComposerHeight() {
  nextTick(() => {
    const el = document.querySelector('[data-archive-input]')
    if (el) el.style.height = 'auto'
  })
}

/** 是否可以发送：输入框有文字或有待发送文件 */
const canSend = computed(() => !!activeId.value && (!!draft.value.trim() || pendingFiles.value.length > 0))

/** 列表是否停在底部附近（用户往上翻看历史时不强制拉到底） */
function isNearBottom() {
  const el = listEl.value
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 90
}
function scrollToBottom(smooth = false) {
  nextTick(() => {
    const el = listEl.value
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  })
}

/* 全局上传管理器回调：页面卸载后上传仍继续，回调在页面存在时接管本地状态刷新 */
configureArchiveUploadHooks({
  onCommit: (group, message) => {
    for (const item of group.items) {
      if (item.previewUrl && item.fileId) {
        if (previewUrls[item.fileId]) revokePreview(item.fileId)
        previewUrls[item.fileId] = item.previewUrl
        delete previewFailed[item.fileId]
        item.previewUrl = ''
      }
    }
    if (String(activeId.value) === String(group.convId)) {
      messages.value.push(message)
      markEntering(message.id)
      scrollToBottom(true)
    }
  },
  onRefresh: () => {
    loadConversations().catch(() => {})
    loadFiles().catch(() => {})
  },
})

/**
 * 发送：输入框文字 + 待发送文件（多个文件合并为一条消息）+ 引用。
 * 点击后立即清空输入区并把消息以「发送中」状态上屏，之后的上传不阻塞继续输入和发送下一条。
 */
function sendAll() {
  const convId = activeId.value
  if (!convId) return
  const content = draft.value.trim()
  const picked = pendingFiles.value.splice(0)
  const quote = quoteTarget.value
  if (!content && !picked.length) return
  if (quote) quoteTarget.value = null
  draft.value = ''
  resetComposerHeight()
  const group = reactive({
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    convId,
    content,
    quote: quote ? { messageId: quote.messageId } : null,
    quoteInfo: quote ? { ...quote } : null,
    state: 'uploading',
    error: '',
    ready: picked.length === 0,
    discarded: false,
    resolveReady: null,
    items: picked.map((pf) => ({
      id: pf.id,
      file: pf.file,
      previewUrl: pf.previewUrl,
      state: 'queued',
      percent: 0,
      shown: 0,
      loaded: 0,
      total: pf.file.size,
      speed: 0,
      eta: 0,
      lastT: 0,
      lastLoaded: 0,
      fileId: null,
      error: '',
      aborted: false,
      xhr: null,
    })),
  })
  scrollToBottom(true)
  enqueueUploadGroup(group)
}

/** 新消息进入时的轻量上浮动画 */
const enteringId = ref(null)
let enteringTimer = null
function markEntering(id) {
  enteringId.value = String(id)
  clearTimeout(enteringTimer)
  enteringTimer = setTimeout(() => {
    if (enteringId.value === String(id)) enteringId.value = null
  }, 600)
}

async function download(id) {
  try {
    const inMsg = msgFiles({ fileId: id })[0]
    const name = (inMsg && inMsg.fileName !== '文件' && inMsg.fileName) || fileById(id)?.name || ''
    // 只换短时票据后立刻触发浏览器原生下载，由浏览器接管大文件流式下载与进度展示
    await triggerBrowserDownload(id, name)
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
/** 点击气泡下方的「···」：在按钮下方弹出菜单 */
function openMenuAt(event, msg) {
  const rect = event.currentTarget?.getBoundingClientRect?.()
  if (!rect) return
  openMenu({ clientX: rect.left + rect.width / 2, clientY: rect.bottom + 2 }, msg)
}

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
/** 把任意图片 Blob 统一转为 PNG：Chrome 的异步剪贴板只接受 image/png（JPEG 直接写入会报 not supported） */
async function blobToPng(blob) {
  if (!blob) throw new Error('图片内容为空')
  if ((blob.type || '').toLowerCase() === 'image/png') return blob
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('图片解析失败'))
      el.src = url
    })
    const width = img.naturalWidth || img.width
    const height = img.naturalHeight || img.height
    if (!width || !height) throw new Error('图片尺寸无效')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('画布不可用')
    ctx.drawImage(img, 0, 0, width, height)
    const png = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('转换为 PNG 失败'))), 'image/png')
    })
    return png
  } finally {
    try { URL.revokeObjectURL(url) } catch (_) {}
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
      const png = await blobToPng(blob)
      payloads.push(new ClipboardItem({ 'image/png': png }))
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

/* ---------------- 气泡样式 / 时间分组 ---------------- */

/** 纯图片（或视频）消息：气泡收紧成相册样式 */
function bubbleClass(msg) {
  return {
    'is-media': !hasText(msg) && !msg.quote && msgFiles(msg).length > 0 && otherFiles(msg).length === 0,
  }
}
function sameDay(a, b) {
  const x = new Date(a)
  const y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}
function showDayDivider(idx) {
  return idx === 0 || !sameDay(messages.value[idx - 1].createdAt, messages.value[idx].createdAt)
}
function dayLabel(iso) {
  const d = new Date(iso)
  const now = new Date()
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  const md = `${d.getMonth() + 1}月${d.getDate()}日 周${week}`
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}年${md}`
}
const TIME_GAP_MS = 5 * 60 * 1000
/** 与上一条间隔超过 5 分钟、或是最后一条时显示时间；其余时间悬停显示 */
function showTime(idx) {
  if (idx === messages.value.length - 1 && !outgoing.length) return true
  if (idx === 0) return true
  const cur = new Date(messages.value[idx].createdAt).getTime()
  const prev = new Date(messages.value[idx - 1].createdAt).getTime()
  return cur - prev > TIME_GAP_MS
}
function clockLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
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

function cssEscape(v) {
  try { return window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, '\\$&') } catch (_) { return String(v) }
}
function markConvHighlight(id) {
  clearTimeout(convHighlightTimer)
  convHighlightId.value = String(id)
  convHighlightTimer = setTimeout(() => { convHighlightTimer = 0; convHighlightId.value = null }, 2600)
}
function markFileHighlight(id) {
  clearTimeout(fileHighlightTimer)
  fileHighlightId.value = String(id)
  fileHighlightTimer = setTimeout(() => { fileHighlightTimer = 0; fileHighlightId.value = null }, 2800)
}
/** 消费全局搜索带来的 ?conv=&file=&hl=：打开对应会话 / 定位文件并高亮，然后清理地址栏 query */
async function applyRouteQuery() {
  const q = route.query || {}
  const convId = q.conv != null ? String(q.conv) : ''
  const fileId = q.file != null ? String(q.file) : ''
  const hl = q.hl != null ? String(q.hl) : ''
  if (!convId && !fileId && !hl) return
  try {
    if (!conversations.value.length) await loadConversations()
    if (convId && conversations.value.some((c) => String(c.id) === convId)) {
      if (String(activeId.value) !== convId) await openConversation(convId)
      else if (!files.value.length) await loadFiles()
      markConvHighlight(convId)
      if (isMobile.value && !fileId) mobilePane.value = 'chat'
      await nextTick()
      const row = document.querySelector(`[data-archive-conv-list] [data-conversation-id="${cssEscape(convId)}"]`)
      row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    }
    if (fileId) {
      fileQuery.value = ''
      if (!files.value.some((f) => String(f.id) === fileId)) {
        fileScope.value = 'all'
        await loadFiles()
      }
      if (isMobile.value) mobilePane.value = 'files'
      await nextTick()
      const row = document.querySelector(`[data-files-panel] [data-file-id="${cssEscape(fileId)}"]`)
      if (row) {
        row.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        markFileHighlight(fileId)
      }
    }
  } finally {
    if (route.query && Object.keys(route.query).length) {
      router.replace({ path: route.path, query: {} }).catch(() => {})
    }
  }
}
watch(() => [route.query.conv, route.query.file, route.query.hl], () => {
  if (queryApplied.mounted) applyRouteQuery()
})

onMounted(() => {
  queryApplied.mounted = true
  loadConversations().then(() => applyRouteQuery()).catch(() => {})
  window.addEventListener('mousedown', onGlobalDown)
  document.addEventListener('click', onBgDocClick)
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('paste', onWindowPaste)
})
onUnmounted(() => {
  queryApplied.mounted = false
  clearTimeout(convHighlightTimer)
  clearTimeout(fileHighlightTimer)
  stopResize()
  cleanupConvDrag()
  closeConvMenu()
  window.removeEventListener('mousedown', onGlobalDown)
  document.removeEventListener('click', onBgDocClick)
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
  // 不中断正在进行的上传，也不停止全局进度循环；仅解除当前页面回调
  configureArchiveUploadHooks({ onCommit: null, onRefresh: null })
})
</script>

<style scoped>
/* ================= 聊天区 ================= */
.archive-chat {
  background-color: var(--bg);
}
/* 深色背景主题下保持可读性（气泡仍为白底） */
.archive-chat[data-chat-dark="true"] .archive-empty .text-gray-500,
.archive-chat[data-chat-dark="true"] .archive-empty .text-gray-400 {
  color: #cbd5e1;
}
.archive-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding-bottom: 24px;
}
.archive-empty-icon {
  width: 58px;
  height: 58px;
  margin-bottom: 8px;
  border-radius: 20px;
  background: var(--panel);
  color: var(--faint);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 24px -12px rgba(30, 41, 80, 0.25);
}
.archive-empty-icon svg { width: 30px; height: 30px; }

/* 日期分隔 */
.archive-day {
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 12px 0 8px;
}
.archive-day:first-child { margin-top: 0; }
.archive-day span {
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--faint);
  padding: 3px 11px;
  border-radius: 999px;
  background: var(--panel);
  box-shadow: 0 1px 2px rgba(30, 41, 80, 0.06);
}

/* 一条消息：气泡在上，时间/操作在下，都在正常文档流里，彻底避免与下一条气泡重叠 */
.archive-row {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  margin-top: 3px;
  padding-bottom: 0;
}
.archive-row.is-entering { animation: archive-in 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both; }

/* 气泡：沿用 AI 对话主题的浅灰底深色文字与左侧尾角 */
.archive-bubble {
  position: relative;
  max-width: min(78%, 620px);
  min-width: 0;
  padding: 5px 10px 6px;
  border-radius: 16px 16px 16px 4px;
  color: var(--chat-ai-text, #111827);
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  background: var(--chat-ai-bg, #f1f5f9);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  transition: box-shadow 0.25s ease, transform 0.25s ease, filter 0.25s ease, opacity 0.25s ease;
}
.archive-bubble::before {
  content: '';
  position: absolute;
  left: -5px;
  bottom: 3px;
  width: 0;
  height: 0;
  border-top: 5px solid transparent;
  border-right: 7px solid var(--chat-ai-bg, #f1f5f9);
  border-bottom: 2px solid transparent;
}
.archive-bubble.is-media { padding: 4px; border-radius: 18px 18px 18px 5px; }
.archive-bubble.is-sending { opacity: 0.92; }
.archive-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.archive-text :deep(a) {
  color: inherit;
  text-decoration: underline;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 2px;
  cursor: pointer;
}
/* 气泡内多元素间距：首个元素不额外留白，文字跟在文件/图片后保持小间距 */
.archive-bubble > .archive-text:not(:first-child) { margin-top: 5px; }
.archive-bubble > .archive-file:first-child { margin-top: 0; }
.archive-bubble > .archive-images + .archive-text,
.archive-bubble > .archive-video + .archive-text { margin-top: 5px; }

/* 时间 / 已编辑 / 更多：紧贴气泡下方、占位固定高度（不悬浮、不遮挡） */
.archive-meta {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 16px;
  margin-top: 1px;
  padding-right: 3px;
  font-size: 10.5px;
  line-height: 16px;
  color: var(--faint);
  opacity: 0;
  transform: translateY(2px);
  transition: opacity 0.2s ease, transform 0.2s ease;
  pointer-events: none;
  user-select: none;
}
.archive-meta.is-visible,
.archive-row:hover .archive-meta,
.archive-row:focus-within .archive-meta {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}
.archive-edited { color: var(--faint); }
.archive-more {
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 5px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--faint);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.archive-more:hover { background: var(--elev2); color: var(--dr-accent-text); }
.archive-more svg { width: 13px; height: 13px; }

/* 引用：与浅灰气泡协调的轻量引用块（紧凑留白） */
.archive-quote {
  position: relative;
  display: block;
  width: 100%;
  margin-bottom: 4px;
  padding: 4px 22px 4px 9px;
  border: 0;
  border-left: 2.5px solid rgba(100, 116, 139, 0.55);
  border-radius: 10px;
  background: rgba(100, 116, 139, 0.12);
  color: inherit;
  text-align: left;
  cursor: pointer;
  backdrop-filter: blur(4px);
  transition: background 0.15s ease;
}
.archive-quote:hover { background: rgba(100, 116, 139, 0.2); }
.archive-quote-title { display: block; font-size: 10.5px; line-height: 1.3; opacity: 0.75; }
.archive-quote-body {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.4;
  opacity: 0.96;
}
.archive-quote-arrow {
  position: absolute;
  right: 7px;
  top: 50%;
  width: 13px;
  height: 13px;
  transform: translateY(-50%);
  opacity: 0.6;
}

/* 经典气泡样式：深底白字（蓝底白字，原消息留存经典样式） */
.archive-chat[data-bubble-style="classic"] .archive-bubble {
  color: #fff;
  background: var(--chat-user-bg, linear-gradient(140deg, #4c8cf8 0%, #3b6cf6 48%, #5b5bef 100%));
  border-radius: 18px 18px 18px 6px;
  box-shadow: 0 2px 8px -2px rgba(59, 108, 246, 0.35);
}
.archive-chat[data-bubble-style="classic"] .archive-bubble::before {
  border-right-color: var(--chat-user-tail, #3b6cf6);
}
.archive-chat[data-bubble-style="classic"] .archive-quote {
  border-left-color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
}
.archive-chat[data-bubble-style="classic"] .archive-quote:hover {
  background: rgba(255, 255, 255, 0.26);
}
.archive-chat[data-bubble-style="classic"] .archive-text :deep(a) {
  color: #fff;
}

/* 图片：单张原图，多张宫格 */
.archive-images { display: grid; gap: 4px; max-width: 100%; }
.archive-images.is-1 { grid-template-columns: minmax(0, 1fr); width: fit-content; max-width: 320px; }
.archive-images.is-2,
.archive-images.is-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); width: 300px; max-width: 100%; }
.archive-images.is-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 320px; max-width: 100%; }
.archive-images.is-3 .archive-image { aspect-ratio: auto; height: 104px; }
.archive-image {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 14px;
  overflow: hidden;
  background: rgba(100, 116, 139, 0.12);
  cursor: zoom-in;
}
.archive-images:not(.is-1) .archive-image { aspect-ratio: 1 / 1; }
.archive-images.is-1 .archive-image img { width: auto; height: auto; max-width: 100%; max-height: 320px; object-fit: contain; }
.archive-image-skeleton {
  display: block;
  position: absolute;
  inset: 0;
  min-height: 120px;
  background: linear-gradient(100deg, rgba(100, 116, 139, 0.1) 30%, rgba(100, 116, 139, 0.24) 50%, rgba(100, 116, 139, 0.1) 70%);
  background-size: 200% 100%;
  animation: archive-shimmer 1.3s linear infinite;
}
.archive-image-cleared {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 4 / 3;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--muted);
  background: rgba(100, 116, 139, 0.1);
}
.archive-image.is-disabled { cursor: default; }
.archive-image.is-disabled:hover { transform: none; }
.archive-video { max-width: 100%; }

/* 文件卡片：气泡内的白色卡片 */
.archive-file {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  margin-top: 5px;
  padding: 7px 9px;
  border: 0;
  border-radius: 13px;
  background: var(--panel);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(20, 30, 70, 0.08);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.archive-file:first-child { margin-top: 0; }
.archive-images + .archive-file,
.archive-file + .archive-file,
.archive-file + .archive-text,
.archive-images + .archive-text,
.archive-video + .archive-text { margin-top: 6px; }
.archive-file:hover { transform: translateY(-1px); box-shadow: 0 8px 16px -10px rgba(20, 30, 70, 0.4); }
.archive-file.is-disabled { cursor: default; opacity: 0.72; }
.archive-file.is-disabled:hover { transform: none; box-shadow: 0 1px 2px rgba(20, 30, 70, 0.08); }
.archive-file.is-disabled .archive-file-name { color: var(--muted); text-decoration: line-through; }
.archive-file.is-disabled .archive-file-meta { color: var(--muted); }
.archive-file-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.archive-file-name {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.archive-file-meta { font-size: 11px; line-height: 1.5; color: var(--faint); }
.archive-chip {
  flex-shrink: 0;
  padding: 2px 9px;
  border: 0;
  border-radius: 8px;
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease;
}
.archive-chip:hover { background: var(--dr-accent-soft); }
.archive-chip.is-ghost { background: transparent; color: var(--faint); }
.archive-chip.is-deleted {
  background: rgba(239, 68, 68, 0.12);
  color: var(--danger);
  cursor: default;
  font-weight: 600;
}
.archive-chip.is-deleted:hover { background: rgba(239, 68, 68, 0.12); }
.archive-play {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--dr-accent-solid), var(--dr-accent-solid));
  color: #fff;
}
.archive-play svg { width: 20px; height: 20px; margin-left: 2px; }

/* 编辑 */
.archive-edit-btn {
  padding: 3px 11px;
  border: 0;
  border-radius: 8px;
  background: rgba(100, 116, 139, 0.14);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.archive-edit-btn:hover { background: rgba(100, 116, 139, 0.22); }
.archive-edit-btn.is-primary { background: var(--panel); color: var(--dr-accent-text); font-weight: 600; }
.archive-edit-btn.is-primary:hover { background: var(--dr-accent-soft); }

/* 发送中 / 失败 */
.archive-state {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 7px;
  font-size: 11px;
  line-height: 18px;
  color: var(--muted);
}
.archive-state-text { min-width: 0; }
.archive-spinner {
  flex-shrink: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgba(100, 116, 139, 0.28);
  border-top-color: #64748b;
  animation: archive-spin 0.8s linear infinite;
}
.archive-state-icon {
  flex-shrink: 0;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #fee2e2;
  color: var(--danger);
  font-size: 10px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}
.archive-row.is-failed .archive-bubble {
  box-shadow:
    0 0 0 2px rgba(239, 68, 68, 0.65),
    0 8px 18px -12px rgba(15, 23, 42, 0.35);
}
.archive-row.is-failed .archive-state-text { color: var(--danger); }
.archive-state-btn {
  flex-shrink: 0;
  padding: 2px 10px;
  border: 0;
  border-radius: 8px;
  background: var(--panel);
  color: var(--dr-accent-text);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, background 0.15s ease;
}
.archive-state-btn:hover { transform: translateY(-1px); background: var(--dr-accent-soft); }
.archive-state-btn.is-ghost { background: rgba(255, 255, 255, 0.18); color: #fff; }
.archive-state-btn.is-ghost:hover { background: rgba(255, 255, 255, 0.28); }

/* 上传进度 */
.archive-progress {
  display: block;
  height: 4px;
  margin-top: 5px;
  border-radius: 999px;
  background: #eef0f6;
  overflow: hidden;
}
.archive-progress i {
  position: relative;
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--dr-accent-solid), #8b5cf6);
}
.archive-progress i::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, var(--panel), transparent);
  transform: translateX(-100%);
  animation: archive-sweep 1.2s linear infinite;
}
.archive-percent {
  flex-shrink: 0;
  min-width: 36px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--dr-accent-text);
}
.archive-percent.is-done { color: #16a34a; }
.archive-file.is-error .archive-percent { color: var(--danger); }
.archive-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(17, 24, 39, 0.46);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.archive-overlay.is-error { background: rgba(185, 28, 28, 0.62); font-size: 16px; }
.archive-ring { position: absolute; width: 38px; height: 38px; transform: rotate(-90deg); }
.archive-ring circle { fill: none; stroke-width: 3.5; }
.ring-track { stroke: rgba(255, 255, 255, 0.28); }
.ring-value {
  stroke: #fff;
  stroke-linecap: round;
  stroke-dasharray: 113.1;
  transition: stroke-dashoffset 0.15s linear;
}

/* 会话列表拖拽排序视觉反馈 */
[data-conversation-id].is-dragging { opacity: .55; box-shadow: 0 0 0 1px var(--primary-500, #3b82f6); z-index: 2; }
[data-conversation-id].is-drop-target { box-shadow: inset 0 2px 0 var(--primary-500, #3b82f6); }
[data-conversation-id] { touch-action: manipulation; user-select: none; }

/* 点击引用 / 搜索结果后原消息的高亮：金色光圈扩散 + 轻微放大 */
.archive-row.is-highlight .archive-bubble { animation: archive-flash 1.7s cubic-bezier(0.2, 0.7, 0.2, 1) both; }

/* 输入区 */
.archive-composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 6px 6px 6px 12px;
  border-radius: 18px;
  background: var(--panel);
  box-shadow: 0 0 0 1px #e2e8f0, 0 2px 6px -2px rgba(30, 41, 80, 0.08);
  transition: box-shadow 0.2s ease;
}
.archive-composer:focus-within { box-shadow: 0 0 0 2px rgba(59, 108, 246, 0.55), 0 6px 18px -8px rgba(59, 108, 246, 0.35); }
.archive-composer textarea {
  flex: 1;
  min-width: 0;
  padding: 7px 0;
  border: 0;
  background: transparent;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text);
  outline: none;
  resize: none;
  max-height: 160px;
}
.archive-send {
  flex-shrink: 0;
  height: 38px;
  min-width: 68px;
  padding: 0 16px;
  border: 0;
  border-radius: 13px;
  background: linear-gradient(135deg, var(--dr-accent-solid), var(--dr-accent-solid));
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: 0 6px 14px -6px rgba(59, 108, 246, 0.7);
  transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.2s ease;
}
.archive-send:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 10px 18px -6px rgba(59, 108, 246, 0.75); }
.archive-send:active:not(:disabled) { transform: translateY(0); }
.archive-send:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }

.archive-menu-item {
  @apply w-full text-left px-3.5 py-2 text-[13px] text-gray-700 hover:bg-surface-50 active:bg-surface-100 transition-colors;
}
.archive-menu-danger {
  @apply text-red-500 hover:bg-red-50;
}

@media (max-width: 767px) {
  .archive-bubble { max-width: 86%; }
  .archive-images.is-2, .archive-images.is-4 { width: 250px; }
  .archive-images.is-3 { width: 260px; }
}

@keyframes archive-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: none; }
}
@keyframes archive-spin { to { transform: rotate(360deg); } }
@keyframes archive-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
@keyframes archive-sweep {
  to { transform: translateX(100%); }
}
@keyframes archive-flash {
  0% {
    box-shadow: 0 1px 2px rgba(29, 60, 150, 0.16), 0 10px 24px -12px rgba(43, 76, 190, 0.6);
    transform: scale(1);
    filter: none;
  }
  14% {
    box-shadow:
      0 0 0 5px rgba(251, 191, 36, 0.6),
      0 0 0 15px rgba(251, 191, 36, 0.2),
      0 12px 30px -10px rgba(251, 191, 36, 0.55);
    transform: scale(1.018);
    filter: brightness(1.1) saturate(1.08);
  }
  55% {
    box-shadow:
      0 0 0 5px rgba(251, 191, 36, 0.38),
      0 0 0 15px rgba(251, 191, 36, 0.08),
      0 12px 30px -10px rgba(251, 191, 36, 0.25);
    transform: scale(1.008);
    filter: brightness(1.05);
  }
  100% {
    box-shadow: 0 1px 2px rgba(29, 60, 150, 0.16), 0 10px 24px -12px rgba(43, 76, 190, 0.6);
    transform: scale(1);
    filter: none;
  }
}
</style>
