<template>
  <Teleport to="body">
    <Transition name="board-fade">
      <div
        v-if="open"
        class="fixed inset-0 z-[95] flex items-center justify-center bg-black/60"
        :class="fullscreen ? 'p-0' : 'p-0 sm:p-4'"
        data-board-editor
        :data-board-fullscreen-state="fullscreen ? 'on' : 'off'"
      >
        <div
          ref="shellEl"
          class="w-full h-full sm:h-[92vh] sm:max-w-[1500px] flex flex-col bg-white sm:rounded-2xl shadow-2xl overflow-hidden"
          :class="fullscreen ? 'board-shell-fullscreen' : ''"
          data-board-shell
          :data-board-is-fullscreen="fullscreen ? 'true' : 'false'"
        >
          <!-- 顶部工具栏 -->
          <header class="shrink-0 border-b border-surface-200 bg-white">
            <div class="flex flex-wrap items-center gap-2 px-2.5 py-2 md:px-3" data-board-toolbar>
              <div class="flex items-center gap-2 min-w-0">
                <span class="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-primary-50 text-primary-600 shrink-0">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="14" width="7" height="7" rx="1.5" /><path d="M10 6.5h4M17.5 10v4" />
                  </svg>
                </span>
                <div class="min-w-0">
                  <div class="text-sm font-semibold text-surface-900 leading-4">画板</div>
                  <div class="text-[10px] text-gray-400 leading-3.5 hidden sm:block" data-board-stats>
                    {{ local.nodes.length }} 个节点 · {{ local.edges.length }} 条连线
                  </div>
                </div>
              </div>

              <span class="board-tool-sep"></span>

              <div class="flex items-center gap-1">
                <button type="button" class="board-tool-btn !px-2" title="撤销 (Ctrl+Z)" data-board-undo :disabled="historyIdx <= 0" @click="undo">↶</button>
                <button type="button" class="board-tool-btn !px-2" title="重做 (Ctrl+Y)" data-board-redo :disabled="historyIdx >= history.length - 1" @click="redo">↷</button>
                <button type="button" class="board-tool-btn !px-2" title="复制选中图形 (Ctrl+C / Ctrl+D)" data-board-duplicate :disabled="!hasSelection" @click="duplicateSelection">⧉</button>
                <button type="button" class="board-tool-btn board-tool-danger !px-2" title="删除选中 (Delete)" data-board-delete :disabled="!hasSelection" @click="deleteSelection">🗑</button>
              </div>

              <span class="board-tool-sep hidden sm:inline-block"></span>

              <!-- 插入菜单 -->
              <div class="relative" data-board-menu-wrap>
                <button type="button" class="board-tool-btn" :class="openMenu === 'insert' ? '!bg-primary-50 !text-primary-700 !border-primary-500' : ''" data-board-insert-toggle @click.stop="toggleMenu('insert')">＋ 插入 ▾</button>
                <div v-if="openMenu === 'insert'" class="board-dropdown-menu left-0 right-auto w-48" data-board-insert-menu @click.stop>
                  <button type="button" class="board-dropdown-item" data-board-insert="image" @click="insertKind('image')">🖼️ 图片</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="table" @click="insertKind('table')">▦ 表格</button>
                  <div class="board-dropdown-title">图表</div>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_bar" @click="insertKind('chart_bar')">📊 柱状图</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_line" @click="insertKind('chart_line')">📈 折线图</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_pie" @click="insertKind('chart_pie')">🥧 饼图</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_hbar" @click="insertKind('chart_hbar')">▥ 条形图</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_bubble" @click="insertKind('chart_bubble')">🫧 气泡图</button>
                  <button type="button" class="board-dropdown-item" data-board-insert="chart_funnel" @click="insertKind('chart_funnel')">▽ 漏斗图</button>
                </div>
              </div>

              <!-- 模板 -->
              <div class="relative" data-board-menu-wrap>
                <button type="button" class="board-tool-btn" :class="openMenu === 'template' ? '!bg-primary-50 !text-primary-700 !border-primary-500' : ''" data-board-templates-toggle @click.stop="toggleMenu('template')">📚 模板 ▾</button>
                <div v-if="openMenu === 'template'" class="board-dropdown-menu left-0 right-auto w-72 max-h-[70vh] overflow-y-auto p-1.5" data-board-template-menu @click.stop>
                  <div class="px-2 py-1.5 text-[11px] font-semibold text-gray-500">内置模板</div>
                  <button
                    v-for="tpl in BOARD_TEMPLATES"
                    :key="tpl.id"
                    type="button"
                    class="w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-primary-50 transition-colors"
                    :data-board-template="tpl.id"
                    @click="requestTemplate(tpl.id)"
                  >
                    <span class="w-8 h-8 rounded-lg bg-surface-100 flex items-center justify-center text-base shrink-0">{{ tpl.icon }}</span>
                    <span class="min-w-0">
                      <span class="block text-xs font-medium text-gray-800">{{ tpl.name }}</span>
                      <span class="block text-[10px] text-gray-400 truncate">{{ tpl.desc }}</span>
                    </span>
                  </button>
                </div>
              </div>

              <!-- 画布设置 -->
              <div class="relative" data-board-menu-wrap>
                <button type="button" class="board-tool-btn" :class="openMenu === 'settings' ? '!bg-primary-50 !text-primary-700 !border-primary-500' : ''" data-board-canvas-settings-toggle @click.stop="toggleMenu('settings')">⚙ 画布 ▾</button>
                <div v-if="openMenu === 'settings'" class="board-dropdown-menu right-0 left-auto w-64 p-3 space-y-2.5" data-board-canvas-settings @click.stop>
                  <div class="text-[11px] font-semibold text-gray-600">画布背景</div>
                  <label class="flex items-center justify-between text-[11px] text-gray-600">
                    <span>背景颜色</span>
                    <input type="color" class="w-9 h-6 rounded border border-surface-200 bg-white p-0.5 cursor-pointer" :value="local.settings.bgColor" data-board-setting-bgcolor @input="local.settings.bgColor = $event.target.value" />
                  </label>
                  <label class="flex items-center justify-between text-[11px] text-gray-600 cursor-pointer">
                    <span>网格</span>
                    <input v-model="local.settings.grid" type="checkbox" class="accent-primary-600" data-board-setting-grid />
                  </label>
                  <label class="flex items-center justify-between text-[11px] text-gray-600 cursor-pointer">
                    <span>跨线</span>
                    <input v-model="local.settings.crossLine" type="checkbox" class="accent-primary-600" data-board-setting-crossline />
                  </label>
                  <div class="border-t border-surface-100 pt-2 space-y-2">
                    <label class="flex items-center justify-between text-[11px] text-gray-600 cursor-pointer">
                      <span>水印</span>
                      <input v-model="local.settings.watermark.enabled" type="checkbox" class="accent-primary-600" data-board-setting-watermark-enabled />
                    </label>
                    <input
                      v-model="local.settings.watermark.text"
                      type="text"
                      maxlength="60"
                      placeholder="水印内容"
                      class="board-field-input"
                      data-board-setting-watermark-text
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                class="board-tool-btn !px-2"
                :title="fullscreen ? '退出全屏' : '全屏画板'"
                data-board-fullscreen
                @click="toggleFullscreen"
              >{{ fullscreen ? '⤡' : '⛶' }}</button>

              <div class="ml-auto flex items-center gap-1.5">
                <button type="button" class="board-tool-btn" title="导出 PNG 图片" data-board-export :disabled="!local.nodes.length" @click="exportPng">
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M4.5 19.5h15" /></svg>
                  <span class="hidden sm:inline">PNG</span>
                </button>
                <button type="button" class="board-tool-btn hidden sm:inline-flex" title="导出 SVG 矢量图" data-board-export-svg :disabled="!local.nodes.length" @click="exportSvg">SVG</button>
                <button type="button" class="board-tool-btn hidden sm:inline-flex" title="导出画板 JSON 数据" data-board-export-json :disabled="!local.nodes.length" @click="exportJson">JSON</button>
                <span class="board-tool-sep"></span>
                <button type="button" class="board-tool-btn" data-board-cancel @click="$emit('close')">取消</button>
                <button type="button" class="board-tool-btn board-tool-primary" data-board-apply @click="apply">
                  {{ isEdit ? '保存画板' : '插入画板' }}
                </button>
              </div>
            </div>

            <!-- 第二行：文字 / 颜色 / 连线 / 图层 格式工具栏 -->
            <div class="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 border-t border-surface-100 bg-surface-50/70 text-[11px]" data-board-format-bar @pointerdown.stop>
              <!-- 字体 -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger w-[84px]" :disabled="!primaryNode" data-tb-fontfamily-trigger @click.stop="toggleDropdown('tbFontFamily')">
                  <span class="truncate">{{ fontFamilyLabel(primaryStyle?.fontFamily) }}</span><span class="text-gray-400">▾</span>
                </button>
                <div v-if="openDropdown === 'tbFontFamily'" class="board-dropdown-menu left-0 w-36" data-tb-fontfamily-menu @click.stop>
                  <button type="button" class="board-dropdown-item" data-tb-fontfamily-option="" @click="chooseFontFamily('')">默认</button>
                  <button v-for="f in BOARD_FONT_FAMILIES" :key="f.id" type="button" class="board-dropdown-item" :class="primaryStyle?.fontFamily === f.id ? 'is-active' : ''" :data-tb-fontfamily-option="f.id" @click="chooseFontFamily(f.id)">{{ f.label }}</button>
                </div>
              </div>
              <!-- 字号 -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger w-[54px]" :disabled="!primaryNode" data-tb-fontsize-trigger @click.stop="toggleDropdown('tbFontSize')">
                  <span>{{ primaryStyle?.fontSize || 14 }}px</span><span class="text-gray-400">▾</span>
                </button>
                <div v-if="openDropdown === 'tbFontSize'" class="board-dropdown-menu left-0 w-20 max-h-56 overflow-y-auto" data-tb-fontsize-menu @click.stop>
                  <button v-for="size in FONT_SIZES" :key="size" type="button" class="board-dropdown-item" :class="primaryStyle?.fontSize === size ? 'is-active' : ''" :data-tb-fontsize-option="size" @click="chooseFontSize(size)">{{ size }}px</button>
                </div>
              </div>
              <button type="button" class="board-fmt-btn font-bold" :class="allSelectedFlag('bold') ? 'is-active' : ''" :disabled="!writableSelection" title="加粗" data-tb-bold @click="toggleNodeFlag('bold')">B</button>
              <button type="button" class="board-fmt-btn italic" :class="allSelectedFlag('italic') ? 'is-active' : ''" :disabled="!writableSelection" title="倾斜" data-tb-italic @click="toggleNodeFlag('italic')">I</button>
              <button type="button" class="board-fmt-btn underline" :class="allSelectedFlag('underline') ? 'is-active' : ''" :disabled="!writableSelection" title="下划线" data-tb-underline @click="toggleNodeFlag('underline')">U</button>

              <span class="board-tool-sep"></span>
              <label class="flex items-center gap-1 text-gray-500 title" title="文字颜色">
                <span>A</span>
                <input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.textColor, '#1e293b')" :disabled="!writableSelection" data-tb-text-color @input="onToolbarColorInput('textColor', $event)" @change="pushHistory" />
              </label>
              <label class="flex items-center gap-1 text-gray-500" title="文字背景色">
                <span class="px-0.5 rounded bg-gray-200">A</span>
                <input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.textBg || '#ffffff', '#ffffff')" :disabled="!writableSelection" data-tb-text-bg @input="onToolbarColorInput('textBg', $event)" @change="pushHistory" />
              </label>

              <span class="board-tool-sep"></span>
              <div class="flex items-center gap-0.5">
                <button
                  v-for="al in BOARD_TEXT_ALIGNS"
                  :key="al.id"
                  type="button"
                  class="board-fmt-btn !px-1.5 text-[11px]"
                  :class="primaryStyle?.textAlign === al.id ? 'is-active' : ''"
                  :disabled="!writableSelection"
                  :title="al.label"
                  :data-tb-align="al.id"
                  @click="setTextAlign(al.id)"
                >{{ al.id === 'left' ? '⇤' : al.id === 'center' ? '↔' : '⇥' }}</button>
              </div>
              <button
                type="button"
                class="board-fmt-btn !px-1.5"
                :class="primaryStyle?.textDir === 'vertical' ? 'is-active' : ''"
                :disabled="!writableSelection"
                title="切换横排/竖排"
                data-tb-text-dir
                @click="toggleTextDir"
              >{{ primaryStyle?.textDir === 'vertical' ? '竖排' : '横排' }}</button>

              <label class="flex items-center gap-1 text-gray-500" title="行高">
                <span>行高</span>
                <input type="number" min="0.8" max="3" step="0.1" class="board-fmt-number w-12" :value="primaryStyle?.lineHeight ?? 1.3" :disabled="!writableSelection" data-tb-line-height @input="onToolbarNumberInput('lineHeight', $event)" @change="pushHistory" />
              </label>
              <label class="flex items-center gap-1 text-gray-500" title="字间距">
                <span>间距</span>
                <input type="number" min="-4" max="20" step="0.5" class="board-fmt-number w-12" :value="primaryStyle?.letterSpacing ?? 0" :disabled="!writableSelection" data-tb-letter-spacing @input="onToolbarNumberInput('letterSpacing', $event)" @change="pushHistory" />
              </label>

              <span class="board-tool-sep"></span>
              <label class="flex items-center gap-1 text-gray-500" title="图形背景色">
                <span class="inline-block w-3 h-3 rounded-sm border border-gray-300" :style="{ background: colorInputValue(primaryStyle?.fill, '#ffffff') }"></span>
                <input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.fill, '#ffffff')" :disabled="!writableSelection" data-tb-fill-color @input="onToolbarColorInput('fill', $event)" @change="pushHistory" />
              </label>
              <label class="flex items-center gap-1 text-gray-500" title="连线颜色">
                <span class="inline-block w-3 h-3 rounded-full border border-gray-300" :style="{ background: colorInputValue(targetEdges()[0]?.color || '#64748b', '#64748b') }"></span>
                <input type="color" class="board-mini-color" :value="colorInputValue(targetEdges()[0]?.color || '#64748b', '#64748b')" :disabled="!targetEdges().length" data-tb-edge-color @input="onToolbarEdgeColorInput" @change="pushHistory" />
              </label>

              <!-- 连线样式 -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger w-[78px]" :disabled="!targetEdges().length" data-tb-linestyle-trigger @click.stop="toggleDropdown('tbLineStyle')">
                  <svg class="w-6 h-3 shrink-0" viewBox="0 0 36 8" aria-hidden="true">
                    <line x1="2" y1="4" x2="34" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="lineStyleDash(currentEdgeLineStyle)" :stroke-linecap="currentEdgeLineStyle === 'dotted' ? 'round' : 'butt'" />
                  </svg>
                  <span class="truncate">{{ lineStyleLabel(currentEdgeLineStyle) }}</span><span class="text-gray-400">▾</span>
                </button>
                <div v-if="openDropdown === 'tbLineStyle'" class="board-dropdown-menu left-0 w-40" data-tb-linestyle-menu @click.stop>
                  <button v-for="ls in BOARD_LINE_STYLES" :key="ls.id" type="button" class="board-dropdown-item gap-2" :class="currentEdgeLineStyle === ls.id ? 'is-active' : ''" :data-tb-linestyle-option="ls.id" @click="applyEdgeLineStyle(ls.id)">
                    <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 8" aria-hidden="true">
                      <line x1="2" y1="4" x2="38" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="ls.dash" :stroke-linecap="ls.id === 'dotted' ? 'round' : 'butt'" />
                    </svg>
                    <span>{{ ls.label }}</span>
                  </button>
                </div>
              </div>

              <span class="board-tool-sep"></span>
              <div class="flex items-center gap-0.5" title="图层顺序">
                <button type="button" class="board-fmt-btn !px-1.5 text-[10px]" :disabled="!writableSelection" title="置于顶层" data-tb-layer="front" @click="arrangeSelection('front')">⤒顶</button>
                <button type="button" class="board-fmt-btn !px-1.5 text-[10px]" :disabled="!writableSelection" title="上移一层" data-tb-layer="forward" @click="arrangeSelection('forward')">↑</button>
                <button type="button" class="board-fmt-btn !px-1.5 text-[10px]" :disabled="!writableSelection" title="下移一层" data-tb-layer="backward" @click="arrangeSelection('backward')">↓</button>
                <button type="button" class="board-fmt-btn !px-1.5 text-[10px]" :disabled="!writableSelection" title="置于底层" data-tb-layer="back" @click="arrangeSelection('back')">⤓底</button>
              </div>
            </div>
          </header>

          <div class="flex-1 min-h-0 flex">
            <!-- 左侧图形库（支持收起/展开） -->
            <aside
              v-if="!paletteCollapsed"
              class="w-[148px] md:w-[196px] shrink-0 border-r border-surface-200 bg-surface-50 flex flex-col min-h-0"
              data-board-palette
              data-board-palette-expanded
            >
              <div class="shrink-0 px-2.5 py-2 border-b border-surface-200 flex items-center justify-between bg-white/70">
                <span class="text-[11px] font-semibold text-gray-600">图形库</span>
                <button
                  type="button"
                  class="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:text-primary-600 hover:bg-surface-100"
                  title="收起图形库"
                  data-board-palette-toggle
                  data-board-palette-collapse
                  @click="paletteCollapsed = true"
                >◂</button>
              </div>
              <div class="flex-1 min-h-0 overflow-y-auto" data-board-palette-scroll @scroll="hideShapeTip">
                <div
                  v-for="group in BOARD_SHAPE_GROUPS"
                  :key="group.group"
                  class="border-b border-surface-200/70 last:border-b-0"
                >
                  <div class="px-2 pt-2 pb-1 text-[11px] font-semibold text-gray-500 sticky top-0 bg-surface-50/95 backdrop-blur-sm z-10">
                    {{ group.group }}
                  </div>
                  <div class="grid grid-cols-4 gap-1 px-1.5 pb-2">
                    <button
                      v-for="item in group.items"
                      :key="item.id"
                      type="button"
                      class="board-shape-icon-btn"
                      draggable="false"
                      :aria-label="item.label"
                      :data-board-add-shape="item.id"
                      @dblclick.prevent.stop="addShape(item.id)"
                      @pointerdown="onPaletteItemPointerDown(item, $event)"
                      @pointerenter="showShapeTip(item, $event)"
                      @pointerleave="hideShapeTip"
                      @pointercancel="hideShapeTip"
                    >
                      <svg class="w-7 h-6 shrink-0 pointer-events-none" viewBox="0 0 100 100" aria-hidden="true">
                        <path
                          v-for="(p, pi) in shapeIconPaths(item.id)"
                          :key="pi"
                          :d="p.d"
                          :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? '#cbd5e1' : '#ffffff')"
                          stroke="#475569"
                          stroke-width="4.5"
                          stroke-linejoin="round"
                          :opacity="p.opacity ?? 1"
                        />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </aside>
            <aside
              v-else
              class="w-8 shrink-0 border-r border-surface-200 bg-surface-50 flex flex-col items-center gap-2 py-2"
              data-board-palette-collapsed
            >
              <button
                type="button"
                class="w-6 h-6 rounded flex items-center justify-center text-gray-500 hover:text-primary-600 hover:bg-white"
                title="展开图形库"
                data-board-palette-toggle
                data-board-palette-expand
                @click="paletteCollapsed = false"
              >▸</button>
              <span class="text-[10px] text-gray-400 select-none [writing-mode:vertical-rl]">图形库</span>
            </aside>

            <!-- 画布 -->
            <div
              ref="viewportEl"
              class="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-[#f8fafc] select-none"
              :class="panning.active ? 'cursor-grabbing' : 'cursor-default'"
              :style="viewportStyle"
              data-board-viewport
              @pointerdown="onViewportPointerDown"
              @contextmenu.prevent="onViewportContextMenu"
            >
              <!-- 水印（固定覆盖，不随缩放） -->
              <div v-if="local.settings.watermark.enabled && local.settings.watermark.text" class="board-watermark" data-board-watermark>
                <span v-for="n in 12" :key="n">{{ local.settings.watermark.text }}</span>
              </div>

              <div class="board-world" :style="worldStyle" data-board-canvas>
                <div v-if="local.settings.crossLine" class="board-cross-lines" data-board-cross-line></div>
                <!-- 连线层 -->
                <svg class="board-edges" :width="1" :height="1" aria-hidden="true">
                  <defs>
                    <marker id="board-editor-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                      <path d="M1 1.2 9 5 1 8.8" fill="none" stroke="#64748b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    </marker>
                    <filter id="board-editor-hand" x="-8%" y="-8%" width="116%" height="116%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="3" result="noise"></feTurbulence>
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap>
                    </filter>
                  </defs>
                  <g v-for="ev in edgeViews" :key="ev.idx">
                    <path
                      :d="ev.geo.d"
                      fill="none"
                      :stroke="ev.color"
                      :stroke-width="ev.selected ? 2.6 : 1.8"
                      :stroke-dasharray="ev.dasharray || undefined"
                      :stroke-linecap="ev.lineStyle.id === 'dotted' ? 'round' : undefined"
                      :filter="ev.lineStyle.hand ? 'url(#board-editor-hand)' : undefined"
                      :marker-start="ev.arrowStart ? 'url(#board-editor-arrow)' : undefined"
                      :marker-end="ev.arrowEnd ? 'url(#board-editor-arrow)' : undefined"
                      :data-board-edge="ev.idx"
                    />
                    <path
                      :d="ev.geo.d"
                      class="edge-hit"
                      :data-board-edge-hit="ev.idx"
                      @pointerdown.stop="selectEdge(ev.idx)"
                      @dblclick.stop="startEdgeLabelEditAt(ev.idx, $event)"
                    />
                    <g
                      v-if="ev.edge.label && !(edgeLabelEdit.active && edgeLabelEdit.edgeIdx === ev.idx)"
                      class="board-edge-label-g"
                      :transform="`translate(${Math.round(ev.labelX)} ${Math.round(ev.labelY)})`"
                      :data-board-edge-label="ev.idx"
                      @pointerdown.stop="startEdgeLabelDrag(ev.idx, $event)"
                      @dblclick.stop="startEdgeLabelEditAt(ev.idx, $event, true)"
                    >
                      <rect
                        :x="-(edgeLabelBoxWidth(ev.edge.label) / 2)"
                        y="-11"
                        :width="edgeLabelBoxWidth(ev.edge.label)"
                        height="22"
                        rx="6"
                        :fill="ev.selected ? '#eff6ff' : '#ffffff'"
                        :stroke="ev.selected ? '#3b82f6' : '#cbd5e1'"
                      />
                      <text text-anchor="middle" y="4" font-size="11" fill="#475569">{{ ev.edge.label }}</text>
                    </g>
                    <template v-if="ev.selected && !editingNodeId">
                      <circle
                        :cx="ev.geo.x1"
                        :cy="ev.geo.y1"
                        r="5"
                        class="edge-endpoint"
                        data-board-edge-endpoint="from"
                        @pointerdown.stop="startReconnect(ev.idx, 'from', $event)"
                      ></circle>
                      <circle
                        :cx="ev.geo.x2"
                        :cy="ev.geo.y2"
                        r="5"
                        class="edge-endpoint"
                        data-board-edge-endpoint="to"
                        @pointerdown.stop="startReconnect(ev.idx, 'to', $event)"
                      ></circle>
                    </template>
                  </g>
                  <!-- 连线拖动预览 -->
                  <line
                    v-if="connectPreview"
                    :x1="connectPreview.x1"
                    :y1="connectPreview.y1"
                    :x2="connectPreview.x2"
                    :y2="connectPreview.y2"
                    stroke="#2563eb"
                    stroke-width="1.8"
                    stroke-dasharray="6 4"
                    marker-end="url(#board-editor-arrow)"
                    data-board-connect-preview
                  />
                  <line
                    v-if="reconnectPreview"
                    :x1="reconnectPreview.x1"
                    :y1="reconnectPreview.y1"
                    :x2="reconnectPreview.x2"
                    :y2="reconnectPreview.y2"
                    stroke="#2563eb"
                    stroke-width="1.8"
                    stroke-dasharray="6 4"
                    marker-end="url(#board-editor-arrow)"
                  />
                  <!-- 拖拽图形靠近其它图形时的自动连线虚影 -->
                  <path
                    v-if="autoConnect.active && autoConnect.d"
                    :d="autoConnect.d"
                    fill="none"
                    stroke="#f59e0b"
                    stroke-width="2"
                    stroke-dasharray="7 5"
                    marker-end="url(#board-editor-arrow)"
                    data-board-auto-connect-line
                  />
                  <!-- 对齐参考线 -->
                  <line
                    v-for="(g, gi) in guides"
                    :key="gi"
                    :x1="g.x1"
                    :y1="g.y1"
                    :x2="g.x2"
                    :y2="g.y2"
                    stroke="#2563eb"
                    stroke-width="1"
                    stroke-dasharray="4 3"
                    vector-effect="non-scaling-stroke"
                    data-board-guide-line
                  />
                </svg>

                <!-- 图形节点 -->
                <div
                  v-for="n in local.nodes"
                  :key="n.id"
                  class="board-node-el"
                  :class="[
                    `shape-${shapeKindOf(n)}`,
                    {
                      'is-selected': isNodeSelected(n.id),
                      'is-editing': editingNodeId === n.id,
                      'is-text-shape': shapeKindOf(n) === 'text',
                      'is-special-shape': isSpecialShape(n),
                      'is-composite-shape': isCompositeNode(n),
                      'is-locked': n.locked === true,
                      'is-dashed': shapeKindOf(n) === 'frame',
                      'is-connect-source': connectFrom === n.id,
                      'is-connect-target': (connecting.active && connectTargetId === n.id) || (autoConnect.active && autoConnect.to === n.id),
                      'is-auto-connect-target': autoConnect.active && autoConnect.to === n.id,
                    },
                  ]"
                  :style="nodeStyle(n)"
                  :data-board-node="n.id"
                  :data-node-kind="n.kind"
                  :data-node-label="n.label"
                  @pointerdown="onNodePointerDown($event, n)"
                  @dblclick.stop="onNodeDblclick($event, n)"
                  @contextmenu.prevent.stop="onNodeContextMenu($event, n)"
                  @pointerenter="hoverNodeId = n.id"
                  @pointerleave="onNodePointerLeave(n)"
                >
                  <template v-if="isCompositeNode(n)">
                    <svg class="node-composite-svg" :viewBox="`0 0 ${n.w} ${n.h}`" :width="n.w" :height="n.h" aria-hidden="true">
                      <g v-html="compositeInner(n)"></g>
                    </svg>
                  </template>
                  <template v-else>
                    <svg v-if="isSpecialShape(n)" class="node-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <path
                        v-for="(p, pi) in shapePathsFor(n)"
                        :key="pi"
                        :d="p.d"
                        :fill="pathFill(n, p)"
                        :opacity="p.opacity ?? 1"
                        :stroke="nodeResolvedStyle(n).stroke"
                        stroke-width="1.5"
                        vector-effect="non-scaling-stroke"
                        stroke-linejoin="round"
                      />
                    </svg>
                    <div v-else class="node-box" :style="nodeBoxStyle(n)"></div>

                    <textarea
                      v-if="editingNodeId === n.id"
                      ref="labelEditorEl"
                      v-model="labelDraft"
                      class="node-label-editor"
                      :style="labelEditorStyle(n)"
                      rows="1"
                      maxlength="500"
                      spellcheck="false"
                      data-board-label-editor
                      @pointerdown.stop
                      @dblclick.stop
                      @keydown.stop
                      @keydown.esc.prevent="cancelLabelEdit"
                      @keydown.enter.exact.prevent="commitLabelEdit(n)"
                      @keydown.shift.enter.prevent
                      @blur="commitLabelEdit(n)"
                    ></textarea>
                    <div v-else class="node-label" :style="nodeLabelStyle(n)">
                      <span class="node-label-text" :style="nodeLabelTextStyle(n)" data-board-node-label>{{ n.label }}</span>
                    </div>
                  </template>

                  <span v-if="n.locked" class="node-lock-badge" title="已锁定">🔒</span>

                  <!-- 缩放手柄 -->
                  <template v-if="selectedIds.size === 1 && isNodeSelected(n.id) && !n.locked && editingNodeId !== n.id">
                    <span
                      v-for="dir in RESIZE_DIRS"
                      :key="dir"
                      class="resize-handle"
                      :class="`rh-${dir}`"
                      :data-board-resize="dir"
                      @pointerdown.stop="startResize(dir, $event, n)"
                    ></span>
                  </template>

                  <!-- 旋转按钮 -->
                  <button
                    v-if="selectedIds.size === 1 && isNodeSelected(n.id) && !n.locked && editingNodeId !== n.id"
                    type="button"
                    class="rotate-handle"
                    title="按住拖动旋转"
                    data-board-rotate
                    @pointerdown.stop="startRotate($event, n)"
                    @click.stop
                  >↻</button>

                  <!-- 四边 + 号：新建图形并自动连接 -->
                  <template v-if="!n.locked && editingNodeId !== n.id && (hoverNodeId === n.id || isNodeSelected(n.id))">
                    <button
                      v-for="side in ['top', 'right', 'bottom', 'left']"
                      :key="side"
                      type="button"
                      class="add-side-btn"
                      :class="`add-${side}`"
                      :title="`在${side === 'top' ? '上' : side === 'right' ? '右' : side === 'bottom' ? '下' : '左'}侧新建图形并连接`"
                      :data-board-add-side="side"
                      @pointerdown.stop
                      @click.stop="onSidePlusClick(n, side, $event)"
                    >＋</button>
                  </template>

                  <!-- 连线锚点 -->
                  <template v-if="!n.locked && (hoverNodeId === n.id || (selectedIds.size === 1 && isNodeSelected(n.id))) && editingNodeId !== n.id">
                    <span
                      v-for="side in ANCHOR_SIDES"
                      :key="side"
                      class="connect-anchor"
                      :class="`ca-${side}`"
                      :data-board-anchor="side"
                      :title="`从${side === 'left' ? '左' : side === 'right' ? '右' : side === 'top' ? '上' : '下'}侧拖出连线`"
                      @pointerdown.stop="startConnectFromAnchor(n, side, $event)"
                    ></span>
                  </template>
                </div>
              </div>

              <!-- 连线文字双击编辑框（显示在双击位置） -->
              <input
                v-if="edgeLabelEdit.active"
                ref="edgeLabelEditInputEl"
                v-model="edgeLabelDraft"
                type="text"
                maxlength="60"
                placeholder="输入连线文字…"
                class="board-edge-label-editor"
                :style="{ left: edgeLabelEdit.x + 'px', top: edgeLabelEdit.y + 'px' }"
                data-board-edge-label-editor
                @pointerdown.stop
                @dblclick.stop
                @keydown.stop
                @keydown.enter.prevent="commitEdgeLabelEdit"
                @keydown.esc.prevent="cancelEdgeLabelEdit"
                @blur="commitEdgeLabelEdit"
              />

              <!-- 左键框选矩形 -->
              <div
                v-if="marquee.active && marquee.moved"
                class="board-marquee"
                :style="marqueeStyle"
                data-board-marquee
              ></div>

              <!-- 复合图形内部编辑浮层（表格 / 图表 / 甘特图 / 泳池） -->
              <div
                v-if="compositeEdit.active && compositeNode"
                class="board-composite-editor"
                :style="compositeEditorStyle"
                :data-board-composite-editor="compositeEdit.kind"
                :data-composite-kind="compositeEdit.kind"
                @pointerdown.stop
                @dblclick.stop
                @contextmenu.stop
              >
                <div class="flex items-center justify-between px-2.5 py-1.5 border-b border-surface-200 bg-surface-50 rounded-t-xl">
                  <span class="text-xs font-semibold text-surface-900">{{ compositeEditorTitle }}</span>
                  <div class="flex items-center gap-1">
                    <template v-if="compositeEdit.kind === 'table'">
                      <button type="button" class="board-mini-btn" data-board-table-add-row @click="tableAddRow(compositeNode)">＋行</button>
                      <button type="button" class="board-mini-btn" data-board-table-del-row @click="tableDelRow(compositeNode)">－行</button>
                      <button type="button" class="board-mini-btn" data-board-table-add-col @click="tableAddCol(compositeNode)">＋列</button>
                      <button type="button" class="board-mini-btn" data-board-table-del-col @click="tableDelCol(compositeNode)">－列</button>
                    </template>
                    <button type="button" class="board-mini-btn" data-board-composite-close @click="compositeEdit.active = false">✕</button>
                  </div>
                </div>

                <div class="p-2.5 max-h-[55vh] overflow-auto">
                  <!-- 表格 -->
                  <template v-if="compositeEdit.kind === 'table'">
                    <div class="grid gap-1" :style="{ gridTemplateColumns: `repeat(${compositeNode.table?.cols || 3}, minmax(64px, 1fr))` }" data-board-table-editor>
                      <template v-for="(row, r) in (compositeNode.table?.cells || [])" :key="r">
                        <input
                          v-for="(cell, c) in row"
                          :key="r + '-' + c"
                          type="text"
                          maxlength="200"
                          class="border border-surface-200 rounded-md px-1.5 py-1 text-[11px] outline-none focus:border-primary-500 bg-white"
                          :class="r === 0 ? 'font-semibold bg-surface-50' : ''"
                          :value="cell"
                          :data-table-cell="r + '-' + c"
                          @input="updateTableCell(compositeNode, r, c, $event.target.value)"
                          @change="pushHistory"
                        />
                      </template>
                    </div>
                  </template>

                  <!-- 图表 -->
                  <template v-else-if="isChartKind(compositeEdit.kind)">
                    <div class="space-y-2" data-board-chart-editor>
                      <label class="block">
                        <span class="board-field-label">图表标题</span>
                        <input type="text" class="board-field-input" :value="compositeNode.chart?.title || ''" maxlength="60" data-chart-title @input="updateChartTitle(compositeNode, $event.target.value)" @change="pushHistory" />
                      </label>
                      <div class="space-y-1">
                        <div v-for="(it, i) in (compositeNode.chart?.items || [])" :key="i" class="flex items-center gap-1">
                          <input type="text" class="board-field-input flex-1 min-w-0" placeholder="分类" :value="it.label" data-chart-item-label @input="updateChartItem(compositeNode, i, 'label', $event.target.value)" @change="pushHistory" />
                          <input type="number" class="board-field-input w-16" placeholder="数值" :value="it.value" data-chart-item-value @input="updateChartItem(compositeNode, i, 'value', $event.target.value)" @change="pushHistory" />
                          <input v-if="compositeEdit.kind === 'chart_bubble'" type="number" class="board-field-input w-16" placeholder="Y值" :value="it.value2" data-chart-item-value2 @input="updateChartItem(compositeNode, i, 'value2', $event.target.value)" @change="pushHistory" />
                          <button type="button" class="board-mini-btn !text-red-500" :data-chart-del-item="i" @click="chartDelItem(compositeNode, i)">✕</button>
                        </div>
                        <button type="button" class="board-mini-btn w-full justify-center" data-chart-add-item @click="chartAddItem(compositeNode)">＋ 添加数据项</button>
                      </div>
                    </div>
                  </template>

                  <!-- 甘特图 -->
                  <template v-else-if="compositeEdit.kind === 'gantt'">
                    <div class="space-y-2" data-board-gantt-editor>
                      <label class="block">
                        <span class="board-field-label">甘特图标题</span>
                        <input type="text" class="board-field-input" :value="compositeNode.gantt?.title || ''" maxlength="60" data-gantt-title @input="updateGanttTitle(compositeNode, $event.target.value)" @change="pushHistory" />
                      </label>
                      <div class="space-y-1">
                        <div v-for="(t, i) in (compositeNode.gantt?.tasks || [])" :key="i" class="flex flex-wrap items-center gap-1 bg-surface-50 rounded-lg px-1.5 py-1">
                          <input type="text" class="board-field-input !w-24 flex-1 min-w-[80px]" placeholder="任务" :value="t.name" data-gantt-task-name @input="updateGanttTask(compositeNode, i, 'name', $event.target.value)" @change="pushHistory" />
                          <label class="text-[10px] text-gray-500 flex items-center gap-0.5">开始<input type="number" min="0" max="52" class="board-field-input !w-12" :value="t.start" data-gantt-task-start @input="updateGanttTask(compositeNode, i, 'start', $event.target.value)" @change="pushHistory" /></label>
                          <label class="text-[10px] text-gray-500 flex items-center gap-0.5">工期<input type="number" min="1" max="52" class="board-field-input !w-12" :value="t.duration" data-gantt-task-duration @input="updateGanttTask(compositeNode, i, 'duration', $event.target.value)" @change="pushHistory" /></label>
                          <label class="text-[10px] text-gray-500 flex items-center gap-0.5">进度<input type="number" min="0" max="100" class="board-field-input !w-12" :value="t.progress" data-gantt-task-progress @input="updateGanttTask(compositeNode, i, 'progress', $event.target.value)" @change="pushHistory" /></label>
                          <input type="color" class="board-mini-color" :value="t.color" data-gantt-task-color @input="updateGanttTask(compositeNode, i, 'color', $event.target.value)" @change="pushHistory" />
                          <button type="button" class="board-mini-btn !text-red-500" :data-gantt-task-delete="i" @click="ganttDelTask(compositeNode, i)">✕</button>
                        </div>
                        <button type="button" class="board-mini-btn w-full justify-center" data-gantt-add-task @click="ganttAddTask(compositeNode)">＋ 添加任务</button>
                      </div>
                    </div>
                  </template>

                  <!-- 泳道 -->
                  <template v-else-if="isSwimlaneKind(compositeEdit.kind)">
                    <div class="space-y-1" data-board-swimlane-editor>
                      <div v-for="(p, i) in (compositeNode.pools || [])" :key="p.id || i" class="flex items-center gap-1.5">
                        <input type="color" class="board-mini-color" :value="p.color" :data-pool-color="i" @input="updatePool(compositeNode, i, 'color', $event.target.value)" @change="pushHistory" />
                        <input type="text" class="board-field-input flex-1" maxlength="40" :value="p.name" :data-pool-name="i" @input="updatePool(compositeNode, i, 'name', $event.target.value)" @change="pushHistory" />
                        <button type="button" class="board-mini-btn !text-red-500" :disabled="(compositeNode.pools || []).length <= 1" :data-pool-delete="i" @click="poolDel(compositeNode, i)">✕</button>
                      </div>
                      <button type="button" class="board-mini-btn w-full justify-center" data-pool-add @click="poolAdd(compositeNode)">＋ 添加泳池</button>
                    </div>
                  </template>
                </div>
              </div>

              <!-- 空画布提示 -->
              <div
                v-if="!local.nodes.length"
                class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-gray-400 text-sm pointer-events-none"
              >
                <span class="text-3xl">🗺️</span>
                <p>画板是空的，双击左侧图形或按住拖入画布开始绘制</p>
              </div>

              <!-- 左下角操作提示 -->
              <div class="absolute left-3 bottom-3 hidden lg:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 border border-surface-200 text-[10px] text-gray-400 shadow-sm pointer-events-none">
                <span><kbd class="board-kbd">Ctrl</kbd> + 滚轮缩放</span>
                <span>·</span>
                <span>右键拖动平移 / 右键菜单</span>
                <span>·</span>
                <span>左键框选</span>
                <span>·</span>
                <span>Ctrl+单击多选</span>
                <span>·</span>
                <span>Ctrl+拖动复制</span>
              </div>

              <!-- 缩放与网格控件 -->
              <div
                class="absolute right-3 bottom-3 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-white/95 border border-surface-200 shadow-lg"
                data-board-zoom-controls
                @pointerdown.stop
              >
                <button type="button" class="board-zoom-btn" title="缩小" data-board-zoom-out @click="zoomBy(1 / 1.2)">－</button>
                <button type="button" class="board-zoom-value" title="重置为 100%" data-board-zoom-reset data-board-zoom-value @click="resetZoom">{{ zoomPercent }}%</button>
                <button type="button" class="board-zoom-btn" title="放大" data-board-zoom-in @click="zoomBy(1.2)">＋</button>
                <span class="w-px h-4 bg-surface-200 mx-0.5"></span>
                <button type="button" class="board-zoom-btn !w-auto px-1.5 text-[11px]" title="适应画布内容" data-board-fit @click="fitCanvas">适应</button>
                <label class="flex items-center gap-1 text-[10px] text-gray-500 pl-1 cursor-pointer select-none" title="拖动/缩放时吸附 10px 网格">
                  <input v-model="snapEnabled" type="checkbox" class="accent-primary-600 w-3 h-3" data-board-snap />
                  吸附
                </label>
              </div>
            </div>

            <!-- 右侧属性面板（支持收起/展开） -->
            <aside
              v-if="!panelCollapsed"
              class="hidden md:flex md:flex-col w-[230px] shrink-0 border-l border-surface-200 bg-white overflow-hidden"
              data-board-panel
              data-board-panel-expanded
            >
              <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between shrink-0">
                <span class="text-xs font-semibold text-surface-900">{{ panelTitle }}</span>
                <span class="flex items-center gap-1.5">
                  <span v-if="selectedNode" class="text-[10px] text-gray-400">{{ shapeKindOf(selectedNode) }}</span>
                  <span v-else-if="selectedEdge" class="text-[10px] text-gray-400">{{ selectedEdge.routing || 'curve' }}</span>
                  <button
                    type="button"
                    class="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:text-primary-600 hover:bg-surface-100"
                    title="收起属性面板"
                    data-board-panel-toggle
                    data-board-panel-collapse
                    @click="panelCollapsed = true"
                  >▸</button>
                </span>
              </div>

              <div class="flex-1 min-h-0 overflow-y-auto">
                <template v-if="selectedNode">
                  <div class="p-3 space-y-3">
                    <div v-if="selectedNode.locked" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-700">
                      <span>🔒 已锁定，不可编辑</span>
                      <button type="button" class="board-mini-btn" data-board-unlock-button @click="toggleLockSelection(false)">解锁</button>
                    </div>

                    <label v-if="!isCompositeNode(selectedNode)" class="block">
                      <span class="board-field-label">文字内容</span>
                      <textarea
                        :value="selectedNode.label"
                        rows="2"
                        maxlength="500"
                        class="board-field-input resize-none"
                        :disabled="selectedNode.locked"
                        data-board-label
                        @input="onNodeLabelInput"
                        @change="pushHistory"
                      ></textarea>
                    </label>

                    <div>
                      <span class="board-field-label">图形</span>
                      <div class="relative" data-board-dropdown>
                        <button
                          type="button"
                          class="board-field-select flex items-center justify-between w-full"
                          :disabled="selectedNode.locked"
                          data-board-shape-trigger
                          @pointerdown.stop
                          @click.stop="toggleDropdown('shape')"
                        >
                          <span class="truncate">{{ shapeLabel(selectedNode.kind) }}</span>
                          <span class="text-gray-400 ml-1">▾</span>
                        </button>
                        <div v-if="openDropdown === 'shape'" class="board-dropdown-menu left-0 right-0 max-h-64 overflow-y-auto" data-board-shape-menu @click.stop>
                          <div v-for="group in BOARD_SHAPE_GROUPS" :key="group.group">
                            <div class="board-dropdown-title">{{ group.group }}</div>
                            <button
                              v-for="item in group.items"
                              :key="item.id"
                              type="button"
                              class="board-dropdown-item"
                              :class="shapeKindOf(selectedNode) === item.id ? 'is-active' : ''"
                              :data-board-shape-option="item.id"
                              @click="chooseShape(item.id)"
                            >{{ item.label }}</button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <template v-if="!isCompositeNode(selectedNode)">
                      <div>
                        <span class="board-field-label">字体</span>
                        <div class="relative" data-board-dropdown>
                          <button
                            type="button"
                            class="board-field-select flex items-center justify-between w-full"
                            :disabled="selectedNode.locked"
                            data-board-fontfamily-trigger
                            @pointerdown.stop
                            @click.stop="toggleDropdown('fontFamily')"
                          >
                            <span class="truncate">{{ fontFamilyLabel(primaryStyle?.fontFamily) }}</span>
                            <span class="text-gray-400 ml-1">▾</span>
                          </button>
                          <div v-if="openDropdown === 'fontFamily'" class="board-dropdown-menu left-0 right-0 max-h-56 overflow-y-auto" data-board-fontfamily-menu @click.stop>
                            <button type="button" class="board-dropdown-item" data-board-fontfamily-option="" @click="chooseFontFamily('')">默认</button>
                            <button v-for="f in BOARD_FONT_FAMILIES" :key="f.id" type="button" class="board-dropdown-item" :class="primaryStyle?.fontFamily === f.id ? 'is-active' : ''" :data-board-fontfamily-option="f.id" @click="chooseFontFamily(f.id)">{{ f.label }}</button>
                          </div>
                        </div>
                      </div>
                      <div>
                        <span class="board-field-label">字号</span>
                        <div class="relative" data-board-dropdown>
                          <button
                            type="button"
                            class="board-field-select flex items-center justify-between w-full"
                            :disabled="selectedNode.locked"
                            data-board-fontsize-trigger
                            @pointerdown.stop
                            @click.stop="toggleDropdown('fontSize')"
                          >
                            <span>{{ primaryStyle?.fontSize || 14 }} px</span>
                            <span class="text-gray-400 ml-1">▾</span>
                          </button>
                          <div v-if="openDropdown === 'fontSize'" class="board-dropdown-menu left-0 right-0 max-h-56 overflow-y-auto" data-board-fontsize-menu @click.stop>
                            <button v-for="size in FONT_SIZES" :key="size" type="button" class="board-dropdown-item" :class="primaryStyle?.fontSize === size ? 'is-active' : ''" :data-board-fontsize-option="size" @click="chooseFontSize(size)">{{ size }} px</button>
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center gap-1">
                        <button type="button" class="board-fmt-btn flex-1 justify-center font-bold" :class="allSelectedFlag('bold') ? 'is-active' : ''" :disabled="!writableSelection" data-board-bold @click="toggleNodeFlag('bold')">B</button>
                        <button type="button" class="board-fmt-btn flex-1 justify-center italic" :class="allSelectedFlag('italic') ? 'is-active' : ''" :disabled="!writableSelection" data-board-italic @click="toggleNodeFlag('italic')">I</button>
                        <button type="button" class="board-fmt-btn flex-1 justify-center underline" :class="allSelectedFlag('underline') ? 'is-active' : ''" :disabled="!writableSelection" data-board-underline @click="toggleNodeFlag('underline')">U</button>
                      </div>

                      <div class="grid grid-cols-3 gap-2">
                        <label class="block">
                          <span class="board-field-label">填充</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).fill, '#ffffff')" data-board-color-fill @input="onNodeColorInput('fill', $event)" @change="pushHistory" />
                        </label>
                        <label class="block">
                          <span class="board-field-label">边框</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).stroke, '#4f46e5')" data-board-color-stroke @input="onNodeColorInput('stroke', $event)" @change="pushHistory" />
                        </label>
                        <label class="block">
                          <span class="board-field-label">文字</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).textColor, '#1e293b')" data-board-color-text @input="onNodeColorInput('textColor', $event)" @change="pushHistory" />
                        </label>
                      </div>
                      <div class="grid grid-cols-2 gap-2">
                        <label class="block">
                          <span class="board-field-label">文字背景</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).textBg || '#ffffff', '#ffffff')" data-board-color-text-bg @input="onNodeColorInput('textBg', $event)" @change="pushHistory" />
                        </label>
                        <label class="block">
                          <span class="board-field-label">行高 / 间距</span>
                          <div class="flex items-center gap-1">
                            <input type="number" min="0.8" max="3" step="0.1" class="board-field-input !px-1.5" :disabled="selectedNode.locked" :value="nodeResolvedStyle(selectedNode).lineHeight" data-board-line-height @input="onNodeNumberInput('lineHeight', $event)" @change="pushHistory" />
                            <input type="number" min="-4" max="20" step="0.5" class="board-field-input !px-1.5" :disabled="selectedNode.locked" :value="nodeResolvedStyle(selectedNode).letterSpacing" data-board-letter-spacing @input="onNodeNumberInput('letterSpacing', $event)" @change="pushHistory" />
                          </div>
                        </label>
                      </div>
                      <div class="flex items-center gap-1">
                        <button v-for="al in BOARD_TEXT_ALIGNS" :key="al.id" type="button" class="board-fmt-btn flex-1 justify-center !text-[10px]" :class="primaryStyle?.textAlign === al.id ? 'is-active' : ''" :disabled="!writableSelection" :data-board-align="al.id" @click="setTextAlign(al.id)">{{ al.id === 'left' ? '左' : al.id === 'center' ? '中' : '右' }}</button>
                        <button type="button" class="board-fmt-btn flex-1 justify-center !text-[10px]" :class="primaryStyle?.textDir === 'vertical' ? 'is-active' : ''" :disabled="!writableSelection" data-board-text-dir @click="toggleTextDir">{{ primaryStyle?.textDir === 'vertical' ? '竖排' : '横排' }}</button>
                      </div>

                      <div>
                        <span class="board-field-label">快速配色</span>
                        <div class="grid grid-cols-5 gap-1.5 mt-1">
                          <button
                            v-for="(preset, idx) in NODE_PRESETS"
                            :key="idx"
                            type="button"
                            class="board-swatch"
                            :disabled="selectedNode.locked"
                            :style="{ background: preset.fill, borderColor: preset.stroke }"
                            :title="preset.name"
                            :data-board-preset="idx"
                            @click="applyNodePreset(preset)"
                          >
                            <span class="w-2 h-2 rounded-full" :style="{ background: preset.stroke }"></span>
                          </button>
                        </div>
                      </div>
                    </template>

                    <template v-else>
                      <div class="text-[11px] text-gray-500 space-y-1.5">
                        <p>复合图形可在画布中双击进入内部编辑，或点击下方按钮编辑内容。</p>
                        <p v-if="selectedNode.kind === 'image'">图片支持缩放、旋转与连线，建议右键复制或重新插入替换。</p>
                        <p v-else-if="selectedNode.kind === 'table'">可增删行列并直接编辑单元格内容。</p>
                        <p v-else-if="selectedNode.kind === 'gantt'">可增删任务，调整开始时间、工期、进度与颜色。</p>
                        <p v-else-if="isChartKind(selectedNode.kind)">可编辑图表标题、分类名称与数值。</p>
                        <p v-else-if="isSwimlaneKind(selectedNode.kind)">可增删泳池并编辑泳池名称与颜色。</p>
                      </div>
                      <button
                        v-if="selectedNode.kind !== 'image'"
                        type="button"
                        class="board-tool-btn w-full justify-center"
                        :disabled="selectedNode.locked"
                        data-board-open-composite-editor
                        @click="openCompositeEditor(selectedNode)"
                      >✎ 编辑{{ compositeEditorLabel(selectedNode.kind) }}</button>
                    </template>

                    <div class="flex items-center gap-1.5 pt-1">
                      <button type="button" class="board-tool-btn flex-1 justify-center !text-[11px]" :disabled="selectedNode.locked" data-board-duplicate-panel @click="duplicateSelection">⧉ 复制</button>
                      <button type="button" class="board-tool-btn board-tool-danger flex-1 justify-center !text-[11px]" :disabled="selectedNode.locked" data-board-delete-panel @click="deleteSelection">🗑 删除</button>
                    </div>
                    <button type="button" class="board-tool-btn w-full justify-center !text-[11px]" data-board-lock-panel @click="toggleLockSelection()">{{ selectedNode.locked ? '🔓 解锁图形' : '🔒 锁定图形' }}</button>
                  </div>
                </template>

                <template v-else-if="selectedEdge">
                  <div class="p-3 space-y-3">
                    <label class="block">
                      <span class="board-field-label">连线文字</span>
                      <input
                        ref="edgeLabelInputRef"
                        :value="selectedEdge.label || ''"
                        type="text"
                        maxlength="60"
                        placeholder="可选标签"
                        class="board-field-input"
                        data-board-edge-label-input
                        @input="onEdgeLabelInput"
                        @change="pushHistory"
                      />
                    </label>
                    <label class="block">
                      <span class="board-field-label">连线样式</span>
                      <select class="board-field-select" :value="selectedEdge.routing || 'curve'" data-board-edge-routing @change="onEdgeRoutingChange">
                        <option value="curve">曲线</option>
                        <option value="straight">直线</option>
                        <option value="elbow">折线</option>
                      </select>
                    </label>
                    <div class="block">
                      <span class="board-field-label">线条类型</span>
                      <div class="relative" data-board-dropdown>
                        <button type="button" class="board-field-select flex items-center justify-between w-full" data-board-edge-linestyle-trigger @click.stop="toggleDropdown('edgeLineStyle')">
                          <svg class="w-7 h-3 shrink-0" viewBox="0 0 36 8" aria-hidden="true"><line x1="2" y1="4" x2="34" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="lineStyleDash(currentEdgeLineStyle)" :stroke-linecap="currentEdgeLineStyle === 'dotted' ? 'round' : 'butt'" /></svg>
                          <span class="flex-1 text-left ml-1">{{ lineStyleLabel(currentEdgeLineStyle) }}</span>
                          <span class="text-gray-400">▾</span>
                        </button>
                        <div v-if="openDropdown === 'edgeLineStyle'" class="board-dropdown-menu left-0 right-0" data-board-edge-linestyle-menu @click.stop>
                          <button v-for="ls in BOARD_LINE_STYLES" :key="ls.id" type="button" class="board-dropdown-item gap-2" :class="currentEdgeLineStyle === ls.id ? 'is-active' : ''" :data-board-edge-linestyle-option="ls.id" @click="applyEdgeLineStyle(ls.id)">
                            <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 8" aria-hidden="true"><line x1="2" y1="4" x2="38" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="ls.dash" :stroke-linecap="ls.id === 'dotted' ? 'round' : 'butt'" /></svg>
                            <span>{{ ls.label }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    <label class="block">
                      <span class="board-field-label">颜色</span>
                      <input type="color" class="board-color-input" :value="colorInputValue(selectedEdge.color || '#64748b', '#64748b')" data-board-edge-color @input="onEdgeColorInput" @change="pushHistory" />
                    </label>
                    <div class="flex flex-wrap items-center gap-3 text-[11px] text-gray-600">
                      <label class="flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowEnd !== false" data-board-edge-arrow-end @change="onEdgeFlagChange('arrowEnd', $event.target.checked)" />
                        终点箭头
                      </label>
                      <label class="flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowStart === true" data-board-edge-arrow-start @change="onEdgeFlagChange('arrowStart', $event.target.checked)" />
                        起点箭头
                      </label>
                    </div>
                    <p class="text-[10px] text-gray-400 leading-4">双击画布中的连线可在双击位置编辑文字；拖动连线上的文字标签可调整位置。</p>
                    <div class="pt-1">
                      <button type="button" class="board-tool-btn board-tool-danger w-full justify-center !text-[11px]" data-board-edge-delete @click="deleteSelection">🗑 删除连线</button>
                    </div>
                  </div>
                </template>

                <template v-else-if="selectedIds.size > 1">
                  <div class="p-3 space-y-2.5 text-[11px] text-gray-500">
                    <p>已选中 <b class="text-gray-800">{{ selectedIds.size }}</b> 个图形，可作为整体拖拽、复制、批量修改样式与图层。</p>
                    <div class="flex items-center gap-1.5">
                      <button type="button" class="board-tool-btn flex-1 justify-center !text-[11px]" data-board-duplicate-panel @click="duplicateSelection">⧉ 复制</button>
                      <button type="button" class="board-tool-btn board-tool-danger flex-1 justify-center !text-[11px]" data-board-delete-panel @click="deleteSelection">🗑 删除</button>
                    </div>
                    <button type="button" class="board-tool-btn w-full justify-center !text-[11px]" data-board-lock-panel @click="toggleLockSelection()">{{ allSelectedFlag('locked') ? '🔓 解锁所选' : '🔒 锁定所选' }}</button>
                    <p class="text-[10px] text-gray-400 leading-4">按住 Ctrl 单击可加选/取消选中图形；Ctrl+C / Ctrl+V 可在画布内复制粘贴。</p>
                  </div>
                </template>

                <template v-else>
                  <div class="p-3 space-y-2.5 text-[11px] text-gray-500 leading-relaxed">
                    <p>双击左侧图形或按住拖入画布创建；选中图形后可拖动、缩放、旋转与改样式。</p>
                    <p>从图形边缘圆点拖到另一图形即可连线；拖拽图形靠近其它图形会显示自动连线虚影。</p>
                    <p>每个图形四边都有 ＋ 按钮，点击可快速新建图形并自动连接。</p>
                    <div class="pt-1 border-t border-surface-100 space-y-1 text-[10px] text-gray-400">
                      <div><kbd class="board-kbd">Ctrl/⌘ + 滚轮</kbd> 缩放</div>
                      <div><kbd class="board-kbd">右键</kbd> 菜单 / 拖动平移</div>
                      <div><kbd class="board-kbd">左键拖动空白</kbd> 框选图形</div>
                      <div><kbd class="board-kbd">Ctrl + 单击</kbd> 多选图形</div>
                      <div><kbd class="board-kbd">Ctrl + 拖动</kbd> 复制并拖拽</div>
                      <div><kbd class="board-kbd">Ctrl+C / V</kbd> 复制 / 粘贴（支持图片）</div>
                      <div><kbd class="board-kbd">Ctrl+Z / Y</kbd> 撤销 / 重做</div>
                      <div><kbd class="board-kbd">Delete</kbd> 删除选中</div>
                      <div><kbd class="board-kbd">Esc</kbd> 取消 / 关闭</div>
                    </div>
                  </div>
                </template>
              </div>
            </aside>
            <aside
              v-else
              class="hidden md:flex md:flex-col w-8 shrink-0 border-l border-surface-200 bg-white items-center gap-2 py-2"
              data-board-panel-collapsed
            >
              <button
                type="button"
                class="w-6 h-6 rounded flex items-center justify-center text-gray-500 hover:text-primary-600 hover:bg-surface-50"
                title="展开属性面板"
                data-board-panel-toggle
                data-board-panel-expand
                @click="panelCollapsed = false"
              >◂</button>
              <span class="text-[10px] text-gray-400 select-none [writing-mode:vertical-rl]">属性面板</span>
            </aside>
          </div>
        </div>

        <!-- 隐藏的图片选择器 -->
        <input ref="imageInputEl" type="file" accept="image/*" class="hidden" data-board-image-file @change="onImageInputChange" />

        <!-- 图形库悬停描述悬浮框（参考示例图：预览 + 名称 + 描述） -->
        <div
          v-if="shapeTip.visible"
          class="fixed z-[130] w-40 pointer-events-none rounded-xl border border-surface-200 bg-white shadow-2xl p-2.5 flex flex-col items-center"
          :style="{ left: shapeTip.x + 'px', top: shapeTip.y + 'px' }"
          data-board-shape-tip
          :data-tip-label="shapeTip.label"
        >
          <span class="w-full h-20 rounded-lg border border-surface-200 bg-white flex items-center justify-center">
            <svg class="w-12 h-10" viewBox="0 0 100 100" aria-hidden="true">
              <path
                v-for="(p, pi) in shapeIconPaths(shapeTip.kind)"
                :key="pi"
                :d="p.d"
                :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? '#cbd5e1' : '#ffffff')"
                stroke="#475569"
                stroke-width="4"
                stroke-linejoin="round"
                :opacity="p.opacity ?? 1"
              />
            </svg>
          </span>
          <span class="block mt-1.5 text-xs font-semibold text-surface-900" data-board-shape-tip-label>{{ shapeTip.label }}</span>
          <span class="block mt-0.5 text-[10px] leading-4 text-gray-500 text-center" data-board-shape-tip-desc>{{ shapeTip.desc }}</span>
        </div>

        <!-- 从图形库拖入画布的跟随虚影 -->
        <div
          v-if="paletteDrag.active && paletteDrag.moved"
          class="fixed z-[135] pointer-events-none flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/95 border border-primary-500 shadow-xl text-[11px] text-primary-700"
          :style="{ left: (paletteDrag.x + 14) + 'px', top: (paletteDrag.y + 14) + 'px' }"
          data-board-palette-ghost
        >
          <svg class="w-6 h-5 shrink-0" viewBox="0 0 100 100" aria-hidden="true">
            <path
              v-for="(p, pi) in shapeIconPaths(paletteDrag.kind)"
              :key="pi"
              :d="p.d"
              :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? '#cbd5e1' : '#ffffff')"
              stroke="#475569"
              stroke-width="4.5"
              stroke-linejoin="round"
              :opacity="p.opacity ?? 1"
            />
          </svg>
          <span>{{ paletteDrag.label }}</span>
        </div>

        <!-- 四边 ＋ 号选择器 -->
        <div
          v-if="sidePicker.active"
          class="board-side-picker"
          :style="{ left: sidePicker.x + 'px', top: sidePicker.y + 'px' }"
          data-board-side-picker
          @pointerdown.stop
          @contextmenu.prevent
        >
          <button type="button" class="board-side-default w-full" data-board-side-default @click="chooseSideShape('')">⚡ 默认：新建同形状并连接</button>
          <div v-for="group in BOARD_SHAPE_GROUPS" :key="group.group">
            <div class="board-dropdown-title">{{ group.group }}</div>
            <div class="grid grid-cols-5 gap-1 px-1 pb-1">
              <button
                v-for="item in group.items"
                :key="item.id"
                type="button"
                class="board-side-item"
                :title="item.label"
                :data-board-side-shape="item.id"
                @click="chooseSideShape(item.id)"
              >
                <svg class="w-5 h-4 pointer-events-none" viewBox="0 0 100 100" aria-hidden="true">
                  <path v-for="(p, pi) in shapeIconPaths(item.id)" :key="pi" :d="p.d" :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? '#cbd5e1' : '#ffffff')" stroke="#475569" stroke-width="5" stroke-linejoin="round" :opacity="p.opacity ?? 1" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <!-- 右键菜单 -->
        <div
          v-if="contextMenu.visible"
          class="board-context-menu"
          :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
          data-board-context-menu
          @pointerdown.stop
          @contextmenu.prevent
        >
          <button type="button" class="board-ctx-item" data-board-ctx="copy" :disabled="!selectedIds.size" @click="contextAction('copy')">⧉ 复制 <span class="board-ctx-key">Ctrl+C</span></button>
          <button type="button" class="board-ctx-item" data-board-ctx="paste" :disabled="!clipboard?.nodes?.length" @click="contextAction('paste')">📋 粘贴 <span class="board-ctx-key">Ctrl+V</span></button>
          <button type="button" class="board-ctx-item board-ctx-danger" data-board-ctx="delete" :disabled="!canDeleteSelection" @click="contextAction('delete')">🗑 删除 <span class="board-ctx-key">Del</span></button>
          <div class="board-ctx-sep"></div>
          <button type="button" class="board-ctx-item" data-board-ctx="lock" :disabled="!selectedIds.size" @click="contextAction('lock')">{{ allSelectedFlag('locked') ? '🔓 解锁' : '🔒 锁定' }}</button>
          <div class="board-ctx-sep"></div>
          <button type="button" class="board-ctx-item" data-board-ctx="front" :disabled="!writableSelection" @click="contextAction('front')">⤒ 置于顶层</button>
          <button type="button" class="board-ctx-item" data-board-ctx="back" :disabled="!writableSelection" @click="contextAction('back')">⤓ 置于底层</button>
          <button type="button" class="board-ctx-item" data-board-ctx="forward" :disabled="!writableSelection" @click="contextAction('forward')">↑ 上移一层</button>
          <button type="button" class="board-ctx-item" data-board-ctx="backward" :disabled="!writableSelection" @click="contextAction('backward')">↓ 下移一层</button>
          <div class="board-ctx-sep"></div>
          <button type="button" class="board-ctx-item" data-board-ctx="select-all" @click="contextAction('select-all')">▣ 全选 <span class="board-ctx-key">Ctrl+A</span></button>
        </div>

        <!-- 应用模板确认 -->
        <div
          v-if="templatePending"
          class="fixed inset-0 z-[210] flex items-center justify-center bg-black/40 p-4"
          data-board-template-confirm
          @click.self="templatePending = ''"
        >
          <div class="w-full max-w-sm rounded-2xl bg-white shadow-2xl p-5">
            <h3 class="text-sm font-semibold text-surface-900">应用模板「{{ templateConfirmName }}」？</h3>
            <p class="mt-2 text-xs text-gray-500 leading-5">应用模板会覆盖当前画板全部图形与连线，原内容可通过「撤销」恢复。</p>
            <div class="mt-4 flex items-center justify-end gap-2">
              <button type="button" class="board-tool-btn" data-board-template-confirm-cancel @click="templatePending = ''">取消</button>
              <button type="button" class="board-tool-btn board-tool-primary" data-board-template-confirm-ok @click="confirmApplyTemplate">确认覆盖</button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  BOARD_FONT_FAMILIES,
  BOARD_LINE_STYLES,
  BOARD_SHAPE_GROUPS,
  BOARD_TEMPLATES,
  BOARD_TEXT_ALIGNS,
  BOARD_TEXT_DIRS,
  CHART_KINDS,
  DEFAULT_BOARD_SETTINGS,
  createBoard,
  createBoardShape,
  defaultChart,
  defaultGantt,
  defaultPools,
  defaultTable,
  edgeGeometry,
  edgeLineStyle,
  getBoardTemplate,
  getShapeMeta,
  isCompositeKind,
  isSwimlaneKind,
  layoutBoard,
  normalizeBoard,
  normalizeBoardSettings,
  normalizeChart,
  normalizeGantt,
  normalizePools,
  normalizeTable,
  resolveNodeStyle,
  shapeEditorPaths,
  shapeIconPaths,
  shapeKindOf,
  compositeSvgInner,
  boardToPngBlob,
  boardToSvgText,
  serializeBoard,
} from '../../utils/board'

const props = defineProps({
  open: { type: Boolean, default: false },
  board: { type: Object, default: null },
  isEdit: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'apply'])

const RESIZE_DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left']
const FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 64, 72]
const AUTO_CONNECT_DIST = 40
const NODE_PRESETS = [
  { name: '白底蓝框', fill: '#ffffff', stroke: '#4f46e5', textColor: '#1e293b' },
  { name: '蓝底白字', fill: '#4f46e5', stroke: '#4338ca', textColor: '#ffffff' },
  { name: '绿底白字', fill: '#10b981', stroke: '#059669', textColor: '#ffffff' },
  { name: '橙底白字', fill: '#f59e0b', stroke: '#d97706', textColor: '#ffffff' },
  { name: '紫底白字', fill: '#8b5cf6', stroke: '#7c3aed', textColor: '#ffffff' },
  { name: '红底白字', fill: '#ef4444', stroke: '#dc2626', textColor: '#ffffff' },
  { name: '浅绿', fill: '#dcfce7', stroke: '#16a34a', textColor: '#14532d' },
  { name: '浅蓝', fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e3a8a' },
  { name: '浅黄便签', fill: '#fef9c3', stroke: '#eab308', textColor: '#713f12' },
  { name: '深色', fill: '#1e293b', stroke: '#0f172a', textColor: '#ffffff' },
]

const local = reactive({
  v: 1,
  type: 'mind',
  nodes: [],
  edges: [],
  settings: normalizeBoardSettings(DEFAULT_BOARD_SETTINGS),
})

const shellEl = ref(null)
const viewportEl = ref(null)
const labelEditorEl = ref(null)
const edgeLabelInputRef = ref(null)
const edgeLabelEditInputEl = ref(null)
const imageInputEl = ref(null)

const selectedIds = ref(new Set())
const selectedEdgeIdx = ref(-1)
const editingNodeId = ref('')
const labelDraft = ref('')
const hoverNodeId = ref('')
const connectFrom = ref('')
const connectTargetId = ref('')
const snapEnabled = ref(true)

const fullscreen = ref(false)
let nativeFsUsed = false
const paletteCollapsed = ref(false)
const panelCollapsed = ref(false)
const openMenu = ref('')
const openDropdown = ref('')
const templatePending = ref('')

const view = reactive({ zoom: 1, x: 0, y: 0 })
const panning = reactive({ active: false, moved: false, button: 0, startX: 0, startY: 0, origX: 0, origY: 0, nodeId: '' })
const dragging = reactive({
  active: false,
  primaryId: '',
  originIds: [],
  origins: {},
  startX: 0,
  startY: 0,
  moved: false,
  duplicate: false,
  ctrlPending: false,
  collapseId: '',
})
const resizing = reactive({ active: false, nodeId: '', dir: '', moved: false, startX: 0, startY: 0, orig: null })
const rotating = reactive({ active: false, nodeId: '', startAngle: 0, orig: 0, moved: false })
const connecting = reactive({ active: false, from: '', x1: 0, y1: 0, x2: 0, y2: 0 })
const reconnect = reactive({ active: false, edgeIdx: -1, end: 'to', x: 0, y: 0 })
const pointerWorld = reactive({ x: 0, y: 0 })
const pointerClient = reactive({ x: 0, y: 0, seen: false })
const guides = ref([])

const marquee = reactive({ active: false, moved: false, additive: false, startX: 0, startY: 0, curX: 0, curY: 0, baseIds: [] })
const autoConnect = reactive({ active: false, from: '', to: '', d: '' })
const paletteDrag = reactive({ active: false, kind: '', label: '', x: 0, y: 0, startX: 0, startY: 0, moved: false })
const shapeTip = reactive({ visible: false, kind: 'rect', label: '', desc: '', x: 0, y: 0 })
const edgeLabelEdit = reactive({ active: false, edgeIdx: -1, x: 0, y: 0, worldX: 0, worldY: 0 })
const edgeLabelDraft = ref('')
const edgeLabelDrag = reactive({ active: false, edgeIdx: -1, startX: 0, startY: 0, origX: 0, origY: 0, moved: false })
const sidePicker = reactive({ active: false, nodeId: '', side: 'right', x: 0, y: 0 })
const contextMenu = reactive({ visible: false, x: 0, y: 0, nodeId: '', worldX: 0, worldY: 0 })
const compositeEdit = reactive({ active: false, nodeId: '', kind: '' })

const clipboard = ref(null)
const pasteCount = ref(0)

const history = ref([])
const historyIdx = ref(-1)
let addCounter = 0
let lastPanMovedAt = 0
let pendingImagePos = null
let pendingSideImage = null
let suppressCtxUntil = 0

const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const ALL_SHAPE_ITEMS = (() => {
  const seen = new Set()
  const list = []
  for (const g of BOARD_SHAPE_GROUPS) {
    for (const item of g.items) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      list.push(item)
    }
  }
  return list
})()

/* ---------- 基础计算 ---------- */

const zoomPercent = computed(() => Math.round(view.zoom * 100))
const selectedId = computed(() => (selectedIds.value.size === 1 ? [...selectedIds.value][0] : ''))
const selectedNodes = computed(() => local.nodes.filter((n) => selectedIds.value.has(n.id)))
const selectedNode = computed(() => {
  if (selectedIds.value.size !== 1) return null
  return local.nodes.find((n) => n.id === selectedId.value) || null
})
const selectedEdge = computed(() => (
  selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length
    ? local.edges[selectedEdgeIdx.value]
    : null
))
const hasSelection = computed(() => selectedIds.value.size > 0 || selectedEdgeIdx.value >= 0)
const writableSelection = computed(() => selectedNodes.value.some((n) => !n.locked))
const canDeleteSelection = computed(() => {
  if (selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length) return true
  return selectedNodes.value.some((n) => !n.locked)
})
const primaryNode = computed(() => selectedNode.value || selectedNodes.value[0] || null)
const primaryStyle = computed(() => (primaryNode.value ? styleOf(primaryNode.value) : null))
const panelTitle = computed(() => {
  if (selectedNode.value) return '节点属性'
  if (selectedEdge.value) return '连线属性'
  if (selectedIds.value.size > 1) return '多选'
  return '画布'
})
const templateConfirmName = computed(() => BOARD_TEMPLATES.find((t) => t.id === templatePending.value)?.name || '')
const currentEdgeLineStyle = computed(() => {
  const edges = targetEdges()
  return edges.length ? edgeLineStyle(edges[0]).id : 'solid'
})
const depthMap = computed(() => {
  const parent = new Map()
  for (const e of local.edges) if (!parent.has(e.to)) parent.set(e.to, e.from)
  const map = {}
  for (const n of local.nodes) {
    let depth = 0
    let cur = n.id
    const guard = new Set()
    while (parent.has(cur) && depth < local.nodes.length && !guard.has(cur)) {
      guard.add(cur)
      cur = parent.get(cur)
      depth += 1
    }
    map[n.id] = depth
  }
  return map
})
const compositeNode = computed(() => local.nodes.find((n) => n.id === compositeEdit.nodeId) || null)
const compositeEditorTitle = computed(() => `编辑${compositeEditorLabel(compositeEdit.kind)}`)
const compositeEditorStyle = computed(() => {
  const n = compositeNode.value
  if (!n) return {}
  const width = Math.max(330, Math.min(560, n.w * view.zoom))
  const maxLeft = Math.max(8, (viewportEl.value?.clientWidth || 1000) - width - 10)
  const left = Math.min(Math.max(8, Math.round(view.x + n.x * view.zoom)), maxLeft)
  const top = Math.min(Math.max(8, Math.round(view.y + n.y * view.zoom)), 120)
  return { left: `${left}px`, top: `${top}px`, width: `${width}px` }
})

function styleOf(n) {
  return resolveNodeStyle(n, { depth: depthMap.value[n.id] || 0 })
}
function isSpecialShape(n) {
  return !isCompositeKind(n.kind) && shapeEditorPaths(n).length > 0
}
function isCompositeNode(n) {
  return isCompositeKind(n.kind)
}
function isChartKind(kind) {
  return CHART_KINDS.includes(shapeKindOf(kind))
}
function shapePathsFor(n) {
  return shapeEditorPaths(n)
}
function compositeInner(n) {
  return compositeSvgInner(n, styleOf(n))
}
function pathFill(n, p) {
  const st = styleOf(n)
  if (p.fill === 'none') return 'none'
  if (p.fill === 'accent') return st.stroke
  return st.fill
}
function isNodeSelected(id) {
  return selectedIds.value.has(id)
}
function shapeLabel(kind) {
  const k = shapeKindOf(kind)
  return ALL_SHAPE_ITEMS.find((it) => it.id === k)?.label || getShapeMeta(k)?.label || k
}
function fontFamilyLabel(id) {
  if (!id) return '默认'
  return BOARD_FONT_FAMILIES.find((f) => f.id === id)?.label || id
}
function lineStyleLabel(id) {
  return BOARD_LINE_STYLES.find((l) => l.id === id)?.label || '实线'
}
function lineStyleDash(id) {
  return BOARD_LINE_STYLES.find((l) => l.id === id)?.dash || undefined
}
function compositeEditorLabel(kind) {
  if (kind === 'table') return '表格'
  if (kind === 'gantt') return '甘特图'
  if (isSwimlaneKind(kind)) return '泳道'
  if (isChartKind(kind)) {
    const map = { chart_bar: '柱状图', chart_line: '折线图', chart_pie: '饼图', chart_hbar: '条形图', chart_bubble: '气泡图', chart_funnel: '漏斗图' }
    return map[kind] || '图表'
  }
  if (kind === 'image') return '图片'
  return '图形'
}
function allSelectedFlag(field) {
  if (!selectedNodes.value.length) return false
  if (field === 'locked') return selectedNodes.value.every((n) => n.locked === true)
  return selectedNodes.value.every((n) => n[field] === true)
}
function writableTargets() {
  return selectedNodes.value.filter((n) => !n.locked)
}
function targetEdges() {
  if (selectedEdge.value) return [selectedEdge.value]
  if (selectedIds.value.size) return local.edges.filter((e) => selectedIds.value.has(e.from) && selectedIds.value.has(e.to))
  return []
}

/* ---------- 样式 ---------- */

const viewportStyle = computed(() => {
  const s = local.settings
  const size = Math.max(8, Math.round(20 * view.zoom))
  if (!s.grid) {
    return { backgroundColor: s.bgColor || '#ffffff', backgroundImage: 'none' }
  }
  return {
    backgroundColor: s.bgColor || '#ffffff',
    backgroundImage: 'radial-gradient(circle, #cbd5e1 1px, transparent 1px)',
    backgroundSize: `${size}px ${size}px`,
    backgroundPosition: `${view.x}px ${view.y}px`,
  }
})
const worldStyle = computed(() => ({
  transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
}))
const marqueeStyle = computed(() => {
  const left = Math.min(marquee.startX, marquee.curX)
  const top = Math.min(marquee.startY, marquee.curY)
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${Math.abs(marquee.curX - marquee.startX)}px`,
    height: `${Math.abs(marquee.curY - marquee.startY)}px`,
  }
})
function nodeStyle(n) {
  const style = { left: `${n.x}px`, top: `${n.y}px`, width: `${n.w}px`, height: `${n.h}px` }
  if (Number(n.rotation)) style.transform = `rotate(${n.rotation}deg)`
  return style
}
function nodeResolvedStyle(n) {
  return styleOf(n)
}
function nodeBoxStyle(n) {
  const st = styleOf(n)
  const shape = shapeKindOf(n)
  let borderRadius = '6px'
  if (shape === 'round' || shape === 'root') borderRadius = '12px'
  else if (shape === 'start') borderRadius = '999px'
  else if (shape === 'ellipse' || shape === 'circle' || shape === 'connector' || shape === 'junction' || shape === 'or' || shape === 'summing') borderRadius = '50%'
  else if (shape === 'rect') borderRadius = '4px'
  return {
    background: st.fill,
    borderColor: st.stroke,
    borderStyle: shape === 'frame' ? 'dashed' : 'solid',
    borderRadius,
  }
}
function labelPadding(n) {
  const st = styleOf(n)
  const shape = shapeKindOf(n)
  const fs = st.fontSize
  if (shape === 'diamond' || shape === 'sort') return `${Math.round(fs * 1.1)}px ${Math.round(fs * 1.35)}px`
  if (shape === 'parallelogram') return `${Math.round(fs * 0.4)}px ${Math.round(fs * 1.7)}px`
  if (shape === 'trapezoid' || shape === 'manual_op' || shape === 'predefined' || shape === 'loop_limit' || shape === 'merge' || shape === 'extract') return `${Math.round(fs * 0.4)}px ${Math.round(fs * 1.3)}px`
  if (shape === 'triangle') return `${Math.round(fs * 1.2)}px ${Math.round(fs * 1.2)}px ${Math.round(fs * 0.4)}px`
  if (shape === 'cylinder') return `${Math.round(fs * 1.1)}px ${Math.round(fs * 0.5)}px ${Math.round(fs * 0.4)}px`
  if (shape === 'document') return `6px 10px 16px`
  if (shape === 'text') return '3px 5px'
  if (shape === 'note') return '12px 14px 8px'
  if (shape === 'frame' || shape === 'swimlane_pool') return '6px 8px 6px 20px'
  return '6px 10px'
}
function nodeLabelStyle(n) {
  const st = styleOf(n)
  const justify = st.textAlign === 'left' ? 'flex-start' : st.textAlign === 'right' ? 'flex-end' : 'center'
  return {
    padding: labelPadding(n),
    justifyContent: justify,
    alignItems: st.textDir === 'vertical' ? 'flex-start' : 'center',
  }
}
function nodeLabelTextStyle(n) {
  const st = styleOf(n)
  const style = {
    color: st.textColor,
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
    fontFamily: st.fontFamily ? `'${st.fontFamily}', 'PingFang SC', 'Microsoft YaHei', sans-serif` : undefined,
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: st.underline ? 'underline' : 'none',
    textAlign: st.textAlign,
    lineHeight: String(st.lineHeight),
    letterSpacing: st.letterSpacing ? `${st.letterSpacing}px` : undefined,
    background: st.textBg || 'transparent',
  }
  if (st.textDir === 'vertical') style.writingMode = 'vertical-rl'
  return style
}
function labelEditorStyle(n) {
  const st = styleOf(n)
  const text = String(labelDraft.value ?? '')
  const lines = text.split('\n')
  const unitsOf = (line) => {
    let sum = 0
    for (const ch of line) sum += ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56
    return sum
  }
  const maxUnits = Math.max(1, ...lines.map(unitsOf))
  const maxW = Math.max(40, n.w - 6)
  const width = Math.max(34, Math.min(maxW, Math.ceil(maxUnits * st.fontSize * 0.72) + 16))
  const linePx = st.fontSize * st.lineHeight
  const height = Math.max(Math.ceil(linePx) + 8, Math.ceil(lines.length * linePx) + 8)
  return {
    width: `${width}px`,
    height: `${height}px`,
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
    fontFamily: st.fontFamily ? `'${st.fontFamily}', 'PingFang SC', 'Microsoft YaHei', sans-serif` : undefined,
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: st.underline ? 'underline' : 'none',
    textAlign: st.textAlign,
    lineHeight: String(st.lineHeight),
    letterSpacing: st.letterSpacing ? `${st.letterSpacing}px` : undefined,
  }
}
function edgeLabelBoxWidth(text) {
  let units = 0
  for (const ch of String(text || '')) units += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return Math.max(28, units * 6.5 + 18)
}
function colorInputValue(color, fallback) {
  const c = String(color || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c
  if (/^#[0-9a-fA-F]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
  return fallback
}

/* ---------- 边视图 ---------- */

const edgeViews = computed(() => {
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const out = []
  local.edges.forEach((edge, idx) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return
    const geo = edgeGeometry(from, to, edge.routing || 'curve')
    const offX = Number(edge.labelOffset?.x) || 0
    const offY = Number(edge.labelOffset?.y) || 0
    const ls = edgeLineStyle(edge)
    out.push({
      idx,
      edge,
      geo,
      selected: selectedEdgeIdx.value === idx,
      color: edge.color || '#64748b',
      lineStyle: ls,
      dasharray: ls.dash,
      arrowEnd: edge.arrowEnd !== false,
      arrowStart: edge.arrowStart === true,
      labelX: geo.mx + offX,
      labelY: geo.my + offY,
    })
  })
  return out
})
const connectPreview = computed(() => {
  if (connecting.active) return { x1: connecting.x1, y1: connecting.y1, x2: connecting.x2, y2: connecting.y2 }
  if (connectFrom.value) {
    const from = local.nodes.find((n) => n.id === connectFrom.value)
    if (!from) return null
    const p = anchorPoint(from, 'right')
    return { x1: p.x, y1: p.y, x2: pointerWorld.x, y2: pointerWorld.y }
  }
  return null
})
const reconnectPreview = computed(() => {
  if (!reconnect.active) return null
  const edge = local.edges[reconnect.edgeIdx]
  if (!edge) return null
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const from = byId.get(edge.from)
  const to = byId.get(edge.to)
  if (!from || !to) return null
  const geo = edgeGeometry(from, to, edge.routing || 'curve')
  if (reconnect.end === 'from') return { x1: reconnect.x, y1: reconnect.y, x2: geo.x2, y2: geo.y2 }
  return { x1: geo.x1, y1: geo.y1, x2: reconnect.x, y2: reconnect.y }
})

/* ---------- 历史 ---------- */

function snapshot() {
  return JSON.stringify({ nodes: local.nodes, edges: local.edges })
}
function pushHistory() {
  const snap = snapshot()
  const stack = history.value.slice(0, historyIdx.value + 1)
  if (stack[stack.length - 1] === snap) return
  stack.push(snap)
  if (stack.length > 80) stack.shift()
  history.value = stack
  historyIdx.value = stack.length - 1
}
function resetHistory() {
  history.value = [snapshot()]
  historyIdx.value = 0
}
function applyHistorySnapshot(snap) {
  try {
    const parsed = JSON.parse(snap)
    if (!parsed || !Array.isArray(parsed.nodes)) return
    local.nodes = parsed.nodes
    local.edges = parsed.edges || []
    editingNodeId.value = ''
    compositeEdit.active = false
    const valid = new Set(local.nodes.map((n) => n.id))
    selectedIds.value = new Set([...selectedIds.value].filter((id) => valid.has(id)))
    if (selectedEdgeIdx.value >= local.edges.length) selectedEdgeIdx.value = -1
    connectFrom.value = ''
    connecting.active = false
    reconnect.active = false
    edgeLabelEdit.active = false
    guides.value = []
    clearAutoConnect()
  } catch (_) {}
}
function undo() {
  if (historyIdx.value <= 0) return
  historyIdx.value -= 1
  applyHistorySnapshot(history.value[historyIdx.value])
}
function redo() {
  if (historyIdx.value >= history.value.length - 1) return
  historyIdx.value += 1
  applyHistorySnapshot(history.value[historyIdx.value])
}

/* ---------- 初始化 / 模板 ---------- */

function mapNode(n) {
  const raw = JSON.parse(JSON.stringify(n))
  const node = {
    id: String(raw.id),
    label: String(raw.label ?? ''),
    kind: String(raw.kind || 'node'),
    x: Math.round(Number(raw.x) || 0),
    y: Math.round(Number(raw.y) || 0),
    w: Math.round(Number(raw.w) || 100),
    h: Math.round(Number(raw.h) || 60),
  }
  for (const k of ['fill', 'stroke', 'textColor', 'textBg', 'fontSize', 'fontFamily', 'bold', 'italic', 'underline', 'textAlign', 'textDir', 'lineHeight', 'letterSpacing', 'lineStyle', 'rotation', 'locked', 'image', 'table', 'chart', 'gantt', 'pools']) {
    if (raw[k] !== undefined) node[k] = raw[k]
  }
  return node
}
function mapEdge(e) {
  const edge = { from: String(e.from), to: String(e.to), label: String(e.label || '') }
  for (const k of ['color', 'dashed', 'arrowStart', 'arrowEnd', 'routing', 'labelOffset', 'lineStyle']) {
    if (e[k] !== undefined) edge[k] = JSON.parse(JSON.stringify(e[k]))
  }
  return edge
}
function adoptBoard(raw, { keepSettings = false } = {}) {
  const normalized = normalizeBoard(raw) || normalizeBoard(createBoard('mind'))
  const layout = layoutBoard(normalized)
  local.v = 1
  local.type = layout?.type === 'mind' ? 'mind' : 'flow'
  local.nodes = (layout.nodes || []).map(mapNode)
  local.edges = (layout.edges || []).map(mapEdge)
  if (!keepSettings) local.settings = normalizeBoardSettings(normalized.settings)
}
function clearTransient() {
  editingNodeId.value = ''
  labelDraft.value = ''
  hoverNodeId.value = ''
  connectFrom.value = ''
  connectTargetId.value = ''
  connecting.active = false
  reconnect.active = false
  panning.active = false
  dragging.active = false
  resizing.active = false
  rotating.active = false
  marquee.active = false
  edgeLabelEdit.active = false
  edgeLabelEdit.edgeIdx = -1
  edgeLabelDrag.active = false
  edgeLabelDrag.edgeIdx = -1
  paletteDrag.active = false
  paletteDrag.moved = false
  autoConnect.active = false
  autoConnect.d = ''
  shapeTip.visible = false
  guides.value = []
  sidePicker.active = false
  contextMenu.visible = false
  compositeEdit.active = false
  openMenu.value = ''
  openDropdown.value = ''
  templatePending.value = ''
}
function reset() {
  const raw = props.board && Array.isArray(props.board.nodes) && props.board.nodes.length ? props.board : createBoard('mind')
  adoptBoard(raw)
  selectedIds.value = new Set(local.nodes[0] ? [local.nodes[0].id] : [])
  selectedEdgeIdx.value = -1
  clearTransient()
  fullscreen.value = false
  addCounter = 0
  view.zoom = 1
  view.x = 0
  view.y = 0
  resetHistory()
  nextTick(() => {
    fitCanvas()
    const rect = viewportEl.value?.getBoundingClientRect()
    if (props.open && (!rect || !rect.width)) requestAnimationFrame(() => { if (props.open) fitCanvas() })
  })
}
function requestTemplate(id) {
  openMenu.value = ''
  templatePending.value = id
}
function cancelApplyTemplate() {
  templatePending.value = ''
}
function confirmApplyTemplate() {
  const id = templatePending.value
  templatePending.value = ''
  if (id) applyTemplate(id)
}
function applyTemplate(id) {
  const savedSettings = JSON.parse(JSON.stringify(local.settings))
  const tpl = getBoardTemplate(id)
  adoptBoard(tpl, { keepSettings: true })
  local.settings = savedSettings
  selectedIds.value = new Set()
  selectedEdgeIdx.value = -1
  clearTransient()
  addCounter = 0
  view.zoom = 1
  view.x = 0
  view.y = 0
  pushHistory()
  nextTick(() => {
    fitCanvas()
    requestAnimationFrame(() => { if (props.open) fitCanvas() })
  })
}

watch(
  () => [props.open, props.board],
  () => { if (props.open) reset() },
  { immediate: true },
)

/* ---------- 全屏 ---------- */

function toggleFullscreen() {
  const next = !fullscreen.value
  fullscreen.value = next
  try {
    if (next) {
      if (shellEl.value?.requestFullscreen && !document.fullscreenElement) {
        const p = shellEl.value.requestFullscreen()
        nativeFsUsed = true
        if (p?.catch) p.catch(() => { nativeFsUsed = false })
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      const p = document.exitFullscreen()
      if (p?.catch) p.catch(() => {})
    }
  } catch (_) {}
}
function onFullscreenChange() {
  if (document.fullscreenElement) {
    nativeFsUsed = true
    fullscreen.value = true
  } else if (nativeFsUsed) {
    nativeFsUsed = false
    fullscreen.value = false
  }
}

/* ---------- 菜单/下拉 ---------- */

function toggleMenu(name) {
  openMenu.value = openMenu.value === name ? '' : name
  openDropdown.value = ''
  contextMenu.visible = false
}
function toggleDropdown(name) {
  openDropdown.value = openDropdown.value === name ? '' : name
  openMenu.value = ''
}
function closeMenus() {
  openMenu.value = ''
  openDropdown.value = ''
  contextMenu.visible = false
}

/* ---------- 图形库交互 ---------- */

function showShapeTip(item, event) {
  if (paletteDrag.active && paletteDrag.moved) return
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  const tipW = 168
  const maxLeft = Math.max(8, (window.innerWidth || 1280) - tipW - 8)
  let left
  let top
  if (rect) {
    left = Math.min(maxLeft, rect.right + 10)
    top = Math.min(Math.max(8, (window.innerHeight || 800) - 150), Math.max(8, rect.top - 4))
  } else {
    left = Math.min(maxLeft, (event?.clientX || 0) + 12)
    top = Math.max(8, (event?.clientY || 0) + 12)
  }
  shapeTip.visible = true
  shapeTip.kind = item.id
  shapeTip.label = item.label
  shapeTip.desc = item.desc || ''
  shapeTip.x = Math.max(8, left)
  shapeTip.y = top
}
function hideShapeTip() {
  shapeTip.visible = false
}
function onPaletteItemPointerDown(item, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  hideShapeTip()
  paletteDrag.active = true
  paletteDrag.kind = item.id
  paletteDrag.label = item.label
  paletteDrag.startX = event.clientX
  paletteDrag.startY = event.clientY
  paletteDrag.x = event.clientX
  paletteDrag.y = event.clientY
  paletteDrag.moved = false
}

/* ---------- 坐标 / 缩放 / 平移 ---------- */

function toWorld(clientX, clientY) {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return {
    x: (clientX - rect.left - view.x) / view.zoom,
    y: (clientY - rect.top - view.y) / view.zoom,
  }
}
function centerWorld() {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return { x: 200, y: 200 }
  return toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
}
function snap(v) {
  return snapEnabled.value ? Math.round(v / 10) * 10 : Math.round(v)
}
function zoomAt(clientX, clientY, factor) {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return
  const px = clientX - rect.left
  const py = clientY - rect.top
  const next = Math.max(0.25, Math.min(2.5, Math.round(view.zoom * factor * 100) / 100))
  if (next === view.zoom) return
  const wx = (px - view.x) / view.zoom
  const wy = (py - view.y) / view.zoom
  view.zoom = next
  view.x = Math.round(px - wx * next)
  view.y = Math.round(py - wy * next)
}
function zoomBy(factor) {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor)
}
function resetZoom() {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) { view.zoom = 1; return }
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const wx = (cx - rect.left - view.x) / view.zoom
  const wy = (cy - rect.top - view.y) / view.zoom
  view.zoom = 1
  view.x = Math.round(rect.width / 2 - wx)
  view.y = Math.round(rect.height / 2 - wy)
}
function fitCanvas() {
  if (!props.open) return
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect || !rect.width || !rect.height) return
  if (!local.nodes.length) {
    view.zoom = 1
    view.x = 0
    view.y = 0
    return
  }
  const minX = Math.min(...local.nodes.map((n) => n.x))
  const minY = Math.min(...local.nodes.map((n) => n.y))
  const maxX = Math.max(...local.nodes.map((n) => n.x + n.w))
  const maxY = Math.max(...local.nodes.map((n) => n.y + n.h))
  const bw = Math.max(1, maxX - minX)
  const bh = Math.max(1, maxY - minY)
  const pad = 48
  const zoom = Math.max(0.25, Math.min(1.4, Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)))
  view.zoom = Math.round(zoom * 100) / 100
  view.x = Math.round((rect.width - bw * view.zoom) / 2 - minX * view.zoom)
  view.y = Math.round((rect.height - bh * view.zoom) / 2 - minY * view.zoom)
}
function onWheel(event) {
  if (!props.open) return
  if (event.target?.closest?.('[data-board-composite-editor]')) return
  event.preventDefault()
  if (event.ctrlKey || event.metaKey) zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.1 : 1 / 1.1)
  else {
    view.x -= event.deltaX
    view.y -= event.deltaY
  }
}

/* ---------- 指针坐标辅助 ---------- */

function anchorPoint(n, side) {
  const rot = (Number(n.rotation) || 0) * Math.PI / 180
  const cx = n.x + n.w / 2
  const cy = n.y + n.h / 2
  let px = cx
  let py = cy
  if (side === 'left') px = n.x
  else if (side === 'right') px = n.x + n.w
  else if (side === 'top') py = n.y
  else py = n.y + n.h
  if (!rot) return { x: px, y: py }
  const dx = px - cx
  const dy = py - cy
  return {
    x: cx + dx * Math.cos(rot) - dy * Math.sin(rot),
    y: cy + dx * Math.sin(rot) + dy * Math.cos(rot),
  }
}
function nodeIdAt(clientX, clientY, excludeId = '') {
  const el = document.elementFromPoint(clientX, clientY)
  const target = el?.closest?.('[data-board-node]')
  const id = target?.getAttribute('data-board-node') || ''
  return id && id !== excludeId ? id : ''
}
function nodeCenterScreen(n) {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return {
    x: rect.left + view.x + (n.x + n.w / 2) * view.zoom,
    y: rect.top + view.y + (n.y + n.h / 2) * view.zoom,
  }
}
function updatePointerWorld(event) {
  const w = toWorld(event.clientX, event.clientY)
  pointerWorld.x = w.x
  pointerWorld.y = w.y
  pointerClient.x = event.clientX
  pointerClient.y = event.clientY
  pointerClient.seen = true
}

/* ---------- 拖拽 / 缩放 / 旋转 / 平移 / 框选 ---------- */

function clearAutoConnect() {
  autoConnect.active = false
  autoConnect.from = ''
  autoConnect.to = ''
  autoConnect.d = ''
}
function updateAutoConnect(primaryId) {
  if (dragging.originIds.length !== 1) {
    if (autoConnect.active) clearAutoConnect()
    return
  }
  const from = local.nodes.find((n) => n.id === primaryId)
  if (!from) {
    if (autoConnect.active) clearAutoConnect()
    return
  }
  let best = null
  for (const target of local.nodes) {
    if (target.id === from.id) continue
    if (target.locked) continue
    if (dragging.originIds.includes(target.id)) continue
    const linked = local.edges.some((e) => (e.from === from.id && e.to === target.id) || (e.from === target.id && e.to === from.id))
    if (linked) continue
    const gapX = Math.max(0, Math.max(from.x - (target.x + target.w), target.x - (from.x + from.w)))
    const gapY = Math.max(0, Math.max(from.y - (target.y + target.h), target.y - (from.y + from.h)))
    const dist = Math.hypot(gapX, gapY)
    if (dist <= AUTO_CONNECT_DIST && (!best || dist < best.dist)) best = { target, dist }
  }
  if (best) {
    const geo = edgeGeometry(from, best.target, 'curve')
    autoConnect.active = true
    autoConnect.from = from.id
    autoConnect.to = best.target.id
    autoConnect.d = geo.d
  } else if (autoConnect.active) {
    clearAutoConnect()
  }
}
function applyDraggedPositions(dx, dy) {
  const ids = dragging.originIds
  const moving = []
  for (const id of ids) {
    const n = local.nodes.find((x) => x.id === id)
    const o = dragging.origins[id]
    if (n && o) moving.push({ n, o })
  }
  if (!moving.length) return
  const selectedSet = new Set(ids)
  const others = local.nodes.filter((n) => !selectedSet.has(n.id))
  const left = Math.min(...moving.map((m) => m.o.x + dx))
  const right = Math.max(...moving.map((m) => m.o.x + m.n.w + dx))
  const top = Math.min(...moving.map((m) => m.o.y + dy))
  const bottom = Math.max(...moving.map((m) => m.o.y + m.n.h + dy))
  const cx = (left + right) / 2
  const cy = (top + bottom) / 2
  const threshold = 6 / view.zoom
  let bestX = null
  let bestY = null
  const movingXs = [left, cx, right]
  const movingYs = [top, cy, bottom]
  for (const other of others) {
    const oxs = [other.x, other.x + other.w / 2, other.x + other.w]
    const oys = [other.y, other.y + other.h / 2, other.y + other.h]
    for (const mx of movingXs) {
      for (const ox of oxs) {
        const diff = ox - mx
        if (Math.abs(diff) <= threshold && (!bestX || Math.abs(diff) < Math.abs(bestX.diff))) bestX = { diff, line: ox }
      }
    }
    for (const my of movingYs) {
      for (const oy of oys) {
        const diff = oy - my
        if (Math.abs(diff) <= threshold && (!bestY || Math.abs(diff) < Math.abs(bestY.diff))) bestY = { diff, line: oy }
      }
    }
  }
  const adjX = bestX ? bestX.diff : 0
  const adjY = bestY ? bestY.diff : 0
  for (const m of moving) {
    let nx = m.o.x + dx + adjX
    let ny = m.o.y + dy + adjY
    if (!bestX && snapEnabled.value) nx = snap(nx)
    if (!bestY && snapEnabled.value) ny = snap(ny)
    m.n.x = Math.round(nx)
    m.n.y = Math.round(ny)
  }
  const gs = []
  if (bestX || bestY) {
    const all = local.nodes
    const minX = Math.min(...all.map((n) => n.x)) - 28
    const maxX = Math.max(...all.map((n) => n.x + n.w)) + 28
    const minY = Math.min(...all.map((n) => n.y)) - 28
    const maxY = Math.max(...all.map((n) => n.y + n.h)) + 28
    if (bestX) gs.push({ x1: Math.round(bestX.line), y1: minY, x2: Math.round(bestX.line), y2: maxY })
    if (bestY) gs.push({ x1: minX, y1: Math.round(bestY.line), x2: maxX, y2: Math.round(bestY.line) })
  }
  guides.value = gs
}
function beginPan(event, nodeId = '') {
  panning.active = true
  panning.moved = false
  panning.button = event.button
  panning.startX = event.clientX
  panning.startY = event.clientY
  panning.origX = view.x
  panning.origY = view.y
  panning.nodeId = nodeId
}
function onViewportPointerDown(event) {
  if (event.button === 1 || event.button === 2) {
    event.preventDefault()
    beginPan(event, '')
    return
  }
  if (event.button !== 0) return
  if (event.pointerType === 'touch') {
    beginPan(event, '')
    return
  }
  closeMenus()
  if (connectFrom.value) connectFrom.value = ''
  if (edgeLabelEdit.active) commitEdgeLabelEdit()
  hideShapeTip()
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return
  marquee.active = true
  marquee.moved = false
  marquee.additive = event.shiftKey
  marquee.startX = event.clientX - rect.left
  marquee.startY = event.clientY - rect.top
  marquee.curX = marquee.startX
  marquee.curY = marquee.startY
  marquee.baseIds = event.shiftKey ? [...selectedIds.value] : []
  if (!event.shiftKey) selectedIds.value = new Set()
  selectedEdgeIdx.value = -1
}
function onNodePointerDown(event, n) {
  if (event.target?.closest?.('textarea, input, .resize-handle, .connect-anchor, .rotate-handle, .add-side-btn, .node-label-editor')) return
  if (event.button === 1 || event.button === 2) {
    event.stopPropagation()
    event.preventDefault()
    beginPan(event, n.id)
    return
  }
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  hideShapeTip()
  closeMenus()
  if (edgeLabelEdit.active) commitEdgeLabelEdit()
  if (editingNodeId.value && editingNodeId.value !== n.id) commitLabelEditById(editingNodeId.value)

  if (n.locked) {
    if (event.ctrlKey || event.metaKey) toggleNodeInSelection(n.id)
    else if (!selectedIds.value.has(n.id)) selectedIds.value = new Set([n.id])
    selectedEdgeIdx.value = -1
    return
  }

  const ctrl = event.ctrlKey || event.metaKey
  if (ctrl) {
    // Ctrl+单击（未移动）切换多选；Ctrl+拖动复制
    if (!selectedIds.value.has(n.id)) {
      dragging.originIds = [n.id]
    } else {
      dragging.originIds = [...selectedIds.value].filter((id) => local.nodes.some((x) => x.id === id))
    }
    dragging.primaryId = n.id
    dragging.ctrlPending = true
    dragging.duplicate = true
    dragging.collapseId = ''
  } else {
    if (!selectedIds.value.has(n.id)) selectedIds.value = new Set([n.id])
    else if (selectedIds.value.size > 1) dragging.collapseId = n.id
    if (selectedIds.value.has(n.id)) dragging.collapseId = dragging.collapseId || (selectedIds.value.size > 1 ? n.id : '')
    dragging.originIds = [...selectedIds.value].filter((id) => local.nodes.some((x) => x.id === id))
    dragging.primaryId = n.id
    dragging.ctrlPending = false
    dragging.duplicate = false
  }
  selectedEdgeIdx.value = -1
  dragging.origins = {}
  for (const id of dragging.originIds) {
    const node = local.nodes.find((x) => x.id === id)
    if (node) dragging.origins[id] = { x: node.x, y: node.y }
  }
  dragging.active = true
  dragging.startX = event.clientX
  dragging.startY = event.clientY
  dragging.moved = false
  guides.value = []
  clearAutoConnect()
}
function toggleNodeInSelection(id) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
  selectedEdgeIdx.value = -1
}
function onNodePointerLeave(n) {
  if (hoverNodeId.value === n.id) hoverNodeId.value = ''
}
function onNodeDblclick(event, n) {
  event.stopPropagation()
  if (n.locked) return
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  if (isCompositeNode(n)) {
    if (n.kind !== 'image') openCompositeEditor(n)
    return
  }
  startEditLabel(n)
}
function startResize(dir, event, n) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  if (n.locked) return
  event.stopPropagation()
  event.preventDefault()
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  resizing.active = true
  resizing.nodeId = n.id
  resizing.dir = dir
  resizing.moved = false
  resizing.startX = event.clientX
  resizing.startY = event.clientY
  resizing.orig = { x: n.x, y: n.y, w: n.w, h: n.h }
}
function startRotate(event, n) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  if (n.locked) return
  event.stopPropagation()
  event.preventDefault()
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  const c = nodeCenterScreen(n)
  rotating.active = true
  rotating.nodeId = n.id
  rotating.startAngle = Math.atan2(event.clientY - c.y, event.clientX - c.x)
  rotating.orig = Number(n.rotation) || 0
  rotating.moved = false
}
function startConnectFromAnchor(n, side, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  if (n.locked) return
  event.stopPropagation()
  event.preventDefault()
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  const p = anchorPoint(n, side)
  connecting.active = true
  connecting.from = n.id
  connecting.x1 = p.x
  connecting.y1 = p.y
  const w = toWorld(event.clientX, event.clientY)
  connecting.x2 = w.x
  connecting.y2 = w.y
}
function startReconnect(edgeIdx, end, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  const w = toWorld(event.clientX, event.clientY)
  reconnect.active = true
  reconnect.edgeIdx = edgeIdx
  reconnect.end = end
  reconnect.x = w.x
  reconnect.y = w.y
}
function beginDuplicateDrag() {
  const oldIds = dragging.originIds.filter((id) => local.nodes.some((n) => n.id === id))
  const oldSet = new Set(oldIds)
  const map = new Map()
  const newly = []
  for (const node of local.nodes.filter((n) => oldSet.has(n.id))) {
    const copy = JSON.parse(JSON.stringify(node))
    copy.id = newId()
    delete copy.locked
    map.set(node.id, copy.id)
    local.nodes.push(copy)
    newly.push(copy.id)
  }
  for (const e of [...local.edges]) {
    if (oldSet.has(e.from) && oldSet.has(e.to)) {
      const copy = JSON.parse(JSON.stringify(e))
      copy.from = map.get(e.from)
      copy.to = map.get(e.to)
      local.edges.push(copy)
    }
  }
  dragging.originIds = newly
  dragging.origins = {}
  for (const id of newly) {
    const n = local.nodes.find((x) => x.id === id)
    if (n) dragging.origins[id] = { x: n.x, y: n.y }
  }
  dragging.primaryId = map.get(dragging.primaryId) || newly[0] || ''
  dragging.collapseId = ''
  dragging.ctrlPending = false
  dragging.duplicate = false
  selectedIds.value = new Set(newly)
}

function onWindowPointerMove(event) {
  if (!props.open) return
  updatePointerWorld(event)
  if (paletteDrag.active) {
    const dx = event.clientX - paletteDrag.startX
    const dy = event.clientY - paletteDrag.startY
    if (!paletteDrag.moved && Math.hypot(dx, dy) > 5) paletteDrag.moved = true
    paletteDrag.x = event.clientX
    paletteDrag.y = event.clientY
    return
  }
  if (edgeLabelDrag.active) {
    const edge = local.edges[edgeLabelDrag.edgeIdx]
    if (!edge) { edgeLabelDrag.active = false; return }
    const dx = (event.clientX - edgeLabelDrag.startX) / view.zoom
    const dy = (event.clientY - edgeLabelDrag.startY) / view.zoom
    if (!edgeLabelDrag.moved && Math.abs(dx) + Math.abs(dy) < 2) return
    edgeLabelDrag.moved = true
    edge.labelOffset = {
      x: Math.round(edgeLabelDrag.origX + dx),
      y: Math.round(edgeLabelDrag.origY + dy),
    }
    return
  }
  if (connecting.active) {
    const w = toWorld(event.clientX, event.clientY)
    connecting.x2 = w.x
    connecting.y2 = w.y
    connectTargetId.value = nodeIdAt(event.clientX, event.clientY, connecting.from)
    return
  }
  if (reconnect.active) {
    const w = toWorld(event.clientX, event.clientY)
    reconnect.x = w.x
    reconnect.y = w.y
    return
  }
  if (rotating.active) {
    const n = local.nodes.find((x) => x.id === rotating.nodeId)
    if (!n) return
    const c = nodeCenterScreen(n)
    const angle = Math.atan2(event.clientY - c.y, event.clientX - c.x)
    let delta = ((angle - rotating.startAngle) * 180) / Math.PI
    let next = rotating.orig + delta
    if (event.shiftKey) next = Math.round(next / 15) * 15
    next = Math.round(next * 10) / 10
    while (next > 180) next -= 360
    while (next < -180) next += 360
    n.rotation = next
    rotating.moved = true
    return
  }
  if (resizing.active) {
    const n = local.nodes.find((x) => x.id === resizing.nodeId)
    if (!n || !resizing.orig) return
    const dx = (event.clientX - resizing.startX) / view.zoom
    const dy = (event.clientY - resizing.startY) / view.zoom
    const o = resizing.orig
    const shape = shapeKindOf(n)
    const minW = shape === 'text' ? 32 : 32
    const minH = shape === 'text' ? 20 : 28
    let x = o.x
    let y = o.y
    let width = o.w
    let height = o.h
    if (resizing.dir.includes('e')) width = Math.max(minW, o.w + dx)
    if (resizing.dir.includes('s')) height = Math.max(minH, o.h + dy)
    if (resizing.dir.includes('w')) {
      width = Math.max(minW, o.w - dx)
      x = o.x + (o.w - width)
    }
    if (resizing.dir.includes('n')) {
      height = Math.max(minH, o.h - dy)
      y = o.y + (o.h - height)
    }
    if (snapEnabled.value) {
      width = Math.max(minW, snap(width))
      height = Math.max(minH, snap(height))
      if (resizing.dir.includes('w')) x = o.x + o.w - width
      if (resizing.dir.includes('n')) y = o.y + o.h - height
    }
    n.x = Math.round(x)
    n.y = Math.round(y)
    n.w = Math.round(width)
    n.h = Math.round(height)
    resizing.moved = true
    return
  }
  if (dragging.active) {
    const rawDx = (event.clientX - dragging.startX) / view.zoom
    const rawDy = (event.clientY - dragging.startY) / view.zoom
    if (!dragging.moved) {
      if (Math.abs(event.clientX - dragging.startX) + Math.abs(event.clientY - dragging.startY) < 3) return
      dragging.moved = true
      if (dragging.duplicate) beginDuplicateDrag()
    }
    applyDraggedPositions(rawDx, rawDy)
    updateAutoConnect(dragging.primaryId)
    return
  }
  if (marquee.active) {
    const rect = viewportEl.value?.getBoundingClientRect()
    if (!rect) return
    marquee.curX = event.clientX - rect.left
    marquee.curY = event.clientY - rect.top
    if (Math.abs(marquee.curX - marquee.startX) + Math.abs(marquee.curY - marquee.startY) > 3) marquee.moved = true
    return
  }
  if (panning.active) {
    const dx = event.clientX - panning.startX
    const dy = event.clientY - panning.startY
    if (Math.abs(dx) + Math.abs(dy) > 3) panning.moved = true
    view.x = Math.round(panning.origX + dx)
    view.y = Math.round(panning.origY + dy)
    if (panning.moved && panning.button === 2) lastPanMovedAt = Date.now()
  }
}
function onWindowPointerUp(event) {
  if (!props.open) return
  if (paletteDrag.active) {
    const { kind, moved } = paletteDrag
    const x = event.clientX
    const y = event.clientY
    paletteDrag.active = false
    paletteDrag.moved = false
    if (moved) {
      const rect = viewportEl.value?.getBoundingClientRect()
      if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        createShapeAtClient(kind, x, y, { edit: !isCompositeKind(kind) })
      }
    }
    return
  }
  if (edgeLabelDrag.active) {
    const moved = edgeLabelDrag.moved
    edgeLabelDrag.active = false
    edgeLabelDrag.edgeIdx = -1
    if (moved) pushHistory()
    return
  }
  if (connecting.active) {
    const target = nodeIdAt(event.clientX, event.clientY, connecting.from)
    const from = connecting.from
    connecting.active = false
    connectTargetId.value = ''
    if (target) createEdge(from, target)
    return
  }
  if (reconnect.active) {
    const edge = local.edges[reconnect.edgeIdx]
    const end = reconnect.end
    const exclude = edge ? (end === 'to' ? edge.from : edge.to) : ''
    const target = nodeIdAt(event.clientX, event.clientY, exclude)
    reconnect.active = false
    if (edge && target) {
      const nextFrom = end === 'from' ? target : edge.from
      const nextTo = end === 'to' ? target : edge.to
      if (nextFrom !== nextTo) {
        const duplicate = local.edges.some((e, i) => i !== reconnect.edgeIdx && e.from === nextFrom && e.to === nextTo)
        if (!duplicate) {
          edge.from = nextFrom
          edge.to = nextTo
          pushHistory()
        }
      }
    }
    return
  }
  if (rotating.active) {
    const moved = rotating.moved
    rotating.active = false
    rotating.nodeId = ''
    if (moved) pushHistory()
    return
  }
  if (resizing.active) {
    const moved = resizing.moved
    resizing.active = false
    resizing.nodeId = ''
    resizing.orig = null
    if (moved) pushHistory()
    return
  }
  if (dragging.active) {
    const moved = dragging.moved
    const primaryId = dragging.primaryId
    const collapseId = dragging.collapseId
    const ctrlPending = dragging.ctrlPending
    const shouldAutoConnect = moved && !ctrlPending && autoConnect.active && autoConnect.to && dragging.originIds.includes(primaryId)
    const autoTo = shouldAutoConnect ? autoConnect.to : ''
    dragging.active = false
    dragging.primaryId = ''
    dragging.originIds = []
    dragging.origins = {}
    dragging.moved = false
    dragging.duplicate = false
    dragging.ctrlPending = false
    dragging.collapseId = ''
    guides.value = []
    clearAutoConnect()
    if (moved) {
      if (autoTo && primaryId) {
        const exists = local.edges.some((e) => e.from === primaryId && e.to === autoTo)
        if (!exists) local.edges.push({ from: primaryId, to: autoTo, label: '' })
      }
      pushHistory()
    } else if (ctrlPending && primaryId) {
      toggleNodeInSelection(primaryId)
    } else if (collapseId) {
      selectedIds.value = new Set([collapseId])
    }
    return
  }
  if (marquee.active) {
    const moved = marquee.moved
    const base = marquee.baseIds
    const rect = viewportEl.value?.getBoundingClientRect()
    const x1 = Math.min(marquee.startX, marquee.curX)
    const y1 = Math.min(marquee.startY, marquee.curY)
    const x2 = Math.max(marquee.startX, marquee.curX)
    const y2 = Math.max(marquee.startY, marquee.curY)
    marquee.active = false
    marquee.moved = false
    if (moved && rect) {
      const wx1 = (x1 - view.x) / view.zoom
      const wy1 = (y1 - view.y) / view.zoom
      const wx2 = (x2 - view.x) / view.zoom
      const wy2 = (y2 - view.y) / view.zoom
      const next = new Set(base)
      for (const n of local.nodes) {
        if (n.x < wx2 && n.x + n.w > wx1 && n.y < wy2 && n.y + n.h > wy1) next.add(n.id)
      }
      selectedIds.value = next
    } else {
      selectedIds.value = new Set(base)
    }
    selectedEdgeIdx.value = -1
    return
  }
  if (panning.active) {
    const moved = panning.moved
    const button = panning.button
    const nodeId = panning.nodeId
    panning.active = false
    if (button === 2) {
      if (moved) suppressCtxUntil = Date.now() + 400
      else openContextMenu(nodeId, event.clientX, event.clientY)
    } else if (!moved && button === 0) {
      selectedIds.value = new Set()
      selectedEdgeIdx.value = -1
    }
  }
}

/* ---------- 选择 / 文字编辑 / 连线 ---------- */

function selectEdge(idx) {
  if (edgeLabelEdit.active && edgeLabelEdit.edgeIdx !== idx) commitEdgeLabelEdit()
  if (editingNodeId.value) commitLabelEditById(editingNodeId.value)
  selectedEdgeIdx.value = Number(idx)
  selectedIds.value = new Set()
  connectFrom.value = ''
  closeMenus()
}
function startEditLabel(n) {
  if (n.locked) return
  editingNodeId.value = n.id
  labelDraft.value = n.label || ''
  nextTick(() => {
    const el = Array.isArray(labelEditorEl.value) ? labelEditorEl.value[0] : labelEditorEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function cancelLabelEdit() {
  editingNodeId.value = ''
  labelDraft.value = ''
}
function commitLabelEdit(n) {
  if (editingNodeId.value !== n.id) return
  let nextLabel = String(labelDraft.value ?? '')
  if (shapeKindOf(n) !== 'text') nextLabel = nextLabel.replace(/\s+/g, ' ')
  nextLabel = nextLabel.slice(0, 500)
  editingNodeId.value = ''
  labelDraft.value = ''
  if (nextLabel !== n.label) {
    n.label = nextLabel
    pushHistory()
  }
}
function commitLabelEditById(id) {
  const n = local.nodes.find((x) => x.id === id)
  if (n) commitLabelEdit(n)
  else cancelLabelEdit()
}
function edgeMidGeometry(edge) {
  if (!edge) return null
  const from = local.nodes.find((n) => n.id === edge.from)
  const to = local.nodes.find((n) => n.id === edge.to)
  if (!from || !to) return null
  return edgeGeometry(from, to, edge.routing || 'curve')
}
function startEdgeLabelEditAt(idx, event, fromLabel = false) {
  const edge = local.edges[idx]
  if (!edge) return
  if (edgeLabelEdit.active) commitEdgeLabelEdit()
  event?.stopPropagation?.()
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return
  const w = toWorld(event.clientX, event.clientY)
  let vx = event.clientX - rect.left
  let vy = event.clientY - rect.top
  if (fromLabel) {
    const geo = edgeMidGeometry(edge)
    if (geo && edge.label) {
      const lx = geo.mx + (Number(edge.labelOffset?.x) || 0)
      const ly = geo.my + (Number(edge.labelOffset?.y) || 0)
      vx = lx * view.zoom + view.x
      vy = ly * view.zoom + view.y
    }
  }
  edgeLabelEdit.active = true
  edgeLabelEdit.edgeIdx = idx
  edgeLabelEdit.x = Math.round(vx)
  edgeLabelEdit.y = Math.round(vy)
  edgeLabelEdit.worldX = w.x
  edgeLabelEdit.worldY = w.y
  edgeLabelDraft.value = edge.label || ''
  selectedEdgeIdx.value = idx
  selectedIds.value = new Set()
  editingNodeId.value = ''
  connectFrom.value = ''
  closeMenus()
  nextTick(() => {
    const el = edgeLabelEditInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function commitEdgeLabelEdit() {
  if (!edgeLabelEdit.active) return
  const idx = edgeLabelEdit.edgeIdx
  const edge = local.edges[idx]
  const text = String(edgeLabelDraft.value || '').trim().slice(0, 60)
  const worldX = edgeLabelEdit.worldX
  const worldY = edgeLabelEdit.worldY
  edgeLabelEdit.active = false
  edgeLabelEdit.edgeIdx = -1
  if (!edge) return
  const prevLabel = String(edge.label || '')
  let changed = text !== prevLabel
  if (text) {
    const geo = edgeMidGeometry(edge)
    if (geo) {
      const ox = Math.round(worldX - geo.mx)
      const oy = Math.round(worldY - geo.my)
      const prev = edge.labelOffset || { x: 0, y: 0 }
      if (Math.abs(ox - prev.x) > 1 || Math.abs(oy - prev.y) > 1) changed = true
      edge.labelOffset = { x: ox, y: oy }
    }
  } else if (edge.labelOffset) {
    delete edge.labelOffset
    changed = true
  }
  edge.label = text
  if (changed) pushHistory()
}
function cancelEdgeLabelEdit() {
  edgeLabelEdit.active = false
  edgeLabelEdit.edgeIdx = -1
  edgeLabelDraft.value = ''
}
function startEdgeLabelDrag(idx, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const edge = local.edges[idx]
  if (!edge) return
  if (edgeLabelEdit.active && edgeLabelEdit.edgeIdx !== idx) commitEdgeLabelEdit()
  event.stopPropagation()
  event.preventDefault()
  selectedEdgeIdx.value = idx
  selectedIds.value = new Set()
  editingNodeId.value = ''
  connectFrom.value = ''
  edgeLabelDrag.active = true
  edgeLabelDrag.edgeIdx = idx
  edgeLabelDrag.startX = event.clientX
  edgeLabelDrag.startY = event.clientY
  edgeLabelDrag.moved = false
  const off = edge.labelOffset || { x: 0, y: 0 }
  edgeLabelDrag.origX = Number(off.x) || 0
  edgeLabelDrag.origY = Number(off.y) || 0
}

/* ---------- 增删改 ---------- */

function ensureKindData(n) {
  const k = shapeKindOf(n)
  if (k === 'table' && !n.table) n.table = defaultTable()
  else if (CHART_KINDS.includes(k) && !n.chart) n.chart = defaultChart(k)
  else if (k === 'gantt' && !n.gantt) n.gantt = defaultGantt()
  else if (isSwimlaneKind(k) && !n.pools) n.pools = defaultPools()
}
function createShapeAtClient(kind, clientX, clientY, { edit = true, offsetX = 0, offsetY = 0 } = {}) {
  const meta = getShapeMeta(kind)
  const w = toWorld(clientX, clientY)
  const x = snap(w.x - meta.w / 2 + offsetX)
  const y = snap(w.y - meta.h / 2 + offsetY)
  const node = createBoardShape(kind, x, y, meta.label || '节点')
  ensureKindData(node)
  local.nodes.push(node)
  selectedIds.value = new Set([node.id])
  selectedEdgeIdx.value = -1
  editingNodeId.value = ''
  connectFrom.value = ''
  pushHistory()
  if (edit && !isCompositeKind(kind)) startEditLabel(node)
  return node
}
function addShape(kind) {
  closeMenus()
  if (kind === 'image') {
    pickImageAtWorld(centerWorld())
    return
  }
  const rect = viewportEl.value?.getBoundingClientRect()
  const step = (addCounter % 6) * 24
  addCounter += 1
  let cx = 0
  let cy = 0
  if (rect) {
    cx = rect.left + rect.width / 2
    cy = rect.top + rect.height / 2
  }
  createShapeAtClient(kind, cx, cy, { edit: !isCompositeKind(kind), offsetX: step, offsetY: step })
}
function insertKind(kind) {
  closeMenus()
  if (kind === 'image') {
    pickImageAtWorld(centerWorld())
    return
  }
  addShape(kind)
}
function createEdge(from, to) {
  if (!from || !to || from === to) return null
  if (!local.nodes.some((n) => n.id === from) || !local.nodes.some((n) => n.id === to)) return null
  const existingIdx = local.edges.findIndex((e) => e.from === from && e.to === to)
  if (existingIdx >= 0) {
    selectEdge(existingIdx)
    return null
  }
  local.edges.push({ from, to, label: '' })
  selectEdge(local.edges.length - 1)
  pushHistory()
  return local.edges.length - 1
}
function deleteSelection() {
  if (selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length) {
    local.edges.splice(selectedEdgeIdx.value, 1)
    selectedEdgeIdx.value = -1
    edgeLabelEdit.active = false
    pushHistory()
    return
  }
  const removable = selectedNodes.value.filter((n) => !n.locked)
  if (!removable.length) return
  const ids = new Set(removable.map((n) => n.id))
  local.nodes = local.nodes.filter((n) => !ids.has(n.id))
  local.edges = local.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to))
  selectedIds.value = new Set([...selectedIds.value].filter((id) => !ids.has(id)))
  editingNodeId.value = ''
  compositeEdit.active = false
  pushHistory()
}
function cloneNodes(ids, offsetX, offsetY) {
  const list = local.nodes.filter((n) => ids.includes(n.id) && !n.locked)
  if (!list.length) return []
  const set = new Set(list.map((n) => n.id))
  const map = new Map()
  const clones = []
  for (const n of list) {
    const copy = JSON.parse(JSON.stringify(n))
    copy.id = newId()
    copy.x = snap(n.x + offsetX)
    copy.y = snap(n.y + offsetY)
    map.set(n.id, copy.id)
    local.nodes.push(copy)
    clones.push(copy.id)
  }
  for (const e of [...local.edges]) {
    if (set.has(e.from) && set.has(e.to)) {
      const copy = JSON.parse(JSON.stringify(e))
      copy.from = map.get(e.from)
      copy.to = map.get(e.to)
      local.edges.push(copy)
    }
  }
  return clones
}
function duplicateSelection() {
  if (selectedEdgeIdx.value >= 0) return
  const ids = writableTargets().map((n) => n.id)
  if (!ids.length) return
  const clones = cloneNodes(ids, 24, 24)
  if (!clones.length) return
  selectedIds.value = new Set(clones)
  editingNodeId.value = ''
  pushHistory()
}
function copySelection() {
  if (selectedEdgeIdx.value >= 0) return
  const ids = [...selectedIds.value]
  if (!ids.length) return
  const set = new Set(ids)
  const nodes = local.nodes.filter((n) => set.has(n.id)).map((n) => JSON.parse(JSON.stringify(n)))
  const edges = local.edges.filter((e) => set.has(e.from) && set.has(e.to)).map((e) => JSON.parse(JSON.stringify(e)))
  if (!nodes.length) return
  clipboard.value = { nodes, edges }
  pasteCount.value = 0
}
function pasteClipboard(worldAnchor = null) {
  const cb = clipboard.value
  if (!cb || !cb.nodes?.length) return
  pasteCount.value += 1
  let offX = 24 * pasteCount.value
  let offY = 24 * pasteCount.value
  if (worldAnchor) {
    const minX = Math.min(...cb.nodes.map((n) => Number(n.x) || 0))
    const minY = Math.min(...cb.nodes.map((n) => Number(n.y) || 0))
    offX = worldAnchor.x - minX
    offY = worldAnchor.y - minY
  }
  const map = new Map()
  const clones = []
  for (const n of cb.nodes) {
    const copy = JSON.parse(JSON.stringify(n))
    copy.id = newId()
    delete copy.locked
    copy.x = snap((Number(n.x) || 0) + offX)
    copy.y = snap((Number(n.y) || 0) + offY)
    map.set(n.id, copy.id)
    local.nodes.push(copy)
    clones.push(copy.id)
  }
  for (const e of cb.edges || []) {
    const copy = JSON.parse(JSON.stringify(e))
    copy.from = map.get(e.from)
    copy.to = map.get(e.to)
    if (!copy.from || !copy.to) continue
    local.edges.push(copy)
  }
  selectedIds.value = new Set(clones)
  selectedEdgeIdx.value = -1
  editingNodeId.value = ''
  pushHistory()
}
function onNodeLabelInput(event) {
  const targets = writableTargets()
  if (!targets.length) return
  for (const n of targets) n.label = event.target.value
}
function onShapeKindChangeNext(n) {}
function chooseShape(kind) {
  const targets = writableTargets()
  if (!targets.length) { openDropdown.value = ''; return }
  for (const n of targets) {
    if (shapeKindOf(n) === kind) continue
    n.kind = kind
    ensureKindData(n)
  }
  openDropdown.value = ''
  pushHistory()
}
function chooseFontSize(size) {
  const targets = writableTargets()
  if (!targets.length) { openDropdown.value = ''; return }
  const val = Number(size) || 14
  for (const n of targets) n.fontSize = val
  openDropdown.value = ''
  pushHistory()
}
function chooseFontFamily(id) {
  const targets = writableTargets()
  if (!targets.length) { openDropdown.value = ''; return }
  for (const n of targets) {
    if (id) n.fontFamily = id
    else delete n.fontFamily
  }
  openDropdown.value = ''
  pushHistory()
}
function applyNodePreset(preset) {
  const targets = writableTargets()
  if (!targets.length) return
  for (const n of targets) {
    n.fill = preset.fill
    n.stroke = preset.stroke
    n.textColor = preset.textColor
  }
  pushHistory()
}
function onNodeColorInput(field, event) {
  const targets = writableTargets()
  for (const n of targets) n[field] = event.target.value
}
function onNodeNumberInput(field, event) {
  const targets = writableTargets()
  const val = Number(event.target.value)
  if (!Number.isFinite(val)) return
  for (const n of targets) n[field] = val
}
function onToolbarColorInput(field, event) {
  const targets = writableTargets()
  for (const n of targets) n[field] = event.target.value
}
function onToolbarNumberInput(field, event) {
  const targets = writableTargets()
  const val = Number(event.target.value)
  if (!Number.isFinite(val)) return
  for (const n of targets) n[field] = val
}
function toggleNodeFlag(field) {
  const targets = writableTargets()
  if (!targets.length) return
  const allOn = targets.every((n) => n[field] === true)
  for (const n of targets) n[field] = !allOn
  pushHistory()
}
function setTextAlign(align) {
  const targets = writableTargets()
  if (!targets.length) return
  for (const n of targets) n.textAlign = align
  pushHistory()
}
function toggleTextDir() {
  const targets = writableTargets()
  if (!targets.length) return
  const cur = targets.every((n) => n.textDir === 'vertical')
  for (const n of targets) n.textDir = cur ? 'horizontal' : 'vertical'
  pushHistory()
}
function onEdgeLabelInput(event) {
  if (!selectedEdge.value) return
  const value = event.target.value.slice(0, 60)
  selectedEdge.value.label = value
  if (!value && selectedEdge.value.labelOffset) delete selectedEdge.value.labelOffset
}
function onEdgeRoutingChange(event) {
  if (!selectedEdge.value) return
  selectedEdge.value.routing = event.target.value
  pushHistory()
}
function onEdgeColorInput(event) {
  const edges = targetEdges()
  for (const e of edges) e.color = event.target.value
}
function onToolbarEdgeColorInput(event) {
  const edges = targetEdges()
  for (const e of edges) e.color = event.target.value
}
function applyEdgeLineStyle(id) {
  const edges = targetEdges()
  openDropdown.value = ''
  if (!edges.length) return
  for (const e of edges) {
    e.lineStyle = id
    if (['dashed', 'dotted', 'dashdot', 'hand-dashed'].includes(id)) e.dashed = true
    else delete e.dashed
  }
  pushHistory()
}
function onEdgeFlagChange(field, value) {
  if (!selectedEdge.value) return
  if (field === 'arrowEnd') {
    if (value) delete selectedEdge.value.arrowEnd
    else selectedEdge.value.arrowEnd = false
  } else if (field === 'arrowStart') {
    if (value) selectedEdge.value.arrowStart = true
    else delete selectedEdge.value.arrowStart
  } else {
    if (value) selectedEdge.value[field] = true
    else delete selectedEdge.value[field]
  }
  pushHistory()
}

/* ---------- 图层 / 锁定 ---------- */

function arrangeSelection(mode) {
  const targets = writableTargets()
  if (!targets.length) return
  const ids = new Set(targets.map((n) => n.id))
  if (mode === 'front') {
    const sel = local.nodes.filter((n) => ids.has(n.id))
    local.nodes = local.nodes.filter((n) => !ids.has(n.id)).concat(sel)
  } else if (mode === 'back') {
    const sel = local.nodes.filter((n) => ids.has(n.id))
    local.nodes = sel.concat(local.nodes.filter((n) => !ids.has(n.id)))
  } else if (mode === 'forward') {
    const arr = [...local.nodes]
    for (let i = arr.length - 2; i >= 0; i--) {
      if (ids.has(arr[i].id) && !ids.has(arr[i + 1].id)) {
        const tmp = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = tmp
      }
    }
    local.nodes = arr
  } else if (mode === 'backward') {
    const arr = [...local.nodes]
    for (let i = 1; i < arr.length; i++) {
      if (ids.has(arr[i].id) && !ids.has(arr[i - 1].id)) {
        const tmp = arr[i]; arr[i] = arr[i - 1]; arr[i - 1] = tmp
      }
    }
    local.nodes = arr
  }
  pushHistory()
}
function toggleLockSelection(force) {
  const targets = selectedNodes.value
  if (!targets.length) return
  const next = typeof force === 'boolean' ? force : !targets.every((n) => n.locked === true)
  for (const n of targets) {
    if (next) n.locked = true
    else delete n.locked
  }
  if (next) {
    editingNodeId.value = ''
    compositeEdit.active = false
  }
  pushHistory()
}

/* ---------- 右键菜单 ---------- */

function openContextMenu(nodeId, clientX, clientY) {
  if (nodeId) {
    const n = local.nodes.find((x) => x.id === nodeId)
    if (n && !selectedIds.value.has(nodeId)) {
      selectedIds.value = new Set([nodeId])
      selectedEdgeIdx.value = -1
    } else if (n) {
      selectedEdgeIdx.value = -1
    }
  }
  closeMenus()
  const w = toWorld(clientX, clientY)
  const mw = 190
  const mh = 300
  contextMenu.visible = true
  contextMenu.x = Math.min(clientX, Math.max(8, (window.innerWidth || 1200) - mw - 8))
  contextMenu.y = Math.min(clientY, Math.max(8, (window.innerHeight || 800) - mh - 8))
  contextMenu.nodeId = nodeId || ''
  contextMenu.worldX = w.x
  contextMenu.worldY = w.y
}
function onNodeContextMenu(event, n) {
  event.preventDefault()
  event.stopPropagation()
  if (Date.now() < suppressCtxUntil) return
  if (panning.active) return
  if (Date.now() - lastPanMovedAt < 350) return
  openContextMenu(n.id, event.clientX, event.clientY)
}
function onViewportContextMenu(event) {
  event.preventDefault()
  if (Date.now() < suppressCtxUntil) return
  if (panning.active) return
  if (Date.now() - lastPanMovedAt < 350) return
  openContextMenu('', event.clientX, event.clientY)
}
function contextAction(action) {
  const anchor = { x: contextMenu.worldX, y: contextMenu.worldY }
  contextMenu.visible = false
  if (action === 'copy') copySelection()
  else if (action === 'paste') pasteClipboard(anchor)
  else if (action === 'delete') deleteSelection()
  else if (action === 'lock') toggleLockSelection()
  else if (action === 'select-all') {
    selectedIds.value = new Set(local.nodes.map((n) => n.id))
    selectedEdgeIdx.value = -1
  } else if (['front', 'back', 'forward', 'backward'].includes(action)) arrangeSelection(action)
}

/* ---------- 四边 + 号 ---------- */

function onSidePlusClick(n, side, event) {
  closeMenus()
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  let px = Number(event?.clientX) || 0
  let py = Number(event?.clientY) || 0
  if (rect && rect.width > 0 && (!px || !py)) {
    px = rect.left + rect.width
    py = rect.top
  }
  const w = 300
  const h = 380
  sidePicker.active = true
  sidePicker.nodeId = n.id
  sidePicker.side = side
  sidePicker.x = Math.min(Math.max(8, px), Math.max(8, (window.innerWidth || 1200) - w - 8))
  sidePicker.y = Math.min(Math.max(8, py), Math.max(8, (window.innerHeight || 800) - h - 8))
}
function sidePosition(source, side, w, h, gap = 64) {
  if (side === 'right') return { x: source.x + source.w + gap, y: source.y + source.h / 2 - h / 2 }
  if (side === 'left') return { x: source.x - gap - w, y: source.y + source.h / 2 - h / 2 }
  if (side === 'bottom') return { x: source.x + source.w / 2 - w / 2, y: source.y + source.h + gap }
  return { x: source.x + source.w / 2 - w / 2, y: source.y - gap - h }
}
function copyNodeContentForClone(src, dest) {
  dest.label = src.label
  dest.w = src.w
  dest.h = src.h
  for (const k of ['fill', 'stroke', 'textColor', 'textBg', 'fontSize', 'fontFamily', 'bold', 'italic', 'underline', 'textAlign', 'textDir', 'lineHeight', 'letterSpacing', 'lineStyle', 'image', 'table', 'chart', 'gantt', 'pools']) {
    if (src[k] !== undefined) dest[k] = JSON.parse(JSON.stringify(src[k]))
  }
}
function createFromSide(sourceId, side, kind = '') {
  const src = local.nodes.find((n) => n.id === sourceId)
  if (!src) return null
  const useKind = kind || src.kind
  if (useKind === 'image' && kind === 'image') return null
  const meta = getShapeMeta(useKind)
  const node = createBoardShape(useKind, 0, 0, meta.label || '节点')
  if (useKind === shapeKindOf(src)) copyNodeContentForClone(src, node)
  ensureKindData(node)
  const pos = sidePosition(src, side, node.w, node.h)
  node.x = snap(pos.x)
  node.y = snap(pos.y)
  local.nodes.push(node)
  const from = (side === 'left' || side === 'top') ? node.id : src.id
  const to = (side === 'left' || side === 'top') ? src.id : node.id
  local.edges.push({ from, to, label: '' })
  selectedIds.value = new Set([node.id])
  selectedEdgeIdx.value = -1
  pushHistory()
  return node
}
function chooseSideShape(kind) {
  const p = sidePicker
  sidePicker.active = false
  if (!p.nodeId) return
  if (kind === 'image') {
    const src = local.nodes.find((n) => n.id === p.nodeId)
    if (!src) return
    const pos = sidePosition(src, p.side, 240, 160)
    pendingSideImage = { sourceId: src.id, side: p.side, x: pos.x + 120, y: pos.y + 80 }
    pendingImagePos = { x: pos.x + 120, y: pos.y + 80 }
    nextTick(() => imageInputEl.value?.click())
    return
  }
  createFromSide(p.nodeId, p.side, kind)
}

/* ---------- 复合图形编辑 ---------- */

function openCompositeEditor(n) {
  if (!n || n.locked) return
  if (!isCompositeKind(n.kind) || n.kind === 'image') return
  closeMenus()
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  compositeEdit.active = true
  compositeEdit.nodeId = n.id
  compositeEdit.kind = n.kind
}
function tableAddRow(n) {
  const t = normalizeTable(n.table)
  if (t.rows >= 20) return
  t.rows += 1
  t.cells.push(Array.from({ length: t.cols }, () => ''))
  n.table = t
  pushHistory()
}
function tableDelRow(n) {
  const t = normalizeTable(n.table)
  if (t.rows <= 1) return
  t.rows -= 1
  t.cells.pop()
  n.table = t
  pushHistory()
}
function tableAddCol(n) {
  const t = normalizeTable(n.table)
  if (t.cols >= 12) return
  t.cols += 1
  for (const row of t.cells) row.push('')
  n.table = t
  pushHistory()
}
function tableDelCol(n) {
  const t = normalizeTable(n.table)
  if (t.cols <= 1) return
  t.cols -= 1
  for (const row of t.cells) row.pop()
  n.table = t
  pushHistory()
}
function updateTableCell(n, r, c, val) {
  if (!n.table?.cells?.[r]) return
  n.table.cells[r][c] = String(val).slice(0, 200)
}
function ensureChart(n) {
  if (!n.chart || !Array.isArray(n.chart.items)) n.chart = normalizeChart(n.chart, shapeKindOf(n))
  return n.chart
}
function updateChartTitle(n, val) {
  ensureChart(n).title = String(val).slice(0, 60)
}
function updateChartItem(n, i, field, val) {
  const chart = ensureChart(n)
  if (!chart.items[i]) return
  if (field === 'label') chart.items[i].label = String(val).slice(0, 40)
  else chart.items[i][field] = Number.isFinite(Number(val)) ? Number(val) : 0
}
function chartAddItem(n) {
  const chart = ensureChart(n)
  if (chart.items.length >= 16) return
  chart.items.push({ label: `项目 ${chart.items.length + 1}`, value: 50, value2: 40 })
  pushHistory()
}
function chartDelItem(n, i) {
  const chart = ensureChart(n)
  if (chart.items.length <= 1) return
  chart.items.splice(i, 1)
  pushHistory()
}
function ensureGantt(n) {
  if (!n.gantt || !Array.isArray(n.gantt.tasks)) n.gantt = normalizeGantt(n.gantt)
  return n.gantt
}
function updateGanttTitle(n, val) {
  ensureGantt(n).title = String(val).slice(0, 60)
}
function updateGanttTask(n, i, field, val) {
  const gantt = ensureGantt(n)
  const t = gantt.tasks[i]
  if (!t) return
  if (field === 'name') t.name = String(val).slice(0, 60)
  else if (field === 'color') t.color = val
  else t[field] = Math.max(0, Number(val) || 0)
}
function ganttAddTask(n) {
  const gantt = ensureGantt(n)
  if (gantt.tasks.length >= 20) return
  const last = gantt.tasks[gantt.tasks.length - 1]
  gantt.tasks.push({
    id: `g${Date.now().toString(36)}`,
    name: `任务 ${gantt.tasks.length + 1}`,
    start: last ? Math.min(48, last.start + last.duration) : 0,
    duration: 4,
    progress: 0,
    color: ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'][gantt.tasks.length % 6],
  })
  pushHistory()
}
function ganttDelTask(n, i) {
  const gantt = ensureGantt(n)
  if (gantt.tasks.length <= 1) return
  gantt.tasks.splice(i, 1)
  pushHistory()
}
function ensurePools(n) {
  if (!Array.isArray(n.pools) || !n.pools.length) n.pools = defaultPools()
  return n.pools
}
function updatePool(n, i, field, val) {
  const pools = ensurePools(n)
  if (!pools[i]) return
  if (field === 'name') pools[i].name = String(val).slice(0, 40)
  else pools[i].color = val
}
function poolAdd(n) {
  const pools = ensurePools(n)
  if (pools.length >= 8) return
  pools.push({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: `泳池 ${pools.length + 1}`, color: ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'][pools.length % 6] })
  pushHistory()
}
function poolDel(n, i) {
  const pools = ensurePools(n)
  if (pools.length <= 1) return
  pools.splice(i, 1)
  pushHistory()
}

/* ---------- 图片插入 / 粘贴 ---------- */

function pickImageAtWorld(worldPos) {
  pendingImagePos = worldPos ? { x: worldPos.x, y: worldPos.y } : centerWorld()
  pendingSideImage = null
  nextTick(() => imageInputEl.value?.click())
}
function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read failed'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('invalid image'))
      img.onload = () => {
        let w = img.naturalWidth || img.width || 240
        let h = img.naturalHeight || img.height || 160
        let src = String(reader.result || '')
        try {
          if (Math.max(w, h) > 1600) {
            const scale = 1600 / Math.max(w, h)
            const c = document.createElement('canvas')
            c.width = Math.max(1, Math.round(w * scale))
            c.height = Math.max(1, Math.round(h * scale))
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
            src = c.toDataURL('image/png')
            w = c.width
            h = c.height
          }
        } catch (_) {}
        resolve({ src, w, h })
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}
async function insertImageFile(file) {
  if (!file || !/^image\//i.test(file.type || '')) return
  let info
  try {
    info = await readImageFile(file)
  } catch (err) {
    console.warn('[BoardEditor] 读取图片失败:', err)
    return
  }
  let w = Math.min(320, Math.max(120, info.w || 240))
  let h = Math.round(w * ((info.h || 160) / (info.w || 240)))
  if (h > 360) {
    h = 360
    w = Math.round(h * ((info.w || 240) / (info.h || 160)))
  }
  const node = createBoardShape('image', 0, 0, '图片')
  node.w = w
  node.h = h
  node.image = info.src
  const sideInfo = pendingSideImage
  pendingSideImage = null
  if (sideInfo) {
    const src = local.nodes.find((n) => n.id === sideInfo.sourceId)
    if (src) {
      const pos = sidePosition(src, sideInfo.side, w, h)
      node.x = snap(pos.x)
      node.y = snap(pos.y)
      local.nodes.push(node)
      const from = (sideInfo.side === 'left' || sideInfo.side === 'top') ? node.id : src.id
      const to = (sideInfo.side === 'left' || sideInfo.side === 'top') ? src.id : node.id
      local.edges.push({ from, to, label: '' })
    }
  }
  if (!node.x && !node.y) {
    const pos = pendingImagePos || centerWorld()
    node.x = snap(pos.x - w / 2)
    node.y = snap(pos.y - h / 2)
  }
  local.nodes.push(node)
  pendingImagePos = null
  selectedIds.value = new Set([node.id])
  selectedEdgeIdx.value = -1
  compositeEdit.active = false
  pushHistory()
}
function onImageInputChange(event) {
  const file = event.target?.files?.[0]
  if (file) insertImageFile(file)
  if (event.target) event.target.value = ''
}
function onWindowPaste(event) {
  if (!props.open) return
  if (isEditableTarget(event.target)) return
  const items = event.clipboardData?.items || []
  for (const it of items) {
    if (it.kind === 'file' && String(it.type || '').startsWith('image/')) {
      const file = it.getAsFile()
      if (file) {
        event.preventDefault()
        const pos = pointerClient.seen && pointerWorld.x ? { x: pointerWorld.x, y: pointerWorld.y } : centerWorld()
        pendingImagePos = pos
        pendingSideImage = null
        insertImageFile(file)
        break
      }
    }
  }
}

/* ---------- 键盘 / 全局事件 ---------- */

function isEditableTarget(target) {
  if (!target) return false
  const tag = String(target.tagName || '').toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true
}
function onWindowKeydown(event) {
  if (!props.open) return
  const editable = isEditableTarget(event.target)
  if (event.key === 'Escape') {
    if (editable) return
    if (openDropdown.value) { openDropdown.value = ''; event.preventDefault(); return }
    if (openMenu.value) { openMenu.value = ''; event.preventDefault(); return }
    if (templatePending.value) { templatePending.value = ''; event.preventDefault(); return }
    if (contextMenu.visible) { contextMenu.visible = false; event.preventDefault(); return }
    if (sidePicker.active) { sidePicker.active = false; event.preventDefault(); return }
    if (compositeEdit.active) { compositeEdit.active = false; event.preventDefault(); return }
    if (edgeLabelEdit.active) { cancelEdgeLabelEdit(); event.preventDefault(); return }
    if (connecting.active || reconnect.active) {
      connecting.active = false
      reconnect.active = false
      connectTargetId.value = ''
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (marquee.active) { marquee.active = false; marquee.moved = false; event.preventDefault(); return }
    if (editingNodeId.value) { cancelLabelEdit(); event.preventDefault(); return }
    if (connectFrom.value) { connectFrom.value = ''; event.preventDefault(); return }
    if (fullscreen.value) { toggleFullscreen(); event.preventDefault(); return }
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  if (editable) return
  const mod = event.ctrlKey || event.metaKey
  const key = String(event.key || '').toLowerCase()
  if (mod && key === 'c') {
    copySelection()
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (mod && key === 'v') {
    if (clipboard.value?.nodes?.length) {
      pasteClipboard()
      event.preventDefault()
      event.stopPropagation()
    }
    return
  }
  if (mod && key === 'a') {
    selectedIds.value = new Set(local.nodes.map((n) => n.id))
    selectedEdgeIdx.value = -1
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (mod && key === 'z') {
    event.preventDefault()
    event.stopPropagation()
    if (event.shiftKey) redo()
    else undo()
    return
  }
  if (mod && key === 'y') {
    event.preventDefault()
    event.stopPropagation()
    redo()
    return
  }
  if (mod && key === 'd') {
    event.preventDefault()
    event.stopPropagation()
    duplicateSelection()
    return
  }
  if (mod && key === 's') {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault()
    event.stopPropagation()
    deleteSelection()
    return
  }
  if (event.key.startsWith('Arrow') && writableTargets().length) {
    event.preventDefault()
    const step = event.shiftKey ? 10 : 1
    for (const n of writableTargets()) {
      if (event.key === 'ArrowLeft') n.x -= step
      else if (event.key === 'ArrowRight') n.x += step
      else if (event.key === 'ArrowUp') n.y -= step
      else if (event.key === 'ArrowDown') n.y += step
    }
    pushHistory()
  }
}
function onDocPointerDownCapture(event) {
  if (!props.open) return
  const t = event.target
  if (openDropdown.value && !t?.closest?.('[data-board-dropdown]')) openDropdown.value = ''
  if (openMenu.value && !t?.closest?.('[data-board-menu-wrap]')) openMenu.value = ''
  if (contextMenu.visible && !t?.closest?.('[data-board-context-menu]')) contextMenu.visible = false
  if (compositeEdit.active && !t?.closest?.('[data-board-composite-editor]') && !t?.closest?.('[data-board-open-composite-editor]')) compositeEdit.active = false
  if (sidePicker.active && !t?.closest?.('[data-board-side-picker]') && !t?.closest?.('[data-board-add-side]')) {
    const p = { ...sidePicker }
    sidePicker.active = false
    createFromSide(p.nodeId, p.side, '')
  }
}

/* ---------- 导出 / 应用 ---------- */

function fileBaseName() {
  const first = local.nodes.find((n) => String(n.label || '').trim())?.label || '画板'
  return String(first).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || '画板'
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
async function exportPng() {
  if (!local.nodes.length) return
  try {
    const blob = await boardToPngBlob(local, 2)
    downloadBlob(blob, `${fileBaseName()}.png`)
  } catch (err) {
    console.warn('[BoardEditor] 导出 PNG 失败:', err)
  }
}
function exportSvg() {
  if (!local.nodes.length) return
  try {
    const svg = boardToSvgText(local)
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${fileBaseName()}.svg`)
  } catch (err) {
    console.warn('[BoardEditor] 导出 SVG 失败:', err)
  }
}
function exportJson() {
  if (!local.nodes.length) return
  const json = serializeBoard(local)
  if (!json) return
  downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), `${fileBaseName()}.board.json`)
}
function apply() {
  if (!local.nodes.length) {
    emit('close')
    return
  }
  emit('apply', JSON.parse(JSON.stringify(local)))
}

/* ---------- 生命周期 ---------- */

function attachWheel() {
  nextTick(() => { viewportEl.value?.addEventListener('wheel', onWheel, { passive: false }) })
}
function detachWheel() {
  viewportEl.value?.removeEventListener('wheel', onWheel)
}
watch(
  () => props.open,
  (isOpen) => { if (isOpen) attachWheel(); else detachWheel() },
)

onMounted(() => {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerUp)
  window.addEventListener('keydown', onWindowKeydown)
  window.addEventListener('paste', onWindowPaste)
  window.addEventListener('pointerdown', onDocPointerDownCapture, true)
  window.addEventListener('fullscreenchange', onFullscreenChange)
  if (props.open) attachWheel()
})
onUnmounted(() => {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  window.removeEventListener('keydown', onWindowKeydown)
  window.removeEventListener('paste', onWindowPaste)
  window.removeEventListener('pointerdown', onDocPointerDownCapture, true)
  window.removeEventListener('fullscreenchange', onFullscreenChange)
  detachWheel()
  if (document.fullscreenElement === shellEl.value && document.exitFullscreen) {
    try { document.exitFullscreen()?.catch?.(() => {}) } catch (_) {}
  }
})
</script>

<style scoped>
.board-tool-btn {
  @apply inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-surface-200 bg-white text-xs text-gray-700 hover:bg-surface-50 hover:border-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white whitespace-nowrap;
}
.board-tool-primary {
  @apply bg-primary-600 border-primary-600 text-white hover:bg-primary-700 hover:border-primary-700;
}
.board-tool-danger {
  @apply text-red-500 hover:bg-red-50 hover:border-red-200;
}
.board-tool-sep {
  @apply inline-block w-px h-5 bg-surface-200;
}
.board-fmt-btn {
  @apply inline-flex items-center justify-center h-6 min-w-[24px] px-1 rounded-md border border-surface-200 bg-white text-xs text-gray-600 hover:bg-surface-100 hover:text-primary-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed;
}
.board-fmt-btn.is-active {
  @apply bg-primary-50 border-primary-500 text-primary-700;
}
.board-fmt-trigger {
  @apply inline-flex items-center justify-between h-6 px-1.5 rounded-md border border-surface-200 bg-white text-[11px] text-gray-700 hover:border-primary-500 disabled:opacity-40 disabled:cursor-not-allowed;
}
.board-fmt-number {
  @apply h-6 px-1 rounded-md border border-surface-200 bg-white text-[11px] text-gray-700 outline-none focus:border-primary-500;
}
.board-mini-color {
  @apply w-6 h-5 rounded border border-surface-200 bg-white p-0.5 cursor-pointer disabled:opacity-40;
}
.board-mini-btn {
  @apply inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-surface-200 bg-white text-[10px] text-gray-600 hover:bg-surface-100 hover:text-primary-600 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap;
}
.board-dropdown-menu {
  @apply absolute top-full mt-1 z-50 rounded-xl border border-surface-200 bg-white shadow-2xl py-1;
}
.board-dropdown-item {
  @apply w-full text-left flex items-center px-2.5 py-1.5 text-xs text-gray-700 hover:bg-primary-50 hover:text-primary-700;
}
.board-dropdown-item.is-active {
  @apply bg-primary-50 text-primary-700 font-medium;
}
.board-dropdown-title {
  @apply px-2.5 pt-1.5 pb-0.5 text-[10px] font-semibold text-gray-400;
}
.board-shape-icon-btn {
  @apply relative flex items-center justify-center h-11 rounded-lg border border-transparent bg-white/80 text-gray-600 transition-all hover:border-primary-500 hover:bg-primary-50 hover:shadow-sm;
  cursor: default;
  touch-action: none;
}
.board-shape-icon-btn:active {
  cursor: grabbing;
}
.board-field-label {
  @apply block text-[10px] font-medium text-gray-500 mb-1;
}
.board-field-input {
  @apply w-full px-2 py-1.5 rounded-lg border border-surface-200 bg-white text-xs text-gray-800 outline-none focus:border-primary-500;
}
.board-field-select {
  @apply w-full h-8 px-1.5 rounded-lg border border-surface-200 bg-white text-xs text-gray-800 outline-none focus:border-primary-500;
}
.board-color-input {
  @apply w-full h-7 rounded-md border border-surface-200 bg-white p-0.5 cursor-pointer disabled:opacity-40;
}
.board-swatch {
  @apply relative flex items-center justify-center h-6 rounded-md border-2 shadow-sm transition-transform hover:scale-110 disabled:opacity-40;
}
.board-zoom-btn {
  @apply inline-flex items-center justify-center w-7 h-7 rounded-lg text-gray-600 hover:bg-surface-100 hover:text-primary-600 text-sm leading-none transition-colors;
}
.board-zoom-value {
  @apply inline-flex items-center justify-center h-7 px-1.5 rounded-lg text-[11px] font-medium text-gray-700 tabular-nums hover:bg-surface-100 min-w-[44px];
}
.board-kbd {
  @apply inline-block px-1 rounded border border-surface-200 bg-white text-[10px] text-gray-500;
}
.board-shell-fullscreen {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  border-radius: 0 !important;
}

.board-world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform-origin: 0 0;
  will-change: transform;
}
.board-cross-lines {
  position: absolute;
  left: -2000px;
  top: -2000px;
  width: 8000px;
  height: 6000px;
  pointer-events: none;
  z-index: 0;
  background-image:
    repeating-linear-gradient(to right, rgba(148, 163, 184, 0.22) 0 1px, transparent 1px 100px),
    repeating-linear-gradient(to bottom, rgba(148, 163, 184, 0.22) 0 1px, transparent 1px 100px);
}
.board-watermark {
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  overflow: hidden;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  align-items: center;
  justify-items: center;
  gap: 56px 24px;
  transform: rotate(-20deg) scale(1.25);
  opacity: 0.07;
  font-size: 28px;
  font-weight: 700;
  color: #0f172a;
  user-select: none;
  white-space: nowrap;
}
.board-edges {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 1;
}
.board-edges .edge-hit {
  stroke: transparent;
  stroke-width: 14;
  fill: none;
  pointer-events: stroke;
  cursor: pointer;
}
.board-edges .board-edge-label-g {
  pointer-events: all;
  cursor: move;
}
.board-edges .edge-endpoint {
  fill: #ffffff;
  stroke: #2563eb;
  stroke-width: 2;
  pointer-events: all;
  cursor: crosshair;
}

.board-node-el {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  cursor: move;
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
  transform-origin: center center;
}
.board-node-el.is-selected {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
  border-radius: 6px;
  z-index: 4;
}
.board-node-el.is-locked {
  cursor: default;
}
.board-node-el.is-connect-source {
  outline: 2px dashed #2563eb;
  outline-offset: 3px;
  border-radius: 6px;
}
.board-node-el.is-connect-target {
  outline: 2px solid #10b981;
  outline-offset: 3px;
  border-radius: 6px;
}
.board-node-el.is-auto-connect-target {
  outline: 2px dashed #f59e0b;
  outline-offset: 3px;
  border-radius: 6px;
  box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.16);
}
.board-node-el .node-box {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border-width: 1.5px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.board-node-el.is-dashed .node-box {
  border-style: dashed !important;
}
.board-node-el.is-text-shape .node-box {
  display: none;
}
.node-shape-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px rgba(15, 23, 42, 0.08));
}
.node-composite-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px rgba(15, 23, 42, 0.08));
}
.node-label {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: flex;
  box-sizing: border-box;
  overflow: hidden;
  pointer-events: none;
}
.node-label-text {
  display: inline-block;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: inherit;
  border-radius: 3px;
  padding: 1px 2px;
}
.board-node-el.is-text-shape .node-label {
  align-items: flex-start;
}
.node-label-editor {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 6;
  box-sizing: border-box;
  border: 1px dashed #2563eb;
  border-radius: 4px;
  background: transparent;
  padding: 3px 6px;
  text-align: center;
  outline: none;
  resize: none;
  overflow: hidden;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
  color: inherit;
}
.node-lock-badge {
  position: absolute;
  right: -8px;
  top: -10px;
  z-index: 12;
  font-size: 12px;
  line-height: 1;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.2));
}
.resize-handle {
  position: absolute;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  border: 1.5px solid #2563eb;
  background: #ffffff;
  z-index: 7;
  pointer-events: all;
}
.rh-nw { left: -5px; top: -5px; cursor: nwse-resize; }
.rh-n { left: 50%; top: -5px; margin-left: -4.5px; cursor: ns-resize; }
.rh-ne { right: -5px; top: -5px; cursor: nesw-resize; }
.rh-e { right: -5px; top: 50%; margin-top: -4.5px; cursor: ew-resize; }
.rh-se { right: -5px; bottom: -5px; cursor: nwse-resize; }
.rh-s { left: 50%; bottom: -5px; margin-left: -4.5px; cursor: ns-resize; }
.rh-sw { left: -5px; bottom: -5px; cursor: nesw-resize; }
.rh-w { left: -5px; top: 50%; margin-top: -4.5px; cursor: ew-resize; }

.rotate-handle {
  position: absolute;
  right: -30px;
  top: -32px;
  z-index: 9;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1.5px solid #2563eb;
  background: #ffffff;
  color: #2563eb;
  font-size: 14px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16);
  padding: 0;
}
.rotate-handle:active { cursor: grabbing; }

.add-side-btn {
  position: absolute;
  z-index: 10;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid #93c5fd;
  background: #eff6ff;
  color: #2563eb;
  font-size: 14px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  box-shadow: 0 1px 4px rgba(37, 99, 235, 0.2);
  transition: transform 0.12s ease, background-color 0.12s ease;
}
.add-side-btn:hover {
  background: #dbeafe;
  transform: scale(1.15);
}
.add-top { top: -32px; left: 50%; margin-left: -10px; }
.add-right { right: -32px; top: 50%; margin-top: -10px; }
.add-bottom { bottom: -32px; left: 50%; margin-left: -10px; }
.add-left { left: -32px; top: 50%; margin-top: -10px; }

.connect-anchor {
  position: absolute;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #ffffff;
  border: 1.5px solid #2563eb;
  z-index: 8;
  pointer-events: all;
  opacity: 0.9;
  transition: transform 0.12s ease, background-color 0.12s ease;
}
.connect-anchor:hover {
  transform: scale(1.25);
  background: #2563eb;
}
.ca-top { left: 50%; top: -6px; margin-left: -5.5px; cursor: crosshair; }
.ca-right { right: -6px; top: 50%; margin-top: -5.5px; cursor: crosshair; }
.ca-bottom { left: 50%; bottom: -6px; margin-left: -5.5px; cursor: crosshair; }
.ca-left { left: -6px; top: 50%; margin-top: -5.5px; cursor: crosshair; }

.board-edge-label-editor {
  position: absolute;
  z-index: 20;
  transform: translate(-50%, -50%);
  width: 132px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1.5px solid #2563eb;
  background: #ffffff;
  font-size: 11px;
  color: #1e293b;
  outline: none;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16), 0 4px 12px rgba(15, 23, 42, 0.12);
}
.board-marquee {
  position: absolute;
  z-index: 15;
  border: 1px solid #3b82f6;
  background: rgba(59, 130, 246, 0.1);
  border-radius: 2px;
  pointer-events: none;
}

.board-composite-editor {
  position: absolute;
  z-index: 28;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22);
  max-height: 70%;
  overflow: hidden;
  cursor: default;
}

.board-side-picker {
  position: fixed;
  z-index: 200;
  width: 300px;
  max-height: 380px;
  overflow-y: auto;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.24);
  padding: 6px;
}
.board-side-default {
  @apply mb-1 px-2 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-medium hover:bg-primary-50;
}
.board-side-item {
  @apply flex items-center justify-center h-8 rounded-md border border-transparent hover:border-primary-500 hover:bg-primary-50;
  cursor: pointer;
}

.board-context-menu {
  position: fixed;
  z-index: 220;
  width: 184px;
  padding: 4px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.24);
}
.board-ctx-item {
  @apply w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-gray-700 hover:bg-primary-50 hover:text-primary-700 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent;
}
.board-ctx-danger {
  @apply text-red-500 hover:bg-red-50 hover:text-red-600;
}
.board-ctx-key {
  @apply text-[10px] text-gray-300;
}
.board-ctx-sep {
  @apply my-1 h-px bg-surface-100;
}

.board-fade-enter-active,
.board-fade-leave-active {
  transition: opacity 0.18s ease;
}
.board-fade-enter-from,
.board-fade-leave-to {
  opacity: 0;
}
</style>
