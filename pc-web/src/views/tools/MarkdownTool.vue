<template>
  <div ref="layoutEl" class="h-full flex overflow-hidden bg-white relative" :data-md-tree-hidden="treeHidden ? 'true' : 'false'">
    <!-- ==================== 左侧：文件树 ==================== -->
    <aside
      v-show="!treeHidden"
      class="shrink-0 min-w-0 flex flex-col bg-surface-50 border-r border-surface-200 overflow-hidden"
      :style="{ width: isMobile ? '100%' : leftWidth + 'px' }"
      data-md-tree
    >
      <div class="shrink-0 px-3 pt-3 pb-2.5 border-b border-surface-200/70 bg-surface-50/70" data-md-tree-head>
        <div class="flex items-center justify-between gap-2">
          <h1 class="text-[15px] font-semibold text-surface-900 truncate tracking-tight">Markdown On</h1>
          <button
            type="button"
            class="md-tree-btn-icon"
            title="收起列表"
            aria-label="收起列表"
            data-md-tree-hide
            @click="treeHidden = true"
          >◂</button>
        </div>
        <div class="relative mt-2.5">
          <svg class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" />
          </svg>
          <input
            v-model="query"
            class="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-surface-200 bg-white text-xs outline-none focus:border-primary-500 placeholder:text-gray-300 transition-colors"
            placeholder="搜索标题或正文内容…"
            aria-label="搜索文件"
            data-md-search
          />
        </div>
        <!-- 目录列表操作栏：新建（主操作） / 收起展开 / 导入导出（次操作），视觉层级清晰 -->
        <div class="mt-2 flex items-center justify-between gap-2" data-md-tree-toolbar>
          <div class="flex items-center gap-1.5 min-w-0">
            <button type="button" class="md-tree-action-btn" title="在根目录新建文档" data-md-tree-newfile @click.stop="createNewFile(null)">＋ 文档</button>
            <button type="button" class="md-tree-action-btn" title="在根目录新建子目录" data-md-tree-newsub @click.stop="createRootFolder">＋ 目录</button>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              class="md-tree-head-btn md-tree-head-btn--ghost"
              :title="allFoldersCollapsed ? '展出全部目录' : '收起全部目录'"
              :data-md-folders-collapsed="allFoldersCollapsed ? 'true' : 'false'"
              data-md-tree-toggle-all
              @click="toggleAllFolders"
            >{{ allFoldersCollapsed ? '全部展出' : '全部收起' }}</button>
            <div class="relative" data-md-tree-import>
              <button
                ref="treeImportToggleRef"
                type="button"
                class="md-tree-head-btn"
                :class="treeImportMenuOpen ? '!bg-primary-50 !text-primary-600 !border-primary-300' : ''"
                title="导入 Markdown 目录树 / 文件"
                data-md-tree-import-toggle
                @click.stop="treeImportMenuOpen = !treeImportMenuOpen"
              >导入</button>
              <FloatingMenu
                :open="treeImportMenuOpen"
                :anchor="treeImportToggleRef"
                align="right"
                data-md-tree-import-menu
                @close="treeImportMenuOpen = false"
              >
                <button type="button" class="md-dropdown-item" data-md-tree-import-option="files" @click="chooseTreeImport('files')">导入 Markdown 目录包 / 文件（.zip / .md）</button>
                <button type="button" class="md-dropdown-item" data-md-tree-import-option="folder" @click="chooseTreeImport('folder')">导入整个文件夹</button>
              </FloatingMenu>
            </div>
            <div class="relative" data-md-dir-export="all">
              <button
                type="button"
                class="md-tree-head-btn"
                :class="dirExportOpen === 'head' ? '!bg-primary-50 !text-primary-600 !border-primary-300' : ''"
                title="导出全部目录（按文件夹结构打包）"
                data-md-tree-export
                @click.stop="toggleDirExport('head', $event)"
              >导出 ⤓</button>
              <FloatingMenu
                :open="dirExportOpen === 'head'"
                :anchor="dirExportAnchor"
                align="right"
                data-md-dir-export-menu
                @close="dirExportOpen = ''"
              >
                <button type="button" class="md-dropdown-item" data-md-dir-export-option="pdf" @click="chooseDirExport('all', 'pdf')">PDF(.pdf)</button>
                <button type="button" class="md-dropdown-item" data-md-dir-export-option="md" @click="chooseDirExport('all', 'md')">Markdown(.md)</button>
                <button type="button" class="md-dropdown-item" data-md-dir-export-option="word" @click="chooseDirExport('all', 'word')">Word(.docx)</button>
              </FloatingMenu>
            </div>
          </div>
        </div>
        <input ref="treeImportInputRef" type="file" accept=".zip,.md,.markdown" multiple class="hidden" data-md-tree-import-input @change="handleTreeImportFiles" />
        <input ref="treeImportDirInputRef" type="file" accept=".md,.markdown" multiple webkitdirectory class="hidden" data-md-tree-import-dir-input @change="handleTreeImportFiles" />
        <div v-if="treeImportBusy" class="mt-2 flex items-center gap-1.5 text-[11px] text-primary-600" data-md-tree-import-busy>
          <span class="md-spinner"></span>正在导入 Markdown 目录与文档…
        </div>
      </div>

      <!-- 目录导出进度 -->
      <div
        v-if="dirExportJob"
        class="shrink-0 px-3 py-1.5 border-b border-surface-200/70 bg-primary-50/80"
        data-md-dir-export-progress
        :data-md-dir-export-state="dirExportJob.state"
      >
        <div class="flex items-center justify-between gap-2 text-[11px] text-primary-700">
          <span class="truncate">{{ dirExportLabel }}</span>
          <span class="shrink-0 tabular-nums">{{ dirExportJob.total ? `${Math.round(dirExportJob.percent)}%` : '' }}</span>
        </div>
        <div class="mt-1 h-1 rounded-full bg-primary-100 overflow-hidden">
          <div class="h-full bg-primary-500 transition-[width] duration-200" :style="{ width: dirExportJob.percent + '%' }"></div>
        </div>
      </div>

      <div
        class="flex-1 min-h-0 overflow-y-auto px-1.5 py-1.5 space-y-0.5"
        data-md-tree-body
        @dragover.prevent
        @drop.self.prevent="onRootDrop"
      >
        <!-- 检索结果 -->
        <template v-if="query.trim()">
          <div v-if="!filteredFiles.length" class="p-5 text-center text-xs text-gray-400">
            没有匹配「{{ query.trim() }}」的文档
          </div>
          <button
            v-for="item in filteredFiles"
            :key="'s:' + item.id"
            type="button"
            class="w-full text-left px-2.5 py-2 rounded-lg border transition-colors min-w-0"
            :class="String(item.id) === String(activeId)
              ? 'bg-primary-50 border-primary-400'
              : 'border-transparent hover:bg-white'"
            :data-search-file-id="item.id"
            @click="openFile(item.id)"
          >
            <div class="text-[13px] font-medium text-gray-800 truncate">{{ item.title }}</div>
            <div class="mt-0.5 text-[11px] text-gray-400 truncate">{{ item.snippet || '（空文档）' }}</div>
          </button>
        </template>

        <!-- 目录 / 文档树 -->
        <template v-else>
          <!-- 根目录（统一归属，文件与目录均不脱离根目录） -->
          <div
            class="group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 mb-1 border border-dashed border-surface-200 bg-white/50"
            data-md-root-row
            @dragover.prevent
            @drop.stop.prevent="onRootDrop"
          >
            <span class="shrink-0 text-[13px] leading-none" aria-hidden="true">🗂</span>
            <span class="flex-1 min-w-0 text-xs font-semibold text-gray-700 truncate">根目录</span>
            <div class="relative hidden group-hover:flex items-center gap-0.5 shrink-0">
              <div class="relative" data-md-dir-export="all">
                <button
                  type="button"
                  class="md-row-act"
                  title="导出根目录（按文件夹结构打包）"
                  data-md-root-export
                  @click.stop="toggleDirExport('root', $event)"
                >⤓</button>
                <FloatingMenu
                  :open="dirExportOpen === 'root'"
                  :anchor="dirExportAnchor"
                  align="right"
                  data-md-dir-export-menu
                  @close="dirExportOpen = ''"
                >
                  <button type="button" class="md-dropdown-item" data-md-dir-export-option="pdf" @click="chooseDirExport('all', 'pdf')">导出为 PDF(.pdf)</button>
                  <button type="button" class="md-dropdown-item" data-md-dir-export-option="md" @click="chooseDirExport('all', 'md')">导出为 Markdown(.md)</button>
                  <button type="button" class="md-dropdown-item" data-md-dir-export-option="word" @click="chooseDirExport('all', 'word')">导出为 Word(.docx)</button>
                </FloatingMenu>
              </div>
              <button
                type="button"
                class="md-row-act"
                title="在根目录新建文件"
                data-md-root-newfile
                @click.stop="createNewFile(null)"
              >＋📄</button>
              <button
                type="button"
                class="md-row-act"
                title="在根目录新建子目录"
                data-md-root-newsub
                @click.stop="createRootFolder"
              >＋📁</button>
            </div>
          </div>

          <div v-if="!visibleRows.length" class="px-3 py-4 text-center text-xs text-gray-400 leading-5">
            暂无内容，悬停「根目录」右侧可新建文档或目录
          </div>

          <template v-for="row in visibleRows" :key="row.type + ':' + row.id">
            <!-- 目录行 -->
            <div
              v-if="row.type === 'folder'"
              class="group flex items-start gap-1 rounded-lg pr-1.5 pl-1 py-1.5 cursor-pointer select-none transition-colors"
              :class="[
                hoverFolderId === String(row.id) ? 'bg-white shadow-sm' : 'hover:bg-white',
                rowDropClass(row),
              ]"
              :style="{ marginLeft: (row.depth * 12) + 'px' }"
              :data-folder-id="row.id"
              draggable="true"
              @dragstart="onDragStart('folder', row.id, $event)"
              @dragend="onDragEnd"
              @dragover="onRowDragOver(row, $event)"
              @drop.stop.prevent="onDrop(row, $event)"
              @mouseenter="hoverFolderId = String(row.id)"
              @mouseleave="hoverFolderId = ''"
              @click="toggleFolder(row.id)"
            >
              <button
                type="button"
                class="w-4 shrink-0 pt-0.5 text-center text-[11px] leading-none text-gray-400 hover:text-primary-600 rounded"
                :title="collapsedFolders.has(String(row.id)) ? '展开目录' : '收起目录'"
                :aria-expanded="collapsedFolders.has(String(row.id)) ? 'false' : 'true'"
                data-md-folder-toggle
                @click.stop="toggleFolder(row.id)"
              >{{ collapsedFolders.has(String(row.id)) ? '▸' : '▾' }}</button>
              <span class="shrink-0 pt-0.5 text-[13px] leading-none" aria-hidden="true">📁</span>
              <div class="flex-1 min-w-0">
                <template v-if="renamingFolderId === String(row.id)">
                  <input
                    ref="renameInputRef"
                    v-model="folderDraft"
                    class="w-full px-1.5 py-0.5 rounded border border-primary-500 text-xs outline-none bg-white"
                    aria-label="目录名称"
                    data-md-folder-rename-input
                    @click.stop
                    @keydown.enter.prevent="commitRenameFolder(row.id)"
                    @keydown.esc.prevent="cancelRenameFolder"
                    @blur="commitRenameFolder(row.id)"
                  />
                </template>
                <template v-else>
                  <div class="text-[13px] text-gray-800 truncate leading-5">{{ row.name }}</div>
                  <div class="text-[10px] text-gray-400 truncate leading-4" data-row-times>
                    创建 {{ formatDateTime(row.createdAt) }} · 更新 {{ formatDateTime(row.updatedAt) }}
                  </div>
                </template>
              </div>
              <div class="relative hidden group-hover:flex items-center gap-0.5 shrink-0 pt-0.5" data-md-folder-actions>
                <div class="relative" :data-md-dir-export="String(row.id)">
                  <button
                    type="button"
                    class="md-row-act"
                    title="导出此目录（含子目录，按文件夹结构打包）"
                    data-md-folder-export
                    @click.stop="toggleDirExport('folder-' + row.id, $event)"
                  >⤓</button>
                  <FloatingMenu
                    :open="dirExportOpen === 'folder-' + row.id"
                    :anchor="dirExportAnchor"
                    align="right"
                    data-md-dir-export-menu
                    @close="dirExportOpen = ''"
                  >
                    <button type="button" class="md-dropdown-item" data-md-dir-export-option="pdf" @click="chooseDirExport(String(row.id), 'pdf')">导出为 PDF(.pdf)</button>
                    <button type="button" class="md-dropdown-item" data-md-dir-export-option="md" @click="chooseDirExport(String(row.id), 'md')">导出为 Markdown(.md)</button>
                    <button type="button" class="md-dropdown-item" data-md-dir-export-option="word" @click="chooseDirExport(String(row.id), 'word')">导出为 Word(.docx)</button>
                  </FloatingMenu>
                </div>
                <button
                  type="button"
                  class="md-row-act"
                  title="新建文件"
                  data-md-folder-newfile
                  @click.stop="createNewFile(row.id)"
                >＋📄</button>
                <button
                  type="button"
                  class="md-row-act"
                  title="新建子目录"
                  data-md-folder-newsub
                  @click.stop="createSubFolder(row.id)"
                >＋📁</button>
                <button
                  type="button"
                  class="md-row-act"
                  title="重命名目录"
                  data-md-folder-rename
                  @click.stop="startRenameFolder(row)"
                >✎</button>
                <button
                  type="button"
                  class="md-row-act"
                  :class="folderDeleteArmedId === String(row.id) ? '!bg-red-500 !text-white' : 'hover:!text-red-500'"
                  :title="folderDeleteArmedId === String(row.id) ? '再次点击确认删除目录' : '删除目录'"
                  data-md-folder-delete
                  @click.stop="requestDeleteFolder(row)"
                >{{ folderDeleteArmedId === String(row.id) ? '确认' : '✕' }}</button>
              </div>
            </div>

            <!-- 文档行 -->
            <div
              v-else
              class="group flex items-start gap-1.5 rounded-lg pr-1.5 pl-1 py-1.5 cursor-pointer select-none transition-colors"
              :class="[
                String(row.id) === String(activeId) ? 'bg-primary-50' : 'hover:bg-white',
                rowDropClass(row),
              ]"
              :style="{ marginLeft: (row.depth * 12) + 'px' }"
              :data-file-id="row.id"
              draggable="true"
              @dragstart="onDragStart('file', row.id, $event)"
              @dragend="onDragEnd"
              @dragover="onRowDragOver(row, $event)"
              @drop.stop.prevent="onDrop(row, $event)"
              @click="openFile(row.id)"
            >
              <span class="shrink-0 pt-0.5 text-[12px] leading-none opacity-70" aria-hidden="true">📄</span>
              <div class="flex-1 min-w-0">
                <template v-if="renamingFileId === String(row.id)">
                  <input
                    ref="renameInputRef"
                    v-model="fileDraft"
                    class="w-full px-1.5 py-0.5 rounded border border-primary-500 text-xs outline-none bg-white"
                    aria-label="文档标题"
                    data-md-file-rename-input
                    @click.stop
                    @keydown.enter.prevent="commitRenameFile(row.id)"
                    @keydown.esc.prevent="cancelRenameFile"
                    @blur="commitRenameFile(row.id)"
                  />
                </template>
                <template v-else>
                  <div
                    class="text-[13px] truncate leading-5"
                    :class="String(row.id) === String(activeId) ? 'text-primary-700 font-medium' : 'text-gray-800'"
                  >{{ row.title }}</div>
                  <div class="text-[10px] text-gray-400 truncate leading-4" data-row-times>
                    创建 {{ formatDateTime(row.createdAt) }} · 更新 {{ formatDateTime(row.updatedAt) }}
                  </div>
                </template>
              </div>
              <div class="hidden group-hover:flex items-center gap-0.5 shrink-0 pt-0.5">
                <button
                  type="button"
                  class="md-row-act"
                  title="重命名文档"
                  data-md-file-rename
                  @click.stop="startRenameFile(row)"
                >✎</button>
                <button
                  type="button"
                  class="md-row-act"
                  title="复制文档"
                  data-md-file-copy
                  @click.stop="copyFile(row)"
                >⧉</button>
                <button
                  type="button"
                  class="md-row-act"
                  :class="fileDeleteArmedId === String(row.id) ? '!bg-red-500 !text-white' : 'hover:!text-red-500'"
                  :title="fileDeleteArmedId === String(row.id) ? '再次点击确认删除文档' : '删除文档'"
                  data-md-file-delete
                  @click.stop="requestDeleteFile(row)"
                >{{ fileDeleteArmedId === String(row.id) ? '确认' : '✕' }}</button>
              </div>
            </div>
          </template>

          <div
            v-if="dragItem && visibleRows.length"
            class="mt-1 mx-1 px-2 py-1.5 rounded-lg border border-dashed border-gray-300 text-[10px] text-gray-400 text-center"
          >拖到空白处回到根目录</div>
        </template>
      </div>
    </aside>

    <!-- 列表收起后的展开入口 -->
    <div
      v-if="treeHidden"
      class="w-8 shrink-0 flex flex-col items-center gap-1 py-2 border-r border-surface-200 bg-surface-50"
      data-md-tree-rail
    >
      <button
        type="button"
        class="w-6 h-6 rounded flex items-center justify-center text-xs text-gray-500 hover:text-primary-600 hover:bg-white transition-colors"
        title="展开列表"
        aria-label="展开列表"
        data-md-tree-show
        @click="treeHidden = false"
      >▸</button>
    </div>

    <!-- 文件树 ↔ 编辑器 分割线 -->
    <div
      v-show="!treeHidden && !isMobile"
      class="w-1.5 shrink-0 cursor-col-resize transition-colors self-stretch"
      :class="resizing === 'left' ? 'bg-primary-400' : 'bg-surface-100 hover:bg-primary-200'"
      title="拖拽调整文件树宽度"
      data-md-resize-left
      @mousedown="startResize('left', $event)"
    ></div>

    <!-- ==================== 中间：飞书式文档编辑器 ==================== -->
    <section class="flex-1 min-w-0 flex flex-col bg-white overflow-hidden">
      <!-- 工具栏 -->
      <div
        v-if="currentFile"
        class="shrink-0 flex flex-wrap items-center gap-0.5 px-2 py-1 md:px-4 md:py-1.5 border-b border-surface-100 bg-white"
        data-md-toolbar
      >
        <button type="button" class="md-tool-btn" title="撤销 (Ctrl+Z)" data-md-cmd="undo" @click="undoEditor">↶</button>
        <button type="button" class="md-tool-btn" title="重做 (Ctrl+Y)" data-md-cmd="redo" @click="redoEditor">↷</button>
        <span class="md-tool-sep"></span>
        <select
          class="md-block-select"
          :value="blockValue"
          title="段落样式"
          aria-label="段落样式"
          data-md-block
          @change="handleBlockChange"
        >
          <option value="p">正文</option>
          <option value="h1">标题 1</option>
          <option value="h2">标题 2</option>
          <option value="h3">标题 3</option>
          <option value="h4">标题 4</option>
          <option value="h5">标题 5</option>
          <option value="h6">标题 6</option>
          <option value="blockquote">引用</option>
          <option value="pre">代码块</option>
        </select>
        <span class="md-tool-sep"></span>
        <button type="button" class="md-tool-btn font-bold" title="加粗 (Ctrl/⌘ + B)" data-md-cmd="bold" @click="execCmd('bold')">B</button>
        <button type="button" class="md-tool-btn italic" title="斜体 (Ctrl/⌘ + I)" data-md-cmd="italic" @click="execCmd('italic')">I</button>
        <button type="button" class="md-tool-btn line-through" title="删除线" data-md-cmd="strike" @click="execCmd('strikeThrough')">S</button>
        <button type="button" class="md-tool-btn font-mono" title="行内代码" data-md-cmd="code" @click="insertInlineCode">`</button>
        <span class="md-tool-sep"></span>
        <button type="button" class="md-tool-btn" title="无序列表" data-md-cmd="ul" @click="execCmd('insertUnorderedList')">•≡</button>
        <button type="button" class="md-tool-btn" title="有序列表" data-md-cmd="ol" @click="execCmd('insertOrderedList')">1≡</button>
        <button type="button" class="md-tool-btn" title="链接" data-md-cmd="link" @click="insertLink">🔗</button>
        <button type="button" class="md-tool-btn" title="表格" data-md-cmd="table" @click="insertTable">▦</button>
        <button type="button" class="md-tool-btn" title="分割线" data-md-cmd="hr" @click="insertHr">—</button>
        <span class="md-tool-sep"></span>
        <div class="relative max-md:hidden" data-md-import>
          <button
            ref="importToggleRef"
            type="button"
            class="md-tool-btn !w-auto px-2 text-[11px] gap-0.5"
            :class="importMenuOpen ? '!bg-primary-50 !text-primary-600' : ''"
            title="导入 Markdown / Word 文档"
            data-md-import-toggle
            @click.stop="importMenuOpen = !importMenuOpen"
          >导入 ▾</button>
          <FloatingMenu
            :open="importMenuOpen"
            :anchor="importToggleRef"
            data-md-import-menu
            @close="importMenuOpen = false"
          >
            <button type="button" class="md-dropdown-item" data-md-import-option="md" @click="chooseImport('md')">导入 Markdown(.md)</button>
            <button type="button" class="md-dropdown-item" data-md-import-option="docx" @click="chooseImport('docx')">导入 Word(.docx)</button>
          </FloatingMenu>
        </div>
        <input
          ref="importInputRef"
          type="file"
          accept=".md,.markdown,.docx"
          class="hidden"
          data-md-import-input
          @change="handleImportFile"
        />
        <div class="relative max-md:hidden" data-md-export>
          <button
            ref="exportToggleRef"
            type="button"
            class="md-tool-btn !w-auto px-2 text-[11px] gap-0.5"
            :class="exportMenuOpen ? '!bg-primary-50 !text-primary-600' : ''"
            title="导出文档"
            data-md-export-toggle
            @click.stop="exportMenuOpen = !exportMenuOpen"
          >导出 ▾</button>
          <FloatingMenu
            :open="exportMenuOpen"
            :anchor="exportToggleRef"
            data-md-export-menu
            @close="exportMenuOpen = false"
          >
            <button type="button" class="md-dropdown-item" data-md-export-option="pdf" data-md-export="pdf" @click="chooseExport('pdf')">PDF(.pdf)</button>
            <button type="button" class="md-dropdown-item" data-md-export-option="md" data-md-export="md" @click="chooseExport('md')">Markdown(.md)</button>
            <button type="button" class="md-dropdown-item" data-md-export-option="word" data-md-export="word" @click="chooseExport('word')">Word(.docx)</button>
          </FloatingMenu>
        </div>
        <div class="ml-auto flex items-center gap-2 pl-2">
          <!-- 手机：大纲以浮层形式展开，不挤占编辑区 -->
          <button
            type="button"
            class="md:hidden w-8 h-8 rounded flex items-center justify-center text-gray-500 hover:bg-surface-100"
            :title="outlineCollapsed ? '展开大纲' : '收起大纲'"
            aria-label="切换大纲"
            data-toggle-outline-mobile
            @click="outlineCollapsed = !outlineCollapsed"
          >
            <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h10M4 18h7" />
            </svg>
          </button>
          <span
            v-if="notice.text"
            class="text-[11px] truncate max-w-[200px]"
            :class="notice.error ? 'text-red-500' : 'text-emerald-600'"
            data-md-notice
          >{{ notice.text }}</span>
          <span
            class="text-[11px]"
            :class="statusError ? 'text-red-500' : dirty ? 'text-amber-500' : 'text-gray-400'"
            data-md-save-status
          >{{ statusText }}</span>
        </div>
      </div>

      <!-- 文档画布 -->
      <div class="flex-1 min-h-0 overflow-y-auto" data-md-scroll>
        <template v-if="currentFile">
          <div class="mx-auto w-full max-w-[860px] px-4 pt-6 pb-28 md:px-10 md:pt-10">
            <input
              v-model="draftTitle"
              class="md-doc-title w-full"
              placeholder="无标题文档"
              aria-label="文档标题"
              data-md-title
              @input="markChanged"
              @keydown="handleTitleKeydown"
            />
            <div class="mt-1.5 mb-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
              <span data-md-created>创建 {{ formatDateTime(currentFile.createdAt) }}</span>
              <span data-md-updated>更新 {{ formatDateTime(currentFile.updatedAt) }}</span>
              <span>{{ draftContent.length }} 字符</span>
            </div>
            <div
              ref="editorRef"
              class="md-doc-editor"
              contenteditable="true"
              spellcheck="false"
              role="textbox"
              aria-multiline="true"
              aria-label="Markdown 文档编辑区"
              data-md-editor
              data-placeholder="输入内容，直接粘贴或输入 Markdown（# / **粗体** / `代码` / - [ ] 待办）即可实时渲染…"
              @input="handleEditorInput"
              @keydown="handleEditorKeydown"
              @paste="handlePaste"
              @click="onEditorClick"
              @dblclick="onEditorDblClick"
              @contextmenu.prevent="onEditorContextMenu"
            ></div>
          </div>
        </template>

        <div v-else class="h-full flex flex-col items-center justify-center gap-2 text-gray-400 p-6 text-center">
          <span class="text-4xl">📝</span>
          <p class="text-sm">选择左侧文档，或悬停「根目录」右侧新建文档开始写作</p>
          <p class="text-xs">内容自动保存到服务端，刷新页面不会丢失</p>
        </div>
      </div>
    </section>

    <!-- 编辑器 ↔ 大纲 分割线 -->
    <div
      v-show="!isMobile"
      class="w-1.5 shrink-0 cursor-col-resize transition-colors self-stretch"
      :class="resizing === 'outline' ? 'bg-primary-400' : 'bg-surface-100 hover:bg-primary-200'"
      title="拖拽调整大纲宽度"
      data-md-resize-outline
      @mousedown="startResize('outline', $event)"
    ></div>

    <!-- ==================== 右侧：大纲 ==================== -->
    <aside
      v-show="!isMobile || !outlineCollapsed"
      class="shrink-0 min-w-0 flex flex-col bg-white overflow-hidden"
      :class="isMobile ? 'absolute inset-y-0 right-0 z-30 w-[78%] max-w-[300px] shadow-xl' : ''"
      :style="isMobile ? {} : { width: outlineCollapsed ? '36px' : outlineWidth + 'px' }"
      data-md-outline
    >
      <div class="shrink-0 flex items-center justify-between gap-1 px-3 py-2.5 border-b border-surface-100">
        <span v-if="!outlineCollapsed" class="text-xs font-semibold text-gray-600">大纲</span>
        <button
          type="button"
          class="w-6 h-6 rounded text-xs text-gray-400 hover:text-primary-600 hover:bg-surface-50"
          :title="outlineCollapsed ? '展开大纲' : '收起大纲'"
          data-toggle-outline
          @click="outlineCollapsed = !outlineCollapsed"
        >{{ outlineCollapsed ? '◂' : '▾' }}</button>
      </div>
      <div
        v-show="!outlineCollapsed"
        class="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-0.5"
        data-md-outline-list
      >
        <div v-if="!outline.length" class="px-2 py-4 text-[11px] leading-5 text-gray-400">
          暂无标题<br />输入 <code class="px-1 rounded bg-surface-100"># 标题</code> 或选择「标题 1–6」自动生成大纲
        </div>
        <button
          v-for="item in outline"
          :key="item.id"
          type="button"
          class="w-full text-left px-2 py-1 rounded text-xs truncate transition-colors"
          :class="activeOutlineId === item.id ? 'text-primary-600 bg-primary-50' : 'text-gray-600 hover:bg-surface-50'"
          :style="{ paddingLeft: (8 + (item.level - 1) * 12) + 'px' }"
          :data-outline-item="item.id"
          :data-outline-level="item.level"
          :title="item.text"
          @click="jumpToHeading(item)"
        >{{ item.text }}</button>
      </div>
    </aside>

    <!-- 行右键操作菜单（鼠标右键单行时出现） -->
    <div
      v-if="currentFile && rowBar.visible && rowBlockTag"
      class="md-row-bar"
      :style="{ top: rowBar.top + 'px', left: rowBar.left + 'px' }"
      :data-md-row-mode="rowMode"
      data-md-row-actions
      @mousedown.stop
      @contextmenu.prevent
    >
      <select
        class="md-row-heading"
        :value="rowBlockTag"
        title="段落标题切换"
        aria-label="段落标题切换"
        data-md-row-heading
        @change="setRowHeading"
      >
        <option value="p">正文</option>
        <option value="h1">标题 1</option>
        <option value="h2">标题 2</option>
        <option value="h3">标题 3</option>
        <option value="h4">标题 4</option>
        <option value="h5">标题 5</option>
        <option value="h6">标题 6</option>
      </select>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="无序列表" data-md-row-action="list-ul" @click="rowAction('list-ul')">•≡</button>
      <button type="button" class="md-row-btn" title="有序列表" data-md-row-action="list-ol" @click="rowAction('list-ol')">1≡</button>
      <button type="button" class="md-row-btn" title="勾选（任务列表）" data-md-row-action="task" @click="rowAction('task')">☑</button>
      <button type="button" class="md-row-btn" title="引用" data-md-row-action="quote" @click="rowAction('quote')">❝</button>
      <button type="button" class="md-row-btn font-mono" title="代码块" data-md-row-action="code" @click="rowAction('code')">&lt;/&gt;</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="复制" data-md-row-action="copy" @click="rowAction('copy')">⧉</button>
      <button type="button" class="md-row-btn" title="剪切" data-md-row-action="cut" @click="rowAction('cut')">✂</button>
      <button type="button" class="md-row-btn" title="删除" data-md-row-action="delete" @click="rowAction('delete')">🗑</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="复制段落链接" data-md-row-action="copy-link" @click="rowAction('copy-link')">🔗</button>
      <button type="button" class="md-row-btn" title="发送到聊天" data-md-row-action="send-chat" @click="rowAction('send-chat')">➤</button>
      <button type="button" class="md-row-btn" title="插入节点" data-md-row-action="insert" @click="rowAction('insert')">＋</button>
      <button type="button" class="md-row-btn" title="插入表格" data-md-row-action="table" @click="rowAction('table')">▦</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn md-row-board-btn" title="插入画板（脑图 / 流程图）" data-md-row-action="board" @click="rowAction('board')">
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="9" width="6" height="6" rx="1.5" /><rect x="15" y="3" width="6" height="6" rx="1.5" /><rect x="15" y="15" width="6" height="6" rx="1.5" />
          <path d="M9 12h3M12 12V6h3M12 12v6h3" />
        </svg>
        <span class="text-[11px]">画板</span>
      </button>
      <span
        v-if="rowFeedback"
        class="md-row-feedback"
        data-md-row-feedback
      >{{ rowFeedback }}</span>
    </div>

    <!-- 文档表格悬浮菜单 -->
    <div
      v-if="currentFile && tableMenu.visible && tableMenu.table"
      class="md-row-bar md-table-bar"
      :style="{ top: tableMenu.top + 'px', left: tableMenu.left + 'px' }"
      data-md-table-bar
      @mousedown.stop
      @contextmenu.prevent
    >
      <select class="md-row-heading !w-16" title="字体" data-md-table-font @change="tableFormat('fontName', $event.target.value)">
        <option value="">字体</option>
        <option value="Microsoft YaHei">微软雅黑</option>
        <option value="PingFang SC">苹方</option>
        <option value="SimSun">宋体</option>
        <option value="Arial">Arial</option>
        <option value="Georgia">Georgia</option>
      </select>
      <select class="md-row-heading !w-14" title="字号" data-md-table-sizefont @change="tableFormat('fontSize', $event.target.value)">
        <option value="">字号</option>
        <option v-for="s in [10,11,12,14,16,18,20,24,28,32]" :key="s" :value="s">{{ s }}</option>
      </select>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn font-bold" title="加粗" data-md-table-action="bold" @click="tableFormat('bold')">B</button>
      <button type="button" class="md-row-btn italic" title="斜体" data-md-table-action="italic" @click="tableFormat('italic')">I</button>
      <button type="button" class="md-row-btn underline" title="下划线" data-md-table-action="underline" @click="tableFormat('underline')">U</button>
      <button type="button" class="md-row-btn line-through" title="删除线" data-md-table-action="strike" @click="tableFormat('strike')">S</button>
      <label class="md-row-btn md-table-color-btn" title="文字颜色">A<input type="color" class="md-table-color-input" data-md-table-color @input="tableFormat('color', $event.target.value)" /></label>
      <label class="md-row-btn md-table-color-btn" title="文字背景底色">🎨<input type="color" class="md-table-color-input" data-md-table-bgcolor @input="tableBgColor($event.target.value)" @change="tableInputDone" /></label>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="左对齐" data-md-table-action="align-left" @click="tableFormat('align','left')">◧</button>
      <button type="button" class="md-row-btn" title="居中对齐" data-md-table-action="align-center" @click="tableFormat('align','center')">▣</button>
      <button type="button" class="md-row-btn" title="右对齐" data-md-table-action="align-right" @click="tableFormat('align','right')">◨</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="合并单元格" :disabled="tableSel.count < 2" data-md-table-action="merge" @click="tableAction('merge')">▣</button>
      <button type="button" class="md-row-btn" title="拆分单元格" data-md-table-action="split" @click="tableAction('split')">▢</button>
      <button type="button" class="md-row-btn" title="清除格式" data-md-table-action="clear" @click="tableFormat('clear')">⌫</button>
      <button type="button" class="md-row-btn" title="首行设为表头" data-md-table-action="header" @click="tableAction('header')">H</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="增加一行" data-md-table-action="row-add" @click="tableAction('row-add')">＋行</button>
      <button type="button" class="md-row-btn" title="删除当前行" data-md-table-action="row-del" @click="tableAction('row-del')">−行</button>
      <button type="button" class="md-row-btn" title="增加一列" data-md-table-action="col-add" @click="tableAction('col-add')">＋列</button>
      <button type="button" class="md-row-btn" title="删除当前列" data-md-table-action="col-del" @click="tableAction('col-del')">−列</button>
      <button type="button" class="md-row-btn" title="均分列宽" data-md-table-action="equal" @click="tableAction('equal')">⇔</button>
      <label class="md-row-btn md-table-size-btn" title="调整单元格宽高">
        ⤢
        <input type="range" min="40" max="240" step="4" value="100" class="md-table-size-range" data-md-table-size @input="tableCellSize($event.target.value)" />
      </label>
      <button type="button" class="md-row-btn" title="在单元格插入图片" data-md-table-action="image" @click="tableAction('image')">🖼</button>
      <span
        v-if="tableFeedback"
        class="md-row-feedback"
        data-md-table-feedback
      >{{ tableFeedback }}</span>
    </div>

    <!-- 文档表格右键菜单：复制 / 剪切 / 删除整表 -->
    <div
      v-if="currentFile && tableCellMenu.visible"
      class="md-row-bar md-table-ctx"
      :style="{ top: tableCellMenu.top + 'px', left: tableCellMenu.left + 'px' }"
      data-md-table-ctx
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="复制表格" data-md-table-action="copy" @click="tableAction('copy')">⧉ 复制表格</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="剪切表格" data-md-table-action="cut" @click="tableAction('cut')">✂ 剪切表格</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn !px-2 text-[11px] !text-red-600" title="删除表格" data-md-table-action="delete" @click="tableAction('delete')">🗑 删除表格</button>
    </div>

    <!-- 文档表格：Excel 式行号 / 列标（点击选整行/整列，列标右缘拖拽调列宽） -->
    <template v-if="currentFile && tableGrid.visible">
      <button
        v-for="r in tableGrid.rows" :key="'rhead' + r.index"
        type="button" class="md-grid-head md-grid-rowhead"
        :style="{ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }"
        :data-md-rowhead="r.index"
        @mousedown.stop.prevent="selectDocRowCol('row', r.index, $event)"
      >{{ r.index + 1 }}</button>
      <div
        v-for="c in tableGrid.cols" :key="'chead' + c.index"
        class="md-grid-head md-grid-colhead"
        :style="{ left: c.x + 'px', top: c.y + 'px', width: c.w + 'px', height: c.h + 'px' }"
        :data-md-colhead="c.index"
        @mousedown.stop.prevent="selectDocRowCol('col', c.index, $event)"
      >{{ String.fromCharCode(65 + c.index) }}<span class="md-grid-colresize" :data-md-colresize="c.index" @mousedown.stop.prevent="startDocColResize(c.index, $event)"></span></div>
    </template>

    <!-- 文档表格：行列分隔线蓝色加号插入按钮 -->
    <template v-if="currentFile && tableMenu.visible && tableMenu.table">
      <button
        v-for="p in tableInserts.col" :key="'mdic' + p.index"
        type="button" class="md-table-insert md-table-insert-col"
        :style="{ left: p.x + 'px', top: p.y + 'px' }"
        :title="`插入列（第 ${p.index + 1} 列位置）`"
        :data-md-insert-col="p.index"
        @mousedown.stop @click.stop="openTableInsertMenu('col', p.index, $event)"
      >＋</button>
      <button
        v-for="p in tableInserts.row" :key="'mdir' + p.index"
        type="button" class="md-table-insert md-table-insert-row"
        :style="{ left: p.x + 'px', top: p.y + 'px' }"
        :title="`插入行（第 ${p.index + 1} 行位置）`"
        :data-md-insert-row="p.index"
        @mousedown.stop @click.stop="openTableInsertMenu('row', p.index, $event)"
      >＋</button>
    </template>
    <!-- 文档表格插入行列小菜单 -->
    <div
      v-if="tableInsertMenu.visible"
      class="md-row-bar md-table-insert-menu"
      :style="{ top: tableInsertMenu.y + 'px', left: tableInsertMenu.x + 'px' }"
      data-md-table-insert-menu
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" data-md-insert-confirm @click="confirmTableInsert">{{ tableInsertMenu.axis === 'col' ? '插入列' : '插入行' }}</button>
      <label v-if="tableInsertMenu.axis === 'col'" class="flex items-center gap-0.5 text-[10px] text-gray-600"><input type="checkbox" data-md-fitwidth /> 自适应页宽</label>
      <label v-if="tableInsertMenu.axis === 'col'" class="flex items-center gap-0.5 text-[10px] text-gray-600"><input type="checkbox" data-md-headerrow /> 标题行</label>
      <label class="flex items-center gap-0.5 text-[10px] text-gray-600"><input type="checkbox" checked data-md-equal /> 均分</label>
    </div>

    <!-- 画板块操作菜单：首次点击画板显示，包含进入画板 / 复制 / 剪切 / 删除 -->
    <div
      v-if="currentFile && boardMenu.visible && boardMenu.board"
      class="md-row-bar md-board-menu"
      :style="{ top: boardMenu.top + 'px', left: boardMenu.left + 'px' }"
      data-md-board-menu
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="进入画板编辑" data-md-board-action="enter" @click="boardMenuAction('enter')">✎ 进入画板</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="复制画板（支持跨文档粘贴）" data-md-board-action="copy" @click="boardMenuAction('copy')">⧉ 复制</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="剪切画板" data-md-board-action="cut" @click="boardMenuAction('cut')">✂ 剪切</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="删除画板" data-md-board-action="delete" @click="boardMenuAction('delete')">🗑 删除</button>
    </div>

    <!-- 图片右键菜单：放大 / 下载 / 裁剪 -->
    <div
      v-if="currentFile && imageMenu.visible"
      class="md-row-bar md-image-menu"
      :style="{ top: imageMenu.top + 'px', left: imageMenu.left + 'px' }"
      data-md-image-menu
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="放大图片" data-md-image-action="zoom" @click="imageAction('zoom')">🔍 放大</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="下载图片" data-md-image-action="download" @click="imageAction('download')">⬇ 下载</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="裁剪图片" data-md-image-action="crop" @click="imageAction('crop')">✂ 裁剪</button>
    </div>

    <!-- 图片放大预览 -->
    <div
      v-if="imageZoom.open"
      class="md-modal-mask"
      data-md-image-zoom
      @click.self="closeImageZoom"
      @wheel="onZoomWheel"
    >
      <div class="relative md-zoom-stage">
        <img
          :src="imageZoom.src"
          :alt="imageZoom.alt"
          class="max-w-[90vw] max-h-[82vh] rounded-lg shadow-2xl bg-white block"
          :style="{ transform: `scale(${imageZoom.scale}) rotate(${imageZoom.rotate}deg)` }"
          draggable="false"
          data-md-zoom-img
        />
        <button
          type="button"
          class="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white text-gray-600 shadow-lg hover:text-red-500 z-10"
          title="关闭预览"
          data-md-zoom-close
          @click="closeImageZoom"
        >✕</button>
        <div class="md-zoom-toolbar" data-md-zoom-toolbar @click.stop>
          <button type="button" class="md-zoom-btn" title="放大" data-md-zoom-action="zoom-in" @click="zoomImage('zoom-in')">＋</button>
          <button type="button" class="md-zoom-btn" title="缩小" data-md-zoom-action="zoom-out" @click="zoomImage('zoom-out')">－</button>
          <span class="md-zoom-scale" data-md-zoom-scale>{{ Math.round(imageZoom.scale * 100) }}%</span>
          <button type="button" class="md-zoom-btn" title="下载图片" data-md-zoom-action="download" @click="zoomImage('download')">⬇</button>
          <button type="button" class="md-zoom-btn" title="旋转 90°" data-md-zoom-action="rotate" @click="zoomImage('rotate')">⟳</button>
        </div>
      </div>
    </div>

    <!-- 图片裁剪弹窗 -->
    <div
      v-if="crop.open"
      class="md-modal-mask"
      data-md-image-crop-modal
      @click.self="closeCrop"
    >
      <div class="md-crop-dialog" data-md-crop-dialog>
        <div class="flex items-center justify-between mb-2">
          <span class="text-sm font-semibold text-gray-800">裁剪图片</span>
          <button type="button" class="w-6 h-6 rounded text-gray-400 hover:text-gray-700" title="关闭" @click="closeCrop">✕</button>
        </div>
        <div class="flex justify-center">
          <div
            ref="cropStageRef"
            class="md-crop-stage"
            data-md-crop-stage
            @mousedown="startCropDrag"
          >
            <img :src="crop.src" :alt="crop.alt" class="block max-w-full max-h-[52vh] select-none pointer-events-none" draggable="false" />
            <div class="md-crop-box" :style="cropBoxStyle" data-md-crop-selection></div>
          </div>
        </div>
        <div class="mt-3 flex items-center justify-between gap-2">
          <span class="text-[11px] text-gray-400">在图片上拖拽选择裁剪区域（{{ Math.round(cropRect.w * 100) }}% × {{ Math.round(cropRect.h * 100) }}%）</span>
          <div class="flex gap-2 shrink-0">
            <button type="button" class="px-3 py-1 text-xs rounded border border-gray-300 text-gray-600 hover:bg-gray-50" data-md-crop-cancel @click="closeCrop">取消</button>
            <button type="button" class="px-3 py-1 text-xs rounded bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50" :disabled="crop.applying" data-md-crop-apply @click="applyCrop">{{ crop.applying ? '裁剪中…' : '应用裁剪' }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 画板编辑：脑图 / 流程图（必须放在根节点内：路由过渡要求组件只有单一根元素） -->
    <BoardEditor
      :open="boardEditor.open"
      :board="boardEditor.board"
      :is-edit="!!boardEditor.target"
      data-md-board-editor
      @close="onBoardEditorClose"
      @apply="applyBoard"
      @autosave="onBoardAutoSave"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useUiStore } from '../../stores/ui'
import markdownApi from '../../api/markdownTool'
import { escapeHtml, htmlToMarkdown, normalizeImportedMarkdown, renderMarkdown, searchFiles } from '../../utils/markdownTool'
import { buildDocxBytes, DOCX_MIME, docxToMarkdown, readZipEntries, scanMarkdownImages, parseImageDataUrl } from '../../utils/docx'
import { loadPdfFont, markdownToPdfBytes } from '../../utils/pdfExport'
import { buildDirectoryArchive, collectExportEntries, EXPORT_KINDS, fetchImageBytes, rasterizeBoardsInMarkdown, rasterizeSvg, safeName } from '../../utils/exportDirectory'
import { parseBoard, serializeBoard, boardSvg } from '../../utils/board'
import BoardEditor from '../../components/common/BoardEditor.vue'
import FloatingMenu from '../../components/common/FloatingMenu.vue'

const router = useRouter()

// ---------- 基础数据 ----------
const files = ref([])
const folders = ref([])
const activeId = ref(null)
const draftTitle = ref('')
const draftContent = ref('')
const dirty = ref(false)
const statusText = ref('已保存')
const statusError = ref(false)
const notice = ref({ text: '', error: false })
const query = ref('')

// 树状态
const collapsedFolders = reactive(new Set())
const renamingFolderId = ref(null)
const folderDraft = ref('')
const renamingFileId = ref(null)
const fileDraft = ref('')
const folderDeleteArmedId = ref('')
const fileDeleteArmedId = ref('')
const hoverFolderId = ref('')
const renameInputRef = ref(null)

// 布局
const ui = useUiStore()
const layoutEl = ref(null)
const leftWidth = ref(256)
// 窄屏（手机）初始收起文件树，编辑器占满整行；点左侧 ▸ 以全屏列表方式打开文件树
const isMobile = computed(() => (ui.viewportWidth > 0 ? ui.isMobile : window.innerWidth < 768))
const treeHidden = ref(isMobile.value)
const outlineWidth = ref(220)
const outlineCollapsed = ref(isMobile.value)

// 手机：打开某篇文档后自动收起文件树，把整行留给编辑器
// 新建文档需要立即在文件树内联命名，此时暂不收起文件树（保持与新建目录一致）
let keepTreeForNewFile = false
watch(activeId, () => {
  if (isMobile.value && !keepTreeForNewFile) treeHidden.value = true
  keepTreeForNewFile = false
})
const resizing = ref(null)

// 拖拽
const dragItem = ref(null)
const dropHint = ref(null)

// 编辑器
const editorRef = ref(null)
const outline = ref([])
const activeOutlineId = ref('')
const blockValue = ref('p')

// 行右键操作菜单 / 图片右键菜单 / 图片放大与裁剪
const rowBar = reactive({ visible: false, top: 0, left: 0 })
/** 画板编辑弹窗：board 为编辑中的初始数据，target 为文档内被编辑的画板块（新建时为空） */
const boardEditor = reactive({ open: false, board: null, target: null, anchorAfter: null })
/** 文档内画板块选中态与操作菜单（首次点击画板仅选中，不直接进入画板） */
const selectedBoard = shallowRef(null)
const boardMenu = reactive({ visible: false, top: 0, left: 0, board: null })
const BOARD_CLIPBOARD_PREFIX = 'AICAST_BOARD_CLIPBOARD:'
let boardClipboard = null
let boardClipboardArmed = false
let savedEditorRange = null
const rowBlock = ref(null)
const rowBlockTag = ref('')
const rowMode = ref('line')
const rowFeedback = ref('')
let rowSelection = null
const imageMenu = reactive({ visible: false, top: 0, left: 0, img: null })
/** 文档表格：悬浮菜单 + 行/列/单元格选中态 */
const tableMenu = reactive({ visible: false, top: 0, left: 0, table: null, rows: 0, cols: 0 })
const tableSel = reactive({ type: '', r: -1, c: -1, count: 0, multi: [] })
// 文档表格插入行/列按钮位置
const tableInserts = reactive({ col: [], row: [] })
const tableInsertMenu = reactive({ visible: false, axis: '', index: 0, x: 0, y: 0 })
// Excel 式行号 / 列标覆盖层 + 列宽拖拽
const tableGrid = reactive({ visible: false, rows: [], cols: [] })
const tableColResize = reactive({ active: false, index: -1, startX: 0, startW: 0 })
const tableCellMenu = reactive({ visible: false, top: 0, left: 0 })
const tableFeedback = ref('')
const imageZoom = reactive({ open: false, src: '', alt: '', targetImg: null, scale: 1, rotate: 0 })
const selectedImage = ref(null)
const crop = reactive({ open: false, src: '', alt: '', targetImg: null, applying: false })

// 导入 / 导出 / 目录导出下拉（菜单经 FloatingMenu 挂到 body，避免被工具栏或面板裁切）
const importMenuOpen = ref(false)
const exportMenuOpen = ref(false)
const importToggleRef = ref(null)
const exportToggleRef = ref(null)
/** 目录导出下拉：'' 关闭；'head' 树头部，'root' 根目录行，'folder-<id>' 目录行 */
const dirExportOpen = ref('')
/** 当前展开目录导出菜单的触发按钮 */
const dirExportAnchor = shallowRef(null)
function toggleDirExport(key, event) {
  const next = dirExportOpen.value === key ? '' : key
  dirExportAnchor.value = event?.currentTarget || null
  dirExportOpen.value = next
}
/** 目录导出任务：{ state: 'preparing'|'running'|'done', done, total, percent } */
const dirExportJob = ref(null)
const dirExportJobText = ref('')
const importKind = ref('md')
const importInputRef = ref(null)
// 目录树导入（.zip 目录包 / 多个 Markdown 文件 / 整个文件夹）
const treeImportMenuOpen = ref(false)
const treeImportToggleRef = ref(null)
const treeImportInputRef = ref(null)
const treeImportDirInputRef = ref(null)
const treeImportBusy = ref(false)

// 撤销 / 重做历史栈（快照式，确保样式指令也可撤销恢复）
let historyStack = []
let historyIndex = -1
let historyRestoring = false
const cropRect = reactive({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 })
const cropStageRef = ref(null)
let cropDrag = null
let rowFeedbackTimer = null
let rowHideTimer = null

const cropBoxStyle = computed(() => ({
  left: `${cropRect.x * 100}%`,
  top: `${cropRect.y * 100}%`,
  width: `${cropRect.w * 100}%`,
  height: `${cropRect.h * 100}%`,
}))

let saveTimer = null
let noticeTimer = null

function flashNotice(text, error = false) {
  notice.value = { text, error }
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = { text: '', error: false } }, 2600)
}

const currentFile = computed(() => files.value.find((f) => String(f.id) === String(activeId.value)) || null)
const filteredFiles = computed(() => searchFiles(files.value, query.value))

function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ---------- 文件树构建 ----------
const tree = computed(() => {
  const folderNodes = new Map()
  const folderList = []
  for (const f of folders.value) {
    const node = {
      type: 'folder',
      id: f.id,
      name: f.name,
      parentId: f.parentId || null,
      sortOrder: Number(f.sortOrder) || 0,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt || f.createdAt,
      children: [],
    }
    folderNodes.set(String(f.id), node)
    folderList.push(node)
  }
  const rootFiles = []
  for (const file of files.value) {
    const node = {
      type: 'file',
      id: file.id,
      title: file.title,
      folderId: file.folderId || null,
      sortOrder: Number(file.sortOrder) || 0,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      children: [],
    }
    const parent = file.folderId ? folderNodes.get(String(file.folderId)) : null
    if (parent) parent.children.push(node)
    else rootFiles.push(node)
  }
  for (const node of folderList) {
    if (node.parentId && folderNodes.has(String(node.parentId))) {
      folderNodes.get(String(node.parentId)).children.push(node)
    }
  }
  const sortGroup = (list) => {
    const dirs = list.filter((n) => n.type === 'folder').sort((a, b) => a.sortOrder - b.sortOrder)
    const fls = list.filter((n) => n.type === 'file').sort((a, b) => a.sortOrder - b.sortOrder)
    return [...dirs, ...fls]
  }
  for (const node of folderList) node.children = sortGroup(node.children)
  const rootDirs = folderList.filter((n) => !n.parentId || !folderNodes.has(String(n.parentId)))
  return sortGroup([...rootDirs, ...rootFiles])
})

function flatten(nodes, depth, out) {
  for (const node of nodes) {
    out.push({ ...node, depth })
    if (node.type === 'folder' && !collapsedFolders.has(String(node.id))) {
      flatten(node.children, depth + 1, out)
    }
  }
  return out
}

const visibleRows = computed(() => (query.value.trim() ? [] : flatten(tree.value, 0, [])))

// ---------- 加载 ----------
async function loadAll() {
  try {
    const [fileData, folderData] = await Promise.all([
      markdownApi.listFiles(),
      markdownApi.listFolders(),
    ])
    files.value = (Array.isArray(fileData?.list) ? fileData.list : []).map((f) => ({
      ...f,
      folderId: f.folderId || null,
    }))
    folders.value = (Array.isArray(folderData?.list) ? folderData.list : []).map((f) => ({
      ...f,
      parentId: f.parentId || null,
      updatedAt: f.updatedAt || f.createdAt || '',
    }))
    if (!currentFile.value && files.value.length) {
      await openFile(files.value[0].id)
    }
  } catch (err) {
    flashNotice('加载失败：' + err.message, true)
  }
}

// ---------- 文档加载 / 自动保存 ----------
function loadFile(file) {
  activeId.value = file.id
  draftTitle.value = file.title || '无标题文档'
  draftContent.value = file.content || ''
  dirty.value = false
  statusError.value = false
  statusText.value = '已保存'
  activeOutlineId.value = ''
  renamingFileId.value = null
  fileDeleteArmedId.value = ''
  importMenuOpen.value = false
  exportMenuOpen.value = false
  hideRowBar()
  hideImageMenu()
  clearSelectedBoard()
  nextTick(() => renderEditor())
}

async function openFile(id) {
  if (String(id) === String(activeId.value)) return
  await flushPendingSave()
  let file = files.value.find((f) => String(f.id) === String(id))
  if (!file) return
  if (typeof file.content === 'undefined') {
    try {
      const data = await markdownApi.getFile(id)
      const loaded = data?.file
      if (!loaded) throw new Error('文件不存在')
      const idx = files.value.findIndex((f) => String(f.id) === String(id))
      if (idx !== -1) {
        files.value.splice(idx, 1, { ...files.value[idx], ...loaded, content: loaded.content || '' })
      }
      file = loaded
    } catch (err) {
      flashNotice('打开文档失败：' + err.message, true)
      return
    }
  }
  loadFile(file)
}

function markChanged() {
  dirty.value = true
  statusError.value = false
  statusText.value = '未保存'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { saveNow() }, 900)
}

/** 自动保存（输入防抖 / Ctrl+S 立即触发 / 切换文档前冲刷） */
async function saveNow() {
  clearTimeout(saveTimer)
  const file = currentFile.value
  if (!file || !dirty.value) return
  const title = draftTitle.value.trim()
  if (!title) {
    statusText.value = '标题不能为空'
    statusError.value = true
    return
  }
  const snapshot = { title, content: draftContent.value }
  statusText.value = '保存中…'
  statusError.value = false
  try {
    const data = await markdownApi.saveFile(file.id, snapshot)
    const saved = data?.file || { ...file, ...snapshot, updatedAt: new Date().toISOString() }
    const idx = files.value.findIndex((f) => String(f.id) === String(file.id))
    if (idx !== -1) files.value.splice(idx, 1, { ...files.value[idx], ...saved })
    if (draftTitle.value.trim() === snapshot.title && draftContent.value === snapshot.content) {
      dirty.value = false
      statusText.value = '已保存'
      statusError.value = false
    }
  } catch (err) {
    statusText.value = '保存失败：' + err.message
    statusError.value = true
  }
}

async function flushPendingSave() {
  clearTimeout(saveTimer)
  if (dirty.value) await saveNow()
}

// ---------- 文档 CRUD ----------
async function createNewFile(folderId = null) {
  await flushPendingSave()
  const title = `未命名文档 ${files.value.length + 1}`
  try {
    if (isMobile.value) {
      keepTreeForNewFile = true
      treeHidden.value = false
    }
    const data = await markdownApi.createFile({ title, content: '', folderId })
    const file = data?.file
    if (!file) throw new Error('服务端未返回新文件')
    files.value.unshift({ ...file, folderId: file.folderId || null })
    if (folderId) collapsedFolders.delete(String(folderId))
    query.value = ''
    loadFile(file)
    // 与新增目录保持一致：创建后立即在文件树中内联编辑名称（选中默认标题，可直接输入覆盖）
    startRenameFile({ id: file.id, title: file.title })
    flashNotice('已新建文档，可直接修改名称')
  } catch (err) {
    flashNotice('新建失败：' + err.message, true)
  }
}

function startRenameFile(row) {
  fileDeleteArmedId.value = ''
  renamingFileId.value = String(row.id)
  fileDraft.value = row.title || ''
  nextTick(() => {
    const input = Array.isArray(renameInputRef.value) ? renameInputRef.value[0] : renameInputRef.value
    input?.focus?.()
    input?.select?.()
  })
}

function cancelRenameFile() {
  renamingFileId.value = null
  fileDraft.value = ''
}

async function commitRenameFile(id) {
  if (renamingFileId.value !== String(id)) return
  const title = fileDraft.value.trim()
  renamingFileId.value = null
  const file = files.value.find((f) => String(f.id) === String(id))
  if (!file || !title || title === file.title) return
  try {
    if (String(id) === String(activeId.value)) {
      draftTitle.value = title
      dirty.value = true
      await saveNow()
    } else {
      const data = await markdownApi.saveFile(id, { title, content: file.content || '' })
      const saved = data?.file || { ...file, title, updatedAt: new Date().toISOString() }
      const idx = files.value.findIndex((f) => String(f.id) === String(id))
      if (idx !== -1) files.value.splice(idx, 1, { ...files.value[idx], ...saved })
      flashNotice('文档已重命名')
    }
  } catch (err) {
    flashNotice('重命名失败：' + err.message, true)
  }
}

async function copyFile(row) {
  await flushPendingSave()
  const file = files.value.find((f) => String(f.id) === String(row.id))
  if (!file) return
  try {
    const data = await markdownApi.createFile({
      title: `${file.title || '未命名文档'} 副本`,
      content: file.content || '',
      folderId: file.folderId || null,
    })
    const copy = data?.file
    if (!copy) throw new Error('服务端未返回副本')
    const idx = files.value.findIndex((f) => String(f.id) === String(file.id))
    const insertAt = idx === -1 ? files.value.length : idx + 1
    files.value.splice(insertAt, 0, { ...copy, folderId: copy.folderId || null })
    if (file.folderId) collapsedFolders.delete(String(file.folderId))
    loadFile(copy)
    flashNotice('已复制文档')
  } catch (err) {
    flashNotice('复制失败：' + err.message, true)
  }
}

async function requestDeleteFile(row) {
  if (fileDeleteArmedId.value !== String(row.id)) {
    fileDeleteArmedId.value = String(row.id)
    flashNotice('再次点击「确认」将永久删除该文档')
    return
  }
  fileDeleteArmedId.value = ''
  const wasActive = String(row.id) === String(activeId.value)
  if (wasActive) clearTimeout(saveTimer)
  try {
    await markdownApi.deleteFile(row.id)
    files.value = files.value.filter((f) => String(f.id) !== String(row.id))
    if (wasActive) {
      dirty.value = false
      const next = files.value[0]
      if (next) {
        loadFile(next)
      } else {
        activeId.value = null
        draftTitle.value = ''
        draftContent.value = ''
        outline.value = []
      }
    }
    flashNotice('文档已删除')
  } catch (err) {
    flashNotice('删除失败：' + err.message, true)
  }
}

// ---------- 目录 CRUD ----------
async function createRootFolder() {
  await createFolderUnder(null)
}

async function createSubFolder(parentId) {
  await createFolderUnder(parentId)
}

async function createFolderUnder(parentId) {
  const name = `新建目录 ${folders.value.length + 1}`
  try {
    const data = await markdownApi.createFolder({ name, parentId })
    const folder = data?.folder
    if (!folder) throw new Error('服务端未返回新目录')
    folders.value.push({ ...folder, parentId: folder.parentId || null, updatedAt: folder.updatedAt || folder.createdAt || '' })
    if (parentId) collapsedFolders.delete(String(parentId))
    flashNotice('已新建目录')
    startRenameFolder({ id: folder.id, name: folder.name })
  } catch (err) {
    flashNotice('新建目录失败：' + err.message, true)
  }
}

function toggleFolder(id) {
  const key = String(id)
  if (collapsedFolders.has(key)) collapsedFolders.delete(key)
  else collapsedFolders.add(key)
}

function expandAllFolders() {
  collapsedFolders.clear()
}

function collapseAllFolders() {
  for (const f of folders.value) collapsedFolders.add(String(f.id))
}

/** 所有目录是否都处于收起状态（决定「全部收起 / 全部展出」按钮文案） */
const allFoldersCollapsed = computed(() => {
  const list = folders.value || []
  return list.length > 0 && list.every((f) => collapsedFolders.has(String(f.id)))
})

function toggleAllFolders() {
  if (allFoldersCollapsed.value) expandAllFolders()
  else collapseAllFolders()
}

function startRenameFolder(row) {
  folderDeleteArmedId.value = ''
  renamingFolderId.value = String(row.id)
  folderDraft.value = row.name || ''
  nextTick(() => {
    const input = Array.isArray(renameInputRef.value) ? renameInputRef.value[0] : renameInputRef.value
    input?.focus?.()
    input?.select?.()
  })
}

function cancelRenameFolder() {
  renamingFolderId.value = null
  folderDraft.value = ''
}

async function commitRenameFolder(id) {
  if (renamingFolderId.value !== String(id)) return
  const name = folderDraft.value.trim()
  renamingFolderId.value = null
  const folder = folders.value.find((f) => String(f.id) === String(id))
  if (!folder || !name || name === folder.name) return
  try {
    const data = await markdownApi.updateFolder(id, { name })
    const saved = data?.folder || { ...folder, name }
    const idx = folders.value.findIndex((f) => String(f.id) === String(id))
    if (idx !== -1) folders.value.splice(idx, 1, { ...folders.value[idx], ...saved })
    flashNotice('目录已重命名')
  } catch (err) {
    flashNotice('重命名失败：' + err.message, true)
  }
}

async function requestDeleteFolder(row) {
  if (folderDeleteArmedId.value !== String(row.id)) {
    folderDeleteArmedId.value = String(row.id)
    flashNotice('再次点击「确认」将删除该目录，内部文档会移至上级')
    return
  }
  folderDeleteArmedId.value = ''
  const parentId = row.parentId || null
  try {
    await markdownApi.deleteFolder(row.id)
    folders.value = folders.value
      .filter((f) => String(f.id) !== String(row.id))
      .map((f) => (String(f.parentId) === String(row.id) ? { ...f, parentId } : f))
    files.value = files.value.map((f) => (String(f.folderId) === String(row.id) ? { ...f, folderId: parentId } : f))
    flashNotice('目录已删除')
  } catch (err) {
    flashNotice('删除目录失败：' + err.message, true)
  }
}

// ---------- 飞书式富文本编辑器：渲染 / 大纲 / 工具栏 ----------
function syncEditorEmptyState(ed) {
  if (!ed) return
  // 列表 / 引用 / 标题等块级结构即使还没输入文字，也说明编辑区已有内容：
  // 仅用 textContent 判断会让占位提示词继续显示，与刚插入的无序列表重叠
  const hasBlock = !!ed.querySelector('ul,ol,li,blockquote,h1,h2,h3,h4,h5,h6,img,hr,table,pre,.md-board')
  const empty = !ed.textContent.trim() && !hasBlock
  ed.classList.toggle('is-empty', empty)
}

/** 画板是不可编辑块：保证其前后都有可编辑段落，避免文档仅有画板时无法再输入内容 */
function ensureEditableAroundBoards(ed) {
  if (!ed) return
  const blankP = () => {
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    return p
  }
  // 画板位于最前：前面补空段落
  const first = ed.firstElementChild
  if (first?.classList?.contains('md-board')) ed.insertBefore(blankP(), first)
  // 画板位于最后：后面补空段落
  const last = ed.lastElementChild
  if (last?.classList?.contains('md-board')) ed.appendChild(blankP())
  // 编辑器完全为空：补一个空段落
  if (!ed.firstElementChild) ed.appendChild(blankP())
}

function renderEditor() {
  const ed = editorRef.value
  if (!ed) return
  ed.innerHTML = renderMarkdown(draftContent.value) || '<p><br></p>'
  ensureEditableAroundBoards(ed)
  ensureBlockIds(ed)
  clearSelectedImage()
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  resetHistory()
}

// ---------- 撤销 / 重做（快照栈） ----------
function updateHistoryDataset() {
  const ed = editorRef.value
  if (!ed) return
  ed.dataset.undoCount = String(Math.max(0, historyIndex))
  ed.dataset.redoCount = String(Math.max(0, historyStack.length - 1 - historyIndex))
}

function resetHistory() {
  const ed = editorRef.value
  historyStack = []
  historyIndex = -1
  if (!ed) return
  historyStack = [ed.innerHTML || '<p><br></p>']
  historyIndex = 0
  updateHistoryDataset()
}

function recordHistory() {
  const ed = editorRef.value
  if (!ed) return
  const html = ed.innerHTML || '<p><br></p>'
  if (!historyStack.length) {
    historyStack = [html]
    historyIndex = 0
    updateHistoryDataset()
    return
  }
  if (historyStack[historyIndex] === html) {
    updateHistoryDataset()
    return
  }
  historyStack = historyStack.slice(0, historyIndex + 1)
  historyStack.push(html)
  if (historyStack.length > 200) historyStack.shift()
  historyIndex = historyStack.length - 1
  updateHistoryDataset()
}

function applyHistorySnapshot(html, action) {
  const ed = editorRef.value
  if (!ed) return
  historyRestoring = true
  try {
    ed.innerHTML = html && String(html).trim() ? html : '<p><br></p>'
    ensureEditableAroundBoards(ed)
    ensureBlockIds(ed)
    clearSelectedImage()
    clearSelectedBoard()
    draftContent.value = htmlToMarkdown(ed.innerHTML)
    syncEditorEmptyState(ed)
    refreshOutline()
    updateBlockValue()
    hideRowBar()
    markChanged()
    ed.dataset.lastHistory = action
    try {
      const sel = window.getSelection()
      if (sel) {
        const range = document.createRange()
        range.selectNodeContents(ed)
        range.collapse(false)
        sel.removeAllRanges()
        sel.addRange(range)
      }
    } catch (_) {
      /* 忽略选区异常 */
    }
    updateHistoryDataset()
  } finally {
    historyRestoring = false
  }
}

function undoEditor() {
  if (historyIndex <= 0) return false
  historyIndex -= 1
  applyHistorySnapshot(historyStack[historyIndex], 'undo')
  return true
}

function redoEditor() {
  if (historyIndex >= historyStack.length - 1) return false
  historyIndex += 1
  applyHistorySnapshot(historyStack[historyIndex], 'redo')
  return true
}

function clearSelectedImage() {
  const ed = editorRef.value
  if (ed) {
    ed.querySelectorAll('img.is-selected, img.md-img-selected').forEach((el) => el.classList.remove('is-selected', 'md-img-selected'))
  }
  selectedImage.value = null
}

function refreshOutline() {
  const ed = editorRef.value
  if (!ed) {
    outline.value = []
    return
  }
  const els = Array.from(ed.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  els.forEach((el, i) => { el.id = `md-heading-${i}` })
  outline.value = els.map((el, i) => ({
    id: `md-heading-${i}`,
    level: Number(el.tagName.slice(1)),
    text: (el.textContent || '').trim() || '无标题',
  }))
}

function jumpToHeading(item) {
  const el = editorRef.value?.querySelector(`#${item.id}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  activeOutlineId.value = item.id
  // 手机：大纲是浮层，跳转后自动收起
  if (isMobile.value) outlineCollapsed.value = true
}

function updateBlockValue() {
  try {
    const sel = window.getSelection()
    if (!sel || !sel.rangeCount || !editorRef.value) return
    let node = sel.anchorNode
    if (!node || !editorRef.value.contains(node)) return
    if (node.nodeType === 3) node = node.parentElement
    const block = node?.closest?.('h1,h2,h3,h4,h5,h6,p,blockquote,pre,div')
    if (!block) return
    const tag = block.tagName.toLowerCase()
    blockValue.value = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre'].includes(tag) ? tag : 'p'
  } catch (_) {
    /* 忽略选择异常 */
  }
}

function ensureSelectionInEditor() {
  const ed = editorRef.value
  if (!ed) return
  ed.focus()
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || !ed.contains(sel.anchorNode)) {
    const range = document.createRange()
    range.selectNodeContents(ed)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

function execCmd(command, value) {
  const ed = editorRef.value
  if (!ed) return
  if (command === 'undo') {
    undoEditor()
    return
  }
  if (command === 'redo') {
    redoEditor()
    return
  }
  ensureSelectionInEditor()
  try {
    document.execCommand(command, false, value)
  } catch (_) {
    /* 忽略不支持的指令 */
  }
  handleEditorInput()
}

function handleBlockChange(event) {
  const tag = event.target.value || 'p'
  execCmd('formatBlock', `<${tag}>`)
  blockValue.value = tag
}

const INSERT_BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR'])

function isInsertBlockNode(node) {
  return node?.nodeType === 1 && INSERT_BLOCK_TAGS.has(node.tagName)
}

function hasEditableContent(node) {
  if (!node) return false
  if (node.nodeType === 3) return !!String(node.nodeValue || '').trim()
  if (node.nodeType === 11) return Array.from(node.childNodes).some((c) => hasEditableContent(c))
  if (node.nodeType !== 1) return false
  if ((node.textContent || '').trim()) return true
  return !!node.querySelector?.('img,hr,table,pre')
}

function wrapInlineNodeAsParagraph(node) {
  const p = document.createElement('p')
  p.appendChild(node)
  if (!p.textContent && !p.querySelector('img,br')) p.innerHTML = '<br>'
  return p
}

/**
 * 在光标处插入 HTML：
 * - 纯行内内容直接插入当前块，不破坏段落；
 * - 含块级元素（标题/段落/列表/引用/代码块/表格/分割线）时，按光标拆分当前块，
 *   把块作为兄弟节点插入顶层，避免出现 <p><h1>…</h1></p> 这类非法嵌套导致
 *   正文被误判为 H1、大纲与正文不一致、刷新后才恢复正常的问题。
 */
function insertHtmlAtCaret(html) {
  const ed = editorRef.value
  if (!ed) return
  ensureSelectionInEditor()
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return
  const range = sel.getRangeAt(0)
  range.deleteContents()
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  const nodes = Array.from(tpl.content.childNodes).filter((n) => !(n.nodeType === 3 && !n.nodeValue.trim()))
  if (!nodes.length) return

  const hasBlock = nodes.some((n) => isInsertBlockNode(n))
  if (!hasBlock) {
    const frag = document.createDocumentFragment()
    nodes.forEach((n) => frag.appendChild(n))
    const lastInline = frag.lastChild
    range.insertNode(frag)
    if (lastInline) {
      const next = document.createRange()
      next.setStartAfter(lastInline)
      next.collapse(true)
      sel.removeAllRanges()
      sel.addRange(next)
    }
    return
  }

  // 仅允许在编辑器内的块级容器中拆分插入
  let block = range.startContainer
  if (block.nodeType === 3) block = block.parentElement
  block = block?.closest?.('p,h1,h2,h3,h4,h5,h6,blockquote,pre,div,li,td,th') || null
  if (block && (block === ed || !ed.contains(block))) block = null

  // 列表项 / 表格单元格内粘贴块：插到列表 / 表格之后，避免产生非法嵌套
  if (block && (block.tagName === 'LI' || block.tagName === 'TD' || block.tagName === 'TH')) {
    const outer = block.tagName === 'LI' ? block.closest('ul,ol') : block.closest('table')
    if (outer && ed.contains(outer)) {
      const topBlock = outer
      let nodeAfter = topBlock.nextSibling
      while (nodeAfter && nodeAfter.nodeType === 3 && !nodeAfter.nodeValue.trim()) nodeAfter = nodeAfter.nextSibling
      const beforeText = block.tagName === 'LI' ? (block.textContent || '').trim() : ''
      // 若列表项/单元格为空，直接替换为空段落后再插入块
      if (!beforeText) {
        if (block.tagName === 'LI') {
          const li = block
          const list = li.closest('ul,ol')
          li.remove()
          if (list && !list.children.length) list.remove()
        }
      }
      block = topBlock
      const fragNodes = nodes.map((n) => (isInsertBlockNode(n) ? n : wrapInlineNodeAsParagraph(n)))
      const lastPasted = fragNodes[fragNodes.length - 1]
      const holder = document.createDocumentFragment()
      fragNodes.forEach((n) => holder.appendChild(n))
      topBlock.parentNode.insertBefore(holder, topBlock.nextSibling)
      if (nodeAfter && nodeAfter.parentNode) {
        // 若原位置后还有兄弟节点，保持它们位于粘贴内容之后
        void nodeAfter
      }
      try {
        const r = document.createRange()
        r.selectNodeContents(lastPasted)
        r.collapse(false)
        sel.removeAllRanges()
        sel.addRange(r)
      } catch (_) {
        /* 忽略选区异常 */
      }
      return
    }
  }

  if (!block) {
    // 光标直接位于编辑器根节点：按顶层块插入
    const fragNodes = nodes.map((n) => (isInsertBlockNode(n) ? n : wrapInlineNodeAsParagraph(n)))
    const lastPasted = fragNodes[fragNodes.length - 1]
    const holder = document.createDocumentFragment()
    fragNodes.forEach((n) => holder.appendChild(n))
    let ref = null
    if (range.startContainer === ed) ref = ed.childNodes[range.startOffset] || null
    else if (range.startContainer.nodeType === 1 && range.startContainer.parentNode === ed) ref = range.startContainer.nextSibling
    ed.insertBefore(holder, ref)
    try {
      const r = document.createRange()
      r.selectNodeContents(lastPasted)
      r.collapse(false)
      sel.removeAllRanges()
      sel.addRange(r)
    } catch (_) {}
    return
  }

  const isEmptyPlaceholder = !hasEditableContent(block) && !block.querySelector('pre')
  let afterFrag = null
  if (!isEmptyPlaceholder) {
    try {
      const afterRange = document.createRange()
      afterRange.setStart(range.startContainer, range.startOffset)
      afterRange.setEnd(block, block.childNodes.length)
      afterFrag = afterRange.extractContents()
    } catch (_) {
      afterFrag = null
    }
  }
  const keepBefore = !isEmptyPlaceholder && hasEditableContent(block)
  const hasAfter = !!afterFrag && hasEditableContent(afterFrag)

  const pastedNodes = nodes.map((n) => (isInsertBlockNode(n) ? n : wrapInlineNodeAsParagraph(n)))
  const lastPasted = pastedNodes[pastedNodes.length - 1]
  const holder = document.createDocumentFragment()
  pastedNodes.forEach((n) => holder.appendChild(n))

  let afterEl = null
  if (hasAfter) {
    const afterTag = /^H[1-6]$/.test(block.tagName) ? 'p' : block.tagName.toLowerCase()
    afterEl = document.createElement(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'div'].includes(afterTag) ? afterTag : 'p')
    afterEl.appendChild(afterFrag)
  }

  if (keepBefore) {
    const parent = block.parentNode
    parent.insertBefore(holder, block.nextSibling)
    if (afterEl) parent.insertBefore(afterEl, lastPasted.nextSibling)
  } else {
    const parent = block.parentNode
    parent.insertBefore(holder, block)
    if (afterEl) parent.insertBefore(afterEl, lastPasted.nextSibling)
    block.remove()
  }

  try {
    const r = document.createRange()
    r.selectNodeContents(lastPasted)
    r.collapse(false)
    sel.removeAllRanges()
    sel.addRange(r)
  } catch (_) {
    /* 忽略选区异常 */
  }
}

function insertInlineCode() {
  if (!editorRef.value) return
  ensureSelectionInEditor()
  const sel = window.getSelection()
  const range = sel.getRangeAt(0)
  const selected = range.toString()
  insertHtmlAtCaret(`<code>${escapeHtml(selected || '代码')}</code>`)
  handleEditorInput()
}

function insertLink() {
  if (!editorRef.value) return
  ensureSelectionInEditor()
  const sel = window.getSelection()
  const range = sel.getRangeAt(0)
  const selected = range.toString()
  const label = escapeHtml(selected || '链接文字')
  insertHtmlAtCaret(`<a href="https://" target="_blank" rel="noopener noreferrer">${label}</a>`)
  handleEditorInput()
}

function insertTable(rows = 2, cols = 2) {
  if (!editorRef.value) return
  const r = Math.min(20, Math.max(1, Math.round(Number(rows) || 2)))
  const c = Math.min(12, Math.max(1, Math.round(Number(cols) || 2)))
  const head = `<thead><tr>${Array.from({ length: c }, () => '<th>列</th>').join('')}</tr></thead>`
  const body = `<tbody>${Array.from({ length: Math.max(1, r - 1) }, () => `<tr>${Array.from({ length: c }, () => '<td><br></td>').join('')}</tr>`).join('')}</tbody>`
  insertHtmlAtCaret(`<div class="md-table-wrap"><table class="md-table">${head}${body}</table></div><p><br></p>`)
  handleEditorInput()
}

/* ---------- 文档表格：悬浮菜单 / 行列选中 / 合并拆分 / 背景色 / 表头 / 宽高 / 插图 ---------- */
function tableRows(table) {
  if (!table) return []
  return Array.from(table.querySelectorAll('tr'))
}
function tableCellEls(table) {
  if (!table) return []
  return Array.from(table.querySelectorAll('tr > th, tr > td'))
}
function clearTableSelection() {
  tableCellEls(tableMenu.table).forEach((cell) => cell.classList.remove('md-cell-sel', 'md-row-sel', 'md-col-sel'))
  tableSel.type = ''
  tableSel.r = -1
  tableSel.c = -1
}
function hideTableMenu() {
  tableGrid.visible = false
  tableGrid.rows = []
  tableGrid.cols = []
  tableMenu.visible = false
  tableMenu.table = null
  tableCellMenu.visible = false
  tableFeedback.value = ''
  clearTableSelection()
}
/** 点击表格单元格：定位行列、显示悬浮菜单 */
function activateTable(table, cell, event, keepSelection = false) {
  if (!editorRef.value || !table || !editorRef.value.contains(table)) return
  if (!keepSelection) clearTableSelection()
  tableMenu.table = table
  const rows = tableRows(table)
  const r = rows.indexOf(cell.parentElement)
  const rowCells = cell.parentElement ? Array.from(cell.parentElement.children) : []
  const c = rowCells.indexOf(cell)
  tableSel.r = r
  tableSel.c = c
  if (!keepSelection && r >= 0) {
    rows.forEach((tr) => { if (tr === cell.parentElement) Array.from(tr.children).forEach((td) => td.classList.add('md-row-sel')) })
    tableSel.type = 'row'
  }
  tableMenu.rows = rows.length
  tableMenu.cols = Math.max(...rows.map((tr) => tr.children.length), 0)
  const rect = table.getBoundingClientRect()
  tableMenu.top = Math.max(8, rect.top - 44)
  tableMenu.left = Math.max(8, Math.min(rect.left, window.innerWidth - 470))
  tableMenu.visible = true
  refreshTableInserts()
  refreshTableGrid()
  if (event) {
    tableCellMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 60))
    tableCellMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 260))
  }
}
/** 计算文档表格插入按钮的位置（各列分隔线 + 边界） */
function refreshTableInserts() {
  const table = tableMenu.table
  if (!table || !editorRef.value?.contains(table)) { tableInserts.col = []; tableInserts.row = []; return }
  const rows = tableRows(table)
  const firstRow = rows[0]
  if (!firstRow) return
  const cells = Array.from(firstRow.children)
  const cols = cells.length
  const tc = table.getBoundingClientRect()
  const col = []
  for (let i = 0; i <= cols; i++) {
    const edge = i === 0 ? cells[0]?.getBoundingClientRect() : i === cols ? cells[cols - 1]?.getBoundingClientRect() : null
    let x
    if (i === 0) x = edge ? edge.left : tc.left
    else if (i === cols) x = edge ? edge.right : tc.right
    else x = cells[i]?.getBoundingClientRect().left || tc.left
    col.push({ index: i, x: Math.round(x), y: Math.round(tc.top - 8) })
  }
  const row = []
  rows.forEach((tr, i) => {
    const rc = tr.getBoundingClientRect()
    row.push({ index: i, x: Math.round(tc.left - 8), y: Math.round(rc.top) })
  })
  const lastRow = rows[rows.length - 1]?.getBoundingClientRect()
  if (lastRow) row.push({ index: rows.length, x: Math.round(tc.left - 8), y: Math.round(lastRow.bottom) })
  tableInserts.col = col
  tableInserts.row = row
}
/** 刷新 Excel 式行号 / 列标覆盖层位置 */
function refreshTableGrid() {
  const table = tableMenu.table
  const ed = editorRef.value
  if (!table || !ed?.contains(table)) { tableGrid.visible = false; tableGrid.rows = []; tableGrid.cols = []; return }
  const tc = table.getBoundingClientRect()
  const er = ed.getBoundingClientRect()
  // 行号 / 列标 clamp 在编辑器可视区内，避免贴近边缘时越界被裁切
  const minX = Math.max(6, er.left + 4)
  const minY = Math.max(6, er.top + 4)
  const rows = tableRows(table)
  const gridX = tc.left - 26 >= minX ? Math.round(tc.left - 26) : Math.round(minX)
  tableGrid.rows = rows.map((tr, i) => {
    const r = tr.getBoundingClientRect()
    return { index: i, x: gridX, y: Math.round(r.top + 1), w: 22, h: Math.max(14, Math.round(r.height - 2)) }
  })
  const firstRow = rows[0]
  const cells = firstRow ? Array.from(firstRow.children) : []
  const gridY = tc.top - 24 >= minY ? Math.round(tc.top - 24) : Math.round(minY)
  tableGrid.cols = cells.map((td, i) => {
    const r = td.getBoundingClientRect()
    return { index: i, x: Math.round(r.left), y: gridY, w: Math.max(20, Math.round(r.width - 1)), h: 20 }
  })
  tableGrid.visible = true
}
/** 行号 / 列标点击：一键选中整行 / 整列（Ctrl 追加、Shift 区间多选） */
function selectDocRowCol(axis, index, event) {
  const table = tableMenu.table
  if (!table) return
  const rows = tableRows(table)
  const add = event.ctrlKey || event.metaKey
  const range = event.shiftKey
  if (!add && !range) {
    tableCellEls(table).forEach((td) => td.classList.remove('md-cell-sel', 'md-row-sel', 'md-col-sel'))
    tableSel.multi = [index]
  } else if (range && tableSel.multi.length) {
    const start = tableSel.multi[0]
    const lo = Math.min(start, index)
    const hi = Math.max(start, index)
    const total = axis === 'col' ? (tableRows(table)[0]?.children.length || 1) : rows.length
    tableSel.multi = Array.from({ length: total }, (_, i) => i).filter((i) => i >= lo && i <= hi)
  } else if (add) {
    const i = tableSel.multi.indexOf(index)
    if (i >= 0) tableSel.multi.splice(i, 1)
    else tableSel.multi.push(index)
  }
  tableSel.type = axis
  if (axis === 'col') tableSel.c = index
  else tableSel.r = index
  tableSel.count = tableSel.multi.length
  tableCellEls(table).forEach((td) => {
    const ci = Array.from(td.parentElement.children).indexOf(td)
    const ri = tableRows(table).indexOf(td.parentElement)
    const hit = axis === 'col' ? tableSel.multi.includes(ci) : tableSel.multi.includes(ri)
    td.classList.toggle('md-cell-sel', hit)
    td.classList.toggle(axis === 'col' ? 'md-col-sel' : 'md-row-sel', hit)
  })
}
/** Excel 式列宽拖拽 */
function startDocColResize(index, event) {
  const table = tableMenu.table
  if (!table) return
  const td = tableRows(table)[0]?.children[index]
  if (!td) return
  tableColResize.active = true
  tableColResize.index = index
  tableColResize.startX = event.clientX
  tableColResize.startW = td.getBoundingClientRect().width
  event.preventDefault()
  event.stopPropagation()
}
function onDocColResizeMove(event) {
  if (!tableColResize.active) return
  const table = tableMenu.table
  if (!table) return
  const w = Math.max(40, tableColResize.startW + event.clientX - tableColResize.startX)
  table.style.tableLayout = 'fixed'
  tableRows(table).forEach((tr) => { const td = tr.children[tableColResize.index]; if (td) td.style.width = `${w}px` })
}
/** Excel 式键盘导航：Tab / Enter / 方向键在单元格间移动 */
function docTableKeyNav(event) {
  const sel = window.getSelection()
  if (!sel?.rangeCount) return false
  const anchor = sel.anchorNode
  const cell = (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest?.('td, th')
  const ed = editorRef.value
  if (!cell || !ed?.contains(cell)) return false
  const key = String(event.key || '')
  let dr = null
  let dc = 0
  if (key === 'Tab') { dr = 0; dc = event.shiftKey ? -1 : 1 }
  else if (key === 'Enter') { dr = 1; dc = 0 }
  else if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'ArrowLeft' || key === 'ArrowRight') {
    if (event.shiftKey || event.ctrlKey || event.metaKey) return false
    dr = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    dc = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  }
  if (dr === null) return false
  event.preventDefault()
  const tr = cell.parentElement
  const cells = Array.from(tr.children)
  const ci = cells.indexOf(cell)
  let target = null
  if (dr !== 0) {
    const rows = tableRows(cell.closest('table'))
    const ri = rows.indexOf(tr)
    const nextRow = rows[ri + dr]
    if (nextRow) target = nextRow.children[Math.min(ci, nextRow.children.length - 1)]
  } else {
    target = cells[ci + dc]
  }
  if (!target) return true
  try {
    const rg = document.createRange()
    rg.selectNodeContents(target)
    rg.collapse(true)
    sel.removeAllRanges()
    sel.addRange(rg)
  } catch (_) { /* 忽略选区异常 */ }
  return true
}
function openTableInsertMenu(axis, index, event) {
  tableInsertMenu.visible = true
  tableInsertMenu.axis = axis
  tableInsertMenu.index = index
  tableInsertMenu.x = Math.max(8, Math.min(event.clientX, window.innerWidth - 260))
  tableInsertMenu.y = Math.max(8, Math.min(event.clientY, window.innerHeight - 60))
}
function confirmTableInsert() {
  const table = tableMenu.table
  const menu = document.querySelector('[data-md-table-insert-menu]')
  tableInsertMenu.visible = false
  if (!table || !editorRef.value?.contains(table)) return
  const equal = menu?.querySelector('[data-md-equal]')?.checked !== false
  const rows = tableRows(table)
  if (tableInsertMenu.axis === 'col') {
    const cols = rows[0]?.children.length || 1
    rows.forEach((tr) => {
      const ref = tr.children[Math.min(tableInsertMenu.index, tr.children.length - 1)] || tr.lastElementChild
      const td = document.createElement(tr.parentElement?.tagName === 'THEAD' ? 'th' : 'td')
      td.innerHTML = '<br>'
      if (ref) ref.insertAdjacentElement('beforebegin', td)
      else tr.appendChild(td)
    })
    if (equal) {
      table.style.tableLayout = 'fixed'
      rows.forEach((tr) => Array.from(tr.children).forEach((td) => { td.style.width = `${100 / (cols + 1)}%` }))
    }
    if (menu?.querySelector('[data-md-headerrow]')?.checked && !table.tHead) {
      const first = rows[0]
      const thead = document.createElement('thead')
      const tr = document.createElement('tr')
      Array.from(first.children).forEach((td) => { const th = document.createElement('th'); th.innerHTML = td.innerHTML; tr.appendChild(th) })
      thead.appendChild(tr)
      table.insertBefore(thead, table.firstChild)
      first.remove()
    }
    tableFeedbackMsg('已插入列')
  } else {
    const cols = rows[0]?.children.length || 1
    const ref = rows[Math.min(tableInsertMenu.index, rows.length - 1)] || rows[rows.length - 1]
    const tr = document.createElement('tr')
    for (let i = 0; i < cols; i++) { const td = document.createElement('td'); td.innerHTML = '<br>'; tr.appendChild(td) }
    if (ref) ref.insertAdjacentElement('beforebegin', tr)
    else table.appendChild(tr)
    tableFeedbackMsg('已插入行')
  }
  handleEditorInput()
  if (tableMenu.table?.isConnected) { activateTable(tableMenu.table, tableMenu.table.querySelector('td,th'), null, true) }
}
function tableFeedbackMsg(text) {
  tableFeedback.value = text
  window.setTimeout(() => { if (tableFeedback.value === text) tableFeedback.value = '' }, 1600)
}
function tableAction(action) {
  const table = tableMenu.table
  if (!table || !editorRef.value?.contains(table)) { hideTableMenu(); return }
  const selCells = getTableSelectedCells(table)
  const cell = selCells[0] || table.querySelector('td,th')
  if (!cell) { hideTableMenu(); return }
  const row = cell.parentElement
  const rows = tableRows(table)
  const r = rows.indexOf(row)
  const c = Array.from(row.children).indexOf(cell)
  if (action === 'merge') {
    if (selCells.length < 2) { tableFeedbackMsg('请先选中多个单元格'); return }
    const rMin = Math.min(...selCells.map((x) => rows.indexOf(x.parentElement)))
    const rMax = Math.max(...selCells.map((x) => rows.indexOf(x.parentElement)))
    const first = selCells.find((x) => rows.indexOf(x.parentElement) === rMin && Array.from(x.parentElement.children).indexOf(x) === Math.min(...selCells.filter((y) => rows.indexOf(y.parentElement) === rMin).map((y) => Array.from(y.parentElement.children).indexOf(y))))
    const target = first || selCells[0]
    const span = selCells.length
    target.setAttribute('rowspan', String(Math.max(1, rMax - rMin + 1)))
    target.setAttribute('colspan', String(Math.max(1, span / Math.max(1, rMax - rMin + 1))))
    selCells.forEach((x) => { if (x !== target) x.remove() })
    clearTableSelection()
    tableFeedbackMsg('已合并')
  } else if (action === 'split') {
    const cs = Math.max(1, Number(cell.getAttribute('colspan') || 1))
    const rs = Math.max(1, Number(cell.getAttribute('rowspan') || 1))
    if (cs === 1 && rs === 1) { tableFeedbackMsg('该单元格未合并'); return }
    cell.removeAttribute('colspan'); cell.removeAttribute('rowspan')
    for (let i = 1; i < cs; i++) {
      const td = document.createElement('td'); td.innerHTML = '<br>'
      row.insertBefore(td, cell.nextSibling)
    }
    for (let i = 1; i < rs; i++) {
      const tr = document.createElement('tr')
      for (let j = 0; j < Math.max(1, cs); j++) { const td = document.createElement('td'); td.innerHTML = '<br>'; tr.appendChild(td) }
      row.parentElement.insertBefore(tr, row.nextSibling)
    }
    tableFeedbackMsg('已拆分')
  } else if (action === 'header') {
    if (table.tHead) {
      const firstRow = table.tHead.rows[0]
      if (firstRow) {
        const tbody = table.tBodies[0] || document.createElement('tbody')
        const tr = document.createElement('tr')
        Array.from(firstRow.children).forEach((th) => {
          const td = document.createElement('td'); td.innerHTML = th.innerHTML; tr.appendChild(td)
        })
        tbody.insertBefore(tr, tbody.firstChild)
        if (!table.contains(tbody)) table.appendChild(tbody)
        table.removeChild(table.tHead)
      }
    } else {
      const firstRow = table.querySelector('tbody tr') || table.querySelector('tr')
      if (firstRow) {
        const thead = document.createElement('thead')
        const tr = document.createElement('tr')
        Array.from(firstRow.children).forEach((td) => {
          const th = document.createElement('th'); th.innerHTML = td.innerHTML; tr.appendChild(th)
        })
        thead.appendChild(tr)
        table.insertBefore(thead, table.firstChild)
        if (firstRow.parentElement.children.length === 1) firstRow.parentElement.remove()
        else firstRow.remove()
      }
    }
    tableFeedbackMsg('已切换表头')
  } else if (action === 'row-add') {
    const tr = document.createElement('tr')
    const cols = rows[0]?.children.length || 1
    for (let i = 0; i < cols; i++) { const td = document.createElement('td'); td.innerHTML = '<br>'; tr.appendChild(td) }
    ;(table.tBodies[0] || table).appendChild(tr)
    tableFeedbackMsg('已增加一行')
  } else if (action === 'row-del') {
    if (r >= 0 && row) { row.remove(); tableFeedbackMsg('已删除行') }
    if (!table.querySelector('tr')) { table.remove(); hideTableMenu(); return }
  } else if (action === 'col-add') {
    rows.forEach((tr) => { const td = document.createElement(tr === rows[0] && rows[0].parentElement?.tagName === 'THEAD' ? 'th' : 'td'); td.innerHTML = '<br>'; tr.appendChild(td) })
    tableFeedbackMsg('已增加一列')
  } else if (action === 'col-del') {
    if (c >= 0) { rows.forEach((tr) => { if (tr.children[c]) tr.children[c].remove() }); tableFeedbackMsg('已删除列') }
  } else if (action === 'equal') {
    const cols = table.querySelectorAll('tr')[0]?.children.length || 1
    table.style.tableLayout = 'fixed'
    table.querySelectorAll('tr').forEach((tr) => {
      Array.from(tr.children).forEach((td) => { td.style.width = `${100 / cols}%` })
    })
    tableFeedbackMsg('已均分列宽')
  } else if (action === 'image') {
    tableCellImageInput(table, cell)
    return
  } else if (action === 'copy' || action === 'cut') {
    const ok = copyTextToClipboard(table.outerHTML)
    if (action === 'cut') {
      const wrap = table.closest('.md-table-wrap') || table
      wrap.remove()
      hideTableMenu()
      handleEditorInput()
    }
    flashNotice(action === 'copy' ? (ok ? '表格已复制' : '复制失败') : '表格已剪切')
    return
  } else if (action === 'delete') {
    const wrap = table.closest('.md-table-wrap') || table
    wrap.remove()
    hideTableMenu()
    handleEditorInput()
    flashNotice('表格已删除')
    return
  }
  handleEditorInput()
  if (tableMenu.table?.isConnected) activateTable(tableMenu.table, tableMenu.table.querySelector('td,th'))
}
function getTableSelectedCells(table) {
  return tableCellEls(table).filter((cell) => cell.classList.contains('md-cell-sel'))
}
/** 文档表格文字格式：作用于选中单元格 */
function tableFormat(kind, value) {
  const table = tableMenu.table
  if (!table) return
  const cells = getTableSelectedCells(table)
  if (!cells.length) return
  if (kind === 'clear') {
    cells.forEach((cell) => {
      cell.style.fontFamily = ''
      cell.style.fontSize = ''
      cell.style.fontWeight = ''
      cell.style.fontStyle = ''
      cell.style.textDecoration = ''
      cell.style.color = ''
      cell.style.backgroundColor = ''
      cell.style.textAlign = ''
    })
  } else {
    cells.forEach((cell) => {
      if (kind === 'bold') cell.style.fontWeight = cell.style.fontWeight === 'bold' ? '' : 'bold'
      else if (kind === 'italic') cell.style.fontStyle = cell.style.fontStyle === 'italic' ? '' : 'italic'
      else if (kind === 'underline' || kind === 'strike') {
        const cur = cell.style.textDecoration || ''
        cell.style.textDecoration = cur.includes(kind) ? cur.replace(kind, '').trim() : (cur ? cur + ' ' + kind : kind)
      } else if (kind === 'color') cell.style.color = value
      else if (kind === 'fontName') cell.style.fontFamily = value
      else if (kind === 'fontSize') cell.style.fontSize = value ? `${value}px` : ''
      else if (kind === 'align') cell.style.textAlign = value
    })
  }
  handleEditorInput()
}
function tableBgColor(value) {
  const table = tableMenu.table
  if (!table) return
  const cells = getTableSelectedCells(table)
  const targets = cells.length ? cells : tableCellEls(table).slice(0, 1)
  targets.forEach((cell) => { cell.style.backgroundColor = value })
}
function tableCellSize(value) {
  const table = tableMenu.table
  if (!table) return
  const cells = getTableSelectedCells(table)
  const targets = cells.length ? cells : tableCellEls(table).slice(0, 1)
  targets.forEach((cell) => {
    cell.style.minWidth = `${value}px`
    cell.style.height = `${Math.round(Number(value) * 0.5)}px`
  })
}
function tableInputDone() {
  if (tableMenu.table) handleEditorInput()
}
function tableCellImageInput(table, cell) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.style.display = 'none'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (file && editorRef.value?.contains(table)) {
      const reader = new FileReader()
      reader.onload = () => {
        const img = document.createElement('img')
        img.src = String(reader.result || '')
        img.alt = ''
        img.className = 'md-cell-img'
        cell.appendChild(img)
        handleEditorInput()
        tableFeedbackMsg('已插入图片')
      }
      reader.readAsDataURL(file)
    }
    input.remove()
  })
  document.body.appendChild(input)
  input.click()
}

function insertHr() {
  if (!editorRef.value) return
  insertHtmlAtCaret('<hr><p><br></p>')
  handleEditorInput()
}

function buildTaskBox(checked) {
  const box = document.createElement('span')
  box.className = 'md-task-box'
  box.setAttribute('contenteditable', 'false')
  box.textContent = checked ? '☑' : '☐'
  return box
}

function makeTaskItemFromLi(li, checked, contentHtml = '') {
  const tpl = document.createElement('template')
  tpl.innerHTML = contentHtml || ''
  li.classList.add('md-task-item')
  li.setAttribute('data-checked', String(!!checked))
  li.innerHTML = ''
  li.appendChild(buildTaskBox(!!checked))
  li.appendChild(tpl.content)
}

function createTaskItem(checked, text = '') {
  const li = document.createElement('li')
  makeTaskItemFromLi(li, checked, '')
  if (text) li.appendChild(document.createTextNode(text))
  return li
}

function placeCaretAtEnd(el) {
  if (!el || !el.isConnected) return
  const target = el.tagName === 'PRE' ? (el.querySelector('code') || el) : el
  const sel = window.getSelection()
  if (!sel) return
  try {
    const range = document.createRange()
    range.selectNodeContents(target)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  } catch (_) {
    /* 忽略选区异常 */
  }
}

/** 输入 Markdown 块标记（# / - / 1. / > / - [ ]）时即时转换对应块级元素 */
function applyMarkdownShortcut() {
  const ed = editorRef.value
  if (!ed) return
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return
  const range = sel.getRangeAt(0)
  const start = range.startContainer
  let block = start.nodeType === 3 ? start.parentElement : start
  if (!block || !ed.contains(block)) return

  // 普通列表项中输入 [ ] / [x] + 空格 → 任务列表项
  const li = block.closest('li')
  if (li && ed.contains(li) && !li.classList.contains('md-task-item')) {
    const text = li.textContent || ''
    const tm = text.match(/^\[([ xX])\]\s+(.*)$/s)
    if (tm) {
      const checked = tm[1].toLowerCase() === 'x'
      makeTaskItemFromLi(li, checked, '')
      if (tm[2]) li.appendChild(document.createTextNode(tm[2]))
      const list = li.parentElement
      if (list && /^(UL|OL)$/.test(list.tagName)) list.classList.add('md-task-list')
      placeCaretAtEnd(li)
    }
    return
  }

  block = block.closest('p, div') || block
  if (!block || block === ed || !ed.contains(block)) return
  if (block.closest('li, blockquote, h1, h2, h3, h4, h5, h6, pre, table')) return
  const text = block.textContent || ''
  let replacement = null
  let caretTarget = null
  let m
  if ((m = text.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/s))) {
    replacement = document.createElement('ul')
    replacement.className = 'md-task-list'
    const item = createTaskItem(m[1].toLowerCase() === 'x', m[2])
    replacement.appendChild(item)
    caretTarget = item
  } else if ((m = text.match(/^(#{1,6})\s(.*)$/s))) {
    replacement = document.createElement(`h${m[1].length}`)
    replacement.textContent = m[2]
    caretTarget = replacement
  } else if ((m = text.match(/^[-*+]\s(.*)$/s))) {
    replacement = document.createElement('ul')
    const item = document.createElement('li')
    item.textContent = m[1]
    replacement.appendChild(item)
    caretTarget = item
  } else if ((m = text.match(/^\d+\.\s(.*)$/s))) {
    replacement = document.createElement('ol')
    const item = document.createElement('li')
    item.textContent = m[1]
    replacement.appendChild(item)
    caretTarget = item
  } else if ((m = text.match(/^>\s(.*)$/s))) {
    replacement = document.createElement('blockquote')
    replacement.textContent = m[1]
    caretTarget = replacement
  } else {
    return
  }
  if (!caretTarget.textContent) caretTarget.appendChild(document.createElement('br'))
  block.replaceWith(replacement)
  placeCaretAtEnd(caretTarget)
}

// ---------- 行内 Markdown 实时渲染（输入即转换） ----------
const INLINE_MD_PATTERN = '`([^`\\n]+)`|!\\[([^\\]\\n]*)\\]\\(([^)\\s]+)\\)|\\[([^\\]\\n]+)\\]\\(([^)\\s]+)\\)|\\*\\*([^*\\n]+)\\*\\*|__([^_\\n]+)__|~~([^~\\n]+)~~|(?<![*\\\\])\\*([^*\\n]+)\\*(?!\\*)'

function safeInlineUrl(url, isImage = false) {
  const u = String(url || '').trim()
  if (!u) return ''
  if (/^\s*javascript:/i.test(u)) return ''
  if (isImage && /^data:/i.test(u) && !/^data:image\//i.test(u)) return ''
  return u
}

function createInlineElement(m) {
  if (m[1] !== undefined) {
    const code = document.createElement('code')
    code.textContent = m[1]
    return code
  }
  if (m[2] !== undefined) {
    const src = safeInlineUrl(m[3], true)
    if (!src) return null
    const img = document.createElement('img')
    img.setAttribute('src', src)
    if (m[2]) img.setAttribute('alt', m[2])
    img.className = 'md-img'
    return img
  }
  if (m[4] !== undefined) {
    const href = safeInlineUrl(m[5])
    if (!href) return null
    const a = document.createElement('a')
    a.setAttribute('href', href)
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer')
    a.textContent = m[4]
    return a
  }
  if (m[6] !== undefined || m[7] !== undefined) {
    const strong = document.createElement('strong')
    strong.textContent = m[6] !== undefined ? m[6] : m[7]
    return strong
  }
  if (m[8] !== undefined) {
    const del = document.createElement('del')
    del.textContent = m[8]
    return del
  }
  if (m[9] !== undefined) {
    const em = document.createElement('em')
    em.textContent = m[9]
    return em
  }
  return null
}

function locateCaretInNodes(nodes, target) {
  let acc = 0
  for (const n of nodes) {
    if (n.nodeType === 3) {
      const len = (n.nodeValue || '').length
      if (target <= acc + len) return { node: n, offset: Math.max(0, target - acc) }
      acc += len
    } else {
      const len = (n.textContent || '').length
      if (len > 0 && target < acc + len) {
        const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT)
        let tn
        let innerAcc = 0
        const wanted = target - acc
        while ((tn = walker.nextNode())) {
          const l = (tn.nodeValue || '').length
          if (wanted <= innerAcc + l) return { node: tn, offset: Math.max(0, wanted - innerAcc) }
          innerAcc += l
        }
      }
      acc += len
    }
  }
  const last = nodes[nodes.length - 1]
  if (last && last.parentNode) {
    return { node: last.parentNode, offset: Array.prototype.indexOf.call(last.parentNode.childNodes, last) + 1 }
  }
  return null
}

/** 将单个文本节点中的完整行内 Markdown 语法转成真实 DOM 节点（保留光标） */
function convertInlineTextNode(node, caretNode, caretOffset) {
  const source = node.nodeValue || ''
  if (!source || !/[`\[*~_]/.test(source)) return { changed: false }
  const regex = new RegExp(INLINE_MD_PATTERN, 'g')
  const parts = []
  let last = 0
  let m
  let changed = false
  while ((m = regex.exec(source))) {
    const el = createInlineElement(m)
    if (!el) continue
    const startPos = m.index
    const endPos = startPos + m[0].length
    if (startPos > last) parts.push({ text: source.slice(last, startPos), origStart: last, origEnd: startPos })
    parts.push({ el, origStart: startPos, origEnd: endPos })
    last = endPos
    changed = true
  }
  if (!changed) return { changed: false }
  if (last < source.length) parts.push({ text: source.slice(last), origStart: last, origEnd: source.length })

  const caretInNode = caretNode === node
  let mapped = null
  if (caretInNode) {
    let outOff = 0
    for (const part of parts) {
      if (caretOffset >= part.origStart && caretOffset <= part.origEnd) {
        if (part.el) {
          mapped = caretOffset === part.origStart ? outOff : outOff + (part.el.textContent || '').length
        } else {
          mapped = outOff + (caretOffset - part.origStart)
        }
        break
      }
      outOff += part.el ? (part.el.textContent || '').length : part.text.length
    }
    if (mapped === null) {
      mapped = parts.reduce((n, part) => n + (part.el ? (part.el.textContent || '').length : part.text.length), 0)
    }
  }

  const parent = node.parentNode
  if (!parent) return { changed: false }
  const frag = document.createDocumentFragment()
  const outNodes = []
  for (const part of parts) {
    if (part.el) {
      frag.appendChild(part.el)
      outNodes.push(part.el)
    } else if (part.text) {
      const t = document.createTextNode(part.text)
      frag.appendChild(t)
      outNodes.push(t)
    }
  }
  parent.replaceChild(frag, node)

  if (!caretInNode) return { changed: true, caretNode: null, caretOffset: 0, hasCaret: false }
  const located = locateCaretInNodes(outNodes, mapped ?? 0)
  return {
    changed: true,
    caretNode: located?.node || null,
    caretOffset: located?.offset ?? 0,
    hasCaret: !!located,
  }
}

/** 扫描并实时渲染整篇编辑器中的行内 Markdown 语法 */
function autoRenderInline(root) {
  if (!root) return false
  const sel = window.getSelection()
  let caretNode = null
  let caretOffset = 0
  if (sel && sel.rangeCount && sel.isCollapsed && root.contains(sel.anchorNode)) {
    caretNode = sel.anchorNode
    caretOffset = sel.anchorOffset
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement
      if (!p) return NodeFilter.FILTER_REJECT
      if (p.closest('pre, code, a, .md-task-box')) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  const textNodes = []
  let cur
  while ((cur = walker.nextNode())) textNodes.push(cur)
  let changed = false
  for (const node of textNodes) {
    if (!node.parentNode) continue
    if (caretNode && !caretNode.parentNode) caretNode = null
    const res = convertInlineTextNode(node, caretNode, caretOffset)
    if (res.changed) {
      changed = true
      if (res.hasCaret && res.caretNode) {
        caretNode = res.caretNode
        caretOffset = res.caretOffset
      } else if (caretNode === node) {
        caretNode = null
      }
    }
  }
  if (changed && caretNode) {
    try {
      const r = document.createRange()
      const maxOff = caretNode.nodeType === 3
        ? (caretNode.nodeValue || '').length
        : caretNode.childNodes.length
      r.setStart(caretNode, Math.min(caretOffset, maxOff))
      r.collapse(true)
      const sel2 = window.getSelection()
      sel2.removeAllRanges()
      sel2.addRange(r)
    } catch (_) {
      /* 忽略选区恢复异常 */
    }
  }
  return changed
}

function handleEditorInput() {
  const ed = editorRef.value
  if (!ed) return
  applyMarkdownShortcut()
  autoRenderInline(ed)
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  recordHistory()
  markChanged()
}

function syncFromEditorImmediate() {
  const ed = editorRef.value
  if (!ed) return
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  if (!historyRestoring) recordHistory()
  markChanged()
}

// ---------- 行 / 图片右键菜单（右键唤起悬浮操作菜单） ----------
const ROW_TAGS_SELECTOR = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,hr,table,.md-board'

// ---------- 画板（脑图 / 流程图） ----------
function hideBoardMenu() {
  boardMenu.visible = false
  boardMenu.board = null
}

function clearSelectedBoard() {
  const el = selectedBoard.value
  if (el?.classList) el.classList.remove('is-selected')
  selectedBoard.value = null
  hideBoardMenu()
}

function selectBoard(boardEl, event) {
  const ed = editorRef.value
  if (!ed || !boardEl || !ed.contains(boardEl)) return
  if (selectedImage.value) clearSelectedImage()
  if (selectedBoard.value && selectedBoard.value !== boardEl) selectedBoard.value.classList.remove('is-selected')
  selectedBoard.value = boardEl
  boardEl.classList.add('is-selected')
  hideRowBar()
  hideImageMenu()
  const rect = boardEl.getBoundingClientRect()
  const barW = 300
  const barH = 34
  boardMenu.visible = true
  boardMenu.board = boardEl
  boardMenu.left = Math.max(8, Math.min(event?.clientX ? Math.min(rect.left, event.clientX) : rect.left, window.innerWidth - barW - 8))
  boardMenu.top = Math.max(8, Math.min(rect.top - barH - 8, window.innerHeight - barH - 8))
}

function openBoardEditor(boardEl, anchorAfter = null) {
  const ed = editorRef.value
  savedEditorRange = null
  try {
    const sel = window.getSelection()
    if (sel && sel.rangeCount && ed) {
      const r = sel.getRangeAt(0)
      if (ed.contains(r.startContainer) && ed.contains(r.endContainer)) savedEditorRange = r.cloneRange()
    }
  } catch (_) { /* 忽略选区异常 */ }
  hideBoardMenu()
  if (selectedBoard.value) selectedBoard.value.classList.remove('is-selected')
  selectedBoard.value = null
  if (boardEl) boardEl.classList.remove('is-selected')
  boardEditor.target = boardEl || null
  boardEditor.board = boardEl ? parseBoard(boardEl.getAttribute('data-board') || '') : null
  boardEditor.anchorAfter = anchorAfter || null
  boardEditor.open = true
}

/** 画板关闭 / 应用后恢复文档焦点与光标，避免回到文档无可编辑光标 */
function focusEditorWithCaret(preferEl = null) {
  const ed = editorRef.value
  if (!ed) return
  ed.focus()
  let target = preferEl && ed.contains(preferEl) ? preferEl : null
  if (!target && savedEditorRange) {
    try {
      const sel = window.getSelection()
      if (sel) {
        sel.removeAllRanges()
        sel.addRange(savedEditorRange)
      }
      const cur = window.getSelection()
      if (cur && cur.anchorNode && ed.contains(cur.anchorNode)) {
        savedEditorRange = null
        ed.dataset.lastBoardFocus = '1'
        return
      }
    } catch (_) { /* 忽略选区恢复异常 */ }
  }
  savedEditorRange = null
  if (!target) {
    const last = ed.lastElementChild
    if (!last) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      ed.appendChild(p)
      target = p
    } else if (last.classList.contains('md-board')) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      ed.appendChild(p)
      target = p
    } else if (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TABLE)$/.test(last.tagName)) {
      target = last
    }
  }
  if (target) {
    placeCaretAtEnd(target)
  } else {
    try {
      const sel = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(ed)
      range.collapse(false)
      sel?.removeAllRanges()
      sel?.addRange(range)
    } catch (_) { /* 忽略 */ }
  }
  ed.dataset.lastBoardFocus = '1'
}

function restoreEditorFocusAfterBoard(preferEl = null) {
  nextTick(() => {
    focusEditorWithCaret(preferEl)
    setTimeout(() => {
      if (boardEditor.open) return
      const ed = editorRef.value
      if (!ed) return
      const ae = document.activeElement
      if (ae === document.body || !ed.contains(ae)) focusEditorWithCaret(preferEl)
    }, 230)
  })
}

function onBoardEditorClose() {
  boardEditor.open = false
  boardEditor.target = null
  boardEditor.anchorAfter = null
  restoreEditorFocusAfterBoard()
}

/** 把画板渲染为文档内的只读块（内容随 data-board 保存，编辑时再打开画板编辑器） */
function buildBoardElement(board) {
  const el = document.createElement('div')
  el.className = 'md-board'
  el.setAttribute('contenteditable', 'false')
  el.setAttribute('data-board', serializeBoard(board))
  // 单一容器内渲染 SVG：显式给内层 svg 设宽高与块级显示，避免内容与容器分离/错位
  el.innerHTML = boardSvg(board, { exactSize: true, scale: 1, markerId: `b${Math.random().toString(36).slice(2, 7)}` })
  const svg = el.querySelector('svg')
  if (svg) {
    svg.setAttribute('width', '100%')
    svg.removeAttribute('height')
    svg.style.display = 'block'
    svg.style.maxWidth = '100%'
    svg.style.height = 'auto'
  }
  return el
}

function applyBoard(board) {
  const ed = editorRef.value
  boardEditor.open = false
  if (!ed || !board?.nodes?.length) {
    boardEditor.target = null
    boardEditor.anchorAfter = null
    restoreEditorFocusAfterBoard()
    return
  }
  const target = boardEditor.target
  let focusEl = null
  if (target && ed.contains(target)) {
    const next = buildBoardElement(board)
    target.replaceWith(next)
    // 保证画板后始终有一个可编辑段落，避免正文无法继续输入
    let after = next.nextElementSibling
    if (!after || after.classList.contains('md-board')) {
      const spacer = document.createElement('p')
      spacer.innerHTML = '<br>'
      next.insertAdjacentElement('afterend', spacer)
      focusEl = spacer
    } else {
      focusEl = after
    }
    flashNotice('画板已更新')
  } else {
    const el = buildBoardElement(board)
    const anchor = boardEditor.anchorAfter && ed.contains(boardEditor.anchorAfter) ? boardEditor.anchorAfter : null
    const spacer = document.createElement('p')
    spacer.innerHTML = '<br>'
    if (anchor && anchor.parentNode === ed) {
      anchor.insertAdjacentElement('afterend', spacer)
      anchor.insertAdjacentElement('afterend', el)
    } else {
      ed.appendChild(el)
      ed.appendChild(spacer)
    }
    focusEl = spacer
    flashNotice('已插入画板，点击画板可选中，双击或菜单进入编辑')
  }
  boardEditor.target = null
  boardEditor.anchorAfter = null
  syncFromEditorImmediate()
  restoreEditorFocusAfterBoard(focusEl)
}

/**
 * 画板自动保存（默认所有操作自动保存 + Ctrl+S 手动保存）：
 * 静默把画板内容写回文档，不关闭编辑器、不弹提示、不进撤销栈。
 */
function onBoardAutoSave(board) {
  const ed = editorRef.value
  if (!ed || !board?.nodes?.length) return
  const target = boardEditor.target
  if (target && ed.contains(target)) {
    const next = buildBoardElement(board)
    target.replaceWith(next)
    // 编辑中的画板引用指向新元素，后续自动保存继续替换该元素
    boardEditor.target = next
    const after = next.nextElementSibling
    if (!after || after.classList.contains('md-board')) {
      const spacer = document.createElement('p')
      spacer.innerHTML = '<br>'
      next.insertAdjacentElement('afterend', spacer)
    }
  } else {
    const el = buildBoardElement(board)
    const anchor = boardEditor.anchorAfter && ed.contains(boardEditor.anchorAfter) ? boardEditor.anchorAfter : null
    const spacer = document.createElement('p')
    spacer.innerHTML = '<br>'
    if (anchor && anchor.parentNode === ed) {
      anchor.insertAdjacentElement('afterend', spacer)
      anchor.insertAdjacentElement('afterend', el)
    } else {
      ed.appendChild(el)
      ed.appendChild(spacer)
    }
    // 首次落盘后转为"编辑已有画板"，后续自动保存走替换路径
    boardEditor.target = el
    boardEditor.anchorAfter = null
  }
  // 轻量同步：更新草稿内容并标记保存，不进撤销栈、不刷新焦点
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  markChanged()
}

// ---------- 画板复制 / 剪切 / 删除 / 跨文档粘贴 ----------
function readBoardJsonFromEl(boardEl) {
  const raw = boardEl?.getAttribute?.('data-board') || ''
  const board = parseBoard(raw)
  return board ? serializeBoard(board) : ''
}

async function copyBoardToClipboard(boardEl) {
  const json = readBoardJsonFromEl(boardEl)
  if (!json) return false
  boardClipboard = json
  boardClipboardArmed = true
  try { localStorage.setItem('aicast:markdown-board-clipboard', json) } catch (_) { /* 忽略存储异常 */ }
  const ed = editorRef.value
  if (ed) ed.dataset.lastBoardCopied = '1'
  await copyTextToClipboard(`${BOARD_CLIPBOARD_PREFIX}${json}`)
  return true
}

function resolveBoardClipboard(preferText = '') {
  if (preferText && preferText.startsWith(BOARD_CLIPBOARD_PREFIX)) {
    const board = parseBoard(preferText.slice(BOARD_CLIPBOARD_PREFIX.length))
    if (board) return board
  }
  if (boardClipboard) {
    const board = parseBoard(boardClipboard)
    if (board) return board
  }
  try {
    const stored = localStorage.getItem('aicast:markdown-board-clipboard') || ''
    if (stored) {
      const board = parseBoard(stored)
      if (board) return board
    }
  } catch (_) { /* 忽略 */ }
  return null
}

function insertBoardIntoEditor(board) {
  const ed = editorRef.value
  if (!ed || !board?.nodes?.length) return false
  clearSelectedBoard()
  const el = buildBoardElement(board)
  const spacer = document.createElement('p')
  spacer.innerHTML = '<br>'
  let inserted = false
  try {
    const sel = window.getSelection()
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0)
      const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer
      if (ed.contains(range.startContainer) && ed.contains(range.endContainer) && !startEl?.closest?.('.md-board')) {
        range.deleteContents()
        const frag = document.createDocumentFragment()
        frag.appendChild(el)
        frag.appendChild(spacer)
        range.insertNode(frag)
        inserted = true
      }
    }
  } catch (_) { inserted = false }
  if (!inserted) {
    ed.appendChild(el)
    ed.appendChild(spacer)
  }
  try { placeCaretAtEnd(spacer) } catch (_) {}
  syncFromEditorImmediate()
  ed.dataset.lastBoardPasted = '1'
  flashNotice('已粘贴画板')
  focusEditorWithCaret(spacer)
  return true
}

function pasteBoardFromClipboard(preferText = '') {
  const board = resolveBoardClipboard(preferText)
  if (!board) return false
  return insertBoardIntoEditor(board)
}

function removeBoardEl(boardEl) {
  const ed = editorRef.value
  if (!ed || !boardEl || !ed.contains(boardEl)) return false
  const nextSibling = boardEl.nextElementSibling
  boardEl.remove()
  if (selectedBoard.value === boardEl) {
    selectedBoard.value = null
  }
  hideBoardMenu()
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,pre,.md-board')) ed.innerHTML = '<p><br></p>'
  syncFromEditorImmediate()
  let focusTarget = nextSibling && ed.contains(nextSibling) && !nextSibling.classList.contains('md-board') ? nextSibling : null
  if (!focusTarget) {
    const last = ed.lastElementChild
    if (!last || last.classList.contains('md-board')) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      ed.appendChild(p)
      focusTarget = p
    } else focusTarget = last
  }
  focusEditorWithCaret(focusTarget)
  return true
}

async function boardMenuAction(action) {
  const boardEl = boardMenu.board
  hideBoardMenu()
  if (!boardEl) return
  if (action === 'enter') {
    if (boardEl.isConnected) openBoardEditor(boardEl)
    return
  }
  if (action === 'copy') {
    const ok = await copyBoardToClipboard(boardEl)
    flashNotice(ok ? '画板已复制（可在其他文档 Ctrl+V 粘贴）' : '复制画板失败', !ok)
    return
  }
  if (action === 'cut') {
    await copyBoardToClipboard(boardEl)
    removeBoardEl(boardEl)
    flashNotice('画板已剪切')
    return
  }
  if (action === 'delete') {
    removeBoardEl(boardEl)
    flashNotice('画板已删除')
  }
}

function tagToRowValue(block) {
  if (!block) return ''
  const tag = block.tagName.toLowerCase()
  return /^h[1-6]$/.test(tag) ? tag : 'p'
}

function hideRowBar() {
  rowBar.visible = false
  rowBlock.value = null
  rowBlockTag.value = ''
  rowFeedback.value = ''
  rowMode.value = 'line'
  rowSelection = null
}

function hideImageMenu() {
  imageMenu.visible = false
  imageMenu.img = null
}

/** 编辑器右键：图片弹出图片菜单；普通行弹出操作菜单 */
function resolveRowBlock(ed, node) {
  if (!ed || !node) return null
  let el = node.nodeType === 1 ? node : node.parentElement
  if (!el || el === ed) return null
  const table = el.closest?.('table')
  if (table && ed.contains(table)) return table
  const block = el.closest?.(ROW_TAGS_SELECTOR)
  if (!block || block === ed || !ed.contains(block)) return null
  return block
}

function getEditorSelectionRange(ed) {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  if (!ed.contains(range.startContainer) || !ed.contains(range.endContainer)) return null
  if (range.collapsed) return null
  return range
}

function selectionIntersectsNode(range, node) {
  if (!range || !node) return false
  try {
    return typeof range.intersectsNode === 'function' ? range.intersectsNode(node) : false
  } catch (_) {
    return false
  }
}

/** 右键菜单：有选区 → 仅针对选中文字；无选区 → 针对光标所在行；位置在所在行上方 */
function onEditorContextMenu(event) {
  const ed = editorRef.value
  if (!ed) return
  const target = event.target || ed
  const img = target.nodeType === 1 && target.tagName === 'IMG' ? target : target.closest?.('img')
  if (img && ed.contains(img)) {
    hideRowBar()
    imageMenu.img = img
    imageMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 190))
    imageMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 46))
    imageMenu.visible = true
    return
  }
  hideImageMenu()

  // 表格右键：显示表格悬浮菜单 + 复制/剪切/删除整表菜单
  const tableCell = target.nodeType === 1 && (target.tagName === 'TD' || target.tagName === 'TH') ? target : target.closest?.('td, th')
  const table = tableCell?.closest?.('table')
  if (tableCell && table && ed.contains(table)) {
    hideRowBar()
    activateTable(table, tableCell, event)
    tableCellMenu.visible = true
    tableCellMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 60))
    tableCellMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 260))
    return
  }
  if (tableCellMenu.visible) tableCellMenu.visible = false

  const saveSel = window.getSelection()
  // 先记录右键前选区（右键未改变选区时保留）
  const selectionRange = getEditorSelectionRange(ed)
  const targetInSelection = !!selectionRange && (selectionIntersectsNode(selectionRange, target) || selectionRange.commonAncestorContainer === target)

  let mode = 'line'
  let activeRange = null
  let block = null
  if (targetInSelection) {
    mode = 'selection'
    activeRange = selectionRange.cloneRange()
    block = resolveRowBlock(ed, activeRange.startContainer)
  } else {
    block = resolveRowBlock(ed, target)
    if (!block && !saveSel?.anchorNode?.isConnected) block = null
    // 若右键点在编辑器空白处，尝试通过坐标定位行
    if (!block && target === ed && typeof document.caretRangeFromPoint === 'function') {
      try {
        const cr = document.caretRangeFromPoint(event.clientX, event.clientY)
        if (cr && ed.contains(cr.startContainer)) {
          block = resolveRowBlock(ed, cr.startContainer)
          if (block) {
            const sel = window.getSelection()
            sel.removeAllRanges()
            sel.addRange(cr)
          }
        }
      } catch (_) {
        /* 忽略坐标定位异常 */
      }
    }
    if (!block) {
      const sel = window.getSelection()
      if (sel && sel.rangeCount && ed.contains(sel.anchorNode)) block = resolveRowBlock(ed, sel.anchorNode)
    }
    if (!block) return
    // 无选区：将光标放到目标行内（右键位置所在行）
    const sel = window.getSelection()
    const anchored = !!(sel && sel.rangeCount && sel.isCollapsed && block.contains(sel.anchorNode))
    if (!anchored) {
      let placed = false
      if (typeof document.caretRangeFromPoint === 'function' && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
        try {
          const cr = document.caretRangeFromPoint(event.clientX, event.clientY)
          if (cr && resolveRowBlock(ed, cr.startContainer) === block) {
            sel.removeAllRanges()
            sel.addRange(cr)
            placed = true
          }
        } catch (_) {
          /* 忽略坐标定位异常 */
        }
      }
      if (!placed) placeCaretAtEnd(block)
    }
  }
  if (!block) return
  const prevSel = mode === 'selection' && rowSelection
  void prevSel
  rowBlock.value = block
  rowBlockTag.value = tagToRowValue(block)
  rowFeedback.value = ''
  rowMode.value = mode
  rowSelection = mode === 'selection' ? activeRange : null

  const barWidth = 420
  const barHeight = 40
  let anchorRect = null
  try {
    if (mode === 'selection' && activeRange) {
      anchorRect = activeRange.getBoundingClientRect?.() || null
      if (!anchorRect || (!anchorRect.width && !anchorRect.height)) anchorRect = block.getBoundingClientRect()
    } else {
      anchorRect = block.getBoundingClientRect()
    }
  } catch (_) {
    anchorRect = null
  }
  const rect = anchorRect || { left: 12, top: 80, width: 0, height: 0 }
  const lineTop = rect.top
  rowBar.left = Math.max(8, Math.min(rect.left, window.innerWidth - barWidth - 8))
  // 悬浮菜单展示在光标所在行上方
  rowBar.top = Math.max(8, Math.min(lineTop - barHeight - 8, window.innerHeight - barHeight - 8))
  rowBar.visible = true
  ed.dataset.lastRowMode = mode
  ed.dataset.lastRowMenuTop = String(rowBar.top)
  ed.dataset.lastRowLineTop = String(lineTop)
}

// ---------- 图片点击选中 / 再次点击预览 / 放大缩小旋转下载 ----------
function clearImageZoomState() {
  imageZoom.open = false
  imageZoom.src = ''
  imageZoom.alt = ''
  imageZoom.targetImg = null
  imageZoom.scale = 1
  imageZoom.rotate = 0
}

function closeImageZoom() {
  clearImageZoomState()
}

function openImageZoom(img) {
  const ed = editorRef.value
  const src = img?.getAttribute?.('src') || imageZoom.src || ''
  const alt = img?.getAttribute?.('alt') || imageZoom.alt || ''
  if (!src) return
  hideImageMenu()
  hideRowBar()
  imageZoom.src = src
  imageZoom.alt = alt
  imageZoom.targetImg = img || null
  imageZoom.scale = 1
  imageZoom.rotate = 0
  imageZoom.open = true
  if (ed) ed.dataset.lastImageAction = 'zoom'
}

function clampZoomScale(v) {
  return Math.max(0.1, Math.min(6, Number(v.toFixed(3))))
}

function zoomImage(action) {
  const ed = editorRef.value
  if (action === 'zoom-in') {
    imageZoom.scale = clampZoomScale(imageZoom.scale * 1.25)
  } else if (action === 'zoom-out') {
    imageZoom.scale = clampZoomScale(imageZoom.scale / 1.25)
  } else if (action === 'rotate') {
    imageZoom.rotate = (imageZoom.rotate + 90) % 360
  } else if (action === 'download') {
    downloadImageBySrc(imageZoom.src, imageZoom.alt || 'image')
    if (ed) ed.dataset.lastZoomAction = 'download'
    return
  }
  if (ed) {
    ed.dataset.lastZoomAction = action
    ed.dataset.lastImageAction = 'zoom'
    ed.dataset.zoomScale = String(imageZoom.scale)
  }
}

function onZoomWheel(event) {
  if (!event.ctrlKey) return
  event.preventDefault()
  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  imageZoom.scale = clampZoomScale(imageZoom.scale * factor)
  const ed = editorRef.value
  if (ed) {
    ed.dataset.lastZoomAction = 'wheel'
    ed.dataset.zoomScale = String(imageZoom.scale)
  }
}

function closeCrop() {
  stopCropDrag()
  crop.open = false
  crop.applying = false
  crop.targetImg = null
}

function imageAction(action) {
  const img = imageMenu.img
  const ed = editorRef.value
  if (!img || !ed) return
  ed.dataset.lastImageAction = action
  const src = img.getAttribute('src') || ''
  const alt = img.getAttribute('alt') || ''
  hideImageMenu()
  if (action === 'zoom') {
    if (!src) return
    openImageZoom(img)
    return
  }
  if (action === 'download') {
    downloadEditorImage(img)
    return
  }
  if (action === 'crop') {
    if (!src) return
    crop.src = src
    crop.alt = alt
    crop.targetImg = img
    crop.applying = false
    cropRect.x = 0.1
    cropRect.y = 0.1
    cropRect.w = 0.8
    cropRect.h = 0.8
    crop.open = true
  }
}

async function downloadImageBySrc(src, alt = 'image') {
  if (!src) return ''
  const base = String(alt || 'image').replace(/[\\/:*?"<>|]/g, '_') || 'image'
  const match = src.match(/^data:image\/([a-z0-9+.-]+)/i)
  const ext = match ? (match[1] === 'jpeg' ? 'jpg' : match[1]) : (String(src).match(/\.([a-z0-9]{2,5})(?:[?#]|$)/i)?.[1] || 'png')
  const filename = base.includes('.') ? base : `${base}.${ext}`
  try {
    const res = await fetch(src)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (_) {
    const a = document.createElement('a')
    a.href = src
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  flashNotice('图片已下载')
  return filename
}

async function downloadEditorImage(img) {
  const src = img?.getAttribute?.('src') || ''
  const alt = img?.getAttribute?.('alt') || 'image'
  return downloadImageBySrc(src, alt)
}

function clampCropValue(v) {
  return Math.min(1, Math.max(0, v))
}

function startCropDrag(event) {
  const stage = cropStageRef.value
  if (!stage || event.button !== 0) return
  event.preventDefault()
  const rect = stage.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const point = (ev) => ({
    x: clampCropValue((ev.clientX - rect.left) / rect.width),
    y: clampCropValue((ev.clientY - rect.top) / rect.height),
  })
  const start = point(event)
  cropDrag = { rect, start }
  cropRect.x = start.x
  cropRect.y = start.y
  cropRect.w = 0.02
  cropRect.h = 0.02
  window.addEventListener('mousemove', onCropDragMove)
  window.addEventListener('mouseup', stopCropDrag)
}

function onCropDragMove(event) {
  if (!cropDrag) return
  const { rect, start } = cropDrag
  const x2 = clampCropValue((event.clientX - rect.left) / rect.width)
  const y2 = clampCropValue((event.clientY - rect.top) / rect.height)
  cropRect.x = Math.min(start.x, x2)
  cropRect.y = Math.min(start.y, y2)
  cropRect.w = Math.max(0.02, Math.abs(x2 - start.x))
  cropRect.h = Math.max(0.02, Math.abs(y2 - start.y))
}

function stopCropDrag() {
  cropDrag = null
  window.removeEventListener('mousemove', onCropDragMove)
  window.removeEventListener('mouseup', stopCropDrag)
}

/** 按选区绘制 Canvas 裁剪图片并替换原图（实时更新正文并自动保存） */
async function applyCrop() {
  const imgEl = crop.targetImg
  if (!imgEl || crop.applying) return
  crop.applying = true
  try {
    const img = new Image()
    img.src = crop.src
    await new Promise((resolve, reject) => {
      if (img.complete && img.naturalWidth) return resolve()
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('图片加载失败'))
    })
    const nw = img.naturalWidth || img.width || 1
    const nh = img.naturalHeight || img.height || 1
    const sx = Math.round(nw * cropRect.x)
    const sy = Math.round(nh * cropRect.y)
    const sw = Math.max(1, Math.round(nw * cropRect.w))
    const sh = Math.max(1, Math.round(nh * cropRect.h))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('浏览器不支持 Canvas')
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
    const dataUrl = canvas.toDataURL('image/png')
    imgEl.setAttribute('src', dataUrl)
    imgEl.removeAttribute('width')
    imgEl.removeAttribute('height')
    closeCrop()
    syncAfterRowChange(null)
    flashNotice('图片裁剪完成')
  } catch (err) {
    crop.applying = false
    flashNotice('裁剪失败：' + (err?.message || err), true)
  }
}

function extractLiContent(li) {
  const clone = li.cloneNode(true)
  if (clone.classList?.contains('md-task-item')) {
    Array.from(clone.children).forEach((c) => {
      if (c.classList?.contains('md-task-box')) c.remove()
    })
  }
  return clone.innerHTML
}

function dereplaceLi(li, replacement) {
  const list = li.closest('ul,ol')
  if (!list) {
    li.replaceWith(replacement)
    return
  }
  list.insertAdjacentElement('afterend', replacement)
  li.remove()
  if (!list.children.length) list.remove()
}

function replaceBlockTag(block, tag) {
  const ed = editorRef.value
  if (!block || !ed || !block.isConnected) return null
  if (['TABLE', 'HR'].includes(block.tagName)) return null
  if (tag !== 'p' && !/^h[1-6]$/.test(tag)) return null
  const el = document.createElement(tag)
  if (block.tagName === 'PRE') {
    el.textContent = block.textContent || ''
  } else if (block.tagName === 'LI') {
    el.innerHTML = extractLiContent(block)
  } else {
    el.innerHTML = block.innerHTML
  }
  if (block.tagName === 'LI') dereplaceLi(block, el)
  else block.replaceWith(el)
  return el
}

function toggleList(block, tag) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return null
  if (['TABLE', 'HR'].includes(block.tagName)) return null
  const listTag = tag === 'ol' ? 'ol' : 'ul'
  if (block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    if (!list) return null
    if (list.tagName.toLowerCase() === listTag && !list.classList.contains('md-task-list')) {
      const p = document.createElement('p')
      p.innerHTML = extractLiContent(block)
      dereplaceLi(block, p)
      return p
    }
    const newList = document.createElement(listTag)
    if (!list.classList.contains('md-task-list')) newList.className = list.className || ''
    while (list.firstChild) newList.appendChild(list.firstChild)
    list.replaceWith(newList)
    if (newList.classList.contains('md-task-list') || Array.from(newList.children).some((li) => li.classList?.contains('md-task-item'))) {
      newList.classList.remove('md-task-list')
      Array.from(newList.children).forEach((li) => {
        const box = Array.from(li.children).find((c) => c.classList?.contains('md-task-box'))
        if (box) box.remove()
        li.classList.remove('md-task-item')
        li.removeAttribute('data-checked')
      })
    }
    if (!newList.className) newList.className = 'md-list'
    return block
  }
  const list = document.createElement(listTag)
  list.className = 'md-list'
  const li = document.createElement('li')
  if (block.tagName === 'PRE') li.textContent = block.textContent || ''
  else li.innerHTML = block.innerHTML
  list.appendChild(li)
  block.replaceWith(list)
  return li
}

function toggleTask(block) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return null
  if (block.tagName === 'LI' && block.classList.contains('md-task-item')) {
    const checked = block.getAttribute('data-checked') !== 'true'
    block.setAttribute('data-checked', String(checked))
    const box = Array.from(block.children).find((c) => c.classList?.contains('md-task-box'))
    if (box) box.textContent = checked ? '☑' : '☐'
    return block
  }
  if (['TABLE', 'HR', 'PRE'].includes(block.tagName)) return null
  if (block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    if (list) {
      list.classList.add('md-task-list')
      Array.from(list.children).forEach((li) => {
        if (li.classList.contains('md-task-item')) return
        const content = extractLiContent(li)
        makeTaskItemFromLi(li, false, content)
      })
      return block
    }
  }
  const list = document.createElement('ul')
  list.className = 'md-task-list'
  const item = createTaskItem(false, '')
  const tpl = document.createElement('template')
  tpl.innerHTML = block.innerHTML
  item.appendChild(tpl.content)
  list.appendChild(item)
  block.replaceWith(list)
  return item
}

function toggleBlockquote(block) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return null
  if (['TABLE', 'HR'].includes(block.tagName)) return null
  if (block.tagName === 'BLOCKQUOTE') {
    const p = document.createElement('p')
    p.innerHTML = block.innerHTML
    block.replaceWith(p)
    return p
  }
  const quote = document.createElement('blockquote')
  if (block.tagName === 'PRE') quote.textContent = block.textContent || ''
  else if (block.tagName === 'LI') quote.innerHTML = extractLiContent(block)
  else quote.innerHTML = block.innerHTML
  if (block.tagName === 'LI') dereplaceLi(block, quote)
  else block.replaceWith(quote)
  return quote
}

function toggleCodeBlock(block) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return null
  if (['TABLE', 'HR'].includes(block.tagName)) return null
  if (block.tagName === 'PRE') {
    const p = document.createElement('p')
    p.textContent = block.textContent || ''
    block.replaceWith(p)
    return p
  }
  const pre = document.createElement('pre')
  pre.setAttribute('data-lang', '')
  const code = document.createElement('code')
  code.textContent = block.textContent || ''
  pre.appendChild(code)
  if (block.tagName === 'LI') dereplaceLi(block, pre)
  else block.replaceWith(pre)
  return pre
}

function blockMarkdown(block) {
  if (!block) return ''
  if (block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    if (list) {
      const clone = list.cloneNode(false)
      clone.appendChild(block.cloneNode(true))
      return htmlToMarkdown(clone.outerHTML).trim()
    }
  }
  return htmlToMarkdown(block.outerHTML).trim()
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (_) {
    /* 剪贴板 API 不可用时走降级 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
    ta.remove()
    return !!ok
  } catch (_) {
    return false
  }
}

function removeRowBlock(block) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return
  if (block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    block.remove()
    if (list && !list.children.length) list.remove()
  } else {
    block.remove()
  }
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,.md-board')) ed.innerHTML = '<p><br></p>'
  syncAfterRowChange(null)
}

function syncAfterRowChange(focusBlock) {
  const ed = editorRef.value
  if (!ed) return
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  recordHistory()
  markChanged()
  if (focusBlock && focusBlock.isConnected) {
    rowBlock.value = focusBlock
    rowBlockTag.value = tagToRowValue(focusBlock)
    placeCaretAtEnd(focusBlock)
  } else if (!rowBar.visible) {
    rowBlock.value = null
    rowBlockTag.value = ''
  } else {
    hideRowBar()
  }
}

function insertNodeAfter(block) {
  if (!block) return null
  let node
  if (block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    node = list?.classList.contains('md-task-list') ? createTaskItem(false, '') : document.createElement('li')
    if (node.tagName === 'LI' && !node.classList.contains('md-task-item')) node.innerHTML = '<br>'
    if (list) list.insertBefore(node, block.nextSibling)
    else block.insertAdjacentElement('afterend', node)
  } else {
    node = document.createElement('p')
    node.innerHTML = '<br>'
    block.insertAdjacentElement('afterend', node)
  }
  return node
}

// ---------- 文档导出：PDF / MD / Word ----------
function safeExportBase() {
  return String(draftTitle.value || '未命名文档').replace(/[\\/:*?"<>|]/g, '_').trim() || '未命名文档'
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 生成带内联样式的导出 HTML（Word / PDF 共用） */
function buildExportHtml(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", Arial, sans-serif; color: #1f2937; line-height: 1.8; max-width: 820px; margin: 24px auto; padding: 0 24px; font-size: 15px; }
  h1.doc-title { font-size: 26px; margin: 0 0 18px; }
  h1, h2, h3, h4, h5, h6 { line-height: 1.4; margin: 18px 0 8px; }
  h1 { font-size: 24px; } h2 { font-size: 20px; } h3 { font-size: 17px; } h4 { font-size: 15px; }
  p { margin: 6px 0; }
  ul, ol { padding-left: 24px; margin: 6px 0; }
  ul.md-task-list { list-style: none; padding-left: 4px; }
  li.md-task-item { margin: 3px 0; }
  blockquote { margin: 10px 0; padding: 6px 14px; border-left: 3px solid #4f46e5; background: #f8fafc; color: #475569; }
  pre { padding: 12px 14px; border-radius: 8px; background: #0f172a; color: #e2e8f0; font-size: 13px; overflow-x: auto; white-space: pre-wrap; }
  code { font-family: Menlo, Consolas, monospace; font-size: 13px; }
  p code, li code { padding: 1px 5px; border-radius: 4px; background: #f1f5f9; color: #7c3aed; }
  pre code { background: transparent; color: inherit; padding: 0; }
  a { color: #2563eb; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 16px 0; }
  img { max-width: 100%; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 14px; }
  th, td { border: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; }
  th { background: #f8fafc; }
  @page { margin: 16mm; }
  @media print { body { margin: 0; max-width: none; padding: 0; } }
</style>
</head>
<body>
<h1 class="doc-title">${escapeHtml(title)}</h1>
${bodyHtml || '<p></p>'}
</body>
</html>`
}

function chooseExport(kind) {
  exportMenuOpen.value = false
  importMenuOpen.value = false
  exportDocument(kind)
}

/**
 * 导出当前文档：
 * - pdf：生成带书签的 PDF 文件（失败时回退到打印预览）
 * - md：下载 Markdown(.md)
 * - word：生成标准 OOXML Word 文档(.docx)
 */
function exportDocument(kind) {
  const ed = editorRef.value
  const base = safeExportBase()
  const md = draftContent.value || ''
  if (kind === 'md') {
    triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${base}.md`)
    if (ed) {
      ed.dataset.lastExport = 'md'
      ed.dataset.lastExportFile = `${base}.md`
    }
    flashNotice('已导出 Markdown')
    return
  }
  if (kind === 'word') {
    exportWordDocument(base, md, ed)
    return
  }
  if (kind === 'pdf') {
    exportPdfDocument(base, md, ed)
  }
}

/** 生成"图片加载失败"友好占位图 PNG（打开导出文档直接可见，不输出源码） */
function buildImageFallbackPng() {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 320
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '14px "Microsoft YaHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('图片加载失败', canvas.width / 2, canvas.height / 2 - 8)
  ctx.font = '11px "Microsoft YaHei", sans-serif'
  ctx.fillText('原资源不可访问', canvas.width / 2, canvas.height / 2 + 14)
  return new Promise((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) { resolve(null); return }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/png')
  })
}

/** 读取图片自然尺寸（失败返回默认） */
function readImageSize(src) {
  return new Promise((resolve) => {
    const img = new Image()
    const done = (w, h) => resolve({ w: w || 480, h: h || 320 })
    img.onload = () => done(img.naturalWidth, img.naturalHeight)
    img.onerror = () => done(480, 320)
    window.setTimeout(() => done(480, 320), 5000)
    img.src = src
  })
}

/**
 * 收集正文图片资源：本地上传（dataURL）直接打包嵌入保证离线可用；
 * 远程链接先校验可访问性；加载失败用友好占位图并计数提示，绝不输出图片源码。
 */
async function collectDocImages(md) {
  const items = scanMarkdownImages(md)
  const unique = [...new Map(items.map((it) => [it.src, it])).values()]
  const fallback = await buildImageFallbackPng()
  let failedCount = 0
  const docImages = []
  for (const item of unique) {
    const src = item.src
    try {
      if (src.startsWith('data:')) {
        const parsed = parseImageDataUrl(src)
        if (!parsed?.kind) {
          failedCount += 1
          if (fallback) docImages.push({ src, bytes: fallback, kind: 'png' })
          continue
        }
        const size = await readImageSize(src)
        docImages.push({ src, bytes: parsed.bytes, kind: parsed.kind, width: size.w, height: size.h })
      } else if (/^https?:\/\//i.test(src) || src.startsWith('/')) {
        const fetched = await fetchImageBytes(src)
        if (!fetched?.bytes?.length) {
          failedCount += 1
          if (fallback) docImages.push({ src, bytes: fallback, kind: 'png' })
          continue
        }
        const size = await readImageSize(src)
        docImages.push({ src, bytes: fetched.bytes, kind: fetched.kind, width: size.w, height: size.h })
      } else {
        failedCount += 1
        if (fallback) docImages.push({ src, bytes: fallback, kind: 'png' })
      }
    } catch (_) {
      failedCount += 1
      if (fallback) docImages.push({ src, bytes: fallback, kind: 'png' })
    }
  }
  return { docImages, failedCount, total: unique.length }
}

/**
 * 导出 Word(.docx)：画板代码块与正文图片（粘贴上传/本地文件/远程链接）全部作为嵌入式图片进入 Word，
 * 尺寸、比例、旋转、对齐跟随编辑器预览；图片加载异常时给出提示，不输出图片源码。
 */
async function exportWordDocument(base, md, ed) {
  flashNotice('正在生成 Word…')
  try {
    const boardImages = await rasterizeBoardsInMarkdown(md, (svg) => rasterizeSvg(svg))
    const { docImages, failedCount, total } = await collectDocImages(md)
    const bytes = buildDocxBytes({ title: base, markdown: md, boardImages, docImages })
    triggerBlobDownload(new Blob([bytes], { type: DOCX_MIME }), `${base}.docx`)
    if (ed) {
      ed.dataset.lastExport = 'word'
      ed.dataset.lastExportFile = `${base}.docx`
    }
    if (failedCount > 0) flashNotice(`已导出 Word(.docx)，${failedCount}/${total} 张远程图片加载失败，已用占位图替代`)
    else flashNotice('已导出 Word(.docx)')
  } catch (err) {
    flashNotice('Word 导出失败：' + (err?.message || '未知错误'), true)
  }
}

/**
 * 生成真正的 PDF 文件：文字可选中、可复制，中文完整，标题带书签，不依赖浏览器弹窗与打印。
 * 生成失败时回退到原来的打印预览方式。
 */
async function exportPdfDocument(base, md, ed) {
  flashNotice('正在生成 PDF…')
  let failedCount = 0
  try {
    const font = await loadPdfFont()
    const bytes = await markdownToPdfBytes(md, {
      title: base,
      font,
      loadImage: fetchImageBytes,
      rasterize: rasterizeSvg,
      onImageError: () => { failedCount += 1 },
    })
    triggerBlobDownload(new Blob([bytes], { type: 'application/pdf' }), `${base}.pdf`)
    if (ed) {
      ed.dataset.lastExport = 'pdf'
      ed.dataset.lastExportFile = `${base}.pdf`
    }
    if (failedCount > 0) flashNotice(`已导出 PDF，${failedCount} 张图片加载失败，已用占位框替代`)
    else flashNotice('已导出 PDF')
  } catch (_) {
    openPrintPreviewPdf(base, buildExportHtml(base, renderMarkdown(md)), ed)
  }
}

/** 回退方案：打开排版 HTML 的打印窗口，由用户另存为 PDF */
function openPrintPreviewPdf(base, html, ed) {
  let win = null
  try { win = window.open('', '_blank', 'width=900,height=700') } catch (_) { win = null }
  if (!win) {
    flashNotice('PDF 生成失败，且弹出窗口被拦截，请允许弹出窗口后重试', true)
    return
  }
  try {
    win.document.write(html)
    win.document.close()
  } catch (_) {
    /* 某些浏览器写文档异常时仍尝试打印 */
  }
  if (ed) {
    ed.dataset.lastExport = 'pdf'
    ed.dataset.lastExportFile = `${base}.pdf`
  }
  try { win.focus?.() } catch (_) {}
  setTimeout(() => {
    try { win.print?.() } catch (_) {}
  }, 220)
  flashNotice('已打开打印预览，可另存为 PDF')
}

// ---------- 目录导出：整个目录按文件夹结构打包 ----------
const dirExportLabel = computed(() => {
  const job = dirExportJob.value
  if (!job) return ''
  if (job.state === 'running') {
    return `正在导出 ${job.formatLabel}：${job.done} / ${job.total}${job.title ? ` · ${job.title}` : ''}`
  }
  if (job.state === 'preparing') return `正在准备${job.formatLabel} 导出，共 ${job.total} 篇…`
  return dirExportJobText.value
})

function chooseDirExport(scope, kind) {
  dirExportOpen.value = ''
  exportDirectoryArchive(scope, kind)
}

/**
 * 导出一个目录（含全部子目录）为压缩包：每篇文档一个文件，路径与目录结构一致。
 * @param scope 'all' 表示根目录，否则为目录 id
 */
async function exportDirectoryArchive(scope, kind) {
  // 只有正在准备 / 导出中的任务才阻止新任务；上一轮「已完成」提示不应挡住紧接着的下一次导出
  if (dirExportJob.value && dirExportJob.value.state !== 'done') return
  const spec = EXPORT_KINDS[kind]
  if (!spec) return
  const current = currentFile.value
    ? { id: activeId.value, title: draftTitle.value, content: draftContent.value }
    : null
  const scopeName = scope === 'all' ? '全部目录' : (folders.value.find((f) => String(f.id) === String(scope))?.name || '目录')
  // 导出单个目录时，用目录名作为压缩包里的顶层文件夹；导出全部则直接按根目录结构存放
  const entries = collectExportEntries({ files: files.value, folders: folders.value, scope, current, rootName: scope === 'all' ? '' : scopeName })
  if (!entries.length) {
    flashNotice(`「${scopeName}」里没有可导出的文档`, true)
    return
  }
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  const base = `${safeName(scopeName, '目录')}-${stamp}`
  const makeJob = (state, done, total, title = '') => ({
    state, done, total, title,
    percent: total ? Math.min(100, (done / total) * 100) : 100,
    formatLabel: spec.label,
  })
  dirExportJob.value = makeJob('preparing', 0, entries.length)
  try {
    const font = kind === 'pdf' ? await loadPdfFont() : null
    const blob = await buildDirectoryArchive(entries, kind, {
      font,
      onProgress: (done, total, title) => { dirExportJob.value = makeJob('running', done, total, title) },
    })
    triggerBlobDownload(blob, `${base}.zip`)
    dirExportJobText.value = `已导出 ${entries.length} 篇文档 → ${base}.zip`
    dirExportJob.value = makeJob('done', entries.length, entries.length)
    flashNotice(`已导出「${scopeName}」共 ${entries.length} 篇（${spec.label}）`)
    setTimeout(() => {
      if (dirExportJob.value?.state === 'done') dirExportJob.value = null
    }, 4000)
  } catch (err) {
    dirExportJob.value = null
    flashNotice('目录导出失败：' + (err?.message || '未知错误'), true)
  }
}

// ---------- 文档导入：Markdown(.md) / Word(.docx) ----------
function chooseImport(kind) {
  importKind.value = kind === 'docx' ? 'docx' : 'md'
  importMenuOpen.value = false
  exportMenuOpen.value = false
  const input = importInputRef.value
  if (input) {
    input.accept = kind === 'docx' ? '.docx' : '.md,.markdown'
    input.dataset.importKind = importKind.value
    try { input.click() } catch (_) { /* 忽略不支持的点击唤起 */ }
  }
}

async function readImportFileText(file) {
  if (file && typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('读取文件失败'))
      reader.readAsText(file)
    } catch (err) {
      reject(err)
    }
  })
}

async function importMarkdownDocument(markdown, kind, name = '') {
  const ed = editorRef.value
  const rawText = String(markdown ?? '').replace(/\r\n?/g, '\n').replace(/^\ufeff/, '')
  // 识别并规范化此前导出的画板代码格式（aicast-board / board / 旧版 HTML 画板块），自动还原为画板样式
  const md = kind === 'md' ? normalizeImportedMarkdown(rawText) : rawText
  let file = currentFile.value
  if (!file) {
    const baseTitle = String(name || '导入文档').replace(/\.[^.]+$/, '') || '导入文档'
    const data = await markdownApi.createFile({ title: baseTitle, content: md, folderId: null })
    const created = data?.file
    if (!created) throw new Error('服务端未返回新文件')
    files.value.unshift({ ...created, folderId: created.folderId || null })
    query.value = ''
    loadFile(created)
    await nextTick()
    if (editorRef.value) {
      editorRef.value.dataset.lastImport = kind
      editorRef.value.dataset.lastImportName = name || ''
    }
    flashNotice(`已导入 ${kind === 'docx' ? 'Word(.docx)' : 'Markdown(.md)'} 文档`)
    return
  }
  hideRowBar()
  hideImageMenu()
  importMenuOpen.value = false
  exportMenuOpen.value = false
  draftContent.value = md
  renderEditor()
  applyHistorySnapshot(editorRef.value.innerHTML, 'import')
  if (editorRef.value) {
    editorRef.value.dataset.lastImport = kind
    editorRef.value.dataset.lastImportName = name || ''
  }
  flashNotice(`已导入 ${kind === 'docx' ? 'Word(.docx)' : 'Markdown(.md)'} 文档`)
}

async function handleImportFile(event) {
  const input = event?.target
  const file = input?.files?.[0]
  if (!file) return
  const lower = String(file.name || '').toLowerCase()
  let kind = lower.endsWith('.docx') ? 'docx' : (lower.endsWith('.md') || lower.endsWith('.markdown')) ? 'md' : (importKind.value || 'md')
  if (lower.endsWith('.docx')) kind = 'docx'
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) kind = 'md'
  try {
    let md = ''
    if (kind === 'docx') {
      const buf = typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : await new Response(file).arrayBuffer()
      md = await docxToMarkdown(buf)
    } else {
      md = await readImportFileText(file)
    }
    await importMarkdownDocument(md, kind, file.name || '')
  } catch (err) {
    flashNotice('导入失败：' + (err?.message || err), true)
  } finally {
    if (input) {
      try { input.value = '' } catch (_) { /* 忽略重置异常 */ }
    }
  }
}

// ---------- 目录列表导入：Markdown 目录压缩包 / 多个 Markdown 文件 / 整个文件夹 ----------
function chooseTreeImport(kind) {
  treeImportMenuOpen.value = false
  const input = kind === 'folder' ? treeImportDirInputRef.value : treeImportInputRef.value
  if (!input) return
  if (kind === 'folder') input.setAttribute('webkitdirectory', '')
  else input.removeAttribute('webkitdirectory')
  try { input.click() } catch (_) { /* 忽略不支持的点击唤起 */ }
}

async function readFileBytes(file) {
  if (typeof file.arrayBuffer === 'function') return new Uint8Array(await file.arrayBuffer())
  return new Uint8Array(await new Response(file).arrayBuffer())
}

/** 从 ZIP 压缩包 / 本地 Markdown 文件列表中收集待导入的文档（保留相对路径用于还原目录树） */
async function collectTreeImportItems(fileList) {
  const items = []
  for (const file of fileList) {
    const name = String(file.name || '')
    const lower = name.toLowerCase()
    if (lower.endsWith('.zip')) {
      const entries = await readZipEntries(await readFileBytes(file))
      for (const entry of entries) {
        let entryName = String(entry.name || '').replace(/\\/g, '/').replace(/^\.?\/+/, '')
        if (!entryName || entryName.startsWith('__MACOSX/')) continue
        if (entryName.split('/').some((seg) => seg === '__MACOSX' || seg === '.DS_Store' || seg.startsWith('._'))) continue
        const leaf = entryName.split('/').pop() || ''
        if (leaf.startsWith('.')) continue
        const ext = (leaf.toLowerCase().match(/\.(md|markdown)$/) || [])[0]
        if (!ext) continue
        const content = new TextDecoder('utf-8').decode(entry.data)
        items.push({ path: entryName, content })
      }
    } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
      const content = await readImportFileText(file)
      const rel = String(file.webkitRelativePath || name || '导入文档.md').replace(/\\/g, '/').replace(/^\.?\/+/, '')
      items.push({ path: rel, content })
    }
  }
  return items
}

/**
 * 导入 Markdown 目录树 / 文件：按照压缩包或文件夹的相对路径还原目录层级与文件内容。
 * 文档内容会经过 normalizeImportedMarkdown 处理，导出的画板代码块可自动还原为画板。
 */
async function importMarkdownTree(fileList) {
  if (treeImportBusy.value) return
  const filesToImport = Array.from(fileList || [])
  if (!filesToImport.length) return
  treeImportBusy.value = true
  try {
    await flushPendingSave()
    const items = await collectTreeImportItems(filesToImport)
    if (!items.length) {
      flashNotice('未找到可导入的 Markdown 文件（支持 .zip 目录包 / .md）', true)
      return
    }
    // 复用已有同名目录，避免重复导入产生多层重复文件夹
    const folderCache = new Map()
    for (const f of folders.value) {
      const key = `${f.parentId ? String(f.parentId) : 'root'}/${f.name}`
      if (!folderCache.has(key)) folderCache.set(key, String(f.id))
    }
    const ensureFolder = async (parentId, rawName) => {
      let name = safeName(String(rawName || '').trim(), '未命名目录')
      if (name === '.' || name === '..') name = '_'
      const key = `${parentId ? String(parentId) : 'root'}/${name}`
      if (folderCache.has(key)) return folderCache.get(key)
      const data = await markdownApi.createFolder({ name, parentId: parentId || null })
      const folder = data?.folder
      if (!folder) throw new Error('服务端未返回新目录')
      const fid = String(folder.id)
      folderCache.set(key, fid)
      folders.value.push({ ...folder, id: folder.id, parentId: folder.parentId || null, updatedAt: folder.updatedAt || folder.createdAt || '' })
      createdFolderCount += 1
      return fid
    }
    let createdFolderCount = 0
    let createdFileCount = 0
    for (const item of items) {
      const rawParts = String(item.path || '').replace(/\\/g, '/').split('/').filter((s) => s && s !== '.')
      const fileName = rawParts.pop() || '导入文档.md'
      const title = safeName(fileName.replace(/\.(md|markdown)$/i, ''), '导入文档')
      let parentId = null
      for (const seg of rawParts) {
        if (!seg || seg === '..') continue
        parentId = await ensureFolder(parentId, seg)
      }
      const content = normalizeImportedMarkdown(item.content)
      const data = await markdownApi.createFile({ title, content, folderId: parentId || null })
      if (!data?.file) throw new Error('服务端未返回新文件')
      createdFileCount += 1
    }
    collapsedFolders.clear()
    await loadAll()
    const parts = [`已导入 ${createdFileCount} 篇文档`]
    if (createdFolderCount) parts.push(`${createdFolderCount} 个目录`)
    flashNotice(parts.join('、'))
    if (editorRef.value) editorRef.value.dataset.lastTreeImport = `${createdFileCount}`
  } catch (err) {
    flashNotice('导入失败：' + (err?.message || '未知错误'), true)
  } finally {
    treeImportBusy.value = false
  }
}

async function handleTreeImportFiles(event) {
  const input = event?.target
  const list = Array.from(input?.files || [])
  try {
    await importMarkdownTree(list)
  } finally {
    if (input) {
      try { input.value = '' } catch (_) { /* 忽略重置异常 */ }
    }
  }
}

function onRowFeedback(text) {
  rowFeedback.value = text
  clearTimeout(rowFeedbackTimer)
  rowFeedbackTimer = setTimeout(() => { rowFeedback.value = '' }, 2200)
}

function restoreRowSelection() {
  const ed = editorRef.value
  if (!ed || !rowSelection) return null
  ed.focus()
  const sel = window.getSelection()
  if (!sel) return null
  const r = rowSelection.cloneRange()
  sel.removeAllRanges()
  sel.addRange(r)
  return r
}

function selectedFragmentMarkdown() {
  if (!rowSelection) return ''
  try {
    const div = document.createElement('div')
    div.appendChild(rowSelection.cloneContents())
    const md = htmlToMarkdown(div.innerHTML).trim()
    return md || rowSelection.toString()
  } catch (_) {
    return rowSelection.toString()
  }
}

function deleteSelectedRange() {
  const ed = editorRef.value
  if (!ed || !rowSelection) return false
  restoreRowSelection()
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return false
  const range = sel.getRangeAt(0)
  if (range.collapsed) return false
  range.deleteContents()
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,pre')) ed.innerHTML = '<p><br></p>'
  syncFromEditorImmediate()
  return true
}

/** 仅把选中的文字包裹成新的块级元素（拆分原段落，未选中内容保持不变） */
function replaceSelectionWithBlock(builder) {
  const ed = editorRef.value
  if (!ed || !rowSelection) return null
  const range = rowSelection
  const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer
  const endEl = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer
  const startBlock = startEl?.closest?.('p,h1,h2,h3,h4,h5,h6,blockquote,pre')
  const endBlock = endEl?.closest?.('p,h1,h2,h3,h4,h5,h6,blockquote,pre')
  if (!startBlock || startBlock !== endBlock || !ed.contains(startBlock)) return null
  if (startBlock.tagName === 'PRE' || startBlock.tagName === 'TABLE') return null
  const full = document.createRange()
  full.selectNodeContents(startBlock)
  const beforeRange = document.createRange()
  beforeRange.setStart(full.startContainer, full.startOffset)
  beforeRange.setEnd(range.startContainer, range.startOffset)
  const beforeFrag = beforeRange.cloneContents()
  const afterRange = document.createRange()
  afterRange.setStart(range.endContainer, range.endOffset)
  afterRange.setEnd(full.endContainer, full.endOffset)
  const afterFrag = afterRange.cloneContents()
  const selectedFrag = range.cloneContents()
  const replacement = builder(selectedFrag)
  if (!replacement) return null
  const out = []
  const tag = startBlock.tagName.toLowerCase()
  if (hasEditableContent(beforeFrag)) {
    const b = document.createElement(tag)
    b.appendChild(beforeFrag)
    out.push(b)
  }
  out.push(replacement)
  if (hasEditableContent(afterFrag)) {
    const a = document.createElement(tag)
    a.appendChild(afterFrag)
    out.push(a)
  }
  const parent = startBlock.parentNode
  if (!parent) return null
  const ref = startBlock.nextSibling
  startBlock.remove()
  out.forEach((el) => parent.insertBefore(el, ref))
  return replacement
}

function makeSelectionList(tag, selectedFrag) {
  const list = document.createElement(tag)
  list.className = 'md-list'
  const li = document.createElement('li')
  li.appendChild(selectedFrag)
  if (!hasEditableContent(li)) li.innerHTML = '<br>'
  list.appendChild(li)
  return list
}

function makeSelectionTaskList(selectedFrag) {
  const list = document.createElement('ul')
  list.className = 'md-task-list'
  const li = document.createElement('li')
  makeTaskItemFromLi(li, false, '')
  li.appendChild(selectedFrag)
  if (!hasEditableContent(li)) li.appendChild(document.createElement('br'))
  list.appendChild(li)
  return list
}

function makeSelectionElement(tag, selectedFrag) {
  const el = document.createElement(tag)
  el.appendChild(selectedFrag)
  if (!hasEditableContent(el)) el.innerHTML = '<br>'
  return el
}

/** 为顶层块补充稳定的段落锚点 id（md-block-序号），供「复制段落链接」使用 */
function ensureBlockIds(ed) {
  if (!ed) return
  const blocks = [...ed.children]
  blocks.forEach((el, i) => {
    const id = `md-block-${i}`
    if (el.dataset.blockId !== id) el.dataset.blockId = id
  })
}

/** 找到块所在的顶层块（列表项/表格内部元素回溯到编辑器直接子节点） */
function topLevelBlockOf(ed, block) {
  let el = block
  while (el && el.parentElement && el.parentElement !== ed) el = el.parentElement
  return el && el.parentElement === ed ? el : block
}

/** 生成段落链接：/markdown-tool?file=<文件id>#md-block-N */
function buildParagraphLink(block) {
  const ed = editorRef.value
  if (!ed || !block) return ''
  ensureBlockIds(ed)
  const top = topLevelBlockOf(ed, block)
  const blockId = top?.dataset?.blockId || 'md-block-0'
  const fileId = activeId.value != null ? String(activeId.value) : ''
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/markdown-tool?file=${encodeURIComponent(fileId)}#${blockId}`
}

async function rowAction(action) {
  const ed = editorRef.value
  if (!ed) return
  // 画板：右键点在画板上 → 编辑该画板；否则在当前行之后插入新画板
  if (action === 'board') {
    const anchor = rowBlock.value && ed.contains(rowBlock.value) ? rowBlock.value : null
    hideRowBar()
    if (anchor?.classList?.contains('md-board')) openBoardEditor(anchor)
    else openBoardEditor(null, anchor)
    return
  }
  if (action === 'table') {
    const anchor = rowBlock.value && ed.contains(rowBlock.value) ? rowBlock.value : null
    hideRowBar()
    if (anchor) {
      const sel = window.getSelection()
      const range = document.createRange()
      range.setStartAfter(anchor)
      range.collapse(true)
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    insertTable(2, 2)
    flashNotice('已插入表格')
    return
  }
  // ---------- 有文字选中：只对选中文字生效 ----------
  if (rowMode.value === 'selection' && rowSelection && !rowSelection.collapsed) {
    try {
      if (action === 'copy') {
        const md = selectedFragmentMarkdown()
        const ok = await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'selection'
        onRowFeedback(ok ? '已复制选中文字' : '复制失败')
        flashNotice(ok ? '已复制选中文字' : '复制失败，请检查剪贴板权限', !ok)
        return
      }
      if (action === 'cut') {
        const md = selectedFragmentMarkdown()
        await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'selection'
        const done = deleteSelectedRange()
        hideRowBar()
        flashNotice(done ? '已剪切选中文字' : '剪切失败', !done)
        return
      }
      if (action === 'delete') {
        const done = deleteSelectedRange()
        hideRowBar()
        flashNotice(done ? '已删除选中文字' : '删除失败', !done)
        return
      }
      if (action === 'copy-link') {
        const link = buildParagraphLink(rowBlock.value)
        const ok = await copyTextToClipboard(link)
        ed.dataset.lastCopied = link
        ed.dataset.lastCopiedScope = 'selection'
        onRowFeedback(ok ? '链接已复制' : '复制失败')
        flashNotice(ok ? '已复制段落链接' : '复制链接失败', !ok)
        return
      }
      if (action === 'send-chat') {
        const md = selectedFragmentMarkdown()
        try {
          sessionStorage.setItem('aicast:markdown-chat-draft', JSON.stringify({ content: md, source: draftTitle.value || '' }))
        } catch (_) { /* 忽略存储异常 */ }
        flashNotice('已载入到 AI 对话输入框')
        router.push('/chat')
        return
      }
      if (action === 'list-ul' || action === 'list-ol' || action === 'task' || action === 'quote' || action === 'code') {
        let replacement = null
        if (action === 'list-ul' || action === 'list-ol') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionList(action === 'list-ol' ? 'ol' : 'ul', frag))
        } else if (action === 'task') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionTaskList(frag))
        } else if (action === 'quote') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionElement('blockquote', frag))
        } else if (action === 'code') {
          replacement = replaceSelectionWithBlock(() => {
            const pre = document.createElement('pre')
            pre.setAttribute('data-lang', '')
            const code = document.createElement('code')
            code.textContent = rowSelection ? rowSelection.toString() : ''
            pre.appendChild(code)
            return pre
          })
        }
        if (replacement) {
          ed.dataset.lastRowScope = 'selection'
          syncAfterRowChange(replacement)
          hideRowBar()
          flashNotice('已对选中文字应用操作')
          return
        }
        // 跨多个块选区：使用浏览器原生命令仅作用于选区
        restoreRowSelection()
        if (action === 'list-ul' || action === 'list-ol') {
          document.execCommand(action === 'list-ul' ? 'insertUnorderedList' : 'insertOrderedList')
        } else if (action === 'quote') {
          document.execCommand('formatBlock', false, '<blockquote>')
        } else if (action === 'code') {
          document.execCommand('formatBlock', false, '<pre>')
        } else if (action === 'task') {
          document.execCommand('insertUnorderedList')
        }
        ed.dataset.lastRowScope = 'selection'
        syncFromEditorImmediate()
        hideRowBar()
        flashNotice('已对选中文字应用操作')
        return
      }
      if (action === 'insert') {
        const block = rowBlock.value
        const node = block ? insertNodeAfter(block) : null
        if (node) syncAfterRowChange(node)
        hideRowBar()
        flashNotice('已插入节点')
        return
      }
    } catch (err) {
      flashNotice('操作失败：' + (err?.message || err), true)
      return
    }
  }

  // ---------- 无文字选中：针对光标所在行生效 ----------
  const block = rowBlock.value
  if (!block || !ed.contains(block)) return
  try {
    if (action === 'list-ul' || action === 'list-ol') {
      const next = toggleList(block, action === 'list-ol' ? 'ol' : 'ul')
      if (next) syncAfterRowChange(next)
      return
    }
    if (action === 'task') {
      const next = toggleTask(block)
      if (next) syncAfterRowChange(next)
      return
    }
    if (action === 'quote') {
      const next = toggleBlockquote(block)
      if (next) syncAfterRowChange(next)
      return
    }
    if (action === 'code') {
      const next = toggleCodeBlock(block)
      if (next) syncAfterRowChange(next)
      return
    }
    if (action === 'copy') {
      const md = blockMarkdown(block)
      const ok = await copyTextToClipboard(md)
      ed.dataset.lastCopied = md
      ed.dataset.lastCopiedScope = 'line'
      onRowFeedback(ok ? '已复制' : '复制失败')
      flashNotice(ok ? '已复制该行内容' : '复制失败，请检查剪贴板权限', !ok)
      return
    }
    if (action === 'cut') {
      const md = blockMarkdown(block)
      await copyTextToClipboard(md)
      ed.dataset.lastCopied = md
      ed.dataset.lastCopiedScope = 'line'
      removeRowBlock(block)
      flashNotice('已剪切该行内容')
      return
    }
    if (action === 'delete') {
      removeRowBlock(block)
      flashNotice('已删除该行')
      return
    }
    if (action === 'copy-link') {
      const link = buildParagraphLink(block)
      const ok = await copyTextToClipboard(link)
      ed.dataset.lastCopied = link
      ed.dataset.lastCopiedScope = 'line'
      onRowFeedback(ok ? '链接已复制' : '复制失败')
      flashNotice(ok ? '已复制段落链接' : '复制链接失败', !ok)
      return
    }
    if (action === 'send-chat') {
      const md = blockMarkdown(block)
      try {
        sessionStorage.setItem('aicast:markdown-chat-draft', JSON.stringify({ content: md, source: draftTitle.value || '' }))
      } catch (_) {
        /* 忽略存储异常 */
      }
      flashNotice('已载入到 AI 对话输入框')
      router.push('/chat')
      return
    }
    if (action === 'insert') {
      const node = insertNodeAfter(block)
      if (node) syncAfterRowChange(node)
      flashNotice('已插入节点')
      return
    }
  } catch (err) {
    flashNotice('操作失败：' + (err?.message || err), true)
  }
}

function setRowHeading(event) {
  const tag = event.target.value
  const ed = editorRef.value
  if (!ed) return
  if (rowMode.value === 'selection' && rowSelection && !rowSelection.collapsed) {
    let next = null
    if (tag === 'p') {
      next = replaceSelectionWithBlock((frag) => makeSelectionElement('p', frag))
    } else if (/^h[1-6]$/.test(tag)) {
      next = replaceSelectionWithBlock((frag) => makeSelectionElement(tag, frag))
    }
    if (next) {
      ed.dataset.lastRowScope = 'selection'
      syncAfterRowChange(next)
      hideRowBar()
      flashNotice('已对选中文字应用标题样式')
      return
    }
    restoreRowSelection()
    document.execCommand('formatBlock', false, `<${tag}>`)
    ed.dataset.lastRowScope = 'selection'
    syncFromEditorImmediate()
    hideRowBar()
    flashNotice('段落样式已更新')
    return
  }
  const next = replaceBlockTag(rowBlock.value, tag)
  if (!next) {
    event.target.value = rowBlockTag.value
    return
  }
  syncAfterRowChange(next)
  flashNotice('段落样式已更新')
}

function onEditorClick(event) {
  const ed = editorRef.value
  const target = event.target
  if (!ed || !target) return
  // 表格单元格：激活表格悬浮菜单，行首/列头选中整行/整列
  const cell = target.closest?.('td, th')
  const table = cell?.closest?.('table')
  if (cell && table && ed.contains(table)) {
    const tr = cell.parentElement
    const cIndex = Array.from(tr.children).indexOf(cell)
    const isRowHead = cIndex === 0 && event.offsetX < 14
    const isColHead = tr.parentElement?.tagName === 'THEAD' || event.offsetY < 12
    if (isRowHead || isColHead) {
      const axis = isColHead ? 'col' : 'row'
      const index = isColHead ? cIndex : tableRows(table).indexOf(tr)
      const add = event.ctrlKey || event.metaKey
      const range = event.shiftKey
      if (!add && !range) {
        tableCellEls(table).forEach((td) => td.classList.remove('md-cell-sel', 'md-row-sel', 'md-col-sel'))
        tableSel.multi = []
        tableSel.type = axis
        tableSel.multi = [index]
      } else if (range && tableSel.multi.length) {
        tableCellEls(table).forEach((td) => td.classList.remove('md-cell-sel', 'md-row-sel', 'md-col-sel'))
        const start = tableSel.multi[0]
        const lo = Math.min(start, index), hi = Math.max(start, index)
        tableSel.multi = Array.from({ length: axis === 'col' ? (tr.children.length) : tableRows(table).length }, (_, i) => i).filter((i) => i >= lo && i <= hi)
      } else if (add) {
        const i = tableSel.multi.indexOf(index)
        if (i >= 0) tableSel.multi.splice(i, 1)
        else tableSel.multi.push(index)
      }
      tableSel.type = axis
      if (axis === 'col') tableSel.c = index
      else tableSel.r = index
      tableSel.count = tableSel.multi.length
      tableCellEls(table).forEach((td) => {
        const ci = Array.from(td.parentElement.children).indexOf(td)
        const ri = tableRows(table).indexOf(td.parentElement)
        const hit = axis === 'col' ? tableSel.multi.includes(ci) : tableSel.multi.includes(ri)
        if (hit) td.classList.add('md-cell-sel', axis === 'col' ? 'md-col-sel' : 'md-row-sel')
      })
    } else {
      tableSel.count = tableCellEls(table).filter((td) => td.classList.contains('md-cell-sel')).length
    }
    hideRowBar()
    hideImageMenu()
    clearSelectedBoard()
    tableMenu.table = table
    activateTable(table, cell, event, true)
    return
  }
  if (tableMenu.visible) hideTableMenu()
  // 首次点击画板：仅选中并显示操作菜单（进入画板 / 复制 / 剪切 / 删除），双击或菜单进入编辑
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    event.preventDefault()
    selectBoard(boardEl, event)
    return
  }
  if (selectedBoard.value) clearSelectedBoard()
  const img = target.tagName === 'IMG' && ed.contains(target) ? target : target.closest?.('img')
  if (img && ed.contains(img)) {
    event.preventDefault()
    const already = img.classList.contains('is-selected') || img.classList.contains('md-img-selected') || selectedImage.value === img
    if (already) {
      openImageZoom(img)
    } else {
      clearSelectedImage()
      img.classList.add('is-selected', 'md-img-selected')
      selectedImage.value = img
      ed.dataset.lastImageAction = 'select'
    }
    return
  }
  const box = target.closest?.('.md-task-box')
  if (!box) {
    if (selectedImage.value) clearSelectedImage()
    return
  }
  const li = box.closest('li.md-task-item')
  if (!li || !ed.contains(li)) return
  event.preventDefault()
  const checked = li.getAttribute('data-checked') !== 'true'
  li.setAttribute('data-checked', String(checked))
  box.textContent = checked ? '☑' : '☐'
  syncAfterRowChange(li)
}

function onEditorDblClick(event) {
  const ed = editorRef.value
  const target = event.target
  if (!ed || !target) return
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    event.preventDefault()
    openBoardEditor(boardEl)
  }
}

const RICH_KEEP_TAGS = /^(H1|P|DIV|UL|OL|LI|BLOCKQUOTE|PRE|CODE|STRONG|B|EM|I|DEL|S|A|IMG|TABLE|THEAD|TBODY|TR|TH|TD|BR|HR|SPAN)$/

/** 富文本粘贴净化：只保留一级标题(H1)为标题，其余内容按普通正文粘贴 */
function sanitizePastedRichHtml(html) {
  const tpl = document.createElement('template')
  tpl.innerHTML = String(html || '')
  tpl.content.querySelectorAll('script,style,meta,link,noscript,iframe,object,title').forEach((n) => n.remove())
  // 仅一级标题格式识别为标题：H2–H6 转为普通段落
  tpl.content.querySelectorAll('h2,h3,h4,h5,h6').forEach((el) => {
    const p = document.createElement('p')
    p.innerHTML = el.innerHTML
    el.replaceWith(p)
  })
  tpl.content.querySelectorAll('*').forEach((el) => {
    const tag = el.tagName
    if (!RICH_KEEP_TAGS.test(tag)) {
      el.replaceWith(...Array.from(el.childNodes))
      return
    }
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase()
      if (tag === 'A' && name === 'href') {
        if (/^\s*javascript:/i.test(attr.value)) el.removeAttribute('href')
        return
      }
      if (tag === 'IMG' && (name === 'src' || name === 'alt')) {
        if (name === 'src' && /^\s*javascript:/i.test(attr.value)) el.removeAttribute('src')
        return
      }
      if ((tag === 'TH' || tag === 'TD') && name === 'colspan') return
      el.removeAttribute(attr.name)
    })
    if (tag === 'A') {
      el.setAttribute('target', '_blank')
      el.setAttribute('rel', 'noopener noreferrer')
    }
    if (tag === 'IMG') el.classList.add('md-img')
    if (tag === 'DIV') {
      const hasBlock = Array.from(el.children).some((c) => /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|HR)$/.test(c.tagName))
      if (!hasBlock && el.children.length === 0) {
        const p = document.createElement('p')
        p.innerHTML = el.innerHTML
        el.replaceWith(p)
      }
    }
  })
  return tpl.innerHTML
}

function plainLooksLikeMarkdown(text) {
  return /^\s*#{1,6}\s/m.test(text)
    || /^\s*[-*+]\s/m.test(text)
    || /^\s*\d+\.\s/m.test(text)
    || /^\s*>\s?/m.test(text)
    || /^\s*```/m.test(text)
    || /\*\*[^*\n]+\*\*/.test(text)
}

function handlePaste(event) {
  const cd = event.clipboardData
  if (!cd) return
  let raw = cd.getData('text/plain')
  // 画板粘贴（支持跨文档：系统剪贴板标记 / 内部缓存 / localStorage 兜底）
  if (raw && raw.startsWith(BOARD_CLIPBOARD_PREFIX)) {
    if (pasteBoardFromClipboard(raw)) {
      event.preventDefault()
      boardClipboardArmed = false
      return
    }
  }
  const hasFiles = !!(cd.files && cd.files.length)
  const richHtmlCheck = cd.getData('text/html')
  if (boardClipboardArmed && !hasFiles && !String(richHtmlCheck || '').trim() && (!raw || !raw.trim())) {
    if (pasteBoardFromClipboard('')) {
      event.preventDefault()
      boardClipboardArmed = false
      return
    }
  }
  if (raw && !raw.startsWith(BOARD_CLIPBOARD_PREFIX)) boardClipboardArmed = false
  if (!raw) return
  event.preventDefault()
  const richHtml = cd.getData('text/html')
  if (richHtml && /<\/?(h[1-6]|p|div|ul|ol|li|blockquote|pre|table)\b/i.test(richHtml) && !plainLooksLikeMarkdown(raw)) {
    const clean = sanitizePastedRichHtml(richHtml)
    if (clean) {
      insertHtmlAtCaret(clean)
      handleEditorInput()
      return
    }
  }
  const text = String(raw).replace(/\r\n?/g, '\n')
  // 单行且不含块级 Markdown 语法：按行内内容粘贴，不拆分当前段落
  const singleInline = !text.includes('\n')
    && !/^\s*(?:#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|```|\|)/.test(text)
    && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(text)
  let html = renderMarkdown(text)
  if (singleInline) {
    const m = String(html || '').match(/^<p class="md-p">([\s\S]*)<\/p>$/)
    html = m ? m[1] : escapeHtml(text)
  }
  if (html) insertHtmlAtCaret(html)
  else document.execCommand('insertText', false, text)
  handleEditorInput()
}

/** 回车：新建段落 / 列表项，避免浏览器产生不规则 DIV 或标题续行 */
function handleEnterKey(event) {
  const ed = editorRef.value
  if (!ed) return false
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return false
  const range = sel.getRangeAt(0)
  let node = range.startContainer
  let block = node.nodeType === 3 ? node.parentElement : node
  block = block?.closest('p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,hr,table')
  if (!block || !ed.contains(block) || block === ed) return false
  if (block.tagName === 'PRE' || block.tagName === 'TABLE' || block.tagName === 'HR') return false
  if (event.shiftKey) return false
  event.preventDefault()

  if (block.tagName === 'LI') {
    const text = (block.textContent || '').trim()
    if (!text) {
      const list = block.closest('ul,ol')
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      if (list) {
        list.insertAdjacentElement('afterend', p)
        block.remove()
        if (!list.children.length) list.remove()
      } else {
        block.replaceWith(p)
      }
      placeCaretAtEnd(p)
    } else {
      const li = block.classList.contains('md-task-item') ? createTaskItem(false, '') : document.createElement('li')
      if (!li.innerHTML) li.innerHTML = '<br>'
      block.insertAdjacentElement('afterend', li)
      placeCaretAtEnd(li)
    }
    syncFromEditorImmediate()
    return true
  }

  const p = document.createElement('p')
  if (['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE'].includes(block.tagName)) {
    // 标题/引用末尾回车：新起一个正文段落
    p.innerHTML = '<br>'
    block.insertAdjacentElement('afterend', p)
  } else {
    // 普通段落：从光标处拆分
    try {
      const after = document.createRange()
      after.setStart(range.startContainer, range.endOffset)
      after.setEnd(block, block.childNodes.length)
      p.appendChild(after.extractContents())
    } catch (_) {
      /* 拆分失败则退化为新建空段 */
    }
    if (!p.textContent && !p.querySelector('img,br')) p.innerHTML = '<br>'
    if (!block.textContent && !block.querySelector('img,br')) block.innerHTML = '<br>'
    block.insertAdjacentElement('afterend', p)
  }
  placeCaretAtEnd(p)
  syncFromEditorImmediate()
  return true
}

function selectAllEditor() {
  const ed = editorRef.value
  if (!ed) return
  ed.focus()
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(ed)
  sel.removeAllRanges()
  sel.addRange(range)
  ed.dataset.lastSelectAll = 'editor'
  updateBlockValue()
}

function handleEditorKeydown(event) {
  // Excel 式表格导航优先：Tab / Enter / 方向键在单元格间移动
  if (docTableKeyNav(event)) return
  const mod = event.ctrlKey || event.metaKey
  const key = String(event.key || '').toLowerCase()
  const ed = editorRef.value
  if (selectedBoard.value && ed && ed.contains(selectedBoard.value)) {
    if (mod && key === 'c') {
      event.preventDefault()
      event.stopPropagation()
      copyBoardToClipboard(selectedBoard.value)
      flashNotice('画板已复制（可在其他文档 Ctrl+V 粘贴）')
      return
    }
    if (mod && key === 'x') {
      event.preventDefault()
      event.stopPropagation()
      const el = selectedBoard.value
      copyBoardToClipboard(el)
      removeBoardEl(el)
      flashNotice('画板已剪切')
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      event.stopPropagation()
      const el = selectedBoard.value
      removeBoardEl(el)
      flashNotice('画板已删除')
      return
    }
    if (event.key === 'Enter' && !mod) {
      event.preventDefault()
      event.stopPropagation()
      const el = selectedBoard.value
      openBoardEditor(el)
      return
    }
    if (mod && key === 'a') clearSelectedBoard()
  }
  if (event.key === 'Enter' && !mod) {
    if (handleEnterKey(event)) return
  }
  if (mod && !event.altKey) {
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault()
      undoEditor()
      return
    }
    if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault()
      redoEditor()
      return
    }
    if (key === 'a') {
      event.preventDefault()
      selectAllEditor()
      return
    }
    if (key === 's') {
      event.preventDefault()
      saveNow()
      return
    }
    if (key === 'b') {
      event.preventDefault()
      execCmd('bold')
      return
    }
    if (key === 'i') {
      event.preventDefault()
      execCmd('italic')
      return
    }
  }
}

function handleTitleKeydown(event) {
  const mod = event.ctrlKey || event.metaKey
  if (mod && event.key.toLowerCase() === 's') {
    event.preventDefault()
    saveNow()
  }
}

// ---------- 拖拽排序 / 拖入目录（保持在根目录工作区内） ----------
function onDragStart(kind, id, event) {
  dragItem.value = { kind, id: String(id) }
  folderDeleteArmedId.value = ''
  fileDeleteArmedId.value = ''
  if (event?.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    try {
      event.dataTransfer.setData('text/plain', `${kind}:${id}`)
    } catch (_) {
      /* 兼容忽略 */
    }
  }
}

function onDragEnd() {
  dragItem.value = null
  dropHint.value = null
}

function isFolderDescendant(folderId, ancestorId) {
  let current = folders.value.find((f) => String(f.id) === String(folderId))
  const guard = new Set()
  while (current && !guard.has(String(current.id))) {
    guard.add(String(current.id))
    if (String(current.id) === String(ancestorId)) return true
    current = current.parentId ? folders.value.find((f) => String(f.id) === String(current.parentId)) : null
  }
  return false
}

function onRowDragOver(row, event) {
  const drag = dragItem.value
  if (!drag) return
  event.preventDefault()
  if (drag.kind === 'folder' && String(drag.id) === String(row.id)) {
    dropHint.value = null
    return
  }
  if (row.type === 'folder') {
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1)
    let position = 'inside'
    if (ratio < 0.3) position = 'before'
    else if (ratio > 0.7) position = 'after'
    if (position === 'inside' && drag.kind === 'folder' && isFolderDescendant(row.id, drag.id)) {
      dropHint.value = null
      return
    }
    dropHint.value = { key: `folder:${row.id}`, position }
  } else {
    if (drag.kind === 'file' && String(drag.id) === String(row.id)) {
      dropHint.value = null
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    dropHint.value = { key: `file:${row.id}`, position }
  }
}

function rowDropClass(row) {
  const hint = dropHint.value
  if (!hint || hint.key !== `${row.type}:${row.id}`) return ''
  if (hint.position === 'before') return 'md-drop-before'
  if (hint.position === 'after') return 'md-drop-after'
  return 'md-drop-inside'
}

function onDrop(row, event) {
  const drag = dragItem.value
  if (!drag) return
  const hint = dropHint.value
  const position = hint && hint.key === `${row.type}:${row.id}` ? hint.position : (row.type === 'folder' ? 'inside' : 'after')
  const target = { type: row.type, id: String(row.id), parentId: row.parentId || null, folderId: row.folderId || null }
  dropHint.value = null
  dragItem.value = null
  moveDraggedTo(drag, target, position)
}

function onRootDrop(event) {
  const drag = dragItem.value
  if (!drag) return
  event?.preventDefault?.()
  dropHint.value = null
  dragItem.value = null
  moveDraggedTo(drag, { type: 'root' }, 'inside')
}

async function moveDraggedTo(drag, target, position) {
  const isFolder = drag.kind === 'folder'
  const collection = isFolder ? folders.value : files.value
  const dragged = collection.find((item) => String(item.id) === drag.id)
  if (!dragged) return

  const parentKey = isFolder ? 'parentId' : 'folderId'
  const currentParent = dragged[parentKey] || null
  const siblingsIn = (parentId) => collection
    .filter((item) => String(item.id) !== drag.id && (item[parentKey] || null) === (parentId || null))
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))

  let newParent = currentParent
  let orderedIds = []

  if (target.type === 'root') {
    newParent = null
    const siblings = siblingsIn(null).map((s) => String(s.id))
    orderedIds = [...siblings, drag.id]
  } else if (target.type === 'folder') {
    if (isFolder && (target.id === drag.id || isFolderDescendant(target.id, drag.id))) return
    if (position === 'inside') {
      newParent = target.id
      const siblings = siblingsIn(target.id).map((s) => String(s.id))
      orderedIds = [...siblings, drag.id]
    } else {
      newParent = target.parentId || null
      const siblings = siblingsIn(newParent).map((s) => String(s.id))
      const idx = siblings.indexOf(target.id)
      const insertAt = idx === -1 ? siblings.length : position === 'before' ? idx : idx + 1
      orderedIds = [...siblings.slice(0, insertAt), drag.id, ...siblings.slice(insertAt)]
    }
  } else {
    newParent = target.folderId || null
    const siblings = siblingsIn(newParent).map((s) => String(s.id))
    if (isFolder) {
      orderedIds = [...siblings, drag.id]
    } else {
      const idx = siblings.indexOf(target.id)
      const insertAt = idx === -1 ? siblings.length : position === 'before' ? idx : idx + 1
      orderedIds = [...siblings.slice(0, insertAt), drag.id, ...siblings.slice(insertAt)]
    }
  }

  if (!orderedIds.length) orderedIds = [drag.id]

  try {
    if (String(currentParent || '') !== String(newParent || '')) {
      if (isFolder) await markdownApi.updateFolder(drag.id, { parentId: newParent })
      else await markdownApi.moveFile(drag.id, newParent)
      dragged[parentKey] = newParent
    }
    await markdownApi.reorder(drag.kind, orderedIds)
    orderedIds.forEach((id, index) => {
      const item = collection.find((x) => String(x.id) === String(id))
      if (item) item.sortOrder = index
    })
    if (isFolder && newParent) collapsedFolders.delete(String(newParent))
  } catch (err) {
    flashNotice('移动失败：' + err.message, true)
    await loadAll()
  }
}

// ---------- 三栏拖拽宽度 ----------
function startResize(which, event) {
  resizing.value = which
  event.preventDefault()
  window.addEventListener('mousemove', onResizeMove)
  window.addEventListener('mouseup', stopResize)
}

function onResizeMove(event) {
  const el = layoutEl.value
  if (!el || !resizing.value) return
  const rect = el.getBoundingClientRect()
  if (resizing.value === 'left') {
    const reserve = (outlineCollapsed.value ? 36 : outlineWidth.value) + 8 + 420
    const max = Math.max(200, Math.min(440, rect.width - reserve))
    leftWidth.value = Math.max(180, Math.min(event.clientX - rect.left, max))
  } else {
    const reserve = leftWidth.value + 8 + 420
    const max = Math.max(160, Math.min(360, rect.width - reserve))
    outlineWidth.value = Math.max(150, Math.min(rect.right - event.clientX, max))
  }
}

function stopResize() {
  resizing.value = null
  window.removeEventListener('mousemove', onResizeMove)
  window.removeEventListener('mouseup', stopResize)
}

function onGlobalKeydown(event) {
  // 画板编辑弹窗打开时由画板接管键盘（避免 Esc / Ctrl+S 穿透到文档）
  if (boardEditor.open) return
  if (selectedBoard.value && event.defaultPrevented === false) {
    const mod = event.ctrlKey || event.metaKey
    const key = String(event.key || '').toLowerCase()
    if (mod && key === 'c') {
      event.preventDefault()
      copyBoardToClipboard(selectedBoard.value)
      flashNotice('画板已复制（可在其他文档 Ctrl+V 粘贴）')
      return
    }
    if (mod && key === 'x') {
      event.preventDefault()
      const el = selectedBoard.value
      copyBoardToClipboard(el)
      removeBoardEl(el)
      flashNotice('画板已剪切')
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      const el = selectedBoard.value
      removeBoardEl(el)
      flashNotice('画板已删除')
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      openBoardEditor(selectedBoard.value)
      return
    }
  }
  if (event.key === 'Escape') {
    hideRowBar()
    hideImageMenu()
    closeImageZoom()
    clearSelectedBoard()
    importMenuOpen.value = false
    exportMenuOpen.value = false
    treeImportMenuOpen.value = false
    if (crop.open) closeCrop()
    return
  }
  if (!(event.ctrlKey || event.metaKey)) return
  if (String(event.key).toLowerCase() === 's') {
    event.preventDefault()
    saveNow()
  }
}

function onGlobalMouseDown(event) {
  const target = event.target
  if (!target?.closest?.('[data-md-row-actions]')) hideRowBar()
  const inTableUi = target?.closest?.('[data-md-table-bar]') || target?.closest?.('.md-grid-head') || target?.closest?.('table')
  if (!inTableUi) tableMenu.visible = false
  if (!target?.closest?.('[data-md-table-ctx]')) tableCellMenu.visible = false
  if (!target?.closest?.('[data-md-image-menu]')) hideImageMenu()
  if (!target?.closest?.('[data-md-board-menu]') && !target?.closest?.('.md-board')) clearSelectedBoard()
  if (!target?.closest?.('[data-md-import]')) importMenuOpen.value = false
  if (!target?.closest?.('[data-md-tree-import]')) treeImportMenuOpen.value = false
  if (!target?.closest?.('[data-md-export]')) exportMenuOpen.value = false
  if (!target?.closest?.('[data-md-dir-export]')) dirExportOpen.value = ''
}

watch(query, () => {
  fileDeleteArmedId.value = ''
  folderDeleteArmedId.value = ''
})

/** 表格选中区域滚动出视口时隐藏悬浮工具栏与插入按钮 */
function onEditorScroll() {
  if (!tableMenu.visible || !tableMenu.table?.isConnected) return
  const r = tableMenu.table.getBoundingClientRect()
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
    hideTableMenu()
    tableInserts.col = []
    tableInserts.row = []
    tableInsertMenu.visible = false
  } else {
    refreshTableInserts()
    refreshTableGrid()
  }
}

onMounted(() => {
  loadAll()
  window.addEventListener('keydown', onGlobalKeydown)
  document.addEventListener('mousedown', onGlobalMouseDown)
  window.addEventListener('scroll', onEditorScroll, true)
  window.addEventListener('pointermove', onDocColResizeMove)
  window.addEventListener('pointerup', onDocColResizeUp)
})
function onDocColResizeUp() {
  if (tableColResize.active) {
    tableColResize.active = false
    tableColResize.index = -1
    refreshTableGrid()
    handleEditorInput()
  }
}

onUnmounted(() => {
  stopResize()
  stopCropDrag()
  clearTimeout(saveTimer)
  clearTimeout(noticeTimer)
  clearTimeout(rowHideTimer)
  clearTimeout(rowFeedbackTimer)
  window.removeEventListener('keydown', onGlobalKeydown)
  document.removeEventListener('mousedown', onGlobalMouseDown)
  window.removeEventListener('scroll', onEditorScroll, true)
  window.removeEventListener('pointermove', onDocColResizeMove)
  window.removeEventListener('pointerup', onDocColResizeUp)
})
</script>

<style scoped>
/* 目录列表：工具栏、导入按钮与画板选中样式 */
.md-tree-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid #dbeafe;
  background: #eff6ff;
  font-size: 11px;
  font-weight: 500;
  color: #1d4ed8;
  white-space: nowrap;
  transition: all 0.15s ease;
}
.md-tree-action-btn:hover {
  background: #dbeafe;
  border-color: #bfdbfe;
  color: #1e40af;
}
.md-tree-head-btn--ghost {
  border-color: transparent;
  background: transparent;
  color: #6b7280;
  padding: 0 6px;
}
.md-tree-head-btn--ghost:hover {
  background: #ffffff;
  border-color: #e2e8f0;
  color: #374151;
}
.md-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid #bfdbfe;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: md-spin 0.7s linear infinite;
}
@keyframes md-spin {
  to { transform: rotate(360deg); }
}
.md-board-menu {
  z-index: 84;
}
.md-doc-editor :deep(.md-board.is-selected) {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18), 0 6px 18px rgba(15, 23, 42, 0.08);
}

/* 左侧树头部按钮 */
.md-tree-head-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #fff;
  font-size: 11px;
  color: #374151;
  white-space: nowrap;
  transition: all 0.15s ease;
}
.md-tree-head-btn:hover {
  border-color: #93c5fd;
  color: #2563eb;
}

/* 列表头部图标按钮（收起列表） */
.md-tree-btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #fff;
  font-size: 11px;
  color: #6b7280;
  transition: all 0.15s ease;
}
.md-tree-btn-icon:hover {
  border-color: #93c5fd;
  color: #2563eb;
}

/* 行内操作按钮 */
.md-row-act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  min-width: 20px;
  padding: 0 3px;
  border-radius: 5px;
  font-size: 10px;
  color: #6b7280;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-row-act:hover {
  background: #f1f5f9;
  color: #111827;
}

/* 行悬浮操作栏（钉钉文档同款） */
.md-row-bar {
  position: fixed;
  z-index: 80;
  display: flex;
  align-items: center;
  gap: 1px;
  padding: 3px 6px;
  border-radius: 10px;
  border: 1px solid #e8eef6;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.1), 0 1px 2px rgba(15, 23, 42, 0.06);
  white-space: nowrap;
}
.md-row-heading {
  height: 24px;
  padding: 0 4px;
  border-radius: 5px;
  border: 1px solid #e5e7eb;
  background: #ffffff;
  font-size: 11px;
  color: #374151;
  outline: none;
  cursor: pointer;
}
.md-row-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  border-radius: 5px;
  font-size: 12px;
  color: #4b5563;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-row-btn:hover {
  background: #eff6ff;
  color: #2563eb;
}
.md-row-sep {
  display: inline-block;
  width: 1px;
  height: 14px;
  margin: 0 3px;
  background: #e5e7eb;
}
.md-row-feedback {
  margin-left: 4px;
  padding-left: 5px;
  border-left: 1px solid #e5e7eb;
  font-size: 10px;
  color: #2563eb;
}
.md-image-menu {
  z-index: 82;
}

/* 工具栏下拉菜单（导入 / 导出） */
.md-dropdown-item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 12px;
  color: #374151;
  white-space: nowrap;
  text-align: left;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-dropdown-item:hover {
  background: #eff6ff;
  color: #1d4ed8;
}

/* 图片放大预览工具栏 */
.md-zoom-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.md-zoom-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.78);
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.35);
  backdrop-filter: blur(6px);
}
.md-zoom-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 999px;
  color: #f8fafc;
  font-size: 15px;
  line-height: 1;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-zoom-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
}
.md-zoom-scale {
  min-width: 44px;
  text-align: center;
  font-size: 11px;
  color: #e2e8f0;
  user-select: none;
}

/* 图片放大 / 裁剪弹窗 */
.md-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.55);
  padding: 16px;
}
.md-crop-dialog {
  width: min(840px, 92vw);
  max-height: 90vh;
  overflow: auto;
  padding: 14px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.32);
}
.md-crop-stage {
  position: relative;
  display: inline-block;
  overflow: hidden;
  border-radius: 8px;
  user-select: none;
  cursor: crosshair;
  background: #0f172a;
}
.md-crop-box {
  position: absolute;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.5);
  pointer-events: none;
}

/* 拖拽落点高亮 */
.md-drop-before { box-shadow: inset 0 2px 0 0 #3b82f6; }
.md-drop-after { box-shadow: inset 0 -2px 0 0 #3b82f6; }
.md-drop-inside { background-color: #eff6ff; box-shadow: inset 0 0 0 1px #60a5fa; }

/* 工具栏 */
.md-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 26px;
  padding: 0 5px;
  border-radius: 6px;
  font-size: 13px;
  color: #4b5563;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-tool-btn:hover {
  background: #f1f5f9;
  color: #111827;
}
.md-tool-sep {
  display: inline-block;
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: #e5e7eb;
}
.md-block-select {
  height: 28px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid transparent;
  font-size: 12px;
  color: #374151;
  background: transparent;
  outline: none;
  cursor: pointer;
}
.md-block-select:hover {
  background: #f1f5f9;
}

/* 飞书文档风格标题 */
.md-doc-title {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.4;
  color: #1f2937;
  border: none;
  outline: none;
  background: transparent;
  padding: 0;
}
.md-doc-title::placeholder {
  color: #cbd5e1;
  font-weight: 600;
}

/* 飞书文档风格编辑画布 */
.md-doc-editor {
  position: relative;
  min-height: 55vh;
  outline: none;
  font-family: ui-sans-serif, -apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
  font-size: 15px;
  line-height: 1.8;
  color: #1f2937;
  word-break: break-word;
}
.md-doc-editor:empty::before,
.md-doc-editor.is-empty::before {
  content: attr(data-placeholder);
  position: absolute;
  left: 0;
  top: 0;
  color: #cbd5e1;
  pointer-events: none;
}
.md-doc-editor :deep(p) { margin: 6px 0; }
.md-doc-editor :deep(h1) { font-size: 26px; font-weight: 700; margin: 22px 0 10px; line-height: 1.4; }
.md-doc-editor :deep(h2) { font-size: 21px; font-weight: 700; margin: 20px 0 8px; line-height: 1.4; }
.md-doc-editor :deep(h3) { font-size: 18px; font-weight: 600; margin: 16px 0 6px; }
.md-doc-editor :deep(h4) { font-size: 16px; font-weight: 600; margin: 14px 0 6px; }
.md-doc-editor :deep(h5),
.md-doc-editor :deep(h6) { font-size: 15px; font-weight: 600; margin: 12px 0 4px; }
.md-doc-editor :deep(ul) { list-style: disc; padding-left: 24px; margin: 6px 0; }
.md-doc-editor :deep(ol) { list-style: decimal; padding-left: 24px; margin: 6px 0; }
.md-doc-editor :deep(li) { margin: 2px 0; }
.md-doc-editor :deep(ul.md-task-list) {
  list-style: none;
  padding-left: 4px;
}
.md-doc-editor :deep(li.md-task-item) {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.md-doc-editor :deep(.md-task-box) {
  flex-shrink: 0;
  cursor: pointer;
  user-select: none;
  color: #4f46e5;
  line-height: 1.8;
}
.md-doc-editor :deep(blockquote) {
  margin: 10px 0;
  padding: 6px 14px;
  border-left: 3px solid #4f46e5;
  background: #f8fafc;
  color: #475569;
  border-radius: 0 8px 8px 0;
}
.md-doc-editor :deep(pre) {
  margin: 10px 0;
  padding: 14px 16px;
  border-radius: 10px;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 13px;
  line-height: 1.6;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.md-doc-editor :deep(pre code) { background: transparent; color: inherit; padding: 0; }
.md-doc-editor :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #7c3aed;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
}
.md-doc-editor :deep(a) { color: #2563eb; text-decoration: underline; text-underline-offset: 2px; }
.md-doc-editor :deep(hr) { border: none; border-top: 1px solid #e5e7eb; margin: 18px 0; }
.md-doc-editor :deep(img) {
  max-width: 100%;
  border-radius: 8px;
  margin: 8px 0;
  cursor: zoom-in;
  transition: outline-color 0.15s ease, box-shadow 0.15s ease;
}
.md-doc-editor :deep(img.is-selected),
/* 画板块：不可编辑的只读块，点击进入画板编辑 */
.md-doc-editor :deep(.md-board) {
  margin: 14px 0 18px;
  padding: 8px;
  border: 1px solid #eef2f7;
  border-radius: 12px;
  background: #ffffff;
  overflow-x: auto;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.md-doc-editor :deep(.md-board:hover) {
  border-color: #c7d2fe;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}
.md-doc-editor :deep(.md-board .board-node) {
  cursor: pointer;
}
.md-row-board-btn {
  width: auto !important;
  padding: 0 7px;
  gap: 3px;
}
.md-doc-editor :deep(img.md-img-selected) {
  outline: 3px solid #3b82f6;
  outline-offset: 2px;
  box-shadow: 0 0 0 5px rgba(59, 130, 246, 0.16);
}
.md-doc-editor :deep(table) { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 14px; }
.md-doc-editor :deep(th),
.md-doc-editor :deep(td) { border: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; position: relative; }
.md-doc-editor :deep(th) { background: #f8fafc; font-weight: 600; }
.md-doc-editor :deep(td.md-cell-sel),
.md-doc-editor :deep(th.md-cell-sel) { background: #dbeafe !important; box-shadow: inset 0 0 0 1.5px #3b82f6; }
.md-doc-editor :deep(td.md-row-sel),
.md-doc-editor :deep(th.md-row-sel) { background: #eff6ff !important; }
.md-doc-editor :deep(td.md-col-sel),
.md-doc-editor :deep(th.md-col-sel) { background: #eff6ff !important; }
.md-doc-editor :deep(.md-cell-img) { max-width: 100%; height: auto; border-radius: 6px; display: block; margin: 4px 0; }
.md-table-bar { gap: 2px; }
.md-table-color-btn,
.md-table-size-btn { position: relative; overflow: hidden; cursor: pointer; }
.md-table-color-input,
.md-table-size-range { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.md-table-color-input { width: 1px; height: 1px; left: 2px; top: 2px; }
.md-table-ctx { gap: 2px; }
/* 文档表格：行列选中热区视觉提示（顶/左细条） */
.md-doc-editor :deep(td::before),
.md-doc-editor :deep(th::before) {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 5px;
  cursor: copy;
  background: transparent;
  z-index: 2;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(td::after),
.md-doc-editor :deep(th::after) {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 5px;
  cursor: copy;
  background: transparent;
  z-index: 2;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(td:hover::before),
.md-doc-editor :deep(th:hover::before) {
  background: rgba(59, 130, 246, 0.32);
}
.md-doc-editor :deep(td:hover::after),
.md-doc-editor :deep(th:hover::after) {
  background: rgba(59, 130, 246, 0.32);
}
.md-doc-editor :deep(td.md-col-sel::before),
.md-doc-editor :deep(th.md-col-sel::before),
.md-doc-editor :deep(td.md-row-sel::after),
.md-doc-editor :deep(th.md-row-sel::after) {
  background: rgba(59, 130, 246, 0.55);
}
/* 文档表格插入行列按钮：悬停到分界线附近才显示，移走隐藏 */
.md-table-insert {
  position: fixed;
  z-index: 82;
  width: 16px;
  height: 16px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid #3b82f6;
  background: #fff;
  color: #2563eb;
  font-size: 12px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.18);
  opacity: 0;
  transition: opacity 0.12s ease, background-color 0.12s ease, transform 0.12s ease;
}
.md-table-insert::after {
  content: '';
  position: absolute;
  top: -8px;
  bottom: -8px;
  left: -9px;
  right: -9px;
}
.md-table-insert:hover { opacity: 1; }
.md-table-insert-col { transform: translate(-50%, -50%); }
.md-table-insert-row { transform: translate(-50%, -50%); }
.md-table-insert:hover { background: #3b82f6; color: #fff; }
.md-table-insert-col:hover, .md-table-insert-row:hover { transform: translate(-50%, -50%) scale(1.12); }
.md-table-insert-menu { gap: 3px; }
</style>
