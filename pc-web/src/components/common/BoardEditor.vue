<template>
  <Teleport to="body">
    <Transition name="board-fade">
      <div
        v-if="open"
        class="fixed inset-0 z-[95] flex items-center justify-center bg-black/60"
        :class="fullscreen ? 'p-0' : 'p-0 sm:p-4'"
        data-board-editor
        :data-board-fullscreen-state="fullscreen ? 'on' : 'off'"
        @click.self="onOverlayClick"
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
                <div v-if="openMenu === 'template'" class="board-dropdown-menu left-0 right-auto w-72 max-h-[70vh] overflow-y-auto p-1.5" data-board-template-menu @click.stop @pointerleave="hideTemplatePreview">
                  <div class="px-2 py-1.5 text-[11px] font-semibold text-gray-500">内置模板</div>
                  <button
                    v-for="tpl in BOARD_TEMPLATES"
                    :key="tpl.id"
                    type="button"
                    class="w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-primary-50 transition-colors"
                    :data-board-template="tpl.id"
                    @pointerenter="showTemplatePreview(tpl, $event)"
                    @pointerleave="hideTemplatePreview"
                    @pointerdown="onTemplatePointerDown(tpl, $event)"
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
                    <label v-if="local.settings.watermark.enabled" class="flex items-center justify-between gap-2 text-[11px] text-gray-600">
                      <span>密度</span>
                      <input
                        v-model.number="local.settings.watermark.density"
                        type="range" min="1" max="6" step="1"
                        class="w-28 accent-primary-600"
                        data-board-setting-watermark-density
                      />
                    </label>
                    <label v-if="local.settings.watermark.enabled" class="flex items-center justify-between gap-2 text-[11px] text-gray-600">
                      <span>颜色深度</span>
                      <input
                        v-model.number="local.settings.watermark.depth"
                        type="range" min="0.02" max="0.3" step="0.01"
                        class="w-28 accent-primary-600"
                        data-board-setting-watermark-depth
                      />
                    </label>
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

              <!-- 靠近自动连线 -->
              <div class="flex flex-col items-start justify-center gap-0.5" data-board-auto-connect-group>
                <label class="board-tool-btn gap-1 !cursor-pointer" title="拖动图形靠近其它图形时自动连线">
                  <input
                    type="checkbox"
                    class="accent-primary-600"
                    :checked="local.settings.autoConnect !== false"
                    data-board-auto-connect-toggle
                    @change="onAutoConnectToggle"
                  />
                  <span class="hidden md:inline">靠近自动连线</span>
                </label>
                <span class="text-[9px] leading-none text-gray-400 pl-1 whitespace-nowrap" data-board-auto-connect-hint>图形已有连接线时不触发自动连线</span>
              </div>
              <label class="board-tool-btn gap-1 self-start" title="自动连线触发距离 (px)">
                <span class="hidden md:inline text-gray-500">距离</span>
                <input
                  type="number"
                  class="w-12 bg-transparent outline-none text-xs"
                  min="8"
                  max="240"
                  step="4"
                  :value="local.settings.autoConnectDist ?? 40"
                  :disabled="local.settings.autoConnect === false"
                  data-board-auto-connect-dist
                  @change="onAutoConnectDistChange"
                />
                <span class="text-gray-500">px</span>
              </label>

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

            <!-- 第二行：精简格式工具栏（字体 / 文字样式 / 颜色 / 连线 / 图层，按组归类到下拉框） -->
            <div class="board-format-bar" data-board-format-bar @pointerdown.stop>
              <!-- 字体 -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger board-fmt-font" :title="isDefaultsMode ? '默认字体（未选中图形时配置）' : '字体'" :disabled="textToolbarDisabled" data-tb-fontfamily-trigger @click.stop="toggleDropdown('tbFontFamily')">
                  <span class="truncate">{{ fontFamilyLabel(textToolbarFontFamily) }}</span><span class="board-caret">▾</span>
                </button>
                <div v-if="openDropdown === 'tbFontFamily'" class="board-dropdown-menu left-0 w-36" data-tb-fontfamily-menu @click.stop>
                  <button type="button" class="board-dropdown-item" :class="!textToolbarFontFamily ? 'is-active' : ''" data-tb-fontfamily-option="" @click="chooseFontFamily('')">默认</button>
                  <button v-for="f in BOARD_FONT_FAMILIES" :key="f.id" type="button" class="board-dropdown-item" :class="textToolbarFontFamily === f.id ? 'is-active' : ''" :data-tb-fontfamily-option="f.id" @click="chooseFontFamily(f.id)">{{ f.label }}</button>
                </div>
              </div>
              <!-- 字号 -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger board-fmt-size" :title="isDefaultsMode ? '默认字号（未选中图形时配置）' : '字号'" :disabled="textToolbarDisabled" data-tb-fontsize-trigger @click.stop="toggleDropdown('tbFontSize')">
                  <span>{{ textToolbarFontSize }}px</span><span class="board-stepper"><i>▴</i><i>▾</i></span>
                </button>
                <div v-if="openDropdown === 'tbFontSize'" class="board-dropdown-menu left-0 w-20 max-h-56 overflow-y-auto" data-tb-fontsize-menu @click.stop>
                  <button v-for="size in FONT_SIZES" :key="size" type="button" class="board-dropdown-item" :class="textToolbarFontSize === size ? 'is-active' : ''" :data-tb-fontsize-option="size" @click="chooseFontSize(size)">{{ size }}px</button>
                </div>
              </div>
              <button type="button" class="board-fmt-btn font-bold" :class="allSelectedFlag('bold') ? 'is-active' : ''" :disabled="!writableSelection" title="加粗" data-tb-bold @click="toggleNodeFlag('bold')">B</button>
              <button type="button" class="board-fmt-btn italic" :class="allSelectedFlag('italic') ? 'is-active' : ''" :disabled="!writableSelection" title="倾斜" data-tb-italic @click="toggleNodeFlag('italic')">I</button>
              <button type="button" class="board-fmt-btn underline" :class="allSelectedFlag('underline') ? 'is-active' : ''" :disabled="!writableSelection" title="下划线" data-tb-underline @click="toggleNodeFlag('underline')">U</button>
              <!-- 字体颜色 -->
              <label class="board-color-tool" :title="isDefaultsMode ? '默认字体颜色（未选中图形时配置）' : '字体颜色'">
                <span class="board-color-letter" :style="{ borderBottomColor: colorInputValue(textToolbarColor, '#1e293b') }">A</span>
                <input type="color" class="board-color-tool-input" :value="colorInputValue(textToolbarColor, '#1e293b')" :disabled="textToolbarDisabled" data-tb-text-color @input="onToolbarColorInput('textColor', $event)" @change="onToolbarColorChange" />
              </label>
              <!-- 排版与间距（对齐 / 文本方向 / 行高 / 字间距 / 文字背景归入下拉） -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger !px-1.5" title="排版与间距" :disabled="!writableSelection" data-tb-typography-trigger @click.stop="toggleDropdown('tbTypography')">
                  <span class="text-[13px] leading-none">⌶</span><span class="board-caret">▾</span>
                </button>
                <div v-if="openDropdown === 'tbTypography'" class="board-dropdown-menu right-0 left-auto w-64 p-3 space-y-2.5" data-tb-typography-menu @click.stop>
                  <div>
                    <div class="board-field-label">对齐方式</div>
                    <div class="grid grid-cols-3 gap-1">
                      <button
                        v-for="al in BOARD_TEXT_ALIGNS"
                        :key="al.id"
                        type="button"
                        class="board-fmt-btn justify-center"
                        :class="primaryStyle?.textAlign === al.id ? 'is-active' : ''"
                        :data-tb-align="al.id"
                        @click="setTextAlign(al.id)"
                      >{{ al.label }}</button>
                    </div>
                  </div>
                  <div>
                    <div class="board-field-label">文本方向</div>
                    <div class="grid grid-cols-2 gap-1">
                      <button type="button" class="board-fmt-btn justify-center" :class="primaryStyle?.textDir !== 'vertical' ? 'is-active' : ''" data-tb-text-dir="horizontal" @click="setTextDir('horizontal')">横排</button>
                      <button type="button" class="board-fmt-btn justify-center" :class="primaryStyle?.textDir === 'vertical' ? 'is-active' : ''" data-tb-text-dir="vertical" @click="setTextDir('vertical')">竖排</button>
                    </div>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <label class="block">
                      <span class="board-field-label">行高</span>
                      <input type="number" min="0.8" max="3" step="0.1" class="board-fmt-number w-full" :value="primaryStyle?.lineHeight ?? 1.3" data-tb-line-height @input="onToolbarNumberInput('lineHeight', $event)" @change="pushHistory" />
                    </label>
                    <label class="block">
                      <span class="board-field-label">字间距</span>
                      <input type="number" min="-4" max="20" step="0.5" class="board-fmt-number w-full" :value="primaryStyle?.letterSpacing ?? 0" data-tb-letter-spacing @input="onToolbarNumberInput('letterSpacing', $event)" @change="pushHistory" />
                    </label>
                  </div>
                  <label class="flex items-center justify-between text-[11px] text-gray-500">
                    <span>文字背景色</span>
                    <input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.textBg || '#ffffff', '#ffffff')" data-tb-text-bg @input="onToolbarColorInput('textBg', $event)" @change="pushHistory" />
                  </label>
                </div>
              </div>

              <span class="board-fmt-divider"></span>
              <!-- 图形填充颜色 -->
              <label class="board-color-tool" :title="selectedTable ? (tableSelectionRect() ? '单元格背景色' : '先选中表格单元格') : '图形填充颜色'">
                <svg class="w-4 h-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 11 7-7 7 7v6H5z" /><path d="M9 17v3h6v-3" /></svg>
                <span class="board-color-bar" :style="{ background: colorInputValue(selectedTable ? tableSelectedStyleValue('bg', '#ffffff') : primaryStyle?.fill, '#ffffff') }"></span>
                <input type="color" class="board-color-tool-input" :value="colorInputValue(selectedTable ? tableSelectedStyleValue('bg', '#ffffff') : primaryStyle?.fill, '#ffffff')" :disabled="selectedTable ? !tableSelectionRect() : !writableSelection" data-tb-fill-color @input="onToolbarColorInput('fill', $event)" @change="pushHistory" />
              </label>
              <!-- 连线颜色 -->
              <label class="board-color-tool" :title="isDefaultsMode ? '默认连线颜色（未选中图形时配置）' : '连线颜色'">
                <svg class="w-4 h-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 20 4-1 10-10-3-3L5 16z" /><path d="m14 6 3 3" /></svg>
                <span class="board-color-bar" :style="{ background: colorInputValue(edgeToolbarColor, '#64748b') }"></span>
                <input type="color" class="board-color-tool-input" :value="colorInputValue(edgeToolbarColor, '#64748b')" :disabled="!(targetEdges().length || isDefaultsMode)" data-tb-edge-color @input="onToolbarEdgeColorInput" @change="onToolbarEdgeColorChange" />
              </label>

              <!-- 连线样式（参考图：线型图标 + 下拉，选项带线型预览） -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger !px-1.5" :title="isDefaultsMode ? '默认线条类型（未选中图形时配置）' : '线条类型'" :disabled="!(targetEdges().length || isDefaultsMode)" data-tb-linestyle-trigger @click.stop="toggleDropdown('tbLineStyle')">
                  <svg class="w-5 h-3 shrink-0" viewBox="0 0 36 8" aria-hidden="true">
                    <line x1="2" y1="4" x2="34" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="lineStyleDash(currentEdgeLineStyle)" :stroke-linecap="currentEdgeLineStyle === 'dotted' ? 'round' : 'butt'" />
                  </svg>
                  <span class="board-caret">▾</span>
                </button>
                <div v-if="openDropdown === 'tbLineStyle'" class="board-dropdown-menu left-0 w-44" data-tb-linestyle-menu @click.stop>
                  <button v-for="ls in BOARD_LINE_STYLES" :key="ls.id" type="button" class="board-dropdown-item gap-2.5" :class="currentEdgeLineStyle === ls.id ? 'is-active' : ''" :data-tb-linestyle-option="ls.id" @click="applyEdgeLineStyle(ls.id)">
                    <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 8" aria-hidden="true">
                      <line x1="2" y1="4" x2="38" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="ls.dash" :stroke-linecap="ls.id === 'dotted' ? 'round' : 'butt'" />
                    </svg>
                    <span>{{ ls.label }}</span>
                  </button>
                  <div class="board-dropdown-title mt-1 border-t border-surface-100 pt-1">UML 关系</div>
                  <button v-for="us in BOARD_UML_STYLES" :key="'uml-' + us.id" type="button" class="board-dropdown-item gap-2" :class="currentEdgeUml === us.id ? 'is-active' : ''" :title="us.hint" :data-tb-uml-option="us.id" @click="applyEdgeUml(us.id)">
                    <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 10" aria-hidden="true">
                      <line x1="2" y1="5" x2="34" y2="5" stroke="currentColor" stroke-width="1.4" :stroke-dasharray="us.dash" />
                      <polygon v-if="us.marker === 'triangle-hollow'" points="34,1 39,5 34,9" fill="var(--panel)" stroke="currentColor" stroke-width="1.2" />
                      <polygon v-else-if="us.marker === 'diamond-hollow'" points="32,5 36,1 40,5 36,9" fill="var(--panel)" stroke="currentColor" stroke-width="1.2" />
                      <polygon v-else-if="us.marker === 'diamond-filled'" points="32,5 36,1 40,5 36,9" fill="currentColor" />
                      <polyline v-else points="34,2 39,5 34,8" fill="none" stroke="currentColor" stroke-width="1.4" />
                    </svg>
                    <span class="flex-1 text-left">{{ us.label }}</span>
                    <span class="text-[9px] text-gray-400 truncate max-w-[90px]">{{ us.hint.split('：')[1] || '' }}</span>
                  </button>
                </div>
              </div>

              <!-- 线条类型（折线 / 曲线 / 直线） -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger !px-1.5 gap-1" :title="isDefaultsMode ? '默认线条类型（未选中图形时配置）' : '线条类型'" :disabled="!(targetEdges().length || isDefaultsMode)" data-tb-routing-trigger @click.stop="toggleDropdown('tbRouting')">
                  <svg class="w-5 h-3 shrink-0" viewBox="0 0 36 10" aria-hidden="true">
                    <path v-if="currentEdgeRouting === 'elbow'" d="M2 8h12V2h20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
                    <path v-else-if="currentEdgeRouting === 'curve'" d="M2 8C14 8 22 2 34 2" fill="none" stroke="currentColor" stroke-width="1.5" />
                    <line v-else x1="2" y1="5" x2="34" y2="5" stroke="currentColor" stroke-width="1.5" />
                  </svg>
                  <span class="text-[11px]">{{ (EDGE_ROUTINGS.find((r) => r.id === currentEdgeRouting) || EDGE_ROUTINGS[0]).label }}</span>
                  <span class="board-caret">▾</span>
                </button>
                <div v-if="openDropdown === 'tbRouting'" class="board-dropdown-menu left-0 w-28" data-tb-routing-menu @click.stop>
                  <button v-for="rt in EDGE_ROUTINGS" :key="rt.id" type="button" class="board-dropdown-item" :class="currentEdgeRouting === rt.id ? 'is-active' : ''" :data-tb-routing-option="rt.id" @click="applyEdgeRouting(rt.id)">{{ rt.label }}</button>
                </div>
              </div>

              <!-- 图层排列（归类到下拉框） -->
              <div class="relative" data-board-dropdown>
                <button type="button" class="board-fmt-trigger !px-1.5" title="图层排列" :disabled="!writableSelection" data-tb-layer-trigger @click.stop="toggleDropdown('tbLayer')">
                  <span class="text-[13px] leading-none">≡</span><span class="board-caret">▾</span>
                </button>
                <div v-if="openDropdown === 'tbLayer'" class="board-dropdown-menu right-0 left-auto w-36" data-tb-layer-menu @click.stop>
                  <button v-for="ly in LAYER_ACTIONS" :key="ly.id" type="button" class="board-dropdown-item gap-2" :disabled="!writableSelection" :data-tb-layer="ly.id" @click="applyLayerAction(ly.id)"><span class="w-3.5 text-center">{{ ly.icon }}</span>{{ ly.label }}</button>
                </div>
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
                        <!-- 泳道图形库图标用加粗简笔路径（与画布结构一致），其余复合图形用真实渲染缩影 -->
                        <g v-if="isCompositeKind(item.id) && !isSwimlaneKind(item.id)" v-html="palettePreviewInner(item.id)"></g>
                        <template v-else>
                          <path
                            v-for="(p, pi) in shapeIconPaths(item.id)"
                            :key="pi"
                            :d="p.d"
                            :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? 'var(--line-strong)' : (isPlain ? 'var(--panel)' : 'var(--dr-b-panel, var(--panel))'))"
                            :stroke="isPlain ? '#334155' : 'var(--dr-b-text, #334155)'"
                            :stroke-width="isTableKind(item.id) || isSwimlaneKind(item.id) ? 6 : 4.5"
                            stroke-linejoin="round"
                            :opacity="p.opacity ?? 1"
                          />
                        </template>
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
              class="relative flex-1 min-w-0 min-h-0 overflow-hidden board-viewport select-none"
              :class="[
                panning.active ? 'cursor-grabbing' : 'cursor-default',
                {
                  'is-board-panning': panning.active && panning.moved,
                  'is-board-resizing': resizing.active && resizing.moved,
                  'is-board-marquee': marquee.active && marquee.moved,
                },
              ]"
              :style="viewportStyle"
              data-board-viewport
              @pointerdown="onViewportPointerDown"
              @contextmenu.prevent="onViewportContextMenu"
              @dblclick="onViewportDblclick"
            >
              <!-- 水印（固定覆盖，不随缩放） -->
              <div
                v-if="local.settings.watermark.enabled && local.settings.watermark.text"
                class="board-watermark"
                :style="watermarkStyle"
                data-board-watermark
              >
                <span v-for="n in watermarkCount" :key="n">{{ local.settings.watermark.text }}</span>
              </div>

              <div class="board-world" :style="worldStyle" data-board-canvas>
                <!-- 连线层 -->
                <svg class="board-edges" :width="1" :height="1" aria-hidden="true">
                  <defs>
                    <marker id="board-editor-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                      <path d="M1 1.2 9 5 1 8.8" fill="none" stroke="context-stroke" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    </marker>
                    <marker id="board-editor-uml-triangle-hollow" viewBox="0 0 14 12" refX="12.5" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
                      <path d="M1.5 1.5 L12 6 L1.5 10.5 Z" fill="var(--panel)" stroke="context-stroke" stroke-width="1.4" stroke-linejoin="round" />
                    </marker>
                    <marker id="board-editor-uml-arrow-open" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
                      <path d="M1.5 1.5 L10.5 6 L1.5 10.5" fill="none" stroke="context-stroke" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    </marker>
                    <marker id="board-editor-uml-diamond-hollow" viewBox="0 0 18 12" refX="16.5" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
                      <path d="M1.5 6 L7 1.5 L16.5 6 L7 10.5 Z" fill="var(--panel)" stroke="context-stroke" stroke-width="1.4" stroke-linejoin="round" />
                    </marker>
                    <marker id="board-editor-uml-diamond-filled" viewBox="0 0 18 12" refX="16.5" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
                      <path d="M1.5 6 L7 1.5 L16.5 6 L7 10.5 Z" fill="context-stroke" stroke="context-stroke" stroke-width="1.2" stroke-linejoin="round" />
                    </marker>
                    <filter id="board-editor-hand" x="-8%" y="-8%" width="116%" height="116%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="3" result="noise"></feTurbulence>
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap>
                    </filter>
                  </defs>
                  <!-- 连线按所连接图形的层级分层渲染（见 edgeLayers） -->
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
                  <!-- 独立连接线端点拖拽预览：实时吸附到目标图形最近锚点 -->
                  <line
                    v-if="lineEndpointPreview"
                    :x1="lineEndpointPreview.x1"
                    :y1="lineEndpointPreview.y1"
                    :x2="lineEndpointPreview.x2"
                    :y2="lineEndpointPreview.y2"
                    stroke="#2563eb"
                    stroke-width="1.8"
                    stroke-dasharray="5 4"
                    marker-end="url(#board-editor-arrow)"
                    data-board-line-endpoint-preview
                  />
                  <circle
                    v-if="lineEndpointDrag.active && lineEndpointDrag.targetId && lineEndpointDrag.anchor"
                    :cx="lineEndpointDrag.snapX"
                    :cy="lineEndpointDrag.snapY"
                    :r="Math.max(4, 6 / Math.max(0.25, view.zoom))"
                    fill="#10b981"
                    fill-opacity="0.25"
                    stroke="#10b981"
                    stroke-width="1.5"
                    data-board-line-anchor-snap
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
                  <!-- 跨线：连线交叉处的桥形跳线（由画布设置「跨线」控制） -->
                  <g v-if="local.settings.crossLine && edgeBridges.length" data-board-edge-bridges>
                    <template v-for="(b, bi) in edgeBridges" :key="bi">
                      <line
                        :x1="b.mask.x1" :y1="b.mask.y1" :x2="b.mask.x2" :y2="b.mask.y2"
                        :stroke="b.mask.color" stroke-width="7" stroke-linecap="round"
                        vector-effect="non-scaling-stroke"
                        data-edge-bridge-mask
                      />
                      <line
                        :x1="b.under.x1" :y1="b.under.y1" :x2="b.under.x2" :y2="b.under.y2"
                        :stroke="b.under.color" stroke-width="1.8" stroke-linecap="round"
                        vector-effect="non-scaling-stroke"
                        data-edge-bridge-under
                      />
                      <path
                        :d="b.arc.d" fill="none" :stroke="b.arc.color" stroke-width="1.8" stroke-linecap="round"
                        vector-effect="non-scaling-stroke"
                        data-edge-bridge-arc
                      />
                    </template>
                  </g>
                </svg>

                <!-- 连线按所连接图形的层级分层：与连接的图形保持平级 -->
                <svg
                  v-for="layer in edgeLayers"
                  :key="'edge-layer-' + layer.z"
                  class="board-edges board-edge-layer"
                  :style="{ zIndex: layer.z }"
                  :width="1"
                  :height="1"
                  aria-hidden="true"
                >
                  <g v-for="ev in layer.edges" :key="ev.idx">
                    <!-- 思维导图/竖列/树形图固定连线：随布局自动生成，不可选中、不可编辑、不可拖拽 -->
                    <path
                      v-if="ev.mindEdge"
                      :d="ev.geo.d"
                      class="board-mind-edge"
                      fill="none"
                      :stroke="ev.mindColor || '#94a3b8'"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      data-board-mind-edge
                    />
                    <template v-else>
                    <path
                      :d="ev.geo.d"
                      fill="none"
                      :stroke="ev.color"
                      :stroke-width="ev.selected ? 2.6 : 1.8"
                      :stroke-dasharray="ev.dasharray || undefined"
                      :stroke-linecap="ev.lineStyle.id === 'dotted' ? 'round' : undefined"
                      :filter="ev.lineStyle.hand ? 'url(#board-editor-hand)' : undefined"
                      :marker-start="ev.arrowStart ? `url(#${ev.umlMarker || 'board-editor-arrow'})` : undefined"
                      :marker-end="ev.arrowEnd ? `url(#${ev.umlMarker || 'board-editor-arrow'})` : undefined"
                      :data-board-edge="ev.idx"
                    />
                    <!-- 选中连线电流流线（叠加在实线之上；不替代实线本身，参考 preview .bg-edge.current / flow） -->
                    <path
                      v-if="ev.selected && ev.geo?.d && !ev.lineStyle?.hand"
                      class="bg-edge current"
                      :d="ev.geo.d"
                      fill="none"
                      stroke="var(--signal)"
                      stroke-width="2.2"
                      pointer-events="none"
                      :data-board-edge-current="ev.idx"
                    />
                    <path
                      :d="ev.geo.d"
                      class="edge-hit"
                      :data-board-edge-hit="ev.idx"
                      @pointerdown.stop="onEdgeHitPointerDown(ev.idx, $event)"
                      @dblclick.stop="startEdgeLabelEditAt(ev.idx, $event)"
                    />
                    <!-- DARKROOM 画板：沿连线流动的信号粒子（仅非朴素主题渲染） -->
                    <circle
                      v-if="!isPlain && ev.geo?.d && !ev.lineStyle?.hand"
                      class="board-flow-dot"
                      :class="{ 'is-sel': ev.selected }"
                      :r="ev.selected ? 3 : 1.9"
                      fill="var(--signal)"
                    >
                      <animateMotion :dur="ev.selected ? '1.35s' : '2.8s'" repeatCount="indefinite" :path="ev.geo.d" />
                    </circle>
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
                        :fill="ev.selected ? 'var(--signal-dim)' : 'var(--panel)'"
                        :stroke="isPlain ? (ev.selected ? '#3b82f6' : '#cbd5e1') : (ev.selected ? 'var(--dr-b-select, #3b82f6)' : 'var(--dr-b-stroke, #cbd5e1)')"
                      />
                      <text text-anchor="middle" y="4" font-size="11" fill="var(--text)">{{ ev.edge.label }}</text>
                    </g>
                    <template v-if="ev.selected && !editingNodeId">
                      <circle :cx="ev.geo.x1" :cy="ev.geo.y1" r="5.5" class="edge-endpoint" data-board-edge-endpoint="from" @pointerdown.stop="startReconnect(ev.idx, 'from', $event)"></circle>
                      <circle :cx="ev.geo.x2" :cy="ev.geo.y2" r="5.5" class="edge-endpoint" data-board-edge-endpoint="to" @pointerdown.stop="startReconnect(ev.idx, 'to', $event)"></circle>
                    </template>
                    </template>
                  </g>
                </svg>

                <!-- 独立连接线图形：自由端点与已吸附连线统一按世界坐标绘制（随图形移动/缩放实时更新，端点显示/箭头/标签一致） -->
                <svg
                  v-if="lineLinkViews.length"
                  class="board-edges board-line-links"
                  :width="1"
                  :height="1"
                  aria-hidden="true"
                  style="z-index: 2"
                >
                  <g v-for="lv in lineLinkViews" :key="'line-link-' + lv.id">
                    <path
                      :d="lv.geo.d"
                      fill="none"
                      :stroke="lv.color"
                      :stroke-width="lv.selected ? 2.6 : 1.8"
                      :stroke-dasharray="lv.dasharray || undefined"
                      :marker-start="lv.arrowStart ? `url(#${lv.marker})` : undefined"
                      :marker-end="lv.arrowEnd ? `url(#${lv.marker})` : undefined"
                      :class="{ 'is-sel': lv.selected }"
                      :data-board-line-link-path="lv.id"
                    />
                    <!-- 独立连接线选中：电流流线叠加（实线保持可见） -->
                    <path
                      v-if="lv.selected && lv.geo?.d"
                      class="bg-edge current"
                      :d="lv.geo.d"
                      fill="none"
                      stroke="var(--signal)"
                      stroke-width="2.2"
                      pointer-events="none"
                      :data-board-line-link-current="lv.id"
                    />
                    <path
                      :d="lv.geo.d"
                      class="edge-hit"
                      :data-board-line-link="lv.id"
                      @pointerdown.stop="onLineLinkPointerDown(lv.id, $event)"
                    />
                    <g
                      v-if="lv.label"
                      class="board-edge-label-g"
                      :transform="`translate(${Math.round(lv.labelX)} ${Math.round(lv.labelY)})`"
                      @pointerdown.stop="onLineLinkPointerDown(lv.id, $event)"
                    >
                      <rect
                        :x="-(edgeLabelBoxWidth(lv.label) / 2)"
                        y="-11"
                        :width="edgeLabelBoxWidth(lv.label)"
                        height="22"
                        rx="6"
                        :fill="lv.selected ? 'var(--signal-dim)' : 'var(--panel)'"
                        :stroke="isPlain ? (lv.selected ? '#3b82f6' : '#cbd5e1') : (lv.selected ? 'var(--dr-b-select, #3b82f6)' : 'var(--dr-b-stroke, #cbd5e1)')"
                      />
                      <text text-anchor="middle" y="4" font-size="11" fill="var(--text)">{{ lv.label }}</text>
                    </g>
                  </g>
                </svg>

                <!-- 图形节点 -->
                <div
                  v-for="(n, nodeIndex) in local.nodes"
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
                      'is-connect-target': (connecting.active && connectTargetId === n.id) || (autoConnect.active && autoConnect.to === n.id) || (lineEndpointDrag.active && lineEndpointDrag.targetId === n.id),
                      'is-auto-connect-target': autoConnect.active && autoConnect.to === n.id,
                      'is-line-node': isLineNode(n),
                      'is-linked-line': isLinkedLineNode(n),
                      'is-dragging': dragging.active && dragging.moved && (dragging.primaryId === n.id || dragging.originIds.includes(n.id)),
                      'is-resizing': resizing.active && resizing.moved && resizing.nodeId === n.id,
                    },
                  ]"
                  :style="nodeStyle(n, nodeIndex)"
                  v-show="!hiddenMindIds.has(n.id)"
                  :data-board-node="n.id"
                  :data-node-kind="n.kind"
                  :data-node-label="n.label"
                  :data-node-z="nodeIndex"
                  @pointerdown="onNodePointerDown($event, n)"
                  @pointermove="onNodeEdgeHoverMove(n, $event)"
                  @dblclick.stop="onNodeDblclick($event, n)"
                  @contextmenu.prevent.stop="onNodeContextMenu($event, n)"
                  @pointerenter="hoverNodeId = n.id"
                  @pointerleave="onNodePointerLeave(n)"
                >
                  <!-- DARKROOM 节点皮肤装饰：仅选中的图形展示节点细虚线轮廓（未选中不展示；无发光/端口/电流流动） -->
                  <svg v-if="!isPlain && !isLineNode(n) && isNodeSelected(n.id)" class="node-shell" aria-hidden="true" preserveAspectRatio="none">
                    <rect class="node-border" x="1" y="1" rx="9" ry="9" />
                  </svg>

                  <!-- 边缘悬停：仅显示红色小点，按住红点拖拽拉出连线到任意图形边缘（独立连接线不显示连接点小点） -->
                  <template v-if="!n.locked && editingNodeId !== n.id && !isLineNode(n) && edgeHover.active && edgeHover.nodeId === n.id">
                    <span
                      class="edge-hover-dot"
                      :style="edgeHoverDotStyle"
                      title="按住拖动拉出连线"
                      data-board-edge-hover-dot
                      @pointerdown.stop="onHoverPlusPointerDown(n, $event)"
                      @click.stop
                    ></span>
                  </template>
                  <template v-if="isCompositeNode(n)">
                    <!-- 表格：画布内直接展示网格，支持单元格直接编辑与拖动列宽/行高 -->
                    <template v-if="n.kind === 'table'">
                      <div class="board-table-shell" :style="{ borderColor: themedStroke(nodeResolvedStyle(n)), background: nodeResolvedStyle(n).fill === 'transparent' ? themedFill(n, { fill: '#ffffff' }) : themedFill(n, nodeResolvedStyle(n)) }">
                        <!-- 列选中热区（表格顶部细条，悬浮变向下箭头） -->
                        <div class="bt-col-hotzones" :style="{ gridTemplateColumns: tableGridStyle(n).gridTemplateColumns }" data-table-col-hotzones>
                          <span
                            v-for="c in normalizeTable(n.table).cols" :key="'ch' + c"
                            class="bt-col-hot"
                            :class="{ 'is-active': tableCellSel.mode === 'col' && isColSelected(n, c - 1) }"
                            :data-table-col-hot="c - 1"
                            title="点击选中整列"
                            @pointerdown.stop="onTableHot(n, 'col', c - 1, $event)"
                          ></span>
                        </div>
                        <!-- 行选中热区（表格左侧细条，悬浮变向右箭头） -->
                        <div class="bt-row-hotzones" :style="{ gridTemplateRows: tableGridStyle(n).gridTemplateRows }" data-table-row-hotzones>
                          <span
                            v-for="r in normalizeTable(n.table).rows" :key="'rh' + r"
                            class="bt-row-hot"
                            :class="{ 'is-active': tableCellSel.mode === 'row' && isRowSelected(n, r - 1) }"
                            :data-table-row-hot="r - 1"
                            title="点击选中整行"
                            @pointerdown.stop="onTableHot(n, 'row', r - 1, $event)"
                          ></span>
                        </div>
                        <div class="board-table-grid" :style="tableGridStyle(n)" data-board-table-grid>
                          <template v-for="cell in tableRenderCells(n)" :key="cell.r + '-' + cell.c">
                            <div
                              class="board-table-cell"
                              :class="{
                                'is-header': cell.header,
                                'is-editing': cellEdit.active && cellEdit.nodeId === n.id && cellEdit.r === cell.r && cellEdit.c === cell.c,
                                'is-cell-selected': isTableCellSelected(n, cell),
                                'is-row-odd': cell.r % 2 === 1,
                              }"
                              :style="tableCellStyle(n, cell)"
                              :data-table-cell="cell.r + '-' + cell.c"
                              @pointerdown="onTableCellPointerDown(n, cell, $event)"
                            >
                              <input
                                v-if="cellEdit.active && cellEdit.nodeId === n.id && cellEdit.r === cell.r && cellEdit.c === cell.c"
                                ref="cellEditInputEl"
                                v-model="cellDraft"
                                type="text"
                                maxlength="200"
                                class="board-cell-input"
                                data-board-cell-editor
                                @pointerdown.stop
                                @dblclick.stop
                                @keydown.stop
                                @input="onCellSlash(n, cell, $event)"
                                @keydown.enter.prevent="commitCellEdit(n)"
                                @keydown.esc.prevent="cancelCellEdit"
                                @blur="commitCellEdit(n)"
                              />
                              <span v-else class="truncate">{{ cell.text }}</span>
                            </div>
                          </template>
                        </div>
                        <!-- 列宽/行高拖拽手柄 -->
                        <template v-if="!n.locked && (isNodeSelected(n.id) || hoverNodeId === n.id)">
                          <span
                            v-for="handle in tableColHandles(n)"
                            :key="'tc' + handle.index"
                            class="table-col-resizer"
                            :class="{ 'is-edge': handle.edge }"
                            :style="{ left: (handle.ratio * 100) + '%' }"
                            :data-table-col-resizer="handle.index"
                            title="拖动调整列宽"
                            @pointerdown.stop="startTableResize(n, 'col', handle.index, $event)"
                          ></span>
                          <span
                            v-for="handle in tableRowHandles(n)"
                            :key="'tr' + handle.index"
                            class="table-row-resizer"
                            :class="{ 'is-edge': handle.edge }"
                            :style="{ top: (handle.ratio * 100) + '%' }"
                            :data-table-row-resizer="handle.index"
                            title="拖动调整行高"
                            @pointerdown.stop="startTableResize(n, 'row', handle.index, $event)"
                          ></span>
                        </template>
                      </div>
                      <!-- 插入行/列：触发点在表格上方/左侧外侧并对齐分割线（含边界），悬浮显示加号+深色提示+蓝色指示线，非悬浮全部隐藏 -->
                      <template v-if="!n.locked && (isNodeSelected(n.id) || hoverNodeId === n.id)">
                        <button
                          v-for="idx in normalizeTable(n.table).cols + 1" :key="'ic' + idx"
                          type="button" class="bt-insert bt-insert-col"
                          :style="{ left: tableColBoundary(n, idx - 1), '--tbl-h': n.h + 'px' }"
                          :data-table-insert-col="idx - 1"
                          data-tip="插入列"
                          @pointerdown.stop @click.stop="tableQuickInsertCol(n, idx - 1)"
                        ><span class="bt-guide bt-guide-v" aria-hidden="true"></span>＋</button>
                        <button
                          v-for="idx in normalizeTable(n.table).rows + 1" :key="'ir' + idx"
                          type="button" class="bt-insert bt-insert-row"
                          :style="{ top: tableRowBoundary(n, idx - 1), '--tbl-w': n.w + 'px' }"
                          :data-table-insert-row="idx - 1"
                          data-tip="插入行"
                          @pointerdown.stop @click.stop="tableQuickInsertRow(n, idx - 1)"
                        ><span class="bt-guide bt-guide-h" aria-hidden="true"></span>＋</button>
                      </template>
                    </template>
                    <svg v-else class="node-composite-svg" :viewBox="`0 0 ${n.w} ${n.h}`" :width="n.w" :height="n.h" aria-hidden="true">
                      <g v-html="compositeInner(n)"></g>
                    </svg>
                    <div
                      v-if="isSwimlaneNode(n) && selectedSwimlanePoolRect(n)"
                      class="swimlane-pool-selected"
                      :style="swimlanePoolSelectedStyle(n)"
                      :data-swimlane-pool-selected="selectedSwimlanePoolIndex"
                      aria-hidden="true"
                    ></div>
                  </template>
                  <template v-else>
                    <svg v-if="isLifelineKind(n)" class="node-shape-svg" :viewBox="`0 0 ${n.w} ${n.h}`" :width="n.w" :height="n.h" aria-hidden="true">
                      <g v-html="lifelineSvgInner(n, n.w, n.h, { themed: !isPlain })"></g>
                    </svg>
                    <svg v-else-if="isSpecialShape(n) && !isLineNode(n)" class="node-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <path
                        v-for="(p, pi) in shapePathsFor(n)"
                        :key="pi"
                        :d="p.d"
                        :fill="pathFill(n, p)"
                        :opacity="p.opacity ?? 1"
                        :stroke="themedStroke(nodeResolvedStyle(n))"
                        :stroke-dasharray="lineNodeDash(n)"
                        stroke-width="1.5"
                        vector-effect="non-scaling-stroke"
                        stroke-linejoin="round"
                      />
                    </svg>
                    <svg v-else-if="isLineNode(n)" class="node-line-link-placeholder" viewBox="0 0 1 1" aria-hidden="true"></svg>
                    <div v-else class="node-box" :style="nodeBoxStyle(n)"></div>

                    <textarea
                      v-if="editingNodeId === n.id"
                      ref="labelEditorEl"
                      v-model="labelDraft"
                      class="node-label-editor"
                      :style="labelEditorStyle(n)"
                      rows="1"
                      wrap="off"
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
                    <div v-else-if="!isDescOnlyKind(n) && !isLifelineKind(n) && !isLineNode(n)" class="node-label" :style="nodeLabelStyle(n)">
                      <span class="node-label-text" :style="nodeLabelTextStyle(n)" data-board-node-label>{{ n.label }}</span>
                    </div>
                  </template>

                  <!-- 四周附属描述文字：与图形同层，随图形同步移动缩放 -->
                  <template v-for="side in ['top', 'right', 'bottom', 'left']" :key="'desc-' + side">
                    <span
                      v-if="descValue(n, side) && !(descEdit.active && descEdit.nodeId === n.id && descEdit.side === side)"
                      class="node-desc-text"
                      :class="`node-desc-${side}`"
                      :style="descBoxStyle(n, side)"
                      :data-board-desc="side"
                      @pointerdown.stop="startDescEdit(n, side, $event)"
                      @dblclick.stop="startDescEdit(n, side, $event)"
                    >{{ descValue(n, side) }}</span>
                    <input
                      v-if="descEdit.active && descEdit.nodeId === n.id && descEdit.side === side"
                      ref="descEditorEl"
                      v-model="descDraft"
                      type="text"
                      maxlength="120"
                      class="node-desc-editor"
                      :class="`node-desc-${side}`"
                      :style="descBoxStyle(n, side)"
                      data-board-desc-editor
                      @pointerdown.stop
                      @keydown.stop
                      @keydown.enter.prevent="commitDescEdit"
                      @keydown.esc.prevent="cancelDescEdit"
                      @blur="commitDescEdit"
                    />
                  </template>

                  <!-- 泳道：主标题带（底边调高）+ 副标题带（边界线调高）+ 泳池内容 -->
                  <template v-if="isSwimlaneNode(n) && !n.locked && (isNodeSelected(n.id) || hoverNodeId === n.id)">
                    <div
                      v-if="!n.titleHidden"
                      class="swimlane-title-area"
                      :style="swimlaneTitleAreaStyle(n)"
                      data-swimlane-title-area
                    ></div>
                    <!-- 仅标题区底边边界线可拖动调整主标题区高度 -->
                    <button
                      v-if="!n.titleHidden"
                      type="button"
                      class="swimlane-title-line"
                      :style="swimlaneTitleBottomHandleStyle(n)"
                      title="拖动边界线调整主标题区高度"
                      data-swimlane-title-handle="bottom"
                      data-swimlane-title-line
                      @pointerdown.stop="startTitleAreaDrag(n, 'move', $event)"
                    ></button>
                    <!-- 泳道表头边界线：上下拖动调整表头高度（持久保存） -->
                    <button
                      v-if="!swimlaneLayout(n).horizontal"
                      type="button"
                      class="swimlane-sub-line"
                      :style="swimlaneSubLineStyle(n)"
                      title="拖动调整泳道表头高度"
                      data-swimlane-sub-line
                      @pointerdown.stop="startSubLineDrag(n, $event)"
                    ></button>
                    <button
                      v-if="swimlaneLayout(n).horizontal"
                      type="button"
                      class="swimlane-label-resizer"
                      :style="swimlaneLabelResizerStyle(n)"
                      title="拖动调整泳池名称列宽"
                      data-swimlane-label-resizer
                      @pointerdown.stop="startLabelResize(n, $event)"
                    ></button>
                    <span
                      v-for="lane in swimlaneLaneDividers(n)"
                      :key="'lane' + lane.index"
                      class="lane-resizer"
                      :class="{ 'lane-row-resizer': lane.horizontal }"
                      :style="lane.style"
                      :data-swimlane-lane-resizer="lane.index"
                      :title="lane.horizontal ? '拖动调整泳道高度' : '拖动调整泳道宽度'"
                      @pointerdown.stop="startLaneResize(n, lane.index, $event)"
                    ></span>
                  </template>

                  <span v-if="n.locked" class="node-lock-badge" title="已锁定">🔒</span>

                  <!-- 缩放手柄（独立连接线仅提供两端端点控制点，不显示普通缩放手柄） -->
                  <template v-if="selectedIds.size === 1 && isNodeSelected(n.id) && !n.locked && editingNodeId !== n.id && !isLineNode(n)">
                    <span
                      v-for="dir in RESIZE_DIRS"
                      :key="dir"
                      class="resize-handle"
                      :class="`rh-${dir}`"
                      :data-board-resize="dir"
                      @pointerdown.stop="startResize(dir, $event, n)"
                    ></span>
                  </template>

                  <!-- 旋转按钮（独立连接线不显示） -->
                  <button
                    v-if="selectedIds.size === 1 && isNodeSelected(n.id) && !n.locked && editingNodeId !== n.id && !isLineNode(n)"
                    type="button"
                    class="rotate-handle"
                    title="按住拖动旋转"
                    data-board-rotate
                    @pointerdown.stop="startRotate($event, n)"
                    @click.stop
                  >↻</button>

                  <!-- 思维导图 / 树形图节点控制：新增子节点、折叠/展开、删除子节点 -->
                  <template v-if="isMindKind(n) && !n.locked && (hoverNodeId === n.id || isNodeSelected(n.id))">
                    <button
                      type="button"
                      class="mind-node-btn mind-add-child"
                      :title="`新增${n.kind === 'tree' ? '树' : '思维导'}子节点`"
                      :data-mind-add-child="n.id"
                      @pointerdown.stop @click.stop="mindAddChild(n)"
                    >＋子</button>
                    <button
                      v-if="mindHasChildren(n)"
                      type="button"
                      class="mind-node-btn mind-collapse-btn"
                      :title="n.collapsed ? '展开子节点' : '收缩子节点'"
                      :data-mind-collapse="n.id"
                      @pointerdown.stop @click.stop="mindToggleCollapse(n)"
                    >{{ n.collapsed ? '▸' : '▾' }}</button>
                    <button
                      v-if="mindHasParent(n)"
                      type="button"
                      class="mind-node-btn mind-del-child"
                      title="删除该节点及其子节点"
                      :data-mind-del="n.id"
                      @pointerdown.stop @click.stop="mindDelNode(n)"
                    >✕</button>
                  </template>

                  <!-- 四边 + 号：新建图形并自动连接（思维导图/竖列思维导图/树形图/独立连接线不显示） -->
                  <template v-if="!n.locked && !isMindKind(n) && !isLineNode(n) && editingNodeId !== n.id && (hoverNodeId === n.id || isNodeSelected(n.id))">
                    <button
                      v-for="side in ['top', 'right', 'bottom', 'left']"
                      :key="side"
                      type="button"
                      class="add-side-btn"
                      :class="`add-${side}`"
                      :title="`单击选择图形新建并连接；按住拖动可拖出连线`"
                      :data-board-add-side="side"
                      @pointerdown.stop="onPlusPointerDown(n, side, $event)"
                      @click.stop="onSidePlusClick(n, side, $event)"
                    >＋</button>
                  </template>

                </div>

                <!-- 独立连接线端点控制点：选中独立连接线时显示于两端（大命中区 + 拖拽吸附），置于 board-world 内跟随缩放/平移 -->
                <svg
                  v-if="lineNodeHandles.length"
                  class="board-edges board-line-handles"
                  :width="1"
                  :height="1"
                  aria-hidden="true"
                  style="z-index: 5000"
                >
                  <g v-for="h in lineNodeHandles" :key="'line-endpoint-' + h.end">
                    <circle
                      :cx="h.x"
                      :cy="h.y"
                      :r="h.hitR"
                      class="line-endpoint-hit"
                      :data-board-line-endpoint-hit="h.end"
                      @pointerdown.stop="startLineEndpointDrag(selectedNode.id, h.end, $event)"
                    />
                    <circle
                      :cx="h.x"
                      :cy="h.y"
                      :r="h.r"
                      class="edge-endpoint line-endpoint"
                      :data-board-line-endpoint="h.end"
                      @pointerdown.stop="startLineEndpointDrag(selectedNode.id, h.end, $event)"
                    />
                    <circle :cx="h.x" :cy="h.y" :r="Math.max(1.5, h.r * 0.35)" class="line-endpoint-dot" />
                  </g>
                </svg>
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
                ref="compositeEditorEl"
                class="board-composite-editor"
                :style="compositeEditorStyle"
                :data-board-composite-editor="compositeEdit.kind"
                :data-composite-kind="compositeEdit.kind"
                @pointerdown.stop
                @dblclick.stop
                @contextmenu.stop
              >
                <div class="flex items-center justify-between px-2.5 py-1.5 border-b border-surface-200 bg-surface-50 rounded-t-xl cursor-move" data-board-composite-drag @pointerdown.stop="startCompositeEditorDrag($event)" @dblclick.stop>
                  <span class="text-xs font-semibold text-surface-900 select-none">{{ compositeEditorTitle }}</span>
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
                          :class="r === 0 && compositeNode.table?.header ? 'font-semibold bg-surface-50' : ''"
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

                  <!-- UML 类图 / 枚举 / 接口：名称、属性/枚举值/值槽、方法增删改 -->
                  <template v-else-if="UML_STRUCTURED_KINDS.includes(compositeEdit.kind)">
                    <div class="space-y-2" data-board-uml-editor>
                      <label class="block">
                        <span class="board-field-label">{{ compositeEdit.kind === 'uml_enum' ? '枚举名' : compositeEdit.kind === 'uml_interface' ? '接口名' : '类名' }}</span>
                        <input type="text" class="board-field-input" maxlength="80" placeholder="输入名称" :value="compositeNode.uml?.name || ''" data-uml-name @input="updateUmlName(compositeNode, $event.target.value)" @change="pushHistory" />
                      </label>
                      <template v-if="compositeEdit.kind === 'uml_class'">
                        <div>
                          <span class="board-field-label">属性（如 + name: string）</span>
                          <div v-for="(line, li) in (compositeNode.uml?.attrs || [])" :key="'ua' + li" class="flex items-center gap-1">
                            <input type="text" class="board-field-input flex-1" :value="line" :data-uml-attr="li" @input="updateUmlLine(compositeNode, 'attrs', li, $event.target.value)" @change="pushHistory" />
                            <button type="button" class="board-mini-btn !text-red-500" :data-uml-attr-del="li" @click="umlDelLine(compositeNode, 'attrs', li)">✕</button>
                          </div>
                          <button type="button" class="board-mini-btn w-full justify-center" data-uml-attr-add @click="umlAddLine(compositeNode, 'attrs', '+ attribute: type')">＋ 添加属性</button>
                        </div>
                      </template>
                      <template v-else-if="compositeEdit.kind === 'uml_enum'">
                        <div>
                          <span class="board-field-label">枚举值</span>
                          <div v-for="(line, li) in (compositeNode.uml?.values || [])" :key="'uv' + li" class="flex items-center gap-1">
                            <input type="text" class="board-field-input flex-1" :value="line" :data-uml-value="li" @input="updateUmlLine(compositeNode, 'values', li, $event.target.value)" @change="pushHistory" />
                            <button type="button" class="board-mini-btn !text-red-500" :data-uml-value-del="li" @click="umlDelLine(compositeNode, 'values', li)">✕</button>
                          </div>
                          <button type="button" class="board-mini-btn w-full justify-center" data-uml-value-add @click="umlAddLine(compositeNode, 'values', 'literal')">＋ 添加枚举值</button>
                        </div>
                      </template>
                      <template v-else-if="compositeEdit.kind === 'uml_interface'">
                        <div>
                          <span class="board-field-label">值槽</span>
                          <div v-for="(line, li) in (compositeNode.uml?.slots || [])" :key="'us' + li" class="flex items-center gap-1">
                            <input type="text" class="board-field-input flex-1" :value="line" :data-uml-slot="li" @input="updateUmlLine(compositeNode, 'slots', li, $event.target.value)" @change="pushHistory" />
                            <button type="button" class="board-mini-btn !text-red-500" :data-uml-slot-del="li" @click="umlDelLine(compositeNode, 'slots', li)">✕</button>
                          </div>
                          <button type="button" class="board-mini-btn w-full justify-center" data-uml-slot-add @click="umlAddLine(compositeNode, 'slots', 'slot')">＋ 添加值槽</button>
                        </div>
                      </template>
                      <div>
                        <span class="board-field-label">方法（如 + operation(params): returnType）</span>
                        <div v-for="(line, li) in (compositeNode.uml?.methods || [])" :key="'um' + li" class="flex items-center gap-1">
                          <input type="text" class="board-field-input flex-1" :value="line" :data-uml-method="li" @input="updateUmlLine(compositeNode, 'methods', li, $event.target.value)" @change="pushHistory" />
                          <button type="button" class="board-mini-btn !text-red-500" :data-uml-method-del="li" @click="umlDelLine(compositeNode, 'methods', li)">✕</button>
                        </div>
                        <button type="button" class="board-mini-btn w-full justify-center" data-uml-method-add @click="umlAddLine(compositeNode, 'methods', '+ operation(): void')">＋ 添加方法</button>
                      </div>
                      <div class="border-t border-surface-100 pt-1.5 flex items-center gap-2">
                        <label class="flex items-center gap-1 text-[10px] text-gray-500">文字色<input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.textColor, '#1e293b')" data-uml-text-color @input="onToolbarColorInput('textColor', $event)" @change="pushHistory" /></label>
                        <label class="flex items-center gap-1 text-[10px] text-gray-500">背景色<input type="color" class="board-mini-color" :value="colorInputValue(primaryStyle?.fill, '#ffffff')" data-uml-fill-color @input="onToolbarColorInput('fill', $event)" @change="pushHistory" /></label>
                      </div>
                    </div>
                  </template>

                  <!-- 泳道 -->
                  <template v-else-if="isSwimlaneKind(compositeEdit.kind)">
                    <div class="space-y-1.5" data-board-swimlane-editor>
                      <div class="flex items-center gap-1.5">
                        <span class="text-[10px] text-gray-500 w-8 shrink-0">主标题</span>
                        <input type="text" class="board-field-input flex-1" maxlength="40" placeholder="主标题" :value="compositeNode.swimlaneTitle || ''" data-pool-title @input="updateSwimlaneTitle(compositeNode, $event.target.value)" @change="pushHistory" />
                        <button type="button" class="board-mini-btn !px-1.5" :class="compositeNode.titleHidden ? 'line-through opacity-60' : ''" title="显示 / 隐藏主标题" data-pool-toggle-title @click="toggleSwimlaneTitle(compositeNode)">{{ compositeNode.titleHidden ? '隐' : '显' }}</button>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <input type="color" class="board-mini-color" :value="colorInputValue(p.color, '#4f46e5')" :data-pool-color="i" @input="updatePool(compositeNode, i, 'color', $event.target.value)" @change="pushHistory" />
                        <input type="text" class="board-field-input flex-1" maxlength="40" :value="p.name" :data-pool-name="i" @input="updatePool(compositeNode, i, 'name', $event.target.value)" @change="pushHistory" />
                        <button type="button" class="board-mini-btn !text-red-500" :disabled="(compositeNode.pools || []).length <= 1" :data-pool-delete="i" @click="poolDel(compositeNode, i)">✕</button>
                      </div>
                      <button type="button" class="board-mini-btn w-full justify-center" data-pool-add @click="poolAdd(compositeNode)">＋ 添加泳池</button>
                      <div class="border-t border-surface-100 pt-1.5 space-y-1.5">
                        <div class="text-[10px] font-semibold text-gray-500">主标题样式</div>
                        <div class="flex items-center gap-1.5">
                          <label class="flex items-center gap-1 text-[10px] text-gray-500">背景
                            <input type="color" class="board-mini-color" :value="colorInputValue(compositeNode.titleBg || '#ffffff', '#ffffff')" data-pool-title-bg @input="updateSwimlaneField(compositeNode, 'titleBg', $event.target.value)" @change="pushHistory" />
                          </label>
                          <label class="flex items-center gap-1 text-[10px] text-gray-500">字色
                            <input type="color" class="board-mini-color" :value="colorInputValue(compositeNode.titleColor || '#334155', '#334155')" data-pool-title-color @input="updateSwimlaneField(compositeNode, 'titleColor', $event.target.value)" @change="pushHistory" />
                          </label>
                          <label class="flex items-center gap-1 text-[10px] text-gray-500">字号
                            <input type="number" min="8" max="72" step="1" class="board-field-input !w-12" :value="compositeNode.titleFontSize || 14" data-pool-title-size @change="updateSwimlaneField(compositeNode, 'titleFontSize', $event.target.value); pushHistory()" />
                          </label>
                          <button type="button" class="board-mini-btn font-bold" :class="compositeNode.titleBold !== false ? '!bg-primary-50 !text-primary-700' : ''" title="主标题加粗" data-pool-title-bold @click="toggleSwimlaneBold(compositeNode, 'titleBold')">B</button>
                        </div>
                        <div class="text-[10px] font-semibold text-gray-500">泳道表头样式</div>
                        <div class="flex items-center gap-1.5">
                          <label class="flex items-center gap-1 text-[10px] text-gray-500">字色
                            <input type="color" class="board-mini-color" :value="colorInputValue(compositeNode.headerColor || '#334155', '#334155')" data-pool-header-color @input="updateSwimlaneField(compositeNode, 'headerColor', $event.target.value)" @change="pushHistory" />
                          </label>
                          <label class="flex items-center gap-1 text-[10px] text-gray-500">字号
                            <input type="number" min="8" max="72" step="1" class="board-field-input !w-12" :value="compositeNode.headerFontSize || 12" data-pool-header-size @change="updateSwimlaneField(compositeNode, 'headerFontSize', $event.target.value); pushHistory()" />
                          </label>
                          <button type="button" class="board-mini-btn font-bold" :class="compositeNode.headerBold !== false ? '!bg-primary-50 !text-primary-700' : ''" title="泳道表头加粗" data-pool-header-bold @click="toggleSwimlaneBold(compositeNode, 'headerBold')">B</button>
                        </div>
                      </div>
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

              <!-- 泳道快捷工具栏（参考截图：泳道数量 + 操作图标） -->
              <div
                v-if="selectedSwimlane"
                class="board-swimlane-toolbar"
                :style="swimlaneToolbarStyle"
                data-board-swimlane-toolbar
                @pointerdown.stop
              >
                <span class="board-stb-label">泳道</span>
                <button type="button" class="board-stb-btn" title="减少泳道" :disabled="(selectedSwimlane.pools || []).length <= 1" data-swimlane-dec @click="swimlaneDec">▾</button>
                <span class="board-stb-count" data-swimlane-lane-count>{{ (selectedSwimlane.pools || []).length }}</span>
                <button type="button" class="board-stb-btn" title="增加泳道" data-swimlane-inc @click="swimlaneInc">▴</button>
                <span class="board-stb-sep"></span>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="均分泳道" data-swimlane-equalize @click="swimlaneEqualize">均分</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="切换纵向 / 横向泳道" data-swimlane-orientation @click="toggleSwimlaneOrientation">{{ selectedSwimlane.kind === 'swimlane_h' ? '纵向' : '横向' }}</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="编辑主标题" data-swimlane-edit-title @click="startSwimlaneTitleEdit(selectedSwimlane)">主</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" :class="selectedSwimlane.titleHidden ? 'line-through opacity-60' : ''" title="显示 / 隐藏主标题" data-swimlane-toggle-title @click="toggleSwimlaneTitle(selectedSwimlane)">{{ selectedSwimlane.titleHidden ? '隐' : '显' }}</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="编辑选中泳池文字" data-swimlane-edit-name @click="startLaneEdit(selectedSwimlane, selectedSwimlanePoolIndex)">A</button>
                <label class="board-tb-color" title="选中泳池背景色（含表头与画布）">
                  <input type="color" :value="colorInputValue(selectedSwimlanePool?.color || '#4f46e5', '#4f46e5')" data-swimlane-pool-color @input="updatePool(selectedSwimlane, selectedSwimlanePoolIndex, 'color', $event.target.value)" @change="pushHistory" />
                </label>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="重置选中泳池背景色" data-swimlane-pool-color-reset @click="resetPoolColor(selectedSwimlane)">␡</button>
                <label class="board-tb-color" title="主标题区域背景色">
                  <input type="color" :value="colorInputValue(selectedSwimlane.titleBg || '#ffffff', '#ffffff')" data-swimlane-title-bg @input="updateSwimlaneField(selectedSwimlane, 'titleBg', $event.target.value)" @change="pushHistory" />
                </label>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="泳道更多设置（主标题/表头样式）" data-swimlane-open-editor @click="openCompositeEditor(selectedSwimlane)">⚙</button>
              </div>

              <!-- 泳道标题内联文字编辑框 -->
              <input
                v-if="laneEdit.active"
                ref="laneEditInputEl"
                v-model="laneDraft"
                type="text"
                maxlength="40"
                class="board-lane-editor"
                :style="laneEditStyle"
                data-board-lane-editor
                :data-swimlane-title-editor="laneEdit.field === 'title' ? 'true' : undefined"
                @pointerdown.stop
                @dblclick.stop
                @keydown.stop
                @keydown.enter.prevent="commitLaneEdit"
                @keydown.esc.prevent="cancelLaneEdit"
                @blur="commitLaneEdit"
              />

              <!-- 表格快捷工具栏：选中区域时弹出的上下文工具栏 -->
              <div
                v-if="selectedTable && tableCellSel.active"
                class="board-table-toolbar bt-context-bar"
                :style="tableToolbarStyle"
                data-board-table-toolbar
                @pointerdown.stop
              >
                <!-- 文字控制区 -->
                <select class="bt-fsel" title="字体" data-bt-font :value="tableSelectedStyleValue('fontFamily', '')" @change="tableApplyStyle('fontFamily', $event.target.value || null)">
                  <option value="">字体</option>
                  <option v-for="f in BOARD_FONT_FAMILIES" :key="f.id" :value="f.id">{{ f.label }}</option>
                </select>
                <select class="bt-fsize" title="字号" data-bt-size :value="tableSelectedStyleValue('fontSize', '')" @change="tableApplyStyle('fontSize', Number($event.target.value) || null)">
                  <option value="">字号</option>
                  <option v-for="s2 in [10,11,12,14,16,18,20,24,28,32]" :key="s2" :value="s2">{{ s2 }}</option>
                </select>
                <button type="button" class="board-stb-btn font-bold" :class="tableStyleActive('bold') ? 'is-active' : ''" title="加粗" data-bt-bold @click="tableToggleStyle('bold')">B</button>
                <button type="button" class="board-stb-btn italic" :class="tableStyleActive('italic') ? 'is-active' : ''" title="斜体" data-bt-italic @click="tableToggleStyle('italic')">I</button>
                <button type="button" class="board-stb-btn underline" :class="tableStyleActive('underline') ? 'is-active' : ''" title="下划线" data-bt-underline @click="tableToggleStyle('underline')">U</button>
                <button type="button" class="board-stb-btn line-through" :class="tableStyleActive('strike') ? 'is-active' : ''" title="删除线" data-bt-strike @click="tableToggleStyle('strike')">S</button>
                <label class="board-tb-color" title="文字颜色"><input type="color" :value="colorInputValue(tableSelectedStyleValue('color', '#1e293b'), '#1e293b')" data-bt-color @input="tableApplyStyle('color', $event.target.value, false)" @change="pushHistory" /></label>
                <label class="board-tb-color" title="单元格背景色（作用于选中单元格）"><input type="color" :value="colorInputValue(tableSelectedStyleValue('bg', '#ffffff'), '#ffffff')" data-bt-bg @input="tableApplyStyle('bg', $event.target.value, false)" @change="pushHistory" /></label>
                <select class="bt-fsel bt-align" title="对齐方式" data-bt-align :value="tableSelectedStyleValue('align', 'left')" @change="tableApplyStyle('align', $event.target.value || null)">
                  <option value="left">左对齐</option>
                  <option value="center">居中</option>
                  <option value="right">右对齐</option>
                </select>
                <span class="board-stb-sep"></span>
                <!-- 表格控制区 -->
                <button type="button" class="board-stb-btn !w-auto px-1.5" :disabled="!canTableMerge" title="合并单元格" data-table-merge @click="tableMergeCells">合并</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" :disabled="!canTableSplit" title="拆分单元格" data-table-split @click="tableSplitCell">拆分</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" :class="selectedTable.table?.header ? 'is-active' : ''" title="首行设置为表头" data-table-header @click="tableToggleHeader">表头</button>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="均分列宽" data-bt-equal @click="tableEqualizeSelected">均分</button>
                <button type="button" class="board-stb-btn" title="清除选中区域格式" data-bt-clear @click="tableClearFormat">⌫</button>
                <button type="button" class="board-stb-btn" title="删除选中行" data-bt-delrow @click="tableDelRow(selectedTable)">−行</button>
                <button type="button" class="board-stb-btn" title="删除选中列" data-bt-delcol @click="tableDelCol(selectedTable)">−列</button>
              </div>
              <!-- 表格基础工具栏（无选中时：行列增删 + 颜色） -->
              <div
                v-else-if="selectedTable"
                class="board-table-toolbar"
                :style="tableToolbarStyle"
                data-board-table-toolbar
                @pointerdown.stop
              >
                <span class="board-stb-label">行:</span>
                <button type="button" class="board-stb-btn" title="减少一行" :disabled="(selectedTable.table?.rows || 1) <= 1" data-table-rows-dec @click="tableDelRow(selectedTable)">−</button>
                <span class="board-stb-count" data-table-rows-value>{{ selectedTable.table?.rows || 0 }}</span>
                <button type="button" class="board-stb-btn" title="增加一行" data-table-rows-inc @click="tableAddRow(selectedTable)">＋</button>
                <span class="board-stb-sep"></span>
                <span class="board-stb-label">列:</span>
                <button type="button" class="board-stb-btn" title="减少一列" :disabled="(selectedTable.table?.cols || 1) <= 1" data-table-cols-dec @click="tableDelCol(selectedTable)">−</button>
                <span class="board-stb-count" data-table-cols-value>{{ selectedTable.table?.cols || 0 }}</span>
                <button type="button" class="board-stb-btn" title="增加一列" data-table-cols-inc @click="tableAddCol(selectedTable)">＋</button>
                <span class="board-stb-sep"></span>
                <button type="button" class="board-stb-btn !w-auto px-1.5" title="首行设置为表头" data-table-header @click="tableToggleHeader">表头</button>
              </div>

              <!-- 单元格 "/" 快捷菜单 -->
              <div
                v-if="tableSlash.active"
                class="bt-slash-menu"
                :style="{ left: tableSlash.x + 'px', top: tableSlash.y + 'px' }"
                data-bt-slash-menu
                @pointerdown.stop
              >
                <div class="px-2 py-1 text-[10px] text-gray-400">输入文字或 '/' 插入</div>
                <button type="button" class="board-dropdown-item" data-bt-slash-text @click="tableSlashInsert('文本')">🅣 文本</button>
                <button type="button" class="board-dropdown-item" data-bt-slash-row @click="tableSlashInsert('行')">＋ 插入行</button>
                <button type="button" class="board-dropdown-item" data-bt-slash-col @click="tableSlashInsert('列')">＋ 插入列</button>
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
                  <span v-else-if="selectedEdge" class="text-[10px] text-gray-400">{{ selectedEdge.routing || 'elbow' }}</span>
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
                <template v-if="selectedLineNode">
                  <div class="p-3 space-y-3" data-board-line-panel>
                    <div v-if="selectedLineNode.locked" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-700">
                      <span>🔒 已锁定，不可编辑</span>
                      <button type="button" class="board-mini-btn" data-board-unlock-button @click="toggleLockSelection(false)">解锁</button>
                    </div>
                    <label class="block">
                      <span class="board-field-label">连线文字</span>
                      <input
                        :value="selectedLineNode.label || ''"
                        type="text"
                        maxlength="60"
                        placeholder="可选标签"
                        class="board-field-input"
                        :disabled="selectedLineNode.locked"
                        data-board-line-label-input
                        data-board-edge-label-input
                        @input="onLineNodeLabelInput"
                        @change="pushHistory"
                      />
                    </label>
                    <label class="block">
                      <span class="board-field-label">连线样式</span>
                      <select
                        class="board-field-select"
                        :value="lineNodeRoutingValue"
                        :disabled="selectedLineNode.locked"
                        data-board-line-routing
                        data-board-edge-routing
                        @change="applyLineNodeRouting($event.target.value)"
                      >
                        <option value="curve">曲线</option>
                        <option value="straight">直线</option>
                        <option value="elbow">折线</option>
                      </select>
                    </label>
                    <div class="block">
                      <span class="board-field-label">线条类型</span>
                      <div class="relative" data-board-dropdown>
                        <button
                          type="button"
                          class="board-field-select flex items-center justify-between w-full"
                          :disabled="selectedLineNode.locked"
                          data-board-line-linestyle-trigger
                          data-board-edge-linestyle-trigger
                          @pointerdown.stop
                          @click.stop="toggleDropdown('lineNodeLineStyle')"
                        >
                          <svg class="w-7 h-3 shrink-0" viewBox="0 0 36 8" aria-hidden="true"><line x1="2" y1="4" x2="34" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="lineStyleDash(lineNodeLineStyleId)" :stroke-linecap="lineNodeLineStyleId === 'dotted' ? 'round' : 'butt'" /></svg>
                          <span class="flex-1 text-left ml-1">{{ lineStyleLabel(lineNodeLineStyleId) }}</span>
                          <span class="text-gray-400">▾</span>
                        </button>
                        <div v-if="openDropdown === 'lineNodeLineStyle'" class="board-dropdown-menu left-0 right-0" data-board-line-linestyle-menu data-board-edge-linestyle-menu @click.stop>
                          <button
                            v-for="ls in BOARD_LINE_STYLES"
                            :key="'lnls-' + ls.id"
                            type="button"
                            class="board-dropdown-item gap-2"
                            :class="lineNodeLineStyleId === ls.id ? 'is-active' : ''"
                            :data-board-node-linestyle="ls.id"
                            :data-board-edge-linestyle-option="ls.id"
                            @click="applyLineNodeLineStyle(ls.id)"
                          >
                            <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 8" aria-hidden="true"><line x1="2" y1="4" x2="38" y2="4" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="ls.dash" :stroke-linecap="ls.id === 'dotted' ? 'round' : 'butt'" /></svg>
                            <span>{{ ls.label }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    <label class="block">
                      <span class="board-field-label">颜色</span>
                      <input
                        type="color"
                        class="board-color-input"
                        :disabled="selectedLineNode.locked"
                        :value="colorInputValue(selectedLineNode.stroke || '#64748b', '#64748b')"
                        data-board-line-color
                        data-board-edge-color
                        @input="onLineNodeColorInput"
                        @change="pushHistory"
                      />
                    </label>
                    <div class="flex flex-wrap items-center gap-3 text-[11px] text-gray-600">
                      <label class="flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" class="accent-primary-600" :checked="selectedLineNode.arrowStart === true" :disabled="selectedLineNode.locked" data-board-line-arrow-start data-board-edge-arrow-start @change="onLineNodeFlagChange('arrowStart', $event.target.checked)" />
                        起点箭头
                      </label>
                      <label class="flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" class="accent-primary-600" :checked="selectedLineNode.arrowEnd === true || (selectedLineNode.arrowEnd !== false && !!selectedLineNode.uml)" :disabled="selectedLineNode.locked" data-board-line-arrow-end data-board-edge-arrow-end @change="onLineNodeFlagChange('arrowEnd', $event.target.checked)" />
                        终点箭头
                      </label>
                    </div>
                    <p class="text-[10px] text-gray-400 leading-4">拖动两端端点可吸附连接图形；起点与终点分别连接图形后自动转为普通连线，可继续拖动路径、重连与切换路由。</p>
                    <div class="pt-1">
                      <button type="button" class="board-tool-btn board-tool-danger w-full justify-center !text-[11px]" :disabled="selectedLineNode.locked" data-board-line-delete data-board-edge-delete data-board-delete-panel @click="deleteSelection">🗑 删除连线</button>
                    </div>
                  </div>
                </template>
                <template v-else-if="selectedNode">
                  <div class="p-3 space-y-3">
                    <div v-if="selectedNode.locked" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-700">
                      <span>🔒 已锁定，不可编辑</span>
                      <button type="button" class="board-mini-btn" data-board-unlock-button @click="toggleLockSelection(false)">解锁</button>
                    </div>

                    <label v-if="!isCompositeNode(selectedNode) && !isDescOnlyKind(selectedNode)" class="block">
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

                    <!-- 四周附属描述文字（与图形同层，随图形移动缩放） -->
                    <div class="board-desc-fields">
                      <span class="board-field-label">附属描述文字（图形四周）</span>
                      <label v-for="side in [['top','上'],['right','右'],['bottom','下'],['left','左']]" :key="side[0]" class="flex items-center gap-1.5">
                        <span class="w-4 shrink-0 text-[10px] text-gray-400">{{ side[1] }}</span>
                        <input
                          type="text"
                          maxlength="120"
                          class="board-field-input !h-7"
                          :value="descValue(selectedNode, side[0])"
                          :disabled="selectedNode.locked"
                          :data-board-desc-field="side[0]"
                          :placeholder="`添加${side[1]}方描述`"
                          @input="updateDescField(selectedNode, side[0], $event.target.value)"
                          @change="pushHistory"
                        />
                      </label>
                    </div>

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
                      <div class="grid grid-cols-[1fr_86px] gap-2">
                        <div class="min-w-0">
                          <span class="board-field-label">字体</span>
                          <div class="relative" data-board-dropdown>
                            <button
                              type="button"
                              class="board-field-select board-select-clean flex items-center justify-between w-full"
                              :disabled="selectedNode.locked"
                              data-board-fontfamily-trigger
                              @pointerdown.stop
                              @click.stop="toggleDropdown('fontFamily')"
                            >
                              <span class="truncate">{{ fontFamilyLabel(primaryStyle?.fontFamily) }}</span>
                              <span class="text-gray-300 ml-1 text-[9px]">▾</span>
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
                              class="board-field-select board-select-clean flex items-center justify-between w-full"
                              :disabled="selectedNode.locked"
                              data-board-fontsize-trigger
                              @pointerdown.stop
                              @click.stop="toggleDropdown('fontSize')"
                            >
                              <span>{{ primaryStyle?.fontSize || 14 }}px</span>
                              <span class="text-gray-300 ml-1 text-[9px]">▾</span>
                            </button>
                            <div v-if="openDropdown === 'fontSize'" class="board-dropdown-menu left-0 right-0 max-h-56 overflow-y-auto" data-board-fontsize-menu @click.stop>
                              <button v-for="size in FONT_SIZES" :key="size" type="button" class="board-dropdown-item" :class="primaryStyle?.fontSize === size ? 'is-active' : ''" :data-board-fontsize-option="size" @click="chooseFontSize(size)">{{ size }}px</button>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center gap-1">
                        <button type="button" class="board-fmt-btn flex-1 justify-center font-bold" :class="allSelectedFlag('bold') ? 'is-active' : ''" :disabled="!writableSelection" data-board-bold @click="toggleNodeFlag('bold')">B</button>
                        <button type="button" class="board-fmt-btn flex-1 justify-center italic" :class="allSelectedFlag('italic') ? 'is-active' : ''" :disabled="!writableSelection" data-board-italic @click="toggleNodeFlag('italic')">I</button>
                        <button type="button" class="board-fmt-btn flex-1 justify-center underline" :class="allSelectedFlag('underline') ? 'is-active' : ''" :disabled="!writableSelection" data-board-underline @click="toggleNodeFlag('underline')">U</button>
                        <label class="board-color-tool !h-7 !w-9" title="字体颜色">
                          <span class="board-color-letter" :style="{ borderBottomColor: colorInputValue(nodeResolvedStyle(selectedNode).textColor, '#1e293b') }">A</span>
                          <input type="color" class="board-color-tool-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).textColor, '#1e293b')" data-board-color-text @input="onNodeColorInput('textColor', $event)" @change="pushHistory" />
                        </label>
                      </div>

                      <div>
                        <span class="board-field-label">排版与间距</span>
                        <div class="relative" data-board-dropdown>
                          <button type="button" class="board-field-select board-select-clean flex items-center justify-between w-full" :disabled="selectedNode.locked" data-board-typography-trigger @click.stop="toggleDropdown('panelTypography')">
                            <span class="truncate">{{ primaryStyle?.textAlign === 'left' ? '左对齐' : primaryStyle?.textAlign === 'right' ? '右对齐' : '居中' }} · 行高 {{ primaryStyle?.lineHeight ?? 1.3 }} · 间距 {{ primaryStyle?.letterSpacing ?? 0 }}</span>
                            <span class="text-gray-300 ml-1 text-[9px]">▾</span>
                          </button>
                          <div v-if="openDropdown === 'panelTypography'" class="board-panel-inline-menu mt-1.5 space-y-2.5" data-board-typography-menu @click.stop>
                            <div>
                              <div class="board-field-label">对齐方式</div>
                              <div class="grid grid-cols-3 gap-1">
                                <button v-for="al in BOARD_TEXT_ALIGNS" :key="al.id" type="button" class="board-fmt-btn justify-center" :class="primaryStyle?.textAlign === al.id ? 'is-active' : ''" :data-board-align="al.id" @click="setTextAlign(al.id)">{{ al.label }}</button>
                              </div>
                            </div>
                            <div>
                              <div class="board-field-label">文本方向</div>
                              <div class="grid grid-cols-2 gap-1">
                                <button type="button" class="board-fmt-btn justify-center" :class="primaryStyle?.textDir !== 'vertical' ? 'is-active' : ''" data-board-text-dir="horizontal" @click="setTextDir('horizontal')">横排</button>
                                <button type="button" class="board-fmt-btn justify-center" :class="primaryStyle?.textDir === 'vertical' ? 'is-active' : ''" data-board-text-dir="vertical" @click="setTextDir('vertical')">竖排</button>
                              </div>
                            </div>
                            <div class="grid grid-cols-2 gap-2">
                              <label class="block">
                                <span class="board-field-label">行高</span>
                                <input type="number" min="0.8" max="3" step="0.1" class="board-field-input !px-1.5" :disabled="selectedNode.locked" :value="nodeResolvedStyle(selectedNode).lineHeight" data-board-line-height @input="onNodeNumberInput('lineHeight', $event)" @change="pushHistory" />
                              </label>
                              <label class="block">
                                <span class="board-field-label">字间距</span>
                                <input type="number" min="-4" max="20" step="0.5" class="board-field-input !px-1.5" :disabled="selectedNode.locked" :value="nodeResolvedStyle(selectedNode).letterSpacing" data-board-letter-spacing @input="onNodeNumberInput('letterSpacing', $event)" @change="pushHistory" />
                              </label>
                            </div>
                            <label class="flex items-center justify-between text-[11px] text-gray-500">
                              <span>文字背景</span>
                              <input type="color" class="board-mini-color" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).textBg || '#ffffff', '#ffffff')" data-board-color-text-bg @input="onNodeColorInput('textBg', $event)" @change="pushHistory" />
                            </label>
                          </div>
                        </div>
                      </div>

                      <div class="grid grid-cols-2 gap-2">
                        <label class="board-panel-color">
                          <span class="board-field-label">填充</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).fill, '#ffffff')" data-board-color-fill @input="onNodeColorInput('fill', $event)" @change="pushHistory" />
                        </label>
                        <label class="board-panel-color">
                          <span class="board-field-label">边框</span>
                          <input type="color" class="board-color-input" :disabled="selectedNode.locked" :value="colorInputValue(nodeResolvedStyle(selectedNode).stroke, '#4f46e5')" data-board-color-stroke @input="onNodeColorInput('stroke', $event)" @change="pushHistory" />
                        </label>
                      </div>

                      <!-- 水平/垂直分割线：线条样式 -->
                      <div v-if="NODE_LINE_STYLE_KINDS.includes(shapeKindOf(selectedNode))">
                        <span class="board-field-label">线条样式</span>
                        <div class="grid grid-cols-3 gap-1.5 mt-1">
                          <button
                            v-for="ls in BOARD_LINE_STYLES"
                            :key="'nl-' + ls.id"
                            type="button"
                            class="board-mini-btn justify-center"
                            :class="(selectedNode.lineStyle || 'solid') === ls.id ? '!bg-primary-50 !text-primary-700' : ''"
                            :disabled="selectedNode.locked"
                            :data-board-node-linestyle="ls.id"
                            @click="selectedNode.lineStyle = ls.id; pushHistory()"
                          >{{ ls.label }}</button>
                        </div>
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
                      <label v-if="selectedNode.kind === 'table'" class="board-panel-color mb-2">
                        <span class="board-field-label">单元格背景</span>
                        <input
                          type="color"
                          class="board-color-input"
                          :disabled="selectedNode.locked || !tableSelectionRect()"
                          :title="tableSelectionRect() ? '仅作用于选中单元格' : '先选中表格单元格'"
                          :value="colorInputValue(tableSelectedStyleValue('bg', '#ffffff'), '#ffffff')"
                          data-board-color-fill
                          @input="onNodeColorInput('fill', $event)"
                          @change="pushHistory"
                        />
                      </label>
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
                      <select class="board-field-select" :value="selectedEdge.routing || 'elbow'" data-board-edge-routing @change="onEdgeRoutingChange">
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
                          <div class="board-dropdown-title mt-1 border-t border-surface-100 pt-1">UML 关系</div>
                          <button v-for="us in BOARD_UML_STYLES" :key="'puml-' + us.id" type="button" class="board-dropdown-item gap-2" :class="selectedEdge?.uml === us.id ? 'is-active' : ''" :title="us.hint" :data-board-edge-uml-option="us.id" @click="applyEdgeUml(us.id)">
                            <svg class="w-8 h-3 shrink-0" viewBox="0 0 40 10" aria-hidden="true"><line x1="2" y1="5" x2="32" y2="5" stroke="currentColor" stroke-width="1.4" :stroke-dasharray="us.dash" /><polygon v-if="us.marker === 'triangle-hollow'" points="30,1 39,5 30,9" :fill="isPlain ? '#fff' : 'var(--dr-b-panel, #fff)'" stroke="currentColor" stroke-width="1.2" /><polygon v-else-if="us.marker === 'diamond-hollow'" points="28,5 33,1 39,5 33,9" :fill="isPlain ? '#fff' : 'var(--dr-b-panel, #fff)'" stroke="currentColor" stroke-width="1.2" /><polygon v-else-if="us.marker === 'diamond-filled'" points="28,5 33,1 39,5 33,9" fill="currentColor" /><polyline v-else points="30,2 39,5 30,8" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
                            <span class="flex-1 text-left">{{ us.label }}</span>
                            <span class="text-[9px] text-gray-400 truncate max-w-[90px]">{{ us.hint.split('：')[1] || '' }}</span>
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
                        <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowStart === true" data-board-edge-arrow-start @change="onEdgeFlagChange('arrowStart', $event.target.checked)" />
                        起点箭头
                      </label>
                      <label class="flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowEnd !== false" data-board-edge-arrow-end @change="onEdgeFlagChange('arrowEnd', $event.target.checked)" />
                        终点箭头
                      </label>
                      <span class="text-[10px] text-gray-400">连接图形时箭头由外部指向图形内部</span>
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
                    <p>鼠标悬停图形边缘显示＋号，按住＋号拖到另一图形边缘即可连线；拖拽图形靠近其它图形会显示自动连线虚影。</p>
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
              <g v-if="(isCompositeKind(shapeTip.kind) && !isSwimlaneKind(shapeTip.kind)) || isTableKind(shapeTip.kind)" v-html="palettePreviewInner(shapeTip.kind)"></g>
              <template v-else>
                <path
                  v-for="(p, pi) in shapeIconPaths(shapeTip.kind)"
                  :key="pi"
                  :d="p.d"
                  :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? 'var(--line-strong)' : (isPlain ? 'var(--panel)' : 'var(--dr-b-panel, var(--panel))'))"
                  :stroke="isPlain ? '#475569' : 'var(--dr-b-muted, #475569)'"
                  stroke-width="4"
                  stroke-linejoin="round"
                  :opacity="p.opacity ?? 1"
                />
              </template>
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
              :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? 'var(--line-strong)' : (isPlain ? 'var(--panel)' : 'var(--dr-b-panel, var(--panel))'))"
              :stroke="isPlain ? '#475569' : 'var(--dr-b-muted, #475569)'"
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
          <div class="px-2 pb-1 text-[10px] text-gray-400">选择要新建并自动连接的图形</div>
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
                  <path v-for="(p, pi) in shapeIconPaths(item.id)" :key="pi" :d="p.d" :fill="p.fill === 'none' ? 'none' : (p.fill === 'accent' ? 'var(--line-strong)' : 'var(--panel)')" stroke="var(--muted)" stroke-width="5" stroke-linejoin="round" :opacity="p.opacity ?? 1" />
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
          <div class="board-ctx-sep"></div>
          <button type="button" class="board-ctx-item" data-board-ctx="download-png" :disabled="!local.nodes.length" @click="contextAction('download-png')">⬇ 下载 PNG</button>
          <button type="button" class="board-ctx-item" data-board-ctx="download-svg" :disabled="!local.nodes.length" @click="contextAction('download-svg')">⬇ 下载 SVG</button>
          <button type="button" class="board-ctx-item" data-board-ctx="download-json" :disabled="!local.nodes.length" @click="contextAction('download-json')">⬇ 下载 JSON</button>
        </div>

        <!-- 模板悬停预览卡片（展示模板生成效果） -->
        <div
          v-if="templatePreview.visible"
          class="board-template-preview"
          :style="{ left: templatePreview.x + 'px', top: templatePreview.y + 'px' }"
          data-board-template-preview
        >
          <div class="flex items-center justify-between px-2.5 py-1.5 border-b border-surface-100">
            <span class="text-xs font-semibold text-surface-900">{{ templatePreview.name }}</span>
            <span class="text-[10px] text-gray-400">拖到画布可使用</span>
          </div>
          <div class="board-template-preview-canvas" v-html="templatePreview.svg"></div>
        </div>

        <!-- 拖拽模板到画布的跟随虚影 -->
        <div
          v-if="templateDrag.active && templateDrag.moved"
          class="board-template-ghost"
          :style="{ left: (templateDrag.x + 16) + 'px', top: (templateDrag.y + 16) + 'px' }"
          data-board-template-ghost
        >
          <div class="px-2 py-1 text-[11px] font-medium text-surface-900 border-b border-surface-100">{{ templateDrag.name }}</div>
          <div class="board-template-preview-canvas !max-h-32 !w-44" v-html="templateDrag.svg"></div>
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
import { useDarkroom, setBoardOpen } from '../../composables/useDarkroom'
import {
  BOARD_FONT_FAMILIES,
  BOARD_LINE_STYLES,
  BOARD_SHAPE_GROUPS,
  BOARD_TEMPLATES,
  BOARD_TEXT_ALIGNS,
  BOARD_TEXT_DIRS,
  BOARD_UML_STYLES,
  CHART_KINDS,
  DEFAULT_BOARD_SETTINGS,
  createBoard,
  createBoardShape,
  defaultChart,
  defaultGantt,
  defaultPools,
  defaultTable,
  UML_STRUCTURED_KINDS,
  isLifelineKind,
  lifelineSvgInner,
  defaultUmlData,
  deriveEdgeAnchors,
  edgeAnchorPoint,
  edgeGeoOptions,
  edgeGeometry,
  edgeLineStyle,
  edgeUmlStyle,
  boardNodeHasConnection,
  lineNodeConnectionGeometry,
  lineNodeDashArray,
  lineNodeFreeEndpoints,
  lineNodeHasLink,
  lineNodeArrowFlags,
  lineNodeRenderGeometry,
  lineNodeToEdge,
  nearestAnchorOnNode,
  getBoardTemplate,
  getShapeMeta,
  isCompositeKind,
  isDescOnlyKind,
  isMindKind,
  isSwimlaneKind,
  isTableKind,
  isUmlStructuredKind,
  layoutBoard,
  layoutMindTree,
  mindHiddenIds,
  normalizeBoard,
  normalizeBoardSettings,
  normalizeChart,
  normalizeGantt,
  normalizePools,
  normalizeTable,
  normalizeUmlData,
  tableInsertRow,
  tableInsertCol,
  tableEqualizeCols,
  tableMerge,
  tableSplit,
  resolveNodeStyle,
  themeBoardFill,
  themeBoardStroke,
  themeBoardText,
  themeBoardRole,
  shapeEditorPaths,
  shapeIconPaths,
  shapeKindOf,
  compositeSvgInner,
  computeEdgeBridges,
  swimlaneLayout,
  swimlanePoolIndexAt,
  boardSvg,
  boardToPngBlob,
  boardToSvgText,
  serializeBoard,
} from '../../utils/board'

const { isPlain } = useDarkroom()

const props = defineProps({
  open: { type: Boolean, default: false },
  board: { type: Object, default: null },
  isEdit: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'apply', 'autosave'])

// 共享画板打开状态：主题特效在画板编辑期间全部暂停/禁用
watch(() => props.open, (open) => { setBoardOpen(!!open) }, { immediate: true })

// 六个缩放手柄：四角 + 左右边中点，均用于调整图形长宽
const RESIZE_DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left']
const LAYER_ACTIONS = [
  { id: 'front', label: '置于顶层', icon: '⤒' },
  { id: 'forward', label: '上移一层', icon: '↑' },
  { id: 'backward', label: '下移一层', icon: '↓' },
  { id: 'back', label: '置于底层', icon: '⤓' },
]
const FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 64, 72]
const AUTO_CONNECT_DIST = 40
const EDGE_ROUTINGS = [
  { id: 'elbow', label: '折线' },
  { id: 'curve', label: '曲线' },
  { id: 'straight', label: '直线' },
]
const DEFAULT_EDGE_COLOR = '#64748b'
const DEFAULT_TEXT_COLOR = '#1e293b'
const EDGE_HOVER_IGNORE_SELECTOR = 'textarea, input, button, .resize-handle, .rotate-handle, .add-side-btn, .edge-hover-dot, .mind-collapse-btn, .connect-anchor, .node-label-editor, .node-desc-editor, .swimlane-title-line, .swimlane-sub-line, .swimlane-label-resizer, .lane-resizer, .table-col-resizer, .table-row-resizer, .bt-insert, .bt-col-hot, .bt-row-hot'
const NODE_LINE_STYLE_KINDS = ['lane_divider_h', 'lane_divider_v', 'line']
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
const compositeEditorEl = ref(null)
const labelEditorEl = ref(null)
const edgeLabelInputRef = ref(null)
const edgeLabelEditInputEl = ref(null)
const imageInputEl = ref(null)
const laneEditInputEl = ref(null)
const cellEditInputEl = ref(null)
const descEditorEl = ref(null)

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
  createdIds: [],
  duplicateSourceIds: [],
  preDuplicateSelection: [],
  startX: 0,
  startY: 0,
  moved: false,
  duplicate: false,
  ctrlPending: false,
  collapseId: '',
  grabWorld: null,
})
const resizing = reactive({ active: false, nodeId: '', dir: '', moved: false, startX: 0, startY: 0, orig: null, grabWorld: null })
const rotating = reactive({ active: false, nodeId: '', startAngle: 0, orig: 0, moved: false })
const connecting = reactive({ active: false, from: '', x1: 0, y1: 0, x2: 0, y2: 0 })
const reconnect = reactive({ active: false, edgeIdx: -1, end: 'to', x: 0, y: 0 })
// 独立连接线图形端点拖拽吸附（start/end 分别可连接不同或同一图形）
const lineEndpointDrag = reactive({
  active: false,
  nodeId: '',
  end: 'start',
  x: 0,
  y: 0,
  startX: 0,
  startY: 0,
  moved: false,
  targetId: '',
  anchor: null,
  snapX: 0,
  snapY: 0,
})
// 图形边缘悬停：红色小点 + 大＋号（拖拽拉出连线）
const edgeHover = reactive({ active: false, nodeId: '', side: '', t: 0.5 })
// 拖动整条连线调整路径偏移
const edgePathDrag = reactive({ active: false, edgeIdx: -1, startX: 0, startY: 0, origX: 0, origY: 0, had: false, moved: false })
const pointerWorld = reactive({ x: 0, y: 0 })
const pointerClient = reactive({ x: 0, y: 0, seen: false })
const guides = ref([])

const marquee = reactive({ active: false, moved: false, additive: false, startX: 0, startY: 0, curX: 0, curY: 0, baseIds: [] })
const autoConnect = reactive({ active: false, from: '', to: '', d: '' })
const paletteDrag = reactive({ active: false, kind: '', label: '', x: 0, y: 0, startX: 0, startY: 0, moved: false })
const shapeTip = reactive({ visible: false, kind: 'rect', label: '', desc: '', x: 0, y: 0 })
const edgeLabelEdit = reactive({ active: false, edgeIdx: -1, x: 0, y: 0, worldX: 0, worldY: 0 })
const edgeLabelDraft = ref('')
const edgeLabelDrag = reactive({ active: false, edgeIdx: -1, startX: 0, startY: 0, origX: 0, origY: 0, had: false, moved: false })
const sidePicker = reactive({ active: false, nodeId: '', side: 'right', x: 0, y: 0 })
const contextMenu = reactive({ visible: false, x: 0, y: 0, nodeId: '', worldX: 0, worldY: 0 })
const compositeEdit = reactive({
  active: false,
  nodeId: '',
  kind: '',
  pos: null,
  drag: { active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0, hadPos: false, prevPos: null },
})
const compositeEditorSize = reactive({ w: 0, h: 0 })
const plusDrag = reactive({ active: false, nodeId: '', side: '', t: 0.5, hoverMode: false, startX: 0, startY: 0, moved: false })
const laneEdit = reactive({ active: false, nodeId: '', index: -1, field: 'lane', x: 0, y: 0, width: 0, height: 0 })
const laneDraft = ref('')
const laneResize = reactive({ active: false, nodeId: '', index: -1, horizontal: false, startX: 0, orig: [], moved: false })
const labelResize = reactive({ active: false, nodeId: '', startX: 0, orig: 0, origRaw: null, moved: false })
const titleLineDrag = reactive({ active: false, nodeId: '', mode: 'move', startX: 0, startY: 0, orig: { x1: 0.04, x2: 0.96, y: 34 }, origRaw: null, moved: false })
const subLineDrag = reactive({ active: false, nodeId: '', startY: 0, orig: 0, origRaw: null, moved: false })
const cellEdit = reactive({ active: false, nodeId: '', r: -1, c: -1 })
const tableCellSel = reactive({ active: false, nodeId: '', anchorR: -1, anchorC: -1, focusR: -1, focusC: -1, mode: 'cell', multi: [] })
// 富文本 "/" 快捷菜单
const tableSlash = reactive({ active: false, nodeId: '', r: -1, c: -1, x: 0, y: 0 })
// 表格单元格拖选（飞书/Excel 式框选）
const cellDrag = reactive({ active: false, nodeId: '', startX: 0, startY: 0, moved: false, grabWorld: null })
const cellDraft = ref('')
const descEdit = reactive({ active: false, nodeId: '', side: '' })
const descDraft = ref('')
const tableResize = reactive({ active: false, nodeId: '', axis: 'col', boundary: 1, startX: 0, startY: 0, orig: [], moved: false })
const templatePreview = reactive({ visible: false, id: '', name: '', svg: '', x: 0, y: 0 })
const templateDrag = reactive({ active: false, id: '', name: '', svg: '', x: 0, y: 0, startX: 0, startY: 0, moved: false })

const clipboard = ref(null)
const pasteCount = ref(0)

const history = ref([])
const historyIdx = ref(-1)
let addCounter = 0
let lastPanMovedAt = 0
let pendingImagePos = null
let pendingSideImage = null
let suppressCtxUntil = 0
let suppressSideClickUntil = 0
let suppressTemplateClickUntil = 0
let compositeResizeObserver = null
const templatePreviewCache = new Map()
function cancelElementMenu() { /* 菜单延迟已移除，保留空函数兼容调用点 */ }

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
const selectedLineNode = computed(() => {
  const n = selectedNode.value
  return n && shapeKindOf(n) === 'line' ? n : null
})
const hasSelection = computed(() => selectedIds.value.size > 0 || selectedEdgeIdx.value >= 0)
const writableSelection = computed(() => selectedNodes.value.some((n) => !n.locked))
const canDeleteSelection = computed(() => {
  if (selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length) return true
  return selectedNodes.value.some((n) => !n.locked)
})
const primaryNode = computed(() => selectedNode.value || selectedNodes.value[0] || null)
const primaryStyle = computed(() => (primaryNode.value ? styleOf(primaryNode.value) : null))
// 默认样式：未选中任何图形/连线时，格式栏展示并可编辑「新建图形/连线」默认配置
const boardDefaults = computed(() => {
  const d = local.settings?.defaults || {}
  return {
    textFontFamily: d.textFontFamily || '',
    textFontSize: Number(d.textFontSize) || 14,
    textColor: d.textColor || DEFAULT_TEXT_COLOR,
    edgeColor: d.edgeColor || DEFAULT_EDGE_COLOR,
    edgeLineStyle: BOARD_LINE_STYLES.some((l) => l.id === d.edgeLineStyle) ? d.edgeLineStyle : 'solid',
    edgeRouting: ['straight', 'elbow', 'curve'].includes(d.edgeRouting) ? d.edgeRouting : 'elbow',
  }
})
const isDefaultsMode = computed(() => selectedIds.value.size === 0 && selectedEdgeIdx.value < 0)
const textToolbarDisabled = computed(() => !isDefaultsMode.value && !writableTargets().length)
const textToolbarFontFamily = computed(() => (primaryNode.value ? (primaryStyle.value?.fontFamily || '') : boardDefaults.value.textFontFamily))
const textToolbarFontSize = computed(() => (primaryNode.value ? (Number(primaryStyle.value?.fontSize) || 14) : boardDefaults.value.textFontSize))
const textToolbarColor = computed(() => (primaryNode.value ? (primaryStyle.value?.textColor || DEFAULT_TEXT_COLOR) : boardDefaults.value.textColor))
const edgeToolbarColor = computed(() => {
  const edges = targetEdges()
  if (edges.length) return edges[0].color || boardDefaults.value.edgeColor
  return boardDefaults.value.edgeColor
})
const currentEdgeRouting = computed(() => {
  const edges = targetEdges()
  const r = edges.length ? edges[0].routing : boardDefaults.value.edgeRouting
  return ['straight', 'elbow', 'curve'].includes(r) ? r : 'elbow'
})
const panelTitle = computed(() => {
  if (selectedNode.value && shapeKindOf(selectedNode.value) === 'line') return '连线属性'
  if (selectedNode.value) return '节点属性'
  if (selectedEdge.value) return '连线属性'
  if (selectedIds.value.size > 1) return '多选'
  return '画布'
})
const templateConfirmName = computed(() => BOARD_TEMPLATES.find((t) => t.id === templatePending.value)?.name || '')
const currentEdgeLineStyle = computed(() => {
  const edges = targetEdges()
  return edges.length ? edgeLineStyle(edges[0]).id : boardDefaults.value.edgeLineStyle
})
const currentEdgeUml = computed(() => {
  const edges = targetEdges()
  return edges.length ? (edges[0].uml || '') : ''
})
const lineNodeUmlId = computed(() => selectedLineNode.value?.uml || '')
const lineNodeRoutingValue = computed(() => {
  const r = selectedLineNode.value?.routing
  return ['straight', 'elbow', 'curve'].includes(r) ? r : 'elbow'
})
const lineNodeLineStyleId = computed(() => {
  const n = selectedLineNode.value
  if (!n) return 'solid'
  if (BOARD_LINE_STYLES.some((l) => l.id === n.lineStyle)) return n.lineStyle
  if (n.uml) {
    const uml = edgeUmlStyle(n)
    if (uml) return uml.dash ? 'dashed' : 'solid'
  }
  return 'solid'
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
function compositeEditorMetrics() {
  const vpW = viewportEl.value?.clientWidth || 1000
  const vpH = viewportEl.value?.clientHeight || 700
  const w = compositeEditorSize.w || 360
  const h = compositeEditorSize.h || Math.min(360, Math.max(180, Math.round(vpH * 0.5)))
  return { vpW, vpH, w, h }
}
function clampCompositeEditorPos(x, y) {
  const { vpW, vpH, w, h } = compositeEditorMetrics()
  const editorW = compositeEditorEl.value?.offsetWidth || w
  const editorH = compositeEditorEl.value?.offsetHeight || h
  return {
    x: Math.min(Math.max(4, x), Math.max(4, vpW - editorW - 4)),
    y: Math.min(Math.max(4, y), Math.max(4, vpH - editorH - 4)),
  }
}
const compositeEditorStyle = computed(() => {
  const n = compositeNode.value
  if (!n) return {}
  const { vpW, vpH, h: height } = compositeEditorMetrics()
  const maxWidth = Math.max(260, vpW - 16)
  const width = Math.min(Math.max(330, n.w * view.zoom), Math.min(560, maxWidth))
  if (compositeEdit.pos) {
    const left = Math.min(Math.max(4, compositeEdit.pos.x), Math.max(4, vpW - width - 4))
    const top = Math.min(Math.max(4, compositeEdit.pos.y), Math.max(4, vpH - height - 4))
    return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${Math.round(width)}px` }
  }
  // 默认停靠在图形相邻空白区域：右 → 左 → 下 → 上，均放不下时夹紧在视口内
  const nl = view.x + n.x * view.zoom
  const nt = view.y + n.y * view.zoom
  const nr = nl + n.w * view.zoom
  const nb = nt + n.h * view.zoom
  const gap = 14
  let left
  let top
  if (nr + gap + width <= vpW - 8) {
    left = nr + gap
    top = nt
  } else if (nl - gap - width >= 8) {
    left = nl - gap - width
    top = nt
  } else if (nb + gap + height <= vpH - 8) {
    left = nl
    top = nb + gap
  } else if (nt - gap - height >= 8) {
    left = nl
    top = nt - gap - height
  } else {
    left = nr + gap <= vpW - width - 8 ? nr + gap : Math.max(8, vpW - width - 8)
    top = nt
  }
  left = Math.min(Math.max(8, left), Math.max(8, vpW - width - 8))
  top = Math.min(Math.max(8, top), Math.max(8, vpH - height - 8))
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${Math.round(width)}px` }
})

const watermarkDensity = computed(() => Math.min(6, Math.max(1, Number(local.settings.watermark?.density) || 3)))
const watermarkDepth = computed(() => Math.min(0.3, Math.max(0.02, Number(local.settings.watermark?.depth) || 0.07)))
const watermarkCount = computed(() => watermarkDensity.value * Math.max(2, Math.round(watermarkDensity.value * 1.4)))
const watermarkStyle = computed(() => ({
  gridTemplateColumns: `repeat(${watermarkDensity.value}, 1fr)`,
  opacity: String(Math.min(0.35, watermarkDepth.value)),
  gap: `${Math.max(20, 56 - watermarkDensity.value * 5)}px ${Math.max(10, 24 - watermarkDensity.value * 2)}px`,
  color: isPlain.value ? '#0f172a' : themeBoardText('#0f172a', '#0f172a'),
}))
const edgeBridges = computed(() => {
  if (!local.settings.crossLine) return []
  return computeEdgeBridges({ nodes: local.nodes, edges: local.edges, settings: local.settings }, { themed: !isPlain.value })
})
const selectedSwimlane = computed(() => {
  if (selectedIds.value.size !== 1) return null
  const n = selectedNode.value
  return n && !n.locked && isSwimlaneNode(n) ? n : null
})
const selectedSwimlanePoolIndex = ref(0)
const selectedSwimlanePool = computed(() => {
  const pools = selectedSwimlane.value?.pools || []
  return pools[selectedSwimlanePoolIndex.value] || pools[0] || null
})
watch(
  () => selectedSwimlane.value?.pools?.length || 0,
  (count) => {
    if (!count) selectedSwimlanePoolIndex.value = 0
    else if (selectedSwimlanePoolIndex.value >= count) selectedSwimlanePoolIndex.value = count - 1
  },
)
function selectedSwimlanePoolRect(n) {
  if (!n || !selectedSwimlane.value || selectedSwimlane.value.id !== n.id) return null
  const lay = swimlaneLayout(n)
  const lane = lay.lanes[selectedSwimlanePoolIndex.value]
  if (!lane) return null
  if (lay.horizontal) {
    const bodyH = Math.max(1, n.h - lay.bodyTop)
    return { left: 0, top: lay.bodyTop + lane.start * bodyH, width: n.w, height: lane.frac * bodyH }
  }
  return { left: lane.start * n.w, top: lay.titleBandH, width: lane.frac * n.w, height: Math.max(1, n.h - lay.titleBandH) }
}
function swimlanePoolSelectedStyle(n) {
  const r = selectedSwimlanePoolRect(n)
  if (!r) return {}
  return {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${Math.max(1, r.width)}px`,
    height: `${Math.max(1, r.height)}px`,
  }
}
const selectedTable = computed(() => {
  if (selectedIds.value.size !== 1) return null
  const n = selectedNode.value
  return n && n.kind === 'table' && n.table ? n : null
})
function nodeScreenRect(n) {
  const vp = viewportEl.value?.getBoundingClientRect()
  if (!vp) return null
  return {
    left: vp.left + view.x + n.x * view.zoom,
    top: vp.top + view.y + n.y * view.zoom,
    vpLeft: vp.left,
    vpTop: vp.top,
    width: n.w * view.zoom,
    height: n.h * view.zoom,
    vpWidth: vp.width,
    vpHeight: vp.height,
  }
}
const swimlaneToolbarStyle = computed(() => {
  const n = selectedSwimlane.value
  if (!n) return {}
  const r = nodeScreenRect(n)
  if (!r) return {}
  const width = 366
  const relLeft = Math.min(Math.max(8, r.left - r.vpLeft), Math.max(8, r.vpWidth - width - 8))
  const relTop = Math.max(8, r.top - r.vpTop - 42)
  return { left: `${Math.round(relLeft)}px`, top: `${Math.round(relTop)}px` }
})
const edgeHoverStyle = computed(() => {
  if (!edgeHover.active) return {}
  const n = local.nodes.find((x) => x.id === edgeHover.nodeId)
  if (!n) return {}
  const lp = anchorLocalPoint(n, { side: edgeHover.side, t: edgeHover.t })
  const gap = 18 / Math.max(0.25, view.zoom)
  const plusSize = 26 / Math.max(0.25, view.zoom)
  return {
    left: `${lp.x + lp.nx * gap - plusSize / 2}px`,
    top: `${lp.y + lp.ny * gap - plusSize / 2}px`,
    width: `${plusSize}px`,
    height: `${plusSize}px`,
    fontSize: `${Math.round(18 / Math.max(0.6, view.zoom))}px`,
  }
})
const edgeHoverDotStyle = computed(() => {
  if (!edgeHover.active) return {}
  const n = local.nodes.find((x) => x.id === edgeHover.nodeId)
  if (!n) return {}
  const lp = anchorLocalPoint(n, { side: edgeHover.side, t: edgeHover.t })
  const size = 8 / Math.max(0.25, view.zoom)
  return {
    left: `${lp.x - size / 2}px`,
    top: `${lp.y - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  }
})
const tableToolbarStyle = computed(() => {
  const n = selectedTable.value
  if (!n) return {}
  const r = nodeScreenRect(n)
  if (!r) return {}
  const width = tableCellSel.active ? 650 : 330
  const relLeft = Math.min(Math.max(8, r.left - r.vpLeft), Math.max(8, r.vpWidth - width - 8))
  // 悬浮菜单放于表格上方足够距离，避免遮挡顶部缩放手柄与旋转按钮
  const relTop = Math.max(8, r.top - r.vpTop - 58)
  return { left: `${Math.round(relLeft)}px`, top: `${Math.round(relTop)}px` }
})
const laneEditStyle = computed(() => ({
  left: `${Math.round(laneEdit.x)}px`,
  top: `${Math.round(laneEdit.y)}px`,
  width: `${Math.max(48, Math.round(laneEdit.width))}px`,
  height: `${Math.max(24, Math.round(laneEdit.height))}px`,
}))

function styleOf(n) {
  return resolveNodeStyle(n, { depth: depthMap.value[n.id] || 0 })
}
function isSwimlaneNode(n) {
  return isSwimlaneKind(n?.kind)
}
function isSpecialShape(n) {
  return !isCompositeKind(n.kind) && shapeEditorPaths(n).length > 0
}
function isLineNode(n) {
  return !!n && shapeKindOf(n) === 'line'
}
function isLinkedLineNode(n) {
  return isLineNode(n) && lineNodeHasLink(n)
}
function isLineLinkTarget(n, excludeId = '') {
  if (!n || n.id === excludeId) return false
  const shape = shapeKindOf(n)
  if (shape === 'line' || shape === 'lane_divider_h' || shape === 'lane_divider_v') return false
  if (isMindKind(n)) return false
  return true
}
function isCompositeNode(n) {
  return isCompositeKind(n.kind)
}
/** 图形库预览：复合图形（泳道 / 泳池等）改用与画布一致的渲染器，修复预览与拖入后不一致 */
const previewCache = new Map()
function palettePreviewInner(kind) {
  const themed = !isPlain.value
  const key = `${kind}|${themed ? 't' : 'p'}`
  if (previewCache.has(key)) return previewCache.get(key)
  let svg = ''
  if ((isCompositeKind(kind) && !isSwimlaneKind(kind)) || isTableKind(kind)) {
    try {
      const node = createBoardShape(kind, 0, 0)
      node.w = 100
      node.h = 100
      node.swimlaneTitle = ''
      svg = compositeSvgInner(node, resolveNodeStyle(node), { themed })
    } catch (_) {
      svg = ''
    }
  }
  previewCache.set(key, svg)
  return svg
}
function isChartKind(kind) {
  return CHART_KINDS.includes(shapeKindOf(kind))
}
function shapePathsFor(n) {
  return shapeEditorPaths(n)
}
function compositeInner(n) {
  return compositeSvgInner(n, styleOf(n), { themed: !isPlain.value })
}
function pathFill(n, p) {
  const st = styleOf(n)
  if (p.fill === 'none') return 'none'
  if (p.fill === 'accent') return themedStroke(st)
  return themedFill(n, st)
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
    return { backgroundColor: s.bgColor || 'var(--dr-board-bg, #ffffff)', backgroundImage: 'none' }
  }
  return {
    backgroundColor: s.bgColor || 'var(--dr-board-bg, #ffffff)',
    backgroundImage: 'radial-gradient(circle, var(--dr-board-grid, #cbd5e1) 1px, transparent 1px)',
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
function nodeStyle(n, index = 0) {
  // 显式层级：后加入/置顶的节点 zIndex 更高，确保层级调整真实生效
  const style = { left: `${n.x}px`, top: `${n.y}px`, width: `${n.w}px`, height: `${n.h}px`, zIndex: 2 + Number(index || 0) }
  if (Number(n.rotation)) style.transform = `rotate(${n.rotation}deg)`
  return style
}
function nodeResolvedStyle(n) {
  return styleOf(n)
}
/* 主题适配：非朴素主题下，默认浅色节点（白底 / 近白底）与深色文字映射到主题面板与正文色；
   用户自定义的彩色节点保持原色，不破坏内容语义 */
const LIGHT_NEUTRAL = new Set(['#ffffff', '#fff', '#f8fafc', '#f9fafb', '#f5f7fb', '#eef2f7', '#f1f5f9', '#e2e8f0'])
const LIGHT_STROKE = new Set(['#cbd5e1', '#e2e8f0', '#e5e7eb', '#d1d5db', '#94a3b8'])
function isLightNeutralFill(fill) { return LIGHT_NEUTRAL.has(String(fill || '').toLowerCase()) }
function themedFill(n, st) {
  if (isPlain.value) return st.fill === 'transparent' ? 'transparent' : st.fill
  return themeBoardFill(st.fill, '#ffffff')
}
function themedStroke(st) {
  if (isPlain.value) return st.stroke
  return themeBoardStroke(st.stroke, '#cbd5e1')
}
/** 节点文字色：浅中性/透明底随主题映射为正文色；显式彩色（或浅彩）底保留原文字色确保可读 */
function nodeLabelColor(st) {
  if (isPlain.value) return st.textColor
  const fill = String(st.fill || '').toLowerCase()
  const neutral = fill === 'transparent' || isLightNeutralFill(fill)
  if (!neutral) return st.textColor
  return themeBoardText(st.textColor, '#1e293b')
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
    background: themedFill(n, st),
    borderColor: themedStroke(st),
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
  const labelColor = nodeLabelColor(st)
  const style = {
    color: labelColor,
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
    fontFamily: st.fontFamily ? `'${st.fontFamily}', 'PingFang SC', 'Microsoft YaHei', sans-serif` : 'inherit',
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: st.underline ? 'underline' : 'none',
    textAlign: st.textAlign,
    lineHeight: String(st.lineHeight),
    letterSpacing: st.letterSpacing ? `${st.letterSpacing}px` : undefined,
    background: st.textBg ? (isPlain.value ? st.textBg : themeBoardFill(st.textBg, '#ffffff')) : 'transparent',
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
  const maxChars = Math.max(1, ...lines.map((l) => [...l].length))
  const spacing = maxChars > 1 ? st.letterSpacing * (maxChars - 1) : 0
  const shape = shapeKindOf(n)
  const padX = 10
  const padY = 8
  // 编辑框宽度随内容增长，不因图形尺寸而强制换行（保留一个宽松上限避免超屏）
  const vpW = viewportEl.value?.clientWidth || 1000
  const maxW = Math.max(240, Math.min(vpW - 40, 720))
  const width = Math.max(30, Math.min(maxW, Math.ceil(maxUnits * st.fontSize + spacing) + padX))
  const linePx = st.fontSize * st.lineHeight
  const maxH = Math.max(22, n.h - 4)
  const height = Math.max(Math.ceil(linePx) + padY, Math.min(maxH, Math.ceil(lines.length * linePx) + padY))
  const isTextShape = shape === 'text'
  const style = {
    width: `${width}px`,
    height: `${height}px`,
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
    fontFamily: st.fontFamily ? `'${st.fontFamily}', 'PingFang SC', 'Microsoft YaHei', sans-serif` : 'inherit',
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: st.underline ? 'underline' : 'none',
    textAlign: st.textAlign,
    lineHeight: String(st.lineHeight),
    letterSpacing: st.letterSpacing ? `${st.letterSpacing}px` : undefined,
    color: nodeLabelColor(st),
    // 编辑框背景与图形背景保持一致，避免突兀色块
    background: st.textBg
      ? (isPlain.value ? st.textBg : themeBoardFill(st.textBg, '#ffffff'))
      : (st.fill === 'transparent'
        ? (isPlain.value ? 'rgba(255,255,255,0.92)' : 'var(--dr-b-panel, rgba(255,255,255,0.92))')
        : themedFill(n, st)),
  }
  if (st.textDir === 'vertical') style.writingMode = 'vertical-rl'
  // 生命线：编辑框固定在顶部对象框 / 角色区域内，不随整图高度居中
  if (isLifelineKind(n)) {
    const k = Math.max(0.85, Math.min(2.8, (n.w - 8) / 72))
    const figH = shape === 'uml_lifeline' ? 26 : Math.round(40 * k)
    style.left = '4px'
    style.top = '2px'
    style.width = `${Math.max(48, n.w - 8)}px`
    style.height = `${figH}px`
    style.textAlign = 'center'
    style.transform = 'none'
    return style
  }
  // 编辑框尺寸与文字实际显示尺寸一致：文本图形按文字对齐贴边，其余图形居中
  if (isTextShape && st.textAlign === 'left') {
    style.left = '5px'
    style.top = '50%'
    style.transform = 'translateY(-50%)'
  } else if (isTextShape && st.textAlign === 'right') {
    style.right = '5px'
    style.top = '50%'
    style.transform = 'translateY(-50%)'
  } else {
    style.left = '50%'
    style.top = '50%'
    style.transform = 'translate(-50%, -50%)'
  }
  return style
}
function edgeLabelBoxWidth(text) {
  let units = 0
  for (const ch of String(text || '')) units += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return Math.max(28, units * 6.5 + 18)
}
/** 独立连接线 / 分割线：线条样式与 UML 样式的虚线 */
function lineNodeDash(n) {
  const kind = shapeKindOf(n)
  if (kind === 'line') return lineNodeDashArray(n)
  if (NODE_LINE_STYLE_KINDS.includes(kind)) {
    const ls = BOARD_LINE_STYLES.find((l) => l.id === n.lineStyle)
    if (ls) return ls.dash || undefined
    if (n.lineStyle === 'dashed') return '6 4'
  }
  return undefined
}
function lineNodeMarker(n) {
  if (shapeKindOf(n) === 'line' && n.uml) {
    const u = BOARD_UML_STYLES.find((x) => x.id === n.uml)
    if (u) return `board-editor-uml-${u.marker || 'arrow-open'}`
  }
  return 'board-editor-arrow'
}
function lineNodeArrowEndOn(n) {
  return lineNodeArrowFlags(n).end
}
function colorInputValue(color, fallback) {
  const c = String(color || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c
  if (/^#[0-9a-fA-F]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
  return fallback
}

/* ---------- 边视图 ---------- */

/** 思维导图/树形图中被折叠隐藏的后代节点集合 */
const hiddenMindIds = computed(() => {
  const set = new Set()
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const kids = new Map()
  for (const e of local.edges) {
    const f = byId.get(e.from)
    const t = byId.get(e.to)
    if (!f || !t || !isMindKind(f) || !isMindKind(t)) continue
    if (!kids.has(e.from)) kids.set(e.from, [])
    kids.get(e.from).push(e.to)
  }
  const walk = (id) => {
    for (const k of kids.get(id) || []) {
      if (!set.has(k)) { set.add(k); walk(k) }
    }
  }
  for (const n of local.nodes) {
    if (isMindKind(n) && n.collapsed === true) walk(n.id)
  }
  return set
})

const edgeViews = computed(() => {
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const hidden = hiddenMindIds.value
  const out = []
  local.edges.forEach((edge, idx) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return
    const mindEdge = isMindKind(from) && isMindKind(to)
    if (mindEdge && (hidden.has(from.id) || hidden.has(to.id))) return
    const geo = edgeGeometry(from, to, edge.routing || 'elbow', edgeGeoOptions(edge))
    const offX = Number(edge.labelOffset?.x) || 0
    const offY = Number(edge.labelOffset?.y) || 0
    const ls = edgeLineStyle(edge)
    const uml = edgeUmlStyle(edge)
    const umlDash = uml?.dash
    out.push({
      idx,
      edge,
      geo,
      mindEdge,
      mindColor: mindEdge ? (isPlain.value ? (from.stroke || '#94a3b8') : themeBoardStroke(from.stroke || '#94a3b8', '#94a3b8')) : '',
      selected: selectedEdgeIdx.value === idx,
      color: isPlain.value
        ? (edge.color || boardDefaults.value.edgeColor)
        : themeBoardStroke(edge.color || boardDefaults.value.edgeColor, '#64748b'),
      lineStyle: ls,
      umlMarker: uml ? `board-editor-uml-${uml.marker}` : '',
      dasharray: umlDash !== undefined ? umlDash : ls.dash,
      // 普通连线：终点箭头默认开启；起点箭头按连接属性开关（连接图形时由外部指向内部）
      arrowEnd: edge.arrowEnd !== false,
      arrowStart: edge.arrowStart === true,
      labelX: geo.mx + offX,
      labelY: geo.my + offY,
    })
  })
  return out
})
/** 连线层级：与所连接的图形保持一致平级（取连接两端图形中较高的 zIndex） */
const edgeLayers = computed(() => {
  const zById = new Map()
  local.nodes.forEach((n, index) => zById.set(n.id, 2 + Number(index || 0)))
  const grouped = new Map()
  for (const ev of edgeViews.value) {
    const zFrom = zById.get(ev.edge.from) ?? 2
    const zTo = zById.get(ev.edge.to) ?? 2
    const z = Math.max(zFrom, zTo)
    if (!grouped.has(z)) grouped.set(z, [])
    grouped.get(z).push(ev)
  }
  return Array.from(grouped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([z, edges]) => ({ z, edges }))
})
/** 独立连接线图形：自由线与已吸附连线统一按世界坐标生成视图（随图形移动/缩放实时更新） */
const lineLinkViews = computed(() => {
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const out = []
  for (const n of local.nodes) {
    if (!isLineNode(n)) continue
    const geo = lineNodeRenderGeometry(n, byId)
    if (!geo) continue
    const st = styleOf(n)
    const flags = lineNodeArrowFlags(n)
    out.push({
      id: n.id,
      node: n,
      geo,
      selected: selectedIds.value.size === 1 && selectedIds.value.has(n.id) && !editingNodeId.value,
      color: isPlain.value ? (st.stroke || '#64748b') : themeBoardStroke(st.stroke || '#64748b', '#64748b'),
      dasharray: lineNodeDash(n) || undefined,
      arrowStart: flags.start,
      arrowEnd: flags.end,
      marker: lineNodeMarker(n),
      label: String(n.label || ''),
      labelX: geo.mx,
      labelY: geo.my,
    })
  }
  return out
})
/** 独立连接线选中时的两个端点拖拽控制点（世界坐标；尺寸随画布缩放反向补偿保证命中） */
const lineNodeHandles = computed(() => {
  const n = selectedLineNode.value
  if (!n || n.locked || editingNodeId.value) return []
  const byId = new Map(local.nodes.map((x) => [x.id, x]))
  const geo = lineNodeRenderGeometry(n, byId) || lineNodeFreeEndpoints(n)
  const z = Math.max(0.25, view.zoom || 1)
  const r = Math.max(3.5, 6 / z)
  const hitR = Math.max(9, 15 / z)
  return [
    { end: 'start', x: geo.start.x, y: geo.start.y, r, hitR },
    { end: 'end', x: geo.end.x, y: geo.end.y, r, hitR },
  ]
})
const lineEndpointPreview = computed(() => {
  if (!lineEndpointDrag.active) return null
  const n = local.nodes.find((x) => x.id === lineEndpointDrag.nodeId)
  if (!n) return null
  const byId = new Map(local.nodes.map((x) => [x.id, x]))
  const geo = lineNodeRenderGeometry(n, byId) || lineNodeFreeEndpoints(n)
  const other = lineEndpointDrag.end === 'start' ? geo.end : geo.start
  const targetPoint = lineEndpointDrag.targetId && lineEndpointDrag.anchor
    ? { x: lineEndpointDrag.snapX, y: lineEndpointDrag.snapY }
    : { x: lineEndpointDrag.x, y: lineEndpointDrag.y }
  return { x1: other.x, y1: other.y, x2: targetPoint.x, y2: targetPoint.y }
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
  const geo = edgeGeometry(from, to, edge.routing || 'elbow', edgeGeoOptions(edge))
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
  scheduleAutoSave()
}

/* ---------- 自动保存：所有操作后防抖静默保存到文档；Ctrl+S 立即保存 ---------- */
let autoSaveTimer = 0
function scheduleAutoSave() {
  if (autoSaveTimer) window.clearTimeout(autoSaveTimer)
  autoSaveTimer = window.setTimeout(() => {
    autoSaveTimer = 0
    autoSave()
  }, 1200)
}
function autoSave() {
  if (autoSaveTimer) { window.clearTimeout(autoSaveTimer); autoSaveTimer = 0 }
  if (!local.nodes.length) return
  if (props.isEdit || props.board?.nodes?.length) emit('autosave', JSON.parse(JSON.stringify(local)))
  else emit('autosave', JSON.parse(JSON.stringify(local)))
}
function onOverlayClick() {
  // 点击画板外遮罩区域：自动关闭（内容已自动保存，不丢数据）
  autoSave()
  emit('close')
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
    edgePathDrag.active = false
    edgePathDrag.edgeIdx = -1
    clearEdgeHover()
    guides.value = []
    clearAutoConnect()
    clampSelectedSwimlanePoolIndex()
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
  for (const k of ['fill', 'stroke', 'textColor', 'textBg', 'fontSize', 'fontFamily', 'bold', 'italic', 'underline', 'textAlign', 'textDir', 'lineHeight', 'letterSpacing', 'lineStyle', 'rotation', 'locked', 'image', 'table', 'chart', 'gantt', 'pools', 'swimlaneTitle', 'titleHidden', 'titleLine', 'headerH', 'labelW', 'desc', 'titleBg', 'titleFontSize', 'titleColor', 'titleBold', 'headerFontSize', 'headerColor', 'headerBold', 'uml', 'arrowStart', 'arrowEnd', 'routing', 'pathOffset', 'linkFrom', 'linkTo']) {
    if (raw[k] !== undefined) node[k] = JSON.parse(JSON.stringify(raw[k]))
  }
  return node
}
function mapEdge(e) {
  const edge = { from: String(e.from), to: String(e.to), label: String(e.label || '') }
  for (const k of ['color', 'dashed', 'arrowStart', 'arrowEnd', 'routing', 'labelOffset', 'lineStyle', 'fromAnchor', 'toAnchor', 'pathOffset']) {
    if (e[k] !== undefined) edge[k] = JSON.parse(JSON.stringify(e[k]))
  }
  return edge
}
/** 兼容旧数据：缺少锚点的连线在加载/插入时锁定一次连接点（side+t），后续移动图形不再重算 */
function lockMissingEdgeAnchors(nodeList, edgeList) {
  const byId = new Map((nodeList || []).map((n) => [n.id, n]))
  for (const edge of edgeList || []) {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) continue
    if (edge.fromAnchor && edge.toAnchor) continue
    const anchors = deriveEdgeAnchors(from, to)
    if (!edge.fromAnchor) edge.fromAnchor = anchors.fromAnchor
    if (!edge.toAnchor) edge.toAnchor = anchors.toAnchor
  }
}
function adoptBoard(raw, { keepSettings = false } = {}) {
  const normalized = normalizeBoard(raw) || normalizeBoard(createBoard('mind'))
  const layout = layoutBoard(normalized)
  local.v = 1
  local.type = layout?.type === 'mind' ? 'mind' : 'flow'
  local.nodes = (layout.nodes || []).map(mapNode)
  local.edges = (layout.edges || []).map(mapEdge)
  lockMissingEdgeAnchors(local.nodes, local.edges)
  if (!keepSettings) local.settings = normalizeBoardSettings(normalized.settings)
}
function resetDraggingState() {
  dragging.active = false
  dragging.primaryId = ''
  dragging.originIds = []
  dragging.origins = {}
  dragging.createdIds = []
  dragging.duplicateSourceIds = []
  dragging.preDuplicateSelection = []
  dragging.startX = 0
  dragging.startY = 0
  dragging.moved = false
  dragging.duplicate = false
  dragging.ctrlPending = false
  dragging.collapseId = ''
  dragging.grabWorld = null
}
function clampSelectedSwimlanePoolIndex() {
  const pools = selectedSwimlane.value?.pools || []
  if (!pools.length) {
    selectedSwimlanePoolIndex.value = 0
    return
  }
  const max = pools.length - 1
  if (!Number.isFinite(selectedSwimlanePoolIndex.value) || selectedSwimlanePoolIndex.value < 0) selectedSwimlanePoolIndex.value = 0
  else if (selectedSwimlanePoolIndex.value > max) selectedSwimlanePoolIndex.value = max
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
  resetDraggingState()
  selectedSwimlanePoolIndex.value = 0
  resizing.active = false
  rotating.active = false
  marquee.active = false
  edgeLabelEdit.active = false
  edgeLabelEdit.edgeIdx = -1
  edgeLabelDrag.active = false
  edgeLabelDrag.edgeIdx = -1
  edgePathDrag.active = false
  edgePathDrag.edgeIdx = -1
  resetLineEndpointDrag()
  edgePathDrag.moved = false
  edgePathDrag.had = false
  clearEdgeHover()
  paletteDrag.active = false
  paletteDrag.moved = false
  autoConnect.active = false
  autoConnect.d = ''
  shapeTip.visible = false
  guides.value = []
  sidePicker.active = false
  contextMenu.visible = false
  compositeEdit.active = false
  plusDrag.active = false
  plusDrag.moved = false
  laneEdit.active = false
  laneEdit.index = -1
  laneEdit.field = 'lane'
  laneResize.active = false
  labelResize.active = false
  titleLineDrag.active = false
  subLineDrag.active = false
  cellEdit.active = false
  cellDrag.active = false
  cellDrag.nodeId = ''
  cellDrag.grabWorld = null
  descEdit.active = false
  descEdit.nodeId = ''
  descEdit.side = ''
  descDraft.value = ''
  tableResize.active = false
  tableCellSel.active = false
  tableCellSel.nodeId = ''
  templatePreview.visible = false
  templateDrag.active = false
  templateDrag.moved = false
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
  if (Date.now() < suppressTemplateClickUntil) return
  hideTemplatePreview()
  openMenu.value = ''
  templatePending.value = id
}
function getTemplatePreviewSvg(id) {
  if (templatePreviewCache.has(id)) return templatePreviewCache.get(id)
  try {
    const board = getBoardTemplate(id)
    board.settings = { ...(board.settings || {}), grid: false, crossLine: false, watermark: { enabled: false, text: '' } }
    const svg = boardSvg(board, { markerId: `tplprev-${id}`, themed: true })
    templatePreviewCache.set(id, svg)
    return svg
  } catch (_) {
    return ''
  }
}
function showTemplatePreview(tpl, event) {
  if (templateDrag.active) return
  const svg = getTemplatePreviewSvg(tpl.id)
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  const w = 272
  const h = 214
  let x = (window.innerWidth || 1280) - w - 12
  let y = 64
  if (rect) {
    x = rect.right + 12
    if (x + w > (window.innerWidth || 1280) - 8) x = Math.max(8, rect.left - w - 12)
    y = Math.min(Math.max(8, rect.top - 8), Math.max(8, (window.innerHeight || 800) - h - 8))
  }
  templatePreview.visible = true
  templatePreview.id = tpl.id
  templatePreview.name = tpl.name
  templatePreview.svg = svg
  templatePreview.x = x
  templatePreview.y = y
}
function hideTemplatePreview() {
  templatePreview.visible = false
}
function onTemplatePointerDown(tpl, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  hideTemplatePreview()
  templateDrag.active = true
  templateDrag.id = tpl.id
  templateDrag.name = tpl.name
  templateDrag.svg = getTemplatePreviewSvg(tpl.id)
  templateDrag.startX = event.clientX
  templateDrag.startY = event.clientY
  templateDrag.x = event.clientX
  templateDrag.y = event.clientY
  templateDrag.moved = false
}
/**
 * 【模板拖拽到画布】把模板中的图形与连线整体插入到当前画布落点位置：
 * - 不覆盖当前画布已有图形（仅点击模板项并确认才会覆盖）；
 * - 所有节点/连线重新生成唯一 id，避免与原画布冲突；
 * - 以落点作为模板内容包围盒左上角，插入后自动选中新增图形并写入撤销历史。
 */
function insertTemplateAt(id, worldPos) {
  const tpl = getBoardTemplate(id)
  const layout = layoutBoard(tpl)
  const tplNodes = (layout.nodes && layout.nodes.length ? layout.nodes : tpl.nodes) || []
  const tplEdges = layout.edges || tpl.edges || []
  if (!tplNodes.length) return
  const minX = Math.min(...tplNodes.map((n) => Number(n.x) || 0))
  const minY = Math.min(...tplNodes.map((n) => Number(n.y) || 0))
  const dx = (Number(worldPos?.x) || 0) - minX
  const dy = (Number(worldPos?.y) || 0) - minY
  const idMap = new Map()
  const newNodes = tplNodes.map((raw) => {
    const copy = JSON.parse(JSON.stringify(raw))
    const nid = newId()
    idMap.set(String(raw.id), nid)
    copy.id = nid
    copy.x = Math.round((Number(raw.x) || 0) + dx)
    copy.y = Math.round((Number(raw.y) || 0) + dy)
    delete copy.depth
    delete copy.lines
    return copy
  })
  const newEdges = tplEdges
    .map((raw) => {
      if (!idMap.has(String(raw.from)) || !idMap.has(String(raw.to))) return null
      const copy = JSON.parse(JSON.stringify(raw))
      copy.from = idMap.get(String(raw.from))
      copy.to = idMap.get(String(raw.to))
      return copy
    })
    .filter(Boolean)
  lockMissingEdgeAnchors(newNodes, newEdges)
  local.nodes.push(...newNodes)
  local.edges.push(...newEdges)
  selectedIds.value = new Set(newNodes.map((n) => n.id))
  selectedEdgeIdx.value = -1
  editingNodeId.value = ''
  compositeEdit.active = false
  hideTemplatePreview()
  openMenu.value = ''
  pushHistory()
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
/* ---------- 连线锚点（任意边缘位置 side+t） ---------- */
function roundAnchorT(t) {
  return Math.min(1, Math.max(0, Math.round((Number(t) || 0) * 1000) / 1000))
}
/** 指针在图形局部坐标系中的位置（考虑旋转与缩放） */
function nodeLocalPoint(n, clientX, clientY) {
  const r = nodeScreenRect(n)
  if (!r) return null
  const dx = clientX - (r.left + r.width / 2)
  const dy = clientY - (r.top + r.height / 2)
  const a = -((Number(n.rotation) || 0) * Math.PI) / 180
  return {
    x: (dx * Math.cos(a) - dy * Math.sin(a)) / view.zoom + n.w / 2,
    y: (dx * Math.sin(a) + dy * Math.cos(a)) / view.zoom + n.h / 2,
  }
}
/** 世界坐标 → 图形最近边缘锚点（任意边缘取最近边，t 为沿边比例 0..1） */
function anchorFromWorldPoint(n, wx, wy) {
  const cx = n.x + n.w / 2
  const cy = n.y + n.h / 2
  const dx = (Number(wx) - cx) / Math.max(1, n.w)
  const dy = (Number(wy) - cy) / Math.max(1, n.h)
  let side = 'right'
  if (Math.abs(dx) >= Math.abs(dy)) side = dx >= 0 ? 'right' : 'left'
  else side = dy >= 0 ? 'bottom' : 'top'
  const lx = Number(wx) - n.x
  const ly = Number(wy) - n.y
  let t = 0.5
  if (side === 'top' || side === 'bottom') t = n.w > 0 ? lx / n.w : 0.5
  else t = n.h > 0 ? ly / n.h : 0.5
  return { side, t: roundAnchorT(Math.min(0.98, Math.max(0.02, t))) }
}
/** 图形边缘（任意位置）锚点的世界坐标 */
function anchorWorldPoint(n, anchor) {
  const p = edgeAnchorPoint(n, anchor)
  if (p) return p
  return anchorPoint(n, anchor?.side || 'right')
}
function anchorLocalPoint(n, anchor) {
  const side = anchor?.side || 'right'
  const t = Number.isFinite(Number(anchor?.t)) ? Math.min(1, Math.max(0, Number(anchor.t))) : 0.5
  if (side === 'top') return { x: t * n.w, y: 0, nx: 0, ny: -1 }
  if (side === 'bottom') return { x: t * n.w, y: n.h, nx: 0, ny: 1 }
  if (side === 'left') return { x: 0, y: t * n.h, nx: -1, ny: 0 }
  return { x: n.w, y: t * n.h, nx: 1, ny: 0 }
}
/** 指针是否悬停在图形任意边缘附近；是则返回 { side, t } */
function hoverEdgeAnchorAt(n, clientX, clientY, marginPx = 16) {
  const p = nodeLocalPoint(n, clientX, clientY)
  if (!p) return null
  const pad = marginPx / view.zoom
  if (p.x < -pad || p.x > n.w + pad || p.y < -pad || p.y > n.h + pad) return null
  const dists = [
    { side: 'top', d: Math.abs(p.y) },
    { side: 'bottom', d: Math.abs(p.y - n.h) },
    { side: 'left', d: Math.abs(p.x) },
    { side: 'right', d: Math.abs(p.x - n.w) },
  ]
  let best = dists[0]
  for (const it of dists) if (it.d < best.d) best = it
  // 角落处距离相等时按指针更接近的轴向稳定选择
  if (best.d > pad) return null
  const t = best.side === 'top' || best.side === 'bottom'
    ? (n.w > 0 ? p.x / n.w : 0.5)
    : (n.h > 0 ? p.y / n.h : 0.5)
  return { side: best.side, t: roundAnchorT(Math.min(0.98, Math.max(0.02, t))) }
}
function clearEdgeHover() {
  if (edgeHover.active) edgeHover.active = false
  edgeHover.nodeId = ''
}
function onNodeEdgeHoverMove(n, event) {
  if (!props.open) return
  if (n.locked || editingNodeId.value === n.id || isMindKind(n) || isLineNode(n)) { clearEdgeHover(); return }
  // 从边缘＋号拖出连线期间保持锚点/＋号显示，避免鼠标移到＋号上或开始拖动时闪烁消失
  if (plusDrag.active && plusDrag.hoverMode) return
  if (dragging.active || resizing.active || rotating.active || panning.active || marquee.active || plusDrag.active || connecting.active || edgePathDrag.active || edgeLabelDrag.active || titleLineDrag.active || subLineDrag.active || laneResize.active || labelResize.active || tableResize.active || cellDrag.active) {
    clearEdgeHover()
    return
  }
  // 指针正悬停在边缘＋号/红点自身时保持当前连接点
  if (event.target?.closest?.('.edge-hover-plus, .edge-hover-dot')) return
  // 交互控件上不显示边缘悬停连接点（四边＋号、缩放手柄、输入框等）
  if (event.target?.closest?.(EDGE_HOVER_IGNORE_SELECTOR)) { clearEdgeHover(); return }
  const hit = hoverEdgeAnchorAt(n, event.clientX, event.clientY)
  if (!hit) { clearEdgeHover(); return }
  edgeHover.active = true
  edgeHover.nodeId = n.id
  edgeHover.side = hit.side
  edgeHover.t = hit.t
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
  if (event.ctrlKey || event.metaKey) {
    zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.1 : 1 / 1.1)
    return
  }
  // Shift + 滚轮：横向滑动画布
  if (event.shiftKey) {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : (event.deltaX || event.deltaY)
    view.x -= delta
    return
  }
  view.x -= event.deltaX
  view.y -= event.deltaY
  repositionContextMenu()
}
/** 右键菜单锚定对应世界坐标：画布平移/缩放时同步重算屏幕位置，避免与图形错位 */
function repositionContextMenu() {
  if (!contextMenu.visible) return
  const vp = viewportEl.value?.getBoundingClientRect()
  if (!vp) return
  const sx = vp.left + view.x + contextMenu.worldX * view.zoom
  const sy = vp.top + view.y + contextMenu.worldY * view.zoom
  if (sx < -40 || sy < -40 || sx > window.innerWidth + 40 || sy > window.innerHeight + 40) {
    contextMenu.visible = false
    return
  }
  contextMenu.x = Math.min(sx, Math.max(8, (window.innerWidth || 1200) - 198))
  contextMenu.y = Math.min(sy, Math.max(8, (window.innerHeight || 800) - 428))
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
  if (target) {
    const id = target.getAttribute('data-board-node') || ''
    return id && id !== excludeId ? id : ''
  }
  // 兜底：释放点落在连线热区/画布 SVG 等非节点元素上时，按世界坐标几何命中
  const w = toWorld(clientX, clientY)
  for (let i = local.nodes.length - 1; i >= 0; i--) {
    const n = local.nodes[i]
    if (n.id === excludeId) continue
    if (w.x >= n.x && w.x <= n.x + n.w && w.y >= n.y && w.y <= n.y + n.h) return n.id
  }
  return ''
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
function onAutoConnectToggle(event) {
  local.settings.autoConnect = !!event.target.checked
  if (!local.settings.autoConnect) clearAutoConnect()
  scheduleAutoSave()
}
function onAutoConnectDistChange(event) {
  const raw = Number(event.target.value)
  if (Number.isFinite(raw)) local.settings.autoConnectDist = Math.min(240, Math.max(8, Math.round(raw)))
  else local.settings.autoConnectDist = 40
  if (event.target) event.target.value = local.settings.autoConnectDist
  scheduleAutoSave()
}
/** 新建连线应用默认样式与锁定锚点（兼容传入的显式锚点） */
function applyDefaultEdge(edge, fromNode, toNode) {
  const d = boardDefaults.value
  if (!edge.color) edge.color = d.edgeColor
  if (!edge.lineStyle) {
    edge.lineStyle = d.edgeLineStyle
    if (['dashed', 'dotted', 'dashdot', 'hand-dashed'].includes(edge.lineStyle)) edge.dashed = true
  }
  if (!edge.routing) edge.routing = d.edgeRouting
  if (fromNode && toNode) {
    if (!edge.fromAnchor || !edge.toAnchor) {
      const anchors = deriveEdgeAnchors(fromNode, toNode)
      if (!edge.fromAnchor) edge.fromAnchor = anchors.fromAnchor
      if (!edge.toAnchor) edge.toAnchor = anchors.toAnchor
    }
  }
  return edge
}
function makeEdge(from, to, extra = {}) {
  const fromNode = local.nodes.find((n) => n.id === from)
  const toNode = local.nodes.find((n) => n.id === to)
  const edge = { from, to, label: '', ...extra }
  return applyDefaultEdge(edge, fromNode, toNode)
}
/** 新建文字图形应用默认字体/字号/文字颜色 */
function applyDefaultTextStyle(node) {
  if (!node) return
  const d = boardDefaults.value
  if (d.textFontFamily) node.fontFamily = d.textFontFamily
  if (d.textFontSize) node.fontSize = d.textFontSize
  if (d.textColor) node.textColor = d.textColor
}
function updateAutoConnect(primaryId) {
  if (!local.settings.autoConnect || dragging.originIds.length !== 1) {
    if (autoConnect.active) clearAutoConnect()
    return
  }
  const from = local.nodes.find((n) => n.id === primaryId)
  if (!from) {
    if (autoConnect.active) clearAutoConnect()
    return
  }
  const NO_AUTO_CONNECT = new Set(['lane_divider_h', 'lane_divider_v', 'line'])
  if (NO_AUTO_CONNECT.has(shapeKindOf(from)) || isMindKind(from)) { if (autoConnect.active) clearAutoConnect(); return }
  // 仅当当前拖拽图形尚无任何连接线（含独立连接线吸附）时才允许靠近自动连线；已有连接线不触发自动靠连
  if (boardNodeHasConnection(local.nodes, local.edges, from.id)) { if (autoConnect.active) clearAutoConnect(); return }
  const maxDist = Math.min(240, Math.max(8, Number(local.settings.autoConnectDist) || AUTO_CONNECT_DIST))
  let best = null
  const vpRect = viewportEl.value?.getBoundingClientRect()
  for (const target of local.nodes) {
    if (target.id === from.id) continue
    if (NO_AUTO_CONNECT.has(shapeKindOf(target)) || isMindKind(target)) continue
    if (target.locked) continue
    if (dragging.originIds.includes(target.id)) continue
    // 目标图形同样要求不存在任何连接线，避免向已有连线图形触发自动连线虚影
    if (boardNodeHasConnection(local.nodes, local.edges, target.id)) continue
    const linked = local.edges.some((e) => (e.from === from.id && e.to === target.id) || (e.from === target.id && e.to === from.id))
    if (linked) continue
    const gapX = Math.max(0, Math.max(from.x - (target.x + target.w), target.x - (from.x + from.w)))
    const gapY = Math.max(0, Math.max(from.y - (target.y + target.h), target.y - (from.y + from.h)))
    // 仅当两者边缘保持间隙且足够接近时才显示连接虚线；重叠/贴合不显示
    if (gapX <= 0 && gapY <= 0) continue
    const dist = Math.hypot(gapX, gapY)
    if (dist <= 0 || dist > maxDist) continue
    // 目标被其它图形覆盖时不显示（目标中心必须可直接命中目标自身）
    if (vpRect) {
      const sx = vpRect.left + view.x + (target.x + target.w / 2) * view.zoom
      const sy = vpRect.top + view.y + (target.y + target.h / 2) * view.zoom
      const hitEl = document.elementFromPoint(sx, sy)
      const hitNode = hitEl?.closest?.('[data-board-node]')
      const hitId = hitNode?.getAttribute('data-board-node') || ''
      if (hitId && hitId !== target.id) continue
    }
    if (!best || dist < best.dist) best = { target, dist }
  }
  if (best) {
    const anchors = deriveEdgeAnchors(from, best.target)
    const geo = edgeGeometry(from, best.target, boardDefaults.value.edgeRouting, {
      fromAnchor: anchors.fromAnchor,
      toAnchor: anchors.toAnchor,
    })
    autoConnect.active = true
    autoConnect.from = from.id
    autoConnect.to = best.target.id
    autoConnect.d = geo.d
  } else if (autoConnect.active) {
    clearAutoConnect()
  }
}
/** 对齐参考线计算（拖拽移动与拖拽缩放共用）：返回吸附/对齐结果 */
function findAlignment(left, right, top, bottom, others) {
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
  return { bestX, bestY }
}
function alignmentGuideLines(bestX, bestY) {
  const gs = []
  if (!bestX && !bestY) return gs
  const all = local.nodes
  if (!all.length) return gs
  const minX = Math.min(...all.map((n) => n.x)) - 28
  const maxX = Math.max(...all.map((n) => n.x + n.w)) + 28
  const minY = Math.min(...all.map((n) => n.y)) - 28
  const maxY = Math.max(...all.map((n) => n.y + n.h)) + 28
  if (bestX) gs.push({ x1: Math.round(bestX.line), y1: minY, x2: Math.round(bestX.line), y2: maxY })
  if (bestY) gs.push({ x1: minX, y1: Math.round(bestY.line), x2: maxX, y2: Math.round(bestY.line) })
  return gs
}
/** 计算任意世界坐标与其余图形的对齐虚线及吸附偏移（拖图形/拖连线共用） */
function computeAlignmentGuides(px, py, excludeIds = []) {
  const excluded = new Set(excludeIds)
  const threshold = 6 / view.zoom
  const others = local.nodes.filter((n) => !excluded.has(n.id))
  let bestX = null
  let bestY = null
  for (const other of others) {
    for (const ox of [other.x, other.x + other.w / 2, other.x + other.w]) {
      const diff = ox - px
      if (Math.abs(diff) <= threshold && (!bestX || Math.abs(diff) < Math.abs(bestX.diff))) bestX = { diff, line: ox }
    }
    for (const oy of [other.y, other.y + other.h / 2, other.y + other.h]) {
      const diff = oy - py
      if (Math.abs(diff) <= threshold && (!bestY || Math.abs(diff) < Math.abs(bestY.diff))) bestY = { diff, line: oy }
    }
  }
  const lines = []
  if (bestX || bestY) {
    const all = local.nodes
    const minX = Math.min(...all.map((n) => n.x)) - 28
    const maxX = Math.max(...all.map((n) => n.x + n.w)) + 28
    const minY = Math.min(...all.map((n) => n.y)) - 28
    const maxY = Math.max(...all.map((n) => n.y + n.h)) + 28
    if (bestX) lines.push({ x1: Math.round(bestX.line), y1: minY, x2: Math.round(bestX.line), y2: maxY })
    if (bestY) lines.push({ x1: minX, y1: Math.round(bestY.line), x2: maxX, y2: Math.round(bestY.line) })
  }
  return { lines, adjX: bestX?.diff || 0, adjY: bestY?.diff || 0 }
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
  const { bestX, bestY } = findAlignment(left, right, top, bottom, others)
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
  guides.value = alignmentGuideLines(bestX, bestY)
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
  cancelElementMenu()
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
  if (tableCellSel.active) tableCellSel.active = false
}
function onNodePointerDown(event, n) {
  cancelElementMenu()
  if (event.target?.closest?.('textarea, input, .resize-handle, .connect-anchor, .rotate-handle, .add-side-btn, .edge-hover-plus, .node-label-editor, .node-desc-editor')) return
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

  resetDraggingState()

  if (n.kind === 'table') {
    const cellEl = event.target?.closest?.('[data-table-cell]')
    if (cellEl) {
      const cellAttr = cellEl.getAttribute('data-table-cell') || ''
      const [cr, cc] = cellAttr.split('-').map(Number)
      if (cellAttr && Number.isFinite(cr) && Number.isFinite(cc)) {
        guides.value = []
        clearAutoConnect()
        if (event.shiftKey && tableCellSel.active && tableCellSel.nodeId === n.id) {
          tableCellSel.focusR = cr
          tableCellSel.focusC = cc
        } else {
          tableCellSel.active = true
          tableCellSel.nodeId = n.id
          tableCellSel.mode = 'cell'
          tableCellSel.multi = []
          tableCellSel.anchorR = cr
          tableCellSel.anchorC = cc
          tableCellSel.focusR = cr
          tableCellSel.focusC = cc
        }
        // 飞书/Excel 式交互：单元格上按下拖动=框选单元格；拖出表格边界远时转为移动整个表格
        cellDrag.active = true
        cellDrag.nodeId = n.id
        cellDrag.startX = event.clientX
        cellDrag.startY = event.clientY
        cellDrag.moved = false
        cellDrag.grabWorld = toWorld(event.clientX, event.clientY)
        // 预置节点拖拽数据：拖出表格时无缝转为移动表格
        dragging.originIds = [n.id]
        dragging.primaryId = n.id
        dragging.origins = { [n.id]: { x: n.x, y: n.y } }
        dragging.ctrlPending = false
        dragging.duplicate = false
        dragging.collapseId = ''
        selectedIds.value = new Set([n.id])
        selectedEdgeIdx.value = -1
        return
      }
    }
  } else if (tableCellSel.active) {
    tableCellSel.active = false
  }

  if (isSwimlaneNode(n)) {
    const r = nodeScreenRect(n)
    if (r) {
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const dx = event.clientX - cx
      const dy = event.clientY - cy
      const a = -((Number(n.rotation) || 0) * Math.PI) / 180
      const localX = (dx * Math.cos(a) - dy * Math.sin(a)) / view.zoom + n.w / 2
      const localY = (dx * Math.sin(a) + dy * Math.cos(a)) / view.zoom + n.h / 2
      const hit = swimlanePoolIndexAt(n, localX, localY)
      if (hit >= 0) selectedSwimlanePoolIndex.value = hit
    }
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
  // 记录按下时的世界坐标：拖拽中滚轮缩放画布时，被拖图形仍严格贴合鼠标指针
  dragging.grabWorld = toWorld(event.clientX, event.clientY)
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
  // 从边缘＋号拖出连线期间保持锚点可见
  if (plusDrag.active && plusDrag.hoverMode && plusDrag.nodeId === n.id) return
  if (edgeHover.nodeId === n.id) clearEdgeHover()
}
function onHoverPlusPointerDown(n, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  hideShapeTip()
  sidePicker.active = false
  const side = edgeHover.side
  const t = edgeHover.t
  // 记录红点位置，拖拽期间保持可见；四边＋号逻辑保留（hoverMode 区分）
  plusDrag.active = true
  plusDrag.nodeId = n.id
  plusDrag.side = side
  plusDrag.t = t
  plusDrag.hoverMode = true
  plusDrag.startX = event.clientX
  plusDrag.startY = event.clientY
  plusDrag.moved = false
  edgeHover.active = true
  edgeHover.nodeId = n.id
  edgeHover.side = side
  edgeHover.t = t
}
function swimlaneScreenLayout(n) {
  const r = nodeScreenRect(n)
  if (!r) return null
  const lay = swimlaneLayout(n)
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    zoom: view.zoom,
    titleBandScreen: lay.titleBandH * view.zoom,
    laneHeaderScreen: lay.laneHeaderH * view.zoom,
    labelWScreen: lay.labelW * view.zoom,
    bodyTopScreen: lay.bodyTop * view.zoom,
    lay,
  }
}
function swimlaneTitleAreaStyle(n) {
  const lay = swimlaneLayout(n)
  return {
    top: '0px',
    left: '0px',
    width: '100%',
    height: `${lay.titleBandH}px`,
  }
}
function swimlaneTitleHandleStyle(n, side) {
  const lay = swimlaneLayout(n)
  return {
    top: `${lay.titleBandH / 2}px`,
    left: `${(side === 'start' ? lay.line.x1 : lay.line.x2) * 100}%`,
  }
}
function swimlaneTitleBottomHandleStyle(n) {
  const lay = swimlaneLayout(n)
  // 分割线左右铺满泳道图形边界（不再只居中在标题线区段，避免高度线偏移出图形）
  return {
    top: `${lay.titleBandH}px`,
    left: '0px',
    right: '0px',
    width: '100%',
  }
}
/** 泳道表头高度拖拽线（bodyTop = 主标题带 + 表头高度），拖动持久保存到 node.headerH */
function swimlaneSubLineStyle(n) {
  const lay = swimlaneLayout(n)
  return {
    top: `${lay.bodyTop}px`,
    left: '2px',
    width: `calc(100% - 4px)`,
  }
}
function startSubLineDrag(n, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  const lay = swimlaneLayout(n)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  subLineDrag.active = true
  subLineDrag.nodeId = n.id
  subLineDrag.startY = event.clientY
  subLineDrag.orig = lay.laneHeaderH
  subLineDrag.origRaw = n.headerH === undefined ? null : n.headerH
  subLineDrag.moved = false
}
function swimlaneLabelResizerStyle(n) {
  const lay = swimlaneLayout(n)
  return {
    left: `${lay.labelW}px`,
    top: `${lay.bodyTop}px`,
    height: `calc(100% - ${lay.bodyTop}px)`,
  }
}
function startLabelResize(n, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const lay = swimlaneLayout(n)
  if (!lay.horizontal) return
  event.stopPropagation()
  event.preventDefault()
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  labelResize.active = true
  labelResize.nodeId = n.id
  labelResize.startX = event.clientX
  labelResize.orig = lay.labelW
  labelResize.origRaw = n.labelW === undefined ? null : n.labelW
  labelResize.moved = false
}
function startTitleAreaDrag(n, mode, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  const lay = swimlaneLayout(n)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  titleLineDrag.active = true
  titleLineDrag.nodeId = n.id
  titleLineDrag.mode = mode
  titleLineDrag.startX = event.clientX
  titleLineDrag.startY = event.clientY
  titleLineDrag.orig = { x1: lay.line.x1, x2: lay.line.x2, y: lay.titleBandH }
  titleLineDrag.origRaw = n.titleLine && typeof n.titleLine === 'object' ? JSON.parse(JSON.stringify(n.titleLine)) : null
  titleLineDrag.moved = false
}
function swimlaneLaneDividers(n) {
  const lay = swimlaneLayout(n)
  const bodyH = Math.max(1, (Number(n.h) || 200) - lay.bodyTop)
  return lay.lanes.slice(0, -1).map((l) => {
    if (lay.horizontal) {
      return { index: l.index, end: l.end, horizontal: true, style: { top: `${lay.bodyTop + l.end * bodyH}px`, left: '0px', right: '0px' } }
    }
    return { index: l.index, end: l.end, horizontal: false, style: { left: `${l.end * 100}%`, top: `${lay.titleBandH}px` } }
  })
}
function swimlaneInc() {
  const n = selectedSwimlane.value
  if (n) poolAdd(n)
}
function swimlaneDec() {
  const n = selectedSwimlane.value
  if (!n) return
  const pools = n.pools || []
  if (pools.length <= 1) return
  poolDel(n, pools.length - 1)
}
function swimlaneEqualize() {
  const n = selectedSwimlane.value
  if (!n) return
  for (const p of (n.pools || [])) p.size = 1
  pushHistory()
}
function toggleSwimlaneOrientation() {
  const n = selectedSwimlane.value
  if (!n) return
  n.kind = n.kind === 'swimlane_h' ? 'swimlane_pool' : 'swimlane_h'
  clampSelectedSwimlanePoolIndex()
  pushHistory()
}
function startLaneResize(n, index, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  const lay = swimlaneLayout(n)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  laneResize.active = true
  laneResize.nodeId = n.id
  laneResize.index = index
  laneResize.horizontal = lay.horizontal
  laneResize.startX = event.clientX
  laneResize.startY = event.clientY
  laneResize.orig = lay.pools.map((p) => Number(p.size) || 1)
  laneResize.moved = false
}
function startLaneEdit(n, index) {
  if (!n || n.locked) return
  const lay = swimlaneLayout(n)
  const lane = lay.lanes[index]
  const r = nodeScreenRect(n)
  const vp = viewportEl.value?.getBoundingClientRect()
  if (!lane || !r || !vp) return
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  selectedSwimlanePoolIndex.value = index
  laneEdit.active = true
  laneEdit.nodeId = n.id
  laneEdit.index = index
  laneEdit.field = 'lane'
  if (lay.horizontal) {
    const bodyH = Math.max(1, n.h - lay.bodyTop)
    const rowTopWorld = lay.bodyTop + lane.start * bodyH
    laneEdit.x = r.left - vp.left
    laneEdit.y = r.top - vp.top + rowTopWorld * view.zoom
    laneEdit.width = lay.labelW * view.zoom
    laneEdit.height = Math.max(22, lane.frac * bodyH * view.zoom)
  } else {
    laneEdit.x = r.left - vp.left + lane.start * r.width
    laneEdit.y = r.top - vp.top + lay.titleBandH * view.zoom
    laneEdit.width = Math.max(40, lane.frac * r.width)
    laneEdit.height = Math.max(22, lay.laneHeaderH * view.zoom)
  }
  laneDraft.value = lane.pool.name || ''
  nextTick(() => {
    const el = laneEditInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function startSwimlaneTitleEdit(n) {
  if (!n || n.locked) return
  const lay = swimlaneLayout(n)
  const r = nodeScreenRect(n)
  const vp = viewportEl.value?.getBoundingClientRect()
  if (!r || !vp) return
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  laneEdit.active = true
  laneEdit.nodeId = n.id
  laneEdit.index = -1
  laneEdit.field = 'title'
  laneEdit.x = r.left - vp.left
  laneEdit.y = r.top - vp.top
  laneEdit.width = r.width
  laneEdit.height = Math.max(24, lay.titleBandH * view.zoom)
  laneDraft.value = n.swimlaneTitle || ''
  nextTick(() => {
    const el = laneEditInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function toggleSwimlaneTitle(n) {
  if (!n || n.locked) return
  n.titleHidden = !n.titleHidden
  pushHistory()
}
function commitLaneEdit() {
  if (!laneEdit.active) return
  const n = local.nodes.find((x) => x.id === laneEdit.nodeId)
  const field = laneEdit.field === 'title' ? 'title' : 'lane'
  const idx = laneEdit.index
  const val = String(laneDraft.value || '').trim().slice(0, 40)
  laneEdit.active = false
  laneEdit.index = -1
  laneEdit.field = 'lane'
  if (!n) return
  if (field === 'title') {
    if ((n.swimlaneTitle || '') !== val) {
      n.swimlaneTitle = val
      pushHistory()
    }
    return
  }
  if (!Array.isArray(n.pools) || !n.pools.length) n.pools = defaultPools()
  const pool = n.pools[idx]
  if (pool && val && pool.name !== val) {
    pool.name = val
    pushHistory()
  }
}
function cancelLaneEdit() {
  laneEdit.active = false
  laneEdit.index = -1
  laneEdit.field = 'lane'
  laneDraft.value = ''
}
function updateSwimlaneTitle(n, val) {
  n.swimlaneTitle = String(val || '').slice(0, 40)
}
/** 泳道主标题 / 泳道表头样式字段（背景色、字号、字色、加粗） */
function updateSwimlaneField(n, field, val) {
  if (!n) return
  if (field === 'titleBg') {
    if (val && val !== '#ffffff') n.titleBg = val
    else delete n.titleBg
    return
  }
  if (field === 'titleColor') {
    if (val && val !== '#334155') n.titleColor = val
    else delete n.titleColor
    return
  }
  if (field === 'headerColor') {
    if (val && val !== '#334155') n.headerColor = val
    else delete n.headerColor
    return
  }
  if (field === 'titleFontSize' || field === 'headerFontSize') {
    const num = Number(val)
    if (!Number.isFinite(num)) return
    const def = field === 'titleFontSize' ? 14 : 12
    const clamped = Math.max(8, Math.min(72, Math.round(num)))
    if (clamped === def) delete n[field]
    else n[field] = clamped
  }
}
function toggleSwimlaneBold(n, field) {
  if (!n) return
  const key = field === 'headerBold' ? 'headerBold' : 'titleBold'
  const cur = n[key] !== false
  if (!cur) delete n[key]
  else n[key] = false
  pushHistory()
}
function tableCells(n) {
  return normalizeTable(n.table).cells
}
/* ---------- 表格：行列热区选中 / 单元格样式 / 插入行列 / 快捷菜单 ---------- */
function isRowSelected(n, r) {
  return tableCellSel.active && tableCellSel.nodeId === n.id && tableCellSel.mode === 'row' && (tableCellSel.multi.includes(r) || (!tableCellSel.multi.length && tableCellSel.anchorR === r))
}
function isColSelected(n, c) {
  return tableCellSel.active && tableCellSel.nodeId === n.id && tableCellSel.mode === 'col' && (tableCellSel.multi.includes(c) || (!tableCellSel.multi.length && tableCellSel.anchorC === c))
}
function onTableHot(n, axis, index, event) {
  const t = normalizeTable(n.table)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  const sameMode = tableCellSel.active && tableCellSel.nodeId === n.id && tableCellSel.mode === axis
  const add = event.ctrlKey || event.metaKey
  const range = event.shiftKey
  if (!sameMode) {
    tableCellSel.active = true
    tableCellSel.nodeId = n.id
    tableCellSel.mode = axis
    tableCellSel.multi = [index]
    tableCellSel.anchorR = axis === 'row' ? index : -1
    tableCellSel.anchorC = axis === 'col' ? index : -1
    tableCellSel.focusR = axis === 'row' ? index : -1
    tableCellSel.focusC = axis === 'col' ? index : -1
    return
  }
  if (range && tableCellSel.multi.length) {
    const start = tableCellSel.multi[0]
    const lo = Math.min(start, index)
    const hi = Math.max(start, index)
    tableCellSel.multi = Array.from({ length: (axis === 'row' ? t.rows : t.cols) }, (_, i) => i).filter((i) => i >= lo && i <= hi)
  } else if (add) {
    const i = tableCellSel.multi.indexOf(index)
    if (i >= 0) tableCellSel.multi.splice(i, 1)
    else tableCellSel.multi.push(index)
  } else {
    tableCellSel.multi = [index]
  }
  if (axis === 'row') tableCellSel.anchorR = index
  else tableCellSel.anchorC = index
}
function onTableCellPointerDown(n, cell, event) {
  if (event.button !== 0) return
  // 单元格点选默认矩形选区（保留原生能力），热区选中优先级更高
  if (tableCellSel.active && tableCellSel.nodeId === n.id && tableCellSel.mode === 'cell' && event.shiftKey) {
    tableCellSel.focusR = cell.r
    tableCellSel.focusC = cell.c
  } else {
    tableCellSel.active = true
    tableCellSel.nodeId = n.id
    tableCellSel.mode = 'cell'
    tableCellSel.multi = []
    tableCellSel.anchorR = cell.r
    tableCellSel.anchorC = cell.c
    tableCellSel.focusR = cell.r
    tableCellSel.focusC = cell.c
  }
}
function tableCellStyle(n, cell) {
  const st = nodeResolvedStyle(n)
  const cs = normalizeTable(n.table).cellStyles?.[`${cell.r}-${cell.c}`] || {}
  // 开启表头后：表头行统一浅灰背景 + 加粗（单元格自定义背景/粗体在表头行也让位给统一表头样式）
  const isHeader = !!cell.header
  const rawColor = cs.color || st.textColor || '#1e293b'
  const fillStr = String(st.fill || '').toLowerCase()
  const baseNeutral = !fillStr || fillStr === 'transparent' || isLightNeutralFill(fillStr)
  const cellBgNeutral = cs.bg
    ? (String(cs.bg).toLowerCase() === 'transparent' || isLightNeutralFill(cs.bg))
    : baseNeutral
  const neutralBg = isHeader || cellBgNeutral
  const textColor = isPlain.value
    ? rawColor
    : (neutralBg ? themeBoardText(rawColor, '#1e293b') : rawColor)
  const plainBg = isHeader ? '#f1f5f9' : (cs.bg || undefined)
  const themedBg = isHeader
    ? themeBoardRole('head', '#f1f5f9')
    : (cs.bg ? (String(cs.bg).toLowerCase() === 'transparent' ? undefined : themeBoardFill(cs.bg, '#ffffff')) : undefined)
  return {
    borderColor: themedStroke(st),
    color: textColor,
    gridRow: `${cell.r + 1} / span ${cell.rs}`,
    gridColumn: `${cell.c + 1} / span ${cell.cs}`,
    background: isPlain.value ? plainBg : themedBg,
    fontFamily: cs.fontFamily ? `'${cs.fontFamily}', 'PingFang SC', sans-serif` : undefined,
    fontSize: cs.fontSize ? `${cs.fontSize}px` : undefined,
    fontWeight: isHeader ? 700 : (cs.bold ? 700 : undefined),
    fontStyle: cs.italic ? 'italic' : undefined,
    textDecoration: `${cs.underline ? 'underline' : ''} ${cs.strike ? 'line-through' : ''}`.trim() || undefined,
    justifyContent: cs.align === 'center'
      ? 'center'
      : cs.align === 'right'
        ? 'flex-end'
        : 'flex-start',
  }
}
/** 插入列触发点位置：对齐第 index 条列分割线（0=最左边界，cols=最右边界） */
function tableColBoundary(n, index) {
  const t = normalizeTable(n.table)
  let acc = 0
  for (let i = 0; i < index; i++) acc += t.colWidths[i] || 0
  return `${(Math.min(1, Math.max(0, acc)) * 100).toFixed(3)}%`
}
/** 插入行触发点位置：对齐第 index 条行分割线（0=最上边界，rows=最下边界） */
function tableRowBoundary(n, index) {
  const t = normalizeTable(n.table)
  let acc = 0
  for (let i = 0; i < index; i++) acc += t.rowHeights[i] || 0
  return `${(Math.min(1, Math.max(0, acc)) * 100).toFixed(3)}%`
}
/** 点击加号直接在该分割线插入列（保留原列宽比例；最大列数保护） */
function tableQuickInsertCol(n, index) {
  if (!n || n.locked) return
  const t = normalizeTable(n.table)
  if (t.cols >= 12) return
  n.table = tableInsertCol(t, Math.min(Math.max(0, index), t.cols))
  pushHistory()
}
/** 点击加号直接在该分割线插入行（不动列配置；最大行数保护） */
function tableQuickInsertRow(n, index) {
  if (!n || n.locked) return
  const t = normalizeTable(n.table)
  if (t.rows >= 20) return
  n.table = tableInsertRow(t, Math.min(Math.max(0, index), t.rows))
  pushHistory()
}
function onCellSlash(n, cell, event) {
  if (event.target.value.endsWith('/')) {
    tableSlash.active = true
    tableSlash.nodeId = n.id
    tableSlash.r = cell.r
    tableSlash.c = cell.c
    const rect = event.target.getBoundingClientRect()
    tableSlash.x = rect.left
    tableSlash.y = rect.top + rect.height + 4
  } else if (tableSlash.active) {
    tableSlash.active = false
  }
}
function tableRenderCells(n) {
  const t = normalizeTable(n.table)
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
function isTableCellSelected(n, cell) {
  if (!tableCellSel.active || tableCellSel.nodeId !== n.id) return false
  if (tableCellSel.mode === 'row') return tableCellSel.multi.some((r) => cell.r >= r && cell.r + cell.rs - 1 <= r) || (!tableCellSel.multi.length && cell.r === tableCellSel.anchorR)
  if (tableCellSel.mode === 'col') return tableCellSel.multi.some((c) => cell.c >= c && cell.c + cell.cs - 1 <= c) || (!tableCellSel.multi.length && cell.c === tableCellSel.anchorC)
  const r1 = Math.min(tableCellSel.anchorR, tableCellSel.focusR)
  const r2 = Math.max(tableCellSel.anchorR, tableCellSel.focusR)
  const c1 = Math.min(tableCellSel.anchorC, tableCellSel.focusC)
  const c2 = Math.max(tableCellSel.anchorC, tableCellSel.focusC)
  return cell.r <= r2 && cell.r + cell.rs - 1 >= r1 && cell.c <= c2 && cell.c + cell.cs - 1 >= c1
}
function tableSelectionRect() {
  if (!tableCellSel.active) return null
  const node = local.nodes.find((x) => x.id === tableCellSel.nodeId)
  if (!node || node.kind !== 'table' || node.locked) return null
  const t = normalizeTable(node.table)
  if (tableCellSel.mode === 'row') {
    const rows = tableCellSel.multi.length ? tableCellSel.multi : [tableCellSel.anchorR]
    return { node, t, r1: Math.min(...rows), r2: Math.max(...rows), c1: 0, c2: t.cols - 1 }
  }
  if (tableCellSel.mode === 'col') {
    const cols = tableCellSel.multi.length ? tableCellSel.multi : [tableCellSel.anchorC]
    return { node, t, r1: 0, r2: t.rows - 1, c1: Math.min(...cols), c2: Math.max(...cols) }
  }
  return {
    node,
    t,
    r1: Math.min(tableCellSel.anchorR, tableCellSel.focusR),
    r2: Math.max(tableCellSel.anchorR, tableCellSel.focusR),
    c1: Math.min(tableCellSel.anchorC, tableCellSel.focusC),
    c2: Math.max(tableCellSel.anchorC, tableCellSel.focusC),
  }
}
const canTableMerge = computed(() => {
  const sel = tableSelectionRect()
  return !!sel && (sel.r1 !== sel.r2 || sel.c1 !== sel.c2)
})
const canTableSplit = computed(() => {
  const sel = tableSelectionRect()
  if (!sel || !sel.t.merges?.length) return false
  const r = tableCellSel.focusR
  const c = tableCellSel.focusC
  return sel.t.merges.some((m) => r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs)
})
/** 从浏览器文字选区推断覆盖的单元格矩形（兜底：用户拖选文字后直接点合并） */
function tableRectFromTextSelection(node) {
  try {
    const sel = window.getSelection()
    if (!sel?.rangeCount) return null
    const range = sel.getRangeAt(0)
    if (!range || range.collapsed) return null
    const cells = tableCellElsOf(node).filter((el) => range.intersectsNode(el))
    if (cells.length < 2) return null
    const idx = cells.map((el) => (el.getAttribute('data-table-cell') || '').split('-').map(Number)).filter(([r, c]) => Number.isFinite(r) && Number.isFinite(c))
    if (!idx.length) return null
    return {
      r1: Math.min(...idx.map(([r]) => r)),
      r2: Math.max(...idx.map(([r]) => r)),
      c1: Math.min(...idx.map(([, c]) => c)),
      c2: Math.max(...idx.map(([, c]) => c)),
    }
  } catch (_) {
    return null
  }
}
function tableCellElsOf(node) {
  return Array.from(shellElsOf(node)?.querySelectorAll('[data-table-cell]') || [])
}
function shellElsOf(node) {
  return document.querySelector(`[data-board-node="${node?.id}"]`)
}
function tableMergeCells() {
  let sel = tableSelectionRect()
  if (!sel) {
    const node = selectedTable.value
    if (node) {
      const rect = tableRectFromTextSelection(node)
      if (rect) {
        tableCellSel.active = true
        tableCellSel.nodeId = node.id
        tableCellSel.mode = 'cell'
        tableCellSel.multi = []
        tableCellSel.anchorR = rect.r1
        tableCellSel.anchorC = rect.c1
        tableCellSel.focusR = rect.r2
        tableCellSel.focusC = rect.c2
        sel = tableSelectionRect()
      }
    }
  }
  if (!sel) return
  const { node, t, r1, r2, c1, c2 } = sel
  if (r1 === r2 && c1 === c2) return
  const kept = (t.merges || []).filter((m) => !(m.r <= r2 && m.r + m.rs - 1 >= r1 && m.c <= c2 && m.c + m.cs - 1 >= c1))
  node.table = normalizeTable({ ...t, merges: [...kept, { r: r1, c: c1, rs: r2 - r1 + 1, cs: c2 - c1 + 1 }] })
  tableCellSel.anchorR = r1
  tableCellSel.focusR = r1
  tableCellSel.anchorC = c1
  tableCellSel.focusC = c1
  pushHistory()
}
function tableSplitCell() {
  const sel = tableSelectionRect()
  if (!sel) return
  const { node, t } = sel
  const r = tableCellSel.focusR
  const c = tableCellSel.focusC
  const merges = (t.merges || []).filter((m) => !(r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs))
  if (merges.length === (t.merges || []).length) return
  node.table = normalizeTable({ ...t, merges })
  pushHistory()
}
function tableToggleHeader() {
  const n = selectedTable.value
  if (!n) return
  const t = normalizeTable(n.table)
  n.table = normalizeTable({ ...t, header: !t.header })
  pushHistory()
}
/** 选中区域内所有单元格坐标 */
function tableSelectedCells() {
  const sel = tableSelectionRect()
  if (!sel) return []
  const { t, r1, r2, c1, c2 } = sel
  const out = []
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push({ r, c })
  return out
}
/** 给选中区域应用单元格样式 */
function tableApplyStyle(field, value, commit = true) {
  const n = selectedTable.value
  if (!n || n.locked) return
  const cells = tableSelectedCells()
  if (!cells.length) return
  const t = normalizeTable(n.table)
  const styles = { ...(t.cellStyles || {}) }
  for (const { r, c } of cells) {
    const key = `${r}-${c}`
    const s = { ...(styles[key] || {}) }
    if (value === null || value === undefined || value === '') delete s[field]
    else s[field] = value
    if (Object.keys(s).length) styles[key] = s
    else delete styles[key]
  }
  n.table = normalizeTable({ ...t, cellStyles: styles })
  if (commit) pushHistory()
}
function tableToggleStyle(field) {
  const n = selectedTable.value
  if (!n) return
  const t = normalizeTable(n.table)
  const cells = tableSelectedCells()
  const first = cells[0]
  const cur = first ? !!t.cellStyles?.[`${first.r}-${first.c}`]?.[field] : false
  tableApplyStyle(field, cur ? null : true)
}
function tableClearFormat() {
  const n = selectedTable.value
  if (!n || n.locked) return
  const cells = tableSelectedCells()
  if (!cells.length) return
  const t = normalizeTable(n.table)
  const styles = { ...(t.cellStyles || {}) }
  for (const { r, c } of cells) delete styles[`${r}-${c}`]
  n.table = normalizeTable({ ...t, cellStyles: styles })
  pushHistory()
}
function tableStyleActive(field) {
  const n = selectedTable.value
  if (!n) return false
  const t = normalizeTable(n.table)
  const cells = tableSelectedCells()
  const first = cells[0]
  return first ? !!t.cellStyles?.[`${first.r}-${first.c}`]?.[field] : false
}
function tableSelectedStyleValue(field, fallback = '') {
  const n = selectedTable.value
  if (!n) return fallback
  const t = normalizeTable(n.table)
  const first = tableSelectedCells()[0]
  return first
    ? (t.cellStyles?.[`${first.r}-${first.c}`]?.[field] ?? fallback)
    : fallback
}
function tableEqualizeSelected() {
  const n = selectedTable.value
  if (!n || n.locked) return
  n.table = tableEqualizeCols(n.table)
  pushHistory()
}
function normalizeRatiosLocal(list, count) {
  const arr = Array.from({ length: count }, (_, i) => (Array.isArray(list) && Number(list[i]) > 0 ? Number(list[i]) : 1))
  const sum = arr.reduce((a, b) => a + b, 0) || 1
  return arr.map((v) => Math.round((v / sum) * 10000) / 10000)
}
function tableSlashInsert(text) {
  const n = local.nodes.find((x) => x.id === tableSlash.nodeId)
  tableSlash.active = false
  if (!n || n.locked) return
  const t = normalizeTable(n.table)
  if (text === '行') { n.table = tableInsertRow(t, tableSlash.r + 1); pushHistory(); return }
  if (text === '列') { n.table = tableInsertCol(t, tableSlash.c + 1); pushHistory(); return }
  const el = cellEditInputEl.value
  if (el) { cellDraft.value = cellDraft.value.replace(/\/$/, '') + text; el.value = cellDraft.value; el.focus() }
}
function tableGridStyle(n) {
  const t = normalizeTable(n.table)
  return {
    gridTemplateColumns: t.colWidths.map((r) => `${(r * 100).toFixed(3)}%`).join(' '),
    gridTemplateRows: t.rowHeights.map((r) => `${(r * 100).toFixed(3)}%`).join(' '),
  }
}
function tableColHandles(n) {
  const t = normalizeTable(n.table)
  let acc = 0
  const out = []
  for (let i = 0; i < t.cols; i++) {
    acc += t.colWidths[i]
    out.push({ index: i + 1, ratio: Math.min(1, acc), edge: i === t.cols - 1 })
  }
  return out
}
function tableRowHandles(n) {
  const t = normalizeTable(n.table)
  let acc = 0
  const out = []
  for (let i = 0; i < t.rows; i++) {
    acc += t.rowHeights[i]
    out.push({ index: i + 1, ratio: Math.min(1, acc), edge: i === t.rows - 1 })
  }
  return out
}
function startTableResize(n, axis, boundary, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  const t = normalizeTable(n.table)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  tableResize.active = true
  tableResize.nodeId = n.id
  tableResize.axis = axis
  tableResize.boundary = boundary
  tableResize.startX = event.clientX
  tableResize.startY = event.clientY
  tableResize.orig = axis === 'col' ? [...t.colWidths] : [...t.rowHeights]
  tableResize.moved = false
  n.table = t
}
function startCellEdit(n, r, c) {
  if (n.locked) return
  const t = normalizeTable(n.table)
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  editingNodeId.value = ''
  compositeEdit.active = false
  cellEdit.active = true
  cellEdit.nodeId = n.id
  cellEdit.r = r
  cellEdit.c = c
  cellDraft.value = t.cells[r]?.[c] || ''
  nextTick(() => {
    const el = cellEditInputEl.value
    el?.focus?.()
    el?.select?.()
  })
}
function commitCellEdit(n) {
  if (!cellEdit.active || cellEdit.nodeId !== n.id) return
  const { r, c } = cellEdit
  const val = String(cellDraft.value || '').slice(0, 200)
  cellEdit.active = false
  const t = normalizeTable(n.table)
  if (t.cells[r] && t.cells[r][c] !== val) {
    t.cells[r][c] = val
    n.table = normalizeTable(t)
    pushHistory()
  }
}
function cancelCellEdit() {
  cellEdit.active = false
  cellDraft.value = ''
}
function onNodeDblclick(event, n) {
  event.stopPropagation()
  cancelElementMenu()
  if (n.locked) return
  selectedIds.value = new Set([n.id])
  selectedEdgeIdx.value = -1
  if (n.kind === 'table') {
    const cellAttr = event.target?.closest?.('[data-table-cell]')?.getAttribute('data-table-cell') || ''
    const [r, c] = cellAttr.split('-').map(Number)
    if (cellAttr && Number.isFinite(r) && Number.isFinite(c)) {
      startCellEdit(n, r, c)
      return
    }
    openCompositeEditor(n)
    return
  }
  if (isSwimlaneNode(n)) {
    const sl = swimlaneScreenLayout(n)
    if (sl) {
      const lx = event.clientX - sl.left
      const ly = event.clientY - sl.top
      if (lx >= 0 && lx <= sl.width && ly >= 0 && ly <= sl.height) {
        const lay = sl.lay
        if (ly <= sl.titleBandScreen) {
          startSwimlaneTitleEdit(n)
          return
        }
        if (lay.horizontal) {
          if (lx <= sl.labelWScreen) {
            const bodyY = ly - sl.bodyTopScreen
            const rel = bodyY / Math.max(1, sl.height - sl.bodyTopScreen)
            const lane = lay.lanes.find((l) => rel >= l.start && rel <= l.end)
            if (lane) {
              startLaneEdit(n, lane.index)
              return
            }
          }
          openCompositeEditor(n)
          return
        }
        if (ly <= sl.bodyTopScreen) {
          const lane = lay.lanes.find((l) => lx >= l.start * sl.width - 2 && lx <= l.end * sl.width + 2)
          if (lane) {
            startLaneEdit(n, lane.index)
            return
          }
        }
        openCompositeEditor(n)
        return
      }
    }
    openCompositeEditor(n)
    return
  }
  if (isCompositeNode(n)) {
    if (n.kind !== 'image') openCompositeEditor(n)
    return
  }
  // 容器框内部空白双击：新建文本图形（保留点击标签本身编辑文字）
  if (shapeKindOf(n) === 'frame' && !event.target?.closest?.('.node-label-text')) {
    const world = toWorld(event.clientX, event.clientY)
    const t = createShapeAtClient('text', event.clientX, event.clientY, { edit: true, offsetX: -75, offsetY: -20 })
    if (t) {
      t.x = snap(world.x - t.w / 2)
      t.y = snap(world.y - t.h / 2)
    }
    return
  }
  startEditLabel(n)
}
/** 画布空白区域（含容器图形内部空白；节点双击已 stop 传播）双击左键新建文本图形 */
function onViewportDblclick(event) {
  cancelElementMenu()
  if (event.button !== 0) return
  if (event.target?.closest?.('input, textarea, button, [data-board-node], [data-board-edge], [data-board-context-menu]')) return
  const world = toWorld(event.clientX, event.clientY)
  const node = createShapeAtClient('text', event.clientX, event.clientY, { edit: true, offsetX: -75, offsetY: -20 })
  if (node) {
    node.x = snap(world.x - node.w / 2)
    node.y = snap(world.y - node.h / 2)
  }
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
  resizing.grabWorld = toWorld(event.clientX, event.clientY)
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
  event?.stopPropagation?.()
  event?.preventDefault?.()
  const edge = local.edges[edgeIdx]
  if (!edge) return
  selectEdge(edgeIdx, event)
  reconnect.active = true
  reconnect.edgeIdx = Number(edgeIdx)
  reconnect.end = end
  const w = toWorld(event.clientX, event.clientY)
  reconnect.x = w.x
  reconnect.y = w.y
}

/* ---------- 独立连接线图形：端点拖拽吸附 / 转普通连线 ---------- */

function isLineLinkTargetAt(n, excludeId) {
  return !!n && isLineLinkTarget(n, excludeId)
}

/** 指针下的合法图形目标（优先真实 DOM 命中，再按世界坐标几何兜底） */
function lineLinkTargetAt(excludeId, clientX, clientY, w) {
  const point = w || toWorld(clientX, clientY)
  const el = document.elementFromPoint?.(clientX, clientY)
  const hitEl = el?.closest?.('[data-board-node]')
  if (hitEl) {
    const id = hitEl.getAttribute('data-board-node') || ''
    const node = local.nodes.find((n) => n.id === id)
    if (isLineLinkTargetAt(node, excludeId)) return node
  }
  const tol = 12 / Math.max(0.25, view.zoom || 1)
  for (let i = local.nodes.length - 1; i >= 0; i--) {
    const n = local.nodes[i]
    if (!isLineLinkTargetAt(n, excludeId)) continue
    // 以旋转前的包围盒 + 容差判定，缩放画布时始终可命中
    if (point.x >= n.x - tol && point.x <= n.x + n.w + tol && point.y >= n.y - tol && point.y <= n.y + n.h + tol) return n
  }
  return null
}

function resetLineEndpointDrag() {
  lineEndpointDrag.active = false
  lineEndpointDrag.nodeId = ''
  lineEndpointDrag.end = 'start'
  lineEndpointDrag.moved = false
  lineEndpointDrag.targetId = ''
  lineEndpointDrag.anchor = null
}

/** 平移/旋转独立连接线节点，使两个端点精确落在 startPt → endPt（路径端点按 2%~98% 内缩补偿） */
function setLineNodeGeometry(node, startPt, endPt) {
  if (!node || !startPt || !endPt) return
  const dx = endPt.x - startPt.x
  const dy = endPt.y - startPt.y
  const dist = Math.hypot(dx, dy)
  const span = Math.max(18, dist / 0.96)
  const cx = (startPt.x + endPt.x) / 2
  const cy = (startPt.y + endPt.y) / 2
  const h = Math.max(12, Math.round(Number(node.h) || 24))
  node.w = Math.round(span * 100) / 100
  node.h = h
  node.x = Math.round((cx - span / 2) * 100) / 100
  node.y = Math.round((cy - h / 2) * 100) / 100
  const angle = Math.round((Math.atan2(dy, dx) * 180 / Math.PI) * 10) / 10
  if (angle) node.rotation = angle
  else delete node.rotation
}

/** 独立连接线节点双端吸附不同图形后转普通连线，保留文字/样式/UML/箭头/路由/偏移并自动选中 */
function convertLineNodeToEdge(node) {
  const edgeData = lineNodeToEdge(node)
  if (!edgeData) return false
  const fromNode = local.nodes.find((n) => n.id === edgeData.from)
  const toNode = local.nodes.find((n) => n.id === edgeData.to)
  if (!fromNode || !toNode) return false
  const nodeId = node.id
  local.nodes = local.nodes.filter((n) => n.id !== nodeId)
  local.edges = local.edges.filter((e) => e.from !== nodeId && e.to !== nodeId)
  const edge = makeEdge(edgeData.from, edgeData.to, edgeData)
  local.edges.push(edge)
  selectedIds.value = new Set()
  selectedEdgeIdx.value = local.edges.length - 1
  editingNodeId.value = ''
  connectFrom.value = ''
  clearEdgeHover()
  clearAutoConnect()
  pushHistory()
  return true
}

function startLineEndpointDrag(nodeId, end, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const node = local.nodes.find((n) => n.id === nodeId)
  if (!node || node.locked || !isLineNode(node)) return
  event.stopPropagation()
  event.preventDefault()
  closeMenus()
  if (edgeLabelEdit.active) commitEdgeLabelEdit()
  if (editingNodeId.value) commitLabelEditById(editingNodeId.value)
  selectedIds.value = new Set([nodeId])
  selectedEdgeIdx.value = -1
  connectFrom.value = ''
  clearEdgeHover()
  clearAutoConnect()
  const w = toWorld(event.clientX, event.clientY)
  lineEndpointDrag.active = true
  lineEndpointDrag.nodeId = nodeId
  lineEndpointDrag.end = end === 'start' ? 'start' : 'end'
  lineEndpointDrag.x = w.x
  lineEndpointDrag.y = w.y
  lineEndpointDrag.startX = event.clientX
  lineEndpointDrag.startY = event.clientY
  lineEndpointDrag.moved = false
  lineEndpointDrag.targetId = ''
  lineEndpointDrag.anchor = null
}

function updateLineEndpointDrag(event) {
  if (!lineEndpointDrag.active) return
  const w = toWorld(event.clientX, event.clientY)
  lineEndpointDrag.x = w.x
  lineEndpointDrag.y = w.y
  if (!lineEndpointDrag.moved && Math.hypot(event.clientX - lineEndpointDrag.startX, event.clientY - lineEndpointDrag.startY) > 2) {
    lineEndpointDrag.moved = true
  }
  const node = local.nodes.find((n) => n.id === lineEndpointDrag.nodeId)
  if (!node) { resetLineEndpointDrag(); return }
  const target = lineLinkTargetAt(node.id, event.clientX, event.clientY, w)
  if (target) {
    const anchor = hoverEdgeAnchorAt(target, event.clientX, event.clientY, 48) || nearestAnchorOnNode(target, w)
    lineEndpointDrag.targetId = target.id
    lineEndpointDrag.anchor = anchor
    const pt = edgeAnchorPoint(target, anchor) || { x: w.x, y: w.y }
    lineEndpointDrag.snapX = pt.x
    lineEndpointDrag.snapY = pt.y
  } else {
    lineEndpointDrag.targetId = ''
    lineEndpointDrag.anchor = null
  }
}

function finishLineEndpointDrag(event, cancelled = false) {
  if (!lineEndpointDrag.active) return
  const drag = { ...lineEndpointDrag, anchor: lineEndpointDrag.anchor ? { ...lineEndpointDrag.anchor } : null }
  resetLineEndpointDrag()
  if (cancelled) return
  const node = local.nodes.find((n) => n.id === drag.nodeId)
  if (!node || !isLineNode(node)) return
  const w = toWorld(event.clientX, event.clientY)
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const oldGeo = lineNodeConnectionGeometry(node, byId) || lineNodeFreeEndpoints(node)
  const oldOther = drag.end === 'start' ? oldGeo.end : oldGeo.start
  const target = drag.targetId ? local.nodes.find((n) => n.id === drag.targetId) : null
  if (target && isLineLinkTarget(target, node.id)) {
    const anchor = drag.anchor || nearestAnchorOnNode(target, w)
    if (!anchor) return
    const anchorPt = edgeAnchorPoint(target, anchor) || w
    if (drag.end === 'start') node.linkFrom = { id: target.id, anchor }
    else node.linkTo = { id: target.id, anchor }
    if (node.linkFrom && node.linkTo) {
      if (String(node.linkFrom.id) !== String(node.linkTo.id)) {
        convertLineNodeToEdge(node)
        return
      }
      // 双端吸附同一图形：保留为独立连接线（外环回线），同步节点包围盒便于选中框/缩放
      const pA = edgeAnchorPoint(target, node.linkFrom.anchor)
      const pB = edgeAnchorPoint(target, node.linkTo.anchor)
      if (pA && pB) setLineNodeGeometry(node, pA, pB)
      pushHistory()
      return
    }
    // 仅一端吸附：另一端保持自由端点；节点几何按吸附锚点与自由端点重新对齐
    if (drag.end === 'start') setLineNodeGeometry(node, anchorPt, oldOther)
    else setLineNodeGeometry(node, oldOther, anchorPt)
    pushHistory()
    return
  }
  // 拖到空白/画布外松开：断开该端吸附并保持自由端点状态（位置落在松开点）
  if (drag.end === 'start') delete node.linkFrom
  else delete node.linkTo
  const dropPt = { x: w.x, y: w.y }
  if (drag.end === 'start') setLineNodeGeometry(node, dropPt, oldOther)
  else setLineNodeGeometry(node, oldOther, dropPt)
  pushHistory()
}

/** 点击已吸附的独立连接线路径：选中该连接线以显示端点控制点与连接属性 */
function onLineLinkPointerDown(nodeId, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const node = local.nodes.find((n) => n.id === nodeId)
  if (!node) return
  event.stopPropagation()
  event.preventDefault()
  closeMenus()
  if (edgeLabelEdit.active) commitEdgeLabelEdit()
  if (editingNodeId.value) commitLabelEditById(editingNodeId.value)
  selectedIds.value = new Set([nodeId])
  selectedEdgeIdx.value = -1
  connectFrom.value = ''
  clearEdgeHover()
}
function beginDuplicateDrag() {
  const oldIds = dragging.originIds.filter((id) => local.nodes.some((n) => n.id === id))
  dragging.duplicateSourceIds = [...oldIds]
  dragging.preDuplicateSelection = [...selectedIds.value]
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
  dragging.createdIds = [...newly]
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
  if (plusDrag.active) {
    const n = local.nodes.find((x) => x.id === plusDrag.nodeId)
    if (!n) { plusDrag.active = false; return }
    const dist = Math.hypot(event.clientX - plusDrag.startX, event.clientY - plusDrag.startY)
    if (!plusDrag.moved && dist > 6) {
      plusDrag.moved = true
      const p = anchorWorldPoint(n, { side: plusDrag.side, t: plusDrag.t })
      connecting.active = true
      connecting.from = n.id
      connecting.x1 = p.x
      connecting.y1 = p.y
    }
    if (plusDrag.moved) {
      const w = toWorld(event.clientX, event.clientY)
      connecting.x2 = w.x
      connecting.y2 = w.y
      connectTargetId.value = nodeIdAt(event.clientX, event.clientY, plusDrag.nodeId)
    }
    return
  }
  if (templateDrag.active) {
    const dx = event.clientX - templateDrag.startX
    const dy = event.clientY - templateDrag.startY
    if (!templateDrag.moved && Math.hypot(dx, dy) > 5) templateDrag.moved = true
    templateDrag.x = event.clientX
    templateDrag.y = event.clientY
    return
  }
  if (compositeEdit.drag.active) {
    const dx = event.clientX - compositeEdit.drag.startX
    const dy = event.clientY - compositeEdit.drag.startY
    if (!compositeEdit.drag.moved && Math.hypot(dx, dy) > 2) compositeEdit.drag.moved = true
    compositeEdit.pos = clampCompositeEditorPos(compositeEdit.drag.origX + dx, compositeEdit.drag.origY + dy)
    return
  }
  if (titleLineDrag.active) {
    const n = local.nodes.find((x) => x.id === titleLineDrag.nodeId)
    if (!n) { titleLineDrag.active = false; return }
    const orig = titleLineDrag.orig
    if (titleLineDrag.mode === 'move') {
      let y = orig.y + (event.clientY - titleLineDrag.startY) / view.zoom
      const maxY = Math.max(18, (Number(n.h) || 200) * 0.45)
      y = Math.max(18, Math.min(maxY, y))
      n.titleLine = { x1: orig.x1, x2: orig.x2, y: Math.round(y) }
    } else {
      const dx = ((event.clientX - titleLineDrag.startX) / view.zoom) / Math.max(1, n.w)
      let x1 = orig.x1
      let x2 = orig.x2
      if (titleLineDrag.mode === 'start') x1 = Math.max(0, Math.min(x2 - 0.08, orig.x1 + dx))
      else x2 = Math.min(1, Math.max(x1 + 0.08, orig.x2 + dx))
      n.titleLine = { x1: Math.round(x1 * 1000) / 1000, x2: Math.round(x2 * 1000) / 1000, y: orig.y }
    }
    titleLineDrag.moved = true
    return
  }
  if (subLineDrag.active) {
    const n = local.nodes.find((x) => x.id === subLineDrag.nodeId)
    if (!n) { subLineDrag.active = false; return }
    let h = subLineDrag.orig + (event.clientY - subLineDrag.startY) / view.zoom
    const maxH = Math.max(18, (Number(n.h) || 200) * 0.4)
    h = Math.max(18, Math.min(maxH, h))
    n.headerH = Math.round(h)
    subLineDrag.moved = true
    return
  }
  if (labelResize.active) {
    const n = local.nodes.find((x) => x.id === labelResize.nodeId)
    if (!n) { labelResize.active = false; return }
    const maxLabelW = Math.min(240, Math.max(56, Math.round((Number(n.w) || 400) * 0.45)))
    const width = labelResize.orig + (event.clientX - labelResize.startX) / view.zoom
    n.labelW = Math.max(56, Math.min(maxLabelW, Math.round(width)))
    labelResize.moved = true
    return
  }
  if (laneResize.active) {
    const n = local.nodes.find((x) => x.id === laneResize.nodeId)
    if (!n || !Array.isArray(n.pools)) { laneResize.active = false; return }
    const total = laneResize.orig.reduce((a, b) => a + b, 0) || 1
    const i = laneResize.index
    const left = laneResize.orig[i]
    const right = laneResize.orig[i + 1]
    if (left === undefined || right === undefined) return
    const lay = swimlaneLayout(n)
    const spanPx = laneResize.horizontal ? Math.max(1, (Number(n.h) || 200) - lay.bodyTop) : Math.max(1, n.w)
    const deltaClient = laneResize.horizontal ? (event.clientY - laneResize.startY) : (event.clientX - laneResize.startX)
    const deltaFrac = (deltaClient / view.zoom) / spanPx
    const minW = total * 0.06
    const deltaW = Math.max(minW - left, Math.min(right - minW, deltaFrac * total))
    const next = [...laneResize.orig]
    next[i] = left + deltaW
    next[i + 1] = right - deltaW
    n.pools = n.pools.map((pool, idx) => (idx === i || idx === i + 1 ? { ...pool, size: Math.round(next[idx] * 100) / 100 } : pool))
    laneResize.moved = true
    return
  }
  if (tableResize.active) {
    const n = local.nodes.find((x) => x.id === tableResize.nodeId)
    if (!n) { tableResize.active = false; return }
    const t = normalizeTable(n.table)
    const isCol = tableResize.axis === 'col'
    const arr = [...tableResize.orig]
    const li = tableResize.boundary - 1
    const ri = tableResize.boundary
    const delta = isCol
      ? ((event.clientX - tableResize.startX) / view.zoom) / Math.max(1, n.w)
      : ((event.clientY - tableResize.startY) / view.zoom) / Math.max(1, n.h)
    const minR = 0.06
    if (li < 0 || li >= arr.length) return
    if (ri >= arr.length) {
      // 表格最右/最下外边界：直接调整最后一项占比，保持总和为 1
      const last = arr[li]
      arr[li] = Math.max(minR, Math.min(1 - minR * (arr.length - 1), last + delta))
    } else {
      const left = arr[li]
      const right = arr[ri]
      if (left === undefined || right === undefined) return
      const d = Math.max(minR - left, Math.min(right - minR, delta))
      arr[li] = left + d
      arr[ri] = right - d
    }
    const sum = arr.reduce((a, b) => a + b, 0) || 1
    const norm = arr.map((v) => Math.round((v / sum) * 10000) / 10000)
    if (isCol) t.colWidths = norm
    else t.rowHeights = norm
    n.table = t
    tableResize.moved = true
    return
  }
  if (cellDrag.active) {
    if (!cellDrag.moved && Math.hypot(event.clientX - cellDrag.startX, event.clientY - cellDrag.startY) > 4) cellDrag.moved = true
    const n = local.nodes.find((x) => x.id === cellDrag.nodeId)
    if (!n) { cellDrag.active = false; return }
    // 拖出表格边界较远：转为移动整个表格
    const farOutside = (() => {
      const rect = viewportEl.value?.getBoundingClientRect()
      if (!rect) return false
      const sx = rect.left + view.x + n.x * view.zoom
      const sy = rect.top + view.y + n.y * view.zoom
      const sw = n.w * view.zoom
      const sh = n.h * view.zoom
      return event.clientX < sx - 18 || event.clientX > sx + sw + 18 || event.clientY < sy - 18 || event.clientY > sy + sh + 18
    })()
    if (cellDrag.moved && farOutside) {
      const startX = cellDrag.startX
      const startY = cellDrag.startY
      const grab = cellDrag.grabWorld || toWorld(startX, startY)
      cellDrag.active = false
      cellDrag.nodeId = ''
      cellDrag.moved = false
      cellDrag.grabWorld = null
      resetDraggingState()
      dragging.active = true
      dragging.primaryId = n.id
      dragging.originIds = [n.id]
      dragging.origins = { [n.id]: { x: n.x, y: n.y } }
      dragging.startX = startX
      dragging.startY = startY
      dragging.grabWorld = grab
      dragging.moved = true
      const cur = toWorld(event.clientX, event.clientY)
      applyDraggedPositions(cur.x - grab.x, cur.y - grab.y)
      updateAutoConnect(n.id)
      return
    }
    if (cellDrag.moved) {
      const el = document.elementFromPoint(event.clientX, event.clientY)
      const cellEl = el?.closest?.('[data-table-cell]')
      const attr = cellEl?.getAttribute('data-table-cell') || ''
      if (attr && cellEl?.closest?.(`[data-board-node="${cellDrag.nodeId}"]`)) {
        const [r, c] = attr.split('-').map(Number)
        if (Number.isFinite(r) && Number.isFinite(c)) {
          tableCellSel.focusR = r
          tableCellSel.focusC = c
        }
      }
    }
    return
  }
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
  if (edgePathDrag.active) {
    const edge = local.edges[edgePathDrag.edgeIdx]
    if (!edge) { edgePathDrag.active = false; return }
    const dx = (event.clientX - edgePathDrag.startX) / view.zoom
    const dy = (event.clientY - edgePathDrag.startY) / view.zoom
    if (!edgePathDrag.moved && Math.hypot(dx, dy) < 3) return
    edgePathDrag.moved = true
    const axis = edgePathDrag.axis || 'free'
    if (axis === 'x' || axis === 'y') {
      const delta = axis === 'x' ? dx : dy
      const moveCoord = (Number(edgePathDrag.startCoord) || 0) + delta
      const threshold = 6 / view.zoom
      const others = local.nodes.filter((n) => n.id !== edge.from && n.id !== edge.to)
      let bestDiff = null
      let snapped = moveCoord
      for (const n of others) {
        const cands = axis === 'x' ? [n.x, n.x + n.w / 2, n.x + n.w] : [n.y, n.y + n.h / 2, n.y + n.h]
        for (const c of cands) {
          const diff = Math.abs(c - moveCoord)
          if (diff <= threshold && (bestDiff === null || diff < bestDiff)) { bestDiff = diff; snapped = c }
        }
      }
      const orig = axis === 'x' ? edgePathDrag.origX : edgePathDrag.origY
      const nextOff = Math.round(orig + (snapped - (Number(edgePathDrag.startCoord) || 0)))
      edge.pathOffset = axis === 'x'
        ? { x: nextOff, y: edgePathDrag.origY }
        : { x: edgePathDrag.origX, y: nextOff }
      // 对齐参考虚线：贯穿全部图形范围
      if (local.nodes.length) {
        const minX = Math.min(...local.nodes.map((n) => n.x)) - 28
        const maxX = Math.max(...local.nodes.map((n) => n.x + n.w)) + 28
        const minY = Math.min(...local.nodes.map((n) => n.y)) - 28
        const maxY = Math.max(...local.nodes.map((n) => n.y + n.h)) + 28
        const coord = Math.round(snapped)
        guides.value = axis === 'x'
          ? [{ x1: coord, y1: minY, x2: coord, y2: maxY }]
          : [{ x1: minX, y1: coord, x2: maxX, y2: coord }]
      }
      return
    }
    const w = toWorld(event.clientX, event.clientY)
    const gs = computeAlignmentGuides(w.x, w.y, [edge.from, edge.to])
    guides.value = gs.lines
    edge.pathOffset = {
      x: Math.round(edgePathDrag.origX + dx + (gs.adjX || 0)),
      y: Math.round(edgePathDrag.origY + dy + (gs.adjY || 0)),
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
  if (lineEndpointDrag.active) {
    updateLineEndpointDrag(event)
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
    const cur = resizing.grabWorld ? toWorld(event.clientX, event.clientY) : null
    const dx = cur && resizing.grabWorld ? cur.x - resizing.grabWorld.x : (event.clientX - resizing.startX) / view.zoom
    const dy = cur && resizing.grabWorld ? cur.y - resizing.grabWorld.y : (event.clientY - resizing.startY) / view.zoom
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
    // 拖拽缩放时与拖拽移动一致：与其它图形对齐参考线 + 自动吸附
    const others = local.nodes.filter((other) => other.id !== n.id)
    const { bestX, bestY } = findAlignment(x, x + width, y, y + height, others)
    let useX = null
    let useY = null
    if (bestX && (resizing.dir.includes('e') || resizing.dir.includes('w'))) {
      if (resizing.dir.includes('w')) {
        const nw = width - bestX.diff
        if (nw >= minW) { x += bestX.diff; width = nw; useX = bestX }
      } else {
        const nw = width + bestX.diff
        if (nw >= minW) { width = nw; useX = bestX }
      }
    }
    if (bestY && (resizing.dir.includes('n') || resizing.dir.includes('s'))) {
      if (resizing.dir.includes('n')) {
        const nh = height - bestY.diff
        if (nh >= minH) { y += bestY.diff; height = nh; useY = bestY }
      } else {
        const nh = height + bestY.diff
        if (nh >= minH) { height = nh; useY = bestY }
      }
    }
    n.x = Math.round(x)
    n.y = Math.round(y)
    n.w = Math.round(width)
    n.h = Math.round(height)
    guides.value = alignmentGuideLines(useX, useY)
    resizing.moved = true
    return
  }
  if (dragging.active) {
    const cur = dragging.grabWorld ? toWorld(event.clientX, event.clientY) : null
    const rawDx = cur && dragging.grabWorld ? cur.x - dragging.grabWorld.x : (event.clientX - dragging.startX) / view.zoom
    const rawDy = cur && dragging.grabWorld ? cur.y - dragging.grabWorld.y : (event.clientY - dragging.startY) / view.zoom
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
  const cancelled = event.type === 'pointercancel'
  if (plusDrag.active) {
    const moved = plusDrag.moved
    const nodeId = plusDrag.nodeId
    const anchorSide = plusDrag.side
    const anchorT = plusDrag.t
    plusDrag.active = false
    plusDrag.moved = false
    plusDrag.hoverMode = false
    if (moved) {
      connecting.active = false
      connectTargetId.value = ''
      if (!cancelled) {
        suppressSideClickUntil = Date.now() + 350
        const target = nodeIdAt(event.clientX, event.clientY, nodeId)
        if (target) {
          const extra = { fromAnchor: { side: anchorSide, t: anchorT } }
          const targetNode = local.nodes.find((x) => x.id === target)
          if (targetNode) {
            const w = toWorld(event.clientX, event.clientY)
            extra.toAnchor = anchorFromWorldPoint(targetNode, w.x, w.y)
          }
          createEdge(nodeId, target, extra)
        }
      }
    }
    clearEdgeHover()
    return
  }
  if (edgePathDrag.active) {
    const moved = edgePathDrag.moved
    const edge = local.edges[edgePathDrag.edgeIdx]
    if (cancelled && edge) {
      if (edgePathDrag.had) edge.pathOffset = { x: edgePathDrag.origX, y: edgePathDrag.origY }
      else delete edge.pathOffset
    }
    edgePathDrag.active = false
    edgePathDrag.edgeIdx = -1
    edgePathDrag.had = false
    edgePathDrag.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (templateDrag.active) {
    const { id, moved } = templateDrag
    const x = event.clientX
    const y = event.clientY
    templateDrag.active = false
    templateDrag.moved = false
    if (moved) {
      hideTemplatePreview()
      openMenu.value = ''
      if (!cancelled) {
        suppressTemplateClickUntil = Date.now() + 350
        const rect = viewportEl.value?.getBoundingClientRect()
        if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          insertTemplateAt(id, toWorld(x, y))
        }
      }
    }
    return
  }
  if (compositeEdit.drag.active) {
    const drag = compositeEdit.drag
    if (cancelled) {
      compositeEdit.pos = drag.prevPos ? { ...drag.prevPos } : null
    } else {
      compositeEdit.pos = clampCompositeEditorPos(
        drag.origX + (event.clientX - drag.startX),
        drag.origY + (event.clientY - drag.startY),
      )
    }
    drag.active = false
    drag.moved = false
    drag.hadPos = false
    drag.prevPos = null
    guides.value = []
    clearAutoConnect()
    return
  }
  if (titleLineDrag.active) {
    const moved = titleLineDrag.moved
    const n = local.nodes.find((x) => x.id === titleLineDrag.nodeId)
    if (cancelled && n) {
      if (titleLineDrag.origRaw === null) delete n.titleLine
      else n.titleLine = JSON.parse(JSON.stringify(titleLineDrag.origRaw))
    }
    titleLineDrag.active = false
    titleLineDrag.nodeId = ''
    titleLineDrag.origRaw = null
    titleLineDrag.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (subLineDrag.active) {
    const moved = subLineDrag.moved
    const n = local.nodes.find((x) => x.id === subLineDrag.nodeId)
    if (cancelled && n) {
      if (subLineDrag.origRaw === null) delete n.headerH
      else n.headerH = subLineDrag.origRaw
    }
    subLineDrag.active = false
    subLineDrag.nodeId = ''
    subLineDrag.origRaw = null
    subLineDrag.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (labelResize.active) {
    const moved = labelResize.moved
    const n = local.nodes.find((x) => x.id === labelResize.nodeId)
    if (cancelled && n) {
      if (labelResize.origRaw === null) delete n.labelW
      else n.labelW = labelResize.origRaw
    }
    labelResize.active = false
    labelResize.nodeId = ''
    labelResize.origRaw = null
    labelResize.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (laneResize.active) {
    const moved = laneResize.moved
    const n = local.nodes.find((x) => x.id === laneResize.nodeId)
    if (cancelled && n) {
      const orig = laneResize.orig
      n.pools = (n.pools || []).map((pool, idx) => ({ ...pool, size: Number(orig[idx]) || pool.size }))
    }
    laneResize.active = false
    laneResize.nodeId = ''
    laneResize.index = -1
    laneResize.orig = []
    laneResize.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (tableResize.active) {
    const moved = tableResize.moved
    const n = local.nodes.find((x) => x.id === tableResize.nodeId)
    if (cancelled && n) {
      const t = normalizeTable(n.table)
      if (tableResize.axis === 'col') t.colWidths = [...tableResize.orig]
      else t.rowHeights = [...tableResize.orig]
      n.table = normalizeTable(t)
    }
    tableResize.active = false
    tableResize.nodeId = ''
    tableResize.orig = []
    tableResize.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (cellDrag.active) {
    cellDrag.active = false
    cellDrag.nodeId = ''
    cellDrag.moved = false
    resetDraggingState()
    guides.value = []
    clearAutoConnect()
    return
  }
  if (paletteDrag.active) {
    const { kind, moved } = paletteDrag
    const x = event.clientX
    const y = event.clientY
    paletteDrag.active = false
    paletteDrag.moved = false
    if (moved && !cancelled) {
      const rect = viewportEl.value?.getBoundingClientRect()
      if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        createShapeAtClient(kind, x, y, { edit: !isCompositeKind(kind) && !isTableKind(kind) })
      }
    }
    return
  }
  if (edgeLabelDrag.active) {
    const moved = edgeLabelDrag.moved
    const edge = local.edges[edgeLabelDrag.edgeIdx]
    if (cancelled && edge) {
      if (edgeLabelDrag.had) edge.labelOffset = { x: edgeLabelDrag.origX, y: edgeLabelDrag.origY }
      else delete edge.labelOffset
    }
    edgeLabelDrag.active = false
    edgeLabelDrag.edgeIdx = -1
    edgeLabelDrag.had = false
    edgeLabelDrag.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (connecting.active) {
    const from = connecting.from
    const target = cancelled ? '' : nodeIdAt(event.clientX, event.clientY, from)
    connecting.active = false
    connecting.from = ''
    connectTargetId.value = ''
    if (target) {
      const extra = {}
      const targetNode = local.nodes.find((x) => x.id === target)
      if (targetNode) {
        const w = toWorld(event.clientX, event.clientY)
        extra.toAnchor = anchorFromWorldPoint(targetNode, w.x, w.y)
      }
      createEdge(from, target, extra)
    }
    return
  }
  if (lineEndpointDrag.active) {
    finishLineEndpointDrag(event, cancelled)
    guides.value = []
    return
  }
  if (reconnect.active) {
    const w = toWorld(event.clientX, event.clientY)
    const edge = local.edges[reconnect.edgeIdx]
    const target = local.nodes.find((n) => n.id !== (reconnect.end === 'from' ? edge?.to : edge?.from)
      && w.x >= n.x - 8 && w.x <= n.x + n.w + 8 && w.y >= n.y - 8 && w.y <= n.y + n.h + 8
      && !['lane_divider_h', 'lane_divider_v', 'line'].includes(shapeKindOf(n)))
    if (edge && target && !cancelled) {
      // 优先用指针落在目标图形边缘/内部的真实位置计算最近锚点（四边 + t），否则回退最近边
      const hit = hoverEdgeAnchorAt(target, event.clientX, event.clientY, 48)
      let anchor = hit
      if (!anchor) {
        const dists = [
          { side: 'left', d: Math.abs(w.x - target.x) },
          { side: 'right', d: Math.abs(w.x - (target.x + target.w)) },
          { side: 'top', d: Math.abs(w.y - target.y) },
          { side: 'bottom', d: Math.abs(w.y - (target.y + target.h)) },
        ].sort((a, b) => a.d - b.d)
        const side = dists[0].side
        const t = side === 'top' || side === 'bottom'
          ? Math.min(0.98, Math.max(0.02, (w.x - target.x) / Math.max(1, target.w)))
          : Math.min(0.98, Math.max(0.02, (w.y - target.y) / Math.max(1, target.h)))
        anchor = { side, t: Math.round(t * 1000) / 1000 }
      }
      if (reconnect.end === 'from') { edge.from = target.id; edge.fromAnchor = anchor }
      else { edge.to = target.id; edge.toAnchor = anchor }
      pushHistory()
    }
    reconnect.active = false
    reconnect.edgeIdx = -1
    reconnect.end = 'to'
    guides.value = []
    return
  }
  if (rotating.active) {
    const moved = rotating.moved
    const n = local.nodes.find((x) => x.id === rotating.nodeId)
    if (cancelled && n) n.rotation = rotating.orig
    rotating.active = false
    rotating.nodeId = ''
    rotating.moved = false
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (resizing.active) {
    const moved = resizing.moved
    const n = local.nodes.find((x) => x.id === resizing.nodeId)
    if (cancelled && n && resizing.orig) {
      n.x = resizing.orig.x
      n.y = resizing.orig.y
      n.w = resizing.orig.w
      n.h = resizing.orig.h
    }
    resizing.active = false
    resizing.nodeId = ''
    resizing.orig = null
    resizing.moved = false
    resizing.grabWorld = null
    guides.value = []
    clearAutoConnect()
    if (moved && !cancelled) pushHistory()
    return
  }
  if (dragging.active) {
    const moved = dragging.moved
    const primaryId = dragging.primaryId
    const collapseId = dragging.collapseId
    const ctrlPending = dragging.ctrlPending
    if (cancelled) {
      const createdIds = [...dragging.createdIds]
      if (createdIds.length) {
        const createdSet = new Set(createdIds)
        local.nodes = local.nodes.filter((n) => !createdSet.has(n.id))
        local.edges = local.edges.filter((e) => !createdSet.has(e.from) && !createdSet.has(e.to))
        selectedIds.value = new Set(dragging.preDuplicateSelection)
      }
      for (const [id, orig] of Object.entries(dragging.origins)) {
        const n = local.nodes.find((x) => x.id === id)
        if (n && orig) {
          n.x = orig.x
          n.y = orig.y
        }
      }
      resetDraggingState()
      guides.value = []
      clearAutoConnect()
      return
    }
    const shouldAutoConnect = moved && !ctrlPending && autoConnect.active && autoConnect.to && dragging.originIds.includes(primaryId)
    const autoTo = shouldAutoConnect ? autoConnect.to : ''
    dragging.active = false
    guides.value = []
    clearAutoConnect()
    if (moved) {
      if (autoTo && primaryId) {
        const exists = local.edges.some((e) => e.from === primaryId && e.to === autoTo)
        if (!exists) local.edges.push(makeEdge(primaryId, autoTo))
      }
      pushHistory()
    } else if (ctrlPending && primaryId) {
      toggleNodeInSelection(primaryId)
    } else if (collapseId) {
      selectedIds.value = new Set([collapseId])
    }
    resetDraggingState()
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
    marquee.baseIds = []
    if (cancelled) {
      selectedIds.value = new Set(base)
      selectedEdgeIdx.value = -1
      return
    }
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
    const origX = panning.origX
    const origY = panning.origY
    panning.active = false
    panning.moved = false
    panning.button = 0
    panning.nodeId = ''
    if (cancelled) {
      view.x = origX
      view.y = origY
      return
    }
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

function selectEdge(idx, event) {
  cancelElementMenu()
  if (edgeLabelEdit.active && edgeLabelEdit.edgeIdx !== idx) commitEdgeLabelEdit()
  if (editingNodeId.value) commitLabelEditById(editingNodeId.value)
  selectedEdgeIdx.value = Number(idx)
  selectedIds.value = new Set()
  connectFrom.value = ''
  closeMenus()
}
function onEdgeHitPointerDown(idx, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  selectEdge(idx, event)
  const edge = local.edges[idx]
  if (!edge || isMindEdge(edge)) return
  edgePathDrag.active = true
  edgePathDrag.edgeIdx = Number(idx)
  edgePathDrag.startX = event.clientX
  edgePathDrag.startY = event.clientY
  edgePathDrag.origX = Number(edge.pathOffset?.x) || 0
  edgePathDrag.origY = Number(edge.pathOffset?.y) || 0
  edgePathDrag.had = !!edge.pathOffset
  edgePathDrag.moved = false
  // 折线按 ProcessOn 交互：每次只沿一个轴拖动当前中段（水平段上下拖 / 竖直段左右拖），带对齐吸附与参考虚线
  const geo = edgeMidGeometry(edge)
  const routing = edge.routing || 'elbow'
  const axis = routing === 'elbow' && geo ? (['left', 'right'].includes(geo.fromSide) ? 'x' : 'y') : 'free'
  edgePathDrag.axis = axis
  const w = toWorld(event.clientX, event.clientY)
  edgePathDrag.startCoord = axis === 'x' ? w.x : axis === 'y' ? w.y : 0
}
function isMindEdge(edge) {
  if (!edge) return false
  const f = local.nodes.find((n) => n.id === edge.from)
  const t = local.nodes.find((n) => n.id === edge.to)
  return !!(f && t && isMindKind(f) && isMindKind(t))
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

/* ---------- 四周附属描述文字（与图形同层，随图形移动缩放） ---------- */
function updateDescField(n, side, value) {
  if (!n || n.locked) return
  const val = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const next = { ...(n.desc || {}) }
  if (val) next[side] = val
  else delete next[side]
  if (Object.keys(next).length) n.desc = next
  else delete n.desc
}
function descValue(n, side) {
  return String(n?.desc?.[side] || '')
}
function hasDesc(n) {
  return !!(n?.desc && ['top', 'right', 'bottom', 'left'].some((s) => n.desc[s]))
}
function startDescEdit(n, side, event) {
  if (n.locked) return
  if (event) { event.stopPropagation(); event.preventDefault() }
  commitLabelEditById(n.id)
  editingNodeId.value = ''
  descEdit.active = true
  descEdit.nodeId = n.id
  descEdit.side = side
  descDraft.value = descValue(n, side)
  nextTick(() => {
    const el = descEditorEl.value
    ;(Array.isArray(el) ? el[0] : el)?.focus?.()
  })
}
function cancelDescEdit() {
  descEdit.active = false
  descEdit.nodeId = ''
  descEdit.side = ''
  descDraft.value = ''
}
function commitDescEdit() {
  if (!descEdit.active) return
  const n = local.nodes.find((x) => x.id === descEdit.nodeId)
  const side = descEdit.side
  const val = String(descDraft.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  descEdit.active = false
  descEdit.nodeId = ''
  descEdit.side = ''
  descDraft.value = ''
  if (!n || n.locked) return
  const old = descValue(n, side)
  if (old === val) return
  const next = { ...(n.desc || {}) }
  if (val) next[side] = val
  else delete next[side]
  if (Object.keys(next).length) n.desc = next
  else delete n.desc
  pushHistory()
}
function descBoxStyle(n, side) {
  const st = styleOf(n)
  const fontSize = Math.max(10, Math.min(15, Math.round((st.fontSize || 14) * 0.8)))
  // 附属文字位于图形外部（画布底），非朴素主题下映射为主题正文/次要文字色，随主题可读
  const color = isPlain.value ? '#475569' : themeBoardText('#475569', '#475569')
  const base = { position: 'absolute', fontSize: `${fontSize}px`, color, lineHeight: 1.3, fontWeight: 500, whiteSpace: 'pre', maxWidth: '180px', cursor: 'text' }
  if (side === 'top') return { ...base, left: '50%', bottom: '100%', transform: 'translate(-50%, -6px)', textAlign: 'center' }
  if (side === 'bottom') return { ...base, left: '50%', top: '100%', transform: 'translate(-50%, 6px)', textAlign: 'center' }
  if (side === 'left') return { ...base, right: '100%', top: '50%', transform: 'translate(-6px, -50%)', textAlign: 'right' }
  return { ...base, left: '100%', top: '50%', transform: 'translate(6px, -50%)', textAlign: 'left' }
}
function edgeMidGeometry(edge) {
  if (!edge) return null
  const from = local.nodes.find((n) => n.id === edge.from)
  const to = local.nodes.find((n) => n.id === edge.to)
  if (!from || !to) return null
  return edgeGeometry(from, to, edge.routing || 'elbow', edgeGeoOptions(edge))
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
  edgeLabelDrag.had = !!edge.labelOffset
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
  // 新建图形不展示默认文字（label 留空，双击后再输入）
  const node = createBoardShape(kind, x, y, '')
  ensureKindData(node)
  // 未选中图形时配置的默认文字样式：新建文字/图形默认按此展示
  applyDefaultTextStyle(node)
  local.nodes.push(node)
  selectedIds.value = new Set([node.id])
  selectedEdgeIdx.value = -1
  editingNodeId.value = ''
  connectFrom.value = ''
  pushHistory()
  void edit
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
  createShapeAtClient(kind, cx, cy, { edit: !isCompositeKind(kind) && !isTableKind(kind), offsetX: step, offsetY: step })
}
function insertKind(kind) {
  closeMenus()
  if (kind === 'image') {
    pickImageAtWorld(centerWorld())
    return
  }
  addShape(kind)
}
function createEdge(from, to, extra = {}) {
  if (!from || !to || from === to) return null
  const fromNode = local.nodes.find((n) => n.id === from)
  const toNode = local.nodes.find((n) => n.id === to)
  if (!fromNode || !toNode) return null
  // 思维导图 / 竖列思维导图 / 树形图不提供手动连线（子节点使用布局固定连线）
  if (isMindKind(fromNode) || isMindKind(toNode)) return null
  const existingIdx = local.edges.findIndex((e) => e.from === from && e.to === to)
  if (existingIdx >= 0) {
    selectEdge(existingIdx)
    return null
  }
  local.edges.push(makeEdge(from, to, extra))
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
  const val0 = Number(size) || 14
  const targets = writableTargets()
  if (!targets.length) {
    openDropdown.value = ''
    if (isDefaultsMode.value) {
      local.settings.defaults = { ...(local.settings.defaults || {}), textFontSize: val0 }
      scheduleAutoSave()
    }
    return
  }
  for (const n of targets) n.fontSize = val0
  openDropdown.value = ''
  pushHistory()
}
function chooseFontFamily(id) {
  const targets = writableTargets()
  if (!targets.length) {
    openDropdown.value = ''
    if (isDefaultsMode.value) {
      local.settings.defaults = { ...(local.settings.defaults || {}), textFontFamily: id || '' }
      scheduleAutoSave()
    }
    return
  }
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
  if (field === 'fill' && targets.length === 1 && targets[0].kind === 'table') {
    tableApplyStyle('bg', event.target.value, false)
    return
  }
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
  if (field === 'fill' && targets.length === 1 && targets[0].kind === 'table') {
    tableApplyStyle('bg', event.target.value, false)
    return
  }
  if (!targets.length && field === 'textColor' && isDefaultsMode.value) {
    local.settings.defaults = { ...(local.settings.defaults || {}), textColor: event.target.value }
    scheduleAutoSave()
    return
  }
  for (const n of targets) n[field] = event.target.value
}
function onToolbarNumberInput(field, event) {
  const targets = writableTargets()
  const val = Number(event.target.value)
  if (!Number.isFinite(val)) return
  for (const n of targets) n[field] = val
}
function onToolbarColorChange() {
  if (!writableTargets().length && isDefaultsMode.value) return
  pushHistory()
}
function onToolbarEdgeColorChange() {
  if (!targetEdges().length && isDefaultsMode.value) return
  pushHistory()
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
function setTextDir(dir) {
  const targets = writableTargets()
  if (!targets.length) return
  const next = dir === 'vertical' ? 'vertical' : 'horizontal'
  for (const n of targets) n.textDir = next
  pushHistory()
}
function toggleTextDir() {
  const targets = writableTargets()
  if (!targets.length) return
  const cur = targets.every((n) => n.textDir === 'vertical')
  setTextDir(cur ? 'horizontal' : 'vertical')
}
function applyLayerAction(mode) {
  openDropdown.value = ''
  arrangeSelection(mode)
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
  if (!edges.length && isDefaultsMode.value) {
    local.settings.defaults = { ...(local.settings.defaults || {}), edgeColor: event.target.value }
    scheduleAutoSave()
    return
  }
  for (const e of edges) e.color = event.target.value
}
/** 应用 UML 关系样式（继承/实现/关联/聚合/组合/依赖），自动匹配实线/虚线 */
function applyEdgeUml(id) {
  const edges = targetEdges()
  openDropdown.value = ''
  if (!edges.length) return
  const spec = BOARD_UML_STYLES.find((s) => s.id === id)
  for (const e of edges) {
    if (!id || e.uml === id) delete e.uml
    else e.uml = id
    if (spec && e.uml) {
      e.lineStyle = spec.dash ? 'dashed' : 'solid'
      if (spec.dash) e.dashed = true
      else delete e.dashed
    }
  }
  pushHistory()
}
/** 独立连接线图形的 UML 样式设置（与普通连线一致：再次点击/清空取消，保留起止箭头开关） */
function applyLineNodeUml(umlId) {
  const n = selectedLineNode.value
  openDropdown.value = ''
  if (!n || n.locked) return
  const spec = BOARD_UML_STYLES.find((x) => x.id === umlId)
  if (!umlId || n.uml === umlId) delete n.uml
  else n.uml = umlId
  if (spec && n.uml) n.lineStyle = spec.dash ? 'dashed' : 'solid'
  pushHistory()
}
function applyLineNodeLineStyle(id) {
  const n = selectedLineNode.value
  openDropdown.value = ''
  if (!n || n.locked) return
  if (!BOARD_LINE_STYLES.some((l) => l.id === id)) return
  n.lineStyle = id
  pushHistory()
}
function applyLineNodeRouting(id) {
  const n = selectedLineNode.value
  if (!n || n.locked) return
  n.routing = ['straight', 'elbow', 'curve'].includes(id) ? id : 'elbow'
  pushHistory()
}
function onLineNodeFlagChange(field, value) {
  const n = selectedLineNode.value
  if (!n || n.locked) return
  if (field === 'arrowEnd') {
    if (value) n.arrowEnd = true
    else n.arrowEnd = false
  } else if (field === 'arrowStart') {
    if (value) n.arrowStart = true
    else delete n.arrowStart
  } else {
    if (value) n[field] = true
    else delete n[field]
  }
  pushHistory()
}
function onLineNodeColorInput(event) {
  const n = selectedLineNode.value
  if (!n || n.locked) return
  n.stroke = event.target.value
}
function onLineNodeLabelInput(event) {
  const n = selectedLineNode.value
  if (!n || n.locked) return
  n.label = String(event.target.value || '').slice(0, 120)
}
function applyEdgeLineStyle(id) {
  const edges = targetEdges()
  openDropdown.value = ''
  if (!edges.length) {
    if (isDefaultsMode.value) {
      local.settings.defaults = { ...(local.settings.defaults || {}), edgeLineStyle: id }
      scheduleAutoSave()
    }
    return
  }
  for (const e of edges) {
    e.lineStyle = id
    if (['dashed', 'dotted', 'dashdot', 'hand-dashed'].includes(id)) e.dashed = true
    else delete e.dashed
  }
  pushHistory()
}
function applyEdgeRouting(id) {
  if (!['straight', 'elbow', 'curve'].includes(id)) id = 'elbow'
  const edges = targetEdges()
  openDropdown.value = ''
  if (!edges.length) {
    if (isDefaultsMode.value) {
      local.settings.defaults = { ...(local.settings.defaults || {}), edgeRouting: id }
      scheduleAutoSave()
    }
    return
  }
  for (const e of edges) e.routing = id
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
  const mh = 420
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
  else if (action === 'download-png') exportPng()
  else if (action === 'download-svg') exportSvg()
  else if (action === 'download-json') exportJson()
}

/* ---------- 四边 + 号 ---------- */

function onPlusPointerDown(n, side, event) {
  if (n.locked) return
  if (event.button !== 0 && event.pointerType === 'mouse') return
  hideShapeTip()
  sidePicker.active = false
  plusDrag.active = true
  plusDrag.nodeId = n.id
  plusDrag.side = side
  plusDrag.t = 0.5
  plusDrag.hoverMode = false
  plusDrag.startX = event.clientX
  plusDrag.startY = event.clientY
  plusDrag.moved = false
}
function onSidePlusClick(n, side, event) {
  if (Date.now() < suppressSideClickUntil) return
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
  for (const k of ['fill', 'stroke', 'textColor', 'textBg', 'fontSize', 'fontFamily', 'bold', 'italic', 'underline', 'textAlign', 'textDir', 'lineHeight', 'letterSpacing', 'lineStyle', 'image', 'table', 'chart', 'gantt', 'pools', 'swimlaneTitle', 'titleHidden', 'titleLine', 'headerH', 'labelW', 'desc', 'titleBg', 'titleFontSize', 'titleColor', 'titleBold', 'headerFontSize', 'headerColor', 'headerBold']) {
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
  if (useKind === shapeKindOf(src)) {
    copyNodeContentForClone(src, node)
  } else if (shapeKindOf(node) === 'text') {
    applyDefaultTextStyle(node)
  }
  ensureKindData(node)
  const pos = sidePosition(src, side, node.w, node.h)
  node.x = snap(pos.x)
  node.y = snap(pos.y)
  local.nodes.push(node)
  const from = (side === 'left' || side === 'top') ? node.id : src.id
  const to = (side === 'left' || side === 'top') ? src.id : node.id
  local.edges.push(makeEdge(from, to))
  selectedIds.value = new Set([node.id])
  selectedEdgeIdx.value = -1
  pushHistory()
  return node
}
function chooseSideShape(kind) {
  const p = sidePicker
  sidePicker.active = false
  if (!p.nodeId || !kind) return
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
  compositeEdit.pos = null
}

/** 拖动复合图形编辑浮层（按住标题栏），不覆盖原图形位置由用户自由摆放 */
function startCompositeEditorDrag(event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.preventDefault()
  const vpRect = viewportEl.value?.getBoundingClientRect()
  const editorRect = compositeEditorEl.value?.getBoundingClientRect()
  const style = compositeEditorStyle.value || {}
  const x = vpRect && editorRect ? editorRect.left - vpRect.left : parseFloat(style.left) || 20
  const y = vpRect && editorRect ? editorRect.top - vpRect.top : parseFloat(style.top) || 20
  const hadPos = compositeEdit.pos !== null
  const prevPos = compositeEdit.pos ? { ...compositeEdit.pos } : null
  compositeEdit.pos = { x, y }
  compositeEdit.drag.active = true
  compositeEdit.drag.moved = false
  compositeEdit.drag.startX = event.clientX
  compositeEdit.drag.startY = event.clientY
  compositeEdit.drag.origX = compositeEdit.pos.x
  compositeEdit.drag.origY = compositeEdit.pos.y
  compositeEdit.drag.hadPos = hadPos
  compositeEdit.drag.prevPos = prevPos
}
function tableAddRow(n) {
  const t = normalizeTable(n.table)
  if (t.rows >= 20) return
  n.table = tableInsertRow(t, t.rows)
  pushHistory()
}
function tableDelRow(n) {
  const t = normalizeTable(n.table)
  if (t.rows <= 1) return
  t.rows -= 1
  t.cells.pop()
  t.rowHeights.pop()
  n.table = normalizeTable(t)
  pushHistory()
}
function tableAddCol(n) {
  const t = normalizeTable(n.table)
  if (t.cols >= 12) return
  n.table = tableInsertCol(t, t.cols)
  pushHistory()
}
function tableDelCol(n) {
  const t = normalizeTable(n.table)
  if (t.cols <= 1) return
  t.cols -= 1
  for (const row of t.cells) row.pop()
  t.colWidths.pop()
  n.table = normalizeTable(t)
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
/** 重置泳池背景色为默认（恢复素净底色） */
function resetPoolColor(n) {
  if (!n || n.locked || !Array.isArray(n.pools) || !n.pools.length) return
  const i = selectedSwimlanePoolIndex.value
  if (n.pools[i]) n.pools[i].color = 'transparent'
  pushHistory()
}
/** UML 类/枚举/接口编辑 */
function updateUmlName(n, val) {
  if (!n || n.locked) return
  n.uml = normalizeUmlData({ ...(n.uml || defaultUmlData(n.kind)), name: val }, n.kind)
}
function updateUmlLine(n, field, index, val) {
  if (!n || n.locked) return
  const data = normalizeUmlData(n.uml, n.kind)
  if (!Array.isArray(data[field])) return
  data[field][index] = String(val || '').slice(0, 120)
  n.uml = data
}
function umlAddLine(n, field, seed) {
  if (!n || n.locked) return
  const data = normalizeUmlData(n.uml, n.kind)
  if (!Array.isArray(data[field])) return
  data[field].push(String(seed || ''))
  n.uml = data
  pushHistory()
}
function umlDelLine(n, field, index) {
  if (!n || n.locked) return
  const data = normalizeUmlData(n.uml, n.kind)
  if (!Array.isArray(data[field])) return
  data[field].splice(index, 1)
  n.uml = data
  pushHistory()
}
/** 思维导图 / 树形图节点操作 */
function mindHasChildren(n) {
  return local.edges.some((e) => e.from === n.id)
}
function mindHasParent(n) {
  return local.edges.some((e) => e.to === n.id)
}
/** 思维导图 / 树形图：自动树形布局，避免任何子节点重叠 */
function mindRootNode(n) {
  const byId = new Map(local.nodes.map((x) => [x.id, x]))
  let cur = n
  const seen = new Set()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    const parentEdge = local.edges.find((e) => e.to === cur.id)
    if (!parentEdge) break
    cur = byId.get(parentEdge.from)
  }
  return cur || n
}
function mindRelayout(rootId = null) {
  const mindNodes = local.nodes.filter((n) => isMindKind(n))
  if (!mindNodes.length) return
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const childrenOf = new Map()
  const hasParent = new Set()
  for (const e of local.edges) {
    const f = byId.get(e.from)
    const t = byId.get(e.to)
    if (!f || !t || !isMindKind(f) || !isMindKind(t)) continue
    if (!childrenOf.has(e.from)) childrenOf.set(e.from, [])
    childrenOf.get(e.from).push(e.to)
    hasParent.add(e.to)
  }
  const roots = mindNodes.filter((n) => !hasParent.has(n.id))
  if (!roots.length) return
  const target = rootId ? roots.find((n) => String(n.id) === String(rootId)) : null
  const layoutRoots = target ? [target] : roots
  const NODE_W = 150
  const NODE_H = 46
  for (const root of layoutRoots) {
    const vertical = root.dir === 'v' || root.dir === 'vertical' || root.kind === 'tree' || root.kind === 'mindmap_v'
    const GAP_X = vertical ? 34 : 64
    const GAP_Y = vertical ? 56 : 16
    const spanMemo = new Map()
    // 计算子树跨度（叶子占 1 行，折叠节点视为叶子）
    const spanOf = (id) => {
      if (spanMemo.has(id)) return spanMemo.get(id)
      const n = byId.get(id)
      const kids = n?.collapsed ? [] : (childrenOf.get(id) || [])
      const span = kids.length ? kids.reduce((sum, k) => sum + spanOf(k), 0) : 1
      spanMemo.set(id, span)
      return span
    }
    const totalSpan = spanOf(root.id) || 1
    const baseX = root.x
    const baseY = root.y
    const depthMap = new Map()
    const placedIds = new Set()
    const place = (id, depth, rowStart) => {
      const n = byId.get(id)
      if (!n) return
      const span = spanMemo.get(id) || 1
      n.w = NODE_W
      n.h = NODE_H
      depthMap.set(n.id, depth)
      placedIds.add(n.id)
      if (depth === 0) {
        n.x = baseX
        n.y = baseY
      } else if (vertical) {
        n.x = Math.round(baseX + (rowStart + span / 2 - totalSpan / 2) * (NODE_W + GAP_X))
        n.y = Math.round(baseY + depth * (NODE_H + GAP_Y))
      } else {
        n.x = Math.round(baseX + depth * (NODE_W + GAP_X))
        n.y = Math.round(baseY + (rowStart + span / 2 - totalSpan / 2) * (NODE_H + GAP_Y))
      }
      const kids = n.collapsed ? [] : (childrenOf.get(id) || [])
      let cursor = rowStart
      for (const kid of kids) {
        place(kid, depth + 1, cursor)
        cursor += spanMemo.get(kid) || 1
      }
    }
    place(root.id, 0, 0)
    // 固定连线：思维导图（横向）用曲线，竖列思维导图 / 树形图用正交固定连线；锚点固定在父子相对边
    for (const e of local.edges) {
      if (!placedIds.has(e.from) || !placedIds.has(e.to)) continue
      if (!(childrenOf.get(e.from) || []).includes(e.to)) continue
      if (vertical) {
        e.routing = 'elbow'
        e.fromAnchor = { side: 'bottom', t: 0.5 }
        e.toAnchor = { side: 'top', t: 0.5 }
        delete e.pathOffset
      } else {
        e.routing = 'curve'
        e.fromAnchor = { side: 'right', t: 0.5 }
        e.toAnchor = { side: 'left', t: 0.5 }
        delete e.pathOffset
      }
    }
    // 差异化节点样式
    for (const id of placedIds) {
      const n = byId.get(id)
      if (!n) continue
      const depth = depthMap.get(id) || 0
      if (depth === 0) { n.fill = '#4f46e5'; n.stroke = '#4338ca'; n.textColor = '#ffffff'; n.fontWeight = 700 }
      else if (depth === 1) { n.fill = '#eef2ff'; n.stroke = '#818cf8'; n.textColor = '#312e81'; n.fontWeight = 600 }
      else { n.fill = '#ffffff'; n.stroke = '#cbd5e1'; n.textColor = '#334155'; n.fontWeight = 500 }
    }
  }
}
function mindDepth(id, rootId, childrenOf, seen) {
  if (id === rootId || seen.has(id)) return 0
  seen.add(id)
  for (const [parent, kids] of childrenOf) {
    if (kids.includes(id)) return 1 + mindDepth(parent, rootId, childrenOf, seen)
  }
  return 1
}
function mindAddChild(parent) {
  if (!parent || parent.locked) return
  const root = mindRootNode(parent)
  const vertical = root.dir === 'v' || root.dir === 'vertical' || parent.kind === 'tree' || parent.kind === 'mindmap_v'
  const child = createBoardShape(parent.kind, parent.x + (vertical ? 0 : parent.w + 52), parent.y + (vertical ? parent.h + 52 : 0), '')
  child.dir = root.dir || (vertical ? 'v' : 'h')
  ensureKindData(child)
  local.nodes.push(child)
  local.edges.push({ from: parent.id, to: child.id, label: '' })
  delete parent.collapsed
  mindRelayout(root.id)
  selectedIds.value = new Set([child.id])
  pushHistory()
}
function mindToggleCollapse(n) {
  if (!n || n.locked) return
  if (n.collapsed) delete n.collapsed
  else n.collapsed = true
  mindRelayout(mindRootNode(n).id)
  if (n.collapsed) {
    const hidden = hiddenMindIds.value
    if ([...selectedIds.value].some((id) => hidden.has(id))) selectedIds.value = new Set([n.id])
  }
  pushHistory()
}
function mindDelNode(n) {
  if (!n || n.locked) return
  const root = mindRootNode(n)
  const removeIds = new Set([n.id])
  let changed = true
  while (changed) {
    changed = false
    for (const e of local.edges) {
      if (removeIds.has(e.from) && !removeIds.has(e.to)) { removeIds.add(e.to); changed = true }
    }
  }
  local.nodes = local.nodes.filter((x) => !removeIds.has(x.id))
  local.edges = local.edges.filter((e) => !removeIds.has(e.from) && !removeIds.has(e.to))
  mindRelayout(root.id)
  selectedIds.value = new Set()
  pushHistory()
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
  pools.push({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: `泳池 ${pools.length + 1}`, color: ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'][pools.length % 6], size: 1 })
  clampSelectedSwimlanePoolIndex()
  pushHistory()
}
function poolDel(n, i) {
  const pools = ensurePools(n)
  if (pools.length <= 1) return
  const selected = selectedSwimlane.value?.id === n.id ? selectedSwimlanePoolIndex.value : -1
  pools.splice(i, 1)
  if (selected > i) selectedSwimlanePoolIndex.value = selected - 1
  clampSelectedSwimlanePoolIndex()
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
      local.edges.push(makeEdge(from, to))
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
  // 仅画板内部的输入框/文本编辑器独占键盘；弹窗打开后背景文档的 contenteditable 不应阻塞画板快捷键
  const editable = isEditableTarget(event.target) && !!shellEl.value?.contains?.(event.target)
  if (event.key === 'Escape') {
    if (editable) return
    if (openDropdown.value) { openDropdown.value = ''; event.preventDefault(); return }
    if (openMenu.value) { openMenu.value = ''; event.preventDefault(); return }
    if (templatePending.value) { templatePending.value = ''; event.preventDefault(); return }
    if (contextMenu.visible) { contextMenu.visible = false; event.preventDefault(); return }
    if (sidePicker.active) { sidePicker.active = false; event.preventDefault(); return }
    if (laneEdit.active) { cancelLaneEdit(); event.preventDefault(); return }
    if (cellEdit.active) { cancelCellEdit(); event.preventDefault(); return }
    if (compositeEdit.active) { compositeEdit.active = false; event.preventDefault(); return }
    if (edgeLabelEdit.active) { cancelEdgeLabelEdit(); event.preventDefault(); return }
    if (lineEndpointDrag.active) {
      resetLineEndpointDrag()
      guides.value = []
      event.preventDefault()
      event.stopPropagation()
      return
    }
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
    // Ctrl+S 手动立即保存画板
    autoSave()
    return
  }
  if (key === 'delete' || key === 'backspace') {
    event.preventDefault()
    event.stopPropagation()
    deleteSelection()
    return
  }
  if (event.key.startsWith('Arrow') && selectedEdge.value && !editingNodeId.value) {
    // 选中普通连线：方向键微调路径偏移（1px / Shift 10px），端点锚定不变、正交折线仍保持正交
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    const cur = selectedEdge.value.pathOffset || { x: 0, y: 0 }
    let nx = Number(cur.x) || 0
    let ny = Number(cur.y) || 0
    if (event.key === 'ArrowLeft') nx -= step
    else if (event.key === 'ArrowRight') nx += step
    else if (event.key === 'ArrowUp') ny -= step
    else if (event.key === 'ArrowDown') ny += step
    if (nx || ny) selectedEdge.value.pathOffset = { x: nx, y: ny }
    else delete selectedEdge.value.pathOffset
    pushHistory()
    return
  }
  if (event.key.startsWith('Arrow') && writableTargets().length) {
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    for (const n of writableTargets()) {
      if (event.key === 'ArrowLeft') n.x -= step
      else if (event.key === 'ArrowRight') n.x += step
      else if (event.key === 'ArrowUp') n.y -= step
      else if (event.key === 'ArrowDown') n.y += step
      // 独立连接线整体平移时保持两端相对位置（x/y 同步位移，rotation/w/h 不变）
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
    sidePicker.active = false
  }
  if (templatePreview.visible && !t?.closest?.('[data-board-template-menu]')) templatePreview.visible = false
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
  (isOpen) => {
    if (isOpen) {
      attachWheel()
      // 打开画板时释放背景文档焦点，避免方向键/删除等快捷键被背景编辑区拦截
      nextTick(() => {
        const active = document.activeElement
        if (active && active !== document.body && !shellEl.value?.contains?.(active)) active.blur?.()
      })
    } else detachWheel()
  },
)

function disconnectCompositeResizeObserver() {
  if (compositeResizeObserver) {
    compositeResizeObserver.disconnect()
    compositeResizeObserver = null
  }
}
function syncCompositeEditorSize() {
  const el = compositeEditorEl.value
  if (!el) return
  compositeEditorSize.w = el.offsetWidth
  compositeEditorSize.h = el.offsetHeight
}
watch(
  [() => compositeEdit.active, () => compositeEdit.nodeId],
  ([active, nodeId]) => {
    disconnectCompositeResizeObserver()
    if (!active || !nodeId) {
      compositeEditorSize.w = 0
      compositeEditorSize.h = 0
      return
    }
    nextTick(() => {
      if (!compositeEdit.active || compositeEdit.nodeId !== nodeId) return
      const el = compositeEditorEl.value
      if (!el) return
      syncCompositeEditorSize()
      if (typeof ResizeObserver === 'undefined') return
      compositeResizeObserver = new ResizeObserver(() => {
        const current = compositeEditorEl.value
        if (!current) return
        compositeEditorSize.w = current.offsetWidth
        compositeEditorSize.h = current.offsetHeight
      })
      compositeResizeObserver.observe(el)
    })
  },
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
  setBoardOpen(false)
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  window.removeEventListener('keydown', onWindowKeydown)
  window.removeEventListener('paste', onWindowPaste)
  window.removeEventListener('pointerdown', onDocPointerDownCapture, true)
  window.removeEventListener('fullscreenchange', onFullscreenChange)
  disconnectCompositeResizeObserver()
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
  color: var(--text);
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
.board-edges.board-edge-layer {
  z-index: 2;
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
  cursor: grab;
}
.board-edges .edge-endpoint:hover {
  fill: #dbeafe;
  stroke-width: 2.4;
}
.board-edges .edge-endpoint:active {
  cursor: grabbing;
}
.board-edges .board-mind-edge {
  pointer-events: none;
}
.board-edges .edge-endpoint.is-locked {
  fill: #eff6ff;
  stroke: #93c5fd;
  stroke-width: 1.5;
}
.board-line-handles {
  overflow: visible;
  pointer-events: none;
}
.board-line-handles .line-endpoint-hit {
  fill: transparent;
  pointer-events: all;
  cursor: grab;
  touch-action: none;
}
.board-line-handles .line-endpoint-hit:active {
  cursor: grabbing;
}
.board-line-handles .line-endpoint {
  cursor: grab;
  touch-action: none;
}
.board-line-handles .line-endpoint-dot {
  fill: #2563eb;
  pointer-events: none;
}
.board-line-links .edge-hit {
  pointer-events: stroke;
  cursor: pointer;
}
.board-node-el.is-linked-line {
  pointer-events: none;
  outline: none !important;
}
.board-node-el.is-line-node {
  pointer-events: none !important;
  outline: none !important;
  background: transparent !important;
  filter: none !important;
}
.board-node-el.is-line-node.is-selected,
.board-node-el.is-line-node.is-connect-source,
.board-node-el.is-line-node.is-connect-target,
.board-node-el.is-line-node.is-auto-connect-target {
  outline: none !important;
  box-shadow: none !important;
}
.board-node-el.is-line-node .node-label,
.board-node-el.is-line-node .node-label-editor,
.board-node-el.is-line-node .node-desc,
.board-node-el.is-line-node .node-lock-badge {
  display: none !important;
}
.node-line-link-placeholder {
  display: none;
}
.edge-hover-dot {
  position: absolute;
  border-radius: 9999px;
  background: #ef4444;
  border: 1.5px solid var(--line);
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.22);
  pointer-events: all;
  cursor: crosshair;
  z-index: 12;
  transition: transform 0.1s ease;
}
.edge-hover-dot::after {
  content: '';
  position: absolute;
  inset: -8px;
}
.edge-hover-dot:hover {
  transform: scale(1.25);
}
.edge-hover-plus {
  position: absolute;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: 9999px;
  border: 1.5px solid var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
  font-weight: 600;
  line-height: 1;
  cursor: crosshair;
  pointer-events: all;
  z-index: 13;
  box-shadow: 0 2px 8px rgba(37, 99, 235, 0.28), 0 0 0 3px rgba(255, 255, 255, 0.85);
  transition: transform 0.1s ease, background-color 0.1s ease;
}
.edge-hover-plus:hover {
  background: var(--dr-accent-soft);
  transform: scale(1.06);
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
  outline: 2px solid var(--dr-accent-solid);
  outline-offset: 2px;
  border-radius: 6px;
}
.board-node-el.is-locked {
  cursor: default;
}
.board-node-el.is-connect-source {
  outline: 2px dashed var(--dr-accent-solid);
  outline-offset: 3px;
  border-radius: 6px;
}
.board-node-el.is-connect-target {
  outline: 2px solid var(--success);
  outline-offset: 3px;
  border-radius: 6px;
}
.board-node-el.is-auto-connect-target {
  outline: 2px dashed var(--amber);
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
  border: 1px dashed var(--dr-accent-solid);
  border-radius: 4px;
  background: transparent;
  padding: 3px 6px;
  text-align: center;
  outline: none;
  resize: none;
  white-space: pre;
  overflow-x: auto;
  overflow-y: hidden;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
  color: inherit;
}
.board-desc-fields {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border-radius: 8px;
  background: rgba(248, 250, 252, 0.9);
  border: 1px solid rgba(226, 232, 240, 0.9);
}
.board-desc-fields .board-field-label {
  margin-bottom: 2px;
}
/* 四周附属描述文字：与图形同层，不遮挡图形主体 */
.node-desc-text,
.node-desc-editor {
  z-index: 7;
  pointer-events: auto;
  text-shadow: 0 1px 2px rgba(255, 255, 255, 0.9);
}
.node-desc-text {
  cursor: text;
  transition: color 0.15s ease;
}
.node-desc-text:hover {
  color: var(--dr-accent-text) !important;
}
.node-desc-editor {
  box-sizing: border-box;
  border: 1px dashed var(--dr-accent-solid);
  border-radius: 4px;
  background: var(--panel);
  padding: 1px 4px;
  outline: none;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
  min-width: 28px;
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
  border: 1.5px solid var(--dr-accent-solid);
  background: var(--panel);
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
  border: 1.5px solid var(--dr-accent-solid);
  background: var(--panel);
  color: var(--dr-accent-text);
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
  border: 1.5px solid var(--dr-accent-line);
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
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
  background: var(--dr-accent-soft);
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
  background: var(--panel);
  border: 1.5px solid var(--dr-accent-solid);
  z-index: 8;
  pointer-events: all;
  opacity: 0.9;
  transition: transform 0.12s ease, background-color 0.12s ease;
}
.connect-anchor:hover {
  transform: scale(1.25);
  background: var(--dr-accent-solid);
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
  border: 1.5px solid var(--dr-accent-solid);
  background: var(--panel);
  font-size: 11px;
  color: var(--text);
  outline: none;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16), 0 4px 12px rgba(15, 23, 42, 0.12);
}
.board-marquee {
  position: absolute;
  z-index: 15;
  border: 1px solid var(--dr-accent-solid);
  background: rgba(59, 130, 246, 0.1);
  border-radius: 2px;
  pointer-events: none;
}

.board-composite-editor {
  position: absolute;
  z-index: 28;
  background: var(--panel);
  border: 1px solid var(--line);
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
  background: var(--panel);
  border: 1px solid var(--line);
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
  background: var(--panel);
  border: 1px solid var(--line);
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


/* ---------- 精简高级风格：格式栏 / 颜色工具 / 下拉 ---------- */
.board-format-bar {
  @apply flex flex-wrap items-center gap-0.5 px-3 py-1.5 border-t border-surface-100 bg-white text-[11px];
}
.board-fmt-trigger {
  @apply inline-flex items-center justify-between gap-1 h-7 px-1.5 rounded-md border border-transparent bg-transparent text-[12px] text-gray-700 hover:bg-surface-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed;
}
.board-fmt-font { width: 92px; }
.board-fmt-size { width: 62px; }
.board-fmt-btn {
  @apply inline-flex items-center justify-center h-7 min-w-[26px] px-1.5 rounded-md border border-transparent bg-transparent text-[12px] text-gray-600 hover:bg-surface-100 hover:text-primary-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed;
}
.board-fmt-btn.is-active {
  @apply bg-primary-50 text-primary-700;
}
.board-fmt-divider {
  @apply inline-block w-px h-4 bg-surface-200 mx-1;
}
.board-caret {
  @apply text-[9px] text-gray-400;
}
.board-stepper {
  display: inline-flex;
  flex-direction: column;
  line-height: 7px;
  font-size: 7px;
  color: var(--faint);
  margin-left: 2px;
}
.board-stepper i { font-style: normal; }
.board-color-tool {
  @apply relative inline-flex items-center justify-center w-8 h-7 rounded-md text-gray-600 hover:bg-surface-100 cursor-pointer select-none;
}
.board-color-tool-input {
  @apply absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed;
}
.board-color-letter {
  @apply text-[13px] font-semibold leading-none border-b-2 border-solid px-0.5 pb-0.5;
}
.board-color-bar {
  position: absolute;
  left: 7px;
  right: 7px;
  bottom: 3px;
  height: 3px;
  border-radius: 2px;
}
.board-select-clean {
  @apply border-transparent bg-surface-50 hover:bg-surface-100 h-8;
}
.board-panel-color {
  @apply block rounded-lg bg-surface-50 px-2 py-1.5;
}
.board-dropdown-menu {
  @apply shadow-xl border-surface-200;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
}
.board-field-input {
  @apply bg-surface-50 border-transparent hover:bg-surface-100 focus:bg-white focus:border-primary-500;
}

/* ---------- 文案内联编辑框：尺寸跟随文字、轻量美观 ---------- */
.node-label-editor {
  position: absolute;
  z-index: 6;
  box-sizing: border-box;
  border: 1px solid var(--dr-accent-solid);
  border-radius: 4px;
  padding: 3px 5px;
  outline: none;
  resize: none;
  overflow: hidden;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);
  backdrop-filter: blur(1px);
}
.node-label-editor:focus {
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2), 0 2px 8px rgba(15, 23, 42, 0.1);
}

/* ---------- 表格：画布内直接编辑 + 列宽行高拖拽 ---------- */
.board-table-shell {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border: 1.5px solid var(--line-strong);
  border-radius: 2px;
  /* 边框区域可命中（拖边框移动表格）；单元格区域由 grid 接管（拖选/编辑） */
  pointer-events: auto;
}
.board-table-grid {
  position: absolute;
  inset: 0;
  display: grid;
  pointer-events: auto;
}
.board-table-cell {
  position: relative;
  min-width: 0;
  min-height: 0;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  border-right: 1px solid;
  border-bottom: 1px solid;
  font-size: 12px;
  line-height: 1.25;
  overflow: hidden;
  box-sizing: border-box;
}
.board-table-cell.is-header {
  background: rgba(241, 245, 249, 0.85);
  font-weight: 600;
}
.board-table-cell.is-editing {
  padding: 0;
}
.board-cell-input {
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
}
.table-col-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 10px;
  margin-left: -5px;
  z-index: 9;
  cursor: col-resize;
  pointer-events: all;
}
.table-col-resizer::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.table-col-resizer:hover::after {
  background: var(--dr-accent-solid);
}
/* 最外边界手柄：向内收，避免被表格 overflow 裁切 */
.table-col-resizer.is-edge {
  margin-left: -10px;
}
.table-col-resizer.is-edge:hover::after {
  background: var(--dr-accent-solid);
}
.table-row-resizer {
  position: absolute;
  left: 0;
  right: 0;
  height: 10px;
  margin-top: -5px;
  z-index: 9;
  cursor: row-resize;
  pointer-events: all;
}
.table-row-resizer::after {
  content: '';
  position: absolute;
  top: 4px;
  left: 0;
  right: 0;
  height: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.table-row-resizer:hover::after {
  background: var(--dr-accent-solid);
}
.table-row-resizer.is-edge {
  margin-top: -10px;
}

/* ---------- 泳道：分隔线拖拽 / 内联文字编辑 / 快捷工具栏 ---------- */
.lane-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 12px;
  margin-left: -6px;
  z-index: 9;
  cursor: col-resize;
  pointer-events: all;
}
.lane-resizer::after {
  content: '';
  position: absolute;
  left: 5px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.lane-resizer:hover::after {
  background: var(--dr-accent-solid);
}
.board-lane-editor {
  position: absolute;
  z-index: 26;
  box-sizing: border-box;
  border: 1.5px solid var(--dr-accent-solid);
  border-radius: 4px;
  background: var(--panel);
  padding: 0 6px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  outline: none;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16), 0 4px 12px rgba(15, 23, 42, 0.12);
}
.board-swimlane-toolbar,
.board-table-toolbar {
  position: absolute;
  z-index: 29;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 34px;
  padding: 0 7px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.1), 0 1px 2px rgba(15, 23, 42, 0.06);
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}
.board-table-toolbar {
  box-sizing: border-box;
  max-width: calc(100% - 16px);
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}
.board-table-toolbar::-webkit-scrollbar {
  display: none;
}
.board-stb-label {
  padding: 0 3px;
  font-weight: 500;
  color: var(--muted);
}
.board-stb-btn {
  @apply inline-flex items-center justify-center w-6 h-6 rounded-md text-gray-500 disabled:opacity-30 disabled:cursor-not-allowed;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease, transform 0.08s ease;
}
.board-stb-btn:hover:not(:disabled) {
  background: var(--elev);
  color: var(--dr-accent-text);
}
.board-stb-btn:active:not(:disabled) {
  transform: scale(0.94);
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
}
.board-tb-color input {
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}

/* ---------- 模板预览与拖拽虚影 ---------- */
.board-template-preview {
  position: fixed;
  z-index: 190;
  width: 272px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.2);
  overflow: hidden;
  pointer-events: none;
}
.board-template-preview-canvas {
  width: 100%;
  height: 182px;
  padding: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg);
  overflow: hidden;
}
.board-template-preview-canvas :deep(svg) {
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
}
.board-template-ghost {
  position: fixed;
  z-index: 200;
  width: 190px;
  pointer-events: none;
  background: var(--panel);
  border: 1px solid var(--dr-accent-line);
  border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.22);
  overflow: hidden;
  opacity: 0.94;
}

/* ---------- 泳道标题横线 / 横向泳道分隔线 / 表格单元格选中 / 面板内联排版 ---------- */
.swimlane-title-area {
  position: absolute;
  z-index: 3;
  cursor: default;
  pointer-events: none;
  border-radius: 3px;
}
/* 主标题区底边边界线：仅这条线响应高度拖拽 */
.swimlane-title-line {
  position: absolute;
  left: 0;
  right: 0;
  width: 100%;
  height: 10px;
  margin-top: -5px;
  padding: 0;
  border: 0;
  background: transparent;
  z-index: 11;
  pointer-events: all;
  cursor: ns-resize;
}
.swimlane-title-line::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 4px;
  height: 2px;
  border-radius: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.swimlane-title-line:hover::after {
  background: rgba(59, 130, 246, 0.65);
}
.swimlane-title-handle {
  position: absolute;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  margin-top: -5px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid var(--dr-accent-solid);
  background: var(--panel);
  z-index: 11;
  pointer-events: all;
  cursor: ew-resize;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.16);
}
.swimlane-title-handle-h {
  cursor: ns-resize;
}
.swimlane-sub-line {
  position: absolute;
  height: 10px;
  margin-top: -5px;
  z-index: 10;
  cursor: ns-resize;
  pointer-events: all;
  background: transparent;
  border: 0;
  padding: 0;
}
.swimlane-sub-line::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 4px;
  height: 2px;
  border-radius: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.swimlane-sub-line:hover::after {
  background: rgba(59, 130, 246, 0.6);
}
.swimlane-label-resizer {
  position: absolute;
  width: 10px;
  margin-left: -5px;
  z-index: 14;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: ew-resize;
  pointer-events: all;
}
.swimlane-label-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 4px;
  width: 2px;
  border-radius: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.swimlane-label-resizer:hover::after {
  background: var(--dr-accent-solid);
}
.swimlane-pool-selected {
  position: absolute;
  z-index: 4;
  pointer-events: none;
  border: 2px solid rgba(37, 99, 235, 0.75);
  background: rgba(59, 130, 246, 0.08);
  box-sizing: border-box;
}
.lane-row-resizer {
  position: absolute;
  top: auto;
  bottom: auto;
  left: 0;
  right: 0;
  width: auto;
  height: 12px;
  margin-left: 0;
  margin-top: -6px;
  z-index: 12;
  cursor: row-resize;
  pointer-events: all;
}
.lane-row-resizer::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 5px;
  bottom: auto;
  width: auto;
  height: 2px;
  background: transparent;
  transition: background-color 0.12s ease;
}
.lane-row-resizer:hover::after {
  background: var(--dr-accent-solid);
}
.board-panel-inline-menu {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg);
  padding: 10px;
}
.board-table-cell.is-header {
  background: var(--elev);
  font-weight: 600;
}
.board-table-cell.is-cell-selected {
  box-shadow: inset 0 0 0 2px rgba(59, 130, 246, 0.65);
  z-index: 2;
}
.board-fade-enter-active,
.board-fade-leave-active {
  transition: opacity 0.18s ease;
}
.board-fade-enter-from,
.board-fade-leave-to {
  opacity: 0;
}

/* ===== 表格：行列热区 / 插入按钮 / 上下文工具栏 / 快捷菜单 ===== */
.bt-col-hotzones {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 8px;
  display: grid;
  z-index: 8;
  pointer-events: none;
}
.bt-col-hot {
  pointer-events: auto;
  cursor: pointer;
  border-right: 1px solid transparent;
  background: transparent;
  transition: background-color 0.12s ease;
}
.bt-col-hot:hover {
  background: rgba(59, 130, 246, 0.35);
}
.bt-col-hot.is-active {
  background: rgba(59, 130, 246, 0.55);
}
.bt-row-hotzones {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 8px;
  display: grid;
  z-index: 8;
  pointer-events: none;
}
.bt-row-hot {
  pointer-events: auto;
  cursor: pointer;
  border-bottom: 1px solid transparent;
  background: transparent;
  transition: background-color 0.12s ease;
}
.bt-row-hot:hover {
  background: rgba(59, 130, 246, 0.35);
}
.bt-row-hot.is-active {
  background: rgba(59, 130, 246, 0.55);
}
.bt-insert {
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
  pointer-events: auto;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.12s ease, transform 0.14s ease, background-color 0.14s ease, border-color 0.14s ease;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.14);
}
/* 触发点定位：列=表格上方外侧对齐列分割线；行=表格左侧外侧对齐行分割线 */
.bt-insert-col {
  top: -7px;
  transform: translate(-50%, -50%);
}
.bt-insert-row {
  left: -7px;
  transform: translate(-50%, -50%);
}
/* 外扩热区：悬浮到触发小点附近即唤起 */
.bt-insert::after {
  content: '';
  position: absolute;
  inset: -8px;
}
/* 触发点默认隐藏，悬浮显示；加号放大变色 */
.bt-insert:hover {
  opacity: 1;
  background: var(--dr-accent-solid);
  border-color: var(--dr-accent-solid);
  color: #ffffff;
  transform: translate(-50%, -50%) scale(1.28);
  z-index: 30;
}
/* 深色圆角 tooltip */
.bt-insert::before {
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
.bt-insert-col::before {
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
}
.bt-insert-row::before {
  left: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
}
.bt-insert:hover::before {
  opacity: 1;
}
/* 蓝色指示线：对齐分割线贯穿表格 */
.bt-guide {
  position: absolute;
  background: rgba(59, 130, 246, 0.5);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.12s ease;
}
.bt-guide-v {
  top: 9px;
  left: 50%;
  width: 1.5px;
  height: var(--tbl-h, 200px);
  transform: translateX(-50%);
}
.bt-guide-h {
  left: 9px;
  top: 50%;
  height: 1.5px;
  width: var(--tbl-w, 300px);
  transform: translateY(-50%);
}
.bt-insert:hover .bt-guide {
  opacity: 1;
}
.board-table-toolbar.bt-context-bar {
  width: auto;
  min-width: min(320px, calc(100% - 16px));
}
.bt-fsel, .bt-fsize {
  height: 24px;
  border: 1px solid var(--line);
  border-radius: 5px;
  font-size: 11px;
  color: var(--text);
  background: var(--panel);
  padding: 0 3px;
  outline: none;
}
.bt-fsel { width: 68px; }
.bt-fsize { width: 50px; }
.board-stb-btn.is-active {
  background: var(--dr-accent-soft);
  color: var(--dr-accent-text);
}
.bt-more-menu {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  min-width: 150px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  z-index: 30;
}
.bt-insert-menu {
  position: fixed;
  z-index: 200;
  min-width: 132px;
  padding: 5px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.18);
}
.bt-slash-menu {
  position: fixed;
  z-index: 200;
  min-width: 150px;
  padding: 5px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.18);
}
.mind-node-btn {
  position: absolute;
  z-index: 14;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  border: 1px solid var(--line-strong);
  background: var(--panel);
  color: var(--muted);
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
  pointer-events: all;
}
.mind-node-btn:hover { background: var(--dr-accent-soft); color: var(--dr-accent-text); border-color: var(--dr-accent-line); }
.mind-add-child { right: 4px; bottom: -9px; }
.mind-collapse-btn { left: 50%; bottom: -9px; transform: translateX(-50%); }
.mind-del-child { left: 4px; bottom: -9px; }
.mind-del-child:hover { background: #fef2f2; color: var(--danger); border-color: #fca5a5; }
</style>