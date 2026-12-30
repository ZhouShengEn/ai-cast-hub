<template>
  <div
    ref="layoutEl"
    class="h-full flex overflow-hidden bg-white relative"
    :class="{ 'md-readonly': readOnly }"
    :data-md-tree-hidden="treeHidden ? 'true' : 'false'"
    :data-md-readonly="readOnly ? '1' : '0'"
  >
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
        <!-- 目录列表操作栏：收起展开 / 导入导出，新建文档与目录入口保留在各行 hover 操作中 -->
        <div class="mt-2 flex items-center justify-between gap-2" data-md-tree-toolbar>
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
        @drop.prevent="onRootDrop"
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
              <button
                type="button"
                class="md-row-act"
                title="新建文档"
                data-md-root-newfile
                @click.stop="createNewFile(null)"
              >＋📄</button>
              <button
                type="button"
                class="md-row-act"
                title="新建目录"
                data-md-root-newsub
                @click.stop="createRootFolder()"
              >＋📁</button>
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
            </div>
          </div>

          <div v-if="!visibleRows.length" class="px-3 py-4 text-center text-xs text-gray-400 leading-5">
            暂无内容，悬停根目录行右侧可新建文档 / 目录，或悬停已有目录行右侧新建文档 / 子目录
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

            <!-- 文档行（与目录行左对齐：补 16px 展开箭头占位 + 同间距，使文档图标与目录图标垂直对齐） -->
            <div
              v-else
              class="group flex items-start gap-1 rounded-lg pr-1.5 pl-1 py-1.5 cursor-pointer select-none transition-colors"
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
              <span class="w-4 shrink-0" aria-hidden="true"></span>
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
        :data-md-readonly="readOnly ? '1' : '0'"
      >
        <template v-if="!readOnly">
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
        <select
          class="md-block-select"
          :value="docToolFont.family"
          title="字体"
          aria-label="字体"
          data-md-tool-font
          @change="applyDocToolFont('family', $event.target.value)"
        >
          <option value="">字体</option>
          <option v-for="f in BOARD_FONT_FAMILIES" :key="f.id" :value="f.id">{{ f.label }}</option>
        </select>
        <select
          class="md-block-select"
          :value="docToolFont.size"
          title="字号"
          aria-label="字号"
          data-md-tool-fontsize
          @change="applyDocToolFont('size', $event.target.value)"
        >
          <option value="">字号</option>
          <option v-for="s in LEAD_FONT_SIZES" :key="s" :value="String(s)">{{ s }}</option>
        </select>
        <label
          class="md-tool-btn md-tool-color"
          title="字体颜色"
          :style="{ color: docToolFont.color || '' }"
        >A<input type="color" data-md-tool-fontcolor :value="docColorInputValue(docToolFont.color || '#1e293b', '#1e293b')" @input="applyDocToolFont('color', $event.target.value)" /></label>
        <span class="md-tool-sep"></span>
        <button type="button" class="md-tool-btn font-bold" title="加粗 (Ctrl/⌘ + B)" data-md-cmd="bold" @click="execCmd('bold')">B</button>
        <button type="button" class="md-tool-btn italic" title="斜体 (Ctrl/⌘ + I)" data-md-cmd="italic" @click="execCmd('italic')">I</button>
        <button type="button" class="md-tool-btn line-through" title="删除线" data-md-cmd="strike" @click="execCmd('strikeThrough')">S</button>
        <button type="button" class="md-tool-btn font-mono" title="行内代码" data-md-cmd="code" @click="insertInlineCode">`</button>
        <span class="md-tool-sep"></span>
        <button type="button" class="md-tool-btn" title="无序列表" data-md-cmd="ul" @click="execCmd('insertUnorderedList')">•≡</button>
        <button type="button" class="md-tool-btn" title="有序列表" data-md-cmd="ol" @click="execCmd('insertOrderedList')">1≡</button>
        <button type="button" class="md-tool-btn" title="链接" data-md-cmd="link" @click="insertLink">🔗</button>
        <button type="button" class="md-tool-btn" title="表格" data-md-cmd="table" @click="insertTable(3, 3)">▦</button>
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
        </template>
        <span v-if="readOnly" class="md-readonly-tag" data-md-readonly-tag>只读模式 · 文档不可编辑</span>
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
          <button
            type="button"
            class="md-readonly-toggle"
            :class="{ 'is-readonly': readOnly }"
            :title="readOnly ? '切换为编辑模式' : '切换为只读模式'"
            :aria-pressed="readOnly"
            :data-md-readonly-state="readOnly ? '1' : '0'"
            data-md-readonly-toggle
            @click="toggleReadOnly"
          >{{ readOnly ? '✎ 编辑' : '👁 只读' }}</button>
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
          <div class="mx-auto w-full max-w-[860px] pl-10 pr-4 pt-6 pb-28 md:pl-12 md:pr-10 md:pt-10 flex flex-col">
            <div
              ref="titleRef"
              class="md-doc-title w-full"
              :class="{ 'is-empty': !draftTitle }"
              :contenteditable="readOnly ? 'false' : 'true'"
              spellcheck="false"
              role="textbox"
              :aria-readonly="readOnly"
              aria-label="文档标题"
              data-md-title
              data-placeholder="无标题文档"
              style="order: 1"
              @input="onTitleInput"
              @keydown="handleTitleKeydown"
              @paste="onTitlePaste"
              @focus="activeOutlineId = 'md-doc-title'"
            ></div>
            <div
              ref="editorRef"
              class="md-doc-editor"
              :class="{ 'is-readonly': readOnly }"
              :contenteditable="readOnly ? 'false' : 'true'"
              spellcheck="false"
              role="textbox"
              :aria-readonly="readOnly"
              aria-multiline="true"
              aria-label="Markdown 文档编辑区"
              data-md-editor
              data-placeholder="输入内容，直接粘贴或输入 Markdown（# / **粗体** / `代码` / - [ ] 待办）即可实时渲染…"
              style="order: 3"
              @input="onMermaidEditorInput"
              @pointerdown="onEditorPointerDown"
              @wheel="onInlineBoardWheel"
              @keydown="handleEditorKeydown"
              @paste="handlePaste"
              @click="onEditorClick"
              @dblclick="onEditorDblClick"
              @contextmenu.prevent="onEditorContextMenu"
              @mousemove="onEditorMouseMove"
              @mouseleave="onEditorMouseLeave"
            ></div>
            <!-- 元信息放在 DOM 末尾（flex order 仍显示在标题下方），Ctrl+A 跨标题与正文选择时不夹带元信息 -->
            <div class="mt-1.5 mb-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400" style="order: 2">
              <span data-md-created>创建 {{ formatDateTime(currentFile.createdAt) }}</span>
              <span data-md-updated>更新 {{ formatDateTime(currentFile.updatedAt) }}</span>
              <span>{{ draftContent.length }} 字符</span>
            </div>
          </div>
        </template>

        <div v-else class="h-full flex flex-col items-center justify-center gap-2 text-gray-400 p-6 text-center">
          <span class="text-4xl">📝</span>
          <p class="text-sm">选择左侧文档开始写作，或通过目录行 hover 操作新建文档</p>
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
          :class="[
            activeOutlineId === item.id ? 'text-primary-600 bg-primary-50' : 'text-gray-600 hover:bg-surface-50',
            item.level === 0 ? 'font-semibold' : '',
          ]"
          :style="{ paddingLeft: (item.level === 0 ? 8 : 8 + (item.level - 1) * 12) + 'px' }"
          :data-outline-item="item.id"
          :data-outline-level="item.level"
          :data-outline-title="item.level === 0 ? 'true' : undefined"
          :title="item.text"
          @click="jumpToHeading(item)"
        >{{ item.text }}</button>
      </div>
    </aside>

    <!-- 行首悬浮按钮：空行显示 ＋（插入），有内容行显示块类型图标（操作 / 拖拽） -->
    <button
      v-if="!readOnly && currentFile && rowPlus.visible && leadIcon.mode === 'insert'"
      type="button"
      class="md-row-plus"
      :class="{ 'is-active': rowInsertMenu.visible }"
      :style="{ top: rowPlus.top + 'px', left: rowPlus.left + 'px' }"
      title="在下方插入内容"
      aria-label="插入内容"
      :data-md-row-plus-active="rowInsertMenu.visible ? '1' : '0'"
      data-md-row-plus
      @mousedown.stop.prevent
      @mouseenter="cancelRowPlusHide"
      @mouseleave="scheduleRowPlusHide"
      @click.stop="openRowInsertMenu"
    >＋</button>

    <button
      v-else-if="!readOnly && currentFile && rowPlus.visible && leadIcon.mode === 'block'"
      type="button"
      class="md-row-lead"
      :class="{ 'is-dragging': leadDrag.active, 'is-active': leadMenu.visible, 'is-board': leadIcon.kind === 'board', 'is-table': leadIcon.kind === 'table', 'is-textdraw': leadIcon.kind === 'textdraw' }"
      :style="{ top: rowPlus.top + 'px', left: rowPlus.left + 'px' }"
      :title="leadIcon.title + '（单击打开操作栏，按住拖动调整位置）'"
      :aria-label="leadIcon.title"
      :data-md-row-lead-kind="leadIcon.kind"
      :data-md-row-lead-active="leadMenu.visible ? '1' : '0'"
      data-md-row-lead-icon
      @mousedown.stop.prevent="onLeadIconPointerDown($event)"
      @contextmenu.stop.prevent
      @mouseenter="cancelRowPlusHide"
      @mouseleave="scheduleRowPlusHide"
    >
      <svg v-if="leadIcon.kind === 'table'" class="md-row-lead-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16M15 4v16" />
      </svg>
      <svg v-else-if="leadIcon.kind === 'board'" class="md-row-lead-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="9" width="6" height="6" rx="1.4" /><rect x="15" y="3" width="6" height="6" rx="1.4" /><rect x="15" y="15" width="6" height="6" rx="1.4" /><path d="M9 12h3M12 12V6h3M12 12v6h3" />
      </svg>
      <svg v-else-if="leadIcon.kind === 'image'" class="md-row-lead-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="M21 16l-5-5-9 9" />
      </svg>
      <svg v-else-if="leadIcon.kind === 'textdraw'" class="md-row-lead-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <path d="M7 15.5l3.2-4 2.8 2.2 4-5.2" />
        <circle cx="7" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="10.2" cy="11.5" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="13" cy="13.7" r="1.1" fill="currentColor" stroke="none" />
      </svg>
      <span v-else class="md-row-lead-text">{{ leadIcon.text }}</span>
    </button>

    <!-- 行首文本操作菜单：字体 / 字号 / 字色 / 加粗斜体下划线删除线 / 列表 / 缩进 / 对齐 / 清除格式 -->
    <div
      v-if="!readOnly && currentFile && leadMenu.visible && leadMenu.mode === 'text'"
      class="md-lead-panel"
      :style="{ top: leadMenu.top + 'px', left: leadMenu.left + 'px' }"
      data-md-lead-menu="text"
      @mousedown.stop
      @contextmenu.prevent
    >
      <div class="md-lead-row">
        <span class="md-lead-label">字体</span>
        <select class="md-lead-select" title="字体" aria-label="字体" data-md-lead-fontfamily :value="leadMenu.fontFamily" @change="onLeadFontFamily($event.target.value)">
          <option value="">默认</option>
          <option v-for="f in BOARD_FONT_FAMILIES" :key="f.id" :value="f.id">{{ f.label }}</option>
        </select>
        <span class="md-lead-label">字号</span>
        <select class="md-lead-select md-lead-size" title="字号" aria-label="字号" data-md-lead-fontsize :value="leadMenu.fontSize" @change="onLeadFontSize($event.target.value)">
          <option v-for="s in LEAD_FONT_SIZES" :key="s" :value="String(s)">{{ s }}</option>
        </select>
        <label class="md-row-btn md-lead-color" title="字体颜色" :style="{ color: leadMenu.fontColor || '' }">A<input type="color" data-md-lead-color :value="docColorInputValue(leadMenu.fontColor || '#1e293b', '#1e293b')" @input="onLeadColor($event.target.value)" /></label>
      </div>
      <div class="md-lead-row">
        <button type="button" class="md-row-btn font-bold" :class="leadMenu.bold ? 'is-active' : ''" title="加粗" data-md-lead-action="bold" @click="onLeadAction('bold')">B</button>
        <button type="button" class="md-row-btn italic" :class="leadMenu.italic ? 'is-active' : ''" title="斜体" data-md-lead-action="italic" @click="onLeadAction('italic')">I</button>
        <button type="button" class="md-row-btn underline" :class="leadMenu.underline ? 'is-active' : ''" title="下划线" data-md-lead-action="underline" @click="onLeadAction('underline')">U</button>
        <button type="button" class="md-row-btn line-through" :class="leadMenu.strike ? 'is-active' : ''" title="删除线" data-md-lead-action="strike" @click="onLeadAction('strike')">S</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="无序列表" data-md-lead-action="list-ul" @click="onLeadAction('list-ul')">•≡</button>
        <button type="button" class="md-row-btn" title="有序列表" data-md-lead-action="list-ol" @click="onLeadAction('list-ol')">1≡</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="减少缩进" data-md-lead-action="outdent" @click="onLeadAction('outdent')">⇤</button>
        <button type="button" class="md-row-btn" title="增加缩进" data-md-lead-action="indent" @click="onLeadAction('indent')">⇥</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'left' ? 'is-active' : ''" title="左对齐" data-md-lead-action="align-left" @click="onLeadAction('align-left')">◧</button>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'center' ? 'is-active' : ''" title="居中对齐" data-md-lead-action="align-center" @click="onLeadAction('align-center')">▣</button>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'right' ? 'is-active' : ''" title="右对齐" data-md-lead-action="align-right" @click="onLeadAction('align-right')">◨</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="清除格式" data-md-lead-action="clear-format" @click="onLeadAction('clear-format')">⌫</button>
      </div>
      <div class="md-lead-row">
        <button type="button" class="md-row-btn" title="复制" data-md-lead-action="copy" @click="onLeadAction('copy')">⧉ 复制</button>
        <button type="button" class="md-row-btn" title="剪切" data-md-lead-action="cut" @click="onLeadAction('cut')">✂ 剪切</button>
        <button type="button" class="md-row-btn" title="删除" data-md-lead-action="delete" @click="onLeadAction('delete')">🗑 删除</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="在此行下方插入画板并打开" data-md-lead-action="insert-board" @click="onLeadAction('insert-board')">▦ 插入画板</button>
        <button type="button" class="md-row-btn" title="在上方插入" data-md-lead-action="insert-above" @click="onLeadAction('insert-above')">⤒ 上方插入</button>
        <button type="button" class="md-row-btn" title="在下方插入" data-md-lead-action="insert-below" @click="onLeadAction('insert-below')">⤓ 下方插入</button>
        <span v-if="rowFeedback" class="md-row-feedback" data-md-row-feedback>{{ rowFeedback }}</span>
      </div>
    </div>

    <!-- 行首标题操作菜单：H1~H6 切换 / 段落颜色 / 缩进 / 对齐 -->
    <div
      v-else-if="!readOnly && currentFile && leadMenu.visible && leadMenu.mode === 'heading'"
      class="md-lead-panel"
      :style="{ top: leadMenu.top + 'px', left: leadMenu.left + 'px' }"
      data-md-lead-menu="heading"
      @mousedown.stop
      @contextmenu.prevent
    >
      <div class="md-lead-row">
        <button
          v-for="lv in [1, 2, 3, 4, 5, 6]"
          :key="'hl' + lv"
          type="button"
          class="md-row-btn md-lead-h-btn"
          :class="leadMenu.heading === 'h' + lv ? 'is-active' : ''"
          :title="'标题 ' + lv"
          :data-md-lead-heading-level="lv"
          @click="onLeadAction('heading-h' + lv)"
        >H{{ lv }}</button>
        <span class="md-row-sep"></span>
        <label class="md-row-btn md-lead-color" title="段落颜色" :style="{ color: leadMenu.fontColor || '' }">A<input type="color" data-md-lead-color :value="docColorInputValue(leadMenu.fontColor || '#1e293b', '#1e293b')" @input="onLeadColor($event.target.value)" /></label>
      </div>
      <div class="md-lead-row">
        <button type="button" class="md-row-btn" title="减少缩进" data-md-lead-action="outdent" @click="onLeadAction('outdent')">⇤</button>
        <button type="button" class="md-row-btn" title="增加缩进" data-md-lead-action="indent" @click="onLeadAction('indent')">⇥</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'left' ? 'is-active' : ''" title="左对齐" data-md-lead-action="align-left" @click="onLeadAction('align-left')">◧</button>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'center' ? 'is-active' : ''" title="居中对齐" data-md-lead-action="align-center" @click="onLeadAction('align-center')">▣</button>
        <button type="button" class="md-row-btn" :class="leadMenu.align === 'right' ? 'is-active' : ''" title="右对齐" data-md-lead-action="align-right" @click="onLeadAction('align-right')">◨</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="复制" data-md-lead-action="copy" @click="onLeadAction('copy')">⧉</button>
        <button type="button" class="md-row-btn" title="剪切" data-md-lead-action="cut" @click="onLeadAction('cut')">✂</button>
        <button type="button" class="md-row-btn" title="删除" data-md-lead-action="delete" @click="onLeadAction('delete')">🗑</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="在此行下方插入画板并打开" data-md-lead-action="insert-board" @click="onLeadAction('insert-board')">▦ 插入画板</button>
        <button type="button" class="md-row-btn" title="在上方插入" data-md-lead-action="insert-above" @click="onLeadAction('insert-above')">⤒ 上方插入</button>
        <button type="button" class="md-row-btn" title="在下方插入" data-md-lead-action="insert-below" @click="onLeadAction('insert-below')">⤓ 下方插入</button>
      </div>
    </div>

    <!-- 行首表格操作菜单：行列增删 / 合并拆分 / 表头 / 背景色 / 均分 -->
    <div
      v-else-if="!readOnly && currentFile && leadMenu.visible && leadMenu.mode === 'table'"
      class="md-lead-panel"
      :style="{ top: leadMenu.top + 'px', left: leadMenu.left + 'px' }"
      data-md-lead-menu="table"
      @mousedown.stop
      @contextmenu.prevent
    >
      <div class="md-lead-row">
        <span class="md-lead-label">行</span>
        <button type="button" class="md-row-btn" title="增加一行" data-md-lead-action="row-add" @click="onLeadAction('row-add')">＋行</button>
        <button type="button" class="md-row-btn" title="删除一行" data-md-lead-action="row-del" @click="onLeadAction('row-del')">－行</button>
        <span class="md-lead-label">列</span>
        <button type="button" class="md-row-btn" title="增加一列" data-md-lead-action="col-add" @click="onLeadAction('col-add')">＋列</button>
        <button type="button" class="md-row-btn" title="删除一列" data-md-lead-action="col-del" @click="onLeadAction('col-del')">－列</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="合并选中单元格" data-md-lead-action="merge" @click="onLeadAction('merge')">合并</button>
        <button type="button" class="md-row-btn" title="拆分单元格" data-md-lead-action="split" @click="onLeadAction('split')">拆分</button>
      </div>
      <div class="md-lead-row">
        <button type="button" class="md-row-btn" :class="leadMenu.tableHeader ? 'is-active' : ''" title="首行表头" data-md-lead-action="header" @click="onLeadAction('header')">表头</button>
        <label class="md-row-btn md-lead-color" title="表格背景色">填充<input type="color" data-md-lead-table-bg :value="docColorInputValue('#ffffff', '#ffffff')" @input="onLeadTableBg($event.target.value)" /></label>
        <button type="button" class="md-row-btn" title="均分列宽" data-md-lead-action="equal" @click="onLeadAction('equal')">均分</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="复制" data-md-lead-action="copy" @click="onLeadAction('copy')">⧉</button>
        <button type="button" class="md-row-btn" title="剪切" data-md-lead-action="cut" @click="onLeadAction('cut')">✂</button>
        <button type="button" class="md-row-btn" title="删除" data-md-lead-action="delete" @click="onLeadAction('delete')">🗑</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="在此行下方插入画板并打开" data-md-lead-action="insert-board" @click="onLeadAction('insert-board')">▦ 插入画板</button>
        <button type="button" class="md-row-btn" title="在上方插入" data-md-lead-action="insert-above" @click="onLeadAction('insert-above')">⤒ 上方插入</button>
        <button type="button" class="md-row-btn" title="在下方插入" data-md-lead-action="insert-below" @click="onLeadAction('insert-below')">⤓ 下方插入</button>
      </div>
    </div>

    <!-- 行首块操作菜单：画板（进入编辑）/ 文本绘图 / 图片：复制 / 剪切 / 删除 / 上方插入 / 下方插入 -->
    <div
      v-else-if="!readOnly && currentFile && leadMenu.visible && leadMenu.mode === 'block'"
      class="md-lead-panel"
      :style="{ top: leadMenu.top + 'px', left: leadMenu.left + 'px' }"
      data-md-lead-menu="block"
      @mousedown.stop
      @contextmenu.prevent
    >
      <div class="md-lead-row">
        <span class="md-lead-kind">{{ leadMenu.kindLabel }}</span>
        <span class="md-row-sep"></span>
        <button v-if="leadMenu.kind === 'board'" type="button" class="md-row-btn" title="进入画板编辑" data-md-lead-action="enter-board" @click="onLeadAction('enter-board')">✎ 进入编辑</button>
        <button v-else-if="leadMenu.kind === 'textdraw'" type="button" class="md-row-btn" title="编辑 Mermaid 源码" data-md-lead-action="edit-source" @click="onLeadAction('edit-source')">✎ 编辑源码</button>
        <button type="button" class="md-row-btn" title="复制" data-md-lead-action="copy" @click="onLeadAction('copy')">⧉ 复制</button>
        <button type="button" class="md-row-btn" title="剪切" data-md-lead-action="cut" @click="onLeadAction('cut')">✂ 剪切</button>
        <button type="button" class="md-row-btn" title="删除" data-md-lead-action="delete" @click="onLeadAction('delete')">🗑 删除</button>
        <span class="md-row-sep"></span>
        <button type="button" class="md-row-btn" title="在上方插入" data-md-lead-action="insert-above" @click="onLeadAction('insert-above')">⤒ 上方插入</button>
        <button type="button" class="md-row-btn" title="在下方插入" data-md-lead-action="insert-below" @click="onLeadAction('insert-below')">⤓ 下方插入</button>
      </div>
    </div>

    <div
      v-if="!readOnly && currentFile && rowInsertMenu.visible"
      class="md-row-insert-menu"
      :style="{ top: rowInsertMenu.top + 'px', left: rowInsertMenu.left + 'px' }"
      data-md-row-insert-menu
      @mousedown.stop
      @mouseenter="cancelRowPlusHide"
      @mouseleave="scheduleRowPlusHide"
      @contextmenu.prevent
    >
      <div class="md-row-insert-heading">插入内容</div>
      <div class="md-row-insert-section">基础模块</div>
      <div class="md-row-insert-basic" data-md-insert-basic>
        <div
          v-for="item in INSERT_BASIC_ITEMS"
          :key="'ins-' + item.kind"
          class="md-row-insert-tile-wrap"
        >
          <button
            type="button"
            class="md-row-insert-chip"
            :title="item.title"
            :data-md-row-insert="item.kind"
            @click="onInsertItemClick(item)"
          >
            <span v-if="item.glyph" class="md-row-insert-glyph">{{ item.glyph }}</span>
            <svg v-else class="md-row-insert-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path v-for="(d, di) in item.paths" :key="di" :d="d" />
            </svg>
            <span class="md-row-insert-chip-label">{{ item.label }}</span>
          </button>
        </div>
      </div>
      <div class="md-row-insert-section mt-1">图表模块</div>
      <div class="md-row-insert-chart" data-md-insert-chart>
        <div
          v-for="item in INSERT_CHART_ITEMS"
          :key="'insc-' + item.kind"
          class="md-row-insert-row-wrap"
          @mouseenter="onInsertItemEnter(item)"
          @mouseleave="closeTablePickerSoon"
        >
          <button
            type="button"
            class="md-row-insert-list-item"
            :title="item.title"
            :data-md-row-insert="item.kind"
            @click="onInsertItemClick(item)"
          >
            <svg class="md-row-insert-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path v-for="(d, di) in item.paths" :key="di" :d="d" />
            </svg>
            <span class="md-row-insert-chip-label">{{ item.label }}</span>
            <span v-if="item.submenu" class="md-row-insert-caret">›</span>
          </button>
          <div
            v-if="item.kind === 'table' && tablePicker.open"
            class="md-table-picker"
            :class="{ 'is-left': rowInsertMenu.pickerLeft }"
            data-md-table-picker
            @mousedown.stop
            @mouseenter="cancelTablePickerClose"
          >
            <div class="md-table-picker-title" data-md-table-picker-title>{{ tablePicker.rows }} × {{ tablePicker.cols }}</div>
            <div class="md-table-picker-grid" @mouseleave="resetTablePickerHover">
              <button
                v-for="cell in INSERT_PICKER_CELLS"
                :key="cell.r + '-' + cell.c"
                type="button"
                class="md-table-picker-cell"
                :class="{ 'is-active': cell.r <= tablePicker.rows && cell.c <= tablePicker.cols }"
                :data-md-table-picker-cell="cell.r + '-' + cell.c"
                @mouseenter="onTablePickerHover(cell.r, cell.c)"
                @click="insertRowBlock('table', cell.r, cell.c)"
              ></button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 行首拖拽指示线：长按行首图标拖拽块时显示顶层块落位位置 -->
    <div
      v-if="!readOnly && leadDrag.active && leadDrag.insideEditor"
      class="md-row-drag-indicator"
      :class="{ 'is-noop': leadDrag.noop }"
      :style="{ top: leadDrag.lineTop + 'px', left: leadDrag.lineLeft + 'px', width: leadDrag.lineWidth + 'px' }"
      data-md-row-drag-indicator
      :data-md-row-drag-noop="leadDrag.noop ? '1' : '0'"
      :data-md-row-drag-slot="leadDrag.slotIndex"
    ></div>

    <!-- 行首拖拽预览浮层：半透明跟随指针，显示被拖动块数量/类型与内容摘要 -->
    <div
      v-if="!readOnly && leadDrag.active"
      class="md-row-drag-ghost"
      :class="{ 'is-cancel': !leadDrag.insideEditor, 'is-noop': leadDrag.insideEditor && leadDrag.noop }"
      :style="{ left: leadDrag.ghostX + 'px', top: leadDrag.ghostY + 'px' }"
      data-md-row-drag-ghost
      :data-md-row-drag-state="!leadDrag.insideEditor ? 'cancel' : (leadDrag.noop ? 'noop' : 'move')"
    >
      <span class="md-row-drag-ghost-icon" data-md-row-drag-ghost-icon>{{ leadDrag.icon }}</span>
      <span class="md-row-drag-ghost-text">
        <span class="md-row-drag-ghost-label" data-md-row-drag-ghost-label>{{ !leadDrag.insideEditor ? '松开取消' : leadDrag.label }}</span>
        <span class="md-row-drag-ghost-sub">{{ !leadDrag.insideEditor ? '已拖出编辑器范围' : (leadDrag.noop ? '原位置 · 松开不移动' : leadDrag.sub) }}</span>
      </span>
    </div>

    <!-- 行右键操作菜单（鼠标右键单行时出现） -->
    <div
      v-if="!readOnly && currentFile && rowBar.visible && rowBlockTag"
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
      <select
        class="md-row-heading md-row-font"
        :value="rowFont.family"
        title="字体"
        aria-label="字体"
        data-md-row-font
        @change="onRowFontChange('family', $event.target.value)"
      >
        <option value="">字体</option>
        <option v-for="f in BOARD_FONT_FAMILIES" :key="f.id" :value="f.id">{{ f.label }}</option>
      </select>
      <select
        class="md-row-heading md-row-font"
        :value="rowFont.size"
        title="字号"
        aria-label="字号"
        data-md-row-fontsize
        @change="onRowFontChange('size', $event.target.value)"
      >
        <option value="">字号</option>
        <option v-for="s in LEAD_FONT_SIZES" :key="s" :value="String(s)">{{ s }}</option>
      </select>
      <label
        class="md-row-btn md-tool-color"
        title="字体颜色"
        :style="{ color: rowFont.color || '' }"
      >A<input type="color" data-md-row-fontcolor :value="docColorInputValue(rowFont.color || '#1e293b', '#1e293b')" @input="onRowFontChange('color', $event.target.value)" /></label>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn" title="无序列表" data-md-row-action="list-ul" @click="rowAction('list-ul')">•≡</button>
      <button type="button" class="md-row-btn" title="有序列表" data-md-row-action="list-ol" @click="rowAction('list-ol')">1≡</button>
      <button type="button" class="md-row-btn" title="勾选（任务列表）" data-md-row-action="task" @click="rowAction('task')">☑</button>
      <button type="button" class="md-row-btn" title="引用" data-md-row-action="quote" @click="rowAction('quote')">❝</button>
      <button type="button" class="md-row-btn font-mono" title="代码块" data-md-row-action="code" @click="rowAction('code')">&lt;/&gt;</button>
      <button type="button" class="md-row-btn" title="高亮块" data-md-row-action="highlight" @click="rowAction('highlight')">▰</button>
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

    <!-- 文档表格悬浮工具栏（按画板表格实现） -->
    <div
      v-if="!readOnly && currentFile && tableMenu.visible && docTableModel && tableSel.active"
      class="md-row-bar md-table-bar bt-context-bar"
      :style="{ top: tableMenu.top + 'px', left: tableMenu.left + 'px' }"
      data-md-table-bar
      @pointerdown.stop
      @mousedown.stop
      @contextmenu.prevent
    >
      <select class="bt-fsel" title="字体" data-md-table-font :value="tableSelectedStyleValue('fontFamily', '')" @change="tableApplyStyle('fontFamily', $event.target.value || null)">
        <option value="">字体</option>
        <option v-for="f in BOARD_FONT_FAMILIES" :key="f.id" :value="f.id">{{ f.label }}</option>
      </select>
      <select class="bt-fsize" title="字号" data-md-table-sizefont :value="tableSelectedStyleValue('fontSize', '')" @change="tableApplyStyle('fontSize', Number($event.target.value) || null)">
        <option value="">字号</option>
        <option v-for="s in DOC_TABLE_FONT_SIZES" :key="s" :value="s">{{ s }}</option>
      </select>
      <button type="button" class="board-stb-btn font-bold" :class="tableStyleActive('bold') ? 'is-active' : ''" title="加粗" data-md-table-action="bold" @click="tableToggleStyle('bold')">B</button>
      <button type="button" class="board-stb-btn italic" :class="tableStyleActive('italic') ? 'is-active' : ''" title="斜体" data-md-table-action="italic" @click="tableToggleStyle('italic')">I</button>
      <button type="button" class="board-stb-btn underline" :class="tableStyleActive('underline') ? 'is-active' : ''" title="下划线" data-md-table-action="underline" @click="tableToggleStyle('underline')">U</button>
      <button type="button" class="board-stb-btn line-through" :class="tableStyleActive('strike') ? 'is-active' : ''" title="删除线" data-md-table-action="strike" @click="tableToggleStyle('strike')">S</button>
      <label class="board-tb-color" title="文字颜色"><input type="color" :value="docColorInputValue(tableSelectedStyleValue('color', '#1e293b'), '#1e293b')" data-md-table-color @input="tableApplyStyle('color', $event.target.value, false)" @change="tableInputDone" /></label>
      <label class="board-tb-color" title="单元格背景色"><input type="color" :value="docColorInputValue(tableSelectedStyleValue('bg', '#ffffff'), '#ffffff')" data-md-table-bgcolor @input="tableApplyStyle('bg', $event.target.value, false)" @change="tableInputDone" /></label>
      <select class="bt-fsel bt-align" title="对齐方式" aria-label="对齐方式" data-md-table-align :value="tableSelectedStyleValue('align', 'left')" @change="tableApplyStyle('align', $event.target.value || null)">
        <option value="left">左对齐</option>
        <option value="center">居中</option>
        <option value="right">右对齐</option>
      </select>
      <span class="board-stb-sep"></span>
      <button type="button" class="board-stb-btn !w-auto px-1.5" :disabled="!canTableMerge" title="合并单元格" data-md-table-action="merge" @click="tableMergeCells">合并</button>
      <button type="button" class="board-stb-btn !w-auto px-1.5" :disabled="!canTableSplit" title="拆分单元格" data-md-table-action="split" @click="tableSplitCell">拆分</button>
      <button type="button" class="board-stb-btn !w-auto px-1.5" :class="tableHeaderActive ? 'is-active' : ''" title="首行设置为表头" data-md-table-action="header" @click="tableToggleHeader">表头</button>
      <button type="button" class="board-stb-btn !w-auto px-1.5" title="均分列宽" data-md-table-action="equal" @click="tableEqualizeSelected">均分</button>
      <button type="button" class="board-stb-btn" title="清除选中区域格式" data-md-table-action="clear" @click="tableClearFormat">⌫</button>
      <button type="button" class="board-stb-btn" title="删除选中行" data-md-table-action="row-del" @click="tableDelRow">−行</button>
      <button type="button" class="board-stb-btn" title="删除选中列" data-md-table-action="col-del" @click="tableDelCol">−列</button>
    </div>
    <!-- 文档表格基础工具栏（无选区时：行列增删 + 表头） -->
    <div
      v-else-if="!readOnly && currentFile && tableMenu.visible && docTableModel"
      class="md-row-bar md-table-bar"
      :style="{ top: tableMenu.top + 'px', left: tableMenu.left + 'px' }"
      data-md-table-bar
      @pointerdown.stop
      @mousedown.stop
      @contextmenu.prevent
    >
      <span class="board-stb-label">行:</span>
      <button type="button" class="board-stb-btn" title="减少一行" :disabled="(docTableModel?.rows || 1) <= 1" data-table-rows-dec @click="tableDelRow">−</button>
      <span class="board-stb-count" data-table-rows-value>{{ docTableModel?.rows || 0 }}</span>
      <button type="button" class="board-stb-btn" title="增加一行" data-table-rows-inc @click="tableAddRow">＋</button>
      <span class="board-stb-sep"></span>
      <span class="board-stb-label">列:</span>
      <button type="button" class="board-stb-btn" title="减少一列" :disabled="(docTableModel?.cols || 1) <= 1" data-table-cols-dec @click="tableDelCol">−</button>
      <span class="board-stb-count" data-table-cols-value>{{ docTableModel?.cols || 0 }}</span>
      <button type="button" class="board-stb-btn" title="增加一列" data-table-cols-inc @click="tableAddCol">＋</button>
      <span class="board-stb-sep"></span>
      <button type="button" class="board-stb-btn !w-auto px-1.5" :class="tableHeaderActive ? 'is-active' : ''" title="首行设置为表头" data-md-table-action="header" @click="tableToggleHeader">表头</button>
    </div>

    <!-- 文档表格右键菜单：复制 / 剪切 / 删除整表 -->
    <div
      v-if="!readOnly && currentFile && tableCellMenu.visible"
      class="md-row-bar md-table-ctx"
      :style="{ top: tableCellMenu.top + 'px', left: tableCellMenu.left + 'px' }"
      data-md-table-ctx
      @mousedown.stop
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="复制表格" data-md-table-action="copy" @click="tableAction('copy')">⧉ 复制表格</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="剪切表格" data-md-table-action="cut" @click="tableAction('cut')">✂ 剪切表格</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn !px-2 text-[11px] !text-red-600" title="删除表格" data-md-table-action="delete" @click="tableAction('delete')">🗑 删除表格</button>
    </div>

    <!-- 画板块操作菜单：首次点击画板显示，包含进入画板 / 复制 / 剪切 / 删除 -->
    <div
      v-if="!readOnly && currentFile && boardMenu.visible && boardMenu.board"
      class="md-row-bar md-board-menu"
      :style="{ top: boardMenu.top + 'px', left: boardMenu.left + 'px' }"
      data-md-board-menu
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="进入画板编辑" data-md-board-action="enter" @click="boardMenuAction('enter')">✎ 进入画板</button>
      <button v-if="boardMenu.nodeId" type="button" class="md-row-btn !px-2 text-[11px]" title="删除当前选中的图形" data-md-board-action="delete-node" @click="boardMenuAction('delete-node')">✕ 删除图形</button>
      <span class="md-row-sep"></span>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="复制画板（支持跨文档粘贴）" data-md-board-action="copy" @click="boardMenuAction('copy')">⧉ 复制</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="剪切画板" data-md-board-action="cut" @click="boardMenuAction('cut')">✂ 剪切</button>
      <button type="button" class="md-row-btn !px-2 text-[11px]" title="删除画板" data-md-board-action="delete" @click="boardMenuAction('delete')">🗑 删除</button>
    </div>

    <!-- 图片右键菜单：放大 / 下载 / 裁剪 -->
    <div
      v-if="!readOnly && currentFile && imageMenu.visible"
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
      v-if="!readOnly && imageZoom.open"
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

    <!-- 文本绘图 / Mermaid 放大预览：Ctrl+滚轮缩放、拖拽平移 -->
    <div
      v-if="mermaidZoom.open"
      class="md-modal-mask"
      data-md-mermaid-zoom
      @click.self="closeMermaidZoom"
      @wheel.prevent="onMermaidZoomWheel"
    >
      <div class="md-mermaid-zoom-wrap">
        <div
          class="md-mermaid-zoom-stage"
          data-md-mermaid-zoom-stage
          @pointerdown.prevent="startMermaidPan"
          @pointermove="moveMermaidPan"
          @pointerup="endMermaidPan"
          @pointercancel="endMermaidPan"
        >
          <div
            class="md-mermaid-zoom-content"
            data-md-mermaid-zoom-content
            :style="{ transform: `translate(-50%, -50%) translate(${mermaidZoom.tx}px, ${mermaidZoom.ty}px) scale(${mermaidZoom.scale})` }"
            v-html="mermaidZoom.svg"
          ></div>
        </div>
        <div class="md-zoom-toolbar md-mermaid-zoom-toolbar" data-md-mermaid-zoom-toolbar @click.stop>
          <button type="button" class="md-zoom-btn" title="放大" data-md-mermaid-zoom-action="zoom-in" @click="zoomMermaid(1.2)">＋</button>
          <button type="button" class="md-zoom-btn" title="缩小" data-md-mermaid-zoom-action="zoom-out" @click="zoomMermaid(1 / 1.2)">－</button>
          <span class="md-zoom-scale" data-md-mermaid-zoom-scale>{{ Math.round(mermaidZoom.scale * 100) }}%</span>
          <button type="button" class="md-zoom-btn" title="重置视图" data-md-mermaid-zoom-action="reset" @click="resetMermaidZoom">⟲</button>
          <button type="button" class="md-zoom-btn" title="编辑源码" data-md-mermaid-zoom-action="edit" @click="editMermaidFromZoom">✎ 源码</button>
          <button type="button" class="md-zoom-btn" title="关闭预览" data-md-mermaid-zoom-action="close" @click="closeMermaidZoom">✕</button>
        </div>
      </div>
    </div>

    <!-- 文本绘图源码编辑弹窗 -->
    <div
      v-if="mermaidEdit.open"
      class="md-modal-mask"
      data-md-mermaid-source-modal
      @click.self="closeMermaidEdit"
    >
      <div class="md-mermaid-source-dialog" data-md-mermaid-source-dialog>
        <div class="flex items-center justify-between mb-2">
          <span class="text-sm font-semibold text-gray-800">编辑文本绘图源码（Mermaid）</span>
          <button type="button" class="w-6 h-6 rounded text-gray-400 hover:text-gray-700" title="关闭" @click="closeMermaidEdit">✕</button>
        </div>
        <textarea
          v-model="mermaidEdit.source"
          class="md-mermaid-source-input"
          data-md-mermaid-source-input
          spellcheck="false"
          placeholder="sequenceDiagram&#10;  participant A&#10;  participant B&#10;  A->>B: 消息"
        ></textarea>
        <div class="mt-2 flex items-center justify-between gap-2">
          <span class="text-[11px] text-gray-400">支持 sequenceDiagram 时序图与 flowchart / graph 流程图；渲染失败时回退显示源码</span>
          <div class="flex gap-2 shrink-0">
            <button type="button" class="px-3 py-1 text-xs rounded border border-gray-300 text-gray-600 hover:bg-gray-50" data-md-mermaid-source-cancel @click="closeMermaidEdit">取消</button>
            <button type="button" class="px-3 py-1 text-xs rounded bg-primary-600 text-white hover:bg-primary-700" data-md-mermaid-source-apply @click="applyMermaidEdit">应用</button>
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
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUiStore } from '../../stores/ui'
import markdownApi from '../../api/markdownTool'
import { escapeHtml, extractPastedTitleAndBody, htmlToMarkdown, normalizeImportedMarkdown, renderMarkdown, searchFiles } from '../../utils/markdownTool'
// 导入 / 导出 / 画板编辑器体积较大且并非首屏必需：全部按需加载，避免拖慢手机端进入文档页
let docxModulePromise = null
function loadDocxModule() {
  if (!docxModulePromise) docxModulePromise = import('../../utils/docx')
  return docxModulePromise
}
let pdfModulePromise = null
function loadPdfModule() {
  if (!pdfModulePromise) pdfModulePromise = import('../../utils/pdfExport')
  return pdfModulePromise
}
let exportDirModulePromise = null
function loadExportDirModule() {
  if (!exportDirModulePromise) exportDirModulePromise = import('../../utils/exportDirectory')
  return exportDirModulePromise
}
import { parseBoard, serializeBoard, boardSvg, layoutBoard, createBoard, normalizeTable, defaultTable, tableInsertRow, tableInsertCol, tableEqualizeCols, docTableToMarkdown, BOARD_FONT_FAMILIES, edgeGeometry } from '../../utils/board'
import { renderMermaidSvg } from '../../utils/mermaidLite'
import { buildRemainingLayout, computeDropSlot, finalOrderForDrop, moveBlocksInEditor, resolveDragBlocks } from '../../utils/mdBlockDrag'
const BoardEditor = defineAsyncComponent(() => import('../../components/common/BoardEditor.vue'))
import FloatingMenu from '../../components/common/FloatingMenu.vue'

const router = useRouter()
const route = useRoute()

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

// ---------- 只读模式：手机访问默认只读；只读下禁止一切文档内操作、隐藏全部浮窗/菜单、不出现光标 ----------
const readOnly = ref(isMobile.value || (typeof window !== 'undefined' && window.innerWidth <= 900))
let lastEditorTap = null
let touchMenuOpenedAt = 0
function isTouchLikePointer(event) {
  return !!event && (event.pointerType === 'touch' || event.pointerType === 'pen')
}
function closeDocFloatingUi() {
  hideRowBar()
  hideRowPlusMenu()
  hideImageMenu()
  hideTableMenu()
  tableCellMenu.visible = false
  tableCellMenu.wrap = null
  hideBoardMenu()
  hideLeadMenu()
  hideRowInsertMenu()
  clearSelectedBoard()
  clearSelectedImage()
  clearInlineBoardSelection()
  if (leadDrag.active) endLeadDragCleanup()
  importMenuOpen.value = false
  exportMenuOpen.value = false
  treeImportMenuOpen.value = false
  dirExportOpen.value = ''
  if (imageZoom.open) closeImageZoom()
  if (crop.open) closeCrop()
  if (mermaidZoom.open) closeMermaidZoom()
  try { window.getSelection()?.removeAllRanges?.() } catch (_) {}
}
function setReadOnly(next) {
  const val = !!next
  if (readOnly.value === val) return
  if (val && docTableCellEdit.active) commitDocCellEdit()
  readOnly.value = val
  lastEditorTap = null
  if (val) {
    closeDocFloatingUi()
    if (dirty.value) saveNow()
    try { document.activeElement?.blur?.() } catch (_) {}
  } else {
    nextTick(() => { editorRef.value?.focus?.({ preventScroll: true }) })
  }
}
function toggleReadOnly() {
  setReadOnly(!readOnly.value)
}
/** 手机非只读模式：双击（双击屏幕）在光标/手指位置弹出文档操作菜单栏 */
function openTouchEditorMenuAt(target, x, y) {
  const ed = editorRef.value
  if (!ed || !target || readOnly.value) return
  if (target.closest?.('.md-board, .md-doc-table, .md-mermaid')) return
  try {
    if (typeof document.caretRangeFromPoint === 'function') {
      const cr = document.caretRangeFromPoint(x, y)
      if (cr && ed.contains(cr.startContainer)) {
        const sel = window.getSelection()
        if (sel) {
          sel.removeAllRanges()
          sel.addRange(cr)
        }
        ed.focus({ preventScroll: true })
      }
    }
  } catch (_) { /* 忽略坐标定位异常 */ }
  touchMenuOpenedAt = Date.now()
  onEditorContextMenu({ target, clientX: x, clientY: y, preventDefault() {} })
  if (imageMenu.visible) {
    imageMenu.left = Math.max(8, Math.min(x - 40, window.innerWidth - 190))
    imageMenu.top = Math.max(8, Math.min(y - 48, window.innerHeight - 52))
    return
  }
  if (rowBar.visible) {
    const barW = Math.min(420, Math.max(200, window.innerWidth - 16))
    rowBar.left = Math.max(8, Math.min(x - 40, window.innerWidth - barW - 8))
    rowBar.top = Math.max(8, Math.min(y - 60, window.innerHeight - 150))
  }
}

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
const titleRef = ref(null)
const editorRef = ref(null)
const outline = ref([])
const activeOutlineId = ref('')
const blockValue = ref('p')

// 行右键操作菜单 / 图片右键菜单 / 图片放大与裁剪
const rowBar = reactive({ visible: false, top: 0, left: 0 })
const rowPlus = reactive({ visible: false, top: 0, left: 0, block: null })
const rowInsertMenu = reactive({ visible: false, top: 0, left: 0, block: null, pickerLeft: false })
/** 行首悬浮块类型图标（text: 文本/标题 → 文本操作栏；block: 画板/图片/表格/文本绘图 → 块操作栏） */
const leadIcon = reactive({ mode: 'insert', kind: 'text', text: 'T', title: '' })
/** 行首操作栏：text 文本样式栏 / heading 标题栏 / table 表格栏 / block 块操作栏 */
const leadMenu = reactive({
  visible: false, mode: 'text', top: 0, left: 0, block: null, kindLabel: '',
  fontSize: '14', fontFamily: '', fontColor: '', heading: 'h1', align: '',
  bold: false, italic: false, underline: false, strike: false, tableHeader: false,
})
/** 顶部工具栏 / 行右键菜单的字体、字号、字体颜色状态（与块上 data-md-font-* 同步） */
const docToolFont = reactive({ family: '', size: '', color: '' })
const rowFont = reactive({ family: '', size: '', color: '' })
const FONT_FIELD_ATTRS = {
  family: 'data-md-font-family',
  size: 'data-md-font-size',
  color: 'data-md-font-color',
}
/** 把块上的字体属性同步为可在编辑器实时看到的内联样式（此前只写 data 属性不生效） */
function applyBlockFontStyle(block) {
  if (!block?.style) return
  const family = block.getAttribute('data-md-font-family') || ''
  const size = block.getAttribute('data-md-font-size') || ''
  const color = block.getAttribute('data-md-font-color') || ''
  block.style.fontFamily = family ? `'${family}'` : ''
  block.style.fontSize = size ? `${Math.max(10, Math.min(72, Number(size) || 14))}px` : ''
  block.style.color = color || ''
}
function readBlockFontState(block) {
  return {
    family: block?.getAttribute?.('data-md-font-family') || '',
    size: block?.getAttribute?.('data-md-font-size') || '',
    color: block?.getAttribute?.('data-md-font-color') || '',
  }
}
function setBlockFontField(block, field, value) {
  const attr = FONT_FIELD_ATTRS[field]
  if (!block || !attr) return
  const text = String(value ?? '').trim()
  if (!text) block.removeAttribute(attr)
  else if (field === 'size') block.setAttribute(attr, String(Math.max(10, Math.min(72, Number(text) || 14))))
  else block.setAttribute(attr, text)
  applyBlockFontStyle(block)
}
function applyFocusedBlockFont(block, field, value) {
  setBlockFontField(block, field, value)
  handleEditorInput()
}
/** 当前光标/选区所在的顶层块（工具栏字体控件作用对象） */
function currentFontTargetBlocks() {
  const ed = editorRef.value
  if (!ed) return []
  const out = []
  const sel = window.getSelection()
  if (sel && sel.rangeCount) {
    const range = sel.getRangeAt(0)
    if (ed.contains(range.startContainer) || ed.contains(range.endContainer)) {
      if (!range.collapsed) {
        ed.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div').forEach((el) => {
          if (el.closest('.md-doc-table, .md-board, .md-mermaid')) return
          try {
            if (range.intersectsNode(el)) {
              const top = topLevelBlockOf(ed, el) || el
              if (!out.includes(top) && ed.contains(top)) out.push(top)
            }
          } catch (_) { /* 忽略节点相交异常 */ }
        })
      }
      if (!out.length) {
        let node = range.startContainer
        if (node.nodeType === 3) node = node.parentElement
        const block = node?.closest?.('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre')
        const top = block ? topLevelBlockOf(ed, block) || block : null
        if (top && ed.contains(top)) out.push(top)
      }
    }
  }
  return out
}
/** 顶部工具栏：字体 / 字号 / 字体颜色 */
function applyDocToolFont(field, value) {
  const blocks = currentFontTargetBlocks()
  if (!blocks.length) {
    flashNotice('请先在正文中定位光标', true)
    return
  }
  blocks.forEach((b) => setBlockFontField(b, field, value))
  const st = readBlockFontState(blocks[0])
  docToolFont.family = st.family
  docToolFont.size = st.size
  docToolFont.color = st.color
  handleEditorInput()
  if (field === 'family') flashNotice(value ? '字体已更新' : '已恢复默认字体')
  else if (field === 'size') flashNotice(value ? `字号已设为 ${value}` : '已恢复默认字号')
  else flashNotice('字体颜色已更新')
}
/** 行右键菜单：字体 / 字号 / 字体颜色（有选区作用到选区覆盖块，无选区作用于当前行） */
function onRowFontChange(field, value) {
  const ed = editorRef.value
  if (!ed) return
  let blocks = []
  if (rowMode.value === 'selection' && rowSelection) {
    ed.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div').forEach((el) => {
      if (el.closest('.md-doc-table, .md-board, .md-mermaid')) return
      try {
        if (rowSelection.intersectsNode(el)) {
          const top = topLevelBlockOf(ed, el) || el
          if (!blocks.includes(top) && ed.contains(top)) blocks.push(top)
        }
      } catch (_) { /* 忽略节点相交异常 */ }
    })
  }
  if (!blocks.length && rowBlock.value && ed.contains(rowBlock.value)) blocks = [rowBlock.value]
  if (!blocks.length) return
  blocks.forEach((b) => setBlockFontField(b, field, value))
  const st = readBlockFontState(rowBlock.value && ed.contains(rowBlock.value) ? rowBlock.value : blocks[0])
  rowFont.family = st.family
  rowFont.size = st.size
  rowFont.color = st.color
  handleEditorInput()
  flashNotice(field === 'family' ? '字体已更新' : field === 'size' ? '字号已更新' : '字体颜色已更新')
}
/** 行首长按拖拽：active 拖拽中，blocks 被拖顶层块，lineTop/lineLeft/lineWidth 落位指示线；ghostX/Y 半透明预览浮层 */
const leadDrag = reactive({
  active: false,
  block: null,
  blocks: [],
  lineTop: 0,
  lineLeft: 0,
  lineWidth: 0,
  dropTarget: null,
  dropAfter: false,
  slotIndex: 0,
  insideEditor: true,
  noop: false,
  ghostX: 0,
  ghostY: 0,
  label: '',
  sub: '',
  icon: '¶',
  scrollDir: 0,
  lastClientX: 0,
  lastClientY: 0,
})
let leadDragScrollRaf = 0
let leadDragScrollHost = null
let leadDragBodyPrevStyle = null
let leadDragTimer = null
let leadPointerDown = null
const LEAD_FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32]
const tablePicker = reactive({ open: false, rows: 3, cols: 3 })
let tablePickerCloseTimer = null
let rowPlusHideTimer = null
/** 【基础】单行横向快捷栏 */
const INSERT_BASIC_ITEMS = [
  { kind: 'text', label: '文字', title: '文字', paths: ['M5 6h14', 'M12 6v12', 'M9 19h6'] },
  { kind: 'h1', label: '标题1', title: '一级标题', glyph: 'H1' },
  { kind: 'h2', label: '标题2', title: '二级标题', glyph: 'H2' },
  { kind: 'h3', label: '标题3', title: '三级标题', glyph: 'H3' },
  { kind: 'h4', label: '标题4', title: '四级标题', glyph: 'H4' },
  { kind: 'h5', label: '标题5', title: '五级标题', glyph: 'H5' },
  { kind: 'h6', label: '标题6', title: '六级标题', glyph: 'H6' },
  { kind: 'ol', label: '有序', title: '有序列表', paths: ['M4 7h1v3', 'M4 14h1.5L4 17h1.5', 'M10 7h10', 'M10 12h10', 'M10 17h10'] },
  { kind: 'ul', label: '无序', title: '无序列表', paths: ['M4 7h.01', 'M4 12h.01', 'M4 17h.01', 'M9 7h11', 'M9 12h11', 'M9 17h11'] },
  { kind: 'task', label: '待办', title: '待办列表', paths: ['M5 5h14v14H5z', 'M8.5 12l2.5 2.5 4.5-5'] },
  { kind: 'quote', label: '引用', title: '引用', paths: ['M6 10c0-2 2-4 4-4', 'M6 10v3h4v-3', 'M14 10c0-2 2-4 4-4', 'M14 10v3h4v-3'] },
  { kind: 'link', label: '链接', title: '链接', paths: ['M10 14a4 4 0 0 0 5.66 0l2.83-2.83a4 4 0 0 0-5.66-5.66L11 7', 'M14 10a4 4 0 0 0-5.66 0L5.51 12.83a4 4 0 0 0 5.66 5.66L13 17'] },
  { kind: 'code', label: '代码块', title: '代码块', paths: ['M8 9l-4 3 4 3', 'M16 9l4 3-4 3', 'M13 6l-2 12'] },
  { kind: 'highlight', label: '高亮块', title: '高亮块', paths: ['M4 20h16', 'M9 16l8-8-3-3-8 8v3z'] },
]
/** 【通用】垂直列表（带次级面板的条目显示右箭头） */
const INSERT_COMMON_ITEMS = [
  { kind: 'table', label: '表格', title: '表格', submenu: true, paths: ['M4 5h16v14H4z', 'M4 10h16', 'M4 15h16', 'M10 5v14', 'M16 5v14'] },
  { kind: 'image', label: '图片', title: '图片', submenu: false, paths: ['M4 5h16v14H4z', 'M8 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3', 'M4 17l5-5 4 4 3-3 4 4'] },
  { kind: 'board', label: '画板', title: '画板', submenu: false, paths: ['M4 8h6v8H4z', 'M14 4h6v6h-6z', 'M14 14h6v6h-6z', 'M10 12h2', 'M12 12V7h2', 'M12 12v5h2'] },
]
/** 插入菜单平铺项：基础模块一次性平铺展示（不做横向滚动 / 折叠 / 更多收纳） */
const INSERT_CHART_ITEMS = [
  ...INSERT_COMMON_ITEMS,
  { kind: 'draw', label: '文本绘图', title: '文本绘图（Mermaid 流程图 / 时序图）', submenu: false, paths: ['M4 5h7v5H4z', 'M13 14h7v5h-7z', 'M11 7.5h2V16.5h-2', 'M7.5 10v4h3.5'] },
]
const INSERT_MENU_ITEMS = [...INSERT_BASIC_ITEMS, ...INSERT_CHART_ITEMS]
const DEFAULT_DRAW_SOURCE = 'flowchart TD\n  A[开始] --> B[处理]\n  B --> C[结束]'
const INSERT_PICKER_CELLS = Array.from({ length: 100 }, (_, i) => ({ r: Math.floor(i / 10) + 1, c: (i % 10) + 1 }))
/** 画板编辑弹窗：board 为编辑中的初始数据，target 为文档内被编辑的画板块（新建时为空） */
const boardEditor = reactive({ open: false, board: null, target: null, anchorAfter: null })
/** 文档内画板块选中态与操作菜单（首次点击画板仅选中，不直接进入画板） */
const selectedBoard = shallowRef(null)
const boardMenu = reactive({ visible: false, top: 0, left: 0, board: null, nodeId: '' })
const BOARD_CLIPBOARD_PREFIX = 'AICAST_BOARD_CLIPBOARD:'
let boardClipboard = null
let boardClipboardArmed = false
let savedEditorRange = null
let boardEditorScrollSnap = null
const rowBlock = ref(null)
const rowBlockTag = ref('')
const rowMode = ref('line')
const rowFeedback = ref('')
let rowSelection = null
const imageMenu = reactive({ visible: false, top: 0, left: 0, img: null })
/** 文档表格（与画板表格同款模型）：悬浮工具栏 + 单元格选区 */
const tableMenu = reactive({ visible: false, top: 0, left: 0, wrap: null })
const tableSel = reactive({ active: false, mode: '', anchorR: -1, anchorC: -1, focusR: -1, focusC: -1, multi: [] })
const docTableModel = ref(null)
const docTableCellEdit = reactive({ active: false, wrap: null, r: -1, c: -1, seed: null })
const docTableResize = reactive({ active: false, wrap: null, axis: '', boundary: 0, startX: 0, startY: 0, orig: [], moved: false, wrapWidth: 1, shellHeight: 1, minRatio: 0.05 })
const docTableDrag = reactive({ active: false, wrap: null })
let docTableResizeObserver = null
let docTableIdSeq = 0
const tableCellMenu = reactive({ visible: false, top: 0, left: 0, wrap: null })
const DOC_TABLE_ROW_H = 32
const DOC_TABLE_FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32]
const imageZoom = reactive({ open: false, src: '', alt: '', targetImg: null, scale: 1, rotate: 0 })
const selectedImage = ref(null)
const crop = reactive({ open: false, src: '', alt: '', targetImg: null, applying: false })
/** 文本绘图（Mermaid）：放大预览（Ctrl+滚轮缩放 / 拖拽平移）与源码编辑 */
const mermaidZoom = reactive({ open: false, block: null, svg: '', scale: 1, tx: 0, ty: 0, panning: false, startX: 0, startY: 0, origTx: 0, origTy: 0 })
const mermaidEdit = reactive({ open: false, block: null, source: '' })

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
  // 目录与文档按同一 sortOrder 序列混排，目录不再强制置顶
  const sortGroup = (list) => [...list].sort((a, b) => {
    const ao = Number(a.sortOrder) || 0
    const bo = Number(b.sortOrder) || 0
    if (ao !== bo) return ao - bo
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
    return String(a.id).localeCompare(String(b.id))
  })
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
    if (!(await applyRouteQueryFromLocation())) {
      if (!currentFile.value && files.value.length) {
        // 刷新后仍停留在上次打开的文档
        let lastId = ''
        try { lastId = localStorage.getItem('aicast:markdown-active-file') || '' } catch (_) {}
        const target = files.value.find((f) => String(f.id) === String(lastId)) || files.value[0]
        await openFile(target.id)
      }
    }
  } catch (err) {
    flashNotice('加载失败：' + err.message, true)
  }
}

/** 全局搜索跳转：按 query.file 打开文档，query.board 直接进入对应画板编辑 */
async function applyRouteQueryFromLocation() {
  const fileId = route.query.file != null ? String(route.query.file) : ''
  const boardQ = route.query.board != null ? String(route.query.board) : ''
  if (!fileId) return false
  const exists = files.value.some((f) => String(f.id) === fileId)
  if (!exists) return false
  if (String(activeId.value) !== fileId) {
    await openFile(fileId)
    if (String(activeId.value) !== fileId) return false
  } else {
    await nextTick()
  }
  if (boardQ !== '') {
    await nextTick()
    // 文档正文渲染可能跨多个微任务/帧：轮询等待画板块挂载后再进入编辑
    let boards = []
    for (let i = 0; i < 20; i++) {
      boards = editorRef.value ? [...editorRef.value.querySelectorAll('.md-board')] : []
      if (boards.length) break
      await new Promise((r) => setTimeout(r, 60))
    }
    const idx = Math.max(0, Math.min(Math.max(0, boards.length - 1), Number(boardQ) || 0))
    const el = boards[idx]
    if (el) openBoardEditor(el)
    try {
      const q = { ...route.query }
      delete q.board
      router.replace({ path: route.path, query: q })
    } catch (_) {}
  }
  return true
}

watch(
  () => [route.query.file, route.query.board],
  () => {
    if (route.path === '/markdown-tool' && route.query.file != null) applyRouteQueryFromLocation()
  },
)

// ---------- 文档加载 / 自动保存 ----------
function loadFile(file) {
  activeId.value = file.id
  try { localStorage.setItem('aicast:markdown-active-file', String(file.id)) } catch (_) {}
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
  hideRowPlusMenu()
  hideImageMenu()
  clearSelectedBoard()
  nextTick(() => renderEditor())
}

let openFileSeq = 0
async function openFile(id) {
  if (String(id) === String(activeId.value)) return
  const seq = ++openFileSeq
  await flushPendingSave()
  if (seq !== openFileSeq) return
  let file = files.value.find((f) => String(f.id) === String(id))
  if (!file) return
  if (typeof file.content === 'undefined') {
    try {
      const data = await markdownApi.getFile(id)
      if (seq !== openFileSeq) return
      const loaded = data?.file
      if (!loaded) throw new Error('文件不存在')
      const idx = files.value.findIndex((f) => String(f.id) === String(id))
      if (idx !== -1) {
        files.value.splice(idx, 1, { ...files.value[idx], ...loaded, content: loaded.content || '' })
      }
      file = loaded
    } catch (err) {
      if (seq === openFileSeq) flashNotice('打开文档失败：' + err.message, true)
      return
    }
  }
  if (seq !== openFileSeq) return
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
  const hasBlock = !!ed.querySelector('ul,ol,li,blockquote,h1,h2,h3,h4,h5,h6,img,hr,table,pre,.md-board,.md-doc-table,.md-mermaid,.md-mermaid')
  const empty = !ed.textContent.trim() && !hasBlock
  ed.classList.toggle('is-empty', empty)
}

/** 画板 / 文档表格是不可编辑块：保证其前后都有可编辑段落，避免文档仅有不可编辑块时无法再输入内容 */
function ensureEditableAroundBoards(ed) {
  if (!ed) return
  const blankP = () => {
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    return p
  }
  const isAtomic = (el) => !!(el?.classList?.contains('md-board') || el?.classList?.contains('md-doc-table') || el?.classList?.contains('md-mermaid'))
  // 不可编辑块位于最前：前面补空段落
  const first = ed.firstElementChild
  if (isAtomic(first)) ed.insertBefore(blankP(), first)
  // 不可编辑块位于最后：后面补空段落
  const last = ed.lastElementChild
  if (isAtomic(last)) ed.appendChild(blankP())
  // 编辑器完全为空：补一个空段落
  if (!ed.firstElementChild) ed.appendChild(blankP())
}

function renderEditor() {
  const ed = editorRef.value
  if (!ed) return
  syncTitleDom()
  ed.innerHTML = renderMarkdown(draftContent.value) || '<p><br></p>'
  ensureEditableAroundBoards(ed)
  hydrateDocTables(ed)
  syncDocTableWidths(ed)
  ensureBlockIds(ed)
  upgradeInlineBoards(ed)
  clearSelectedImage()
  leadIcon.mode = 'insert'
  leadIcon.kind = 'text'
  leadIcon.text = '＋'
  leadIcon.title = '在下方插入内容'
  hideLeadMenu()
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
    docTableCellEdit.active = false
    docTableCellEdit.wrap = null
    hideTableMenu()
    hydrateDocTables(ed)
    syncDocTableWidths(ed)
    ensureBlockIds(ed)
    upgradeInlineBoards(ed)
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

function syncTitleDom() {
  const el = titleRef.value
  if (!el) return
  const text = draftTitle.value || ''
  if ((el.textContent || '') !== text) el.textContent = text
}

function onTitleInput() {
  if (readOnly.value) return
  const el = titleRef.value
  if (!el) return
  const text = (el.textContent || '').replace(/\n+/g, '')
  if (text !== (el.textContent || '')) el.textContent = text
  draftTitle.value = text
  refreshOutline()
  markChanged()
}

function onTitlePaste(event) {
  if (readOnly.value) {
    event?.preventDefault?.()
    return
  }
  const raw = String(event.clipboardData?.getData('text/plain') || '')
  const ed = editorRef.value
  // Ctrl+A 全选（标题+正文）后在标题/编辑器上粘贴：按整篇文档替换，识别标题行并把其余内容写入正文
  if (ed && raw && isWholeDocumentSelection()) {
    replaceDocumentFromPastedText(raw, event)
    return
  }
  event.preventDefault()
  const text = raw.replace(/\s*\n+\s*/g, ' ')
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return
  const range = sel.getRangeAt(0)
  range.deleteContents()
  const node = document.createTextNode(text)
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
  onTitleInput()
}

function refreshOutline() {
  const ed = editorRef.value
  if (!ed) {
    outline.value = []
    return
  }
  const items = [{
    id: 'md-doc-title',
    level: 0,
    text: (draftTitle.value || '').trim() || '无标题文档',
    isTitle: true,
  }]
  const els = Array.from(ed.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  els.forEach((el, i) => { el.id = `md-heading-${i}` })
  items.push(...els.map((el, i) => ({
    id: `md-heading-${i}`,
    level: Number(el.tagName.slice(1)),
    text: (el.textContent || '').trim() || '无标题',
  })))
  outline.value = items
}

function jumpToHeading(item) {
  if (item.id === 'md-doc-title') {
    const titleEl = titleRef.value
    titleEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    titleEl?.focus?.()
    activeOutlineId.value = item.id
    if (isMobile.value) outlineCollapsed.value = true
    return
  }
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
    const st = readBlockFontState(block)
    docToolFont.family = st.family
    docToolFont.size = st.size
    docToolFont.color = st.color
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
  return !!node.querySelector?.('img,hr,table,pre,.md-doc-table,.md-board,.md-mermaid')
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

/* ---------- 文档表格：按画板表格同款模型与交互实现（data-doc-table 保存表格模型） ---------- */
function clampDocInt(value, min, max, fallback) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}
function docColorInputValue(color, fallback) {
  const c = String(color || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c
  if (/^#[0-9a-fA-F]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
  return fallback
}
function docTableGridStyle(t) {
  return {
    gridTemplateColumns: t.colWidths.map((r) => `${(r * 100).toFixed(3)}%`).join(' '),
    gridTemplateRows: t.rowHeights.map((r) => `${(r * 100).toFixed(3)}%`).join(' '),
  }
}
function docTableRenderCells(t) {
  const covered = new Set()
  for (const m of t.merges || []) {
    for (let r = m.r; r < m.r + m.rs; r++) {
      for (let c = m.c; c < m.c + m.cs; c++) {
        if (r !== m.r || c !== m.c) covered.add(`${r}-${c}`)
      }
    }
  }
  const cells = []
  for (let r = 0; r < t.rows; r++) {
    for (let c = 0; c < t.cols; c++) {
      if (covered.has(`${r}-${c}`)) continue
      const m = (t.merges || []).find((x) => x.r === r && x.c === c)
      cells.push({
        r,
        c,
        rs: m ? m.rs : 1,
        cs: m ? m.cs : 1,
        text: t.cells[r]?.[c] ?? '',
        header: t.header === true && r === 0,
      })
    }
  }
  return cells
}
function docTableCellCss(t, cell) {
  const cs = t.cellStyles?.[`${cell.r}-${cell.c}`] || {}
  return {
    borderColor: 'var(--line-strong)',
    color: cs.color || 'var(--text)',
    gridRow: `${cell.r + 1} / span ${cell.rs}`,
    gridColumn: `${cell.c + 1} / span ${cell.cs}`,
    background: cs.bg || undefined,
    fontFamily: cs.fontFamily ? `'${cs.fontFamily}', 'PingFang SC', sans-serif` : undefined,
    fontSize: cs.fontSize ? `${cs.fontSize}px` : undefined,
    fontWeight: cs.bold ? 700 : undefined,
    fontStyle: cs.italic ? 'italic' : undefined,
    textDecoration: `${cs.underline ? 'underline' : ''} ${cs.strike ? 'line-through' : ''}`.trim() || undefined,
    justifyContent: cs.align === 'center' ? 'center' : cs.align === 'right' ? 'flex-end' : 'flex-start',
  }
}
function docTableColBoundary(t, index) {
  let acc = 0
  for (let i = 0; i < index; i++) acc += t.colWidths[i] || 0
  return `${(Math.min(1, Math.max(0, acc)) * 100).toFixed(3)}%`
}
function docTableRowBoundary(t, index) {
  let acc = 0
  for (let i = 0; i < index; i++) acc += t.rowHeights[i] || 0
  return `${(Math.min(1, Math.max(0, acc)) * 100).toFixed(3)}%`
}
function docTableColHandles(t) {
  let acc = 0
  const out = []
  for (let i = 0; i < t.cols; i++) {
    acc += t.colWidths[i]
    out.push({ index: i + 1, ratio: Math.min(1, acc), edge: i === t.cols - 1 })
  }
  return out
}
function docTableRowHandles(t) {
  let acc = 0
  const out = []
  for (let i = 0; i < t.rows; i++) {
    acc += t.rowHeights[i]
    out.push({ index: i + 1, ratio: Math.min(1, acc), edge: i === t.rows - 1 })
  }
  return out
}
function styleObjToAttr(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}:${String(v).replace(/"/g, '&quot;')}`)
    .join(';')
}
function readDocTableModel(wrap) {
  if (!wrap) return defaultTable()
  let raw = null
  try { raw = JSON.parse(wrap.getAttribute('data-doc-table') || 'null') } catch (_) { raw = null }
  if (!raw || typeof raw !== 'object') return defaultTable()
  return normalizeTable(raw)
}
function renderDocTableDom(wrap, model) {
  if (!wrap) return null
  const t = normalizeTable(model)
  wrap.setAttribute('data-doc-table', JSON.stringify(t))
  if (!wrap.getAttribute('data-doc-id')) wrap.setAttribute('data-doc-id', `dt-${++docTableIdSeq}`)
  const width = Math.round(wrap.clientWidth || 0)
  const height = t.rows * DOC_TABLE_ROW_H
  wrap.style.setProperty('--tbl-w', (width > 0 ? width : 640) + 'px')
  wrap.style.setProperty('--tbl-h', height + 'px')
  const active = tableMenu.wrap === wrap
  const gridStyle = docTableGridStyle(t)
  const cellsHtml = docTableRenderCells(t).map((cell) => {
    const selected = active && tableSel.active && docTableCoordInSelection(cell.r, cell.c, cell.rs, cell.cs)
    const editing = docTableCellEdit.active && docTableCellEdit.wrap === wrap && docTableCellEdit.r === cell.r && docTableCellEdit.c === cell.c
    const cls = ['board-table-cell']
    if (cell.header) cls.push('is-header')
    if (cell.r % 2 === 1) cls.push('is-row-odd')
    if (selected) cls.push('is-cell-selected')
    if (editing) cls.push('is-editing')
    return `<div class="${cls.join(' ')}" style="${styleObjToAttr(docTableCellCss(t, cell))}" data-doc-cell="${cell.r}-${cell.c}" data-doc-rs="${cell.rs}" data-doc-cs="${cell.cs}"><span class="truncate">${escapeHtml(cell.text)}</span></div>`
  }).join('')
  const colHot = Array.from({ length: t.cols }, (_, c) => {
    const on = active && tableSel.active && tableSel.mode === 'col' && isDocColSelected(c)
    return `<span class="bt-col-hot${on ? ' is-active' : ''}" data-doc-col-hot="${c}" title="点击选中整列"></span>`
  }).join('')
  const rowHot = Array.from({ length: t.rows }, (_, r) => {
    const on = active && tableSel.active && tableSel.mode === 'row' && isDocRowSelected(r)
    return `<span class="bt-row-hot${on ? ' is-active' : ''}" data-doc-row-hot="${r}" title="点击选中整行"></span>`
  }).join('')
  const colRes = docTableColHandles(t).map((h) => `<span class="table-col-resizer${h.edge ? ' is-edge' : ''}" style="left:${(h.ratio * 100).toFixed(3)}%" data-doc-col-resizer="${h.index}" title="拖动调整列宽"></span>`).join('')
  const rowRes = docTableRowHandles(t).map((h) => `<span class="table-row-resizer${h.edge ? ' is-edge' : ''}" style="top:${(h.ratio * 100).toFixed(3)}%" data-doc-row-resizer="${h.index}" title="拖动调整行高"></span>`).join('')
  const insCol = Array.from({ length: t.cols + 1 }, (_, idx) => `<button type="button" class="bt-insert bt-insert-col" style="left:${docTableColBoundary(t, idx)}" data-doc-insert-col="${idx}" data-tip="插入列"><span class="bt-guide bt-guide-v" aria-hidden="true"></span>＋</button>`).join('')
  const insRow = Array.from({ length: t.rows + 1 }, (_, idx) => `<button type="button" class="bt-insert bt-insert-row" style="top:${docTableRowBoundary(t, idx)}" data-doc-insert-row="${idx}" data-tip="插入行"><span class="bt-guide bt-guide-h" aria-hidden="true"></span>＋</button>`).join('')
  wrap.innerHTML = `<div class="md-doc-table-stage" style="height:${height}px">`
    + '<div class="board-table-shell md-doc-table-shell">'
    + `<div class="bt-col-hotzones" style="grid-template-columns:${gridStyle.gridTemplateColumns}">${colHot}</div>`
    + `<div class="bt-row-hotzones" style="grid-template-rows:${gridStyle.gridTemplateRows}">${rowHot}</div>`
    + `<div class="board-table-grid" style="grid-template-columns:${gridStyle.gridTemplateColumns};grid-template-rows:${gridStyle.gridTemplateRows}">${cellsHtml}</div>`
    + colRes + rowRes
    + '</div>'
    + insCol + insRow
    + '</div>'
  if (active) docTableModel.value = t
  if (docTableCellEdit.active && docTableCellEdit.wrap === wrap) {
    const live = wrap.querySelector(`[data-doc-cell="${docTableCellEdit.r}-${docTableCellEdit.c}"]`)
    if (live) mountDocCellEditor(live, docTableCellEdit.r, docTableCellEdit.c)
  }
  return t
}
function writeDocTableModel(wrap, model, opts = {}) {
  const t = renderDocTableDom(wrap, model)
  if (tableMenu.wrap === wrap) docTableModel.value = t
  if (opts.commit !== false) handleEditorInput()
  return t
}
function buildDocTableElement(rowsOrModel, cols) {
  const model = rowsOrModel && typeof rowsOrModel === 'object'
    ? normalizeTable(rowsOrModel)
    : defaultTable(clampDocInt(typeof rowsOrModel === 'number' ? rowsOrModel : 3, 1, 20, 3), clampDocInt(typeof cols === 'number' ? cols : 3, 1, 12, 3))
  const wrap = document.createElement('div')
  wrap.className = 'md-table-wrap md-doc-table'
  wrap.setAttribute('contenteditable', 'false')
  wrap.setAttribute('data-doc-id', `dt-${++docTableIdSeq}`)
  renderDocTableDom(wrap, model)
  return wrap
}
function docTableModelFromNative(table) {
  const trs = Array.from(table.querySelectorAll('tr'))
  const matrix = []
  const merges = []
  let cols = 1
  trs.forEach((tr, r) => {
    if (!matrix[r]) matrix[r] = []
    const cells = Array.from(tr.children).filter((el) => el.tagName === 'TD' || el.tagName === 'TH')
    let c = 0
    cells.forEach((cell) => {
      while (matrix[r][c] !== undefined) c++
      const cs = clampDocInt(cell.getAttribute('colspan') || 1, 1, 12, 1)
      const rs = clampDocInt(cell.getAttribute('rowspan') || 1, 1, 20, 1)
      const tmp = document.createElement('div')
      tmp.innerHTML = String(cell.innerHTML || '').replace(/<br\s*\/?>/gi, '\n')
      const clean = String(tmp.textContent || '').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim()
      for (let dr = 0; dr < rs; dr++) {
        if (!matrix[r + dr]) matrix[r + dr] = []
        for (let dc = 0; dc < cs; dc++) {
          matrix[r + dr][c + dc] = (dr === 0 && dc === 0) ? clean : ''
        }
      }
      if (rs > 1 || cs > 1) merges.push({ r, c, rs, cs })
      c += cs
      if (c > cols) cols = c
    })
  })
  const rows = Math.max(1, matrix.length)
  const cells = []
  for (let r = 0; r < rows; r++) {
    const row = []
    for (let c = 0; c < cols; c++) row.push(String(matrix[r]?.[c] ?? ''))
    cells.push(row)
  }
  const firstRowTh = !!table.querySelector('tr:first-child th')
  return normalizeTable({
    rows,
    cols,
    cells,
    header: !!table.querySelector('thead') || firstRowTh,
    merges,
    colWidths: Array(cols).fill(1),
    rowHeights: Array(rows).fill(1),
  })
}
/** 把编辑器内原生 <table>（Markdown 渲染 / 粘贴结果）转换为同款文档表格 */
function hydrateDocTables(root) {
  if (!root) return false
  let changed = false
  Array.from(root.querySelectorAll('table')).forEach((table) => {
    if (table.closest('.md-doc-table')) return
    const host = table.closest('.md-table-wrap') || table
    if (!host.parentNode) return
    host.replaceWith(buildDocTableElement(docTableModelFromNative(table)))
    changed = true
  })
  Array.from(root.querySelectorAll('.md-doc-table')).forEach((wrap) => {
    if (!wrap.querySelector('.md-doc-table-stage')) {
      renderDocTableDom(wrap, readDocTableModel(wrap))
      changed = true
    }
  })
  return changed
}
function syncDocTableWidths(root) {
  const scope = root || editorRef.value
  if (!scope?.querySelectorAll) return
  if (typeof ResizeObserver !== 'undefined' && !docTableResizeObserver) {
    docTableResizeObserver = new ResizeObserver((entries) => {
      entries.forEach((entry) => {
        const w = Math.round(entry.target.clientWidth || 0)
        if (w > 0) entry.target.style.setProperty('--tbl-w', w + 'px')
      })
    })
  }
  scope.querySelectorAll('.md-doc-table').forEach((wrap) => {
    const w = Math.round(wrap.clientWidth || 0)
    if (w > 0) wrap.style.setProperty('--tbl-w', w + 'px')
    if (docTableResizeObserver && !docTableObservedSet.has(wrap)) {
      docTableObservedSet.add(wrap)
      docTableResizeObserver.observe(wrap)
    }
  })
}
const docTableObservedSet = new WeakSet()

/* ---------- 文档表格：选区 ---------- */
function clearTableSelectionState() {
  tableSel.active = false
  tableSel.mode = ''
  tableSel.anchorR = -1
  tableSel.anchorC = -1
  tableSel.focusR = -1
  tableSel.focusC = -1
  tableSel.multi = []
}
function isDocRowSelected(r) {
  const rows = tableSel.multi.length ? tableSel.multi : [tableSel.anchorR]
  return rows.includes(r)
}
function isDocColSelected(c) {
  const cols = tableSel.multi.length ? tableSel.multi : [tableSel.anchorC]
  return cols.includes(c)
}
function docTableCoordInSelection(r, c, rs = 1, cs = 1) {
  if (!tableSel.active) return false
  if (tableSel.mode === 'row') {
    if (tableSel.multi.length) return tableSel.multi.some((x) => r >= x && r + rs - 1 <= x)
    return r === tableSel.anchorR
  }
  if (tableSel.mode === 'col') {
    if (tableSel.multi.length) return tableSel.multi.some((x) => c >= x && c + cs - 1 <= x)
    return c === tableSel.anchorC
  }
  if (tableSel.anchorR < 0 || tableSel.focusR < 0) return false
  const r1 = Math.min(tableSel.anchorR, tableSel.focusR)
  const r2 = Math.max(tableSel.anchorR, tableSel.focusR)
  const c1 = Math.min(tableSel.anchorC, tableSel.focusC)
  const c2 = Math.max(tableSel.anchorC, tableSel.focusC)
  return r <= r2 && r + rs - 1 >= r1 && c <= c2 && c + cs - 1 >= c1
}
function updateDocTableSelectionVisual(wrap) {
  if (!wrap?.querySelectorAll) return
  const active = tableMenu.wrap === wrap
  wrap.classList.toggle('is-active', active)
  wrap.querySelectorAll('[data-doc-col-hot]').forEach((el) => {
    const on = active && tableSel.active && tableSel.mode === 'col' && isDocColSelected(Number(el.dataset.docColHot))
    el.classList.toggle('is-active', on)
  })
  wrap.querySelectorAll('[data-doc-row-hot]').forEach((el) => {
    const on = active && tableSel.active && tableSel.mode === 'row' && isDocRowSelected(Number(el.dataset.docRowHot))
    el.classList.toggle('is-active', on)
  })
  wrap.querySelectorAll('[data-doc-cell]').forEach((el) => {
    const [r, c] = (el.dataset.docCell || '').split('-').map(Number)
    const rs = Number(el.dataset.docRs || 1)
    const cs = Number(el.dataset.docCs || 1)
    const on = active && Number.isFinite(r) && Number.isFinite(c) && docTableCoordInSelection(r, c, rs, cs)
    el.classList.toggle('is-cell-selected', on)
  })
}
function clearDocTableActiveStyles(wrap) {
  if (!wrap?.querySelectorAll) return
  wrap.classList.remove('is-active')
  wrap.querySelectorAll('.is-cell-selected').forEach((el) => el.classList.remove('is-cell-selected'))
  wrap.querySelectorAll('.bt-col-hot.is-active, .bt-row-hot.is-active').forEach((el) => el.classList.remove('is-active'))
}
function activateDocTable(wrap, opts = {}) {
  const ed = editorRef.value
  if (!ed || !wrap || !ed.contains(wrap)) return
  const prev = tableMenu.wrap
  const sameWrap = prev === wrap
  if (prev && prev !== wrap) clearDocTableActiveStyles(prev)
  if (!sameWrap || opts.reset) clearTableSelectionState()
  tableMenu.wrap = wrap
  tableMenu.visible = true
  wrap.classList.add('is-active')
  docTableModel.value = readDocTableModel(wrap)
  updateDocTableSelectionVisual(wrap)
  positionDocTableToolbar()
}
function positionDocTableToolbar() {
  const wrap = tableMenu.wrap
  const ed = editorRef.value
  if (!wrap || !wrap.isConnected || !ed?.contains(wrap)) {
    hideTableMenu()
    return
  }
  const r = wrap.getBoundingClientRect()
  const barH = 44
  const width = tableSel.active ? 650 : 330
  let top = r.top - 52
  if (top < 8) top = Math.min(r.bottom + 8, Math.max(8, window.innerHeight - barH - 8))
  const left = Math.max(8, Math.min(r.left, Math.max(8, window.innerWidth - width - 8)))
  tableMenu.top = Math.round(top)
  tableMenu.left = Math.round(left)
  tableMenu.visible = true
}
function hideTableMenu() {
  if (docTableCellEdit.active) cancelDocCellEdit()
  resetDocTableLineMove()
  clearTableSelectionState()
  const prev = tableMenu.wrap
  tableMenu.visible = false
  tableMenu.wrap = null
  docTableModel.value = null
  tableCellMenu.visible = false
  tableCellMenu.wrap = null
  docTableDrag.active = false
  docTableDrag.wrap = null
  if (docTableResize.active) {
    docTableResize.active = false
    docTableResize.wrap = null
  }
  if (prev) clearDocTableActiveStyles(prev)
  const ed = editorRef.value
  if (ed) ed.querySelectorAll('.md-doc-table.is-active').forEach((el) => clearDocTableActiveStyles(el))
}
function docTableSelectionRect() {
  const wrap = tableMenu.wrap
  if (!wrap || !wrap.isConnected || !tableSel.active) return null
  const t = docTableModel.value || readDocTableModel(wrap)
  if (tableSel.mode === 'row') {
    const rows = (tableSel.multi.length ? tableSel.multi : [tableSel.anchorR]).filter((r) => r >= 0 && r < t.rows)
    if (!rows.length) return null
    return { wrap, t, r1: Math.min(...rows), r2: Math.max(...rows), c1: 0, c2: t.cols - 1 }
  }
  if (tableSel.mode === 'col') {
    const cols = (tableSel.multi.length ? tableSel.multi : [tableSel.anchorC]).filter((c) => c >= 0 && c < t.cols)
    if (!cols.length) return null
    return { wrap, t, r1: 0, r2: t.rows - 1, c1: Math.min(...cols), c2: Math.max(...cols) }
  }
  if (tableSel.anchorR < 0 || tableSel.focusR < 0 || tableSel.anchorC < 0 || tableSel.focusC < 0) return null
  return {
    wrap,
    t,
    r1: Math.max(0, Math.min(tableSel.anchorR, tableSel.focusR)),
    r2: Math.min(t.rows - 1, Math.max(tableSel.anchorR, tableSel.focusR)),
    c1: Math.max(0, Math.min(tableSel.anchorC, tableSel.focusC)),
    c2: Math.min(t.cols - 1, Math.max(tableSel.anchorC, tableSel.focusC)),
  }
}
const canTableMerge = computed(() => {
  const sel = docTableSelectionRect()
  return !!sel && (sel.r1 !== sel.r2 || sel.c1 !== sel.c2)
})
const canTableSplit = computed(() => {
  const sel = docTableSelectionRect()
  if (!sel || !sel.t.merges?.length) return false
  const r = tableSel.focusR
  const c = tableSel.focusC
  return sel.t.merges.some((m) => r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs)
})
const tableHeaderActive = computed(() => !!(docTableModel.value?.header))

/* ---------- 文档表格：行列热区 / 单元格点选拖选 ---------- */
function onDocTableHot(wrap, axis, index, event) {
  const t = readDocTableModel(wrap)
  activateDocTable(wrap)
  const sameMode = tableSel.active && tableSel.mode === axis
  const add = event.ctrlKey || event.metaKey
  const range = event.shiftKey
  if (!sameMode) {
    tableSel.active = true
    tableSel.mode = axis
    tableSel.multi = [index]
    tableSel.anchorR = axis === 'row' ? index : 0
    tableSel.anchorC = axis === 'col' ? index : 0
    tableSel.focusR = axis === 'row' ? index : 0
    tableSel.focusC = axis === 'col' ? index : 0
  } else if (range && tableSel.multi.length) {
    const start = tableSel.multi[0]
    const lo = Math.min(start, index)
    const hi = Math.max(start, index)
    const total = axis === 'row' ? t.rows : t.cols
    tableSel.multi = Array.from({ length: total }, (_, i) => i).filter((i) => i >= lo && i <= hi)
    if (axis === 'row') tableSel.focusR = index
    else tableSel.focusC = index
  } else if (add) {
    const i = tableSel.multi.indexOf(index)
    if (i >= 0) tableSel.multi.splice(i, 1)
    else tableSel.multi.push(index)
    if (!tableSel.multi.length) tableSel.multi = [index]
    if (axis === 'row') { tableSel.anchorR = index; tableSel.focusR = index }
    else { tableSel.anchorC = index; tableSel.focusC = index }
  } else {
    tableSel.multi = [index]
    if (axis === 'row') { tableSel.anchorR = index; tableSel.focusR = index }
    else { tableSel.anchorC = index; tableSel.focusC = index }
  }
  if (axis === 'row') tableSel.focusR = index
  else tableSel.focusC = index
  updateDocTableSelectionVisual(wrap)
  positionDocTableToolbar()
}
function onDocCellPointerDown(wrap, r, c, event) {
  activateDocTable(wrap)
  if (tableSel.active && tableSel.mode === 'cell' && event.shiftKey && tableSel.anchorR >= 0) {
    tableSel.focusR = r
    tableSel.focusC = c
  } else {
    tableSel.active = true
    tableSel.mode = 'cell'
    tableSel.multi = []
    tableSel.anchorR = r
    tableSel.anchorC = c
    tableSel.focusR = r
    tableSel.focusC = c
  }
  docTableDrag.active = true
  docTableDrag.wrap = wrap
  updateDocTableSelectionVisual(wrap)
  positionDocTableToolbar()
}
function startDocTableResize(wrap, axis, boundary, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.preventDefault()
  event.stopPropagation()
  activateDocTable(wrap)
  const t = readDocTableModel(wrap)
  const rect = wrap.getBoundingClientRect()
  docTableResize.active = true
  docTableResize.wrap = wrap
  docTableResize.axis = axis
  docTableResize.boundary = boundary
  docTableResize.startX = event.clientX
  docTableResize.startY = event.clientY
  docTableResize.orig = axis === 'col' ? [...t.colWidths] : [...t.rowHeights]
  docTableResize.wrapWidth = Math.max(1, rect.width)
  docTableResize.shellHeight = Math.max(1, rect.height)
  docTableResize.minRatio = 0.05
  docTableResize.moved = false
}
function onDocTablePointerMove(event) {
  if (docTableResize.active) {
    const wrap = docTableResize.wrap
    if (!wrap?.isConnected) {
      docTableResize.active = false
      return
    }
    const { axis, boundary, orig, startX, startY, minRatio } = docTableResize
    const li = boundary - 1
    const ri = boundary
    if (li < 0 || li >= orig.length) return
    const d = axis === 'col'
      ? (event.clientX - startX) / docTableResize.wrapWidth
      : (event.clientY - startY) / docTableResize.shellHeight
    const arr = [...orig]
    if (ri >= orig.length) {
      // 表格最右/最下外边界：直接调整最后一项占比，保持总和为 1
      arr[li] = Math.max(minRatio, Math.min(1 - minRatio * (orig.length - 1), orig[li] + d))
    } else {
      const minD = minRatio - orig[li]
      const maxD = orig[ri] - minRatio
      if (minD > maxD) return
      const delta = Math.max(minD, Math.min(maxD, d))
      arr[li] = orig[li] + delta
      arr[ri] = orig[ri] - delta
    }
    const sum = arr.reduce((a, b) => a + b, 0) || 1
    const norm = arr.map((v) => Math.round((v / sum) * 10000) / 10000)
    const t = readDocTableModel(wrap)
    const model = {
      ...t,
      [axis === 'col' ? 'colWidths' : 'rowHeights']: norm,
    }
    docTableResize.moved = true
    writeDocTableModel(wrap, model, { commit: false })
    positionDocTableToolbar()
    return
  }
  if (!docTableDrag.active || !docTableDrag.wrap) return
  const wrap = docTableDrag.wrap
  if (!wrap.isConnected) {
    docTableDrag.active = false
    return
  }
  const el = document.elementFromPoint?.(event.clientX, event.clientY)
  const cellEl = el?.closest?.('[data-doc-cell]')
  if (!cellEl || cellEl.closest('.md-doc-table') !== wrap) return
  const [r, c] = (cellEl.dataset.docCell || '').split('-').map(Number)
  if (!Number.isFinite(r) || !Number.isFinite(c)) return
  if (tableSel.focusR === r && tableSel.focusC === c) return
  tableSel.focusR = r
  tableSel.focusC = c
  updateDocTableSelectionVisual(wrap)
}
function onDocTablePointerUp() {
  docTableDrag.active = false
  docTableDrag.wrap = null
  if (docTableResize.active) {
    const moved = docTableResize.moved
    docTableResize.active = false
    docTableResize.wrap = null
    if (moved) handleEditorInput()
  }
}
function onEditorPointerDown(event) {
  const ed = editorRef.value
  const target = event.target
  if (!ed || !target) return
  if (readOnly.value) {
    lastEditorTap = null
    return
  }
  if (isTouchLikePointer(event)) {
    const now = Date.now()
    const last = lastEditorTap
    if (last && now - last.t <= 380 && Math.hypot(event.clientX - last.x, event.clientY - last.y) <= 32) {
      lastEditorTap = null
      if (event.cancelable) event.preventDefault()
      event.stopPropagation?.()
      openTouchEditorMenuAt(target, event.clientX, event.clientY)
      return
    }
    lastEditorTap = { t: now, x: event.clientX, y: event.clientY }
  } else {
    lastEditorTap = null
  }
  // 行首悬浮图标（块类型图标 / ＋）：不打断编辑器的块级交互
  if (target.closest?.('[data-md-row-lead-icon], [data-md-row-plus]')) return
  // 文档内画板：直接选中图形并拖拽移动，无需进入画板编辑器
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    // 鼠标右键：拖动平移画布（不拖动时交由 contextmenu 决定是否弹出画板菜单）
    if (event.pointerType === 'mouse' && event.button === 2) {
      startInlineBoardRightPan(boardEl, event)
      return
    }
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const endpointEl = target.closest?.('.board-edge-endpoint')
    if (endpointEl) {
      startInlineBoardReconnect(boardEl, endpointEl.getAttribute('data-edge-index'), endpointEl.getAttribute('data-edge-endpoint'), event)
      return
    }
    const edgeEl = target.closest?.('.board-edge-hit, .board-edge')
    if (edgeEl) {
      startInlineBoardEdgeDrag(boardEl, edgeEl.getAttribute('data-edge-index'), event)
      return
    }
    const nodeEl = target.closest?.('.board-node')
    if (nodeEl) startInlineBoardDrag(boardEl, nodeEl, event)
    else selectInlineBoardBlank(boardEl)
    return
  }
  const wrap = target.closest?.('.md-doc-table')
  if (!wrap || !ed.contains(wrap)) return
  if (target.closest?.('[data-doc-cell-editor]')) return
  if (event.button !== 0 && event.pointerType === 'mouse') return

  const colRes = target.closest?.('[data-doc-col-resizer]')
  if (colRes) {
    startDocTableResize(wrap, 'col', Number(colRes.dataset.docColResizer), event)
    return
  }
  const rowRes = target.closest?.('[data-doc-row-resizer]')
  if (rowRes) {
    startDocTableResize(wrap, 'row', Number(rowRes.dataset.docRowResizer), event)
    return
  }
  const insCol = target.closest?.('[data-doc-insert-col]')
  if (insCol) {
    event.preventDefault()
    event.stopPropagation()
    if (docTableCellEdit.active) commitDocCellEdit()
    ed.focus({ preventScroll: true })
    activateDocTable(wrap)
    tableQuickInsertCol(Number(insCol.dataset.docInsertCol))
    return
  }
  const insRow = target.closest?.('[data-doc-insert-row]')
  if (insRow) {
    event.preventDefault()
    event.stopPropagation()
    if (docTableCellEdit.active) commitDocCellEdit()
    ed.focus({ preventScroll: true })
    activateDocTable(wrap)
    tableQuickInsertRow(Number(insRow.dataset.docInsertRow))
    return
  }
  const colHot = target.closest?.('[data-doc-col-hot]')
  if (colHot) {
    event.preventDefault()
    event.stopPropagation()
    if (docTableCellEdit.active) commitDocCellEdit()
    ed.focus({ preventScroll: true })
    onDocTableHot(wrap, 'col', Number(colHot.dataset.docColHot), event)
    beginDocTableLinePress(wrap, 'col', Number(colHot.dataset.docColHot), event)
    return
  }
  const rowHot = target.closest?.('[data-doc-row-hot]')
  if (rowHot) {
    event.preventDefault()
    event.stopPropagation()
    if (docTableCellEdit.active) commitDocCellEdit()
    ed.focus({ preventScroll: true })
    onDocTableHot(wrap, 'row', Number(rowHot.dataset.docRowHot), event)
    beginDocTableLinePress(wrap, 'row', Number(rowHot.dataset.docRowHot), event)
    return
  }
  const cellEl = target.closest?.('[data-doc-cell]')
  if (cellEl) {
    const parts = (cellEl.dataset.docCell || '').split('-').map(Number)
    event.preventDefault()
    if (docTableCellEdit.active) commitDocCellEdit()
    ed.focus({ preventScroll: true })
    if (Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      onDocCellPointerDown(wrap, parts[0], parts[1], event)
    }
    return
  }
  // 点击表格边框空白：激活表格（显示基础工具栏，无选区）
  event.preventDefault()
  if (docTableCellEdit.active) commitDocCellEdit()
  ed.focus({ preventScroll: true })
  activateDocTable(wrap, { reset: true })
}

/* ---------- 文档表格：单元格编辑 ---------- */
function mountDocCellEditor(cellEl, r, c) {
  const wrap = docTableCellEdit.wrap
  if (!cellEl || !wrap) return
  cellEl.classList.add('is-editing')
  cellEl.innerHTML = ''
  const input = document.createElement('input')
  input.type = 'text'
  input.maxLength = 200
  input.className = 'board-cell-input'
  input.setAttribute('data-doc-cell-editor', '')
  const t = readDocTableModel(wrap)
  input.value = docTableCellEdit.seed != null ? `${t.cells[r]?.[c] || ''}${docTableCellEdit.seed}` : (t.cells[r]?.[c] || '')
  const stop = (e) => e.stopPropagation()
  input.addEventListener('pointerdown', stop)
  input.addEventListener('mousedown', stop)
  input.addEventListener('dblclick', stop)
  input.addEventListener('click', stop)
  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      commitDocCellEdit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelDocCellEdit()
    }
  })
  input.addEventListener('blur', () => commitDocCellEdit())
  cellEl.appendChild(input)
  nextTick(() => {
    if (!input.isConnected) return
    input.focus()
    input.select?.()
  })
}
function startDocCellEdit(wrap, r, c, seed = null) {
  const ed = editorRef.value
  if (!ed || !wrap || !ed.contains(wrap)) return
  if (docTableCellEdit.active) commitDocCellEdit()
  activateDocTable(wrap)
  tableSel.active = true
  tableSel.mode = 'cell'
  tableSel.multi = []
  tableSel.anchorR = r
  tableSel.anchorC = c
  tableSel.focusR = r
  tableSel.focusC = c
  updateDocTableSelectionVisual(wrap)
  positionDocTableToolbar()
  docTableCellEdit.active = true
  docTableCellEdit.wrap = wrap
  docTableCellEdit.r = r
  docTableCellEdit.c = c
  docTableCellEdit.seed = seed
  const cellEl = wrap.querySelector(`[data-doc-cell="${r}-${c}"]`)
  if (!cellEl) {
    docTableCellEdit.active = false
    docTableCellEdit.wrap = null
    docTableCellEdit.seed = null
    return
  }
  mountDocCellEditor(cellEl, r, c)
  docTableCellEdit.seed = null
}
function commitDocCellEdit() {
  if (!docTableCellEdit.active) return
  const { wrap, r, c } = docTableCellEdit
  const input = wrap?.querySelector?.('[data-doc-cell-editor]')
  const val = String(input?.value ?? '').slice(0, 200)
  docTableCellEdit.active = false
  docTableCellEdit.wrap = null
  docTableCellEdit.seed = null
  if (!wrap || !wrap.isConnected) return
  const t = readDocTableModel(wrap)
  if (t.cells[r] && t.cells[r][c] !== val) {
    t.cells[r][c] = val
    writeDocTableModel(wrap, t)
    updateDocTableSelectionVisual(wrap)
    positionDocTableToolbar()
  } else {
    const cellEl = wrap.querySelector(`[data-doc-cell="${r}-${c}"]`)
    if (cellEl) {
      cellEl.classList.remove('is-editing')
      cellEl.innerHTML = `<span class="truncate">${escapeHtml(t.cells[r]?.[c] ?? '')}</span>`
    }
  }
}
function cancelDocCellEdit() {
  if (!docTableCellEdit.active) return
  const { wrap, r, c } = docTableCellEdit
  docTableCellEdit.active = false
  docTableCellEdit.wrap = null
  docTableCellEdit.seed = null
  if (!wrap?.isConnected) return
  const t = readDocTableModel(wrap)
  const cellEl = wrap.querySelector(`[data-doc-cell="${r}-${c}"]`)
  if (cellEl) {
    cellEl.classList.remove('is-editing')
    cellEl.innerHTML = `<span class="truncate">${escapeHtml(t.cells[r]?.[c] ?? '')}</span>`
  }
}

/* ---------- 文档表格：格式 / 合并拆分 / 行列增删 / 插入 ---------- */
function tableSelectedCells() {
  const sel = docTableSelectionRect()
  if (!sel) return []
  const { t, r1, r2, c1, c2 } = sel
  const out = []
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push({ r, c })
  return out
}
function tableApplyStyle(field, value, commit = true) {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const cells = tableSelectedCells()
  if (!cells.length) return
  const t = readDocTableModel(wrap)
  const styles = { ...(t.cellStyles || {}) }
  for (const { r, c } of cells) {
    const key = `${r}-${c}`
    const s = { ...(styles[key] || {}) }
    if (value === null || value === undefined || value === '') delete s[field]
    else s[field] = value
    if (Object.keys(s).length) styles[key] = s
    else delete styles[key]
  }
  writeDocTableModel(wrap, { ...t, cellStyles: styles }, { commit })
}
function tableToggleStyle(field) {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  const first = tableSelectedCells()[0]
  const cur = first ? !!t.cellStyles?.[`${first.r}-${first.c}`]?.[field] : false
  tableApplyStyle(field, cur ? null : true)
}
function tableClearFormat() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const cells = tableSelectedCells()
  if (!cells.length) return
  const t = readDocTableModel(wrap)
  const styles = { ...(t.cellStyles || {}) }
  for (const { r, c } of cells) delete styles[`${r}-${c}`]
  writeDocTableModel(wrap, { ...t, cellStyles: styles })
}
function tableStyleActive(field) {
  const wrap = tableMenu.wrap
  if (!wrap) return false
  const t = docTableModel.value || readDocTableModel(wrap)
  const first = tableSelectedCells()[0]
  return first ? !!t.cellStyles?.[`${first.r}-${first.c}`]?.[field] : false
}
function tableSelectedStyleValue(field, fallback = '') {
  const wrap = tableMenu.wrap
  if (!wrap) return fallback
  const t = docTableModel.value || readDocTableModel(wrap)
  const first = tableSelectedCells()[0]
  const v = first ? t.cellStyles?.[`${first.r}-${first.c}`]?.[field] : undefined
  return v === undefined || v === null ? fallback : v
}
function tableMergeCells() {
  const sel = docTableSelectionRect()
  if (!sel) return
  const { wrap, t, r1, r2, c1, c2 } = sel
  if (r1 === r2 && c1 === c2) return
  const kept = (t.merges || []).filter((m) => !(m.r <= r2 && m.r + m.rs - 1 >= r1 && m.c <= c2 && m.c + m.cs - 1 >= c1))
  const next = normalizeTable({ ...t, merges: [...kept, { r: r1, c: c1, rs: r2 - r1 + 1, cs: c2 - c1 + 1 }] })
  tableSel.mode = 'cell'
  tableSel.multi = []
  tableSel.anchorR = r1
  tableSel.focusR = r1
  tableSel.anchorC = c1
  tableSel.focusC = c1
  writeDocTableModel(wrap, next)
  positionDocTableToolbar()
  flashNotice('已合并单元格')
}
function tableSplitCell() {
  const sel = docTableSelectionRect()
  if (!sel) return
  const { wrap, t } = sel
  const r = tableSel.focusR
  const c = tableSel.focusC
  const merges = (t.merges || []).filter((m) => !(r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs))
  if (merges.length === (t.merges || []).length) return
  writeDocTableModel(wrap, normalizeTable({ ...t, merges }))
  positionDocTableToolbar()
  flashNotice('已拆分单元格')
}
function tableToggleHeader() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  writeDocTableModel(wrap, { ...t, header: !t.header })
  positionDocTableToolbar()
}
function tableEqualizeSelected() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  writeDocTableModel(wrap, tableEqualizeCols(t))
  positionDocTableToolbar()
}
function clampDocTableSelection(t) {
  if (!tableSel.active) return
  const clampR = (v) => Math.min(t.rows - 1, Math.max(0, Number.isFinite(v) && v >= 0 ? v : 0))
  const clampC = (v) => Math.min(t.cols - 1, Math.max(0, Number.isFinite(v) && v >= 0 ? v : 0))
  tableSel.anchorR = clampR(tableSel.anchorR)
  tableSel.focusR = clampR(tableSel.focusR)
  tableSel.anchorC = clampC(tableSel.anchorC)
  tableSel.focusC = clampC(tableSel.focusC)
  if (tableSel.mode === 'row') {
    tableSel.multi = tableSel.multi.filter((i) => i >= 0 && i < t.rows)
    if (!tableSel.multi.length) tableSel.multi = [tableSel.anchorR]
  } else if (tableSel.mode === 'col') {
    tableSel.multi = tableSel.multi.filter((i) => i >= 0 && i < t.cols)
    if (!tableSel.multi.length) tableSel.multi = [tableSel.anchorC]
  }
}
function tableAddRow() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.rows >= 20) return
  writeDocTableModel(wrap, tableInsertRow(t, t.rows))
  positionDocTableToolbar()
}
function tableDelRow() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.rows <= 1) return
  t.rows -= 1
  t.cells.pop()
  t.rowHeights.pop()
  const next = normalizeTable(t)
  clampDocTableSelection(next)
  writeDocTableModel(wrap, next)
  positionDocTableToolbar()
  flashNotice('已删除一行')
}
function tableAddCol() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.cols >= 12) return
  writeDocTableModel(wrap, tableInsertCol(t, t.cols))
  positionDocTableToolbar()
}
function tableDelCol() {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.cols <= 1) return
  t.cols -= 1
  for (const row of t.cells) row.pop()
  t.colWidths.pop()
  const next = normalizeTable(t)
  clampDocTableSelection(next)
  writeDocTableModel(wrap, next)
  positionDocTableToolbar()
  flashNotice('已删除一列')
}
function tableQuickInsertCol(index) {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.cols >= 12) return
  const at = Math.min(Math.max(0, Number(index) || 0), t.cols)
  writeDocTableModel(wrap, tableInsertCol(t, at))
  positionDocTableToolbar()
  flashNotice('已插入列')
}
function tableQuickInsertRow(index) {
  const wrap = tableMenu.wrap
  if (!wrap) return
  const t = readDocTableModel(wrap)
  if (t.rows >= 20) return
  const at = Math.min(Math.max(0, Number(index) || 0), t.rows)
  writeDocTableModel(wrap, tableInsertRow(t, at))
  positionDocTableToolbar()
  flashNotice('已插入行')
}
function tableInputDone() {
  if (tableMenu.wrap) handleEditorInput()
}
/** 表格选区对应的子表格（用于复制 / 剪切选中列、行、单元格区域） */
function docTableSubsetMarkdown(t, sel) {
  const rows = Math.max(1, sel.r2 - sel.r1 + 1)
  const cols = Math.max(1, sel.c2 - sel.c1 + 1)
  const cells = []
  for (let r = sel.r1; r <= sel.r2; r++) {
    const row = []
    for (let c = sel.c1; c <= sel.c2; c++) row.push(String(t.cells?.[r]?.[c] ?? ''))
    cells.push(row)
  }
  return docTableToMarkdown(normalizeTable({
    rows,
    cols,
    cells,
    header: sel.r1 === 0 && t.header,
    colWidths: Array(cols).fill(1),
    rowHeights: Array(rows).fill(1),
  }))
}
function remapMergesForLineDelete(merges, axis, a, b) {
  const cnt = b - a + 1
  const out = []
  for (const m of merges || []) {
    if (axis === 'row') {
      const start = m.r
      const end = m.r + m.rs - 1
      if (end < a) { out.push({ ...m }); continue }
      if (start > b) { out.push({ ...m, r: m.r - cnt }); continue }
      if (start >= a && end <= b) continue
      const removed = Math.min(end, b) - Math.max(start, a) + 1
      if (start < a) out.push({ ...m, rs: Math.max(1, m.rs - removed) })
      else out.push({ ...m, r: a, rs: Math.max(1, m.rs - removed) })
    } else {
      const start = m.c
      const end = m.c + m.cs - 1
      if (end < a) { out.push({ ...m }); continue }
      if (start > b) { out.push({ ...m, c: m.c - cnt }); continue }
      if (start >= a && end <= b) continue
      const removed = Math.min(end, b) - Math.max(start, a) + 1
      if (start < a) out.push({ ...m, cs: Math.max(1, m.cs - removed) })
      else out.push({ ...m, c: a, cs: Math.max(1, m.cs - removed) })
    }
  }
  return out
}
function filterCellStylesAfterDelete(styles, axis, a, b) {
  const cnt = b - a + 1
  const out = {}
  for (const [key, val] of Object.entries(styles || {})) {
    let [r, c] = key.split('-').map(Number)
    if (axis === 'row') {
      if (r >= a && r <= b) continue
      if (r > b) r -= cnt
    } else {
      if (c >= a && c <= b) continue
      if (c > b) c -= cnt
    }
    out[`${r}-${c}`] = val
  }
  return out
}
/** 按选区删除：整行删除行、整列删除列、单元格区域清空内容；返回 null 表示表格已被删空 */
function docTableDeleteSelection(t, sel) {
  const mode = tableSel.mode
  let rows = t.cells.map((row) => [...row])
  let cols = t.cols
  let colWidths = [...t.colWidths]
  let rowHeights = [...t.rowHeights]
  let merges = (t.merges || []).map((m) => ({ ...m }))
  let cellStyles = t.cellStyles || {}
  if (mode === 'row') {
    const cnt = sel.r2 - sel.r1 + 1
    rows.splice(sel.r1, cnt)
    rowHeights.splice(sel.r1, cnt)
    if (!rows.length) return null
    merges = remapMergesForLineDelete(merges, 'row', sel.r1, sel.r2)
    cellStyles = filterCellStylesAfterDelete(cellStyles, 'row', sel.r1, sel.r2)
  } else if (mode === 'col') {
    const cnt = sel.c2 - sel.c1 + 1
    if (cols - cnt < 1) return null
    for (const row of rows) row.splice(sel.c1, cnt)
    cols -= cnt
    colWidths.splice(sel.c1, cnt)
    merges = remapMergesForLineDelete(merges, 'col', sel.c1, sel.c2)
    cellStyles = filterCellStylesAfterDelete(cellStyles, 'col', sel.c1, sel.c2)
  } else {
    for (let r = sel.r1; r <= sel.r2; r++) {
      for (let c = sel.c1; c <= sel.c2; c++) {
        if (rows[r]) rows[r][c] = ''
      }
    }
  }
  return normalizeTable({
    rows: rows.length,
    cols,
    cells: rows,
    colWidths,
    rowHeights,
    header: t.header,
    merges,
    cellStyles,
  })
}
/** 在换行/换列时同步移动合并单元格、单元格样式 */
function remapMergesForLineMove(merges, order, axis) {
  const inv = []
  order.forEach((oldIdx, newIdx) => { inv[oldIdx] = newIdx })
  return (merges || []).map((m) => (axis === 'row' ? { ...m, r: inv[m.r] ?? m.r } : { ...m, c: inv[m.c] ?? m.c }))
}
function remapCellStylesForLineMove(styles, order, axis) {
  const inv = []
  order.forEach((oldIdx, newIdx) => { inv[oldIdx] = newIdx })
  const out = {}
  for (const [key, val] of Object.entries(styles || {})) {
    let [r, c] = key.split('-').map(Number)
    if (axis === 'row') r = inv[r] ?? r
    else c = inv[c] ?? c
    out[`${r}-${c}`] = val
  }
  return out
}
/** 把整行/整列从 from 移动到 to（保持其他行列顺序） */
function tableMoveLine(t, axis, from, to) {
  const count = axis === 'row' ? t.rows : t.cols
  const order = Array.from({ length: count }, (_, i) => i)
  if (from < 0 || from >= count || to < 0 || to >= count || from === to) return null
  const [moved] = order.splice(from, 1)
  order.splice(to, 0, moved)
  const cells = axis === 'row'
    ? order.map((oldIdx) => [...(t.cells[oldIdx] || [])])
    : t.cells.map((row) => order.map((oldIdx) => String(row?.[oldIdx] ?? '')))
  const widths = axis === 'col' ? order.map((oldIdx) => t.colWidths[oldIdx]) : t.colWidths
  const heights = axis === 'row' ? order.map((oldIdx) => t.rowHeights[oldIdx]) : t.rowHeights
  return normalizeTable({
    rows: t.rows,
    cols: t.cols,
    cells,
    colWidths: widths,
    rowHeights: heights,
    header: t.header,
    merges: remapMergesForLineMove(t.merges, order, axis),
    cellStyles: remapCellStylesForLineMove(t.cellStyles, order, axis),
  })
}
/** 行/列长按拖动排序状态 */
const docTableLineMove = reactive({ armed: false, active: false, wrap: null, axis: '', from: -1, to: -1, startX: 0, startY: 0, timer: null })
function resetDocTableLineMove() {
  if (docTableLineMove.timer) {
    clearTimeout(docTableLineMove.timer)
    docTableLineMove.timer = null
  }
  const wrap = docTableLineMove.wrap
  if (wrap?.querySelectorAll) {
    wrap.classList.remove('is-line-moving')
    wrap.querySelectorAll('.is-line-drop').forEach((el) => el.classList.remove('is-line-drop'))
  }
  docTableLineMove.armed = false
  docTableLineMove.active = false
  docTableLineMove.wrap = null
  docTableLineMove.axis = ''
  docTableLineMove.from = -1
  docTableLineMove.to = -1
}
function beginDocTableLinePress(wrap, axis, index, event) {
  resetDocTableLineMove()
  docTableLineMove.wrap = wrap
  docTableLineMove.axis = axis
  docTableLineMove.from = index
  docTableLineMove.to = index
  docTableLineMove.startX = event.clientX
  docTableLineMove.startY = event.clientY
  docTableLineMove.active = true
  docTableLineMove.armed = false
  // 长按约 360ms 后进入整行/整列拖动排序（期间移动鼠标会取消，避免误触）
  docTableLineMove.timer = window.setTimeout(() => {
    docTableLineMove.timer = null
    if (!docTableLineMove.active) return
    docTableLineMove.armed = true
    docTableLineMove.wrap?.classList.add('is-line-moving')
  }, 360)
  window.addEventListener('pointermove', onDocTableLinePressMove)
  window.addEventListener('pointerup', onDocTableLinePressUp, { once: true })
  window.addEventListener('pointercancel', onDocTableLinePressUp, { once: true })
}
function docTableLineIndexAt(wrap, t, axis, x, y) {
  const grid = wrap.querySelector('.board-table-grid') || wrap
  const rect = grid.getBoundingClientRect()
  const weights = axis === 'col' ? t.colWidths : t.rowHeights
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  const ratio = axis === 'col'
    ? (x - rect.left) / Math.max(rect.width, 1)
    : (y - rect.top) / Math.max(rect.height, 1)
  let acc = 0
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i] / sum
    if (ratio <= acc) return i
  }
  return weights.length - 1
}
function onDocTableLinePressMove(event) {
  if (!docTableLineMove.active || !docTableLineMove.wrap) return
  const dx = event.clientX - docTableLineMove.startX
  const dy = event.clientY - docTableLineMove.startY
  const dist = docTableLineMove.axis === 'col' ? Math.abs(dx) : Math.abs(dy)
  if (!docTableLineMove.armed) {
    // 长按计时未完成前移动超过阈值 → 视为普通滑动，取消长按
    if (Math.hypot(dx, dy) > 8) {
      clearTimeout(docTableLineMove.timer)
      docTableLineMove.timer = null
      docTableLineMove.active = false
    }
    return
  }
  event.preventDefault()
  const wrap = docTableLineMove.wrap
  if (!wrap.isConnected) { resetDocTableLineMove(); return }
  const t = readDocTableModel(wrap)
  const index = docTableLineIndexAt(wrap, t, docTableLineMove.axis, event.clientX, event.clientY)
  docTableLineMove.to = Math.max(0, Math.min((docTableLineMove.axis === 'col' ? t.cols : t.rows) - 1, index))
  const sel = docTableLineMove.axis === 'col' ? '[data-doc-col-hot]' : '[data-doc-row-hot]'
  wrap.querySelectorAll(`${sel}.is-line-drop`).forEach((el) => el.classList.remove('is-line-drop'))
  const targetEl = wrap.querySelector(`${sel}[data-doc-${docTableLineMove.axis === 'col' ? 'col' : 'row'}-hot="${docTableLineMove.to}"]`)
  targetEl?.classList.add('is-line-drop')
}
function onDocTableLinePressUp() {
  window.removeEventListener('pointermove', onDocTableLinePressMove)
  if (docTableLineMove.armed) {
    const { wrap, axis, from, to } = docTableLineMove
    if (wrap?.isConnected && from >= 0 && to >= 0 && from !== to) {
      const t = readDocTableModel(wrap)
      const next = tableMoveLine(t, axis, from, to)
      if (next) {
        clearTableSelectionState()
        const edited = writeDocTableModel(wrap, next)
        docTableModel.value = edited
        tableSel.active = true
        tableSel.mode = axis
        tableSel.multi = [to]
        tableSel.anchorR = axis === 'row' ? to : 0
        tableSel.focusR = axis === 'row' ? to : 0
        tableSel.anchorC = axis === 'col' ? to : 0
        tableSel.focusC = axis === 'col' ? to : 0
        updateDocTableSelectionVisual(wrap)
        positionDocTableToolbar()
        flashNotice(axis === 'col' ? '已调整列顺序' : '已调整行顺序')
      }
    }
  }
  resetDocTableLineMove()
}
async function tableAction(action) {
  const wrap = tableCellMenu.wrap && tableCellMenu.wrap.isConnected ? tableCellMenu.wrap : tableMenu.wrap
  if (!wrap || !editorRef.value?.contains(wrap)) {
    hideTableMenu()
    return
  }
  const t = readDocTableModel(wrap)
  const sel = tableSel.active ? docTableSelectionRect() : null
  const selMode = sel ? tableSel.mode : ''
  const selectionOnly = !!sel
  if (action === 'copy' || action === 'cut') {
    const md = selectionOnly ? docTableSubsetMarkdown(t, sel) : docTableToMarkdown(t)
    const ok = await copyTextToClipboard(md)
    if (action === 'cut') {
      if (selectionOnly) {
        const next = docTableDeleteSelection(t, sel)
        if (next) {
          clearTableSelectionState()
          writeDocTableModel(wrap, next)
          positionDocTableToolbar()
        } else {
          removeDocTableWrap(wrap)
        }
      } else {
        removeDocTableWrap(wrap)
      }
    }
    flashNotice(action === 'copy'
      ? (ok ? (selectionOnly ? '已复制选中区域' : '表格已复制') : '复制失败')
      : (selectionOnly ? '已剪切选中区域' : '表格已剪切'))
    return
  }
  if (action === 'delete') {
    if (selectionOnly) {
      const next = docTableDeleteSelection(t, sel)
      if (next) {
        clearTableSelectionState()
        writeDocTableModel(wrap, next)
        positionDocTableToolbar()
        flashNotice(selMode === 'col' ? '已删除选中列' : selMode === 'row' ? '已删除选中行' : '已清空选中单元格')
      } else {
        removeDocTableWrap(wrap)
        flashNotice('表格已删除')
      }
    } else {
      removeDocTableWrap(wrap)
      flashNotice('表格已删除')
    }
  }
}
/** 删除整个表格容器并保持编辑器至少有一个空段落 */
function removeDocTableWrap(wrap) {
  if (!wrap) return
  hideTableMenu()
  wrap.remove()
  const ed = editorRef.value
  if (ed && !ed.textContent.trim() && !ed.querySelector('img,hr,table,pre,.md-board,.md-doc-table,.md-mermaid')) ed.innerHTML = '<p><br></p>'
  handleEditorInput()
}
/** 文档表格键盘操作：Esc 取消选区 / Enter 编辑 / Delete 清空 / Tab 与方向键移动选区 / 直接输入文字开始编辑 */
function docTableKeyNav(event) {
  const wrap = tableMenu.wrap
  const ed = editorRef.value
  if (!wrap || !wrap.isConnected || !ed?.contains(wrap)) return false
  if (docTableCellEdit.active) return false
  if (!tableSel.active) return false
  const ae = document.activeElement
  if (ae !== ed && !ed?.contains(ae)) return false
  const t = readDocTableModel(wrap)
  const key = String(event.key || '')
  const mod = event.ctrlKey || event.metaKey || event.altKey
  if (key === 'Escape') {
    event.preventDefault()
    hideTableMenu()
    return true
  }
  if (key === 'Delete' || key === 'Backspace') {
    event.preventDefault()
    const sel = docTableSelectionRect()
    if (!sel) return true
    const cells = t.cells.map((row) => [...row])
    let changed = false
    for (let r = sel.r1; r <= sel.r2; r++) {
      for (let c = sel.c1; c <= sel.c2; c++) {
        if (cells[r] && cells[r][c]) {
          cells[r][c] = ''
          changed = true
        }
      }
    }
    if (changed) {
      writeDocTableModel(wrap, { ...t, cells })
      positionDocTableToolbar()
    }
    return true
  }
  if (key === 'Enter') {
    event.preventDefault()
    const r = tableSel.focusR >= 0 ? tableSel.focusR : tableSel.anchorR
    const c = tableSel.focusC >= 0 ? tableSel.focusC : tableSel.anchorC
    if (r >= 0 && c >= 0) startDocCellEdit(wrap, r, c)
    return true
  }
  if (key === 'Tab' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
    event.preventDefault()
    let dr = 0
    let dc = 0
    if (key === 'Tab') dc = event.shiftKey ? -1 : 1
    else if (key === 'ArrowUp') dr = -1
    else if (key === 'ArrowDown') dr = 1
    else if (key === 'ArrowLeft') dc = -1
    else if (key === 'ArrowRight') dc = 1
    let r = tableSel.focusR >= 0 ? tableSel.focusR : 0
    let c = tableSel.focusC >= 0 ? tableSel.focusC : 0
    let nr = r + dr
    let nc = c + dc
    if (key === 'Tab') {
      if (nc >= t.cols) { nc = 0; nr = r + 1 }
      else if (nc < 0) { nc = t.cols - 1; nr = r - 1 }
    }
    nr = Math.max(0, Math.min(t.rows - 1, nr))
    nc = Math.max(0, Math.min(t.cols - 1, nc))
    tableSel.active = true
    tableSel.mode = 'cell'
    if (event.shiftKey && key !== 'Tab') {
      tableSel.focusR = nr
      tableSel.focusC = nc
    } else {
      tableSel.multi = []
      tableSel.anchorR = nr
      tableSel.anchorC = nc
      tableSel.focusR = nr
      tableSel.focusC = nc
    }
    updateDocTableSelectionVisual(wrap)
    positionDocTableToolbar()
    return true
  }
  if (key.length === 1 && !mod) {
    event.preventDefault()
    const r = tableSel.focusR >= 0 ? tableSel.focusR : tableSel.anchorR
    const c = tableSel.focusC >= 0 ? tableSel.focusC : tableSel.anchorC
    if (r >= 0 && c >= 0) startDocCellEdit(wrap, r, c, key)
    return true
  }
  return false
}
function insertTable(rowsArg = 3, colsArg = 3) {
  const ed = editorRef.value
  if (!ed) return
  const rows = clampDocInt(typeof rowsArg === 'number' ? rowsArg : 3, 1, 20, 3)
  const cols = clampDocInt(typeof colsArg === 'number' ? colsArg : 3, 1, 12, 3)
  const wrap = buildDocTableElement(rows, cols)
  ensureSelectionInEditor()
  insertHtmlAtCaret(`${wrap.outerHTML}<p><br></p>`)
  handleEditorInput()
  flashNotice('已插入表格')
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
  if (block.closest('li, blockquote, h1, h2, h3, h4, h5, h6, pre, table, .md-doc-table')) return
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
      if (p.closest('pre, code, a, .md-task-box, .md-doc-table, .md-board')) return NodeFilter.FILTER_REJECT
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

function onMermaidEditorInput(event) {
  if (readOnly.value) return
  const ta = event.target?.closest?.('[data-mermaid-editor]')
  if (ta) {
    const block = ta.closest('.md-mermaid')
    if (block) {
      const src = ta.value
      block.setAttribute('data-mermaid', src)
      const chart = block.querySelector('.md-mermaid-chart')
      if (chart) {
        const svg = renderMermaidSvg(src)
        if (svg) chart.innerHTML = svg
      }
    }
  }
  // 普通正文输入与文本绘图源码输入都同步草稿 / 表格 / 大纲并触发自动保存
  handleEditorInput()
}

function handleEditorInput() {
  const ed = editorRef.value
  if (!ed) return
  applyMarkdownShortcut()
  autoRenderInline(ed)
  hydrateDocTables(ed)
  syncDocTableWidths(ed)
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
  hydrateDocTables(ed)
  syncDocTableWidths(ed)
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  if (!historyRestoring) recordHistory()
  markChanged()
}

// ---------- 行 / 图片右键菜单（右键唤起悬浮操作菜单） ----------
const ROW_TAGS_SELECTOR = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,hr,table,.md-board,.md-highlight,.md-doc-table,.md-mermaid'

// ---------- 画板（脑图 / 流程图） ----------
function hideBoardMenu() {
  boardMenu.visible = false
  boardMenu.board = null
  boardMenu.nodeId = ''
}

function clearSelectedBoard() {
  const el = selectedBoard.value
  if (el?.classList) el.classList.remove('is-selected')
  selectedBoard.value = null
  hideBoardMenu()
  clearInlineBoardSelection()
}

/* ---------- 文档内画板直接操作：选中细虚线框 / 拖拽移动图形 / 右键菜单 ---------- */
const inlineBoard = reactive({ el: null, board: null, selectedId: '', selectedEdgeIndex: -1, zoom: 1, pan: { x: 0, y: 0 }, markerId: '', drag: null, edgeDrag: null, reconnect: null, guides: [], suppressMenuUntil: 0 })
const inlineBoardTimers = new Set()
const INLINE_BOARD_ZOOM_MIN = 0.4
const INLINE_BOARD_ZOOM_MAX = 2.6
const INLINE_SVG_NS = 'http://www.w3.org/2000/svg'
let inlineBoardCleanup = null

/** 画板已保存的画布平移量（未平移时为 0,0） */
function boardViewPan(board) {
  const p = board?.view?.pan
  const x = Number(p?.x)
  const y = Number(p?.y)
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }
}

/**
 * 为自动布局的画板补齐显式坐标：
 * 1. 默认（未手动调整过）图形按画布可用区域居中展示；
 * 2. 用户拖动过图形 / 连线 / 画布（view.pinned）后按保存的变更坐标展示，不再重新居中。
 */
function positionedInlineBoard(board, boardEl = null, fixedViewBox = '') {
  if (!board?.nodes?.length) return board
  const explicit = board.nodes.every((n) => Number.isFinite(Number(n.x)) && Number.isFinite(Number(n.y)))
  const pinned = board.view?.pinned === true && explicit
  const minRawX = explicit ? Math.min(...board.nodes.map((n) => Number(n.x) || 0)) : 0
  const minRawY = explicit ? Math.min(...board.nodes.map((n) => Number(n.y) || 0)) : 0
  // 坐标落入画布外（如向左/上拖出负坐标）时归一化回左上安全原点，避免图形被裁掉
  const origin = !explicit || minRawX < 0 || minRawY < 0 ? { x: 24, y: 24 } : { x: minRawX, y: minRawY }
  const layout = layoutBoard(board, explicit ? { fixedOrigin: origin } : {})
  if (!layout.nodes.length) return board
  const byId = new Map(layout.nodes.map((n) => [n.id, n]))
  let offX = 0
  let offY = 0
  if (!pinned) {
    const canvas = inlineBoardCanvasSize(boardEl, fixedViewBox)
    const minX = Math.min(...layout.nodes.map((n) => n.x))
    const maxX = Math.max(...layout.nodes.map((n) => n.x + n.w))
    const minY = Math.min(...layout.nodes.map((n) => n.y))
    const maxY = Math.max(...layout.nodes.map((n) => n.y + n.h))
    offX = Math.round((canvas.w - (maxX - minX)) / 2 - minX)
    offY = Math.round((canvas.h - (maxY - minY)) / 2 - minY)
  }
  return {
    ...board,
    nodes: board.nodes.map((n) => {
      const l = byId.get(n.id)
      return l ? { ...n, x: l.x + offX, y: l.y + offY, w: l.w, h: l.h } : { ...n }
    }),
  }
}

/* 文档内画布最小尺寸：画布需完整铺满画板块（与进入画板编辑器一致的完整画布，不再只包住图形） */
const INLINE_BOARD_CANVAS_MIN_W = 320
const INLINE_BOARD_CANVAS_MIN_H = 340
function inlineBoardCanvasSize(boardEl, fixedViewBox = '') {
  const vb = fixedViewBox ? fixedViewBox.split(/\s+/).map(Number) : null
  if (vb && vb[2] > 0 && vb[3] > 0) return { w: Math.round(vb[2]), h: Math.round(vb[3]) }
  let width = 0
  try { width = boardEl?.getBoundingClientRect?.().width || 0 } catch (_) { width = 0 }
  const w = Math.max(INLINE_BOARD_CANVAS_MIN_W, Math.round(width > 40 ? width - 18 : 560))
  return { w, h: INLINE_BOARD_CANVAS_MIN_H }
}

/** 平移画布：改 viewBox 原点实现（背景/网格随视口延展铺满，避免 SVG 位移后露出空白画布边带） */
function applyInlineBoardPan(svg, panPx, zoomScale = 1) {
  if (!svg) return
  const baseRaw = svg.dataset.baseVb || svg.getAttribute('viewBox') || ''
  const base = baseRaw.split(/\s+/).map(Number)
  if (!(base[2] > 0 && base[3] > 0)) return
  const z = zoomScale > 0 ? zoomScale : 1
  const px = Number(panPx?.x) || 0
  const py = Number(panPx?.y) || 0
  if (!px && !py) {
    svg.setAttribute('viewBox', `${base[0]} ${base[1]} ${base[2]} ${base[3]}`)
    svg.querySelectorAll('.inb-pan-bg').forEach((n) => n.remove())
    return
  }
  const ox = base[0] - px / z
  const oy = base[1] - py / z
  svg.setAttribute('viewBox', `${ox.toFixed(2)} ${oy.toFixed(2)} ${base[2]} ${base[3]}`)
  let g = svg.querySelector('.inb-pan-bg')
  if (!g) {
    const directRects = Array.from(svg.children).filter((el) => el.tagName.toLowerCase() === 'rect')
    const bgFill = directRects[0]?.getAttribute('fill') || ''
    const gridFill = directRects[1]?.getAttribute('fill') || ''
    g = document.createElementNS(INLINE_SVG_NS, 'g')
    g.setAttribute('class', 'inb-pan-bg')
    g.setAttribute('pointer-events', 'none')
    const add = (fill) => {
      if (!fill) return
      const r = document.createElementNS(INLINE_SVG_NS, 'rect')
      r.setAttribute('fill', fill)
      g.appendChild(r)
    }
    add(bgFill)
    if (gridFill.startsWith('url(')) add(gridFill)
    const defs = svg.querySelector('defs')
    if (defs?.nextSibling) svg.insertBefore(g, defs.nextSibling)
    else svg.insertBefore(g, svg.firstChild)
  }
  for (const r of Array.from(g.children)) {
    r.setAttribute('x', ox.toFixed(2))
    r.setAttribute('y', oy.toFixed(2))
    r.setAttribute('width', String(base[2]))
    r.setAttribute('height', String(base[3]))
  }
}
/** 对齐参考线（节点 / 连线拖动吸附时展示，随 SVG 重绘一起刷新） */
function renderInlineBoardGuides(svg, guides) {
  if (!svg || !guides?.length) return
  const g = document.createElementNS(INLINE_SVG_NS, 'g')
  g.setAttribute('class', 'inl-board-guides')
  g.setAttribute('pointer-events', 'none')
  for (const ln of guides) {
    const l = document.createElementNS(INLINE_SVG_NS, 'line')
    l.setAttribute('x1', String(ln.x1))
    l.setAttribute('y1', String(ln.y1))
    l.setAttribute('x2', String(ln.x2))
    l.setAttribute('y2', String(ln.y2))
    l.setAttribute('class', 'inl-board-guide')
    g.appendChild(l)
  }
  svg.appendChild(g)
}
/** 对齐吸附参考线范围（全部图形外扩 28） */
function inlineBoardGuideBounds(board) {
  const nodes = board?.nodes || []
  if (!nodes.length) return null
  const minX = Math.min(...nodes.map((n) => Number(n.x) || 0)) - 28
  const maxX = Math.max(...nodes.map((n) => (Number(n.x) || 0) + (Number(n.w) || 0))) + 28
  const minY = Math.min(...nodes.map((n) => Number(n.y) || 0)) - 28
  const maxY = Math.max(...nodes.map((n) => (Number(n.y) || 0) + (Number(n.h) || 0))) + 28
  return { minX, maxX, minY, maxY }
}
/** 屏幕坐标 → 画板世界坐标（含当前 viewBox 平移/缩放） */
function inlineBoardWorldPoint(boardEl, clientX, clientY) {
  const svg = boardEl?.querySelector?.('svg')
  if (!svg) return null
  const r = svg.getBoundingClientRect()
  const v = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number)
  if (!r.width || !r.height || !(v[2] > 0) || !(v[3] > 0)) return null
  return {
    x: v[0] + (clientX - r.left) * (v[2] / r.width),
    y: v[1] + (clientY - r.top) * (v[3] / r.height),
    scale: r.width / v[2],
  }
}
/** 指针是否落在图形边缘附近（世界坐标容差）：命中返回 { side, t }，否则返回最近边锚点 */
function inlineBoardAnchorAt(node, wx, wy, margin = 48) {
  if (wx < node.x - margin || wx > node.x + node.w + margin || wy < node.y - margin || wy > node.y + node.h + margin) return null
  const dists = [
    { side: 'top', d: Math.abs(wy - node.y) },
    { side: 'bottom', d: Math.abs(wy - (node.y + node.h)) },
    { side: 'left', d: Math.abs(wx - node.x) },
    { side: 'right', d: Math.abs(wx - (node.x + node.w)) },
  ]
  let best = dists[0]
  for (const it of dists) if (it.d < best.d) best = it
  if (best.d > margin) return null
  const raw = best.side === 'top' || best.side === 'bottom'
    ? (wx - node.x) / Math.max(1, node.w)
    : (wy - node.y) / Math.max(1, node.h)
  const t = Math.round(Math.min(0.98, Math.max(0.02, raw)) * 50) / 50
  return { side: best.side, t }
}
function inlineBoardNearestAnchor(node, wx, wy) {
  const dists = [
    { side: 'left', d: Math.abs(wx - node.x) },
    { side: 'right', d: Math.abs(wx - (node.x + node.w)) },
    { side: 'top', d: Math.abs(wy - node.y) },
    { side: 'bottom', d: Math.abs(wy - (node.y + node.h)) },
  ].sort((a, b) => a.d - b.d)
  const side = dists[0].side
  const raw = side === 'top' || side === 'bottom'
    ? (wx - node.x) / Math.max(1, node.w)
    : (wy - node.y) / Math.max(1, node.h)
  const t = Math.round(Math.min(0.98, Math.max(0.02, raw)) * 50) / 50
  return { side, t }
}

function renderInlineBoard(boardEl, board, selectedId = '', fixedViewBox = '', fixedOrigin = null, fixedScale = 0) {
  if (!boardEl || !board) return
  if (!boardEl.dataset.fxMarker) boardEl.dataset.fxMarker = `b${Math.random().toString(36).slice(2, 7)}`
  // 拖拽/缩放锁定期间取消布局归一化位移（原点=当前最小坐标），让图形严格跟随鼠标 1:1
  const nodeMin = board.nodes?.length
    ? {
        x: Math.min(...board.nodes.map((n) => Number(n.x) || 0)),
        y: Math.min(...board.nodes.map((n) => Number(n.y) || 0)),
      }
    : null
  const zeroOrigin = fixedScale > 0 && nodeMin ? nodeMin : (fixedOrigin || nodeMin || undefined)
  const active = inlineBoard.el === boardEl
  const canvas = inlineBoardCanvasSize(boardEl, fixedViewBox)
  const svgHtml = boardSvg(board, {
    exactSize: true,
    scale: 1,
    markerId: boardEl.dataset.fxMarker || inlineBoard.markerId || `b${Math.random().toString(36).slice(2, 7)}`,
    themed: true,
    fx: !inlineBoard.drag && !inlineBoard.edgeDrag && !inlineBoard.reconnect,
    selectedId: readOnly.value ? undefined : (selectedId || undefined),
    selectedEdgeIndex: active && !readOnly.value ? inlineBoard.selectedEdgeIndex : -1,
    canvasW: canvas.w,
    canvasH: canvas.h,
    edgeHit: !readOnly.value,
    fixedOrigin: zeroOrigin,
  })
  if (!svgHtml) return
  boardEl.innerHTML = svgHtml
  const svg = boardEl.querySelector('svg')
  if (svg) {
    svg.style.display = 'block'
    svg.style.maxWidth = 'none'
    // 拖拽期间锁定 viewBox 与像素缩放比，避免包围盒变化导致图形跟不上鼠标/松手回弹
    if (fixedViewBox) svg.setAttribute('viewBox', fixedViewBox)
    const zoomScale = fixedScale > 0 ? fixedScale : (active ? inlineBoard.zoom : 1)
    const vbStr = svg.getAttribute('viewBox') || ''
    const vb = vbStr.split(' ').map(Number)
    if (vb && vb[2] > 0 && vb[3] > 0) {
      const pxW = Math.round(vb[2] * zoomScale)
      const pxH = Math.round(vb[3] * zoomScale)
      svg.setAttribute('width', `${pxW}px`)
      svg.setAttribute('height', `${pxH}px`)
      svg.style.width = `${pxW}px`
      svg.style.height = `${pxH}px`
      svg.dataset.baseVb = vbStr
      svg.style.transform = ''
      // 平移：viewBox 位移（画布背景随视口延展，始终连贯）；未选中的画板按已保存平移量展示
      if (!fixedViewBox) {
        const viewPan = active ? inlineBoard.pan : boardViewPan(board)
        applyInlineBoardPan(svg, viewPan, zoomScale)
      }
    }
    if (active && inlineBoard.guides?.length) renderInlineBoardGuides(svg, inlineBoard.guides)
  }
}

/** 文档渲染/撤销重做后：把所有画板块直接升级为完整画布（同尺寸 + 电流特效），无需点击选中 */
function upgradeInlineBoards(root) {
  if (!root) return
  const boards = root.querySelectorAll?.('.md-board') || []
  if (!boards.length) return
  inlineBoard.el = null
  inlineBoard.board = null
  inlineBoard.selectedId = ''
  inlineBoard.selectedEdgeIndex = -1
  inlineBoard.zoom = 1
  inlineBoard.pan = { x: 0, y: 0 }
  inlineBoard.edgeDrag = null
  inlineBoard.reconnect = null
  inlineBoard.guides = []
  for (const boardEl of boards) {
    const raw = boardEl.getAttribute('data-board') || ''
    if (!raw) continue
    let parsed = null
    try { parsed = parseBoard(raw) } catch (_) { parsed = null }
    if (!parsed) continue
    const board = positionedInlineBoard(parsed, boardEl)
    if (!board) continue
    renderInlineBoard(boardEl, board, '')
  }
}

function clearInlineBoardSelection() {
  const el = inlineBoard.el
  const board = inlineBoard.board
  const had = !!inlineBoard.selectedId || inlineBoard.selectedEdgeIndex >= 0 || !!(inlineBoard.pan?.x || inlineBoard.pan?.y)
  inlineBoard.el = null
  inlineBoard.board = null
  inlineBoard.selectedId = ''
  inlineBoard.selectedEdgeIndex = -1
  inlineBoard.zoom = 1
  inlineBoard.pan = { x: 0, y: 0 }
  inlineBoard.edgeDrag = null
  inlineBoard.reconnect = null
  inlineBoard.guides = []
  if (had && el?.isConnected && board) renderInlineBoard(el, board, '')
}

/** 点击画布空白：选中该画板并清除图形/连线选中（左键拖动不再平移画布，平移改为右键拖动） */
function selectInlineBoardBlank(boardEl) {
  if (readOnly.value) return
  hideBoardMenu()
  if (inlineBoard.el && inlineBoard.el !== boardEl) clearInlineBoardSelection()
  const first = inlineBoard.el !== boardEl
  inlineBoard.el = boardEl
  inlineBoard.board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
  if (first) {
    inlineBoard.zoom = 1
    inlineBoard.pan = boardViewPan(inlineBoard.board)
    inlineBoard.markerId = `b${Math.random().toString(36).slice(2, 7)}`
  }
  const hadSelection = !!inlineBoard.selectedId || inlineBoard.selectedEdgeIndex >= 0
  inlineBoard.selectedId = ''
  inlineBoard.selectedEdgeIndex = -1
  if (hadSelection || first) renderInlineBoard(boardEl, inlineBoard.board, '')
}

/** 右键拖动平移画布（仅右键拖动才平移；未拖动时由 contextmenu 决定是否弹菜单） */
function startInlineBoardRightPan(boardEl, event) {
  if (readOnly.value) return
  hideBoardMenu()
  if (inlineBoard.el && inlineBoard.el !== boardEl) clearInlineBoardSelection()
  if (inlineBoard.el !== boardEl) {
    inlineBoard.el = boardEl
    inlineBoard.board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
    inlineBoard.zoom = 1
    inlineBoard.pan = boardViewPan(inlineBoard.board)
    inlineBoard.markerId = `b${Math.random().toString(36).slice(2, 7)}`
  }
  if (!inlineBoard.board) {
    inlineBoard.board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
    inlineBoard.pan = boardViewPan(inlineBoard.board)
  }
  const start = { x: event.clientX, y: event.clientY, px: inlineBoard.pan.x, py: inlineBoard.pan.y, moved: false }
  const onMove = (e) => {
    if (!boardEl.isConnected) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 4) return
    if (!start.moved) {
      start.moved = true
      inlineBoard.suppressMenuUntil = Date.now() + 700
    }
    inlineBoard.pan = { x: start.px + dx, y: start.py + dy }
    const svg = boardEl.querySelector('svg')
    if (svg) {
      const vb = (svg.dataset.baseVb || svg.getAttribute('viewBox') || '').split(/\s+/).map(Number)
      const pxW = parseFloat(svg.style.width) || svg.getBoundingClientRect().width || 0
      const z = vb && vb[2] > 0 && pxW > 0 ? pxW / vb[2] : (inlineBoard.zoom || 1)
      applyInlineBoardPan(svg, inlineBoard.pan, z)
    }
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    inlineBoardCleanup = null
    if (start.moved && boardEl.isConnected && inlineBoard.el === boardEl && inlineBoard.board) {
      // 画布平移按用户拖动后的位置持久化（pinned：后续渲染不再重新居中）
      const prevView = inlineBoard.board.view && typeof inlineBoard.board.view === 'object' ? inlineBoard.board.view : {}
      const pan = { x: Math.round(Number(inlineBoard.pan.x) || 0), y: Math.round(Number(inlineBoard.pan.y) || 0) }
      const view = { ...prevView, pinned: true }
      if (pan.x || pan.y) view.pan = pan
      else delete view.pan
      inlineBoard.board = { ...inlineBoard.board, view }
      boardEl.setAttribute('data-board', serializeBoard(inlineBoard.board))
      renderInlineBoard(boardEl, inlineBoard.board, inlineBoard.selectedId)
      syncAfterRowChange(boardEl)
    }
  }
  inlineBoardCleanup = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

/** 选中画板后滚轮缩放画布内容（以指针位置为锚点） */
function onInlineBoardWheel(event) {
  if (readOnly.value) return
  const boardEl = event.target?.closest?.('.md-board')
  if (!boardEl || !editorRef.value?.contains(boardEl) || inlineBoard.el !== boardEl || inlineBoard.drag || inlineBoard.edgeDrag || inlineBoard.reconnect) return
  event.preventDefault()
  const oldZoom = inlineBoard.zoom || 1
  const next = Math.min(INLINE_BOARD_ZOOM_MAX, Math.max(INLINE_BOARD_ZOOM_MIN, Math.round((oldZoom + (event.deltaY < 0 ? 0.15 : -0.15)) * 100) / 100))
  if (next === oldZoom) return
  const rect = boardEl.getBoundingClientRect()
  const mx = event.clientX - rect.left + boardEl.scrollLeft
  const my = event.clientY - rect.top + boardEl.scrollTop
  inlineBoard.zoom = next
  if (inlineBoard.board) renderInlineBoard(boardEl, inlineBoard.board, inlineBoard.selectedId)
  boardEl.scrollLeft = Math.max(0, Math.round(mx * (next / oldZoom) - (event.clientX - rect.left)))
  boardEl.scrollTop = Math.max(0, Math.round(my * (next / oldZoom) - (event.clientY - rect.top)))
}

function startInlineBoardDrag(boardEl, nodeEl, event) {
  if (readOnly.value) return
  const board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
  if (!board) return
  const nodeId = nodeEl?.getAttribute('data-node-id') || ''
  const node = board.nodes.find((n) => String(n.id) === nodeId)
  if (!node || node.locked) return
  event.preventDefault()
  hideBoardMenu()
  if (inlineBoard.el && inlineBoard.el !== boardEl) clearInlineBoardSelection()
  if (inlineBoard.el !== boardEl) {
    inlineBoard.zoom = 1
    inlineBoard.pan = boardViewPan(board)
    inlineBoard.markerId = `b${Math.random().toString(36).slice(2, 7)}`
  }
  inlineBoard.el = boardEl
  inlineBoard.board = board
  inlineBoard.selectedId = nodeId
  inlineBoard.selectedEdgeIndex = -1
  renderInlineBoard(boardEl, board, nodeId)
  const svg = boardEl.querySelector('svg')
  const fixedViewBox = svg?.getAttribute('viewBox') || ''
  const vb = fixedViewBox.split(/\s+/).map(Number)
  const svgW = svg?.getBoundingClientRect().width || 0
  const unitScale = vb && vb[2] > 0 && svgW > 0 ? svgW / vb[2] : 1
  const fixedOrigin = {
    x: Math.min(...board.nodes.map((n) => Number(n.x) || 0)),
    y: Math.min(...board.nodes.map((n) => Number(n.y) || 0)),
  }
  inlineBoard.drag = {
    id: nodeId,
    sx: event.clientX,
    sy: event.clientY,
    ox: Number(node.x) || 0,
    oy: Number(node.y) || 0,
    scale: unitScale,
    fixedViewBox,
    fixedOrigin,
    moved: false,
  }
  document.body.style.userSelect = 'none'
  // 高频 pointermove 合并到每帧一次重绘（避免 20 次输入触发 20 次整棵 SVG 重建）
  let dragRaf = 0
  let pendingX = event.clientX
  let pendingY = event.clientY
  const applyDrag = () => {
    dragRaf = 0
    const d = inlineBoard.drag
    if (!d || !inlineBoard.el?.isConnected) return
    const dx = (pendingX - d.sx) / d.scale
    const dy = (pendingY - d.sy) / d.scale
    if (Math.hypot(dx, dy) > 2) d.moved = true
    const board = inlineBoard.board
    const n = board?.nodes.find((x) => String(x.id) === d.id)
    if (!n) return
    let nx = d.ox + dx
    let ny = d.oy + dy
    // 与画板编辑器一致的吸附：对齐其它图形（阈值 6 屏幕像素）+ 10px 网格
    const nodes = board.nodes || []
    const others = nodes.filter((x) => String(x.id) !== String(d.id))
    const th = 6 / (d.scale || 1)
    let bestX = null
    let bestY = null
    for (const o of others) {
      const oXs = [Number(o.x) || 0, (Number(o.x) || 0) + (Number(o.w) || 0) / 2, (Number(o.x) || 0) + (Number(o.w) || 0)]
      const oYs = [Number(o.y) || 0, (Number(o.y) || 0) + (Number(o.h) || 0) / 2, (Number(o.y) || 0) + (Number(o.h) || 0)]
      for (const mx of [nx, nx + n.w / 2, nx + n.w]) {
        for (const ox of oXs) {
          const diff = ox - mx
          if (Math.abs(diff) <= th && (!bestX || Math.abs(diff) < Math.abs(bestX.diff))) bestX = { diff, line: ox }
        }
      }
      for (const my of [ny, ny + n.h / 2, ny + n.h]) {
        for (const oy of oYs) {
          const diff = oy - my
          if (Math.abs(diff) <= th && (!bestY || Math.abs(diff) < Math.abs(bestY.diff))) bestY = { diff, line: oy }
        }
      }
    }
    if (bestX) nx += bestX.diff
    else nx = Math.round(nx / 10) * 10
    if (bestY) ny += bestY.diff
    else ny = Math.round(ny / 10) * 10
    n.x = Math.round(nx)
    n.y = Math.round(ny)
    const bounds = inlineBoardGuideBounds(board)
    inlineBoard.guides = []
    if (bounds) {
      if (bestX) inlineBoard.guides.push({ x1: Math.round(bestX.line), y1: bounds.minY, x2: Math.round(bestX.line), y2: bounds.maxY })
      if (bestY) inlineBoard.guides.push({ x1: bounds.minX, y1: Math.round(bestY.line), x2: bounds.maxX, y2: Math.round(bestY.line) })
    }
    renderInlineBoard(inlineBoard.el, board, inlineBoard.selectedId, d.fixedViewBox, d.fixedOrigin, d.scale)
  }
  const onMove = (e) => {
    const d = inlineBoard.drag
    if (!d || !inlineBoard.el?.isConnected) return
    pendingX = e.clientX
    pendingY = e.clientY
    if (!dragRaf) dragRaf = requestAnimationFrame(applyDrag)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (dragRaf) { cancelAnimationFrame(dragRaf); applyDrag() }
    document.body.style.userSelect = ''
    const d = inlineBoard.drag
    inlineBoard.drag = null
    inlineBoard.guides = []
    inlineBoardCleanup = null
    if (d?.moved && inlineBoard.el?.isConnected && inlineBoard.board) {
      // 标记为已手动调整：保存变更后的位置，重新渲染时不再自动居中
      inlineBoard.board = { ...inlineBoard.board, view: { ...(inlineBoard.board.view || {}), pinned: true } }
      inlineBoard.el.setAttribute('data-board', serializeBoard(inlineBoard.board))
      renderInlineBoard(inlineBoard.el, inlineBoard.board, inlineBoard.selectedId, '', d.fixedOrigin, d.scale)
      syncAfterRowChange(inlineBoard.el)
    }
  }
  inlineBoardCleanup = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

/** 文档内选中连接线并拖拽折线路径（调整 pathOffset；轻点仅选中并高亮） */
function startInlineBoardEdgeDrag(boardEl, edgeIndex, event) {
  if (readOnly.value) return
  const board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
  if (!board) return
  const idx = Number(edgeIndex)
  const edge = (board.edges || [])[idx]
  if (!edge) return
  event.preventDefault()
  hideBoardMenu()
  if (inlineBoard.el && inlineBoard.el !== boardEl) clearInlineBoardSelection()
  if (inlineBoard.el !== boardEl) {
    inlineBoard.zoom = 1
    inlineBoard.pan = boardViewPan(board)
    inlineBoard.markerId = `b${Math.random().toString(36).slice(2, 7)}`
  }
  inlineBoard.el = boardEl
  inlineBoard.board = board
  inlineBoard.selectedId = ''
  inlineBoard.selectedEdgeIndex = idx
  renderInlineBoard(boardEl, board, '')
  const svg = boardEl.querySelector('svg')
  const fixedViewBox = svg?.getAttribute('viewBox') || ''
  const vb = fixedViewBox.split(/\s+/).map(Number)
  const svgW = svg?.getBoundingClientRect().width || 0
  const scale = vb && vb[2] > 0 && svgW > 0 ? svgW / vb[2] : 1
  const fixedOrigin = {
    x: Math.min(...board.nodes.map((n) => Number(n.x) || 0)),
    y: Math.min(...board.nodes.map((n) => Number(n.y) || 0)),
  }
  inlineBoard.edgeDrag = {
    idx,
    sx: event.clientX,
    sy: event.clientY,
    ox: Number(edge.pathOffset?.x) || 0,
    oy: Number(edge.pathOffset?.y) || 0,
    scale,
    fixedViewBox,
    fixedOrigin,
    moved: false,
  }
  document.body.style.userSelect = 'none'
  let dragRaf = 0
  let pendingX = event.clientX
  let pendingY = event.clientY
  const applyDrag = () => {
    dragRaf = 0
    const d = inlineBoard.edgeDrag
    if (!d || !inlineBoard.el?.isConnected || !inlineBoard.board) return
    const dx = (pendingX - d.sx) / d.scale
    const dy = (pendingY - d.sy) / d.scale
    if (Math.hypot(dx, dy) > 2) d.moved = true
    const board = inlineBoard.board
    const cur = board?.edges?.[d.idx]
    if (!cur) return
    let nx = d.ox + dx
    let ny = d.oy + dy
    // 拖动折线/曲线时吸附其它图形对齐线（阈值 6 屏幕像素），与画板编辑器一致
    const from = board.nodes.find((n) => String(n.id) === String(cur.from))
    const to = board.nodes.find((n) => String(n.id) === String(cur.to))
    const th = 6 / (d.scale || 1)
    let baseMx = 0
    let baseMy = 0
    if (from && to) {
      try {
        const geo = edgeGeometry(from, to, cur.routing || 'elbow', { fromAnchor: cur.fromAnchor, toAnchor: cur.toAnchor })
        baseMx = geo.mx
        baseMy = geo.my
      } catch (_) { baseMx = 0; baseMy = 0 }
    }
    const others = (board.nodes || []).filter((n) => String(n.id) !== String(cur.from) && String(n.id) !== String(cur.to))
    let snapX = null
    let snapY = null
    if (Math.abs(dx) >= Math.abs(dy)) {
      const target = baseMx + nx
      for (const o of others) {
        for (const c of [o.x, o.x + o.w / 2, o.x + o.w]) {
          const diff = c - target
          if (Math.abs(diff) <= th && (!snapX || Math.abs(diff) < Math.abs(snapX.diff))) snapX = { diff, line: c }
        }
      }
      if (snapX) nx += snapX.diff
    } else {
      const target = baseMy + ny
      for (const o of others) {
        for (const c of [o.y, o.y + o.h / 2, o.y + o.h]) {
          const diff = c - target
          if (Math.abs(diff) <= th && (!snapY || Math.abs(diff) < Math.abs(snapY.diff))) snapY = { diff, line: c }
        }
      }
      if (snapY) ny += snapY.diff
    }
    cur.pathOffset = { x: Math.round(nx), y: Math.round(ny) }
    const bounds = inlineBoardGuideBounds(board)
    inlineBoard.guides = []
    if (bounds) {
      if (snapX) inlineBoard.guides.push({ x1: Math.round(snapX.line), y1: bounds.minY, x2: Math.round(snapX.line), y2: bounds.maxY })
      if (snapY) inlineBoard.guides.push({ x1: bounds.minX, y1: Math.round(snapY.line), x2: bounds.maxX, y2: Math.round(snapY.line) })
    }
    renderInlineBoard(inlineBoard.el, board, '', d.fixedViewBox, d.fixedOrigin, d.scale)
  }
  const onMove = (e) => {
    const d = inlineBoard.edgeDrag
    if (!d || !inlineBoard.el?.isConnected) return
    pendingX = e.clientX
    pendingY = e.clientY
    if (!dragRaf) dragRaf = requestAnimationFrame(applyDrag)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (dragRaf) { cancelAnimationFrame(dragRaf); applyDrag() }
    document.body.style.userSelect = ''
    const d = inlineBoard.edgeDrag
    inlineBoard.edgeDrag = null
    inlineBoard.guides = []
    inlineBoardCleanup = null
    if (d?.moved && inlineBoard.el?.isConnected && inlineBoard.board) {
      inlineBoard.board = { ...inlineBoard.board, view: { ...(inlineBoard.board.view || {}), pinned: true } }
      inlineBoard.el.setAttribute('data-board', serializeBoard(inlineBoard.board))
      renderInlineBoard(inlineBoard.el, inlineBoard.board, '', '', d.fixedOrigin, d.scale)
      syncAfterRowChange(inlineBoard.el)
    }
  }
  inlineBoardCleanup = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

/** 选中连线后拖拽端点重新连接图形（与画板编辑器端点重连同语义） */
function startInlineBoardReconnect(boardEl, edgeIndex, end, event) {
  if (readOnly.value) return
  const board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
  if (!board) return
  const idx = Number(edgeIndex)
  const edge = (board.edges || [])[idx]
  if (!edge) return
  event.preventDefault()
  event.stopPropagation?.()
  hideBoardMenu()
  inlineBoard.pan = boardViewPan(board)
  inlineBoard.el = boardEl
  inlineBoard.board = board
  inlineBoard.selectedId = ''
  inlineBoard.selectedEdgeIndex = idx
  renderInlineBoard(boardEl, board, '')
  const svg = boardEl.querySelector('svg')
  const fixedViewBox = svg?.getAttribute('viewBox') || ''
  const vb = fixedViewBox.split(/\s+/).map(Number)
  const svgW = svg?.getBoundingClientRect().width || 0
  const scale = vb && vb[2] > 0 && svgW > 0 ? svgW / vb[2] : 1
  const fixedOrigin = {
    x: Math.min(...board.nodes.map((n) => Number(n.x) || 0)),
    y: Math.min(...board.nodes.map((n) => Number(n.y) || 0)),
  }
  const reconnect = { idx, end: end === 'from' ? 'from' : 'to', scale, fixedViewBox, fixedOrigin, sx: event.clientX, sy: event.clientY, moved: false, previewId: '', previewAnchor: null }
  inlineBoard.reconnect = reconnect
  document.body.style.userSelect = 'none'
  const onMove = (e) => {
    const r = inlineBoard.reconnect
    if (!r || !inlineBoard.el?.isConnected) return
    if (Math.hypot(e.clientX - r.sx, e.clientY - r.sy) > 2) r.moved = true
    const board = inlineBoard.board
    const cur = board?.edges?.[r.idx]
    if (!cur) return
    const w = inlineBoardWorldPoint(boardEl, e.clientX, e.clientY)
    if (!w) return
    const otherId = String(r.end === 'from' ? cur.to : cur.from)
    const hits = (board.nodes || []).filter((n) => String(n.id) !== otherId
      && !['lane_divider_h', 'lane_divider_v', 'line'].includes(String(n.kind || ''))
      && w.x >= n.x - 8 && w.x <= n.x + n.w + 8 && w.y >= n.y - 8 && w.y <= n.y + n.h + 8)
    const hit = hits[hits.length - 1]
    if (!hit) return
    // 靠近目标图形边缘时吸附到最近边锚点（side + t），与画板编辑器端点重连一致
    const anchor = inlineBoardAnchorAt(hit, w.x, w.y, 48 / (w.scale || 1)) || inlineBoardNearestAnchor(hit, w.x, w.y)
    const sameNode = r.previewId === String(hit.id)
    const sameAnchor = r.previewAnchor && r.previewAnchor.side === anchor.side && r.previewAnchor.t === anchor.t
    if (sameNode && sameAnchor) return
    r.previewId = String(hit.id)
    r.previewAnchor = anchor
    if (r.end === 'from') { cur.from = String(hit.id); cur.fromAnchor = anchor }
    else { cur.to = String(hit.id); cur.toAnchor = anchor }
    renderInlineBoard(boardEl, board, '', r.fixedViewBox, r.fixedOrigin, r.scale)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    document.body.style.userSelect = ''
    const r = inlineBoard.reconnect
    inlineBoard.reconnect = null
    inlineBoardCleanup = null
    if (r?.previewId && inlineBoard.el?.isConnected && inlineBoard.board) {
      inlineBoard.board = { ...inlineBoard.board, view: { ...(inlineBoard.board.view || {}), pinned: true } }
      boardEl.setAttribute('data-board', serializeBoard(inlineBoard.board))
      renderInlineBoard(boardEl, inlineBoard.board, '', '', r.fixedOrigin, r.scale)
      syncAfterRowChange(boardEl)
    }
  }
  inlineBoardCleanup = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

function openBoardEditor(boardEl, anchorAfter = null) {
  const ed = editorRef.value
  boardEditorScrollSnap = captureDocScroll()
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

/** 画板关闭 / 应用后恢复文档焦点与光标，避免回到文档无可编辑光标；全程不改变文档滚动位置避免跳转 */
function captureDocScroll() {
  const ed = editorRef.value
  let scroller = null
  try { scroller = ed?.closest?.('[data-md-scroll]') || null } catch (_) { scroller = null }
  return {
    scroller,
    top: scroller ? scroller.scrollTop : 0,
    left: scroller ? scroller.scrollLeft : 0,
    winX: typeof window !== 'undefined' ? window.scrollX : 0,
    winY: typeof window !== 'undefined' ? window.scrollY : 0,
  }
}

function restoreDocScroll(snap) {
  if (!snap) return
  if (snap.scroller?.isConnected) {
    if (snap.scroller.scrollTop !== snap.top) snap.scroller.scrollTop = snap.top
    if (snap.scroller.scrollLeft !== snap.left) snap.scroller.scrollLeft = snap.left
  }
  if (typeof window !== 'undefined' && (window.scrollX !== snap.winX || window.scrollY !== snap.winY)) {
    try { window.scrollTo(snap.winX, snap.winY) } catch (_) { /* 忽略滚动恢复异常 */ }
  }
}

function focusEditorWithCaret(preferEl = null) {
  const ed = editorRef.value
  if (!ed) return
  const scrollSnap = captureDocScroll()
  try { ed.focus({ preventScroll: true }) } catch (_) { ed.focus() }
  const finish = () => {
    restoreDocScroll(scrollSnap)
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => restoreDocScroll(scrollSnap))
  }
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
        finish()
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
  finish()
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
  restoreDocScroll(boardEditorScrollSnap)
  boardEditorScrollSnap = null
  restoreEditorFocusAfterBoard()
}

/** 把画板渲染为文档内的只读块（内容随 data-board 保存，编辑时再打开画板编辑器） */
function buildBoardElement(board) {
  const el = document.createElement('div')
  el.className = 'md-board is-just-inserted'
  el.setAttribute('contenteditable', 'false')
  el.setAttribute('data-board', serializeBoard(board))
  // 单一容器内渲染 SVG：与画板编辑器同款电流流线，默认 1:1 尺寸（不再拉伸占满文档宽度）
  // 默认图形按画布居中展示；已手动调整过的画板（view.pinned）按保存坐标展示
  const canvas = inlineBoardCanvasSize(null)
  const renderBoard = positionedInlineBoard(board, null)
  const nodes = renderBoard?.nodes || []
  const fixedOrigin = nodes.length
    ? {
        x: Math.min(...nodes.map((n) => Number(n.x) || 0)),
        y: Math.min(...nodes.map((n) => Number(n.y) || 0)),
      }
    : undefined
  el.innerHTML = boardSvg(renderBoard, { exactSize: true, scale: 1, markerId: `b${Math.random().toString(36).slice(2, 7)}`, themed: true, fx: true, canvasW: canvas.w, canvasH: canvas.h, edgeHit: true, fixedOrigin })
  const svg = el.querySelector('svg')
  if (svg) {
    const vb = svg.getAttribute('viewBox')?.split(' ').map(Number)
    const w = Math.round((vb?.[2] || 300) * (inlineBoard.zoom || 1))
    const h = Math.round((vb?.[3] || 180) * (inlineBoard.zoom || 1))
    svg.setAttribute('width', `${w}px`)
    svg.setAttribute('height', `${h}px`)
    svg.style.display = 'block'
    svg.style.maxWidth = 'none'
    svg.style.width = `${w}px`
    svg.style.height = `${h}px`
  }
  const tid = setTimeout(() => { inlineBoardTimers.delete(tid); el.classList.remove('is-just-inserted') }, 650)
  inlineBoardTimers.add(tid)
  return el
}

/** 在指定块附近自动插入一个真实画板块（带默认中心主题，展示内容后可直接操作），并同步草稿与自动保存 */
function insertBoardAt(anchor = null, after = true) {
  const ed = editorRef.value
  if (!ed) return null
  const el = buildBoardElement(createBoard('mind', '中心主题'))
  const base = anchor && ed.contains(anchor) ? (topLevelBlockOf(ed, anchor) || anchor) : null
  const spacer = document.createElement('p')
  spacer.innerHTML = '<br>'
  if (base) {
    if (after) {
      base.insertAdjacentElement('afterend', el)
      el.insertAdjacentElement('afterend', spacer)
    } else {
      base.insertAdjacentElement('beforebegin', el)
      el.insertAdjacentElement('afterend', spacer)
    }
  } else {
    ed.appendChild(el)
    ed.appendChild(spacer)
  }
  syncAfterRowChange(el)
  return el
}

function applyBoard(board) {
  const ed = editorRef.value
  boardEditor.open = false
  if (!ed || !board?.nodes?.length) {
    boardEditor.target = null
    boardEditor.anchorAfter = null
    restoreDocScroll(boardEditorScrollSnap)
    boardEditorScrollSnap = null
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
  restoreDocScroll(boardEditorScrollSnap)
  boardEditorScrollSnap = null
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
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,pre,.md-board,.md-doc-table,.md-mermaid')) ed.innerHTML = '<p><br></p>'
  syncFromEditorImmediate()
  let focusTarget = nextSibling && ed.contains(nextSibling) && !nextSibling.classList.contains('md-board') && !nextSibling.classList.contains('md-doc-table') ? nextSibling : null
  if (!focusTarget) {
    const last = ed.lastElementChild
    if (!last || last.classList.contains('md-board') || last.classList.contains('md-doc-table')) {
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
  const nodeId = boardMenu.nodeId
  hideBoardMenu()
  if (action === 'delete-node') {
    const board = inlineBoard.board
    const el = inlineBoard.el
    inlineBoard.selectedId = ''
    inlineBoard.selectedEdgeIndex = -1
    if (!board || !el?.isConnected || !nodeId) return
    board.nodes = (board.nodes || []).filter((n) => String(n.id) !== nodeId)
    board.edges = (board.edges || []).filter((e) => String(e.from) !== nodeId && String(e.to) !== nodeId)
    el.setAttribute('data-board', serializeBoard(board))
    renderInlineBoard(el, board, '')
    syncAfterRowChange(el)
    flashNotice('已删除选中图形')
    return
  }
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
  const docTable = el.closest?.('.md-doc-table')
  if (docTable && ed.contains(docTable)) return docTable
  const table = el.closest?.('table')
  if (table && ed.contains(table)) return table
  const highlight = el.closest?.('.md-highlight')
  if (highlight && ed.contains(highlight)) return highlight
  const block = el.closest?.(ROW_TAGS_SELECTOR)
  if (!block || block === ed || !ed.contains(block)) return null
  return block
}

function cancelRowPlusHide() {
  if (rowPlusHideTimer) {
    clearTimeout(rowPlusHideTimer)
    rowPlusHideTimer = null
  }
}

function hideRowInsertMenu() {
  rowInsertMenu.visible = false
  rowInsertMenu.block = null
  rowInsertMenu.pickerLeft = false
  closeTablePicker()
}

function hideRowPlusMenu(hideLead = true) {
  cancelRowPlusHide()
  hideRowInsertMenu()
  rowPlus.visible = false
  rowPlus.block = null
  editorRef.value?.querySelectorAll?.('.is-lead-selected').forEach((el) => el.classList.remove('is-lead-selected'))
  if (hideLead) hideLeadMenu()
}

function scheduleRowPlusHide() {
  cancelRowPlusHide()
  // 操作菜单持续展示：菜单打开期间不因鼠标移开而隐藏
  if (leadMenu.visible || rowInsertMenu.visible) return
  rowPlusHideTimer = window.setTimeout(() => {
    rowPlusHideTimer = null
    hideRowPlusMenu(false)
  }, 140)
}

function resolveHoveredRowBlock(ed, event) {
  let block = resolveRowBlock(ed, event.target)
  if (!block) {
    const under = document.elementFromPoint?.(event.clientX, event.clientY)
    block = resolveRowBlock(ed, under)
  }
  if (!block && typeof document.caretRangeFromPoint === 'function') {
    try {
      const caret = document.caretRangeFromPoint(event.clientX, event.clientY)
      if (caret && ed.contains(caret.startContainer)) block = resolveRowBlock(ed, caret.startContainer)
    } catch (_) {
      /* 忽略坐标定位异常 */
    }
  }
  return block
}

function onEditorMouseMove(event) {
  if (readOnly.value) {
    if (rowPlus.visible) hideRowPlusMenu()
    return
  }
  const ed = editorRef.value
  if (!ed || event.buttons || rowInsertMenu.visible || leadMenu.visible) return
  const block = resolveHoveredRowBlock(ed, event)
  if (!block) {
    scheduleRowPlusHide()
    return
  }
  cancelRowPlusHide()
  const rect = block.getBoundingClientRect()
  rowPlus.block = block
  // 行首按钮与正文块保留约 10px 间距，避免按钮边框与表格/代码块/画板的左侧边框或选中描边重合
  rowPlus.left = Math.max(4, Math.min(rect.left - 36, window.innerWidth - 30))
  rowPlus.top = Math.max(6, Math.min(rect.top + 3, window.innerHeight - 30))
  applyLeadIconForBlock(block)
  rowPlus.visible = true
}

/** 根据块类型刷新行首悬浮按钮：空行 → ＋；有内容行 → 块类型图标（T / H1..H6 / 画板 / 图片 / 表格） */
function applyLeadIconForBlock(block) {
  leadIcon.mode = 'insert'
  leadIcon.kind = 'text'
  leadIcon.text = '＋'
  leadIcon.title = '在下方插入内容'
  if (!block) return
  if (!isBlankRowBlock(block)) {
    const info = detectBlockLeadInfo(block)
    leadIcon.mode = 'block'
    leadIcon.kind = info.kind
    leadIcon.text = info.text
    leadIcon.title = info.title
  }
}

/** 识别行块类型 → 行首图标文案 / 操作栏模式 / 标题 */
function detectBlockLeadInfo(block) {
  if (!block) return { kind: 'text', text: 'T', title: '文本操作' }
  const tag = block.tagName
  if (tag === 'P' || tag === 'DIV') {
    if (block.querySelector('img')) return { kind: 'image', text: '图', title: '图片操作' }
    if (block.classList.contains('md-doc-table')) return { kind: 'table', text: '▦', title: '表格操作' }
    if (block.classList.contains('md-board')) return { kind: 'board', text: '▦', title: '画板操作' }
    if (block.classList.contains('md-mermaid')) return { kind: 'textdraw', text: '◇', title: '文本绘图操作' }
    return { kind: 'text', text: 'T', title: '文本操作' }
  }
  if (/^H[1-6]$/.test(tag)) return { kind: 'heading', text: tag.toUpperCase(), title: '标题操作' }
  if (tag === 'LI' || tag === 'UL' || tag === 'OL') return { kind: 'text', text: 'T', title: '列表操作' }
  if (tag === 'BLOCKQUOTE') return { kind: 'text', text: '❝', title: '引用操作' }
  if (tag === 'PRE') return { kind: 'text', text: '</>', title: '代码块操作' }
  if (tag === 'TABLE') return { kind: 'table', text: '▦', title: '表格操作' }
  if (tag === 'HR') return { kind: 'text', text: '—', title: '分割线操作' }
  if (block.classList?.contains('md-board')) return { kind: 'board', text: '▦', title: '画板操作' }
  if (block.classList?.contains('md-doc-table')) return { kind: 'table', text: '▦', title: '表格操作' }
  if (block.classList?.contains('md-mermaid')) return { kind: 'textdraw', text: '◇', title: '文本绘图操作' }
  if (block.classList?.contains('md-highlight')) return { kind: 'text', text: 'T', title: '文本操作' }
  return { kind: 'text', text: 'T', title: '文本操作' }
}

/** 行首图标点击：文本/标题/表格/画板/图片/文本绘图 → 对应分组操作菜单（菜单持续展示） */
function onLeadIconClick() {
  const block = rowPlus.block
  const ed = editorRef.value
  if (!ed || !block || !block.isConnected || !ed.contains(block)) {
    hideLeadMenu()
    return
  }
  const info = detectBlockLeadInfo(block)
  if (info.kind === 'heading') {
    openLeadMenu('heading', block, info.text, info.title)
    return
  }
  if (info.kind === 'table') {
    const top = topLevelBlockOf(ed, block) || block
    openLeadMenu('table', top, info.text, info.title)
    return
  }
  if (info.kind === 'text') {
    openLeadMenu('text', block, info.text, info.title)
    return
  }
  const top = topLevelBlockOf(ed, block) || block
  openLeadMenu('block', top, info.text, info.title)
}

function detectLeadInlineState(block) {
  const state = { bold: false, italic: false, underline: false, strike: false }
  if (!block) return state
  const html = block.innerHTML || ''
  state.bold = /<(strong|b)[\s>]/i.test(html)
  state.italic = /<(em|i)[\s>]/i.test(html)
  state.underline = /<u[\s>]/i.test(html)
  state.strike = /<(del|s|strike)[\s>]/i.test(html)
  return state
}

function clearLeadBlockHighlight() {
  const ed = editorRef.value
  if (leadMenu.block) leadMenu.block.classList?.remove('is-lead-selected')
  ed?.querySelectorAll?.('.is-lead-selected').forEach((el) => el.classList.remove('is-lead-selected'))
}

function openLeadMenu(mode, block, kind, kindLabel) {
  const ed = editorRef.value
  if (!ed || !block) return
  clearLeadBlockHighlight()
  hideRowBar()
  hideImageMenu()
  leadMenu.mode = mode
  leadMenu.block = block
  leadMenu.kindLabel = kindLabel || ''
  leadMenu.visible = true
  block.classList?.add('is-lead-selected')
  applyBlockFontStyle(block)
  leadMenu.fontSize = block.getAttribute('data-md-font-size') || detectLeadFontSize(block) || '14'
  leadMenu.fontFamily = block.getAttribute('data-md-font-family') || ''
  leadMenu.fontColor = block.getAttribute('data-md-font-color') || ''
  leadMenu.heading = /^H[1-6]$/.test(block.tagName) ? block.tagName.toLowerCase() : ''
  leadMenu.align = block.getAttribute('data-md-align') || ''
  const inlineState = detectLeadInlineState(block)
  leadMenu.bold = inlineState.bold
  leadMenu.italic = inlineState.italic
  leadMenu.underline = inlineState.underline
  leadMenu.strike = inlineState.strike
  if (mode === 'table') {
    try { leadMenu.tableHeader = readDocTableModel(block).header === true } catch (_) { leadMenu.tableHeader = false }
  }
  const anchorRect = block.getBoundingClientRect()
  const barWidth = mode === 'text' ? 560 : mode === 'table' ? 460 : mode === 'heading' ? 440 : 420
  const barHeight = mode === 'text' ? 116 : mode === 'block' ? 44 : 84
  leadMenu.left = Math.max(8, Math.min(anchorRect.left, window.innerWidth - barWidth - 8))
  leadMenu.top = Math.max(8, Math.min(anchorRect.top - barHeight - 8, window.innerHeight - barHeight - 8))
  ed.dataset.lastLeadMenuTop = String(leadMenu.top)
}

function hideLeadMenu() {
  clearLeadBlockHighlight()
  leadMenu.visible = false
  leadMenu.block = null
}

/** 检测块字号（行内 style.fontSize → 计算样式 → 默认 14） */
function detectLeadFontSize(block) {
  if (!block) return ''
  let size = ''
  try {
    size = block.style?.fontSize || ''
    if (!size) {
      const span = block.querySelector?.('[style*="font-size"]')
      size = span?.style?.fontSize || ''
    }
  } catch (_) { /* 忽略样式读取异常 */ }
  if (size) return String(parseInt(size, 10))
  try {
    const cs = window.getComputedStyle(block)
    if (cs?.fontSize) return String(parseInt(cs.fontSize, 10))
  } catch (_) { /* 忽略计算样式异常 */ }
  return ''
}

/** 文本操作栏：字体 —— 同时写入 data-md-font-family 与内联样式，立刻生效且序列化保留 */
function onLeadFontFamily(family) {
  const block = leadMenu.block
  const ed = editorRef.value
  if (!ed || !block || !ed.contains(block)) return
  applyFocusedBlockFont(block, 'family', family)
  leadMenu.fontFamily = family || ''
  flashNotice(family ? '字体已更新' : '已恢复默认字体')
}

/** 文本操作栏：字号 —— 同时写入 data-md-font-size 与内联样式，立刻生效且刷新后仍保留 */
function onLeadFontSize(size) {
  const block = leadMenu.block
  const ed = editorRef.value
  if (!ed || !block || !ed.contains(block)) return
  const n = Math.max(10, Math.min(72, Number(size) || 14))
  applyFocusedBlockFont(block, 'size', n)
  leadMenu.fontSize = String(n)
  flashNotice(`字号已设为 ${n}`)
}

/** 文本操作栏：字体颜色 —— 同时写入 data-md-font-color 与内联样式，立刻生效且刷新后仍保留 */
function onLeadColor(color) {
  const block = leadMenu.block
  const ed = editorRef.value
  if (!ed || !block || !ed.contains(block)) return
  applyFocusedBlockFont(block, 'color', color)
  leadMenu.fontColor = color
  flashNotice('字体颜色已更新')
}

/** 表格操作菜单：表格填充色 —— 应用到当前选中单元格（未选则全部单元格） */
function onLeadTableBg(color) {
  const wrap = leadMenu.block
  const ed = editorRef.value
  if (!ed || !wrap || !ed.contains(wrap)) return
  const t = readDocTableModel(wrap)
  const cells = tableSel.active ? tableSelectedCells() : []
  const targets = cells.length ? cells : docTableRenderCells(t).map((c) => ({ r: c.r, c: c.c }))
  const styles = { ...(t.cellStyles || {}) }
  for (const { r, c } of targets) {
    const key = `${r}-${c}`
    const s = { ...(styles[key] || {}) }
    if (!color || color === '#ffffff') delete s.bg
    else s.bg = color
    if (Object.keys(s).length) styles[key] = s
    else delete styles[key]
  }
  writeDocTableModel(wrap, { ...t, cellStyles: styles })
  positionDocTableToolbar()
  flashNotice('表格背景色已更新')
  hideLeadMenu()
}

/** 行首操作栏动作：按模式执行分组操作，执行后自动关闭菜单 */
async function onLeadAction(action) {
  const ed = editorRef.value
  if (!ed) return
  // 行前「插入画板」在文本/标题/表格/块各模式通用：先在对应行下方自动插入真实画板，再展示画板内容
  if (action === 'insert-board') {
    const base = leadMenu.block && ed.contains(leadMenu.block) ? (topLevelBlockOf(ed, leadMenu.block) || leadMenu.block) : null
    hideLeadMenu()
    const created = insertBoardAt(base, true)
    if (created) {
      openBoardEditor(created)
      flashNotice('已插入画板并打开编辑')
    }
    return
  }
  const block = leadMenu.block
  if (!block || !ed.contains(block)) {
    hideLeadMenu()
    return
  }
  const mode = leadMenu.mode
  if (mode === 'text' || mode === 'heading') {
    switch (action) {
      case 'heading-h1':
      case 'heading-h2':
      case 'heading-h3':
      case 'heading-h4':
      case 'heading-h5':
      case 'heading-h6': {
        const tag = action.replace('heading-', '')
        const next = replaceBlockTag(block, tag)
        if (next) {
          syncAfterRowChange(next)
          leadMenu.block = next
          leadMenu.heading = tag
          clearLeadBlockHighlight()
          next.classList?.add('is-lead-selected')
          applyBlockFontStyle(next)
          onRowFeedback(`已切换为${tag === 'p' ? '正文' : '标题 ' + tag.slice(1)}`)
        }
        return
      }
      case 'bold':
      case 'italic':
      case 'underline':
      case 'strike': {
        applyLeadInlineFormat(block, action)
        onRowFeedback('文字样式已更新')
        return
      }
      case 'clear-format': {
        clearLeadBlockFormat(block)
        leadMenu.fontSize = detectLeadFontSize(block) || '14'
        leadMenu.fontFamily = ''
        leadMenu.fontColor = ''
        leadMenu.align = ''
        leadMenu.bold = false
        leadMenu.italic = false
        leadMenu.underline = false
        leadMenu.strike = false
        onRowFeedback('已清除格式')
        return
      }
      case 'list-ul':
      case 'list-ol': {
        const next = toggleList(block, action === 'list-ol' ? 'ol' : 'ul')
        if (next) {
          syncAfterRowChange(next)
          leadMenu.block = next
          clearLeadBlockHighlight()
          next.classList?.add('is-lead-selected')
        }
        onRowFeedback('列表已更新')
        return
      }
      case 'indent': {
        applyLeadIndent(block, 1)
        onRowFeedback('已增加缩进')
        return
      }
      case 'outdent': {
        applyLeadIndent(block, -1)
        onRowFeedback('已减少缩进')
        return
      }
      case 'align-left':
      case 'align-center':
      case 'align-right': {
        applyLeadAlign(block, action.replace('align-', ''))
        leadMenu.align = block.getAttribute('data-md-align') || ''
        onRowFeedback('对齐已更新')
        return
      }
      case 'insert-above':
      case 'insert-below': {
        const top = topLevelBlockOf(ed, block) || block
        const node = action === 'insert-above' ? insertParagraphBeforeBlock(top) : insertParagraphAfterBlock(top)
        hideLeadMenu()
        syncAfterRowChange(node)
        scrollAndCaretAtBlock(node)
        flashNotice('已插入段落')
        return
      }
      case 'copy': {
        const md = blockMarkdown(block)
        const ok = await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'line'
        onRowFeedback(ok ? '已复制' : '复制失败')
        flashNotice(ok ? '已复制该行内容' : '复制失败，请检查剪贴板权限', !ok)
        hideLeadMenu()
        return
      }
      case 'cut': {
        const md = blockMarkdown(block)
        await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'line'
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已剪切该行内容')
        return
      }
      case 'delete': {
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已删除该行')
        return
      }
      default:
        break
    }
  } else if (mode === 'table') {
    switch (action) {
      case 'row-add': {
        tableMenu.wrap = block
        tableAddRow()
        onRowFeedback('已增加一行')
        return
      }
      case 'row-del': {
        tableMenu.wrap = block
        tableDelRow()
        onRowFeedback('已删除一行')
        return
      }
      case 'col-add': {
        tableMenu.wrap = block
        tableAddCol()
        onRowFeedback('已增加一列')
        return
      }
      case 'col-del': {
        tableMenu.wrap = block
        tableDelCol()
        onRowFeedback('已删除一列')
        return
      }
      case 'merge': {
        tableMenu.wrap = block
        if (!tableSel.active) {
          tableSel.active = true
          tableSel.mode = 'cell'
          tableSel.multi = []
          tableSel.anchorR = 0
          tableSel.anchorC = 0
          tableSel.focusR = Math.min(1, readDocTableModel(block).rows - 1)
          tableSel.focusC = Math.min(1, readDocTableModel(block).cols - 1)
        }
        tableMergeCells()
        onRowFeedback('已合并单元格')
        return
      }
      case 'split': {
        tableMenu.wrap = block
        tableSplitCell()
        onRowFeedback('已拆分单元格')
        return
      }
      case 'header': {
        tableMenu.wrap = block
        tableToggleHeader()
        leadMenu.tableHeader = !!readDocTableModel(block).header
        onRowFeedback('表头设置已更新')
        return
      }
      case 'equal': {
        tableMenu.wrap = block
        tableEqualizeSelected()
        onRowFeedback('已均分列宽')
        return
      }
      case 'copy': {
        const md = blockMarkdown(block)
        const ok = await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'line'
        flashNotice(ok ? '已复制该表格' : '复制失败，请检查剪贴板权限', !ok)
        hideLeadMenu()
        return
      }
      case 'cut': {
        const md = blockMarkdown(block)
        await copyTextToClipboard(md)
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已剪切该表格')
        return
      }
      case 'delete': {
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已删除该表格')
        return
      }
      case 'insert-above':
      case 'insert-below': {
        const top = topLevelBlockOf(ed, block) || block
        const node = action === 'insert-above' ? insertParagraphBeforeBlock(top) : insertParagraphAfterBlock(top)
        hideLeadMenu()
        syncAfterRowChange(node)
        scrollAndCaretAtBlock(node)
        flashNotice('已插入段落')
        return
      }
      default:
        break
    }
  } else {
    switch (action) {
      case 'enter-board': {
        const el = topLevelBlockOf(ed, block) || block
        hideLeadMenu()
        if (el.isConnected && el.classList.contains('md-board')) {
          openBoardEditor(el)
          return
        }
        const created = insertBoardAt(el.isConnected ? el : null, true)
        if (created) {
          openBoardEditor(created)
          flashNotice('已插入画板并打开编辑')
        }
        return
      }
      case 'edit-source': {
        const el = topLevelBlockOf(ed, block) || block
        hideLeadMenu()
        openMermaidEdit(el)
        return
      }
      case 'copy': {
        const md = blockMarkdown(block)
        const ok = await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'line'
        onRowFeedback(ok ? '已复制' : '复制失败')
        flashNotice(ok ? '已复制该块内容' : '复制失败，请检查剪贴板权限', !ok)
        hideLeadMenu()
        return
      }
      case 'cut': {
        const md = blockMarkdown(block)
        await copyTextToClipboard(md)
        ed.dataset.lastCopied = md
        ed.dataset.lastCopiedScope = 'line'
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已剪切该块内容')
        return
      }
      case 'delete': {
        removeRowBlock(block)
        hideLeadMenu()
        flashNotice('已删除该块')
        return
      }
      case 'insert-above':
      case 'insert-below': {
        const top = topLevelBlockOf(ed, block) || block
        const node = action === 'insert-above' ? insertParagraphBeforeBlock(top) : insertParagraphAfterBlock(top)
        hideLeadMenu()
        syncAfterRowChange(node)
        if (node?.isConnected) {
          try { node.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch (_) {}
          placeCaretAtEnd(node)
        }
        flashNotice('已插入段落')
        return
      }
      default:
        break
    }
  }
  hideLeadMenu()
}

/** 文本/标题：切换块级加粗/斜体/下划线/删除线（整块包裹对应标签） */
function applyLeadInlineFormat(block, action) {
  if (!block) return
  const tagMap = { bold: 'strong', italic: 'em', underline: 'u', strike: 'del' }
  const tag = tagMap[action]
  if (!tag) return
  const stateMap = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strike' }
  const state = detectLeadInlineState(block)
  const active = state[stateMap[action]]
  const findTag = (el) => {
    const tags = action === 'bold' ? 'strong,b' : action === 'italic' ? 'em,i' : action === 'strike' ? 'del,s,strike' : 'u'
    return Array.from(el.children).find((c) => c.matches?.(tags))
  }
  if (active) {
    const found = findTag(block)
    if (found) {
      const parent = found.parentNode
      while (found.firstChild) parent.insertBefore(found.firstChild, found)
      found.remove()
    } else {
      // 兜底：移除内部对应标签
      block.querySelectorAll(action === 'bold' ? 'strong,b' : action === 'italic' ? 'em,i' : action === 'strike' ? 'del,s,strike' : 'u').forEach((el) => {
        el.replaceWith(...Array.from(el.childNodes))
      })
    }
  } else {
    const wrapper = document.createElement(tag)
    while (block.firstChild) wrapper.appendChild(block.firstChild)
    block.appendChild(wrapper)
  }
  const nextState = detectLeadInlineState(block)
  leadMenu[stateMap[action]] = nextState[stateMap[action]]
  syncAfterRowChange(block)
  flashNotice('文字样式已更新')
}

/** 清除格式：移除块级样式属性与行内格式标签 */
function clearLeadBlockFormat(block) {
  if (!block) return
  ;['data-md-font-size', 'data-md-font-color', 'data-md-font-family', 'data-md-align', 'data-md-indent'].forEach((attr) => block.removeAttribute(attr))
  applyBlockFontStyle(block)
  block.style.textAlign = ''
  block.style.marginLeft = ''
  block.querySelectorAll('strong,b,em,i,u,del,s,strike').forEach((el) => el.replaceWith(...Array.from(el.childNodes)))
  syncAfterRowChange(block)
  flashNotice('已清除格式')
}

/** 缩进：以 data-md-indent 记录层级（1-3），同时写内联 margin-left，渲染/序列化均保留 */
function applyLeadIndent(block, delta) {
  if (!block) return
  const target = block.tagName === 'LI' ? (block.closest('ul,ol') || block) : block
  const cur = Math.max(0, Number(target.getAttribute('data-md-indent')) || 0)
  const next = Math.min(3, Math.max(0, cur + delta))
  if (next === 0) target.removeAttribute('data-md-indent')
  else target.setAttribute('data-md-indent', String(next))
  if (target.style) target.style.marginLeft = next > 0 ? `${next * 24}px` : ''
  syncAfterRowChange(block)
  flashNotice(next > 0 ? `缩进 ${next} 级` : '已取消缩进')
}

/** 对齐：以 data-md-align 记录（left/center/right），同时写内联 text-align，渲染/序列化均保留 */
function applyLeadAlign(block, align) {
  if (!block) return
  const cur = block.getAttribute('data-md-align')
  const next = cur === align ? 'left' : align
  if (next === 'left') block.removeAttribute('data-md-align')
  else block.setAttribute('data-md-align', next)
  if (block.style) block.style.textAlign = next === 'left' ? '' : next
  syncAfterRowChange(block)
  flashNotice('对齐已更新')
}


/** 行首图标按下：按住即准备拖拽（移动超过阈值立即进入整块拖拽）；未移动松开则打开操作栏 */
function onLeadIconPointerDown(event) {
  if (readOnly.value) return
  const block = rowPlus.block
  const ed = editorRef.value
  if (!ed || !block || !block.isConnected || !ed.contains(block)) return
  if (leadDrag.active) return
  if (event.button === 1) return
  leadPointerDown = {
    x: event.clientX,
    y: event.clientY,
    block,
    moved: false,
  }
  window.addEventListener('pointermove', onLeadIconPointerMove)
  window.addEventListener('pointerup', onLeadIconPointerUp, { once: true })
  window.addEventListener('pointercancel', onLeadIconPointerUp, { once: true })
}

function onLeadIconPointerMove(event) {
  const pending = leadPointerDown
  if (!pending) return
  if (!pending.moved) {
    const dx = event.clientX - pending.x
    const dy = event.clientY - pending.y
    if (Math.hypot(dx, dy) > 4) {
      pending.moved = true
      leadPointerDown = null
      window.removeEventListener('pointermove', onLeadIconPointerMove)
      hideRowPlusMenu()
      startLeadDrag(pending.block, event)
    }
  }
}

function onLeadIconPointerUp() {
  window.removeEventListener('pointermove', onLeadIconPointerMove)
  if (leadDrag.active) return
  if (!leadPointerDown) return
  leadPointerDown = null
  onLeadIconClick()
}

const LEAD_DRAG_SCROLL_EDGE = 56
const LEAD_DRAG_SCROLL_MAX = 18
const LEAD_DRAG_OUTSIDE_PAD = 24

function leadDragScrollHostOf(ed) {
  try { return ed?.closest?.('[data-md-scroll]') || null } catch (_) { return null }
}

function setLeadDragBodyLock(on) {
  try {
    if (on) {
      leadDragBodyPrevStyle = {
        userSelect: document.body.style.userSelect,
        cursor: document.body.style.cursor,
      }
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'grabbing'
    } else if (leadDragBodyPrevStyle) {
      document.body.style.userSelect = leadDragBodyPrevStyle.userSelect || ''
      document.body.style.cursor = leadDragBodyPrevStyle.cursor || ''
      leadDragBodyPrevStyle = null
    }
  } catch (_) { /* 忽略样式锁定异常 */ }
}

function preventLeadDragContextMenu(event) {
  if (!leadDrag.active) return
  event.preventDefault()
  event.stopPropagation()
}

function leadDragSummary(blocks) {
  const n = blocks.length
  const title = (leadIcon.title || '内容块').replace(/操作$/, '') || '内容块'
  const text = (blocks[0]?.textContent || '').replace(/\s+/g, ' ').trim()
  if (n > 1) {
    return { label: `移动 ${n} 个内容块`, sub: text.slice(0, 24) || `${n} 个块`, icon: String(n) }
  }
  return { label: `移动${title}`, sub: text.slice(0, 24) || title, icon: leadIcon.text || '¶' }
}

function startLeadDrag(block, event) {
  const ed = editorRef.value
  if (!ed || !block || !block.isConnected || !ed.contains(block)) return
  if (leadDrag.active) return
  const range = getEditorSelectionRange(ed)
  const blocks = resolveDragBlocks(ed, block, range)
  if (!blocks.length) return
  const summary = leadDragSummary(blocks)
  leadDrag.active = true
  leadDrag.block = topLevelBlockOf(ed, block) || block
  leadDrag.blocks = blocks
  leadDrag.label = summary.label
  leadDrag.sub = summary.sub
  leadDrag.icon = summary.icon
  leadDrag.insideEditor = true
  leadDrag.slotIndex = 0
  leadDrag.noop = false
  leadDrag.dropTarget = null
  leadDrag.dropAfter = false
  leadDrag.scrollDir = 0
  leadDrag.lastClientX = Number.isFinite(event?.clientX) ? event.clientX : 0
  leadDrag.lastClientY = Number.isFinite(event?.clientY) ? event.clientY : 0
  rowPlus.visible = false
  hideLeadMenu()
  hideRowBar()
  blocks.forEach((el) => el.classList?.add('is-lead-selected'))
  setLeadDragBodyLock(true)
  updateLeadDragIndicator(event)
  window.addEventListener('pointermove', onLeadDragMove)
  window.addEventListener('pointerup', onLeadDragUp)
  window.addEventListener('pointercancel', onLeadDragUp)
  window.addEventListener('contextmenu', preventLeadDragContextMenu, true)
  if (typeof requestAnimationFrame === 'function') leadDragScrollRaf = requestAnimationFrame(leadDragScrollTick)
}

/** 计算落位指示线位置：仅在顶层块边界之间落槽（段前/段后/两块之间），实时跟随指针与自动滚动 */
function updateLeadDragIndicator(event) {
  const ed = editorRef.value
  if (!leadDrag.active || !ed) return
  const blocks = (leadDrag.blocks || []).filter((el) => el && el.isConnected && ed.contains(el))
  if (!blocks.length) return
  const host = leadDragScrollHostOf(ed)
  const hostRect = (host || ed).getBoundingClientRect()
  const cx = Number.isFinite(event?.clientX) ? event.clientX : leadDrag.lastClientX
  const cy = Number.isFinite(event?.clientY) ? event.clientY : leadDrag.lastClientY
  leadDrag.lastClientX = cx
  leadDrag.lastClientY = cy
  const ghostX = Math.max(8, Math.min(cx + 14, window.innerWidth - 196))
  const ghostY = Math.max(8, Math.min(cy + 12, window.innerHeight - 44))
  leadDrag.ghostX = ghostX
  leadDrag.ghostY = ghostY
  const inside = cx >= hostRect.left - LEAD_DRAG_OUTSIDE_PAD &&
    cx <= hostRect.right + LEAD_DRAG_OUTSIDE_PAD &&
    cy >= hostRect.top - LEAD_DRAG_OUTSIDE_PAD &&
    cy <= hostRect.bottom + LEAD_DRAG_OUTSIDE_PAD
  leadDrag.insideEditor = inside
  if (!inside) {
    leadDrag.noop = true
    leadDrag.dropTarget = null
    return
  }
  const layout = buildRemainingLayout(ed, blocks)
  const slot = computeDropSlot(layout, cy)
  leadDrag.slotIndex = slot.index
  leadDrag.lineTop = slot.indicatorTop == null ? 0 : slot.indicatorTop
  leadDrag.lineLeft = slot.indicatorLeft
  leadDrag.lineWidth = slot.indicatorWidth
  leadDrag.noop = !finalOrderForDrop(ed, blocks, slot.index).changed
}

/** 接近编辑器（滚动容器）上下边缘时按距离比例自动滚动，并实时刷新落位指示线 */
function leadDragScrollTick() {
  leadDragScrollRaf = 0
  if (!leadDrag.active) return
  const ed = editorRef.value
  const host = leadDragScrollHostOf(ed)
  let dir = 0
  if (host) {
    const r = host.getBoundingClientRect()
    const cx = leadDrag.lastClientX
    const cy = leadDrag.lastClientY
    const insideX = cx >= r.left - LEAD_DRAG_OUTSIDE_PAD && cx <= r.right + LEAD_DRAG_OUTSIDE_PAD
    if (insideX && leadDrag.insideEditor) {
      const maxScroll = Math.max(0, host.scrollHeight - host.clientHeight)
      if (cy >= r.bottom - LEAD_DRAG_SCROLL_EDGE && cy <= r.bottom + LEAD_DRAG_OUTSIDE_PAD && host.scrollTop < maxScroll - 0.5) {
        const ratio = Math.min(1, Math.max(0.15, (cy - (r.bottom - LEAD_DRAG_SCROLL_EDGE)) / LEAD_DRAG_SCROLL_EDGE))
        const step = Math.max(1, Math.ceil(LEAD_DRAG_SCROLL_MAX * ratio))
        host.scrollTop = Math.min(maxScroll, host.scrollTop + step)
        dir = 1
      } else if (cy <= r.top + LEAD_DRAG_SCROLL_EDGE && cy >= r.top - LEAD_DRAG_OUTSIDE_PAD && host.scrollTop > 0.5) {
        const ratio = Math.min(1, Math.max(0.15, ((r.top + LEAD_DRAG_SCROLL_EDGE) - cy) / LEAD_DRAG_SCROLL_EDGE))
        const step = Math.max(1, Math.ceil(LEAD_DRAG_SCROLL_MAX * ratio))
        host.scrollTop = Math.max(0, host.scrollTop - step)
        dir = -1
      }
    }
  }
  leadDrag.scrollDir = dir
  if (dir !== 0) updateLeadDragIndicator({ clientX: leadDrag.lastClientX, clientY: leadDrag.lastClientY })
  if (leadDrag.active && typeof requestAnimationFrame === 'function') {
    leadDragScrollRaf = requestAnimationFrame(leadDragScrollTick)
  }
}

function onLeadDragMove(event) {
  if (!leadDrag.active) return
  if (event.cancelable) {
    try { event.preventDefault() } catch (_) { /* 忽略 */ }
  }
  updateLeadDragIndicator(event)
}

/** 取消行首拖拽：移除监听、指示线与预览，不做任何 DOM 位移 */
function endLeadDragCleanup() {
  const ed = editorRef.value
  const blocks = leadDrag.blocks || []
  if (leadDragScrollRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(leadDragScrollRaf)
  }
  leadDragScrollRaf = 0
  leadDragScrollHost = null
  blocks.forEach((el) => el?.classList?.remove('is-lead-selected'))
  if (ed) {
    ed.querySelectorAll?.('.is-lead-selected').forEach((el) => {
      if (!leadMenu.visible || el !== leadMenu.block) el.classList.remove('is-lead-selected')
    })
  }
  leadDrag.active = false
  leadDrag.block = null
  leadDrag.blocks = []
  leadDrag.dropTarget = null
  leadDrag.dropAfter = false
  leadDrag.lineTop = 0
  leadDrag.lineLeft = 0
  leadDrag.lineWidth = 0
  leadDrag.slotIndex = 0
  leadDrag.insideEditor = true
  leadDrag.noop = false
  leadDrag.scrollDir = 0
  leadDrag.label = ''
  leadDrag.sub = ''
  leadDrag.icon = '¶'
  setLeadDragBodyLock(false)
  window.removeEventListener('pointermove', onLeadDragMove)
  window.removeEventListener('pointerup', onLeadDragUp)
  window.removeEventListener('pointercancel', onLeadDragUp)
  window.removeEventListener('contextmenu', preventLeadDragContextMenu, true)
  if (leadPointerDown) {
    leadPointerDown = null
  }
  window.removeEventListener('pointermove', onLeadIconPointerMove)
}

function onLeadDragUp(event) {
  if (!leadDrag.active) return
  const ed = editorRef.value
  const blocks = (leadDrag.blocks || []).filter((el) => el && el.isConnected && ed?.contains?.(el))
  const inside = leadDrag.insideEditor
  const slotIndex = leadDrag.slotIndex
  const cancelled = event?.type === 'pointercancel'
  endLeadDragCleanup()
  // 按 Esc / 拖出编辑器范围松手 / 指针被取消：直接取消，不改动文档
  if (cancelled || !inside || !ed || !blocks.length) return
  const result = moveBlocksInEditor(ed, blocks, slotIndex)
  if (!result.changed || !result.moved.length) return
  syncAfterRowChange(result.moved[0] || null)
  flashNotice(result.moved.length > 1 ? `已移动 ${result.moved.length} 个内容块` : '块已移动')
}

/** 兼容旧入口：把整块移动到目标块之前 / 之后，落位后同步草稿并自动保存 */
function moveLeadBlock(block, target, after) {
  const ed = editorRef.value
  if (!ed || !block || !target) return
  const moving = topLevelBlockOf(ed, block)
  const dest = topLevelBlockOf(ed, target)
  if (!moving || !dest || moving === dest || !ed.contains(moving) || !ed.contains(dest)) return
  const remaining = Array.from(ed.children || []).filter((el) => el !== moving)
  let slotIndex = after ? remaining.indexOf(dest) + 1 : remaining.indexOf(dest)
  if (slotIndex < 0) slotIndex = remaining.length
  const result = moveBlocksInEditor(ed, [moving], slotIndex)
  if (!result.changed) return
  syncAfterRowChange(moving)
  flashNotice('块已移动')
}

/** 行首悬浮块：悬停到操作菜单 / 行首图标区域的鼠标事件由菜单容器自行接管 */
function onEditorMouseLeave() {
  if (!rowInsertMenu.visible && !leadMenu.visible) scheduleRowPlusHide()
}

function openRowInsertMenu() {
  const ed = editorRef.value
  const block = rowPlus.block
  if (!ed || !block || !block.isConnected || !ed.contains(block)) {
    hideRowPlusMenu()
    return
  }
  hideRowBar()
  hideImageMenu()
  const insertTop = topLevelBlockOf(ed, block) || block
  ed.querySelectorAll('.is-lead-selected').forEach((el) => el.classList.remove('is-lead-selected'))
  insertTop.classList?.add('is-lead-selected')
  const menuW = 292
  const menuH = 380
  const pickerW = 216
  let left = rowPlus.left + 34
  if (left + menuW > window.innerWidth - 8) left = Math.max(8, rowPlus.left - menuW - 8)
  const pickerLeft = left + menuW + 10 + pickerW > window.innerWidth - 8
  rowInsertMenu.block = block
  rowInsertMenu.left = left
  rowInsertMenu.pickerLeft = pickerLeft
  rowInsertMenu.top = Math.max(8, Math.min(rowPlus.top - 8, window.innerHeight - menuH - 8))
  rowInsertMenu.visible = true
}

function isBlankRowBlock(block) {
  return !!block && block.tagName === 'P' && !block.textContent.trim() && !block.querySelector('img,hr,table,.md-board,.md-doc-table,.md-mermaid')
}

function rowInsertAnchor(block) {
  const ed = editorRef.value
  if (!ed || !block) return null
  if (block.tagName === 'LI') return block.closest('ul,ol') || block
  return topLevelBlockOf(ed, block)
}

/** 构建代码块节点：空代码块写入 <br> 保证占位行高与深色块初始样式一致（与写入正文后的样式相同） */
function createCodeBlockElement(text = '', lang = '') {
  const pre = document.createElement('pre')
  pre.setAttribute('data-lang', lang)
  const code = document.createElement('code')
  if (text) code.textContent = text
  else code.innerHTML = '<br>'
  pre.appendChild(code)
  return pre
}

function createRowInsertNode(kind, rows = 3, cols = 3) {  if (kind === 'text' || kind === 'link') {
    const p = document.createElement('p')
    if (kind === 'link') {
      const a = document.createElement('a')
      a.href = 'https://'
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.textContent = '链接文字'
      p.appendChild(a)
    } else {
      p.innerHTML = '<br>'
    }
    return { node: p, focus: p }
  }
  if (/^h[1-6]$/.test(kind)) {
    const h = document.createElement(kind)
    h.innerHTML = '<br>'
    return { node: h, focus: h }
  }
  if (kind === 'ol' || kind === 'ul' || kind === 'task') {
    const list = document.createElement(kind === 'ol' ? 'ol' : 'ul')
    list.className = kind === 'task' ? 'md-task-list' : 'md-list'
    const item = kind === 'task' ? createTaskItem(false, '') : document.createElement('li')
    if (kind !== 'task') item.innerHTML = '<br>'
    list.appendChild(item)
    return { node: list, focus: item }
  }
  if (kind === 'code') {
    const pre = createCodeBlockElement('')
    return { node: pre, focus: pre }
  }
  if (kind === 'highlight') {
    const box = document.createElement('div')
    box.className = 'md-highlight'
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    box.appendChild(p)
    return { node: box, focus: p }
  }
  if (kind === 'quote') {
    const quote = document.createElement('blockquote')
    quote.innerHTML = '<br>'
    return { node: quote, focus: quote }
  }
  if (kind === 'table') {
    const wrap = buildDocTableElement(rows, cols)
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    return { node: [wrap, p], focus: p }
  }
  if (kind === 'draw') {
    const block = buildMermaidBlock(DEFAULT_DRAW_SOURCE)
    return { node: block.focus ? [block.wrap, block.focus] : block.wrap, focus: block.focus || block.wrap }
  }
  return null
}

/** 构建文本绘图块：渲染成功 → .md-mermaid（不可编辑）；失败 → 回退 pre 源码块 */
function buildMermaidBlock(source) {
  const src = String(source ?? '')
  const svg = renderMermaidSvg(src)
  if (svg) {
    const wrap = document.createElement('div')
    wrap.className = 'md-mermaid'
    wrap.setAttribute('contenteditable', 'false')
    wrap.setAttribute('data-mermaid', src)
    wrap.setAttribute('data-view', 'split')
    wrap.innerHTML = `<div class="md-mermaid-bar"><span class="md-mermaid-title">文本绘图</span><span class="md-mermaid-lang">Mermaid</span>`
      + `<span class="md-mermaid-views"><button type="button" class="is-active" data-mermaid-view="split" title="展示代码和图表">展示代码和图表</button><button type="button" data-mermaid-view="code" title="仅展示代码">仅展示代码</button><button type="button" data-mermaid-view="chart" title="仅展示图表">仅展示图表</button></span>`
      + `<button type="button" class="md-mermaid-zoom-btn" data-mermaid-zoom title="放大展示">⤢</button></div>`
      + `<div class="md-mermaid-body"><div class="md-mermaid-code"><textarea class="md-mermaid-editor" spellcheck="false" data-mermaid-editor placeholder="输入 Mermaid 代码…"></textarea></div><div class="md-mermaid-chart">${svg}</div></div>`
    wrap.querySelector('[data-mermaid-editor]').value = src
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    return { wrap, focus: p }
  }
  const pre = document.createElement('pre')
  pre.className = 'md-pre'
  pre.setAttribute('data-lang', 'mermaid')
  const code = document.createElement('code')
  code.textContent = src
  pre.appendChild(code)
  return { wrap: pre, focus: pre }
}

function cancelTablePickerClose() {
  if (tablePickerCloseTimer) {
    clearTimeout(tablePickerCloseTimer)
    tablePickerCloseTimer = null
  }
}
function closeTablePicker() {
  cancelTablePickerClose()
  tablePicker.open = false
  tablePicker.rows = 3
  tablePicker.cols = 3
}
function closeTablePickerSoon() {
  cancelTablePickerClose()
  tablePickerCloseTimer = window.setTimeout(() => {
    tablePickerCloseTimer = null
    tablePicker.open = false
  }, 180)
}
function onCommonInsertRowEnter(item) {
  if (item.kind === 'table') {
    cancelTablePickerClose()
    if (!tablePicker.open) {
      tablePicker.rows = 3
      tablePicker.cols = 3
    }
    tablePicker.open = true
  } else {
    closeTablePicker()
  }
}
function onInsertItemEnter(item) {
  onCommonInsertRowEnter(item)
}
function onInsertItemClick(item) {
  if (item.kind === 'table') insertRowBlock('table', 3, 3)
  else insertRowBlock(item.kind)
}
function onTablePickerHover(r, c) {
  tablePicker.rows = r
  tablePicker.cols = c
}
function resetTablePickerHover() {
  // 鼠标移出网格时保持当前高亮为默认 3×3
  tablePicker.rows = 3
  tablePicker.cols = 3
}

/** 在插入的块级模块后确保存在一个空段落：下一行可点击出现光标（自动换行），避免标题/列表/引用/代码块/高亮块后无法继续输入 */
function ensureTrailingEditableParagraph(node) {
  const ed = editorRef.value
  if (!ed || !node || node.parentNode !== ed) return null
  const isEditableP = node.tagName === 'P' && !node.querySelector('img,.md-board,.md-doc-table,.md-mermaid')
  if (isEditableP) return node.nextElementSibling
  if (node.nextElementSibling) return node.nextElementSibling
  const tail = document.createElement('p')
  tail.innerHTML = '<br>'
  node.insertAdjacentElement('afterend', tail)
  return tail
}

function insertRowBlock(kind, rows, cols) {
  const ed = editorRef.value
  const block = rowInsertMenu.block
  hideRowPlusMenu()
  if (!ed || !block || !block.isConnected || !ed.contains(block)) return
  if (kind === 'board') {
    const anchor = rowInsertAnchor(block)
    const base = anchor && ed.contains(anchor) ? anchor : block
    // 默认即插入真实画板（无需再点「插入画板」按钮确认），随后打开画板编辑器
    const created = insertBoardAt(base, true)
    if (created) {
      openBoardEditor(created)
      flashNotice('已插入画板并打开编辑')
    }
    return
  }
  if (kind === 'image') {
    insertImageAfterRow(block)
    return
  }

  let created = null
  if ((kind === 'ol' || kind === 'ul' || kind === 'task') && block.tagName === 'LI') {
    const list = block.closest('ul,ol')
    const wantsOrdered = kind === 'ol'
    const wantsTask = kind === 'task'
    const sameList = list && (wantsTask
      ? list.classList.contains('md-task-list')
      : !list.classList.contains('md-task-list') && (list.tagName === 'OL') === wantsOrdered)
    if (sameList) {
      const item = wantsTask ? createTaskItem(false, '') : document.createElement('li')
      if (!wantsTask) item.innerHTML = '<br>'
      block.insertAdjacentElement('afterend', item)
      created = { node: item, focus: item }
    }
  }
  if (!created) created = createRowInsertNode(kind, rows, cols)
  if (!created) return

  const nodes = Array.isArray(created.node) ? created.node : [created.node]
  if (isBlankRowBlock(block)) {
    const frag = document.createDocumentFragment()
    nodes.forEach((node) => frag.appendChild(node))
    block.replaceWith(frag)
  } else {
    const anchor = rowInsertAnchor(block)
    if (!anchor?.parentNode) {
      nodes.forEach((node) => ed.appendChild(node))
    } else {
      let ref = anchor
      nodes.forEach((node) => {
        ref.insertAdjacentElement('afterend', node)
        ref = node
      })
    }
  }
  ensureTrailingEditableParagraph(nodes[nodes.length - 1])
  syncAfterRowChange(created.focus)
  hideRowBar()
}

function insertImageAfterRow(block) {
  const ed = editorRef.value
  if (!ed || !block) return
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.style.display = 'none'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = () => {
        if (!editorRef.value) return
        const p = document.createElement('p')
        const img = document.createElement('img')
        img.className = 'md-img'
        img.src = String(reader.result || '')
        img.alt = file.name || ''
        p.appendChild(img)
        if (block.isConnected && editorRef.value.contains(block) && isBlankRowBlock(block)) {
          block.replaceWith(p)
        } else {
          const anchor = block.isConnected ? rowInsertAnchor(block) : editorRef.value.lastElementChild
          if (anchor?.parentNode) anchor.insertAdjacentElement('afterend', p)
          else editorRef.value.appendChild(p)
        }
        ensureTrailingEditableParagraph(p)
        syncAfterRowChange(p)
        flashNotice('已插入图片')
      }
      reader.readAsDataURL(file)
    }
    input.remove()
  })
  document.body.appendChild(input)
  input.click()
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
  if (readOnly.value) {
    event?.preventDefault?.()
    return
  }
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

  // 文档内画板右键：仅当选中某个图形时才弹出画板操作菜单（右键空白用于拖动平移画布）
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    event.preventDefault()
    hideRowBar()
    if (inlineBoard.suppressMenuUntil && Date.now() < inlineBoard.suppressMenuUntil) return
    const nodeEl = target.closest?.('.board-node')
    if (nodeEl) {
      clearSelectedBoard()
      const board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
      if (board) {
        inlineBoard.el = boardEl
        inlineBoard.board = board
        inlineBoard.selectedId = nodeEl.getAttribute('data-node-id') || ''
        inlineBoard.selectedEdgeIndex = -1
        renderInlineBoard(boardEl, board, inlineBoard.selectedId)
      }
      boardMenu.board = boardEl
      boardMenu.nodeId = inlineBoard.selectedId || ''
      boardMenu.visible = true
      boardMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 48))
      boardMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 320))
      return
    }
    // 空白处右击：仅当已选中画布内某个图形时显示菜单，否则不展示
    const selected = inlineBoard.el === boardEl ? inlineBoard.selectedId : ''
    if (!selected) { hideBoardMenu(); return }
    const board = positionedInlineBoard(parseBoard(boardEl.getAttribute('data-board') || ''), boardEl)
    if (!board || !board.nodes?.some((n) => String(n.id) === String(selected))) { hideBoardMenu(); return }
    inlineBoard.board = board
    renderInlineBoard(boardEl, board, selected)
    boardMenu.board = boardEl
    boardMenu.nodeId = selected
    boardMenu.visible = true
    boardMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 48))
    boardMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 320))
    return
  }

  // 文档表格右键：选中对应单元格并显示复制 / 剪切 / 删除整表菜单
  const docTableEl = target.closest?.('.md-doc-table')
  if (docTableEl && ed.contains(docTableEl)) {
    hideRowBar()
    hideImageMenu()
    clearSelectedBoard()
    const cellEl = target.closest?.('[data-doc-cell]')
    const keepLineSelection = tableMenu.wrap === docTableEl && tableSel.active && (tableSel.mode === 'row' || tableSel.mode === 'col')
    activateDocTable(docTableEl, { reset: !cellEl && !keepLineSelection })
    if (keepLineSelection) {
      // 已选中整行/整列时右击：保留行列选区，菜单仅作用于选中区域
      updateDocTableSelectionVisual(docTableEl)
      positionDocTableToolbar()
    } else if (cellEl) {
      const [r, c] = (cellEl.dataset.docCell || '').split('-').map(Number)
      if (Number.isFinite(r) && Number.isFinite(c)) {
        tableSel.active = true
        tableSel.mode = 'cell'
        tableSel.multi = []
        tableSel.anchorR = r
        tableSel.anchorC = c
        tableSel.focusR = r
        tableSel.focusC = c
        updateDocTableSelectionVisual(docTableEl)
        positionDocTableToolbar()
      }
    }
    tableCellMenu.wrap = docTableEl
    tableCellMenu.top = Math.max(8, Math.min(event.clientY, window.innerHeight - 60))
    tableCellMenu.left = Math.max(8, Math.min(event.clientX, window.innerWidth - 260))
    tableCellMenu.visible = true
    return
  }
  if (tableCellMenu.visible) {
    tableCellMenu.visible = false
    tableCellMenu.wrap = null
  }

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
  const rfState = readBlockFontState(block.classList?.contains('md-doc-table') ? block.querySelector('p,h1,h2,h3,h4,h5,h6') || block : block)
  rowFont.family = rfState.family
  rowFont.size = rfState.size
  rowFont.color = rfState.color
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

/** 文本绘图（Mermaid）放大预览：打开 / 关闭 / 缩放 / 平移 */
function openMermaidZoom(block) {
  const el = topLevelBlockOf(editorRef.value, block) || block
  if (!el) return
  const src = el.getAttribute?.('data-mermaid') || ''
  const svg = renderMermaidSvg(src) || el.querySelector('svg')?.outerHTML || ''
  if (!svg) {
    openMermaidEdit(el)
    return
  }
  hideRowBar()
  hideImageMenu()
  hideLeadMenu()
  hideRowPlusMenu()
  clearSelectedBoard()
  mermaidZoom.open = true
  mermaidZoom.block = el
  mermaidZoom.svg = svg
  mermaidZoom.scale = 1
  mermaidZoom.tx = 0
  mermaidZoom.ty = 0
  mermaidZoom.panning = false
}

function closeMermaidZoom() {
  mermaidZoom.open = false
  mermaidZoom.block = null
  mermaidZoom.svg = ''
  mermaidZoom.panning = false
}

function clampMermaidScale(v) {
  return Math.max(0.2, Math.min(4, Number(v.toFixed(3))))
}

function zoomMermaid(factor, cx = null, cy = null) {
  const prev = mermaidZoom.scale
  const next = clampMermaidScale(prev * factor)
  if (next === prev) return
  // 以视口中心（或给定光标点）为锚点缩放
  const stage = document.querySelector('[data-md-mermaid-zoom-stage]')
  const rect = stage?.getBoundingClientRect?.()
  const ax = cx !== null && rect ? cx - (rect.left + rect.width / 2) : 0
  const ay = cy !== null && rect ? cy - (rect.top + rect.height / 2) : 0
  const ratio = next / prev
  mermaidZoom.tx = ax - (ax - mermaidZoom.tx) * ratio
  mermaidZoom.ty = ay - (ay - mermaidZoom.ty) * ratio
  mermaidZoom.scale = next
}

function resetMermaidZoom() {
  mermaidZoom.scale = 1
  mermaidZoom.tx = 0
  mermaidZoom.ty = 0
}

function onMermaidZoomWheel(event) {
  if (!event.ctrlKey) return
  event.preventDefault()
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  zoomMermaid(factor, event.clientX, event.clientY)
}

function startMermaidPan(event) {
  if (event.button !== 0 && event.pointerType !== 'touch') return
  mermaidZoom.panning = true
  mermaidZoom.startX = event.clientX
  mermaidZoom.startY = event.clientY
  mermaidZoom.origTx = mermaidZoom.tx
  mermaidZoom.origTy = mermaidZoom.ty
}

function moveMermaidPan(event) {
  if (!mermaidZoom.panning) return
  mermaidZoom.tx = mermaidZoom.origTx + (event.clientX - mermaidZoom.startX)
  mermaidZoom.ty = mermaidZoom.origTy + (event.clientY - mermaidZoom.startY)
}

function endMermaidPan() {
  mermaidZoom.panning = false
}

/** 打开文本绘图源码编辑弹窗 */
function openMermaidEdit(block) {
  const el = topLevelBlockOf(editorRef.value, block) || block
  if (!el) return
  const src = el.classList?.contains('md-mermaid')
    ? (el.getAttribute('data-mermaid') || '')
    : (el.textContent || '')
  mermaidEdit.open = true
  mermaidEdit.block = el
  mermaidEdit.source = src || DEFAULT_DRAW_SOURCE
}

function closeMermaidEdit() {
  mermaidEdit.open = false
  mermaidEdit.block = null
  mermaidEdit.source = ''
}

function editMermaidFromZoom() {
  const block = mermaidZoom.block
  closeMermaidZoom()
  if (block) openMermaidEdit(block)
}

/** 应用源码：渲染成功替换为 .md-mermaid；失败则回退显示源码（.md-pre）且不阻塞编辑 */
function applyMermaidEdit() {
  const ed = editorRef.value
  const block = mermaidEdit.block
  const src = String(mermaidEdit.source ?? '').replace(/\r\n?/g, '\n')
  if (!ed || !block || !block.isConnected || !ed.contains(block)) {
    closeMermaidEdit()
    return
  }
  const built = buildMermaidBlock(src)
  const isFallback = built.wrap.tagName === 'PRE'
  const wrap = built.wrap
  block.replaceWith(wrap)
  closeMermaidEdit()
  syncAfterRowChange(isFallback ? wrap : null)
  flashNotice(isFallback ? 'Mermaid 渲染失败，已回退显示源码' : '文本绘图已更新')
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
    if (!p.textContent) p.innerHTML = '<br>'
    block.replaceWith(p)
    return p
  }
  const pre = createCodeBlockElement(block.textContent || '')
  if (block.tagName === 'LI') dereplaceLi(block, pre)
  else block.replaceWith(pre)
  return pre
}

function toggleHighlightBlock(block) {
  const ed = editorRef.value
  if (!block || !ed?.contains(block)) return null
  const wrapper = block.closest?.('.md-highlight')
  if (wrapper && ed.contains(wrapper)) {
    const parent = wrapper.parentNode
    const first = wrapper.firstElementChild || null
    while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper)
    wrapper.remove()
    return first && first.parentNode ? first : null
  }
  if (['TABLE', 'HR'].includes(block.tagName) || block.classList?.contains('md-board')) return null
  const box = document.createElement('div')
  box.className = 'md-highlight'
  if (block.tagName === 'LI') {
    const p = document.createElement('p')
    p.innerHTML = extractLiContent(block)
    dereplaceLi(block, p)
    box.appendChild(p)
  } else {
    block.parentNode.insertBefore(box, block)
    box.appendChild(block)
  }
  return box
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
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,.md-board,.md-doc-table')) ed.innerHTML = '<p><br></p>'
  syncAfterRowChange(null)
}

function syncAfterRowChange(focusBlock) {
  const ed = editorRef.value
  if (!ed) return
  hydrateDocTables(ed)
  syncDocTableWidths(ed)
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  syncEditorEmptyState(ed)
  refreshOutline()
  updateBlockValue()
  // 重新读取行首悬浮块类型（内容变化后 ＋/图标 需立即切换）
  if (rowPlus.block && ed.contains(rowPlus.block)) applyLeadIconForBlock(rowPlus.block)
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

/** 在指定块之前插入一个空段落（行首「上方插入」使用），返回新段落 */
function insertParagraphBeforeBlock(block) {
  const node = document.createElement('p')
  node.innerHTML = '<br>'
  if (!block || !block.parentNode) return node
  block.parentNode.insertBefore(node, block)
  return node
}

/** 在指定块之后插入一个空段落（行首「下方插入」使用），返回新段落 */
function insertParagraphAfterBlock(block) {
  const node = document.createElement('p')
  node.innerHTML = '<br>'
  if (!block || !block.parentNode) return node
  block.insertAdjacentElement('afterend', node)
  return node
}

/** 插入段落后的统一落位：滚动到可见居中并放置光标到段末 */
function scrollAndCaretAtBlock(node) {
  if (!node?.isConnected) return
  try { node.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch (_) {}
  placeCaretAtEnd(node)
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
  const { scanMarkdownImages, parseImageDataUrl } = await loadDocxModule()
  const { fetchImageBytes } = await loadExportDirModule()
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
    const { buildDocxBytes, DOCX_MIME } = await loadDocxModule()
    const { rasterizeBoardsInMarkdown, rasterizeSvg } = await loadExportDirModule()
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
    const { loadPdfFont, markdownToPdfBytes } = await loadPdfModule()
    const { fetchImageBytes, rasterizeSvg } = await loadExportDirModule()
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
  const { buildDirectoryArchive, collectExportEntries, EXPORT_KINDS, safeName } = await loadExportDirModule()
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
    const font = kind === 'pdf' ? (await loadPdfModule()).loadPdfFont() : null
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
      const { docxToMarkdown } = await loadDocxModule()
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
      const { readZipEntries } = await loadDocxModule()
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
    const { safeName } = await loadExportDirModule()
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
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table,pre,.md-doc-table,.md-board,.md-mermaid')) ed.innerHTML = '<p><br></p>'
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
  // 画板：在画板上 → 直接编辑该画板；否则在当前行之后自动插入画板并展示内容
  if (action === 'board') {
    const anchor = rowBlock.value && ed.contains(rowBlock.value) ? rowBlock.value : null
    hideRowBar()
    if (anchor?.classList?.contains('md-board')) {
      openBoardEditor(anchor)
      return
    }
    const created = insertBoardAt(anchor, true)
    if (created) {
      openBoardEditor(created)
      flashNotice('已插入画板并打开编辑')
    }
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
    insertTable(3, 3)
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
        hideRowBar()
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
      if (action === 'list-ul' || action === 'list-ol' || action === 'task' || action === 'quote' || action === 'code' || action === 'highlight') {
        let replacement = null
        if (action === 'list-ul' || action === 'list-ol') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionList(action === 'list-ol' ? 'ol' : 'ul', frag))
        } else if (action === 'task') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionTaskList(frag))
        } else if (action === 'quote') {
          replacement = replaceSelectionWithBlock((frag) => makeSelectionElement('blockquote', frag))
        } else if (action === 'code') {
          replacement = replaceSelectionWithBlock(() => {
            return createCodeBlockElement(rowSelection ? rowSelection.toString() : '')
          })
        } else if (action === 'highlight') {
          replacement = replaceSelectionWithBlock((frag) => {
            const box = document.createElement('div')
            box.className = 'md-highlight'
            box.appendChild(frag)
            return box
          })
        }
        if (replacement) {
          ed.dataset.lastRowScope = 'selection'
          syncAfterRowChange(replacement)
          onRowFeedback('已对选中文字应用操作')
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
        } else if (action === 'highlight') {
          document.execCommand('formatBlock', false, '<div>')
        }
        ed.dataset.lastRowScope = 'selection'
        syncFromEditorImmediate()
        onRowFeedback('已对选中文字应用操作')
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
      onRowFeedback('列表已更新')
      return
    }
    if (action === 'task') {
      const next = toggleTask(block)
      if (next) syncAfterRowChange(next)
      onRowFeedback('待办列表已更新')
      return
    }
    if (action === 'quote') {
      const next = toggleBlockquote(block)
      if (next) syncAfterRowChange(next)
      onRowFeedback('引用已更新')
      return
    }
    if (action === 'code') {
      const next = toggleCodeBlock(block)
      if (next) syncAfterRowChange(next)
      onRowFeedback('代码块已更新')
      return
    }
    if (action === 'highlight') {
      const next = toggleHighlightBlock(block)
      if (next) syncAfterRowChange(next)
      onRowFeedback('高亮块已更新')
      return
    }
    if (action === 'copy') {
      const md = blockMarkdown(block)
      const ok = await copyTextToClipboard(md)
      ed.dataset.lastCopied = md
      ed.dataset.lastCopiedScope = 'line'
      onRowFeedback(ok ? '已复制' : '复制失败')
      flashNotice(ok ? '已复制该行内容' : '复制失败，请检查剪贴板权限', !ok)
      hideRowBar()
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
  if (readOnly.value) return
  const ed = editorRef.value
  const target = event.target
  if (!ed || !target) return
  // 文档表格交互统一在 pointerdown / dblclick 中处理，click 不再重复处理
  const docTableEl = target.closest?.('.md-doc-table')
  if (docTableEl && ed.contains(docTableEl)) return
  if (tableMenu.visible) hideTableMenu()
  // 文本绘图：顶部视图切换（展示代码和图表 / 仅代码 / 仅图表）与放大展示
  const mermaidEl = target.closest?.('.md-mermaid')
  if (mermaidEl && ed.contains(mermaidEl)) {
    event.preventDefault()
    event.stopPropagation()
    const viewBtn = target.closest?.('[data-mermaid-view]')
    if (viewBtn) {
      const view = viewBtn.getAttribute('data-mermaid-view')
      mermaidEl.setAttribute('data-view', view)
      mermaidEl.querySelectorAll('[data-mermaid-view]').forEach((b) => b.classList.toggle('is-active', b === viewBtn))
      return
    }
    if (target.closest?.('[data-mermaid-editor]')) {
      // 左栏为代码编辑器，点击不放大
      return
    }
    if (target.closest?.('[data-mermaid-zoom]')) {
      openMermaidZoom(mermaidEl)
      return
    }
    // 仅点击图表区域（或图表内的 svg）才打开放大预览；点击标题栏/非图表区域不触发
    if (target.closest?.('.md-mermaid-chart, .md-mermaid-svg')) {
      openMermaidZoom(mermaidEl)
    }
    return
  }
  // 文档展示态点击画板：选中由 pointerdown 处理（支持直接拖拽）；双击仍可进入完整画板编辑器
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    event.preventDefault()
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
  if (readOnly.value) return
  const ed = editorRef.value
  const target = event.target
  if (!ed || !target) return
  const docCell = target.closest?.('[data-doc-cell]')
  const docWrap = docCell?.closest?.('.md-doc-table')
  if (docCell && docWrap && ed.contains(docWrap)) {
    event.preventDefault()
    const [r, c] = (docCell.dataset.docCell || '').split('-').map(Number)
    if (Number.isFinite(r) && Number.isFinite(c)) startDocCellEdit(docWrap, r, c)
    return
  }
  const boardEl = target.closest?.('.md-board')
  if (boardEl && ed.contains(boardEl)) {
    event.preventDefault()
    openBoardEditor(boardEl)
    return
  }
  const mermaidEl = target.closest?.('.md-mermaid')
  if (mermaidEl && ed.contains(mermaidEl)) {
    event.preventDefault()
    openMermaidEdit(mermaidEl)
  }
}

const RICH_KEEP_TAGS = /^(H1|P|DIV|UL|OL|LI|BLOCKQUOTE|PRE|CODE|STRONG|B|EM|I|U|INS|DEL|S|STRIKE|A|IMG|TABLE|THEAD|TBODY|TR|TH|TD|BR|HR|SPAN)$/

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
      if ((tag === 'TH' || tag === 'TD') && (name === 'colspan' || name === 'rowspan')) return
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

/** 编辑器是否处于全选状态（Ctrl+A 同时选中标题与正文 / 全选正文）或内容为空 */
function selectionCoversEditor(ed) {
  if (!ed) return false
  if (!hasEditableContent(ed) && !ed.querySelector?.('.md-board,.md-doc-table,.md-mermaid')) return true
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return false
  const range = sel.getRangeAt(0)
  if (range.collapsed) return false
  try {
    const edRange = document.createRange()
    edRange.selectNodeContents(ed)
    return range.compareBoundaryPoints(Range.START_TO_START, edRange) <= 0
      && range.compareBoundaryPoints(Range.END_TO_END, edRange) >= 0
  } catch (_) {
    return false
  }
}

/** 当前选区是否覆盖整篇文档（Ctrl+A 同时选中标题与正文，或选区从标题跨到编辑器末尾） */
function isWholeDocumentSelection() {
  const ed = editorRef.value
  const titleEl = titleRef.value
  if (!ed) return false
  if (selectionCoversEditor(ed)) return true
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return false
  const range = sel.getRangeAt(0)
  if (range.collapsed) return false
  try {
    const startInTitle = !!titleEl && (titleEl === range.startContainer || titleEl.contains(range.startContainer))
    const endInEditor = range.endContainer === ed || ed.contains(range.endContainer)
    return startInTitle && endInEditor
  } catch (_) {
    return false
  }
}

/** 整篇文档粘贴替换：识别出的标题行写入文档标题，其余内容按 Markdown 渲染到正文 */
function replaceDocumentFromPastedText(raw, event) {
  const ed = editorRef.value
  if (!ed) return false
  const text = String(raw || '').replace(/\r\n?/g, '\n')
  const extracted = extractPastedTitleAndBody(text)
  const title = extracted ? extracted.title : ''
  const body = extracted ? extracted.body : text
  if (event?.preventDefault) event.preventDefault()
  draftTitle.value = title
  syncTitleDom()
  const html = body.trim() ? renderMarkdown(body) : ''
  ed.innerHTML = html || '<p><br></p>'
  ensureEditableAroundBoards(ed)
  hydrateDocTables(ed)
  syncDocTableWidths(ed)
  ensureBlockIds(ed)
  syncEditorEmptyState(ed)
  // 同步正文草稿：否则随后立即 saveNow() 会把旧的（空）draftContent 写回服务端，导致粘贴内容丢失
  draftContent.value = htmlToMarkdown(ed.innerHTML)
  refreshOutline()
  updateBlockValue()
  recordHistory()
  markChanged()
  saveNow()
  if (title) flashNotice(`已识别标题：${title}`)
  else flashNotice('已替换为粘贴内容')
  try {
    const sel = window.getSelection()
    if (sel) {
      const r = document.createRange()
      r.selectNodeContents(ed)
      r.collapse(false)
      sel.removeAllRanges()
      sel.addRange(r)
    }
  } catch (_) { /* 忽略选区异常 */ }
  return true
}

/** 全选/空文档粘贴文章：提取标题行填入文档标题，其余作为正文渲染插入 */
function tryExtractPastedTitle(raw, event) {
  const ed = editorRef.value
  if (!ed) return false
  const text = String(raw || '').replace(/\r\n?/g, '\n')
  if (!text.trim()) return false
  if (isWholeDocumentSelection()) return replaceDocumentFromPastedText(text, event)
  if (!/^#\s+/.test(text.replace(/^\n+/, ''))) return false
  if (!selectionCoversEditor(ed)) return false
  return replaceDocumentFromPastedText(text, event)
}

function handlePaste(event) {
  if (readOnly.value) {
    event.preventDefault?.()
    return
  }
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
  // 全选 / 空文档粘贴带一级标题的文章：自动提取标题并渲染剩余正文
  if (raw && !raw.startsWith(BOARD_CLIPBOARD_PREFIX) && tryExtractPastedTitle(raw, event)) {
    boardClipboardArmed = false
    return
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
  if (block.closest('.md-doc-table')) return false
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

/** 全选后删除：同时清空标题与正文，并保存 */
function clearWholeDocument() {
  const ed = editorRef.value
  draftTitle.value = ''
  syncTitleDom()
  if (ed) {
    ed.innerHTML = '<p><br></p>'
    ensureEditableAroundBoards(ed)
    syncEditorEmptyState(ed)
    refreshOutline()
    updateBlockValue()
    clearSelectedBoard()
    hideTableMenu()
    hideLeadMenu()
    hideRowBar()
    const sel = window.getSelection()
    if (sel) {
      const range = document.createRange()
      range.setStart(ed, 0)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    }
  }
  recordHistory()
  markChanged()
  saveNow()
}
function selectAllEditor() {
  const ed = editorRef.value
  if (!ed) return
  ed.focus()
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  const titleEl = titleRef.value
  if (titleEl && titleEl.isConnected) {
    // Ctrl+A 同时选中文档标题与正文
    range.setStart(titleEl, 0)
    range.setEnd(ed, ed.childNodes.length)
  } else {
    range.selectNodeContents(ed)
  }
  sel.removeAllRanges()
  sel.addRange(range)
  ed.dataset.lastSelectAll = 'document'
  updateBlockValue()
}

function handleEditorKeydown(event) {
  if (readOnly.value) return
  // 全选（标题+正文）后按删除/退格：清空整个文档
  if (!event.ctrlKey && !event.metaKey && (event.key === 'Delete' || event.key === 'Backspace') && selectionCoversEditor(editorRef.value)) {
    event.preventDefault()
    event.stopPropagation()
    clearWholeDocument()
    return
  }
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

function selectAllDocument() {
  selectAllEditor()
}

function handleTitleKeydown(event) {
  if (readOnly.value) return
  const mod = event.ctrlKey || event.metaKey
  const key = String(event.key || '').toLowerCase()
  // 全选（标题+正文）后按删除/退格：清空整个文档，而不是只删标题
  if (!mod && (event.key === 'Delete' || event.key === 'Backspace')) {
    const ed = editorRef.value
    if (ed && selectionCoversEditor(ed)) {
      event.preventDefault()
      event.stopPropagation()
      clearWholeDocument()
      return
    }
  }
  if (mod && key === 's') {
    event.preventDefault()
    saveNow()
    return
  }
  if (mod && key === 'a') {
    event.preventDefault()
    selectAllDocument()
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    const ed = editorRef.value
    if (ed) {
      ed.focus()
      const range = document.createRange()
      range.setStart(ed, 0)
      range.collapse(true)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
    }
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
  /** 同层目录 + 文档混合排序列表（排除被拖拽项），保证跨类型共享统一顺序 */
  const mixedSiblings = (parentId) => {
    const list = []
    for (const f of folders.value) {
      if ((f.parentId || null) !== (parentId || null)) continue
      if (isFolder && String(f.id) === drag.id) continue
      list.push({ kind: 'folder', id: String(f.id), sortOrder: Number(f.sortOrder) || 0, item: f })
    }
    for (const f of files.value) {
      if ((f.folderId || null) !== (parentId || null)) continue
      if (!isFolder && String(f.id) === drag.id) continue
      list.push({ kind: 'file', id: String(f.id), sortOrder: Number(f.sortOrder) || 0, item: f })
    }
    return list.sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
      return a.id.localeCompare(b.id)
    })
  }

  let newParent = currentParent
  let insertAt = 0
  let siblings = []

  if (target.type === 'root') {
    newParent = null
    siblings = mixedSiblings(null)
    insertAt = siblings.length
  } else if (target.type === 'folder') {
    if (isFolder && (target.id === drag.id || isFolderDescendant(target.id, drag.id))) return
    if (position === 'inside') {
      newParent = target.id
      siblings = mixedSiblings(target.id)
      insertAt = siblings.length
    } else {
      newParent = target.parentId || null
      siblings = mixedSiblings(newParent)
      const idx = siblings.findIndex((s) => s.kind === 'folder' && s.id === String(target.id))
      insertAt = idx === -1 ? siblings.length : position === 'before' ? idx : idx + 1
    }
  } else {
    newParent = target.folderId || null
    siblings = mixedSiblings(newParent)
    if (isFolder) {
      insertAt = siblings.length
    } else {
      const idx = siblings.findIndex((s) => s.kind === 'file' && s.id === String(target.id))
      insertAt = idx === -1 ? siblings.length : position === 'before' ? idx : idx + 1
    }
  }

  const draggedEntry = { kind: drag.kind, id: String(drag.id), item: dragged }
  const ordered = [...siblings.slice(0, insertAt), draggedEntry, ...siblings.slice(insertAt)]
  if (!ordered.length) ordered.push(draggedEntry)

  try {
    if (String(currentParent || '') !== String(newParent || '')) {
      if (isFolder) await markdownApi.updateFolder(drag.id, { parentId: newParent })
      else await markdownApi.moveFile(drag.id, newParent)
      dragged[parentKey] = newParent
    }
    const entries = ordered.map((entry, index) => ({ kind: entry.kind, id: entry.id, sortOrder: index }))
    await markdownApi.reorderMixed(entries)
    // 本地同步：同层目录与文档统一写共享序号，避免刷新/重排后跳位
    entries.forEach((entry) => {
      const list = entry.kind === 'folder' ? folders.value : files.value
      const item = list.find((x) => String(x.id) === entry.id)
      if (item) item.sortOrder = entry.sortOrder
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
  if (mermaidZoom.open && event.key === 'Escape') {
    event.preventDefault()
    closeMermaidZoom()
    return
  }
  if (mermaidZoom.open && event.key === '0' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    resetMermaidZoom()
    return
  }
  if (mermaidEdit.open && event.key === 'Escape') {
    event.preventDefault()
    closeMermaidEdit()
    return
  }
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
    if (leadDrag.active) {
      event.preventDefault()
      endLeadDragCleanup()
      return
    }
    hideRowBar()
    hideRowPlusMenu()
    hideImageMenu()
    closeImageZoom()
    clearSelectedBoard()
    hideTableMenu()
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
  // 触屏双击刚打开菜单时，浏览器随后补发的 mousedown 不应立即把菜单关闭
  if (Date.now() - touchMenuOpenedAt < 420 && !target?.closest?.('[data-md-row-actions], [data-md-image-menu]')) return

  if (!target?.closest?.('[data-md-row-actions]')) hideRowBar()
  const inLeadUi = target?.closest?.('[data-md-lead-menu]') || target?.closest?.('[data-md-row-lead-icon]')
  const inRowPlusUi = target?.closest?.('[data-md-row-plus]') || target?.closest?.('[data-md-row-insert-menu]')
  if (!inRowPlusUi && !inLeadUi) {
    hideRowPlusMenu()
  } else if (!inLeadUi) {
    // 点击 ＋ / 插入菜单时仅关闭行首操作菜单，不影响插入菜单
    hideLeadMenu()
  }
  if (leadDrag.active) endLeadDragCleanup()
  const inTableUi = target?.closest?.('[data-md-table-bar]') || target?.closest?.('[data-md-table-ctx]') || target?.closest?.('.md-doc-table') || target?.closest?.('table')
  if (!inTableUi) {
    if (tableMenu.visible) hideTableMenu()
  }
  if (!target?.closest?.('[data-md-table-ctx]')) tableCellMenu.visible = false
  if (!target?.closest?.('[data-md-image-menu]')) hideImageMenu()
  if (!target?.closest?.('[data-md-board-menu]')) {
    // 点击画布其它位置自动关闭右键菜单；点击画布外部再清空图形选中态
    if (target?.closest?.('.md-board')) hideBoardMenu()
    else clearSelectedBoard()
  }
  if (!target?.closest?.('[data-md-import]')) importMenuOpen.value = false
  if (!target?.closest?.('[data-md-tree-import]')) treeImportMenuOpen.value = false
  if (!target?.closest?.('[data-md-export]')) exportMenuOpen.value = false
  if (!target?.closest?.('[data-md-dir-export]')) dirExportOpen.value = ''
}

watch(draftTitle, (val) => {
  const el = titleRef.value
  if (el && (el.textContent || '') !== (val || '')) el.textContent = val || ''
  refreshOutline()
})

watch(query, () => {
  fileDeleteArmedId.value = ''
  folderDeleteArmedId.value = ''
})

/** 表格滚动出视口时隐藏悬浮工具栏，否则跟随表格重新定位 */
function onEditorScroll() {
  // 行首操作菜单锚定对应行：随行实时重定位，行滚出视口则关闭
  if (leadMenu.visible) {
    if (leadMenu.block?.isConnected) {
      const r = leadMenu.block.getBoundingClientRect()
      const scroller = document.querySelector('[data-md-scroll]')
      const sr = scroller?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight }
      if (r.bottom < sr.top || r.top > sr.bottom) hideLeadMenu()
      else leadMenu.top = Math.max(8, Math.min(r.top - 42, window.innerHeight - 48))
    } else hideLeadMenu()
  }
  if (!leadMenu.visible) {
    cancelRowPlusHide()
    hideRowInsertMenu()
    rowPlus.visible = false
    rowPlus.block = null
  }
  // 自动滚动期间保持拖拽状态（滚动后由拖拽 rAF 实时重算指示线）
  if (!leadDrag.active) endLeadDragCleanup()
  if (!tableMenu.visible || !tableMenu.wrap?.isConnected) return
  const r = tableMenu.wrap.getBoundingClientRect()
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
    hideTableMenu()
  } else {
    positionDocTableToolbar()
  }
}

onMounted(() => {
  loadAll()
  window.addEventListener('keydown', onGlobalKeydown)
  document.addEventListener('mousedown', onGlobalMouseDown)
  window.addEventListener('scroll', onEditorScroll, true)
  window.addEventListener('pointermove', onDocTablePointerMove)
  window.addEventListener('pointerup', onDocTablePointerUp)
})

onUnmounted(() => {
  if (inlineBoardCleanup) inlineBoardCleanup()
  for (const id of inlineBoardTimers) clearTimeout(id)
  inlineBoardTimers.clear()
  stopResize()
  stopCropDrag()
  endLeadDragCleanup()
  cancelRowPlusHide()
  clearTimeout(saveTimer)
  clearTimeout(noticeTimer)
  clearTimeout(rowHideTimer)
  clearTimeout(rowFeedbackTimer)
  window.removeEventListener('keydown', onGlobalKeydown)
  document.removeEventListener('mousedown', onGlobalMouseDown)
  window.removeEventListener('scroll', onEditorScroll, true)
  window.removeEventListener('pointermove', onDocTablePointerMove)
  window.removeEventListener('pointerup', onDocTablePointerUp)
  if (docTableResizeObserver) {
    docTableResizeObserver.disconnect()
    docTableResizeObserver = null
  }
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
  border: 1px solid var(--dr-accent-line);
  background: var(--dr-accent-soft);
  font-size: 11px;
  font-weight: 500;
  color: var(--dr-accent-text);
  white-space: nowrap;
  transition: all 0.15s ease;
}
.md-tree-action-btn:hover {
  background: var(--dr-accent-soft);
  border-color: var(--dr-accent-line);
  color: #1e40af;
}
.md-tree-head-btn--ghost {
  border-color: transparent;
  background: transparent;
  color: var(--muted);
  padding: 0 6px;
}
.md-tree-head-btn--ghost:hover {
  background: var(--panel);
  border-color: var(--line);
  color: var(--text);
}
.md-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid var(--dr-accent-line);
  border-top-color: var(--dr-accent-solid);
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
  border-color: var(--dr-accent-solid);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18), 0 6px 18px rgba(15, 23, 42, 0.08);
}

/* 左侧树头部按钮 */
.md-tree-head-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 11px;
  color: var(--text);
  white-space: nowrap;
  transition: all 0.15s ease;
}
.md-tree-head-btn:hover {
  border-color: var(--dr-accent-line);
  color: var(--dr-accent-text);
}

/* 列表头部图标按钮（收起列表） */
.md-tree-btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 11px;
  color: var(--muted);
  transition: all 0.15s ease;
}
.md-tree-btn-icon:hover {
  border-color: var(--dr-accent-line);
  color: var(--dr-accent-text);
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
  color: var(--muted);
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-row-act:hover {
  background: var(--elev);
  color: var(--text);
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
  border: 1px solid var(--line);
  background: var(--panel);
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.1), 0 1px 2px rgba(15, 23, 42, 0.06);
  white-space: nowrap;
}
.md-row-heading {
  height: 24px;
  padding: 0 4px;
  border-radius: 5px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 11px;
  color: var(--text);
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
  color: var(--muted);
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-row-btn:hover {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.md-row-sep {
  display: inline-block;
  width: 1px;
  height: 14px;
  margin: 0 3px;
  background: var(--elev2);
}
.md-row-feedback {
  margin-left: 4px;
  padding-left: 5px;
  border-left: 1px solid var(--line);
  font-size: 10px;
  color: var(--dr-accent-text);
}
.md-row-plus {
  position: fixed;
  z-index: 84;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}
.md-row-plus:hover {
  border-color: var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.md-row-plus.is-active {
  border-color: var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
}
/* 行首块类型图标（与 ＋ 同尺寸，T / H1 / 图 / ▦ 等） */
.md-row-lead {
  position: fixed;
  z-index: 84;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  border: 1px solid var(--dr-accent-line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--dr-accent-text);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  cursor: grab;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease, opacity 0.15s ease;
}
.md-row-lead:hover {
  border-color: var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.md-row-lead.is-dragging {
  opacity: 0.6;
  cursor: grabbing;
}
.md-row-lead.is-board {
  border-color: var(--dr-accent-solid);
  background: var(--dr-accent-solid);
  color: #ffffff;
  padding: 0 5px;
}
.md-row-lead.is-board:hover {
  border-color: var(--dr-accent-solid);
  background: var(--dr-accent-solid);
  color: #ffffff;
}
.md-row-lead.is-table {
  padding: 0 5px;
}
.md-row-lead-svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
}
.md-row-lead-text {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: -0.2px;
}
/* 行首悬浮操作菜单（持续展示，点击菜单项或菜单外区域关闭） */
.md-lead-panel {
  position: fixed;
  z-index: 86;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14), 0 1px 3px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(8px);
  max-width: calc(100vw - 16px);
}
.md-lead-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
}
.md-lead-label {
  padding: 0 2px 0 3px;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}
.md-lead-select {
  height: 24px;
  padding: 0 4px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  font-size: 11px;
  color: var(--text);
  outline: none;
  cursor: pointer;
  transition: border-color 0.15s ease;
}
.md-lead-select:hover {
  border-color: var(--dr-accent-line);
}
.md-lead-h-btn {
  font-size: 11px;
  min-width: 26px;
}
.md-lead-panel .md-row-btn.is-active {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  box-shadow: inset 0 0 0 1px #93c5fd;
}
.md-lead-panel .md-row-color-label {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.md-lead-panel .md-lead-color {
  gap: 2px;
  padding: 0 5px;
  border: 1px solid var(--line);
  font-weight: 700;
}
/* 行首操作栏（文本样式 / 块操作） */
.md-lead-bar {
  max-width: calc(100vw - 16px);
  overflow-x: auto;
  flex-wrap: nowrap;
}
.md-lead-kind {
  padding: 0 6px;
  font-size: 11px;
  color: var(--muted);
}
.md-lead-size {
  height: 24px;
  padding: 0 4px;
  border-radius: 5px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 11px;
  color: var(--text);
  outline: none;
  cursor: pointer;
}
.md-lead-color {
  position: relative;
  overflow: hidden;
}
.md-lead-color input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
/* 行首拖拽落位指示线 */
.md-row-drag-indicator {
  position: fixed;
  z-index: 85;
  height: 2px;
  border-radius: 2px;
  background: var(--dr-accent-solid);
  box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.2);
  pointer-events: none;
}
.md-row-drag-indicator.is-noop {
  background: #94a3b8;
  box-shadow: 0 0 0 1px rgba(148, 163, 184, 0.28);
  opacity: 0.75;
}
/* 行首拖拽预览浮层 */
.md-row-drag-ghost {
  position: fixed;
  z-index: 90;
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: 188px;
  padding: 5px 9px 5px 6px;
  border: 1px solid var(--dr-accent-line);
  border-radius: 8px;
  background: var(--panel);
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16), 0 1px 3px rgba(15, 23, 42, 0.06);
  pointer-events: none;
  opacity: 0.94;
}
.md-row-drag-ghost.is-noop {
  border-color: var(--line-strong);
}
.md-row-drag-ghost.is-cancel {
  border-color: #fca5a5;
  background: rgba(254, 242, 242, 0.92);
}
.md-row-drag-ghost-icon {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 4px;
  border-radius: 5px;
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.md-row-drag-ghost.is-cancel .md-row-drag-ghost-icon {
  background: #fee2e2;
  color: #b91c1c;
}
.md-row-drag-ghost-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.md-row-drag-ghost-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.md-row-drag-ghost.is-cancel .md-row-drag-ghost-label {
  color: #b91c1c;
}
.md-row-drag-ghost-sub {
  font-size: 10px;
  color: var(--muted);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.md-row-insert-menu {
  position: fixed;
  z-index: 86;
  width: 292px;
  padding: 6px 8px 8px;
  border: 1px solid #e8eef5;
  border-radius: 12px;
  background: var(--panel);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.05);
}
.md-row-insert-heading {
  padding: 2px 6px 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.md-row-insert-section {
  padding: 3px 6px 4px;
  color: var(--faint);
  font-size: 11px;
  font-weight: 500;
}
.md-row-insert-basic {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 2px;
  overflow: visible;
  padding: 1px 2px 3px;
  scrollbar-width: thin;
  scrollbar-color: #dbe3ee transparent;
}
.md-row-insert-basic::-webkit-scrollbar { width: 5px; }
.md-row-insert-basic::-webkit-scrollbar-thumb { background: #dbe3ee; border-radius: 999px; }
.md-row-insert-chart {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 2px 4px;
}
.md-row-insert-row-wrap { position: relative; }
.md-row-insert-list-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 34px;
  padding: 0 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.md-row-insert-list-item:hover { background: var(--dr-accent-soft); color: var(--dr-accent-text); }
.md-row-insert-list-item .md-row-insert-svg { width: 16px; height: 16px; }
.md-row-insert-caret { margin-left: auto; color: var(--faint); font-size: 15px; line-height: 1; }
.md-row-insert-tile-wrap {
  position: relative;
  flex: 0 0 auto;
}
.md-row-insert-chip {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 46px;
  height: 48px;
  padding: 4px 5px;
  border-radius: 8px;
  color: var(--text);
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.md-row-insert-chip:hover {
  background: var(--elev);
  color: var(--text);
}
.md-row-insert-svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  color: var(--muted);
}
.md-row-insert-chip:hover .md-row-insert-svg,
.md-row-insert-row:hover .md-row-insert-svg {
  color: var(--text);
}
.md-row-insert-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 16px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  color: var(--muted);
  letter-spacing: -0.3px;
}
.md-row-insert-chip:hover .md-row-insert-glyph {
  color: var(--text);
}
.md-row-insert-chip-label {
  white-space: nowrap;
  overflow: visible;
  text-overflow: clip;
  max-width: none;
}
.md-row-insert-divider {
  height: 1px;
  margin: 2px 4px 3px;
  background: var(--elev);
}
.md-row-insert-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.md-row-insert-row-wrap {
  position: relative;
}
.md-row-insert-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border-radius: 8px;
  color: var(--text);
  font-size: 13px;
  font-weight: 400;
  text-align: left;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.md-row-insert-row:hover {
  background: var(--elev);
  color: var(--text);
}
.md-row-insert-row-label {
  flex: 1 1 auto;
  min-width: 0;
}
.md-row-insert-arrow {
  flex: 0 0 auto;
  color: var(--faint);
  font-size: 16px;
  line-height: 1;
}
.md-row-insert-row:hover .md-row-insert-arrow {
  color: var(--muted);
}
.md-table-picker {
  position: absolute;
  left: calc(100% + 8px);
  top: -8px;
  z-index: 90;
  padding: 10px 12px 12px;
  border: 1px solid #e8eef5;
  border-radius: 12px;
  background: var(--panel);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.05);
}
.md-table-picker.is-left {
  left: auto;
  right: calc(100% + 8px);
}
.md-table-picker-title {
  margin-bottom: 8px;
  text-align: center;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.md-table-picker-grid {
  display: grid;
  grid-template-columns: repeat(10, 16px);
  grid-auto-rows: 16px;
  gap: 1px;
  padding: 1px;
  background: #cbd5e1;
  border-radius: 3px;
}
.md-table-picker-cell {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: var(--elev);
  cursor: pointer;
  transition: background-color 0.06s ease;
}
.md-table-picker-cell.is-active {
  background: var(--dr-accent-solid);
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
  color: var(--text);
  white-space: nowrap;
  text-align: left;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-dropdown-item:hover {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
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
  background: var(--panel);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.32);
}
.md-crop-stage {
  position: relative;
  display: inline-block;
  overflow: hidden;
  border-radius: 8px;
  user-select: none;
  cursor: crosshair;
  background: var(--code-bg);
}
.md-crop-box {
  position: absolute;
  border: 2px solid var(--line);
  box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.5);
  pointer-events: none;
}

/* 拖拽落点高亮 */
.md-drop-before { box-shadow: inset 0 2px 0 0 #3b82f6; }
.md-drop-after { box-shadow: inset 0 -2px 0 0 #3b82f6; }
.md-drop-inside { background-color: var(--dr-accent-soft); box-shadow: inset 0 0 0 1px #60a5fa; }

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
  color: var(--muted);
  transition: background-color 0.15s ease, color 0.15s ease;
}
.md-tool-btn:hover {
  background: var(--elev);
  color: var(--text);
}
/* 字体颜色按钮：压缩占位（隐藏原生色块，仅保留 A + 底部色条，宽度与普通工具按钮一致） */
.md-tool-color {
  position: relative;
  overflow: hidden;
  flex: 0 0 auto;
  width: 26px;
  min-width: 26px;
  padding: 0 2px 2px;
  gap: 0;
  cursor: pointer;
}
.md-tool-color::after {
  content: "";
  position: absolute;
  left: 5px;
  right: 5px;
  bottom: 3px;
  height: 2px;
  border-radius: 2px;
  background: currentColor;
  opacity: .85;
  pointer-events: none;
}
.md-tool-color input[type="color"] {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}
.md-row-btn.md-tool-color,
.md-row-btn.md-lead-color {
  position: relative;
  overflow: hidden;
}
.md-row-btn.md-lead-color { padding: 0 4px; }
.md-tool-sep {
  display: inline-block;
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--elev2);
}
.md-block-select {
  height: 28px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid transparent;
  font-size: 12px;
  color: var(--text);
  background: transparent;
  outline: none;
  cursor: pointer;
}
.md-block-select:hover {
  background: var(--elev);
}

/* 飞书文档风格标题 */
.md-doc-title {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--text);
  border: none;
  outline: none;
  background: transparent;
  padding: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.md-doc-title.is-empty::before {
  content: attr(data-placeholder);
  color: #cbd5e1;
  font-weight: 600;
  pointer-events: none;
}

/* 飞书文档风格编辑画布 */
.md-doc-editor {
  position: relative;
  min-height: 55vh;
  outline: none;
  font-family: ui-sans-serif, -apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
  font-size: 15px;
  line-height: 1.8;
  color: var(--text);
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
.md-doc-editor :deep(p),
.md-doc-editor :deep(h1),
.md-doc-editor :deep(h2),
.md-doc-editor :deep(h3),
.md-doc-editor :deep(h4),
.md-doc-editor :deep(h5),
.md-doc-editor :deep(h6),
.md-doc-editor :deep(li),
.md-doc-editor :deep(blockquote) { white-space: pre-wrap; }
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
  color: var(--dr-accent-text);
  line-height: 1.8;
}
.md-doc-editor :deep(blockquote) {
  margin: 10px 0;
  padding: 6px 14px;
  border-left: 3px solid var(--dr-accent-solid);
  background: var(--bg);
  color: var(--muted);
  border-radius: 0 8px 8px 0;
}
.md-doc-editor :deep(pre) {
  margin: 10px 0;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--code-bg);
  color: var(--text);
  font-size: 13px;
  line-height: 1.6;
  min-height: 48px;
  box-sizing: border-box;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.md-doc-editor :deep(pre code) { display: block; min-height: 1.6em; background: transparent; color: inherit; padding: 0; }
.md-doc-editor :deep(.md-highlight) {
  margin: 12px 0;
  padding: 10px 14px;
  border: 1px solid var(--amber);
  border-radius: 6px;
  background: var(--amber-dim);
  color: var(--text);
}
.md-doc-editor :deep(.md-highlight > p:first-child) { margin-top: 0; }
.md-doc-editor :deep(.md-highlight > p:last-child) { margin-bottom: 0; }
.md-doc-editor :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--elev);
  color: var(--dr-accent-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
}
.md-doc-editor :deep(a) { color: var(--dr-accent-text); text-decoration: underline; text-underline-offset: 2px; }
.md-doc-editor :deep(hr) { border: none; border-top: 1px solid var(--line); margin: 18px 0; }
.md-doc-editor :deep(img) {
  max-width: 100%;
  border-radius: 8px;
  margin: 8px 0;
  cursor: zoom-in;
  transition: outline-color 0.15s ease, box-shadow 0.15s ease;
}
.md-doc-editor :deep(img.is-selected),
/* 画板块：文档内可直接选中图形（细虚线框）/ 拖拽移动 / 右键菜单，双击进入完整画板编辑 */
.md-doc-editor :deep(.md-board) {
  margin: 14px 0 18px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  overflow-x: auto;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.md-doc-editor :deep(.md-board:hover) {
  border-color: var(--dr-accent-line);
  box-shadow: 0 0 0 3px var(--signal-dim);
}
.md-doc-editor :deep(.md-board .board-node) {
  cursor: grab;
}
.md-doc-editor :deep(.md-board .board-node.is-selected) {
  cursor: move;
}
.md-doc-editor :deep(.md-board .board-node.is-selected > rect[stroke-dasharray]) {
  stroke-width: 1.2;
  stroke-dasharray: 8 4;
  stroke-linecap: round;
  filter: none;
  animation: mdNodeBorderBreath 1.5s ease-in-out infinite;
}
@keyframes mdNodeBorderBreath {
  0%, 100% { stroke-dashoffset: 0; opacity: .62; }
  50% { stroke-dashoffset: -24; opacity: 1; }
}
/* 文档内连线：可点选（透明加粗命中层）+ 选中高亮 + 端点拖拽重连 */
.md-doc-editor :deep(.md-board .board-edge) {
  cursor: pointer;
}
.md-doc-editor :deep(.md-board .board-edge-hit) {
  stroke: transparent;
  pointer-events: stroke;
  cursor: pointer;
}
.md-doc-editor :deep(.md-board .board-edge.is-selected) {
  stroke: var(--dr-b-select, #2563eb);
  stroke-width: 2.4;
  filter: drop-shadow(0 0 6px rgba(37, 99, 235, .45));
}
.md-doc-editor :deep(.md-board .board-edge-handles) {
  pointer-events: none;
}
.md-doc-editor :deep(.md-board .board-edge-endpoint) {
  fill: var(--dr-b-panel, #ffffff);
  stroke: var(--dr-b-select, #2563eb);
  stroke-width: 1.8;
  pointer-events: all;
  cursor: crosshair;
  transition: fill .15s ease, transform .15s ease;
}
.md-doc-editor :deep(.md-board .board-edge-endpoint:hover) {
  fill: var(--dr-b-select, #2563eb);
}
/* 文档内画板：拖动图形 / 连线时的对齐吸附参考线 */
.md-doc-editor :deep(.md-board .inl-board-guides) {
  pointer-events: none;
}
.md-doc-editor :deep(.md-board .inl-board-guide) {
  stroke: var(--signal, #0ea5e9);
  stroke-width: 1;
  stroke-dasharray: 5 4;
  opacity: .85;
  pointer-events: none;
}
/* 文本绘图 / Mermaid 图块（不可编辑，点击放大预览，双击编辑源码） */
.md-doc-editor :deep(.md-mermaid) {
  margin: 14px 0 18px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  overflow-x: auto;
  cursor: default;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  overflow-x: hidden;
}
.md-doc-editor :deep(.md-mermaid:hover) {
  border-color: var(--dr-accent-line);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}
.md-doc-editor :deep(.md-mermaid svg) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
/* 文本绘图：顶部工具栏 + 左代码右图双栏 + 视图切换 */
.md-doc-editor :deep(.md-mermaid) { padding: 0; overflow: hidden; }
.md-doc-editor :deep(.md-mermaid-bar) {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.md-doc-editor :deep(.md-mermaid-title) { font-size: 12px; font-weight: 600; color: var(--text); }
.md-doc-editor :deep(.md-mermaid-lang) { font-size: 10px; color: var(--muted); padding: 1px 6px; border: 1px solid var(--line); border-radius: 4px; background: var(--panel); }
.md-doc-editor :deep(.md-mermaid-views) { margin-left: auto; display: inline-flex; align-items: center; gap: 2px; }
.md-doc-editor :deep(.md-mermaid-views button) {
  border: 0; background: transparent; border-radius: 6px; padding: 3px 8px;
  font-size: 11px; color: var(--muted); cursor: pointer; transition: background-color .12s ease, color .12s ease;
}
.md-doc-editor :deep(.md-mermaid-views button:hover) { background: var(--elev2); color: var(--text); }
.md-doc-editor :deep(.md-mermaid-views button.is-active) { background: var(--dr-accent-soft); color: var(--dr-accent-text); font-weight: 600; }
.md-doc-editor :deep(.md-mermaid-zoom-btn) {
  border: 1px solid var(--line); background: var(--panel); border-radius: 6px; width: 24px; height: 24px;
  display: inline-flex; align-items: center; justify-content: center; font-size: 12px; color: var(--muted); cursor: pointer;
}
.md-doc-editor :deep(.md-mermaid-zoom-btn:hover) { background: var(--dr-accent-soft); color: var(--dr-accent-text); border-color: var(--dr-accent-line); }
.md-doc-editor :deep(.md-mermaid-body) { display: flex; min-height: 160px; }
.md-doc-editor :deep(.md-mermaid-code) {
  width: 48%; padding: 10px 8px; border-right: 1px solid var(--line); background: var(--code-bg);
  font-family: 'JetBrains Mono', Consolas, monospace; font-size: 12px; line-height: 1.55;
  color: var(--text); cursor: text; overflow-x: hidden; overflow-y: auto;
}
.md-doc-editor :deep(.md-mermaid-editor) {
  display: block; width: 100%; min-height: 140px; height: 100%;
  border: 0; outline: none; resize: none; background: transparent;
  color: var(--text); font: inherit; line-height: inherit; cursor: text;
  white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: hidden; overflow-y: auto;
  padding: 0; margin: 0;
}
.md-doc-editor :deep(.md-mermaid-chart) { flex: 1; padding: 12px; display: flex; align-items: center; justify-content: center; overflow-x: auto; }
.md-doc-editor :deep(.md-mermaid[data-view="code"]) .md-mermaid-chart { display: none; }
.md-doc-editor :deep(.md-mermaid[data-view="code"]) .md-mermaid-code { width: 100%; border-right: 0; }
.md-doc-editor :deep(.md-mermaid[data-view="chart"]) .md-mermaid-code { display: none; }
.md-doc-editor :deep(.md-mermaid[data-view="chart"]) .md-mermaid-chart { width: 100%; }
/* 文本绘图放大预览 */
.md-mermaid-zoom-wrap {
  position: relative;
  width: min(1180px, 96vw);
  height: min(820px, 90vh);
  border-radius: 16px;
  background: var(--panel);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.32);
  overflow: hidden;
}
.md-mermaid-zoom-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  background-color: var(--bg);
  background-image: radial-gradient(#dbe3ee 1px, transparent 1px);
  background-size: 18px 18px;
  user-select: none;
}
.md-mermaid-zoom-stage:active {
  cursor: grabbing;
}
.md-mermaid-zoom-content {
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center center;
  will-change: transform;
  pointer-events: none;
}
.md-mermaid-zoom-content svg {
  display: block;
  max-width: none;
}
.md-mermaid-zoom-toolbar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 2;
}
.md-mermaid-zoom-toolbar .md-zoom-btn {
  width: auto;
  min-width: 30px;
  padding: 0 8px;
  font-size: 13px;
  white-space: nowrap;
}
.md-mermaid-source-dialog {
  width: min(720px, 94vw);
  padding: 16px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.32);
}
.md-mermaid-source-input {
  display: block;
  width: 100%;
  min-height: 280px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text);
  resize: vertical;
  outline: none;
}
.md-mermaid-source-input:focus {
  border-color: var(--dr-accent-line);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.12);
}
.md-row-board-btn {
  width: auto !important;
  padding: 0 7px;
  gap: 3px;
}
.md-doc-editor :deep(img.md-img-selected) {
  outline: 3px solid var(--dr-accent-solid);
  outline-offset: 2px;
  box-shadow: 0 0 0 5px rgba(59, 130, 246, 0.16);
}
/* ---------- 文档表格：与画板表格同款外观与交互 ---------- */
.md-doc-editor :deep(.md-doc-table) {
  position: relative;
  margin: 20px 0 18px 18px;
  user-select: none;
  -webkit-user-select: none;
}
.md-doc-editor :deep(.md-doc-table-stage) {
  position: relative;
}
.md-doc-editor :deep(.md-doc-table .md-doc-table-shell) {
  position: absolute;
  inset: 0;
  height: 100%;
  overflow: hidden;
  border: 1.5px solid var(--line-strong);
  border-radius: 2px;
  background: var(--panel);
  pointer-events: auto;
}
.md-doc-editor :deep(.md-doc-table .board-table-grid) {
  position: absolute;
  inset: 0;
  display: grid;
  pointer-events: auto;
}
.md-doc-editor :deep(.md-doc-table .board-table-cell) {
  position: relative;
  min-width: 0;
  min-height: 0;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  border-right: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
  font-size: 12px;
  line-height: 1.25;
  overflow: hidden;
  box-sizing: border-box;
  color: var(--text);
  background: transparent;
}
.md-doc-editor :deep(.md-doc-table .board-table-cell.is-header) {
  background: var(--elev);
  font-weight: 600;
}
.md-doc-editor :deep(.md-doc-table .board-table-cell.is-cell-selected) {
  box-shadow: inset 0 0 0 2px rgba(59, 130, 246, 0.65);
  z-index: 2;
}
.md-doc-editor :deep(.md-doc-table .board-table-cell.is-editing) {
  padding: 0;
}
.md-doc-editor :deep(.md-doc-table .board-cell-input) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: none;
  outline: 2px solid var(--dr-accent-solid);
  outline-offset: -2px;
  background: var(--panel);
  padding: 3px 5px;
  font: inherit;
  color: var(--text);
  text-align: left;
  user-select: text;
  -webkit-user-select: text;
}
.md-doc-editor :deep(.md-doc-table .bt-col-hotzones) {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 8px;
  display: grid;
  z-index: 8;
  pointer-events: none;
}
.md-doc-editor :deep(.md-doc-table .bt-col-hot) {
  pointer-events: auto;
  cursor: pointer;
  border-right: 1px solid transparent;
  background: transparent;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table .bt-col-hot:hover) {
  background: rgba(59, 130, 246, 0.35);
}
.md-doc-editor :deep(.md-doc-table .bt-col-hot.is-active) {
  background: rgba(59, 130, 246, 0.55);
}
.md-doc-editor :deep(.md-doc-table .bt-row-hotzones) {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 8px;
  display: grid;
  z-index: 8;
  pointer-events: none;
}
.md-doc-editor :deep(.md-doc-table .bt-row-hot) {
  pointer-events: auto;
  cursor: pointer;
  border-bottom: 1px solid transparent;
  background: transparent;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table .bt-row-hot:hover) {
  background: rgba(59, 130, 246, 0.35);
}
.md-doc-editor :deep(.md-doc-table .bt-row-hot.is-active) {
  background: rgba(59, 130, 246, 0.55);
}
/* 行列长按拖动排序：目标行列高亮提示 */
.md-doc-editor :deep(.md-doc-table.is-line-moving .bt-col-hot),
.md-doc-editor :deep(.md-doc-table.is-line-moving .bt-row-hot) {
  cursor: grabbing;
}
.md-doc-editor :deep(.md-doc-table .bt-col-hot.is-line-drop) {
  background: rgba(37, 99, 235, 0.85);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.35);
}
.md-doc-editor :deep(.md-doc-table .bt-row-hot.is-line-drop) {
  background: rgba(37, 99, 235, 0.85);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.35);
}
.md-doc-editor :deep(.md-row-lead.is-active),
.md-doc-editor :deep(.md-row-lead.is-active:hover) {
  background: var(--dr-accent-soft);
  border-color: var(--dr-accent-line);
  color: var(--dr-accent-text);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
}
.md-row-lead.is-active {
  background: var(--dr-accent-soft);
  border-color: var(--dr-accent-line);
  color: var(--dr-accent-text);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
}
.md-doc-editor :deep(.is-lead-selected) {
  outline: 2px solid rgba(59, 130, 246, 0.45);
  outline-offset: 2px;
  border-radius: 4px;
}
.md-doc-editor :deep(.md-doc-table .table-col-resizer),
.md-doc-editor :deep(.md-doc-table .table-row-resizer) {
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table:hover .table-col-resizer),
.md-doc-editor :deep(.md-doc-table:hover .table-row-resizer),
.md-doc-editor :deep(.md-doc-table.is-active .table-col-resizer),
.md-doc-editor :deep(.md-doc-table.is-active .table-row-resizer) {
  opacity: 1;
  pointer-events: all;
}
.md-doc-editor :deep(.md-doc-table .table-col-resizer) {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 10px;
  margin-left: -5px;
  z-index: 9;
  cursor: col-resize;
}
.md-doc-editor :deep(.md-doc-table .table-col-resizer::after) {
  content: '';
  position: absolute;
  left: 4px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table .table-col-resizer:hover::after) {
  background: var(--dr-accent-solid);
}
.md-doc-editor :deep(.md-doc-table .table-col-resizer.is-edge) {
  margin-left: -10px;
}
.md-doc-editor :deep(.md-doc-table .table-row-resizer.is-edge) {
  margin-top: -10px;
}
.md-doc-editor :deep(.md-doc-table .table-row-resizer) {
  position: absolute;
  left: 0;
  right: 0;
  height: 10px;
  margin-top: -5px;
  z-index: 9;
  cursor: row-resize;
}
.md-doc-editor :deep(.md-doc-table .table-row-resizer::after) {
  content: '';
  position: absolute;
  top: 4px;
  left: 0;
  right: 0;
  height: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table .table-row-resizer:hover::after) {
  background: var(--dr-accent-solid);
}
.md-doc-editor :deep(.md-doc-table .bt-insert) {
  position: absolute;
  z-index: 13;
  width: 12px;
  height: 12px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid #9dbaf6;
  background: var(--panel);
  color: var(--dr-accent-text);
  font-size: 9px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.12s ease, transform 0.14s ease, background-color 0.14s ease, border-color 0.14s ease;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.14);
}
.md-doc-editor :deep(.md-doc-table:hover .bt-insert),
.md-doc-editor :deep(.md-doc-table.is-active .bt-insert) {
  pointer-events: auto;
}
.md-doc-editor :deep(.md-doc-table .bt-insert-col) {
  top: -7px;
  transform: translate(-50%, -50%);
}
.md-doc-editor :deep(.md-doc-table .bt-insert-row) {
  left: -7px;
  transform: translate(-50%, -50%);
}
.md-doc-editor :deep(.md-doc-table .bt-insert::after) {
  content: '';
  position: absolute;
  inset: -8px;
}
.md-doc-editor :deep(.md-doc-table .bt-insert:hover) {
  opacity: 1;
  background: var(--dr-accent-solid);
  border-color: var(--dr-accent-solid);
  color: #ffffff;
  transform: translate(-50%, -50%) scale(1.28);
  z-index: 30;
}
.md-doc-editor :deep(.md-doc-table .bt-insert::before) {
  content: attr(data-tip);
  position: absolute;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.88);
  color: #ffffff;
  font-size: 10px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.12s ease 0.05s;
  z-index: 31;
}
.md-doc-editor :deep(.md-doc-table .bt-insert-col::before) {
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
}
.md-doc-editor :deep(.md-doc-table .bt-insert-row::before) {
  left: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
}
.md-doc-editor :deep(.md-doc-table .bt-insert:hover::before) {
  opacity: 1;
}
.md-doc-editor :deep(.md-doc-table .bt-guide) {
  position: absolute;
  background: rgba(59, 130, 246, 0.5);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.12s ease;
}
.md-doc-editor :deep(.md-doc-table .bt-guide-v) {
  top: 9px;
  left: 50%;
  width: 1.5px;
  height: var(--tbl-h, 96px);
  transform: translateX(-50%);
}
.md-doc-editor :deep(.md-doc-table .bt-guide-h) {
  left: 9px;
  top: 50%;
  height: 1.5px;
  width: var(--tbl-w, 640px);
  transform: translateY(-50%);
}
.md-doc-editor :deep(.md-doc-table .bt-insert:hover .bt-guide) {
  opacity: 1;
}

/* 文档表格悬浮工具栏（沿用画板表格工具栏样式） */
.md-table-bar {
  z-index: 80;
  gap: 2px;
  height: 34px;
  padding: 0 7px;
  box-sizing: border-box;
  max-width: calc(100vw - 16px);
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  font-size: 11px;
  color: var(--muted);
}
.md-table-bar::-webkit-scrollbar {
  display: none;
}
.md-table-bar.bt-context-bar {
  width: auto;
  min-width: min(320px, calc(100vw - 16px));
}
.md-table-ctx {
  gap: 2px;
}
.bt-fsel,
.bt-fsize {
  height: 24px;
  border: 1px solid var(--line);
  border-radius: 5px;
  font-size: 11px;
  color: var(--text);
  background: var(--panel);
  padding: 0 3px;
  outline: none;
  flex-shrink: 0;
}
.bt-fsel {
  width: 68px;
}
.bt-fsize {
  width: 50px;
}
.bt-align {
  width: 74px;
}
.board-stb-label {
  padding: 0 3px;
  font-weight: 500;
  color: var(--muted);
}
.board-stb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.12s ease, color 0.12s ease, transform 0.08s ease;
}
.board-stb-btn:hover:not(:disabled) {
  background: var(--elev);
  color: var(--dr-accent-text);
}
.board-stb-btn:active:not(:disabled) {
  transform: scale(0.94);
}
.board-stb-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
.board-stb-btn.is-active {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.board-stb-count {
  min-width: 16px;
  text-align: center;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.board-stb-sep {
  display: inline-block;
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--elev2);
  flex-shrink: 0;
}
.board-tb-color {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--line);
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
}
.board-tb-color input {
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}
/* ---------- 只读模式：无光标、无操作、无浮窗 ---------- */
.md-doc-editor { touch-action: manipulation; }
.md-readonly .md-doc-title,
.md-readonly .md-doc-editor {
  caret-color: transparent !important;
  cursor: default;
  outline: none;
  -webkit-user-modify: read-only;
}
.md-readonly .md-doc-title:focus,
.md-readonly .md-doc-editor:focus { outline: none; }
.md-readonly .md-doc-editor :deep(*) { cursor: default !important; }
.md-readonly .md-doc-editor :deep(.md-task-box),
.md-readonly .md-doc-editor :deep([data-mermaid-view]),
.md-readonly .md-doc-editor :deep([data-mermaid-editor]),
.md-readonly .md-doc-editor :deep(.board-edge-hit),
.md-readonly .md-doc-editor :deep(.board-edge-handles),
.md-readonly .md-doc-editor :deep(.board-edge),
.md-readonly .md-doc-editor :deep([data-doc-col-resizer]),
.md-readonly .md-doc-editor :deep([data-doc-row-resizer]),
.md-readonly .md-doc-editor :deep([data-doc-insert-col]),
.md-readonly .md-doc-editor :deep([data-doc-insert-row]) {
  pointer-events: none !important;
}
.md-readonly .md-doc-editor :deep(.md-board .board-node.is-selected > rect[stroke-dasharray]) {
  animation: none !important;
}
.md-readonly-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--panel);
  font-size: 11px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.md-readonly-toggle:hover { border-color: var(--dr-accent-line); color: var(--dr-accent-text); }
.md-readonly-toggle.is-readonly {
  border-color: var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.md-readonly-tag {
  font-size: 11px;
  color: var(--muted);
  padding: 0 4px;
  white-space: nowrap;
}
@media (max-width: 900px) {
  .md-row-bar {
    max-width: calc(100vw - 16px);
    flex-wrap: wrap;
    white-space: normal;
    row-gap: 3px;
    padding: 4px;
  }
  .md-row-bar .md-row-btn { min-width: 30px; height: 30px; }
  .md-row-bar .md-row-heading { height: 30px; }
  .md-lead-panel {
    max-width: calc(100vw - 16px);
    max-height: calc(100vh - 80px);
    overflow: auto;
  }
  .md-row-insert-menu { max-width: calc(100vw - 16px); }
}
</style>
