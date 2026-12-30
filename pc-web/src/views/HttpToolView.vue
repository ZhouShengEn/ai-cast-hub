<template>
  <div class="p-3 md:p-4">
    <!-- ==================== 头部 ==================== -->
    <div class="flex flex-wrap items-end justify-between gap-3 mb-3">
      <div>
        <h1 class="text-2xl font-bold text-surface-900">HTTP 接口调试</h1>
        <p class="text-sm text-gray-500 mt-1">
          接口列表、目录与请求记录保存在服务端（全局共享），支持目录管理、cURL 导入、OpenAPI 导入 / 导出与拖拽排序
        </p>
      </div>
    </div>

    <div ref="columnsEl" class="flex flex-col xl:flex-row gap-3 xl:gap-0" :class="resizing ? 'select-none' : ''">
      <!-- ==================== 左栏：接口列表（目录树） ==================== -->
      <!-- 收起态：细条，点击展开 -->
      <aside v-if="leftCollapsed" class="w-9 shrink-0">
        <button
          type="button"
          class="w-9 h-full min-h-[200px] rounded-xl border border-surface-200 bg-white hover:bg-surface-50 text-gray-400 hover:text-primary-600 flex flex-col items-center justify-center gap-2"
          title="展开接口列表"
          data-expand-left
          @click="leftCollapsed = false"
        >
          <span>▸</span>
          <span class="text-[11px] [writing-mode:vertical-rl] tracking-widest">接口列表</span>
        </button>
      </aside>
      <aside v-else class="w-full xl:w-[var(--left-w)] shrink-0 min-w-0" :style="{ '--left-w': leftWidth + 'px' }">
        <div class="bg-white rounded-xl border border-surface-200 shadow-sm flex flex-col">
          <div class="flex items-center justify-between px-4 py-3 border-b border-surface-100">
            <div class="flex items-center gap-1.5 min-w-0">
              <h2 class="font-semibold text-surface-900 truncate">接口列表</h2>
              <button
                type="button"
                class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-surface-50 shrink-0"
                title="收起接口列表，让出编辑空间"
                data-toggle-left
                @click="leftCollapsed = true"
              >◂</button>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                class="text-xs px-2 py-1 rounded-lg border border-surface-200 text-gray-600 hover:bg-surface-50"
                title="从 OpenAPI / JSON 文件导入"
                @click="triggerImport"
              >
                导入
              </button>
              <button
                type="button"
                class="text-xs px-2 py-1 rounded-lg border border-surface-200 text-gray-600 hover:bg-surface-50"
                :disabled="!apis.length && !folders.length"
                title="导出为 JSON / OpenAPI"
                @click="openExportModal"
              >
                导出
              </button>
            </div>
          </div>
          <input
            ref="importInputEl"
            type="file"
            accept="application/json,.json"
            class="hidden"
            @change="handleImportFile"
          />

          <!-- 根目录（虚拟目录：禁止编辑 / 删除） -->
          <div class="px-2 pt-2">
            <div
              class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-surface-50 border border-surface-100"
              :class="dragOverRoot ? 'ring-2 ring-primary-400 bg-primary-50' : ''"
              @dragover.prevent="onDragOverRoot"
              @dragleave="onDragLeave"
              @drop.prevent="onDropToRoot"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-sm">📁</span>
                <span class="text-sm font-semibold text-surface-900 whitespace-nowrap shrink-0">根目录</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-surface-200 text-gray-500" title="根目录禁止编辑与删除">内置</span>
              </div>
              <div class="flex items-center gap-1">
                <span class="text-[11px] text-gray-400">{{ rootApiCount }} 个接口</span>
                <button
                  type="button"
                  class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                  title="在根目录下新建子目录"
                  @click="openCreateFolder(null)"
                >
                  ＋
                </button>
                <button
                  type="button"
                  class="text-[11px] px-1.5 py-1 rounded-lg bg-primary-600 text-white hover:bg-primary-700 whitespace-nowrap"
                  @click="startNewApi(null)"
                >
                  新增接口
                </button>
              </div>
            </div>

            <!-- 根目录下的接口 -->
            <div v-if="rootApis.length" class="mt-1 space-y-0.5">
              <div
                v-for="api in sortedRootApis"
                :key="api.id"
                class="group px-2 py-2 rounded-lg cursor-pointer transition-colors"
                  :class="[
                    api.id === form.id ? 'bg-primary-50 ring-1 ring-primary-200' : 'hover:bg-surface-50',
                    dragOverApiId === api.id ? 'ring-2 ring-primary-400 bg-primary-50' : '',
                    draggingType === 'api' && draggingId === api.id ? 'opacity-40' : '',
                    String(apiHighlightId) === String(api.id) ? 'is-query-hit' : '',
                  ]"
                draggable="true"
                data-drag-api
                :data-api-id="api.id"
                @dragstart="onDragStart($event, 'api', api.id)"
                @dragend="onDragEnd"
                @dragover.prevent="onDragOverApi($event, api.id, null)"
                @dragleave="onDragLeave"
                @drop.prevent="onDropToApi($event, null, api.id)"
                @click="selectApi(api)"
              >
                <div class="flex items-start gap-2">
                  <span
                    class="shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold"
                    :class="methodClass(api.method)"
                  >
                    {{ api.method }}
                  </span>
                  <div class="flex-1 min-w-0">
                    <input
                      v-if="renamingId === api.id"
                      v-model="renamingName"
                      data-rename-input
                      class="w-full px-1 py-0.5 text-xs rounded border border-primary-400 outline-none"
                      @click.stop
                      @keydown.enter="commitRename(api)"
                      @keydown.esc="renamingId = null"
                      @blur="commitRename(api)"
                    />
                    <div v-else class="text-sm font-medium text-surface-900 truncate">
                      {{ api.name }}
                    </div>
                    <div class="text-[11px] text-gray-500 font-mono truncate">{{ api.url }}</div>
                  </div>
                  <div class="shrink-0 hidden group-hover:flex items-center gap-0.5">
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="重命名"
                      @click.stop="beginRename(api)"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="复制接口"
                      @click.stop="copyApi(api)"
                    >
                      ⧉
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="移动到目录"
                      @click.stop="openMoveApi(api)"
                    >
                      ⇄
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-red-500 hover:bg-white"
                      title="删除接口"
                      @click.stop="removeApi(api)"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 目录树：目录行 + 目录下接口 -->
            <div v-if="treeRows.length" class="mt-1 space-y-0.5">
              <template v-for="row in treeRows" :key="row.key">
                <!-- 目录行（可折叠 / 可拖拽 / 可接收拖入） -->
                <div
                  v-if="row.type === 'folder'"
                  class="group flex items-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-surface-50"
                  :style="{ paddingLeft: 8 + row.depth * 14 + 'px' }"
                  :class="[
                    dragOverFolderId === row.folder.id ? 'ring-2 ring-primary-400 bg-primary-50' : '',
                    draggingType === 'folder' && draggingId === row.folder.id ? 'opacity-40' : '',
                  ]"
                  draggable="true"
                  data-drag-folder
                  @dragstart="onDragStart($event, 'folder', row.folder.id)"
                  @dragend="onDragEnd"
                  @dragover.prevent="onDragOverFolder($event, row.folder.id)"
                  @dragleave="onDragLeave"
                  @drop.prevent="onDropToFolder($event, row.folder.id)"
                >
                  <button
                    type="button"
                    class="w-4 h-4 shrink-0 text-gray-400 hover:text-primary-600 flex items-center justify-center"
                    :title="collapsedFolders.has(row.folder.id) ? '展开目录' : '折叠目录'"
                    data-folder-toggle
                    @click.stop="toggleFolder(row.folder.id)"
                  >
                    {{ collapsedFolders.has(row.folder.id) ? '▸' : '▾' }}
                  </button>
                  <span class="text-sm shrink-0">{{ collapsedFolders.has(row.folder.id) ? '📂' : '📁' }}</span>
                  <span class="text-sm font-medium text-surface-900 truncate flex-1" :title="row.folder.name">
                    {{ row.folder.name }}
                  </span>
                  <span class="text-[11px] text-gray-400 shrink-0">{{ row.apiCount }} 个</span>
                  <div class="shrink-0 hidden group-hover:flex items-center gap-0.5">
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="在目录下新增接口"
                      @click.stop="startNewApi(row.folder.id)"
                    >
                      ＋
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="新建子目录"
                      @click.stop="openCreateFolder(row.folder.id)"
                    >
                      ▤
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                      title="编辑目录"
                      @click.stop="openEditFolder(row.folder)"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      class="w-6 h-6 rounded text-gray-400 hover:text-red-500 hover:bg-white"
                      title="删除目录（目录下接口会移到上级目录）"
                      @click.stop="removeFolder(row.folder)"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <!-- 目录下的接口（可拖拽 / 可接收拖入排序） -->
                <div
                  v-else
                  class="group px-2 py-2 rounded-lg cursor-pointer transition-colors"
                  :style="{ marginLeft: 8 + row.depth * 14 + 'px' }"
                  :class="[
                    row.api.id === form.id ? 'bg-primary-50 ring-1 ring-primary-200' : 'hover:bg-surface-50',
                    dragOverApiId === row.api.id ? 'ring-2 ring-primary-400 bg-primary-50' : '',
                    draggingType === 'api' && draggingId === row.api.id ? 'opacity-40' : '',
                    String(apiHighlightId) === String(row.api.id) ? 'is-query-hit' : '',
                  ]"
                  draggable="true"
                  data-drag-api
                  :data-api-id="row.api.id"
                  @dragstart="onDragStart($event, 'api', row.api.id)"
                  @dragend="onDragEnd"
                  @dragover.prevent="onDragOverApi($event, row.api.id, row.api.folderId)"
                  @dragleave="onDragLeave"
                  @drop.prevent="onDropToApi($event, row.api.folderId, row.api.id)"
                  @click="selectApi(row.api)"
                >
                  <div class="flex items-start gap-2">
                    <span
                      class="shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold"
                      :class="methodClass(row.api.method)"
                    >
                      {{ row.api.method }}
                    </span>
                    <div class="flex-1 min-w-0">
                      <input
                        v-if="renamingId === row.api.id"
                        v-model="renamingName"
                        data-rename-input
                        class="w-full px-1 py-0.5 text-xs rounded border border-primary-400 outline-none"
                        @click.stop
                        @keydown.enter="commitRename(row.api)"
                        @keydown.esc="renamingId = null"
                        @blur="commitRename(row.api)"
                      />
                      <div v-else class="text-sm font-medium text-surface-900 truncate">
                        {{ row.api.name }}
                      </div>
                      <div class="text-[11px] text-gray-500 font-mono truncate">{{ row.api.url }}</div>
                    </div>
                    <div class="shrink-0 hidden group-hover:flex items-center gap-0.5">
                      <button
                        type="button"
                        class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                        title="重命名"
                        @click.stop="beginRename(row.api)"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                        title="复制接口"
                        @click.stop="copyApi(row.api)"
                      >
                        ⧉
                      </button>
                      <button
                        type="button"
                        class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-white"
                        title="移动到目录"
                        @click.stop="openMoveApi(row.api)"
                      >
                        ⇄
                      </button>
                      <button
                        type="button"
                        class="w-6 h-6 rounded text-gray-400 hover:text-red-500 hover:bg-white"
                        title="删除接口"
                        @click.stop="removeApi(row.api)"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              </template>
            </div>

            <div v-if="!apis.length && !folders.length" class="px-4 py-8 text-center text-sm text-gray-400">
              暂无接口<br />
              <span class="text-xs">在中间填写参数后点「保存」即可存入根目录</span>
            </div>
          </div>
          <div class="h-2"></div>
        </div>
      </aside>
      <div
        v-if="!leftCollapsed"
        class="hidden xl:block w-2 shrink-0 cursor-col-resize rounded-full hover:bg-primary-100 transition-colors"
        :class="resizing === 'left' ? 'bg-primary-200' : 'bg-surface-100'"
        title="拖拽调整接口列表宽度"
        data-resize-left
        @mousedown="startResize('left', $event)"
      ></div>

      <!-- ==================== 中栏：接口请求 ==================== -->
      <section class="flex-1 min-w-0 space-y-3">
        <div class="bg-white rounded-xl border border-surface-200 shadow-sm p-3 md:p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <h2 class="font-semibold text-surface-900">接口请求</h2>
              <span v-if="form.id" class="text-[11px] text-primary-600">
                正在编辑接口「{{ form.name || '未命名' }}」
              </span>
              <span v-else class="text-[11px] text-gray-400">新接口（保存后进入左栏对应目录）</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                class="text-xs px-2.5 py-1.5 rounded-lg border border-primary-500 text-primary-600 hover:bg-primary-50"
                title="从浏览器开发者工具复制的 cURL 命令一键填入"
                @click="openCurlImport"
              >
                ⌘ 导入 cURL
              </button>
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 disabled:opacity-50"
                :disabled="saving"
                title="保存当前接口"
                @click="saveApi"
              >
                {{ saving ? '保存中…' : (form.id ? '更新接口' : '保存') }}
              </button>
            </div>
          </div>

          <!-- 接口名称 -->
          <div>
            <label class="text-xs text-gray-500">接口名称（留空自动按 URL 生成）</label>
            <input
              v-model="form.name"
              class="w-full mt-1 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500"
              placeholder="例如：获取设备列表"
            />
          </div>

          <!-- 所属目录 -->
          <div>
            <label class="text-xs text-gray-500">所属目录（默认根目录）</label>
            <div class="flex gap-2 mt-1">
              <select
                v-model="form.folderId"
                class="flex-1 min-w-0 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500 bg-white"
              >
                <option v-for="opt in folderOptions" :key="opt.key" :value="opt.id">
                  {{ opt.label }}
                </option>
              </select>
              <button
                type="button"
                class="shrink-0 px-3 py-2 rounded-lg border border-surface-200 text-xs text-gray-600 hover:bg-surface-50 whitespace-nowrap"
                @click="openCreateFolder(form.folderId || null)"
              >
                + 新建目录
              </button>
            </div>
          </div>

          <!-- 方法 + URL -->
          <div>
            <label class="text-xs text-gray-500">请求地址 URL</label>
            <div class="http-url-row flex flex-wrap gap-2 mt-1">
              <select
                v-model="form.method"
                class="http-method-select shrink-0 px-2 py-2 rounded-lg border text-sm font-semibold outline-none focus:border-primary-500"
                :class="methodClass(form.method)"
              >
                <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
              </select>
              <input
                v-model="form.url"
                class="http-url-input flex-1 min-w-0 px-3 py-2 rounded-lg border border-surface-200 text-sm font-mono outline-none focus:border-primary-500"
                placeholder="/api/v1/health 或 http://host:3000/api/v1/health"
                data-url-input
                @keydown.enter="sendRequest"
              />
              <button
                type="button"
                class="http-send-btn shrink-0 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 whitespace-nowrap"
                :disabled="sending"
                data-send-request
                @click="sendRequest"
              >
                <span
                  v-if="sending"
                  class="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"
                ></span>
                {{ sending ? '请求中…' : '发送' }}
              </button>
            </div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <button
                v-for="s in URL_SUGGESTIONS"
                :key="s"
                type="button"
                class="px-2 py-0.5 rounded-full bg-surface-100 text-[11px] text-gray-600 hover:bg-surface-200 font-mono"
                @click="form.url = s"
              >
                {{ s }}
              </button>
            </div>
          </div>

          <!-- 超时 + 设备认证头 -->
          <div class="flex flex-wrap items-center gap-3">
            <label class="text-xs text-gray-500 shrink-0">超时（秒）</label>
            <input
              v-model.number="form.timeoutSec"
              type="number"
              min="1"
              max="300"
              class="w-20 px-3 py-1.5 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500"
            />
            <button
              type="button"
              class="text-[11px] text-primary-600 hover:underline"
              @click="addAuthHeaders"
            >
              填入本机设备认证头
            </button>
            <span class="text-[11px] text-gray-400">默认 10 秒</span>
          </div>

          <!-- 请求参数：四个 Tab 共用一块区域，减少纵向占用 -->
          <div>
            <div class="flex items-center gap-1 border-b border-surface-100" role="tablist" aria-label="请求参数">
              <button
                v-for="tab in PARAM_TABS"
                :key="tab.value"
                type="button"
                role="tab"
                class="px-3 py-1.5 text-xs border-b-2 -mb-px transition-colors"
                :class="activeParamTab === tab.value
                  ? 'border-primary-600 text-primary-700 font-medium'
                  : 'border-transparent text-gray-500 hover:text-gray-800'"
                :data-param-tab="tab.value"
                @click="activeParamTab = tab.value"
              >{{ tab.label }}</button>
            </div>
          </div>
          <div v-show="activeParamTab === 'headers'">
          <!-- 请求头 -->
          <div>
            <div class="flex items-center justify-between">
              <label class="text-xs text-gray-500">请求头 Headers</label>
              <button
                type="button"
                class="text-[11px] text-primary-600 hover:underline"
                @click="addHeaderRow"
              >
                + 新增一行
              </button>
            </div>
            <div class="mt-2 space-y-2">
              <div v-for="(h, i) in form.headers" :key="i" class="flex items-center gap-2">
                <input
                  v-model="h.key"
                  list="http-header-keys"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="Header 名称"
                />
                <input
                  v-model="h.value"
                  list="http-header-values"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="值"
                />
                <button
                  type="button"
                  class="shrink-0 w-7 h-7 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                  title="删除该行"
                  @click="removeHeaderRow(i)"
                >
                  ✕
                </button>
              </div>
              <div v-if="!form.headers.length" class="text-[11px] text-gray-400">暂无请求头</div>
            </div>
            <datalist id="http-header-keys">
              <option v-for="k in COMMON_HEADERS" :key="k" :value="k"></option>
            </datalist>
            <datalist id="http-header-values">
              <option v-for="v in COMMON_HEADER_VALUES" :key="v" :value="v"></option>
            </datalist>
          </div>

          </div>
          <div v-show="activeParamTab === 'params'">
          <!-- Query Params 查询参数表格 -->
          <div>
            <div class="flex items-center justify-between">
              <label class="text-xs text-gray-500">Query Params 查询参数</label>
              <button
                type="button"
                class="text-[11px] text-primary-600 hover:underline"
                @click="addQueryRow"
              >
                + 新增一行
              </button>
            </div>
            <div class="mt-2 space-y-1.5">
              <div v-for="(p, i) in form.queryParams" :key="i" class="flex items-center gap-2">
                <input
                  type="checkbox"
                  class="w-3.5 h-3.5 accent-primary-600 shrink-0"
                  :checked="!p.disabled"
                  :data-query-enabled="i"
                  title="是否启用该参数"
                  @change="p.disabled = !$event.target.checked"
                />
                <input
                  v-model="p.key"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="参数名"
                />
                <input
                  v-model="p.value"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="值"
                />
                <button
                  type="button"
                  class="shrink-0 w-7 h-7 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                  title="删除该行"
                  @click="removeQueryRow(i)"
                >
                  ✕
                </button>
              </div>
              <div v-if="!form.queryParams.length" class="text-[11px] text-gray-400">暂无查询参数（发送时自动追加到 URL）</div>
            </div>
          </div>

          </div>
          <div v-show="activeParamTab === 'cookies'">
          <!-- Cookies 配置表格 -->
          <div>
            <div class="flex items-center justify-between">
              <label class="text-xs text-gray-500">Cookies</label>
              <button
                type="button"
                class="text-[11px] text-primary-600 hover:underline"
                @click="addCookieRow"
              >
                + 新增一行
              </button>
            </div>
            <div class="mt-2 space-y-1.5">
              <div v-for="(c, i) in form.cookies" :key="i" class="flex items-center gap-2">
                <input
                  type="checkbox"
                  class="w-3.5 h-3.5 accent-primary-600 shrink-0"
                  :checked="!c.disabled"
                  title="是否启用该 Cookie"
                  @change="c.disabled = !$event.target.checked"
                />
                <input
                  v-model="c.key"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="Cookie 名"
                />
                <input
                  v-model="c.value"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="值"
                />
                <button
                  type="button"
                  class="shrink-0 w-7 h-7 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                  title="删除该行"
                  @click="removeCookieRow(i)"
                >
                  ✕
                </button>
              </div>
              <div v-if="!form.cookies.length" class="text-[11px] text-gray-400">暂无 Cookie（发送时自动合并到 Cookie 请求头）</div>
            </div>
          </div>

          </div>
          <div v-show="activeParamTab === 'body'">
          <!-- 请求体（多模式：raw / form-urlencoded / binary） -->
          <div>
            <div class="flex items-center justify-between flex-wrap gap-2">
              <div class="flex items-center gap-2">
                <label class="text-xs text-gray-500">请求体 Body</label>
                <div class="flex rounded-lg border border-surface-200 overflow-hidden" role="tablist" aria-label="请求体模式">
                  <button
                    v-for="mode in BODY_MODES"
                    :key="mode.value"
                    type="button"
                    class="px-2 py-1 text-[11px]"
                    :class="form.bodyMode === mode.value ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-surface-50'"
                    :data-body-mode="mode.value"
                    @click="form.bodyMode = mode.value"
                  >
                    {{ mode.label }}
                  </button>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button
                  v-if="form.bodyMode === 'raw'"
                  type="button"
                  class="text-[11px] text-primary-600 hover:underline"
                  @click="formatBody"
                >
                  格式化 JSON
                </button>
                <span v-if="bodyDisabled" class="text-[11px] text-gray-400">
                  {{ form.method }} 请求不发送 Body
                </span>
              </div>
            </div>

            <!-- 高亮层 + 透明 textarea 叠放，获得「边打字边高亮」的效果 -->
            <div
              v-show="form.bodyMode === 'raw'"
              class="relative mt-1 rounded-lg border border-surface-200 overflow-hidden bg-white focus-within:border-primary-500"
            >
              <pre
                ref="bodyHighlightEl"
                aria-hidden="true"
                class="absolute inset-0 m-0 p-3 overflow-hidden whitespace-pre font-mono text-xs leading-[1.6] pointer-events-none"
                v-html="bodyHighlighted"
              ></pre>
              <textarea
                v-show="form.bodyMode === 'raw'"
                ref="bodyInputEl"
                v-model="form.body"
                wrap="off"
                spellcheck="false"
                class="relative block w-full h-[200px] p-3 bg-transparent font-mono text-xs leading-[1.6] text-transparent caret-primary-600 outline-none resize-y overflow-auto whitespace-pre selection:bg-primary-200"
                placeholder='{"key": "value"}'
                @scroll="syncBodyScroll"
              ></textarea>
            </div>

            <!-- form-urlencoded 表格 -->
            <div v-if="form.bodyMode === 'form'" class="mt-2 space-y-1.5">
              <div v-for="(f, i) in form.formData" :key="i" class="flex items-center gap-2">
                <input
                  v-model="f.key"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="字段名"
                />
                <input
                  v-model="f.value"
                  class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-surface-200 text-xs font-mono outline-none focus:border-primary-500"
                  placeholder="值"
                />
                <button
                  type="button"
                  class="shrink-0 w-7 h-7 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                  title="删除该行"
                  @click="removeFormRow(i)"
                >
                  ✕
                </button>
              </div>
              <button type="button" class="text-[11px] text-primary-600 hover:underline" @click="addFormRow">
                + 新增字段
              </button>
            </div>

            <!-- 二进制文件上传 -->
            <div v-if="form.bodyMode === 'binary'" class="mt-2">
              <input
                ref="binaryInputEl"
                type="file"
                class="hidden"
                data-binary-input
                @change="onBinaryFileChange"
              />
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="px-3 py-1.5 rounded-lg border border-surface-200 text-xs text-gray-600 hover:bg-surface-50"
                  @click="binaryInputEl?.click()"
                >
                  📎 选择文件
                </button>
                <span class="text-[11px] text-gray-500 truncate">
                  {{ form.binaryName || '未选择文件' }}
                  <span v-if="binaryFile" class="text-gray-400">（{{ formatBytes(binaryFile.size) }}）</span>
                </span>
                <button
                  v-if="form.binaryName"
                  type="button"
                  class="text-[11px] text-gray-400 hover:text-red-500"
                  @click="clearBinaryFile"
                >
                  清除
                </button>
              </div>
              <p class="mt-1 text-[10px] text-gray-400">以 multipart/form-data 上传，文件字段名默认 file</p>
            </div>
          </div>

          </div>

        </div>

        <!-- 本次响应（发送后立即看结果） -->
        <div class="bg-white rounded-xl border border-surface-200 shadow-sm p-3 md:p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold text-surface-900">本次响应</h2>
            <div v-if="response" class="flex items-center gap-3 text-xs">
              <span
                class="px-2 py-0.5 rounded-full font-bold"
                :class="response.error ? 'bg-red-100 text-red-600' : statusBadgeClass(response.status)"
              >
                {{ response.error ? '请求失败' : `${response.status} ${response.statusText || ''}` }}
              </span>
              <span class="text-gray-500">耗时 {{ response.duration }} ms</span>
            </div>
          </div>

          <div v-if="!response" class="py-8 text-center text-sm text-gray-400">
            点击「发送请求」后在此查看响应；历史记录见右栏
          </div>

          <div v-else class="mt-3 space-y-3">
            <div
              v-if="response.error"
              class="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600 break-all"
            >
              {{ response.error }}
            </div>

            <div v-if="response.responseHeaders.length" class="border border-surface-200 rounded-lg">
              <button
                type="button"
                class="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-gray-600 hover:bg-surface-50"
                @click="headersExpanded = !headersExpanded"
              >
                <span>响应头（{{ response.responseHeaders.length }}）</span>
                <span>{{ headersExpanded ? '收起 ▲' : '展开 ▼' }}</span>
              </button>
              <div v-show="headersExpanded" class="px-3 pb-3 space-y-1">
                <div
                  v-for="h in response.responseHeaders"
                  :key="h.key"
                  class="text-[11px] font-mono break-all"
                >
                  <span class="text-sky-700">{{ h.key }}</span>
                  <span class="text-gray-400">: </span>
                  <span class="text-gray-700">{{ h.value }}</span>
                </div>
              </div>
            </div>

            <div class="border border-surface-200 rounded-lg overflow-hidden">
              <div class="flex items-center justify-between px-3 py-2 bg-surface-50">
                <div class="flex items-center gap-2 text-xs font-medium text-gray-600">
                  <span>响应体</span>
                  <span
                    class="px-1.5 py-0.5 rounded text-[10px]"
                    :class="response.isJson ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-600'"
                  >
                    {{ response.isJson ? 'JSON' : '文本' }}
                  </span>
                </div>
                <div class="flex items-center gap-3">
                  <button type="button" class="text-[11px] text-primary-600 hover:underline" @click="copyResponse(response.body)">
                    复制
                  </button>
                  <button
                    type="button"
                    class="text-[11px] text-primary-600 hover:underline"
                    @click="bodyExpanded = !bodyExpanded"
                  >
                    {{ bodyExpanded ? '折叠 ▲' : '展开 ▼' }}
                  </button>
                </div>
              </div>
              <pre
                v-show="bodyExpanded"
                class="m-0 px-3 py-3 bg-surface-900 text-gray-100 text-xs font-mono leading-relaxed overflow-auto max-h-[420px] whitespace-pre-wrap break-all"
                v-html="responseHighlighted"
              ></pre>
            </div>
          </div>
        </div>
      </section>

      <div
        v-if="!rightCollapsed"
        class="hidden xl:block w-2 shrink-0 cursor-col-resize rounded-full hover:bg-primary-100 transition-colors"
        :class="resizing === 'right' ? 'bg-primary-200' : 'bg-surface-100'"
        title="拖拽调整调用历史宽度"
        data-resize-right
        @mousedown="startResize('right', $event)"
      ></div>
      <!-- ==================== 右栏：请求记录 ==================== -->
      <!-- 收起态细条 -->
      <aside v-if="rightCollapsed" class="w-9 shrink-0">
        <button
          type="button"
          class="w-9 h-full min-h-[200px] rounded-xl border border-surface-200 bg-white hover:bg-surface-50 text-gray-400 hover:text-primary-600 flex flex-col items-center justify-center gap-2"
          title="展开请求记录"
          data-expand-right
          @click="rightCollapsed = false"
        >
          <span>◂</span>
          <span class="text-[11px] [writing-mode:vertical-rl] tracking-widest">请求记录</span>
        </button>
      </aside>
      <aside v-else class="w-full xl:w-[var(--right-w)] shrink-0 min-w-0" :style="{ '--right-w': rightWidth + 'px' }">
        <div class="bg-white rounded-xl border border-surface-200 shadow-sm">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2.5 border-b border-surface-100">
            <div class="flex items-center gap-1.5 min-w-0 flex-1">
              <h2 class="font-semibold text-surface-900 truncate">请求记录</h2>
              <button
                type="button"
                class="w-6 h-6 rounded text-gray-400 hover:text-primary-600 hover:bg-surface-50 shrink-0"
                title="收起请求记录，让出编辑空间"
                data-toggle-right
                @click="rightCollapsed = true"
              >▸</button>
            </div>
            <span class="text-[11px] text-gray-400 whitespace-nowrap" title="全部接口数量">全部 {{ apis.length }} 个</span>
            <div class="flex items-center justify-end gap-2 w-full shrink-0">
              <button
                type="button"
                class="text-[11px] text-gray-500 hover:underline disabled:opacity-40"
                :disabled="!expandedRecordIds.size"
                title="折叠全部已展开的记录"
                data-collapse-all-records
                @click="collapseAllRecords"
              >
                折叠全部
              </button>
              <button
                type="button"
                class="text-[11px] text-gray-500 hover:underline"
                @click="loadRecords"
              >
                刷新
              </button>
              <button
                type="button"
                class="text-[11px] text-red-500 hover:underline disabled:opacity-40"
                :disabled="!records.length"
                @click="clearAllRecords"
              >
                清空
              </button>
            </div>
          </div>

          <div v-if="!records.length" class="px-4 py-8 text-center text-sm text-gray-400">
            暂无请求记录
          </div>

          <div v-else class="p-2 max-h-[640px] overflow-y-auto">
            <div
              v-for="rec in records"
              :key="rec.id"
              class="rounded-lg mb-1"
              :class="expandedRecordIds.has(rec.id) ? 'bg-surface-50 ring-1 ring-surface-200' : 'hover:bg-surface-50'"
              :data-record-id="rec.id"
              @contextmenu.prevent="openRecordMenu($event, rec)"
            >
              <!-- 概要行：窄栏下分两行，URL 与操作按钮互不挤压 -->
              <div
                class="px-2 py-2 cursor-pointer min-w-0"
                data-record-toggle
                @click="toggleRecord(rec.id)"
              >
                <div class="flex items-center gap-1.5 min-w-0">
                  <span
                    class="shrink-0 px-1 py-0.5 rounded text-[10px] font-bold w-12 text-center"
                    :class="methodClass(rec.method)"
                  >
                    {{ rec.method }}
                  </span>
                  <div class="flex-1 min-w-0 text-[11px] text-gray-500 font-mono truncate" :title="rec.url">
                    {{ rec.url }}
                  </div>
                  <span class="shrink-0 text-gray-400 text-[10px]">
                    {{ expandedRecordIds.has(rec.id) ? '▲' : '▼' }}
                  </span>
                </div>
                <div class="mt-1 flex items-center justify-between gap-1.5 min-w-0">
                  <div class="flex-1 min-w-0 text-[10px] text-gray-400 truncate">
                    {{ fmtTime(rec.createdAt) }}
                    <span class="font-bold" :class="rec.error ? 'text-red-500' : statusTextClass(rec.status)">
                      · {{ rec.error ? '失败' : rec.status ?? '-' }}
                    </span>
                    · {{ rec.duration }} ms
                  </div>
                  <div class="shrink-0 flex items-center gap-1">
                    <button
                      type="button"
                      class="px-1.5 py-0.5 rounded-md border border-primary-500 text-primary-600 text-[10px] whitespace-nowrap hover:bg-primary-50 disabled:opacity-40"
                      :disabled="sending"
                      title="使用这条记录的入参重新发起请求"
                      @click.stop="resend(rec)"
                    >
                      重发
                    </button>
                    <button
                      type="button"
                      class="w-5 h-5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50"
                      title="删除该记录"
                      @click.stop="removeRecord(rec)"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>

              <!-- 详情：完整入参 + 完整响应 -->
              <div v-if="expandedRecordIds.has(rec.id)" class="px-3 pb-3 space-y-3">
                <div>
                  <div class="text-[11px] font-semibold text-gray-600 mb-1">完整入参</div>
                  <div class="bg-surface-900 rounded-lg p-2 space-y-1">
                    <div class="text-[11px] font-mono text-amber-300 break-all">
                      {{ rec.method }} {{ rec.url }}
                    </div>
                    <div class="text-[11px] font-mono text-gray-400">超时 {{ rec.timeoutSec }}s</div>
                    <div
                      v-for="(h, i) in rec.headers.filter((x) => x.key)"
                      :key="i"
                      class="text-[11px] font-mono break-all"
                    >
                      <span class="text-sky-300">{{ h.key }}</span>
                      <span class="text-gray-500">: </span>
                      <span class="text-gray-300">{{ h.value }}</span>
                    </div>
                    <pre
                      v-if="rec.body"
                      class="m-0 mt-1 pt-1 border-t border-white/10 text-[11px] font-mono text-gray-200 overflow-auto max-h-[160px] whitespace-pre-wrap break-all"
                      v-html="highlightJson(rec.body)"
                    ></pre>
                    <div v-else class="text-[11px] text-gray-500">（无请求体）</div>
                  </div>
                </div>

                <div>
                  <div class="text-[11px] font-semibold text-gray-600 mb-1">完整响应</div>
                  <div v-if="rec.error" class="px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-600 break-all">
                    {{ rec.error }}
                  </div>
                  <div v-else class="bg-surface-900 rounded-lg p-2 space-y-1">
                    <div class="text-[11px] font-mono">
                      <span :class="statusTextClassDark(rec.status)">状态码 {{ rec.status }}</span>
                      <span class="text-gray-400"> · 耗时 {{ rec.duration }} ms</span>
                    </div>
                    <div
                      v-for="(h, i) in rec.responseHeaders"
                      :key="i"
                      class="text-[11px] font-mono break-all"
                    >
                      <span class="text-sky-300">{{ h.key }}</span>
                      <span class="text-gray-500">: </span>
                      <span class="text-gray-300">{{ h.value }}</span>
                    </div>
                    <pre
                      class="m-0 mt-1 pt-1 border-t border-white/10 text-[11px] font-mono text-gray-200 overflow-auto max-h-[220px] whitespace-pre-wrap break-all"
                      v-html="highlightJson(rec.responseBody || '(空响应体)')"
                    ></pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- ==================== 目录编辑弹窗 ==================== -->
    <Teleport to="body">
      <div
        v-if="folderModal.open"
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
        @click.self="closeFolderModal"
      >
        <div class="w-full max-w-md bg-white rounded-2xl shadow-2xl p-5">
          <h3 class="text-base font-semibold text-surface-900">
            {{ folderModal.mode === 'edit' ? '编辑目录' : '新建目录' }}
          </h3>
          <div class="mt-4 space-y-3">
            <div>
              <label class="text-xs text-gray-500">目录名称</label>
              <input
                v-model="folderModal.name"
                data-folder-modal-input
                maxlength="60"
                class="w-full mt-1 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500"
                placeholder="例如：设备接口"
                @keydown.enter="submitFolderModal"
              />
            </div>
            <div>
              <label class="text-xs text-gray-500">上级目录</label>
              <select
                v-model="folderModal.parentId"
                class="w-full mt-1 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500 bg-white"
              >
                <option
                  v-for="opt in folderParentOptions(folderModal.mode === 'edit' ? folderModal.id : null)"
                  :key="opt.key"
                  :value="opt.id"
                >
                  {{ opt.label }}
                </option>
              </select>
            </div>
            <div v-if="folderModal.error" class="text-xs text-red-500">{{ folderModal.error }}</div>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="px-3 py-2 rounded-lg border border-surface-200 text-sm text-gray-600 hover:bg-surface-50"
              @click="closeFolderModal"
            >
              取消
            </button>
            <button
              type="button"
              class="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
              :disabled="folderModal.submitting"
              @click="submitFolderModal"
            >
              {{ folderModal.submitting ? '保存中…' : '确定' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ==================== 移动接口弹窗 ==================== -->
    <Teleport to="body">
      <div
        v-if="moveModal.open"
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
        @click.self="moveModal.open = false"
      >
        <div class="w-full max-w-md bg-white rounded-2xl shadow-2xl p-5">
          <h3 class="text-base font-semibold text-surface-900">移动接口</h3>
          <p class="mt-1 text-xs text-gray-500 break-all">
            将「{{ moveModal.api?.name }}」移动到：
          </p>
          <select
            v-model="moveModal.folderId"
            class="w-full mt-3 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500 bg-white"
          >
            <option v-for="opt in folderOptions" :key="opt.key" :value="opt.id">
              {{ opt.label }}
            </option>
          </select>
          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="px-3 py-2 rounded-lg border border-surface-200 text-sm text-gray-600 hover:bg-surface-50"
              @click="moveModal.open = false"
            >
              取消
            </button>
            <button
              type="button"
              class="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
              :disabled="moveModal.submitting"
              @click="submitMoveApi"
            >
              {{ moveModal.submitting ? '移动中…' : '确定移动' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ==================== cURL 导入弹窗 ==================== -->
    <Teleport to="body">
      <div
        v-if="curlModal.open"
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
        @click.self="curlModal.open = false"
      >
        <div class="w-full max-w-2xl bg-white rounded-2xl shadow-2xl p-5">
          <h3 class="text-base font-semibold text-surface-900">导入 cURL</h3>
          <p class="mt-1 text-xs text-gray-500">
            粘贴浏览器开发者工具（Network → 右键 Copy as cURL）复制的命令，将自动解析方法、URL、请求头与请求体。
          </p>
          <textarea
            v-model="curlModal.text"
            spellcheck="false"
            class="mt-3 w-full h-48 p-3 rounded-xl border border-surface-200 font-mono text-xs leading-5 outline-none focus:border-primary-500 resize-y"
            placeholder="curl 'https://api.example.com/v1/items' -X POST -H 'Content-Type: application/json' -d '{&quot;name&quot;:&quot;demo&quot;}'"
          ></textarea>
          <div v-if="curlModal.error" class="mt-2 text-xs text-red-500">{{ curlModal.error }}</div>
          <div class="mt-4 flex justify-end gap-2">
            <button
              type="button"
              class="px-3 py-2 rounded-lg border border-surface-200 text-sm text-gray-600 hover:bg-surface-50"
              @click="curlModal.open = false"
            >
              取消
            </button>
            <button
              type="button"
              class="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700"
              @click="applyCurlImport"
            >
              解析并填入
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ==================== OpenAPI 导出弹窗 ==================== -->
    <Teleport to="body">
      <div
        v-if="exportModal.open"
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
        @click.self="exportModal.open = false"
      >
        <div class="w-full max-w-2xl bg-white rounded-2xl shadow-2xl p-5 flex flex-col max-h-[88vh]">
          <h3 class="text-base font-semibold text-surface-900">导出 OpenAPI</h3>
          <p class="mt-1 text-xs text-gray-500">
            目录路径自动映射为 tags（如「T3 / 接口测试」→ <code class="px-1 bg-surface-100 rounded">T3/接口测试</code>），请求参数、请求体与响应示例一并导出，可无损还原。
          </p>

          <div class="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <!-- 版本选择 -->
            <div>
              <label class="text-xs font-medium text-gray-600">规范版本</label>
              <div class="mt-2 flex flex-col gap-1.5">
                <label
                  v-for="v in OPENAPI_VERSIONS"
                  :key="v.value"
                  class="flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer text-sm"
                  :class="exportModal.version === v.value ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-surface-200 hover:bg-surface-50'"
                >
                  <input type="radio" name="openapi-version" :value="v.value" v-model="exportModal.version" class="accent-primary-600" />
                  {{ v.label }}
                </label>
              </div>
            </div>

            <!-- 目录勾选 -->
            <div>
              <div class="flex items-center justify-between">
                <label class="text-xs font-medium text-gray-600">选择目录</label>
                <button type="button" class="text-[11px] text-primary-600 hover:underline" @click="exportModal.selectedFolders = []">全选</button>
              </div>
              <div class="mt-2 max-h-[180px] overflow-y-auto space-y-1 rounded-lg border border-surface-200 p-2">
                <label class="flex items-center gap-2 px-1 py-1 text-xs text-gray-600">
                  <input type="checkbox" :checked="!exportModal.selectedFolders.length" disabled class="accent-primary-600" />
                  <span>全部（含根目录）· 不勾选则默认全量</span>
                </label>
                <label
                  v-for="opt in folderOptions.filter((o) => o.id)"
                  :key="opt.key"
                  class="flex items-center gap-2 px-1 py-1 text-xs text-gray-600 hover:bg-surface-50 rounded"
                >
                  <input type="checkbox" :value="opt.id" v-model="exportModal.selectedFolders" class="accent-primary-600" />
                  <span class="truncate">{{ opt.label.replace(/^[　└\s]+/, '') }}</span>
                </label>
                <div v-if="!folders.length" class="text-[11px] text-gray-400 px-1 py-2">暂无目录，仅可全量导出</div>
              </div>
            </div>
          </div>

          <div v-if="exportModal.error" class="mt-3 text-xs text-red-500">{{ exportModal.error }}</div>

          <!-- 预览 -->
          <div class="mt-4 min-h-0 flex-1 flex flex-col">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium text-gray-600">预览</label>
              <button type="button" class="text-[11px] text-primary-600 hover:underline" data-preview-export @click="previewExport">生成预览</button>
            </div>
            <pre
              v-if="exportModal.preview"
              class="mt-2 flex-1 min-h-[120px] max-h-[240px] m-0 p-3 rounded-lg bg-surface-900 text-gray-100 text-[11px] font-mono overflow-auto whitespace-pre-wrap"
            >{{ exportModal.preview }}</pre>
            <div v-else class="mt-2 flex-1 min-h-[80px] rounded-lg border border-dashed border-surface-200 flex items-center justify-center text-xs text-gray-400">
              点击「生成预览」查看导出的 OpenAPI 文档结构
            </div>
          </div>

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="px-3 py-2 rounded-lg border border-surface-200 text-sm text-gray-600 hover:bg-surface-50"
              @click="exportModal.open = false"
            >
              取消
            </button>
            <button
              type="button"
              class="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700"
              data-submit-export
              @click="submitExport"
            >
              导出文件
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 请求记录右键菜单：轻量浮层，不新增弹窗 -->
    <div
      v-if="recordMenu.open"
      class="fixed z-[80] min-w-[168px] py-1 rounded-xl border border-surface-200 bg-white shadow-lg"
      :style="{ left: recordMenu.x + 'px', top: recordMenu.y + 'px' }"
      data-record-context-menu
      @click.stop
    >
      <button
        v-for="item in RECORD_MENU_ITEMS"
        :key="item.action"
        type="button"
        class="w-full text-left px-3 py-1.5 text-xs text-gray-700 hover:bg-surface-50 hover:text-primary-600 whitespace-nowrap"
        :data-copy-action="item.action"
        @click="copyRecordField(item.action)"
      >{{ item.label }}</button>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import httpToolApi from '../api/httpTool'
// cURL / OpenAPI 工具只在导入导出时用到：按需加载，减小路由首屏体积
const OPENAPI_VERSIONS = [
  { value: '3.1', label: 'OpenAPI 3.1' },
  { value: '3.0', label: 'OpenAPI 3.0' },
  { value: '2.0', label: 'Swagger 2.0' },
]
let curlModulePromise = null
function loadCurlModule() {
  if (!curlModulePromise) curlModulePromise = import('../utils/curlTool')
  return curlModulePromise
}
let openApiModulePromise = null
function loadOpenApiModule() {
  if (!openApiModulePromise) openApiModulePromise = import('../utils/openapiTool')
  return openApiModulePromise
}

const showToast = inject('showToast', () => {})
const route = useRoute()
const router = useRouter()
/** 全局搜索跳转 ?api=&hl=api 的目标高亮 */
const apiHighlightId = ref(null)
let apiHighlightTimer = 0
let httpQueryMounted = false
function markApiHighlight(id) {
  clearTimeout(apiHighlightTimer)
  apiHighlightId.value = String(id)
  apiHighlightTimer = setTimeout(() => { apiHighlightTimer = 0; apiHighlightId.value = null }, 2800)
}
/** 消费 ?api=：展开所在目录、回填接口、滚动并高亮条目，随后清掉 query */
async function applyHttpRouteQuery() {
  const q = route.query || {}
  const apiId = q.api != null ? String(q.api) : ''
  if (!apiId) return
  try {
    if (!apis.value.length) await loadApis()
    if (!folders.value.length) await loadFolders()
    const api = apis.value.find((a) => String(a.id) === apiId)
    if (!api) { showToast('未找到对应接口', 'info'); return }
    let fid = api.folderId
    let guard = 0
    while (fid && guard++ < 32) {
      collapsedFolders.delete(fid)
      const f = folders.value.find((x) => String(x.id) === String(fid))
      fid = f?.parentId || null
    }
    selectApi(api)
    await nextTick()
    const el = document.querySelector(`[data-api-id="${apiId.replace(/["\\]/g, '\\$&')}"]`)
    if (el) {
      el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      markApiHighlight(apiId)
    }
  } finally {
    if (route.query && Object.keys(route.query).length) {
      router.replace({ path: route.path, query: {} }).catch(() => {})
    }
  }
}
watch(() => [route.query.api, route.query.hl], () => { if (httpQueryMounted) applyHttpRouteQuery() })

const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']

const RECORD_MENU_ITEMS = [
  { action: 'url', label: '复制 URL' },
  { action: 'curl-cmd', label: '复制 cURL（cmd）' },
  { action: 'curl-bash', label: '复制 cURL（bash）' },
  { action: 'req-headers', label: '复制 Request Headers' },
  { action: 'req-body', label: '复制 Request Body' },
  { action: 'res-headers', label: '复制 Response Headers' },
  { action: 'res-body', label: '复制 Response Body' },
]
const DEFAULT_TIMEOUT_SEC = 10
const BODY_MODES = [
  { value: 'raw', label: 'raw / JSON' },
  { value: 'form', label: 'form' },
  { value: 'binary', label: 'binary' },
]

// 请求参数顶层 Tab：Params / Body / Headers / Cookies
const PARAM_TABS = [
  { value: 'params', label: 'Params' },
  { value: 'body', label: 'Body' },
  { value: 'headers', label: 'Headers' },
  { value: 'cookies', label: 'Cookies' },
]

const COMMON_HEADERS = [
  'Accept',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'X-Device-UUID',
  'X-Transfer-Key',
  'X-Requested-With',
]
const COMMON_HEADER_VALUES = [
  'application/json',
  'application/x-www-form-urlencoded',
  'text/plain',
  'multipart/form-data',
  'application/json; charset=utf-8',
  'Bearer ',
  'no-cache',
]
const URL_SUGGESTIONS = ['/api/v1/health', '/api/v1/server/info', `${location.origin}/api/v1/health`]

// ============================================================
// 状态
// ============================================================
const apis = ref([])
const folders = ref([])
const records = ref([])

const sending = ref(false)
const saving = ref(false)

/** 请求编辑区表单 */
const form = reactive({
  id: null,
  name: '',
  method: 'GET',
  url: '/api/v1/health',
  folderId: null,
  timeoutSec: DEFAULT_TIMEOUT_SEC,
  headers: [{ key: '', value: '' }],
  body: '',
  bodyMode: 'raw',
  // Params / Body(form) / Cookies 与 Headers 保持一致：默认自带一行空条目
  queryParams: [{ key: '', value: '', disabled: false }],
  cookies: [{ key: '', value: '', disabled: false }],
  formData: [{ key: '', value: '', type: 'text', fileName: '' }],
  binaryName: '',
  responseExample: '',
  sortOrder: 0,
})

/** 二进制文件（仅本地内存，不持久化文件内容） */
const binaryFile = ref(null)
const binaryInputEl = ref(null)

/** 左右栏折叠：调用历史默认收起，把宽度让给编辑区 */
const leftCollapsed = ref(false)
const rightCollapsed = ref(true)

/** 三栏宽度（px），可通过拖拽分割线调整；左右列表默认加宽，保证文字完整显示 */
const LEFT_MIN = 260
const RIGHT_MIN = 280
const leftWidth = ref(300)
const rightWidth = ref(320)
const resizing = ref(null) // 'left' | 'right'

/** 请求参数 Tab */
const activeParamTab = ref('params')

/** 请求记录右键菜单 */
const recordMenu = ref({ open: false, x: 0, y: 0, record: null })

/** 三栏拖拽分割线 */
const columnsEl = ref(null)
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
  // 收起的栏只占 36px 细条；中间编辑区至少保留 380px
  const occupiedRight = rightCollapsed.value ? 36 : rightWidth.value + 8
  const occupiedLeft = leftCollapsed.value ? 36 : leftWidth.value + 8
  if (resizing.value === 'left') {
    const max = Math.max(LEFT_MIN, Math.min(520, rect.width - occupiedRight - 400))
    leftWidth.value = Math.max(LEFT_MIN, Math.min(event.clientX - rect.left, max))
  } else {
    const max = Math.max(RIGHT_MIN, Math.min(560, rect.width - occupiedLeft - 400))
    rightWidth.value = Math.max(RIGHT_MIN, Math.min(rect.right - event.clientX, max))
  }
}
function stopResize() {
  resizing.value = null
  window.removeEventListener('mousemove', onResizeMove)
  window.removeEventListener('mouseup', stopResize)
}
onUnmounted(() => {
  clearTimeout(apiHighlightTimer)
  stopResize()
  window.removeEventListener('mousedown', onGlobalPointerDown)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('scroll', closeRecordMenu, true)
})

/** 目录树折叠集合（折叠的目录 id 集合） */
const collapsedFolders = reactive(new Set())

/** 拖拽状态 */
const draggingType = ref(null) // 'api' | 'folder'
const draggingId = ref(null)
const dragOverFolderId = ref(null)
const dragOverApiId = ref(null)
const dragOverRoot = ref(false)

/** 请求记录多展开集合 */
const expandedRecordIds = reactive(new Set())

/** OpenAPI 导出弹窗 */
const exportModal = reactive({
  open: false,
  version: '3.1',
  selectedFolders: [],
  submitting: false,
  error: '',
  preview: '',
})

/** 本次响应 */
const response = ref(null)
const bodyExpanded = ref(true)
const headersExpanded = ref(false)

/** 左栏行内重命名 */
const renamingId = ref(null)
const renamingName = ref('')

/** 请求体高亮层（滚动同步用） */
const bodyHighlightEl = ref(null)
const bodyInputEl = ref(null)

/** 导入文件 input */
const importInputEl = ref(null)

/** 目录弹窗 */
const folderModal = reactive({
  open: false,
  mode: 'create',
  id: null,
  name: '',
  parentId: null,
  error: '',
  submitting: false,
})

/** 移动接口弹窗 */
const moveModal = reactive({
  open: false,
  api: null,
  folderId: null,
  submitting: false,
})

/** cURL 导入弹窗 */
const curlModal = reactive({
  open: false,
  text: '',
  error: '',
})

const bodyDisabled = computed(() => form.method === 'GET' || form.method === 'HEAD')

/** 请求体高亮 HTML */
const bodyHighlighted = computed(() => {
  const text = form.body || ''
  if (!text.trim()) return '<span class="text-gray-300"> </span>'
  return highlightJson(text)
})

/** 响应体高亮 HTML */
const responseHighlighted = computed(() => {
  const res = response.value
  if (!res) return ''
  const raw = res.body ?? ''
  if (!res.isJson) return escapeHtml(raw)
  return highlightJson(raw)
})

// ---- 目录树辅助 ----

/** 按 sortOrder（其次创建时间）排序的目录列表 */
const sortedFolders = computed(() =>
  [...folders.value].sort((a, b) => {
    const so = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)
    if (so !== 0) return so
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  })
)

/** 根目录下的接口（按 sortOrder 排序） */
const rootApis = computed(() => apis.value.filter((a) => !a.folderId))
const sortedRootApis = computed(() =>
  [...rootApis.value].sort((a, b) =>
    (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)
    || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  )
)

const rootApiCount = computed(() => rootApis.value.length)

/** 扁平化目录树选项（供下拉框 / 目录选择使用） */
function flattenFolderOptions() {
  const childrenMap = new Map()
  for (const folder of sortedFolders.value) {
    const key = folder.parentId || '__root__'
    if (!childrenMap.has(key)) childrenMap.set(key, [])
    childrenMap.get(key).push(folder)
  }
  const out = [{ key: 'root', id: null, label: '根目录', depth: 0 }]
  const walk = (parentKey, depth) => {
    for (const folder of childrenMap.get(parentKey) || []) {
      out.push({
        key: folder.id,
        id: folder.id,
        label: `${'　'.repeat(depth + 1)}└ ${folder.name}`,
        depth: depth + 1,
      })
      walk(folder.id, depth + 1)
    }
  }
  walk('__root__', 0)
  return out
}

const folderOptions = computed(() => flattenFolderOptions())

/** 目录编辑弹窗的上级目录选项（编辑时排除自身及其子孙） */
function folderParentOptions(excludeId) {
  if (!excludeId) return folderOptions.value
  const excluded = new Set([excludeId])
  let changed = true
  while (changed) {
    changed = false
    for (const folder of folders.value) {
      if (!excluded.has(folder.id) && excluded.has(folder.parentId)) {
        excluded.add(folder.id)
        changed = true
      }
    }
  }
  return folderOptions.value.filter((opt) => opt.id === null || !excluded.has(opt.id))
}

/** 目录树行（目录 + 其下接口，按树形先序排列） */
const treeRows = computed(() => {
  const childrenMap = new Map()
  const apisByFolder = new Map()
  for (const folder of sortedFolders.value) {
    const key = folder.parentId || '__root__'
    if (!childrenMap.has(key)) childrenMap.set(key, [])
    childrenMap.get(key).push(folder)
  }
  for (const api of apis.value) {
    if (!api.folderId) continue
    if (!apisByFolder.has(api.folderId)) apisByFolder.set(api.folderId, [])
    apisByFolder.get(api.folderId).push(api)
  }
  // 每个目录下的接口按 sortOrder 排序
  for (const list of apisByFolder.values()) {
    list.sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
  }
  const rows = []
  const walk = (parentKey, depth) => {
    for (const folder of childrenMap.get(parentKey) || []) {
      const apiList = apisByFolder.get(folder.id) || []
      const isCollapsed = collapsedFolders.has(folder.id)
      rows.push({ key: `folder-${folder.id}`, type: 'folder', folder, depth, apiCount: apiList.length })
      if (isCollapsed) continue // 折叠：隐藏其下接口与子目录
      for (const api of apiList) {
        rows.push({ key: `api-${api.id}`, type: 'api', api, depth: depth + 1 })
      }
      walk(folder.id, depth + 1)
    }
  }
  walk('__root__', 0)
  return rows
})

// ============================================================
// 加载数据
// ============================================================
async function loadFolders() {
  try {
    const data = await httpToolApi.listFolders()
    folders.value = data?.list || []
  } catch (e) {
    showToast('加载目录失败: ' + e.message, 'error')
  }
}

async function loadApis() {
  try {
    const data = await httpToolApi.listApis()
    apis.value = data?.list || []
  } catch (e) {
    showToast('加载接口列表失败: ' + e.message, 'error')
  }
}

async function loadAll() {
  await Promise.all([loadApis(), loadFolders()])
}

async function loadRecords() {
  try {
    const data = await httpToolApi.listRecords()
    records.value = data?.list || []
  } catch (e) {
    showToast('加载请求记录失败: ' + e.message, 'error')
  }
}

// ============================================================
// 目录折叠 / 拖拽排序
// ============================================================
function toggleFolder(id) {
  if (collapsedFolders.has(id)) collapsedFolders.delete(id)
  else collapsedFolders.add(id)
}

function onDragStart(event, type, id) {
  draggingType.value = type
  draggingId.value = id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', `${type}:${id}`)
  }
}

function onDragEnd() {
  draggingType.value = null
  draggingId.value = null
  dragOverFolderId.value = null
  dragOverApiId.value = null
  dragOverRoot.value = false
}

function onDragOverFolder(event, folderId) {
  if (draggingType.value === 'folder' && draggingId.value === folderId) return
  dragOverFolderId.value = folderId
  dragOverApiId.value = null
  dragOverRoot.value = false
}

function onDragOverApi(event, apiFolderId, apiId) {
  if (draggingType.value === 'api' && draggingId.value === apiId) return
  dragOverApiId.value = apiId
  dragOverFolderId.value = null
  dragOverRoot.value = false
}

function onDragOverRoot() {
  dragOverRoot.value = true
  dragOverFolderId.value = null
  dragOverApiId.value = null
}

function onDragLeave() {
  dragOverFolderId.value = null
  dragOverApiId.value = null
  dragOverRoot.value = false
}

/** 拖到目录上：接口移入该目录末尾；目录成为其子目录 */
async function onDropToFolder(event, targetFolderId) {
  const type = draggingType.value
  const id = draggingId.value
  onDragEnd()
  if (!type || !id || id === targetFolderId) return
  try {
    if (type === 'api') {
      const data = await httpToolApi.reorderApi(id, targetFolderId, null)
      if (data?.list) apis.value = data.list
      showToast('接口已移动到目录', 'success')
    } else {
      const data = await httpToolApi.reorderFolder(id, targetFolderId, null)
      if (data?.list) folders.value = data.list
      showToast('目录已移动', 'success')
    }
  } catch (e) {
    showToast('移动失败: ' + e.message, 'error')
  }
}

/** 拖到接口上：移到该接口所在目录，并排在其前面 */
async function onDropToApi(event, folderId, beforeApiId) {
  const type = draggingType.value
  const id = draggingId.value
  onDragEnd()
  if (type !== 'api' || !id || id === beforeApiId) return
  try {
    const data = await httpToolApi.reorderApi(id, folderId || null, beforeApiId)
    if (data?.list) apis.value = data.list
    showToast('接口顺序已更新', 'success')
  } catch (e) {
    showToast('排序失败: ' + e.message, 'error')
  }
}

/** 拖到根目录：移到根目录（接口）/ 提升为根目录子目录（目录） */
async function onDropToRoot() {
  const type = draggingType.value
  const id = draggingId.value
  onDragEnd()
  if (!type || !id) return
  try {
    if (type === 'api') {
      const data = await httpToolApi.reorderApi(id, null, null)
      if (data?.list) apis.value = data.list
      showToast('接口已移到根目录', 'success')
    } else {
      const data = await httpToolApi.reorderFolder(id, null, null)
      if (data?.list) folders.value = data.list
      showToast('目录已移到根目录', 'success')
    }
  } catch (e) {
    showToast('移动失败: ' + e.message, 'error')
  }
}

// ============================================================
// 接口列表操作
// ============================================================
function startNewApi(folderId = null) {
  form.id = null
  form.name = ''
  form.method = 'GET'
  form.url = '/api/v1/health'
  form.folderId = folderId && folders.value.some((f) => f.id === folderId) ? folderId : null
  form.timeoutSec = DEFAULT_TIMEOUT_SEC
  form.headers = [{ key: '', value: '' }]
  form.body = ''
  form.bodyMode = 'raw'
  form.queryParams = [{ key: '', value: '', disabled: false }]
  form.cookies = [{ key: '', value: '', disabled: false }]
  form.formData = [{ key: '', value: '', type: 'text', fileName: '' }]
  form.binaryName = ''
  form.responseExample = ''
  form.sortOrder = 0
  binaryFile.value = null
  response.value = null
  renamingId.value = null
}

/** 点击接口条目：回填全部参数 */
function selectApi(api) {
  form.id = api.id
  form.name = api.name || ''
  form.method = api.method || 'GET'
  form.url = api.url || ''
  form.folderId = api.folderId || null
  form.timeoutSec = api.timeoutSec || DEFAULT_TIMEOUT_SEC
  form.headers = (api.headers && api.headers.length)
    ? api.headers.map((h) => ({ key: h.key || '', value: h.value || '' }))
    : [{ key: '', value: '' }]
  form.body = api.body || ''
  form.bodyMode = api.bodyMode || (!api.body ? 'raw' : inferBodyMode(api))
  form.queryParams = (api.queryParams || []).map((p) => ({ ...p }))
  form.cookies = (api.cookies || []).map((c) => ({ ...c }))
  form.formData = (api.formData || []).map((f) => ({ ...f }))
  form.binaryName = api.binaryName || ''
  form.responseExample = api.responseExample || ''
  form.sortOrder = api.sortOrder || 0
  binaryFile.value = null
  response.value = null
  ensureParamRows()
}

/** 兼容旧接口数据：根据 body / headers 推断 bodyMode */
function inferBodyMode(api) {
  const ct = (api.headers || []).find((h) => String(h.key || '').toLowerCase() === 'content-type')
  const v = String(ct?.value || '').toLowerCase()
  if (v.includes('x-www-form-urlencoded')) return 'form'
  if (v.includes('octet-stream')) return 'binary'
  return 'raw'
}

function beginRename(api) {
  renamingId.value = api.id
  renamingName.value = api.name || ''
  nextTick(() => {
    const el = document.querySelector('input[data-rename-input]')
    if (el) el.focus()
  })
}

async function commitRename(api) {
  if (renamingId.value !== api.id) return
  const name = (renamingName.value || '').trim()
  renamingId.value = null
  if (!name || name === api.name) return
  try {
    // 部分更新：只传 name，其余字段沿用原值
    const data = await httpToolApi.updateApi(api.id, { name })
    const idx = apis.value.findIndex((a) => a.id === api.id)
    if (idx !== -1 && data?.api) apis.value.splice(idx, 1, data.api)
    if (form.id === api.id) form.name = name
    showToast('接口已重命名', 'success')
  } catch (e) {
    showToast('重命名失败: ' + e.message, 'error')
  }
}

async function removeApi(api) {
  if (!window.confirm(`确认删除接口「${api.name}」？`)) return
  try {
    await httpToolApi.deleteApi(api.id)
    apis.value = apis.value.filter((a) => a.id !== api.id)
    if (form.id === api.id) form.id = null
    showToast('接口已删除', 'success')
  } catch (e) {
    showToast('删除失败: ' + e.message, 'error')
  }
}

/** 复制接口：默认复制到原目录，复制后立即回填编辑 */
async function copyApi(api) {
  try {
    const data = await httpToolApi.copyApi(api.id, { folderId: api.folderId || null })
    if (data?.api) {
      apis.value.unshift(data.api)
      selectApi(data.api)
    }
    showToast(`已复制接口「${api.name}」`, 'success')
  } catch (e) {
    showToast('复制失败: ' + e.message, 'error')
  }
}

function openMoveApi(api) {
  moveModal.open = true
  moveModal.api = api
  moveModal.folderId = api.folderId || null
  moveModal.submitting = false
}

async function submitMoveApi() {
  const api = moveModal.api
  if (!api || moveModal.submitting) return
  moveModal.submitting = true
  try {
    const data = await httpToolApi.moveApi(api.id, moveModal.folderId)
    if (data?.api) {
      const idx = apis.value.findIndex((a) => a.id === api.id)
      if (idx !== -1) apis.value.splice(idx, 1)
      apis.value.unshift(data.api)
      if (form.id === api.id) form.folderId = data.api.folderId || null
    }
    moveModal.open = false
    showToast('接口已移动', 'success')
  } catch (e) {
    showToast('移动失败: ' + e.message, 'error')
  } finally {
    moveModal.submitting = false
  }
}

async function saveApi() {
  const url = form.url.trim()
  if (!url) {
    showToast('请先填写请求地址 URL', 'warning')
    return
  }
  saving.value = true
  const payload = {
    name: form.name,
    method: form.method,
    url,
    folderId: form.folderId || null,
    timeoutSec: Number(form.timeoutSec) || DEFAULT_TIMEOUT_SEC,
    headers: form.headers.map((h) => ({ key: h.key, value: h.value })),
    body: form.body,
    bodyMode: form.bodyMode,
    queryParams: form.queryParams.map((p) => ({ ...p })),
    cookies: form.cookies.map((c) => ({ ...c })),
    formData: form.formData.map((f) => ({ ...f })),
    binaryName: form.binaryName,
    responseExample: form.responseExample,
    sortOrder: form.sortOrder,
  }
  try {
    const data = form.id
      ? await httpToolApi.updateApi(form.id, payload)
      : await httpToolApi.createApi(payload)
    if (data?.api) {
      form.id = data.api.id
      form.name = data.api.name
      form.folderId = data.api.folderId || null
      form.sortOrder = data.api.sortOrder || 0
      const idx = apis.value.findIndex((a) => a.id === data.api.id)
      if (idx !== -1) apis.value.splice(idx, 1, data.api)
      else apis.value.unshift(data.api)
    }
    showToast(form.id ? '接口已保存' : '接口已新增', 'success')
  } catch (e) {
    showToast('保存失败: ' + e.message, 'error')
  } finally {
    saving.value = false
  }
}

// ============================================================
// 目录操作
// ============================================================
function openCreateFolder(parentId = null) {
  folderModal.open = true
  folderModal.mode = 'create'
  folderModal.id = null
  folderModal.name = ''
  folderModal.parentId = parentId && folders.value.some((f) => f.id === parentId) ? parentId : null
  folderModal.error = ''
  folderModal.submitting = false
  nextTick(() => {
    const el = document.querySelector('[data-folder-modal-input]')
    if (el) el.focus()
  })
}

function openEditFolder(folder) {
  folderModal.open = true
  folderModal.mode = 'edit'
  folderModal.id = folder.id
  folderModal.name = folder.name
  folderModal.parentId = folder.parentId || null
  folderModal.error = ''
  folderModal.submitting = false
  nextTick(() => {
    const el = document.querySelector('[data-folder-modal-input]')
    if (el) el.focus()
  })
}

function closeFolderModal() {
  if (folderModal.submitting) return
  folderModal.open = false
}

async function submitFolderModal() {
  if (folderModal.submitting) return
  const name = (folderModal.name || '').trim()
  if (!name) {
    folderModal.error = '请输入目录名称'
    return
  }
  folderModal.submitting = true
  folderModal.error = ''
  try {
    if (folderModal.mode === 'edit') {
      const data = await httpToolApi.updateFolder(folderModal.id, {
        name,
        parentId: folderModal.parentId || null,
      })
      if (data?.folder) {
        const idx = folders.value.findIndex((f) => f.id === data.folder.id)
        if (idx !== -1) folders.value.splice(idx, 1, data.folder)
      }
      if (form.folderId === folderModal.id) {
        // 保持当前接口归属目录不变
      }
      showToast('目录已更新', 'success')
    } else {
      const data = await httpToolApi.createFolder({
        name,
        parentId: folderModal.parentId || null,
      })
      if (data?.folder) {
        folders.value.push(data.folder)
        // 在编辑区新建目录时，自动选中新目录便于保存接口
        form.folderId = data.folder.id
      }
      showToast('目录已创建', 'success')
    }
    folderModal.open = false
  } catch (e) {
    folderModal.error = e.message || '操作失败'
  } finally {
    folderModal.submitting = false
  }
}

async function removeFolder(folder) {
  const childCount = folders.value.filter((f) => f.parentId === folder.id).length
  const apiCount = apis.value.filter((a) => a.folderId === folder.id).length
  const tips = []
  if (apiCount) tips.push(`目录下 ${apiCount} 个接口`)
  if (childCount) tips.push(`${childCount} 个子目录`)
  const extra = tips.length ? `，${tips.join('、')}将移到上级目录` : ''
  if (!window.confirm(`确认删除目录「${folder.name}」？${extra}（不会删除接口）`)) return
  try {
    const data = await httpToolApi.deleteFolder(folder.id)
    // 本地同步目录归属，避免整页闪烁
    const parentId = folder.parentId || null
    folders.value = folders.value
      .filter((f) => f.id !== folder.id)
      .map((f) => (f.parentId === folder.id ? { ...f, parentId } : f))
    apis.value = apis.value.map((a) => (a.folderId === folder.id ? { ...a, folderId: parentId } : a))
    if (form.folderId === folder.id) form.folderId = parentId
    if (folderModal.id === folder.id) folderModal.open = false
    const moved = data?.movedApis ? `，${data.movedApis} 个接口已移到上级目录` : ''
    showToast(`目录已删除${moved}`, 'success')
  } catch (e) {
    showToast('删除目录失败: ' + e.message, 'error')
  }
}

// ============================================================
// 导入 / 导出
// ============================================================
function triggerImport() {
  importInputEl.value?.click()
}

async function handleImportFile(event) {
  const file = event.target?.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const text = await file.text()
    let doc
    try {
      doc = JSON.parse(text)
    } catch (_) {
      throw new Error('文件不是合法的 JSON')
    }
    let payload = doc
    let isOpenApi = false
    // 自动识别 OpenAPI / Swagger 文档
    if (doc && (doc.openapi || doc.swagger)) {
      const { importOpenApi } = await loadOpenApiModule()
      const parsed = importOpenApi(doc)
      if (!parsed.ok) throw new Error(parsed.error)
      payload = { folders: parsed.folders, apis: parsed.apis }
      isOpenApi = true
    }
    const data = await httpToolApi.importAll(payload, 'merge')
    await loadAll()
    const skipped = data?.apisSkipped ? `，跳过重复 ${data.apisSkipped} 个` : ''
    showToast(`${isOpenApi ? 'OpenAPI 导入' : '导入'}完成：新增目录 ${data?.foldersAdded || 0} 个，接口 ${data?.apisAdded || 0} 个${skipped}`, 'success')
  } catch (e) {
    showToast('导入失败: ' + e.message, 'error')
  }
}

/** 打导出弹窗（选版本 / 勾选目录） */
function openExportModal() {
  exportModal.open = true
  exportModal.version = '3.1'
  exportModal.selectedFolders = [] // 空 = 全部
  exportModal.error = ''
  exportModal.preview = ''
}

/** 生成导出文档（用于预览或下载） */
async function buildExportDoc() {
  const { exportOpenApi } = await loadOpenApiModule()
  const folderIds = exportModal.selectedFolders.length ? exportModal.selectedFolders : null
  return exportOpenApi({
    folders: folders.value,
    apis: apis.value,
    version: exportModal.version,
    folderIds,
  })
}

async function previewExport() {
  try {
    exportModal.preview = JSON.stringify(await buildExportDoc(), null, 2)
    exportModal.error = ''
  } catch (e) {
    exportModal.error = '生成预览失败: ' + e.message
  }
}

/** 确认导出为文件 */
async function submitExport() {
  try {
    const doc = await buildExportDoc()
    const isSwagger = exportModal.version === '2.0'
    const json = JSON.stringify(doc, null, 2)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
    a.download = `${isSwagger ? 'swagger2' : 'openapi'}-${exportModal.version}-${stamp}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    exportModal.open = false
    const count = Object.values(doc.paths || {}).reduce((n, m) => n + Object.keys(m).length, 0)
    showToast(`已导出 ${count} 个接口（${isSwagger ? 'Swagger 2.0' : 'OpenAPI ' + exportModal.version}）`, 'success')
  } catch (e) {
    exportModal.error = '导出失败: ' + e.message
  }
}

/** 保留内部 JSON 导出（兼容旧脚本） */
async function exportAll() {
  try {
    const data = await httpToolApi.exportAll()
    const json = JSON.stringify(data, null, 2)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `http-tool-export-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    showToast('已导出内部 JSON', 'success')
  } catch (e) {
    showToast('导出失败: ' + e.message, 'error')
  }
}

// ============================================================
// cURL 导入
// ============================================================
function openCurlImport() {
  curlModal.open = true
  curlModal.text = ''
  curlModal.error = ''
}

async function applyCurlImport() {
  const { parseCurl } = await loadCurlModule()
  const parsed = parseCurl(curlModal.text)
  if (!parsed.ok) {
    curlModal.error = parsed.error
    return
  }
  const keepFolderId = form.folderId || null
  form.id = null
  form.name = ''
  form.method = parsed.data.method || 'GET'
  form.url = parsed.data.url
  form.headers = parsed.data.headers?.length
    ? parsed.data.headers.map((h) => ({ key: h.key || '', value: h.value || '' }))
    : [{ key: '', value: '' }]
  form.body = parsed.data.body || ''
  form.folderId = keepFolderId
  response.value = null
  curlModal.open = false
  showToast('已解析 cURL 并填入请求参数，确认后点击「保存」即可入库', 'success')
}

// ============================================================
// Query Params / Cookies / form-urlencoded / 二进制 操作
// ============================================================
/** 与 Headers 一致：每个参数表至少保留一行空条目 */
function ensureParamRows() {
  if (!form.queryParams.length) form.queryParams.push({ key: '', value: '', disabled: false })
  if (!form.cookies.length) form.cookies.push({ key: '', value: '', disabled: false })
  if (!form.formData.length) form.formData.push({ key: '', value: '', type: 'text', fileName: '' })
}
watch(activeParamTab, ensureParamRows)

function addQueryRow() { form.queryParams.push({ key: '', value: '', disabled: false }) }
function removeQueryRow(i) { form.queryParams.splice(i, 1); ensureParamRows() }
function addCookieRow() { form.cookies.push({ key: '', value: '', disabled: false }) }
function removeCookieRow(i) { form.cookies.splice(i, 1); ensureParamRows() }
function addFormRow() { form.formData.push({ key: '', value: '', type: 'text', fileName: '' }) }
function removeFormRow(i) { form.formData.splice(i, 1); ensureParamRows() }

function onBinaryFileChange(event) {
  const file = event.target?.files?.[0]
  if (!file) return
  binaryFile.value = file
  form.binaryName = file.name
  showToast(`已选择文件：${file.name}（${formatBytes(file.size)}）`, 'info')
}

function clearBinaryFile() {
  binaryFile.value = null
  form.binaryName = ''
  if (binaryInputEl.value) binaryInputEl.value.value = ''
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

// ============================================================
// 请求记录：多条展开 / 折叠全部
// ============================================================
async function toggleRecord(id) {
  if (expandedRecordIds.has(id)) {
    expandedRecordIds.delete(id)
    return
  }
  expandedRecordIds.add(id)
  // 列表接口只返回摘要，展开时按需加载请求/响应体
  const rec = records.value.find((r) => r.id === id)
  if (rec && !rec._detailLoaded) {
    try {
      const data = await httpToolApi.getRecord(id)
      const detail = data?.record
      if (detail) Object.assign(rec, detail, { _detailLoaded: true })
    } catch (e) {
      showToast('加载请求记录详情失败: ' + e.message, 'error')
    }
  }
}

function collapseAllRecords() {
  expandedRecordIds.clear()
}

// ============================================================
// Headers 行操作
// ============================================================
function addHeaderRow() {
  form.headers.push({ key: '', value: '' })
}

function removeHeaderRow(index) {
  form.headers.splice(index, 1)
  if (!form.headers.length) addHeaderRow()
}

function addAuthHeaders() {
  const deviceUuid = localStorage.getItem('deviceUuid')
  const transferKey = localStorage.getItem('transferKey')
  if (!deviceUuid && !transferKey) {
    showToast('本机尚未注册设备（无 deviceUuid / transferKey）', 'warning')
    return
  }
  upsertHeader('X-Device-UUID', deviceUuid || '')
  upsertHeader('X-Transfer-Key', transferKey || '')
  showToast('已填入设备认证请求头', 'success')
}

function upsertHeader(key, value) {
  const found = form.headers.find((h) => h.key.trim().toLowerCase() === key.toLowerCase())
  if (found) {
    found.value = value
    return
  }
  const empty = form.headers.find((h) => !h.key.trim())
  if (empty) {
    empty.key = key
    empty.value = value
  } else {
    form.headers.push({ key, value })
  }
}

// ============================================================
// 请求体编辑
// ============================================================
/** 同步高亮层滚动，保证高亮文字与输入文字重合 */
function syncBodyScroll() {
  const ta = bodyInputEl.value
  const hl = bodyHighlightEl.value
  if (!ta || !hl) return
  hl.scrollTop = ta.scrollTop
  hl.scrollLeft = ta.scrollLeft
}

function formatBody() {
  const text = (form.body || '').trim()
  if (!text) {
    showToast('请求体为空', 'warning')
    return
  }
  try {
    form.body = JSON.stringify(JSON.parse(text), null, 2)
    showToast('已格式化', 'success')
  } catch (_) {
    showToast('不是合法 JSON，无法格式化', 'warning')
  }
}

// ============================================================
// 发送请求
// ============================================================
async function sendRequest() {
  if (sending.value) return
  const url = form.url.trim()
  if (!url) {
    showToast('请先填写请求地址 URL', 'warning')
    return
  }

  sending.value = true
  const timeoutMs = (Number(form.timeoutSec) || DEFAULT_TIMEOUT_SEC) * 1000
  const startedAt = Date.now()
  const finalUrl = buildFinalUrl()
  const requestBody = buildRequestBody()
  const requestHeaders = buildHeaderMap()

  // FormData 由浏览器自动设置 multipart boundary，删除手写的 Content-Type
  if (typeof FormData !== 'undefined' && requestBody instanceof FormData) {
    for (const key of Object.keys(requestHeaders)) {
      if (key.toLowerCase() === 'content-type') delete requestHeaders[key]
    }
  }

  let result
  try {
    const res = await axios.request({
      url: finalUrl,
      method: form.method,
      headers: requestHeaders,
      data: requestBody,
      timeout: timeoutMs,
      maxContentLength: 30 * 1024 * 1024,
      maxBodyLength: 30 * 1024 * 1024,
      validateStatus: () => true,
    })
    const rawBody = normalizeBody(res.data)
    result = {
      status: res.status,
      statusText: res.statusText || '',
      duration: Date.now() - startedAt,
      responseHeaders: normalizeHeaders(res.headers),
      body: rawBody,
      isJson: isJsonText(rawBody),
      error: null,
    }
  } catch (e) {
    result = {
      status: null,
      statusText: '',
      duration: Date.now() - startedAt,
      responseHeaders: [],
      body: '',
      isJson: false,
      error: buildErrorMessage(e, Number(form.timeoutSec) || DEFAULT_TIMEOUT_SEC),
    }
  }

  response.value = result
  sending.value = false
  bodyExpanded.value = true

  // 落库为一条请求记录（全局共享）
  try {
    const data = await httpToolApi.createRecord({
      name: form.name,
      method: form.method,
      url: finalUrl,
      timeoutSec: Number(form.timeoutSec) || DEFAULT_TIMEOUT_SEC,
      headers: form.headers.map((h) => ({ key: h.key, value: h.value })),
      body: form.body,
      bodyMode: form.bodyMode,
      queryParams: form.queryParams.map((p) => ({ ...p })),
      cookies: form.cookies.map((c) => ({ ...c })),
      status: result.status,
      statusText: result.statusText,
      duration: result.duration,
      responseHeaders: result.responseHeaders,
      responseBody: result.body,
      error: result.error,
    })
    if (data?.record) {
      data.record._detailLoaded = true
      records.value.unshift(data.record)
      expandedRecordIds.add(data.record.id)
    }
  } catch (e) {
    showToast('请求已发出，但记录保存失败: ' + e.message, 'error')
  }

  if (result.error) showToast(result.error, 'error')
  else if (result.status >= 400) showToast(`请求完成，服务端返回 ${result.status}`, 'warning')
  else showToast(`请求成功（${result.status}，${result.duration}ms）`, 'success')
}

/** 一键重发：把该记录的入参回填到请求页并立即发起新请求 */
async function resend(rec) {
  if (sending.value) return
  form.id = null
  form.name = rec.name || ''
  form.method = rec.method || 'GET'
  form.url = rec.url || ''
  form.folderId = null
  form.timeoutSec = rec.timeoutSec || DEFAULT_TIMEOUT_SEC
  form.headers = (rec.headers && rec.headers.length)
    ? rec.headers.map((h) => ({ key: h.key || '', value: h.value || '' }))
    : [{ key: '', value: '' }]
  form.body = rec.body || ''
  form.bodyMode = rec.bodyMode || 'raw'
  form.queryParams = (rec.queryParams || []).map((p) => ({ ...p }))
  form.cookies = (rec.cookies || []).map((c) => ({ ...c }))
  window.scrollTo({ top: 0, behavior: 'smooth' })
  await sendRequest()
}

async function removeRecord(rec) {
  try {
    await httpToolApi.deleteRecord(rec.id)
    records.value = records.value.filter((r) => r.id !== rec.id)
    expandedRecordIds.delete(rec.id)
  } catch (e) {
    showToast('删除失败: ' + e.message, 'error')
  }
}

async function clearAllRecords() {
  if (!records.value.length) return
  if (!window.confirm(`确认清空全部 ${records.value.length} 条请求记录？`)) return
  try {
    await httpToolApi.clearRecords()
    records.value = []
    expandedRecordIds.clear()
    showToast('请求记录已清空', 'success')
  } catch (e) {
    showToast('清空失败: ' + e.message, 'error')
  }
}

// ---- 请求组装 ----
function buildHeaderMap() {
  const map = {}
  for (const h of form.headers) {
    const key = (h.key || '').trim()
    if (key) map[key] = h.value ?? ''
  }
  // Cookies → Cookie 请求头（合并已有 Cookie 头）
  const cookiePairs = (form.cookies || [])
    .filter((c) => c && c.key && !c.disabled)
    .map((c) => `${encodeURIComponent(c.key)}=${encodeURIComponent(c.value || '')}`)
  if (cookiePairs.length) {
    const existing = Object.keys(map).find((k) => k.toLowerCase() === 'cookie')
    const merged = existing ? `${map[existing]}; ${cookiePairs.join('; ')}` : cookiePairs.join('; ')
    if (existing) delete map[existing]
    map.Cookie = merged
  }
  return map
}

/** 最终请求 URL：合并 Query Params（不覆盖 URL 已有同名参数） */
function buildFinalUrl() {
  let url = form.url.trim()
  const pairs = (form.queryParams || [])
    .filter((p) => p && p.key && !p.disabled)
    .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value || '')}`)
  if (!pairs.length) return url
  const joiner = url.includes('?') ? '&' : '?'
  return `${url}${joiner}${pairs.join('&')}`
}

/** 构造请求体：raw 解析 JSON / form-urlencoded 字符串 / binary FormData */
function buildRequestBody() {
  if (bodyDisabled.value) return undefined
  const mode = form.bodyMode || 'raw'
  if (mode === 'form') {
    const pairs = (form.formData || [])
      .filter((f) => f && f.key && f.type !== 'file')
      .map((f) => [f.key, f.value || ''])
    return pairs.length ? new URLSearchParams(pairs) : undefined
  }
  if (mode === 'binary') {
    if (!binaryFile.value) return undefined
    const fd = new FormData()
    fd.append('file', binaryFile.value)
    for (const f of (form.formData || []).filter((x) => x && x.key && x.type !== 'file')) {
      fd.append(f.key, f.value || '')
    }
    return fd
  }
  // raw
  const text = (form.body || '').trim()
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch (_) {
    return text
  }
}

function buildErrorMessage(error, timeoutSecValue) {
  const code = error?.code
  if (code === 'ECONNABORTED' || /timeout/i.test(error?.message || '')) {
    return `请求超时：超过 ${timeoutSecValue} 秒未收到响应`
  }
  if (code === 'ERR_NETWORK' || code === 'ECONNREFUSED') {
    return '网络错误：无法连接到目标地址（服务未启动、地址错误或被浏览器 CORS 拦截）'
  }
  return error?.message || '请求失败'
}

function normalizeHeaders(raw) {
  if (!raw) return []
  const source = typeof raw.toJSON === 'function' ? raw.toJSON() : raw
  return Object.keys(source).map((k) => ({ key: k, value: String(source[k]) }))
}

function normalizeBody(data) {
  if (data === null || data === undefined) return ''
  if (typeof data === 'string') {
    const trimmed = data.trim()
    if (!trimmed) return ''
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2)
    } catch (_) {
      return data
    }
  }
  try {
    return JSON.stringify(data, null, 2)
  } catch (_) {
    return String(data)
  }
}

function isJsonText(text) {
  if (!text) return false
  const trimmed = text.trim()
  if (!/^[[{]/.test(trimmed)) return false
  try {
    JSON.parse(trimmed)
    return true
  } catch (_) {
    return false
  }
}

// ============================================================
// 展示辅助
// ============================================================
function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** JSON 语法高亮：key / string / number / boolean / null 分色 */
const JSON_TOKEN_RE =
  /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g

function highlightJson(text) {
  return escapeHtml(text).replace(JSON_TOKEN_RE, (match) => {
    let cls = 'text-lime-300'
    if (/^"/.test(match)) {
      cls = /:$/.test(match) ? 'text-sky-300' : 'text-amber-300'
    } else if (/^(true|false)$/.test(match)) {
      cls = 'text-purple-300'
    } else if (match === 'null') {
      cls = 'text-gray-500'
    }
    return `<span class="${cls}">${match}</span>`
  })
}

function methodClass(m) {
  switch ((m || '').toUpperCase()) {
    case 'GET':
      return 'text-emerald-600 bg-emerald-50 border-emerald-200'
    case 'POST':
      return 'text-blue-600 bg-blue-50 border-blue-200'
    case 'PUT':
      return 'text-amber-600 bg-amber-50 border-amber-200'
    case 'DELETE':
      return 'text-red-600 bg-red-50 border-red-200'
    case 'PATCH':
      return 'text-purple-600 bg-purple-50 border-purple-200'
    default:
      return 'text-gray-600 bg-gray-50 border-gray-200'
  }
}

function statusBadgeClass(status) {
  if (status >= 200 && status < 400) return 'bg-emerald-100 text-emerald-700'
  return 'bg-red-100 text-red-600'
}

function statusTextClass(status) {
  if (status >= 200 && status < 400) return 'text-emerald-600'
  return 'text-red-500'
}

/** 深色面板（记录详情）里的状态码配色 */
function statusTextClassDark(status) {
  if (status >= 200 && status < 400) return 'text-emerald-400'
  return 'text-red-400'
}

function fmtTime(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

async function copyResponse(text, label = '已复制') {
  if (!text) {
    showToast('内容为空，无可复制内容', 'warning')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    showToast(label, 'success')
  } catch (_) {
    showToast('复制失败，请手动选择复制', 'error')
  }
}

/** 打开请求记录右键菜单（限制在视口内） */
function openRecordMenu(event, rec) {
  const menuWidth = 180
  const menuHeight = RECORD_MENU_ITEMS.length * 28 + 12
  recordMenu.value = {
    open: true,
    x: Math.min(event.clientX, window.innerWidth - menuWidth - 8),
    y: Math.min(event.clientY, window.innerHeight - menuHeight - 8),
    record: rec,
  }
}

function closeRecordMenu() {
  if (recordMenu.value.open) recordMenu.value = { open: false, x: 0, y: 0, record: null }
}

/** 右键菜单 7 项复制能力 */
async function copyRecordField(action) {
  const rec = recordMenu.value.record
  closeRecordMenu()
  if (!rec) return
  const { buildCurlCommand, formatHeaderLines } = await loadCurlModule()
  const request = {
    method: rec.method,
    url: rec.url,
    headers: rec.headers || [],
    body: rec.body || '',
  }
  const map = {
    url: () => [rec.url || '', 'URL 已复制'],
    'curl-cmd': () => [buildCurlCommand(request, 'cmd'), 'cURL（cmd）已复制'],
    'curl-bash': () => [buildCurlCommand(request, 'bash'), 'cURL（bash）已复制'],
    'req-headers': () => [formatHeaderLines(rec.headers), 'Request Headers 已复制'],
    'req-body': () => [rec.body || '', 'Request Body 已复制'],
    'res-headers': () => [formatHeaderLines(rec.responseHeaders), 'Response Headers 已复制'],
    'res-body': () => [rec.responseBody || '', 'Response Body 已复制'],
  }
  const [text, label] = (map[action] || (() => ['', '']))()
  await copyResponse(text, label)
}

function onGlobalPointerDown(event) {
  if (!event.target?.closest?.('[data-record-context-menu]')) closeRecordMenu()
}
function onGlobalKeydown(event) {
  if (event.key === 'Escape') closeRecordMenu()
}

onMounted(() => {
  httpQueryMounted = true
  Promise.resolve(loadAll()).then(() => applyHttpRouteQuery()).catch(() => {})
  loadRecords()
  window.addEventListener('mousedown', onGlobalPointerDown)
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('scroll', closeRecordMenu, true)
})
</script>

<style scoped>
/* 小屏下保证 URL 输入与发送按钮始终可见：按钮换行占满整行，点击区域更大 */
@media (max-width: 640px) {
  .http-url-row {
    align-items: stretch;
  }
  .http-url-input {
    flex: 1 1 calc(100% - 106px);
    min-width: 0;
  }
  .http-send-btn {
    flex: 1 0 100%;
    min-height: 42px;
  }
}
</style>
