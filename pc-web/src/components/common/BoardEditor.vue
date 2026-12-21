<template>
  <Teleport to="body">
    <Transition name="board-fade">
      <div
        v-if="open"
        class="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-0 sm:p-4"
        data-board-editor
        @click.self="$emit('close')"
      >
        <div
          class="w-full h-full sm:h-[92vh] sm:max-w-[1500px] flex flex-col bg-white sm:rounded-2xl shadow-2xl overflow-hidden"
          data-board-shell
        >
          <!-- 顶栏 -->
          <header class="flex flex-wrap items-center gap-2 px-2.5 py-2 md:px-3 md:py-2.5 border-b border-surface-200 bg-white shrink-0">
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
              <button
                type="button"
                class="board-tool-btn"
                :class="tool === 'select' ? '!bg-primary-50 !text-primary-700 !border-primary-500' : ''"
                title="选择 / 拖动图形（V）"
                data-board-tool="select"
                @click="setTool('select')"
              >↖ 选择</button>
              <button
                type="button"
                class="board-tool-btn"
                :class="tool === 'connect' ? '!bg-primary-50 !text-primary-700 !border-primary-500' : ''"
                title="连线模式：依次点击两个图形创建连线（L）"
                data-board-tool="connect"
                @click="setTool('connect')"
              >⌁ 连线</button>
            </div>

            <span class="board-tool-sep hidden sm:inline-block"></span>

            <div class="flex items-center gap-1">
              <button type="button" class="board-tool-btn !px-2" title="撤销 (Ctrl+Z)" data-board-undo :disabled="historyIdx <= 0" @click="undo">↶</button>
              <button type="button" class="board-tool-btn !px-2" title="重做 (Ctrl+Y)" data-board-redo :disabled="historyIdx >= history.length - 1" @click="redo">↷</button>
              <button type="button" class="board-tool-btn !px-2" title="复制选中图形 (Ctrl+D)" data-board-duplicate :disabled="!selectedNode && !selectedEdge" @click="duplicateSelection">⧉</button>
              <button type="button" class="board-tool-btn board-tool-danger !px-2" title="删除选中 (Delete)" data-board-delete :disabled="!selectedNode && !selectedEdge" @click="deleteSelection">🗑</button>
            </div>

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
          </header>

          <div class="flex-1 min-h-0 flex">
            <!-- 左侧图形库 -->
            <aside
              class="w-[138px] md:w-[188px] shrink-0 border-r border-surface-200 bg-surface-50 overflow-y-auto"
              data-board-palette
            >
              <div
                v-for="group in BOARD_SHAPE_GROUPS"
                :key="group.group"
                class="border-b border-surface-200/70 last:border-b-0"
              >
                <div class="px-2 pt-2 pb-1 text-[11px] font-semibold text-gray-500 sticky top-0 bg-surface-50/95 backdrop-blur-sm">
                  {{ group.group }}
                </div>
                <div class="grid grid-cols-2 gap-1 px-1.5 pb-2">
                  <button
                    v-for="item in group.items"
                    :key="item.id"
                    type="button"
                    class="board-shape-item"
                    :title="`添加${item.label}`"
                    :data-board-add-shape="item.id"
                    @click="addShape(item.id)"
                  >
                    <svg class="w-6 h-5 shrink-0" viewBox="0 0 100 100" aria-hidden="true">
                      <path
                        :d="paletteIconPath(item.id)"
                        :fill="item.id === 'text' || item.id === 'start' ? 'none' : '#ffffff'"
                        stroke="#64748b"
                        stroke-width="5"
                        stroke-linejoin="round"
                        :stroke-dasharray="item.id === 'frame' ? '10 7' : undefined"
                      />
                    </svg>
                    <span class="truncate text-[10px] leading-none">{{ item.label }}</span>
                  </button>
                </div>
              </div>
            </aside>

            <!-- 画布 -->
            <div
              ref="viewportEl"
              class="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-[#f8fafc] select-none"
              :class="tool === 'connect' ? 'cursor-crosshair' : (panning.active ? 'cursor-grabbing' : 'cursor-grab')"
              :style="viewportStyle"
              data-board-viewport
              @pointerdown="onViewportPointerDown"
            >
              <div class="board-world" :style="worldStyle" data-board-canvas>
                <!-- 连线层 -->
                <svg class="board-edges" :width="1" :height="1" aria-hidden="true">
                  <defs>
                    <marker id="board-editor-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                      <path d="M1 1.2 9 5 1 8.8" fill="none" stroke="#64748b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    </marker>
                  </defs>
                  <g v-for="ev in edgeViews" :key="ev.idx">
                    <path
                      :d="ev.geo.d"
                      fill="none"
                      :stroke="ev.color"
                      :stroke-width="ev.selected ? 2.6 : 1.8"
                      :stroke-dasharray="ev.dashed ? '6 4' : undefined"
                      :marker-start="ev.arrowStart ? 'url(#board-editor-arrow)' : undefined"
                      :marker-end="ev.arrowEnd ? 'url(#board-editor-arrow)' : undefined"
                      :data-board-edge="ev.idx"
                    />
                    <path
                      :d="ev.geo.d"
                      class="edge-hit"
                      :data-board-edge-hit="ev.idx"
                      @pointerdown.stop="selectEdge(ev.idx)"
                      @dblclick.stop="focusEdgeInspector"
                    />
                    <g
                      v-if="ev.edge.label"
                      class="board-edge-label-g"
                      :transform="`translate(${Math.round(ev.geo.mx)} ${Math.round(ev.geo.my)})`"
                      :data-board-edge-label="ev.idx"
                      @pointerdown.stop="selectEdge(ev.idx)"
                      @dblclick.stop="focusEdgeInspector"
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
                </svg>

                <!-- 图形节点 -->
                <div
                  v-for="n in local.nodes"
                  :key="n.id"
                  class="board-node-el"
                  :class="[
                    `shape-${shapeKindOf(n)}`,
                    {
                      'is-selected': selectedId === n.id,
                      'is-editing': editingNodeId === n.id,
                      'is-text-shape': shapeKindOf(n) === 'text',
                      'is-special-shape': isSpecialShape(n),
                      'is-dashed': shapeKindOf(n) === 'frame',
                      'is-connect-source': tool === 'connect' && connectFrom === n.id,
                      'is-connect-target': connecting.active && connectTargetId === n.id,
                    },
                  ]"
                  :style="nodeStyle(n)"
                  :data-board-node="n.id"
                  :data-node-kind="n.kind"
                  :data-node-label="n.label"
                  @pointerdown="onNodePointerDown($event, n)"
                  @dblclick.stop="onNodeDblclick($event, n)"
                  @pointerenter="hoverNodeId = n.id"
                  @pointerleave="onNodePointerLeave(n)"
                >
                  <svg v-if="isSpecialShape(n)" class="node-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      :d="shapeEditorPath(n)"
                      :fill="nodeResolvedStyle(n).fill"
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
                    rows="2"
                    maxlength="200"
                    spellcheck="false"
                    data-board-label-editor
                    @pointerdown.stop
                    @dblclick.stop
                    @keydown.stop
                    @keydown.esc.prevent="cancelLabelEdit"
                    @keydown.enter.exact.prevent="commitLabelEdit(n)"
                    @blur="commitLabelEdit(n)"
                  ></textarea>
                  <div v-else class="node-label" :style="nodeLabelStyle(n)" data-board-node-label>
                    {{ n.label }}
                  </div>

                  <!-- 缩放手柄 -->
                  <template v-if="selectedId === n.id && tool === 'select' && editingNodeId !== n.id">
                    <span
                      v-for="dir in RESIZE_DIRS"
                      :key="dir"
                      class="resize-handle"
                      :class="`rh-${dir}`"
                      :data-board-resize="dir"
                      @pointerdown.stop="startResize(dir, $event, n)"
                    ></span>
                  </template>

                  <!-- 连线锚点 -->
                  <template v-if="(selectedId === n.id || hoverNodeId === n.id) && editingNodeId !== n.id">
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

              <!-- 空画布提示 -->
              <div
                v-if="!local.nodes.length"
                class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-gray-400 text-sm pointer-events-none"
              >
                <span class="text-3xl">🗺️</span>
                <p>画板是空的，点击左侧图形开始绘制</p>
              </div>

              <!-- 左下角操作提示 -->
              <div class="absolute left-3 bottom-3 hidden lg:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 border border-surface-200 text-[10px] text-gray-400 shadow-sm pointer-events-none">
                <span><kbd class="board-kbd">Ctrl</kbd> + 滚轮缩放</span>
                <span>·</span>
                <span>空白处拖动平移</span>
                <span>·</span>
                <span>双击编辑文字</span>
                <span>·</span>
                <span>拖拽节点边缘圆点连线</span>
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

            <!-- 右侧属性面板 -->
            <aside
              class="hidden md:flex md:flex-col w-[212px] shrink-0 border-l border-surface-200 bg-white overflow-y-auto"
              data-board-panel
            >
              <template v-if="selectedNode">
                <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between">
                  <span class="text-xs font-semibold text-surface-900">节点属性</span>
                  <span class="text-[10px] text-gray-400">{{ shapeKindOf(selectedNode) }}</span>
                </div>
                <div class="p-3 space-y-3">
                  <label class="block">
                    <span class="board-field-label">文字内容</span>
                    <textarea
                      :value="selectedNode.label"
                      rows="2"
                      maxlength="200"
                      class="board-field-input resize-none"
                      data-board-label
                      @input="onNodeLabelInput"
                      @change="pushHistory"
                    ></textarea>
                  </label>
                  <label class="block">
                    <span class="board-field-label">图形</span>
                    <select class="board-field-select" :value="shapeKindOf(selectedNode)" data-board-kind @change="onShapeKindChange">
                      <option v-for="item in ALL_SHAPE_ITEMS" :key="item.id" :value="item.id">{{ item.label }}</option>
                    </select>
                  </label>

                  <div>
                    <span class="board-field-label">快速配色</span>
                    <div class="grid grid-cols-5 gap-1.5 mt-1">
                      <button
                        v-for="(preset, idx) in NODE_PRESETS"
                        :key="idx"
                        type="button"
                        class="board-swatch"
                        :style="{ background: preset.fill, borderColor: preset.stroke }"
                        :title="preset.name"
                        :data-board-preset="idx"
                        @click="applyNodePreset(preset)"
                      >
                        <span class="w-2 h-2 rounded-full" :style="{ background: preset.stroke }"></span>
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-3 gap-2">
                    <label class="block">
                      <span class="board-field-label">填充</span>
                      <input type="color" class="board-color-input" :value="colorInputValue(nodeResolvedStyle(selectedNode).fill, '#ffffff')" data-board-color-fill @input="onNodeColorInput('fill', $event)" @change="pushHistory" />
                    </label>
                    <label class="block">
                      <span class="board-field-label">边框</span>
                      <input type="color" class="board-color-input" :value="colorInputValue(nodeResolvedStyle(selectedNode).stroke, '#4f46e5')" data-board-color-stroke @input="onNodeColorInput('stroke', $event)" @change="pushHistory" />
                    </label>
                    <label class="block">
                      <span class="board-field-label">文字</span>
                      <input type="color" class="board-color-input" :value="colorInputValue(nodeResolvedStyle(selectedNode).textColor, '#1e293b')" data-board-color-text @input="onNodeColorInput('textColor', $event)" @change="pushHistory" />
                    </label>
                  </div>

                  <label class="block">
                    <span class="board-field-label">字号</span>
                    <select class="board-field-select" :value="nodeResolvedStyle(selectedNode).fontSize" data-board-fontsize @change="onFontSizeChange">
                      <option v-for="size in FONT_SIZES" :key="size" :value="size">{{ size }} px</option>
                    </select>
                  </label>

                  <div class="flex items-center gap-1.5 pt-1">
                    <button type="button" class="board-tool-btn flex-1 justify-center !text-[11px]" data-board-duplicate-panel @click="duplicateSelection">⧉ 复制</button>
                    <button type="button" class="board-tool-btn board-tool-danger flex-1 justify-center !text-[11px]" data-board-delete-panel @click="deleteSelection">🗑 删除</button>
                  </div>
                </div>
              </template>

              <template v-else-if="selectedEdge">
                <div class="px-3 py-2 border-b border-surface-100 flex items-center justify-between">
                  <span class="text-xs font-semibold text-surface-900">连线属性</span>
                  <span class="text-[10px] text-gray-400">{{ selectedEdge.routing || 'curve' }}</span>
                </div>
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
                  <label class="block">
                    <span class="board-field-label">颜色</span>
                    <input type="color" class="board-color-input" :value="colorInputValue(selectedEdge.color || '#64748b', '#64748b')" data-board-edge-color @input="onEdgeColorInput" @change="pushHistory" />
                  </label>
                  <div class="flex flex-wrap items-center gap-3 text-[11px] text-gray-600">
                    <label class="flex items-center gap-1.5 cursor-pointer select-none">
                      <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.dashed === true" data-board-edge-dashed @change="onEdgeFlagChange('dashed', $event.target.checked)" />
                      虚线
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer select-none">
                      <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowEnd !== false" data-board-edge-arrow-end @change="onEdgeFlagChange('arrowEnd', $event.target.checked)" />
                      终点箭头
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer select-none">
                      <input type="checkbox" class="accent-primary-600" :checked="selectedEdge.arrowStart === true" data-board-edge-arrow-start @change="onEdgeFlagChange('arrowStart', $event.target.checked)" />
                      起点箭头
                    </label>
                  </div>
                  <div class="pt-1">
                    <button type="button" class="board-tool-btn board-tool-danger w-full justify-center !text-[11px]" data-board-edge-delete @click="deleteSelection">🗑 删除连线</button>
                  </div>
                </div>
              </template>

              <template v-else>
                <div class="px-3 py-2 border-b border-surface-100">
                  <span class="text-xs font-semibold text-surface-900">画布</span>
                </div>
                <div class="p-3 space-y-2.5 text-[11px] text-gray-500 leading-relaxed">
                  <p>单击左侧图形添加到画布；选中图形后可拖动、缩放、改样式。</p>
                  <p>从图形边缘圆点拖到另一图形即可连线，或切换「连线」工具依次点击两个图形。</p>
                  <p>双击图形/连线可编辑文字；拖拽连线端点的圆点可重新连接。</p>
                  <div class="pt-1 border-t border-surface-100 space-y-1 text-[10px] text-gray-400">
                    <div><kbd class="board-kbd">Ctrl/⌘ + 滚轮</kbd> 缩放</div>
                    <div><kbd class="board-kbd">空白拖动</kbd> 平移画布</div>
                    <div><kbd class="board-kbd">Ctrl+Z / Y</kbd> 撤销 / 重做</div>
                    <div><kbd class="board-kbd">Delete</kbd> 删除选中</div>
                    <div><kbd class="board-kbd">Ctrl+D</kbd> 复制选中</div>
                    <div><kbd class="board-kbd">Esc</kbd> 取消连线 / 关闭</div>
                  </div>
                </div>
              </template>
            </aside>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  BOARD_SHAPE_GROUPS,
  createBoard,
  createBoardShape,
  edgeGeometry,
  getShapeMeta,
  layoutBoard,
  normalizeBoard,
  resolveNodeStyle,
  shapeEditorPath,
  shapeKindOf,
  boardToPngBlob,
  boardToSvgText,
  serializeBoard,
} from '../../utils/board'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 初始画板数据；为空时按默认模板新建 */
  board: { type: Object, default: null },
  /** 编辑已有画板时按钮文案为「保存」 */
  isEdit: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'apply'])

const RESIZE_DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left']
const FONT_SIZES = [12, 13, 14, 16, 18, 20, 24, 28, 32, 40]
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
  // 兼容旧类型可选
  const legacy = [
    { id: 'round', label: '圆角矩形' },
    { id: 'rect', label: '矩形' },
    { id: 'diamond', label: '菱形' },
  ]
  for (const item of legacy) if (!seen.has(item.id)) list.push(item)
  return list
})()

const local = reactive({ v: 1, type: 'mind', nodes: [], edges: [] })
const viewportEl = ref(null)
const labelEditorEl = ref(null)
const edgeLabelInputRef = ref(null)

const tool = ref('select')
const selectedId = ref('')
const selectedEdgeIdx = ref(-1)
const editingNodeId = ref('')
const labelDraft = ref('')
const hoverNodeId = ref('')
const connectFrom = ref('')
const connectTargetId = ref('')
const snapEnabled = ref(true)

const view = reactive({ zoom: 1, x: 0, y: 0 })
const panning = reactive({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 })
const dragging = reactive({ active: false, nodeId: '', moved: false, startX: 0, startY: 0, origX: 0, origY: 0 })
const resizing = reactive({ active: false, nodeId: '', dir: '', moved: false, startX: 0, startY: 0, orig: null })
const connecting = reactive({ active: false, from: '', x1: 0, y1: 0, x2: 0, y2: 0 })
const reconnect = reactive({ active: false, edgeIdx: -1, end: 'to', x: 0, y: 0 })
const pointerWorld = reactive({ x: 0, y: 0 })

const history = ref([])
const historyIdx = ref(-1)

let addCounter = 0

/* ---------- 基础计算 ---------- */

const zoomPercent = computed(() => Math.round(view.zoom * 100))
const selectedNode = computed(() => local.nodes.find((n) => n.id === selectedId.value) || null)
const selectedEdge = computed(() => (
  selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length
    ? local.edges[selectedEdgeIdx.value]
    : null
))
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

function styleOf(n) {
  return resolveNodeStyle(n, { depth: depthMap.value[n.id] || 0 })
}
function isSpecialShape(n) {
  return !!shapeEditorPath(n)
}

const viewportStyle = computed(() => {
  const size = Math.max(8, Math.round(20 * view.zoom))
  return {
    backgroundImage: 'radial-gradient(circle, #cbd5e1 1px, transparent 1px)',
    backgroundSize: `${size}px ${size}px`,
    backgroundPosition: `${view.x}px ${view.y}px`,
  }
})
const worldStyle = computed(() => ({
  transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
}))

/* ---------- 边视图 ---------- */

const edgeViews = computed(() => {
  const byId = new Map(local.nodes.map((n) => [n.id, n]))
  const out = []
  local.edges.forEach((edge, idx) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) return
    const geo = edgeGeometry(from, to, edge.routing || 'curve')
    out.push({
      idx,
      edge,
      geo,
      selected: selectedEdgeIdx.value === idx,
      color: edge.color || '#64748b',
      dashed: edge.dashed === true,
      arrowEnd: edge.arrowEnd !== false,
      arrowStart: edge.arrowStart === true,
    })
  })
  return out
})

const connectPreview = computed(() => {
  if (connecting.active) {
    return { x1: connecting.x1, y1: connecting.y1, x2: connecting.x2, y2: connecting.y2 }
  }
  if (tool.value === 'connect' && connectFrom.value) {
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

/* ---------- 坐标转换与缩放 ---------- */

function toWorld(clientX, clientY) {
  const rect = viewportEl.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return {
    x: (clientX - rect.left - view.x) / view.zoom,
    y: (clientY - rect.top - view.y) / view.zoom,
  }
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
  if (!rect) {
    view.zoom = 1
    return
  }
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
  event.preventDefault()
  if (event.ctrlKey || event.metaKey) {
    zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.1 : 1 / 1.1)
  } else {
    view.x -= event.deltaX
    view.y -= event.deltaY
  }
}

/* ---------- 节点/连线样式辅助 ---------- */

function nodeStyle(n) {
  return {
    left: `${n.x}px`,
    top: `${n.y}px`,
    width: `${n.w}px`,
    height: `${n.h}px`,
  }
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
  else if (shape === 'ellipse' || shape === 'circle') borderRadius = '50%'
  else if (shape === 'rect') borderRadius = '4px'
  return {
    background: st.fill,
    borderColor: st.stroke,
    borderStyle: shape === 'frame' ? 'dashed' : 'solid',
    borderRadius,
  }
}
function nodeLabelStyle(n) {
  const st = styleOf(n)
  const shape = shapeKindOf(n)
  let padding = '8px 10px'
  if (shape === 'diamond') padding = '16% 18%'
  else if (shape === 'parallelogram') padding = '6px 22%'
  else if (shape === 'trapezoid') padding = '6px 18%'
  else if (shape === 'triangle') padding = '22% 18% 8%'
  else if (shape === 'cylinder') padding = '22% 8% 8%'
  else if (shape === 'document') padding = '8px 12px 18px'
  else if (shape === 'text') padding = '4px 6px'
  return {
    color: st.textColor,
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
    padding,
  }
}
function labelEditorStyle(n) {
  const st = styleOf(n)
  return {
    color: '#111827',
    fontSize: `${st.fontSize}px`,
    fontWeight: st.fontWeight,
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
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
  }
  return fallback
}
function paletteIconPath(kind) {
  const special = shapeEditorPath(kind)
  if (special) return special
  const shape = shapeKindOf(kind)
  if (shape === 'ellipse' || shape === 'circle') return 'M8 50 A42 42 0 1 0 92 50 A42 42 0 1 0 8 50 Z'
  if (shape === 'text') return 'M14 20 H86 M50 20 V84'
  if (shape === 'start') return 'M20 15 H80 A35 35 0 0 1 80 85 H20 A35 35 0 0 1 20 15 Z'
  if (shape === 'round' || shape === 'root') return 'M14 14 H86 Q94 14 94 22 V78 Q94 86 86 86 H14 Q6 86 6 78 V22 Q6 14 14 14 Z'
  return 'M8 12 H92 V88 H8 Z'
}

/* ---------- 历史记录 ---------- */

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
    // 撤销/重做后若原选中节点已不存在，则清空选中，避免误把其它节点（如中心主题）当作当前选中被删除
    if (!local.nodes.some((n) => n.id === selectedId.value)) selectedId.value = ''
    if (selectedEdgeIdx.value >= local.edges.length) selectedEdgeIdx.value = -1
    connectFrom.value = ''
    connecting.active = false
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

/* ---------- 初始化与重置 ---------- */

function reset() {
  const raw = props.board && Array.isArray(props.board.nodes) && props.board.nodes.length
    ? props.board
    : createBoard('mind')
  const normalized = normalizeBoard(raw) || normalizeBoard(createBoard('mind'))
  const layout = layoutBoard(normalized)
  local.v = 1
  local.type = normalized?.type === 'flow' ? 'flow' : 'mind'
  local.nodes = layout.nodes.map((n) => {
    const node = {
      id: String(n.id),
      label: String(n.label ?? ''),
      kind: String(n.kind || 'node'),
      x: Math.round(n.x),
      y: Math.round(n.y),
      w: Math.round(n.w),
      h: Math.round(n.h),
    }
    if (n.fill) node.fill = n.fill
    if (n.stroke) node.stroke = n.stroke
    if (n.textColor) node.textColor = n.textColor
    if (Number.isFinite(Number(n.fontSize))) node.fontSize = Math.round(Number(n.fontSize))
    return node
  })
  local.edges = (layout.edges || []).map((e) => {
    const edge = { from: String(e.from), to: String(e.to), label: String(e.label || '') }
    if (e.color) edge.color = e.color
    if (e.dashed === true) edge.dashed = true
    if (e.arrowStart === true) edge.arrowStart = true
    if (e.arrowEnd === false) edge.arrowEnd = false
    if (e.routing) edge.routing = e.routing
    return edge
  })
  selectedId.value = local.nodes[0]?.id || ''
  selectedEdgeIdx.value = -1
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
  tool.value = 'select'
  addCounter = 0
  view.zoom = 1
  view.x = 0
  view.y = 0
  resetHistory()
  nextTick(() => {
    fitCanvas()
    const rect = viewportEl.value?.getBoundingClientRect()
    if (props.open && (!rect || !rect.width)) {
      requestAnimationFrame(() => { if (props.open) fitCanvas() })
    }
  })
}

watch(
  () => [props.open, props.board],
  () => {
    if (props.open) reset()
  },
  { immediate: true },
)

/* ---------- 拖拽/缩放/平移 ---------- */

function anchorPoint(n, side) {
  if (side === 'left') return { x: n.x, y: n.y + n.h / 2 }
  if (side === 'right') return { x: n.x + n.w, y: n.y + n.h / 2 }
  if (side === 'top') return { x: n.x + n.w / 2, y: n.y }
  return { x: n.x + n.w / 2, y: n.y + n.h }
}

function onViewportPointerDown(event) {
  if (event.button === 1) {
    event.preventDefault()
    beginPan(event)
    return
  }
  if (event.button !== 0) {
    if (event.pointerType === 'touch') beginPan(event)
    return
  }
  // 触屏在空白画布拖动：直接平移
  if (event.pointerType === 'touch') {
    beginPan(event)
    return
  }
  beginPan(event)
}
function beginPan(event) {
  panning.active = true
  panning.moved = false
  panning.startX = event.clientX
  panning.startY = event.clientY
  panning.origX = view.x
  panning.origY = view.y
  if (tool.value === 'connect') connectFrom.value = ''
}
function onNodePointerDown(event, n) {
  if (event.button === 1) return
  if (event.target?.closest?.('textarea, input, .resize-handle, .connect-anchor')) return
  if (tool.value === 'connect') {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    if (!connectFrom.value) {
      connectFrom.value = n.id
      selectNode(n.id)
    } else if (connectFrom.value === n.id) {
      connectFrom.value = ''
    } else {
      const from = connectFrom.value
      connectFrom.value = ''
      createEdge(from, n.id)
    }
    return
  }
  if (event.button !== 0) return
  event.stopPropagation()
  selectNode(n.id)
  if (editingNodeId.value && editingNodeId.value !== n.id) commitLabelEditById(editingNodeId.value)
  dragging.active = true
  dragging.nodeId = n.id
  dragging.moved = false
  dragging.startX = event.clientX
  dragging.startY = event.clientY
  dragging.origX = n.x
  dragging.origY = n.y
}
function onNodePointerLeave(n) {
  if (hoverNodeId.value === n.id) hoverNodeId.value = ''
}
function onNodeDblclick(event, n) {
  event.stopPropagation()
  if (tool.value === 'connect') return
  selectNode(n.id)
  startEditLabel(n)
}
function startResize(dir, event, n) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  selectNode(n.id)
  resizing.active = true
  resizing.nodeId = n.id
  resizing.dir = dir
  resizing.moved = false
  resizing.startX = event.clientX
  resizing.startY = event.clientY
  resizing.orig = { x: n.x, y: n.y, w: n.w, h: n.h }
}
function startConnectFromAnchor(n, side, event) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  event.stopPropagation()
  event.preventDefault()
  selectNode(n.id)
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
function onWindowPointerMove(event) {
  if (!props.open) return
  const w = toWorld(event.clientX, event.clientY)
  pointerWorld.x = w.x
  pointerWorld.y = w.y

  if (connecting.active) {
    connecting.x2 = w.x
    connecting.y2 = w.y
    connectTargetId.value = nodeIdAt(event.clientX, event.clientY, connecting.from)
    return
  }
  if (reconnect.active) {
    reconnect.x = w.x
    reconnect.y = w.y
    return
  }
  if (resizing.active) {
    const n = local.nodes.find((x) => x.id === resizing.nodeId)
    if (!n || !resizing.orig) return
    const dx = (event.clientX - resizing.startX) / view.zoom
    const dy = (event.clientY - resizing.startY) / view.zoom
    const o = resizing.orig
    const shape = shapeKindOf(n)
    const minW = shape === 'text' ? 40 : 48
    const minH = shape === 'text' ? 24 : 32
    let { x, y, w: width, h: height } = o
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
      if (resizing.dir.includes('w')) x = snap(o.x + o.w - width)
      if (resizing.dir.includes('n')) y = snap(o.y + o.h - height)
    }
    n.x = Math.round(x)
    n.y = Math.round(y)
    n.w = Math.round(width)
    n.h = Math.round(height)
    resizing.moved = true
    return
  }
  if (dragging.active) {
    const n = local.nodes.find((x) => x.id === dragging.nodeId)
    if (!n) return
    const dx = (event.clientX - dragging.startX) / view.zoom
    const dy = (event.clientY - dragging.startY) / view.zoom
    if (!dragging.moved && Math.abs(dx) + Math.abs(dy) < 2) return
    if (Math.abs(event.clientX - dragging.startX) + Math.abs(event.clientY - dragging.startY) > 2) {
      dragging.moved = true
    }
    n.x = Math.round(snapEnabled.value ? snap(dragging.origX + dx) : dragging.origX + dx)
    n.y = Math.round(snapEnabled.value ? snap(dragging.origY + dy) : dragging.origY + dy)
    return
  }
  if (panning.active) {
    const dx = event.clientX - panning.startX
    const dy = event.clientY - panning.startY
    if (Math.abs(dx) + Math.abs(dy) > 3) panning.moved = true
    view.x = Math.round(panning.origX + dx)
    view.y = Math.round(panning.origY + dy)
  }
}
function nodeIdAt(clientX, clientY, excludeId = '') {
  const el = document.elementFromPoint(clientX, clientY)
  const target = el?.closest?.('[data-board-node]')
  const id = target?.getAttribute('data-board-node') || ''
  return id && id !== excludeId ? id : ''
}
function onWindowPointerUp(event) {
  if (!props.open) return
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
    dragging.active = false
    dragging.nodeId = ''
    if (moved) pushHistory()
    return
  }
  if (panning.active) {
    const moved = panning.moved
    panning.active = false
    if (!moved && tool.value === 'select') {
      selectedId.value = ''
      selectedEdgeIdx.value = -1
    }
  }
}

/* ---------- 选择与编辑 ---------- */

function setTool(next) {
  tool.value = next === 'connect' ? 'connect' : 'select'
  connectFrom.value = ''
  connecting.active = false
  reconnect.active = false
}
function selectNode(id) {
  selectedId.value = String(id || '')
  selectedEdgeIdx.value = -1
}
function selectEdge(idx) {
  selectedEdgeIdx.value = Number(idx)
  selectedId.value = ''
  editingNodeId.value = ''
  tool.value = 'select'
  connectFrom.value = ''
}
function startEditLabel(n) {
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
  nextLabel = nextLabel.slice(0, 200)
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

/* ---------- 增删改 ---------- */

function addShape(kind) {
  const vp = viewportEl.value
  const rect = vp?.getBoundingClientRect()
  const meta = getShapeMeta(kind)
  let cx = 0
  let cy = 0
  if (rect) {
    const w = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
    cx = w.x
    cy = w.y
  }
  const step = (addCounter % 6) * 24
  addCounter += 1
  const x = snap(cx - meta.w / 2 + step)
  const y = snap(cy - meta.h / 2 + step)
  const defaultLabel = meta.label || '节点'
  const node = createBoardShape(kind, x, y, defaultLabel)
  local.nodes.push(node)
  selectedId.value = node.id
  selectedEdgeIdx.value = -1
  tool.value = 'select'
  connectFrom.value = ''
  pushHistory()
  startEditLabel(node)
}
function createEdge(from, to) {
  if (!from || !to || from === to) return
  if (!local.nodes.some((n) => n.id === from) || !local.nodes.some((n) => n.id === to)) return
  const existingIdx = local.edges.findIndex((e) => e.from === from && e.to === to)
  if (existingIdx >= 0) {
    selectEdge(existingIdx)
    return
  }
  local.edges.push({ from, to, label: '' })
  selectEdge(local.edges.length - 1)
  pushHistory()
}
function deleteSelection() {
  if (selectedEdgeIdx.value >= 0 && selectedEdgeIdx.value < local.edges.length) {
    local.edges.splice(selectedEdgeIdx.value, 1)
    selectedEdgeIdx.value = -1
    pushHistory()
    return
  }
  if (!selectedId.value) return
  const id = selectedId.value
  local.nodes = local.nodes.filter((n) => n.id !== id)
  local.edges = local.edges.filter((e) => e.from !== id && e.to !== id)
  selectedId.value = local.nodes[0]?.id || ''
  pushHistory()
}
function duplicateSelection() {
  if (selectedEdgeIdx.value >= 0) return
  const n = selectedNode.value
  if (!n) return
  const copy = JSON.parse(JSON.stringify(n))
  copy.id = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  copy.x = snap(n.x + 24)
  copy.y = snap(n.y + 24)
  copy.label = `${n.label} 副本`.slice(0, 200)
  local.nodes.push(copy)
  selectedId.value = copy.id
  pushHistory()
}
function onNodeLabelInput(event) {
  if (!selectedNode.value) return
  selectedNode.value.label = event.target.value
}
function onShapeKindChange(event) {
  if (!selectedNode.value) return
  selectedNode.value.kind = event.target.value
  pushHistory()
}
function applyNodePreset(preset) {
  if (!selectedNode.value) return
  selectedNode.value.fill = preset.fill
  selectedNode.value.stroke = preset.stroke
  selectedNode.value.textColor = preset.textColor
  pushHistory()
}
function onNodeColorInput(field, event) {
  if (!selectedNode.value) return
  selectedNode.value[field] = event.target.value
}
function onFontSizeChange(event) {
  if (!selectedNode.value) return
  selectedNode.value.fontSize = Number(event.target.value) || 14
  pushHistory()
}
function onEdgeLabelInput(event) {
  if (!selectedEdge.value) return
  selectedEdge.value.label = event.target.value.slice(0, 60)
}
function onEdgeRoutingChange(event) {
  if (!selectedEdge.value) return
  selectedEdge.value.routing = event.target.value
  pushHistory()
}
function onEdgeColorInput(event) {
  if (!selectedEdge.value) return
  selectedEdge.value.color = event.target.value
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
function focusEdgeInspector() {
  nextTick(() => {
    edgeLabelInputRef.value?.focus?.()
    edgeLabelInputRef.value?.select?.()
  })
}

/* ---------- 键盘 ---------- */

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
    if (connecting.active || reconnect.active) {
      connecting.active = false
      reconnect.active = false
      connectTargetId.value = ''
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (editingNodeId.value) {
      cancelLabelEdit()
      event.preventDefault()
      return
    }
    if (tool.value === 'connect' && connectFrom.value) {
      connectFrom.value = ''
      event.preventDefault()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  if (editable) return
  const mod = event.ctrlKey || event.metaKey
  const key = String(event.key || '').toLowerCase()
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
  if (mod && (key === 's')) {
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
  if (key === 'v' && !mod && !event.altKey) {
    setTool('select')
    return
  }
  if (key === 'l' && !mod && !event.altKey) {
    setTool('connect')
    return
  }
  if (event.key.startsWith('Arrow') && selectedNode.value) {
    event.preventDefault()
    const step = event.shiftKey ? 10 : 1
    const n = selectedNode.value
    if (event.key === 'ArrowLeft') n.x -= step
    else if (event.key === 'ArrowRight') n.x += step
    else if (event.key === 'ArrowUp') n.y -= step
    else if (event.key === 'ArrowDown') n.y += step
    pushHistory()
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
  nextTick(() => {
    viewportEl.value?.addEventListener('wheel', onWheel, { passive: false })
  })
}
function detachWheel() {
  viewportEl.value?.removeEventListener('wheel', onWheel)
}
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) attachWheel()
    else detachWheel()
  },
)

onMounted(() => {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerUp)
  window.addEventListener('keydown', onWindowKeydown)
  if (props.open) attachWheel()
})
onUnmounted(() => {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  window.removeEventListener('keydown', onWindowKeydown)
  detachWheel()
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
.board-shape-item {
  @apply flex flex-col items-center justify-center gap-1 rounded-lg border border-transparent bg-white/70 px-1 py-1.5 text-gray-600 transition-colors hover:border-primary-500 hover:bg-primary-50 hover:text-primary-700;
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
  @apply w-full h-7 rounded-md border border-surface-200 bg-white p-0.5 cursor-pointer;
}
.board-swatch {
  @apply relative flex items-center justify-center h-6 rounded-md border-2 shadow-sm transition-transform hover:scale-110;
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

.board-world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform-origin: 0 0;
  will-change: transform;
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
  cursor: pointer;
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
}
.board-node-el.is-selected {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
  border-radius: 6px;
  z-index: 4;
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
.board-node-el.is-text-shape .node-label {
  justify-content: flex-start;
  text-align: left;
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
.node-label {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.25;
  overflow: hidden;
  pointer-events: none;
}
.node-label-editor {
  position: absolute;
  inset: 0;
  z-index: 6;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 2px solid #2563eb;
  border-radius: 6px;
  background: #ffffff;
  padding: 6px 8px;
  text-align: center;
  outline: none;
  resize: none;
  overflow: hidden;
  line-height: 1.25;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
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

.board-fade-enter-active,
.board-fade-leave-active {
  transition: opacity 0.18s ease;
}
.board-fade-enter-from,
.board-fade-leave-to {
  opacity: 0;
}
</style>
