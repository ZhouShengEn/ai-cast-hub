<template>
  <div class="darkroom-root" :class="{ 'is-plain': isPlain, 'is-focus': darkroom.focusMode, 'is-theme-switching': darkroom.themeSwitching }" data-darkroom-root :data-perf-level="darkroom.perfLevel">

    <!-- 菜单栏隐藏态的透明扩宽悬浮热区（不改变可见侧栏宽度，悬浮即展开） -->
    <div
      v-if="hiddenPanels.rail && !isPlain && !darkroom.focusMode"
      class="rail-wake"
      data-darkroom-rail-wake
      @pointerenter="revealRail"
    ></div>

    <!-- 星尘星光菜单 / 非朴素主题下的星链导航；菜单项与顺序严格来自项目导航配置 -->
    <nav
      ref="railEl"
      class="spine"
      :class="{
        'rail-open': railOpen,
        'plain-expanded': darkroom.plainExpanded,
        'hidden-panel': hiddenPanels.rail,
        'rail-floating': railFloating,
      }"
      data-darkroom-rail
      @pointerenter="onRailPointerEnter"
      @pointerleave="onRailPointerLeave"
      @pointerdown="onRailPointerDown"
      @click.capture="onRailClickCapture"
    >
      <div ref="stageRef" class="star-stage">
        <canvas ref="dustEl" class="star-dust" width="268" height="510" aria-hidden="true"></canvas>
        <svg class="star-svg" viewBox="0 0 226 510" preserveAspectRatio="none" aria-hidden="true">
          <line
            v-for="(s, i) in decorSegments"
            :key="'seg' + i"
            class="star-seg"
            :x1="s.x1" :y1="s.y1" :x2="s.x2" :y2="s.y2"
            :style="{ animationDelay: (0.05 + i * 0.06) + 's' }"
          />
          <g
            v-for="(p, i) in decorPoints"
            :key="'node' + i"
            class="star-node"
            :class="{ lit: litIndex === i }"
            :data-si="i"
          >
            <circle class="halo1" :cx="p.x" :cy="p.y" r="4" fill="none" stroke="var(--signal)" stroke-width=".8" />
            <circle class="halo2" :cx="p.x" :cy="p.y" r="4" fill="none" stroke="var(--signal)" stroke-width=".6" />
            <circle :cx="p.x" :cy="p.y" r="2.4" />
            <path :d="`M${p.x} ${p.y - 7}v14M${p.x - 7} ${p.y}h14`" />
            <path class="spark-ray" :d="`M${p.x - 5} ${p.y - 5}L${p.x + 5} ${p.y + 5}M${p.x + 5} ${p.y - 5}L${p.x - 5} ${p.y + 5}`" stroke-width=".7" />
          </g>
        </svg>

        <div
          class="star-grip"
          data-darkroom-grip
          title="按住拖动菜单 · 双击隐藏"
          @pointerdown.stop="startDrag($event, 'rail')"
          @dblclick.stop="togglePanel('rail')"
        ></div>

        <div
          v-if="subItems.length"
          class="rail-sub"
          :class="{ on: subOpen }"
          :style="{ '--sub-y': subY + 'px' }"
          data-darkroom-sub
        >
          <div class="rail-sub-title">{{ activeTitle }} / 二级指令</div>
          <div
            v-for="(item, i) in subItems"
            :key="item.path + item.label"
            class="sub-item"
            :style="{ animationDelay: (i * 34) + 'ms' }"
            @click="runSub(item, $event)"
          >
            <span>{{ item.label }}</span>
            <span v-if="item.key" class="k">{{ item.key }}</span>
          </div>
        </div>

        <router-link
          v-for="(item, i) in railItems"
          :key="item.path"
          :to="item.path"
          class="spine-btn"
          :class="{ on: isItemActive(item) }"
          :data-view="item.short.toLowerCase()"
          :title="item.label"
          :style="btnPosStyle(i)"
          @pointerenter="onModuleEnter(item, i, $event)"
          @pointerleave="onModuleLeave(i, $event)"
          @click="onModuleClick(item, $event)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="item.ico === 'home'" d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
            <path v-else-if="item.ico === 'chat'" d="M4 5h16v11H9l-5 4zM8 10h8" />
            <template v-else-if="item.ico === 'cast'">
              <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" />
            </template>
            <template v-else-if="item.ico === 'msg'">
              <path d="M4 5h16v11H9l-5 4z" /><circle cx="9" cy="10.5" r="1" /><circle cx="12" cy="10.5" r="1" /><circle cx="15" cy="10.5" r="1" />
            </template>
            <path v-else-if="item.ico === 'doc'" d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h5" />
            <path v-else-if="item.ico === 'http'" d="M4 7h10l-3-3M20 17H10l3 3M4 12h16" />
            <template v-else-if="item.ico === 'tools'">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
            </template>
            <template v-else>
              <rect x="3" y="4" width="18" height="13" rx="2" /><path d="M7 21h10M12 17v4M7 10l2.5 2.5L7 15M12 14h6" />
            </template>
          </svg>
          <span>{{ item.short }}</span>
        </router-link>
      </div>

      <!-- 朴素主题：复刻源码 MarkdownTool 目录树 -->
      <div class="plain-head">
        <span class="plain-title">Markdown On</span>
        <button type="button" class="plain-exp" data-darkroom-plain-toggle :title="darkroom.plainExpanded ? '收起菜单' : '展开菜单'" @click.stop="togglePlainExpand">{{ darkroom.plainExpanded ? '◂' : '▸' }}</button>
        <button type="button" class="plain-hide" data-darkroom-plain-hide title="隐藏菜单" @click.stop="togglePanel('rail')">×</button>
      </div>
      <input v-model="plainQuery" class="plain-search" placeholder="搜索标题或正文内容…" aria-label="搜索菜单" />
      <div class="plain-tools">
        <button type="button" @click="runPlainTool('new')">＋ 新建</button>
        <button type="button" @click="runPlainTool('import')">导入 ▾</button>
        <button type="button" @click="runPlainTool('export')">导出 ▾</button>
      </div>
      <div class="plain-tree">
        <div class="tree-cat">{{ activeTitle }} / 操作</div>
        <div v-for="item in subItems" :key="'tree' + item.label" class="tree-item" @click="runSub(item, $event)">
          <span>▸ {{ item.label }}</span><span v-if="item.key" class="k">{{ item.key }}</span>
        </div>
      </div>
    </nav>

    <!-- 顶部悬浮指挥胶囊（含全局搜索） -->
    <header
      ref="cmdEl"
      class="cmdbar"
      :class="{ 'hidden-panel': hiddenPanels.cmd, 'is-slipped': slipped.cmd, 'is-returning': returning.cmd, 'is-slipping-out': slippingOut.cmd }"
      data-darkroom-cmd
      @pointerdown="onPanelRootDown($event, 'cmd')"
    >
      <span class="panel-grip" data-darkroom-grip title="按住拖动 · 双击隐藏" @pointerdown.stop="startDrag($event, 'cmd')" @dblclick.stop="togglePanel('cmd')">⋮⋮</span>
      <div class="brand">
        <div class="brand-mark"><i></i><i></i><i></i></div>
        <span class="brand-name">AI Cast Hub</span>
        <span class="brand-sub">DARKROOM</span>
      </div>
      <input
        ref="searchInputEl"
        v-model="commandQuery"
        class="cmd-input"
        placeholder="搜索文档、画板、设备或执行指令…"
        data-darkroom-search
        autocomplete="off"
        spellcheck="false"
        aria-label="全局搜索"
        @focus="onSearchFocus"
        @input="onSearchInput"
        @keydown.enter.prevent="runActiveSearch"
        @keydown.down.prevent="moveSearch(1)"
        @keydown.up.prevent="moveSearch(-1)"
        @keydown.esc.prevent="closeSearch"
      />
      <div class="focus-wrap">
        <button type="button" class="chip" :class="{ active: darkroom.focusMode }" data-darkroom-focus-btn @click="toggleFocus">专注模式</button>
        <span class="focus-kbd" data-focus-shortcut-hint title="按 F 切换专注模式"><kbd>F</kbd></span>
      </div>

      <!-- 全局搜索下拉：分组展示文档 / 画板 / 设备 / 指令 -->
      <div v-if="searchOpen" class="cmd-drop" data-darkroom-search-drop @pointerdown.stop>
        <template v-if="searchView.groups.length">
          <div v-for="g in searchView.groups" :key="g.key" class="cmd-group" :data-search-group="g.key">
            <div class="cmd-group-title">{{ g.label }}</div>
            <button
              v-for="it in g.items"
              :key="it.id || (it.kind + ':' + (it.docId || '') + ':' + (it.boardIndex ?? '') + ':' + it.title)"
              type="button"
              class="cmd-item"
              :class="{ sel: it._i === searchActiveIdx }"
              :data-search-idx="it._i"
              :data-search-kind="it.kind"
              @click="runSearchItem(it, $event)"
              @mouseenter="searchActiveIdx = it._i"
            >
              <span class="cmd-item-ico">{{ searchIcon(it) }}</span>
              <span class="cmd-item-main">
                <span class="cmd-item-title">
                  <template v-for="(seg, si) in highlight(it.title)" :key="si"><mark v-if="seg.hit">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template>
                </span>
                <span v-if="it.subtitle" class="cmd-item-sub">
                  <template v-for="(seg, si) in highlight(it.subtitle)" :key="si"><mark v-if="seg.hit">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template>
                </span>
              </span>
              <span class="cmd-item-tag">{{ searchKindLabel(it.kind) }}</span>
            </button>
          </div>
          <div class="cmd-drop-foot"><span>↑↓ 选择</span><span>↵ 执行</span><span>Esc 关闭</span></div>
        </template>
        <div v-else class="cmd-empty" data-darkroom-search-empty>没有找到相关内容，试试「主题 / 专注 / 文档 / 画板」</div>
      </div>
    </header>

    <!-- 右上角卫星按钮：主题矩阵 / 设置 -->
    <div
      ref="satEl"
      class="sat-dock"
      :class="{ 'hidden-panel': hiddenPanels.sat, 'is-slipped': slipped.sat, 'is-returning': returning.sat, 'is-slipping-out': slippingOut.sat, 'is-plain-guide': plainGuideOn }"
      data-darkroom-sat
      @pointerdown="onPanelRootDown($event, 'sat')"
    >
      <span class="panel-grip" data-darkroom-grip title="按住拖动 · 双击隐藏" @pointerdown.stop="startDrag($event, 'sat')" @dblclick.stop="togglePanel('sat')">⋮⋮</span>
      <button type="button" class="sat-btn" data-darkroom-theme-btn :class="{ 'is-dragging': !!themeBtnDrag }" title="主题矩阵（点击展开 · 可拖动）" @pointerdown="onThemeBtnPointerDown" @click.stop="onThemeBtnClick" @pointerenter="onThemeBtnEnter" @pointerleave="onThemeBtnLeave">
        <span class="sat-ico" id="themeOrb" :style="{ background: displayedTheme.c[2], boxShadow: '0 0 12px ' + displayedTheme.c[2] }"></span>
        <span class="sat-txt" data-darkroom-theme-name>{{ displayedTheme.n }}</span>
      </button>
      <button type="button" class="sat-btn" data-darkroom-settings-btn title="特效与性能设置" @click.stop="onSettingsBtnClick">
        <span class="sat-ico">⚙</span>
        <span class="sat-txt">设置</span>
      </button>
      <button
        v-if="!isPlain"
        type="button"
        class="sat-btn sat-user"
        data-darkroom-user
        :title="userBtnTitle"
        :aria-label="userBtnTitle"
        :aria-haspopup="'menu'"
        :aria-expanded="userMenuOpen"
        @click.stop="onUserBtnClick"
        @pointerenter="onUserBtnEnter"
        @pointerleave="onUserBtnLeave"
      >
        <span v-if="auth.isLoggedIn" class="sat-avatar">{{ auth.initial }}</span>
        <span v-else class="sat-ico sat-ico-guest">◉</span>
        <span class="sat-txt">{{ auth.isLoggedIn ? (auth.user?.username || '账户') : '登录' }}</span>
      </button>
      <!-- 朴素主题首访/首登：去除旧引导粒子，改为主题坞暗房青绿聚光虚影呼吸闪烁（由 .is-plain-guide 驱动） -->
    </div>

    <!-- 主题按钮悬停裂纹（Canvas；仅在悬停期间绘制，空置不占 rAF） -->
    <canvas ref="crackEl" class="theme-crack-canvas" aria-hidden="true"></canvas>

    <!-- 主题矩阵：点击展开；朴素单独置顶，其余按暗色系/亮色系分组；卡片悬停 1s 时间虫洞蓄力后才整站预览，单击应用并持久化 -->
    <div
      v-if="themeMenuOpen"
      class="theme-menu on"
      :class="{ 'is-morphing': themeMorph.menuIn, 'is-demorphing': themeMorph.menuOut }"
      data-darkroom-theme-menu
      :data-theme-morph="themeMorph.menuIn ? 'in' : (themeMorph.menuOut ? 'out' : '')"
      @pointerdown.stop
      @pointerenter="onThemeMenuEnter"
      @pointerleave="onThemeMenuLeave"
    >
      <div class="tm-head"><span>主题矩阵 / THEME MATRIX</span><span>悬停 1s 蓄力预览 · 单击应用</span></div>
      <div class="tm-plain" :class="{ sel: darkroom.themeKey === 'plain', 'is-preview': darkroom.previewKey === 'plain' }" data-ti="1" @pointerenter="onThemeCardEnter('plain', $event)" @pointerleave="onThemeCardLeave('plain', $event)" @click="chooseTheme('plain', $event)">
        <div class="tm-mini"><span></span><i></i><i></i></div>
        <div style="flex:1;min-width:0"><div class="tm-name">朴素</div><div class="tm-desc">纯白零装饰 / 目录树菜单</div></div>
        <span class="tm-tag">静默</span>
        <span v-if="hoveredThemeKey === 'plain'" class="tm-wormhole" :class="{ 'is-ready': darkroom.previewKey === 'plain' }" :style="{ '--wh-p': hoverThemeProgress }" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>
      <div v-for="grp in themeGroups" :key="grp.key" class="tm-group" :data-theme-group="grp.key">
        <div class="tm-group-title">{{ grp.label }}</div>
        <div class="theme-grid">
          <button
            v-for="t in grp.items"
            :key="t.k"
            type="button"
            class="tm-card"
            :class="{ sel: darkroom.themeKey === t.k, 'is-preview': darkroom.previewKey === t.k, 'is-hovering': hoveredThemeKey === t.k }"
            :style="{ '--tc': t.c[2], '--tone': t.tone }"
            :data-ti="THEMES.indexOf(t)"
            :data-theme-key="t.k"
            @pointerenter="onThemeCardEnter(t.k, $event)"
            @pointerleave="onThemeCardLeave(t.k, $event)"
            @click="chooseTheme(t.k, $event)"
          >
            <div class="tm-preview" :style="{ background: t.c[0] }">
              <div class="tm-winbar"><i :style="{ background: t.c[2] }"></i><i :style="{ background: t.c[1] }"></i><i :style="{ background: t.c[1] }"></i></div>
              <div class="bar" :style="{ background: t.c[2] }"></div>
              <div class="row">
                <span class="blk" :style="{ background: t.c[1], borderColor: t.c[2] }"></span>
                <span class="blk" :style="{ background: t.c[0], borderColor: t.c[2] }"></span>
              </div>
            </div>
            <div class="tm-meta"><div class="tm-name">{{ t.n }}</div><div class="tm-desc">{{ t.d }}</div></div>
            <span v-if="hoveredThemeKey === t.k" class="tm-wormhole" :class="{ 'is-ready': darkroom.previewKey === t.k }" :style="{ '--wh-p': hoverThemeProgress }" aria-hidden="true">
              <i></i><i></i><i></i>
              <b class="tm-wormhole-tag">{{ darkroom.previewKey === t.k ? '已预览' : '虫洞蓄力' }}</b>
            </span>
          </button>
        </div>
      </div>
      <div class="tm-foot">停留 1 秒触发「时间虫洞」整站预览（不写入设置）· 单击应用</div>
    </div>
    <!-- 主题按钮与菜单之间的透明桥接层（真实元素，可命中；避免 pointerenter/leave 出现死区） -->
    <div
      v-if="themeMenuOpen"
      class="theme-menu-bridge"
      aria-hidden="true"
      @pointerenter="onThemeMenuEnter($event)"
      @pointermove="onThemeMenuEnter($event)"
      @pointerleave="onThemeMenuLeave($event)"
    ></div>

    <!-- 特效与性能设置 -->
    <div v-if="settingsOpen" class="settings-menu on" data-darkroom-settings @pointerdown.stop>
      <div class="tm-head"><span>特效设置 / FX CONTROLS</span><span>即时生效 · 自动保存</span></div>
      <div v-for="row in fxRows" :key="row.key" class="set-row fx-set" :class="{ 'is-off': !rowOn(row), 'is-open': !!fxExpanded[row.key] }">
        <div class="fx-set-main">
          <div class="fx-set-info">
            <div class="set-name">{{ row.name }}</div>
            <div class="set-desc">{{ row.desc }}</div>
          </div>
          <div class="fx-set-actions">
            <button
              type="button"
              class="fx-expand"
              :class="{ on: !!fxExpanded[row.key] }"
              :data-fx-expand="row.key"
              :aria-expanded="fxExpanded[row.key] ? 'true' : 'false'"
              :title="fxExpanded[row.key] ? '收起参数' : '展开参数'"
              @click="toggleFxExpand(row.key)"
            ><span aria-hidden="true">▾</span></button>
            <button
              type="button"
              class="toggle"
              :class="{ on: rowOn(row) }"
              :data-fx="row.key"
              :data-float-auto="row.toggleKey ? '' : null"
              @click="toggleFxRow(row)"
            ></button>
          </div>
        </div>
        <div v-if="fxExpanded[row.key]" class="fx-params" :class="{ 'is-off': !rowOn(row) }" :data-fx-params="row.key">
          <div class="fx-params-head">
            <span>{{ row.name }} · 参数</span>
            <button type="button" class="fx-reset" :data-fx-reset="row.key" @click="resetFxEffect(row.key)">恢复默认</button>
          </div>
          <div v-for="param in row.params" :key="param.key" class="fx-param" :data-fx-param-row="row.key + ':' + param.key">
            <div class="fx-param-label">{{ param.label }}</div>
            <template v-if="param.type === 'range'">
              <div class="fx-param-body">
                <input
                  type="range"
                  class="fx-range"
                  :min="param.min"
                  :max="param.max"
                  :step="param.step"
                  :value="fxParamValue(row.key, param.key)"
                  :disabled="!rowOn(row)"
                  :data-fx-param="row.key + ':' + param.key"
                  :aria-label="row.name + ' - ' + param.label"
                  @input="onFxParamRange(row.key, param, $event.target.value)"
                />
                <input
                  type="number"
                  class="fx-num"
                  :min="param.min"
                  :max="param.max"
                  :step="param.step"
                  :value="fxParamValue(row.key, param.key)"
                  :disabled="!rowOn(row)"
                  :data-fx-number="row.key + ':' + param.key"
                  :aria-label="row.name + ' - ' + param.label + ' 数值'"
                  @change="onFxParamNumber(row.key, param, $event.target.value)"
                />
                <span class="fx-unit">{{ param.unit }}</span>
              </div>
            </template>
            <template v-else-if="param.type === 'select'">
              <select
                class="fx-select"
                :value="fxParamValue(row.key, param.key)"
                :disabled="!rowOn(row)"
                :data-fx-select="row.key + ':' + param.key"
                :aria-label="row.name + ' - ' + param.label"
                @change="onFxParamSelect(row.key, param, $event.target.value)"
              >
                <option v-for="opt in param.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
              </select>
            </template>
            <template v-else-if="param.type === 'multi'">
              <div class="fx-chips">
                <button
                  v-for="opt in param.options"
                  :key="opt.value"
                  type="button"
                  class="fx-chip"
                  :class="{ on: isFxMultiOn(row.key, param.key, opt.value) }"
                  :disabled="!rowOn(row)"
                  :data-fx-chip="row.key + ':' + param.key + ':' + opt.value"
                  @click="toggleFxMulti(row.key, param, opt.value)"
                >{{ opt.label }}</button>
              </div>
            </template>
            <template v-else-if="param.type === 'switch'">
              <button
                type="button"
                class="toggle"
                :class="{ on: !!fxParamValue(row.key, param.key) }"
                :disabled="!rowOn(row)"
                :data-fx-param="row.key + ':' + param.key"
                @click="onFxParamSwitch(row.key, param, !fxParamValue(row.key, param.key))"
              ></button>
            </template>
            <template v-else-if="param.type === 'color'">
              <input
                type="color"
                class="fx-color"
                :value="fxParamValue(row.key, param.key)"
                :disabled="!rowOn(row)"
                :data-fx-color="row.key + ':' + param.key"
                @input="onFxParamColor(row.key, param, $event.target.value)"
              />
            </template>
          </div>
        </div>
      </div>
      <div class="set-foot">关闭后保留全部功能，仅停用装饰性反馈；画板编辑时自动暂停</div>
      <div class="tm-head" style="margin:16px 0 8px"><span>性能模式 / PERFORMANCE</span><span>静止 0 rAF</span></div>
      <div class="seg" id="perfSeg">
        <button v-for="m in ['auto', 'ultra', 'balanced', 'eco']" :key="m" type="button" :class="{ on: darkroom.perfMode === m }" :data-perf="m" @click="setPerfMode(m)">{{ perfNames[m] }}</button>
      </div>
      <div class="perf-meter">
        <span>FPS <b id="pfFps">{{ darkroom.perf.fps }}</b></span>
        <span>帧耗 <b id="pfMs">{{ darkroom.perf.ms }}</b>ms</span>
        <span>绘制 <b id="pfAct">{{ darkroom.perf.active }}</b></span>
        <span>粒子 <b id="pfNodes">{{ darkroom.perf.particles }}</b></span>
      </div>
      <div class="set-foot">后台 0 绘制 · 按需唤醒 · 低帧自动降级 · 被动事件监听</div>
    </div>

    <!-- 用户菜单：非朴素主题下的用户信息 / 管理员账户列表入口 / 登录登出 -->
    <div v-if="userMenuOpen && !isPlain" class="user-menu on" data-darkroom-user-menu @pointerdown.stop>
      <template v-if="auth.isLoggedIn">
        <div class="um-head">
          <span class="um-avatar">{{ auth.initial }}</span>
          <div class="um-info">
            <div class="um-name" data-darkroom-user-name>{{ auth.user?.username || '账户' }}</div>
            <div class="um-role">{{ auth.isAdmin ? '管理员' : '普通用户' }}</div>
          </div>
        </div>
        <router-link v-if="auth.isAdmin" to="/admin/accounts" class="um-item" data-darkroom-admin-entry @click="closeUserMenu">账户列表管理 <span class="um-arrow">▸</span></router-link>
        <button type="button" class="um-item um-danger" data-darkroom-logout @click="onLogout">退出登录</button>
      </template>
      <template v-else>
        <div class="um-head um-guest-head">
          <span class="um-avatar um-avatar-guest">?</span>
          <div class="um-info">
            <div class="um-name">未登录</div>
            <div class="um-role">登录后可同步文档、对话与设备</div>
          </div>
        </div>
        <router-link to="/login" class="um-item um-primary" data-darkroom-login @click="closeUserMenu">去登录</router-link>
      </template>
    </div>

    <!-- 底部遥测条 / 唤醒把手 / 移动端菜单 -->
    <footer
      ref="tmEl"
      class="telemetry"
      :data-darkroom-tm="'true'"
      :class="{ 'hidden-panel': hiddenPanels.tm, 'is-slipped': slipped.tm, 'is-returning': returning.tm, 'is-slipping-out': slippingOut.tm }"
      data-darkroom-telemetry
      @pointerdown="onPanelRootDown($event, 'tm')"
    >
      <span class="panel-grip" data-darkroom-grip title="按住拖动 · 双击隐藏" @pointerdown.stop="startDrag($event, 'tm')" @dblclick.stop="togglePanel('tm')">⋮⋮</span>
      <span>设备 <b>{{ deviceStatusText }}</b></span>
      <span>主题 <b>{{ displayedTheme.n }}</b></span>
      <span>档位 <b>{{ darkroom.perfLevel }}</b></span>
      <span class="spacer"></span>
      <span class="saved">● AUTO SAVED</span>
    </footer>

    <!-- 悬浮窗自动隐藏时的边缘轻量把手（仅把手自身体积可点击，hover/点击召回） -->
    <button
      v-for="h in edgeHandles"
      :key="h.key"
      type="button"
      class="panel-handle"
      :class="['handle-' + h.key, h.cls]"
      :data-darkroom-handle="h.key"
      :data-handle-side="h.side"
      :style="h.style"
      :aria-label="h.label"
      :title="h.label"
      @pointerenter="onHandleEnter(h.key)"
      @focus="onHandleEnter(h.key)"
      @click="onHandleActivate(h.key)"
    >
      <span class="ph-particles" aria-hidden="true">
        <i
          v-for="n in 6"
          :key="n"
          class="ph-particle"
          :class="'ph-tone-' + ((n - 1) % 4)"
          :style="{ '--pi': n, '--dx': ((n - 3.5) * 7) + 'px', '--dy': ((n % 2 ? 1 : -1) * 4) + 'px' }"
        ></i>
      </span>
    </button>

    <button v-if="anyHidden" type="button" class="panel-wake on" data-darkroom-wake title="召回全部隐藏面板" @click="showAllPanels">◇</button>
    <button type="button" class="plain-wake on" :class="{ show: hiddenPanels.rail }" data-darkroom-plain-wake title="展开菜单" @click="togglePanel('rail', false)">☰</button>
    <button type="button" class="mobile-menu" data-darkroom-mobile-menu title="展开菜单" @click="toggleMobileRail">☰</button>

    <!-- 专注模式：低干扰悬浮退出提示（Esc 同样可退出） -->
    <button v-if="darkroom.focusMode" type="button" class="focus-exit" data-darkroom-focus-exit title="退出专注模式 (Esc)" @click="setFocusMode(false)">
      <span class="focus-exit-dot"></span>退出专注 <kbd>Esc</kbd>
    </button>

    <!-- 左键应用主题后的居中主题名短暂提示（不拦截点击、无布局位移） -->
    <div
      v-if="toast.visible"
      :key="toast.seq"
      class="theme-toast"
      :class="{ 'is-reduced': toast.reduced }"
      data-darkroom-theme-toast
      :data-theme-key="toast.key"
      :data-tone="toast.tone"
      aria-hidden="true"
      :style="{ '--toast-total': toast.totalMs + 'ms', '--toast-in': toast.inMs + 'ms', '--toast-out': toast.outMs + 'ms' }"
    >
      <span class="tt-aura" aria-hidden="true"></span>
      <span class="tt-beam" aria-hidden="true"></span>
      <span class="tt-pulse" aria-hidden="true"><i></i><i></i></span>
      <span class="tt-particles" aria-hidden="true"><i v-for="n in 12" :key="n" :style="{ '--pi': n }"></i></span>
      <span class="tt-name" aria-hidden="true">
        <i v-for="(ch, i) in toastChars" :key="i" class="tt-ch" :style="{ '--ci': i }">{{ ch }}</i>
      </span>
      <span class="tt-rule" aria-hidden="true"></span>
      <span class="tt-sub">{{ toast.desc }}</span>
      <span class="tt-kicker" aria-hidden="true">DARKROOM · THEME</span>
    </div>

    <!-- 主题切换演变过渡层（悬停蓄力满 1s 后 / 点击应用时播放的颜色扩散与环扫） -->
    <div
      v-if="themeShift.active"
      :key="themeShift.seq"
      class="theme-shift"
      data-theme-shift
      aria-hidden="true"
      :style="{ '--ts-x': themeShift.x, '--ts-y': themeShift.y, '--ts-color': themeShift.color }"
    >
      <i class="ts-veil"></i>
      <i class="ts-ring"></i>
      <i class="ts-sweep"></i>
    </div>

    <!-- 菜单跳转视图切换能量光束（从点击按钮飞向页面标题） -->
    <div v-if="scenePulseOn" :key="scenePulseSeq" class="energy-beam go" :style="scenePulseStyle" data-scene-pulse data-energy-beam aria-hidden="true"></div>

    <!-- 首次访问 / 每次登录成功的新手引导（不拦截任何点击；朴素主题改为主题坞暗房色聚光虚影呼吸闪烁，不展示引导浮层） -->
    <div
      v-if="darkroom.welcomeVisible && !hintHidden && !isPlain"
      class="theme-hint"
      :class="['hint-' + (darkroom.welcomeKind || 'first-visit'), { 'hint-below': hintBelow }]"
      :data-hint-kind="darkroom.welcomeKind || 'first-visit'"
      data-darkroom-welcome
      aria-hidden="true"
      role="presentation"
      aria-label="点击右上角主题按钮切换主题"
      :style="{ left: hintPos.left, top: hintPos.top }"
      ref="hintEl"
    >
      <div class="theme-hint-capsule">
        <span class="th-border" aria-hidden="true"></span>
        <span class="th-sheen" aria-hidden="true"></span>
        <span class="th-dragon" aria-hidden="true">
          <i class="th-halo"></i>
          <svg viewBox="0 0 46 28" fill="none">
            <path class="th-dr-main" d="M6 21c5-9 11-13 17-10 4 2 3 7-1 8-5 1-8-3-5-7 3-4 12-5 18-2 3 2 5 5 4 8" />
            <path class="th-dr-spine" d="M10 22c4-5 8-8 13-8 4 0 7 2 10 1 3-1 5-4 7-7" />
            <path class="th-dr-fin" d="M20 12l-1-5 4 3M28 14l4-4-1 5M35 17l4-1-2 4" />
            <circle class="th-dr-star" cx="38" cy="6" r="1.8" />
            <circle class="th-dr-star" cx="9" cy="8" r="1.1" />
            <path class="th-dr-whisker" d="M9 22l-4 2M12 23l-3 3" />
          </svg>
        </span>
        <span class="theme-hint-text"><b>点此切换主题</b><em>THEME</em></span>
        <span class="th-dust" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ '--di': n }"></i></span>
      </div>
      <span class="theme-hint-arrow" aria-hidden="true">
        <i class="th-arrow-tail"></i>
        <i class="th-arrow-head"></i>
      </span>
    </div>

    <!-- 悬浮窗消散/聚合光粒子：单 Canvas 批量绘制贴形曲线粒子（60fps 合成，0 布局回流）+ 入口脉冲光环 -->
    <canvas
      v-if="slipFx.groups.length"
      ref="slipCanvasEl"
      class="slip-fx-canvas"
      data-slip-fx-canvas
      aria-hidden="true"
    ></canvas>
    <template v-for="g in slipFx.groups" :key="g.id">
      <div
        class="slip-fx-layer"
        :data-slip-fx="g.key"
        :data-slip-fx-mode="g.mode"
        :data-slip-fx-seq="g.id"
        :data-slip-target-side="g.side || ''"
        :data-slip-fx-style="g.style || ''"
        :data-slip-particles="g.particles.length"
        aria-hidden="true"
      >
        <span
          v-if="g.pulse"
          class="slip-pulse-ring"
          :data-slip-pulse="g.key"
          :style="g.pulseStyle"
        ></span>
      </div>
    </template>

    <!-- 消散 1s 内锁定原悬浮窗区域（半透明遮罩 / 禁用光标 / 禁用类名） -->
    <div
      v-for="lk in slipLockViews"
      :key="lk.key + ':' + lk.seq"
      class="slip-lock-mask"
      :class="'lock-' + lk.key"
      :data-slip-lock="lk.key"
      :style="lk.style"
      aria-hidden="true"
    ></div>

    <div class="stage-host" :class="{ 'focus-on': darkroom.focusMode }"><slot /></div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  useDarkroom, THEMES, PERF_LEVELS,
  applyTheme, previewTheme as previewThemeKey, cancelThemePreview,
  toggleFx, setFxParam, resetFxEffect, setPerfMode, togglePanelHidden, savePanelPosition,
  toggleFloatAutoHide, dismissWelcome, setFocusMode, initDarkroom,
  shouldTriggerFocusShortcut, themeToastTimeline, THEME_HOVER,
  shouldOpenThemeMenuOnHover, shouldCloseThemeMenuAfterLeave, shouldShowEdgeHandle,
  shouldShowLoginHint, getLoginHintState, markLoginHintShown,
  getThemeGroups, THEME_WORMHOLE_MS, CRACK_HOVER_MS, GUIDE_BUTTON_HOLD_MS, HINT_DURATION_MS,
  THEME_PULSE_MS, THEME_SHIFT_MS,
  shouldPreviewThemeOnHover, wormholeProgress, crackGrowProgress, STORAGE_KEYS,
} from '../../composables/useDarkroom'
import { useDarkroomFx } from '../../composables/useDarkroomFx'
import { FX_EFFECTS, FLOAT_PANEL_STYLES } from '../../utils/fxParams'
import { useSearchData, buildSearchResults, highlightSegments, extractBoardsFromContent } from '../../composables/useGlobalSearch'
import { useAuthStore } from '../../stores/auth'
import { NAV_ITEMS, filterNavItems, findActiveNav } from '../../config/nav'
import {
  buildSlipParticles, buildTransformParticles,
  pickNearestExit,
  FLOAT_HANDLE_SIZES, FLOAT_HANDLE_HIT_PAD,
  FLOAT_SLIP_OUT_MS, FLOAT_SLIP_IN_MS,
  FLOAT_PULSE_DELAY_MS, FLOAT_PULSE_MS,
  FLOAT_SLIP_PARTICLES, FLOAT_MORPH_PARTICLES,
  FLOAT_STYLE_IDS,
} from '../../utils/floatSlip'

const props = defineProps({
  deviceStatusText: { type: String, default: '2 在线' },
})
const emit = defineEmits(['plain-tool'])

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const {
  darkroom, isPlain, effectiveTheme,
} = useDarkroom()

// 六类特效引擎（内部自动处理开关 / 性能档位 / 画板禁用 / reduced-motion / 清理）
const fx = useDarkroomFx()

const railEl = ref(null)
const stageRef = ref(null)
const dustEl = ref(null)
const cmdEl = ref(null)
const satEl = ref(null)
const tmEl = ref(null)
const searchInputEl = ref(null)
const crackEl = ref(null)

const railOpen = ref(false)
const railFloating = ref(false)
const subOpen = ref(false)
const subY = ref(50)
const activeModule = ref('')
const hoverIndex = ref(-1)
const focusMode = computed({
  get: () => darkroom.focusMode,
  set: (v) => setFocusMode(v),
})
const commandQuery = ref('')
const plainQuery = ref('')
const themeMenuOpen = ref(false)
const settingsOpen = ref(false)
const userMenuOpen = ref(false)
const hiddenPanels = computed(() => darkroom.hiddenPanels)
const effectThemes = computed(() => THEMES.filter((t) => t.k !== 'plain'))
const themeGroups = computed(() => getThemeGroups(THEMES))
const displayedTheme = computed(() => effectiveTheme.value || THEMES[0])
const userBtnTitle = computed(() => {
  if (!auth.isLoggedIn) return '登录 / 注册'
  return `${auth.user?.username || '账户'}${auth.isAdmin ? ' · 管理员' : ''}`
})

/* 居中主题名提示状态 */
/* 主题切换后的中心文字 Toast：时长与 3D 旋转放大脉冲严格一致（THEME_PULSE_MS = 960ms） */
const toast = reactive({ visible: false, key: '', name: '', desc: '', tone: 'dark', seq: 0, totalMs: THEME_PULSE_MS, inMs: 180, outMs: 280, reduced: false })
const toastChars = computed(() => Array.from(String(toast.name || '')))
let toastTimer = 0
function clearToastTimer() { if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0 } }

/* 主题切换演变过渡层（颜色扩散 + 光环 + 扫光）：蓄力预览与应用均触发，避免瞬切 */
const themeShift = reactive({ active: false, seq: 0, x: '50%', y: '50%', color: '#0369a1' })
let themeShiftTimer = 0
function clearThemeShift() {
  if (themeShiftTimer) { clearTimeout(themeShiftTimer); themeShiftTimer = 0 }
  themeShift.active = false
}
function playThemeShift(key, origin) {
  if (typeof window === 'undefined') return
  if (isReducedMotion() || darkroom.focusMode) return
  const t = THEMES.find((x) => x.k === key) || THEMES[0]
  let rect = null
  if (origin && typeof origin.getBoundingClientRect === 'function') {
    const r = origin.getBoundingClientRect()
    if (r && r.width >= 0 && r.height >= 0) rect = r
  } else if (origin && Number.isFinite(origin.left) && Number.isFinite(origin.top)) {
    rect = origin
  }
  const x = rect ? Math.round(rect.left + rect.width / 2) : Math.round(window.innerWidth / 2)
  const y = rect ? Math.round(rect.top + rect.height / 2) : Math.round(window.innerHeight / 2)
  if (themeShiftTimer) { clearTimeout(themeShiftTimer); themeShiftTimer = 0 }
  themeShift.color = t.c[2] || '#0369a1'
  themeShift.x = `${x}px`
  themeShift.y = `${y}px`
  themeShift.seq += 1
  themeShift.active = true
  themeShiftTimer = setTimeout(() => {
    themeShiftTimer = 0
    themeShift.active = false
  }, THEME_SHIFT_MS + 60)
}
function hideThemeToast() {
  clearToastTimer()
  toast.visible = false
  toast.key = ''
}
function showThemeToast(key) {
  const t = THEMES.find((x) => x.k === key)
  if (!t) return
  if (darkroom.focusMode) return
  clearToastTimer()
  const reduced = isReducedMotion()
  const tl = themeToastTimeline(reduced)
  toast.key = t.k
  toast.name = t.n
  toast.desc = t.d
  toast.tone = t.tone || 'dark'
  toast.totalMs = tl.totalMs
  toast.inMs = tl.inMs
  toast.outMs = tl.outMs
  toast.reduced = reduced
  toast.seq += 1
  toast.visible = true
  toastTimer = setTimeout(() => {
    toastTimer = 0
    toast.visible = false
    toast.key = ''
  }, tl.totalMs + 40)
}

/* 新手/登录引导状态与定位 */
const hintPos = reactive({ left: '8px', top: '44px' })
const hintEl = ref(null)
const hintBelow = ref(false)
let hintTimer = 0
const hintHidden = computed(() => darkroom.focusMode || darkroom.boardOpen || themeMenuOpen.value || userMenuOpen.value)
/* ---------- 朴素主题首访/首登：去除旧引导特效，主题坞展示暗房青绿聚光虚影高亮呼吸闪烁（5s） ---------- */
const plainGuideOn = ref(false)
let plainGuideTimer = 0
function stopPlainGuide() {
  if (plainGuideTimer) { clearTimeout(plainGuideTimer); plainGuideTimer = 0 }
  plainGuideOn.value = false
}
function startPlainGuide() {
  if (typeof window === 'undefined') return
  stopPlainGuide()
  plainGuideOn.value = true
  plainGuideTimer = setTimeout(() => {
    plainGuideTimer = 0
    plainGuideOn.value = false
  }, GUIDE_BUTTON_HOLD_MS)
}

/* 引导期间：主题按钮保留 5s，随后隐入边缘把手；悬停把手可滑出，移出自动收束成流光 */
const guideAssist = ref(false)
const satGuideHold = ref(false)
let guideHoldTimer = 0
let guideSlipTimer = 0
let guideSlippedByHold = false
function clearGuideHoldTimer() { if (guideHoldTimer) { clearTimeout(guideHoldTimer); guideHoldTimer = 0 } }
function beginGuideHold() {
  if (typeof window === 'undefined' || window.innerWidth <= 900) return
  if (darkroom.focusMode || darkroom.boardOpen) return
  if (guideAssist.value && slipped.sat) return
  clearGuideHoldTimer()
  satGuideHold.value = true
  guideHoldTimer = setTimeout(() => {
    guideHoldTimer = 0
    satGuideHold.value = false
    if (darkroom.focusMode || darkroom.boardOpen || darkroom.themeMenuOpen || darkroom.hiddenPanels.sat || window.innerWidth <= 900) return
    guideSlippedByHold = true
    guideAssist.value = true
    slipPanel('sat')
    dismissHint()
  }, GUIDE_BUTTON_HOLD_MS)
}
function cancelGuideAssist() {
  clearGuideHoldTimer()
  if (guideSlipTimer) { clearTimeout(guideSlipTimer); guideSlipTimer = 0 }
  satGuideHold.value = false
  guideAssist.value = false
  guideSlippedByHold = false
  if (slipped.sat && !floatAutoActive.value) {
    slipped.sat = false
    slippingOut.sat = false
    returning.sat = false
    viewportTick.value += 1
  }
}

/* 边缘把手（来自滑出面板的真实位置） */
const viewportTick = ref(0)
const edgeHandles = computed(() => {
  // 读取视口版本号：resize / 位置收敛后重算把手坐标
  void viewportTick.value
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (vw <= 900 || darkroom.focusMode || darkroom.boardOpen) return []
  const normalOn = shouldShowEdgeHandle({
    autoHide: darkroom.floatAutoHide,
    plain: isPlain.value,
    focus: darkroom.focusMode,
    routePath: route.path,
    width: vw,
    hidden: false,
    slipped: true,
    boardOpen: darkroom.boardOpen,
  }) && floatAutoActive.value
  const guidedSatOn = guideAssist.value && shouldShowEdgeHandle({
    autoHide: false,
    plain: isPlain.value,
    focus: darkroom.focusMode,
    routePath: route.path,
    width: vw,
    hidden: !!hiddenPanels.value.sat,
    slipped: slipped.sat,
    boardOpen: darkroom.boardOpen,
    guided: true,
  })
  const out = []
  for (const key of ['cmd', 'tm', 'sat']) {
    if (!slipped[key] || hiddenPanels.value[key]) continue
    if (key === 'sat' && themeMorph.satHidden) continue
    if (key === 'sat' && (themeMenuOpen.value || settingsOpen.value || userMenuOpen.value)) continue
    const visible = (normalOn && !(key === 'sat' && guidedSatOn)) || (key === 'sat' && guidedSatOn)
    if (!visible) continue
    const r = shownRects[key]
    const isGuided = key === 'sat' && guidedSatOn && !normalOn
    if (!r) continue
    // 把手跟随该悬浮窗消散方向对应的边界：光子往哪边收束，召回把手就在哪边出现
    const exit = pickNearestExit(r, domSidebars(), vw, vh)
    const side = exit?.side || 'left'
    const nameMap = { cmd: '顶部搜索胶囊', tm: '底部遥测条', sat: '主题坞' }
    const label = `沿 ${side} 边界召回${nameMap[key]}（点击或悬停）`
    const clsSuffix = isGuided ? ' is-guide' : ''
    if (side === 'top' || side === 'bottom') {
      const w = FLOAT_HANDLE_SIZES.cmd.w
      const cx = clamp(r.left + r.width / 2, w / 2 + 4, Math.max(w / 2 + 4, vw - w / 2 - 4))
      out.push({ key, label, side, cls: `is-horizontal is-${side}${clsSuffix}`, style: { left: `${Math.round(cx)}px`, width: `${w}px` } })
    } else {
      const h = FLOAT_HANDLE_SIZES.sat.h
      const cy = clamp(r.top + r.height / 2, h / 2 + 4, Math.max(h / 2 + 4, vh - h / 2 - 4))
      out.push({ key, label, side, cls: `is-vertical is-${side}${clsSuffix}`, style: { top: `${Math.round(cy)}px`, height: `${h}px` } })
    }
  }
  return out
})

/* 菜单项：严格来自项目导航配置（按权限过滤），顺序即原侧栏顺序 */
const railItems = computed(() => filterNavItems(NAV_ITEMS, auth.isAdmin))
const activeNavItem = computed(() => findActiveNav(railItems.value, route.path))
const activeTitle = computed(() => railItems.value.find((m) => m.path === activeModule.value)?.label || '')
const subItems = computed(() => {
  const item = railItems.value.find((m) => m.path === activeModule.value)
  return (item?.children || []).map((c) => ({ label: c.label, path: c.path, key: c.icon || c.short || '' }))
})

/* 星链节点基础排布（8 项时与原布局坐标一致）；装饰层基于按钮真实 getBoundingClientRect 动态测量 */
const STAR_STEP = 62
const STAR_MID = 245
const starPoints = computed(() => {
  const n = railItems.value.length
  if (!n) return []
  return Array.from({ length: n }, (_, i) => ({
    x: i % 2 ? 26 : 8,
    y: STAR_MID + (i - (n - 1) / 2) * STAR_STEP,
  }))
})
function btnPosStyle(i) {
  const p = starPoints.value[i] || { x: 8, y: 50 }
  return { left: (p.x + 8) + 'px', top: (p.y - 14) + 'px' }
}

const decorPoints = ref([])
const decorSegments = computed(() => decorPoints.value.slice(0, -1).map((p, i) => ({
  x1: p.x, y1: p.y, x2: decorPoints.value[i + 1].x, y2: decorPoints.value[i + 1].y,
})))
const litIndex = computed(() => (hoverIndex.value >= 0 ? hoverIndex.value : -1))

function resetDecorPoints() {
  decorPoints.value = starPoints.value.map((p) => ({
    x: p.x + 20,
    y: p.y,
  }))
}
resetDecorPoints()

/**
 * 按按钮真实位置重算星点装饰坐标：
 * 展开且过渡完成时以 getBoundingClientRect 与星链舞台坐标计算；收起/过渡中回退到真实布局偏移（offsetLeft/Top）。
 */
function measureDecor() {
  const stage = stageRef.value || railEl.value?.querySelector('.star-stage')
  if (!stage) return
  const btns = stage.querySelectorAll('.spine-btn')
  const list = [...btns]
  if (!list.length) return
  const stageRect = stage.getBoundingClientRect()
  const openSettled = railOpen.value && list.every((b) => {
    const tf = getComputedStyle(b).transform
    return !tf || tf === 'none'
  })
  const next = list.map((btn, i) => {
    if (openSettled) {
      const r = btn.getBoundingClientRect()
      // 与按钮图标中心对齐：按钮 padding-left 4px + svg 16px 中心 8px
      return {
        x: Math.round((r.left - stageRect.left + 12) * 100) / 100,
        y: Math.round((r.top - stageRect.top + r.height / 2) * 100) / 100,
      }
    }
    const base = starPoints.value[i] || { x: 8, y: 50 }
    const pad = 4 + 8
    const left = Number.isFinite(btn.offsetLeft) && btn.offsetLeft > 0 ? btn.offsetLeft : base.x + 8
    const top = btn.offsetTop || (base.y - 14)
    return { x: left + pad, y: top + 14 }
  })
  if (next.length) decorPoints.value = next
  if (hoverIndex.value >= 0) updateSubY(hoverIndex.value)
}

function updateSubY(index) {
  const p = decorPoints.value[index]
  if (p && Number.isFinite(p.y)) subY.value = p.y
}

let measureRaf = 0
const shellTimers = new Set()
function addShellTimer(fn, ms) {
  const id = setTimeout(() => {
    shellTimers.delete(id)
    try { fn() } catch (_) {}
  }, ms)
  shellTimers.add(id)
  return id
}
function clearShellTimers() {
  for (const id of shellTimers) clearTimeout(id)
  shellTimers.clear()
}
function scheduleMeasure(delay = 0) {
  if (delay > 0) {
    addShellTimer(() => { measureDecor() }, delay)
    return
  }
  nextTick(() => {
    measureDecor()
    if (typeof requestAnimationFrame !== 'undefined') {
      if (measureRaf) cancelAnimationFrame(measureRaf)
      measureRaf = requestAnimationFrame(() => { measureRaf = 0; measureDecor() })
    }
  })
}

/* 六类特效设置：名称 / 说明 / 总开关 / 可展开参数（参数默认收起，关闭总开关时收起并置灰） */
const fxRows = FX_EFFECTS
const fxExpanded = reactive({})
function rowOn(row) {
  return row?.toggleKey ? !!darkroom[row.toggleKey] : !!(darkroom.fx && darkroom.fx[row.key])
}
function toggleFxRow(row) {
  if (!row) return
  if (row.toggleKey === 'floatAutoHide') toggleFloatAutoHide()
  else toggleFx(row.key)
  const on = rowOn(row)
  fxExpanded[row.key] = on
}
function toggleFxExpand(key) {
  if (!key) return
  fxExpanded[key] = !fxExpanded[key]
}
function fxParamValue(effect, key) {
  return darkroom.fxParams?.[effect]?.[key]
}
function onFxParamRange(effect, param, value) {
  const n = Number(value)
  if (Number.isFinite(n)) setFxParam(effect, param.key, n)
}
function onFxParamNumber(effect, param, value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return
  setFxParam(effect, param.key, n)
}
function onFxParamSelect(effect, param, value) {
  setFxParam(effect, param.key, value)
}
function isFxMultiOn(effect, key, value) {
  const list = darkroom.fxParams?.[effect]?.[key]
  return Array.isArray(list) && list.includes(value)
}
function toggleFxMulti(effect, param, value) {
  const cur = darkroom.fxParams?.[effect]?.[param.key]
  const list = Array.isArray(cur) ? cur.slice() : []
  const idx = list.indexOf(value)
  if (idx >= 0) list.splice(idx, 1)
  else list.push(value)
  setFxParam(effect, param.key, list)
}
function onFxParamSwitch(effect, param, value) {
  setFxParam(effect, param.key, !!value)
}
function onFxParamColor(effect, param, value) {
  setFxParam(effect, param.key, value)
}
const perfNames = { auto: '自动', ultra: '极致', balanced: '均衡', eco: '省电' }
/* 可隐藏/召回的外壳面板 */
const PANEL_KEYS = ['rail', 'cmd', 'tm', 'sat']

const isItemActive = (item) => activeNavItem.value?.path === item.path
const anyHidden = computed(() => PANEL_KEYS.some((k) => !!hiddenPanels.value[k]))

function syncActive() {
  const item = activeNavItem.value
  activeModule.value = item?.path || ''
}

function go(path, ev) {
  if (path && route.path !== path) triggerScenePulse(ev)
  router.push(path)
  railOpen.value = false
  subOpen.value = false
  darkroom.railOpen = false
  hoverIndex.value = -1
}
/** 触摸指针（触屏）不触发悬停展开/收起逻辑，避免抬起手指 / 滑动后被误关闭 */
function isTouchEvent(e) {
  return !!e && (e.pointerType === 'touch' || e.pointerType === 'pen')
}
function isMobileViewport() {
  return typeof window !== 'undefined' && window.innerWidth <= 900
}
function onRailPointerEnter(e) {
  if (isTouchEvent(e)) return
  openRail()
}
function onRailPointerLeave(e) {
  if (isTouchEvent(e)) return
  scheduleCloseRail()
}
function closeMobileRail() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0 }
  if (railOpen.value) railStardustFx(true)
  railOpen.value = false
  subOpen.value = false
  hoverIndex.value = -1
  darkroom.railOpen = false
  activeModule.value = activeNavItem.value?.path || ''
  scheduleMeasure(320)
}
/** 菜单栏隐藏态（含点击隐藏）的悬浮/快捷键召回：先取消隐藏，再展开星链 */
function revealRail() {
  if (hiddenPanels.value.rail) togglePanel('rail', false)
  if (!isPlain.value) openRail()
}
function openRail() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0 }
  if (isPlain.value || darkroom.focusMode) return
  railOpen.value = true
  darkroom.railOpen = true
  startDust()
  scheduleMeasure(360)
}
let closeTimer = 0
function scheduleCloseRail() {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => {
    railOpen.value = false
    subOpen.value = false
    hoverIndex.value = -1
    activeModule.value = activeNavItem.value?.path || ''
    darkroom.railOpen = false
    scheduleMeasure(320)
  }, 180)
}
function onModuleEnter(item, i, event) {
  activeModule.value = item.path
  hoverIndex.value = i
  measureDecor()
  updateSubY(i)
  const kids = item.children || []
  if (!isPlain.value && railOpen.value && kids.length) {
    subOpen.value = true
    nextTick(() => {
      measureDecor()
      updateSubY(i)
    })
    addShellTimer(() => { if (hoverIndex.value === i) { measureDecor(); updateSubY(i) } }, 360)
  } else {
    subOpen.value = false
  }
}
function onModuleLeave(i, event) {
  if (isTouchEvent(event)) return
  if (hoverIndex.value === i) hoverIndex.value = -1
}
function openMobileSubMenu(item, ev) {
  if (item?.path && route.path !== item.path) triggerScenePulse(ev)
  railOpen.value = true
  darkroom.railOpen = true
  activeModule.value = item.path
  const idx = railItems.value.findIndex((m) => m.path === item.path)
  if (idx >= 0) {
    hoverIndex.value = idx
    measureDecor()
    updateSubY(idx)
    nextTick(() => {
      measureDecor()
      updateSubY(idx)
      subOpen.value = true
    })
  }
  subOpen.value = true
  startDust()
  scheduleMeasure(360)
}
function onModuleClick(item, ev) {
  const kids = item?.children || []
  // 非朴素主题：带二级菜单的一级菜单默认进入其首个二级菜单（如「消息」→「消息留存」）
  if (!isPlain.value && kids.length && kids[0]?.path) {
    if (ev?.preventDefault) ev.preventDefault()
    go(kids[0].path, ev)
    return
  }
  const narrow = isMobileViewport()
  if (!narrow) {
    if (item && item.path && route.path !== item.path) triggerScenePulse(ev)
    subOpen.value = false
    return
  }
  // 小屏：无二级菜单的一级菜单正常跳转（router-link 默认导航），跳转后收起侧栏
  if (item?.path && route.path !== item.path) triggerScenePulse(ev)
  subOpen.value = false
  railOpen.value = false
  hoverIndex.value = -1
  darkroom.railOpen = false
  activeModule.value = activeNavItem.value?.path || ''
  scheduleMeasure(320)
}
function runSub(item, ev) { if (item?.path) go(item.path, ev); subOpen.value = false }
function togglePlainExpand() {
  darkroom.plainExpanded = !darkroom.plainExpanded
  if (typeof document !== 'undefined') document.documentElement.style.setProperty('--dr-plain-w', darkroom.plainExpanded ? '236px' : '56px')
}
function runPlainTool(kind) { emit('plain-tool', kind) }
function toggleMobileRail() {
  const willOpen = !railOpen.value
  if (!willOpen) railStardustFx(true)
  railOpen.value = willOpen
  darkroom.railOpen = railOpen.value
  if (railOpen.value) {
    startDust()
    scheduleMeasure(360)
    nextTick(() => railStardustFx(false))
  } else {
    subOpen.value = false
    hoverIndex.value = -1
    activeModule.value = activeNavItem.value?.path || ''
    scheduleMeasure(320)
  }
}

/* ---------- 主题：仅点击展开 / 卡片悬停 1s 时间虫洞后预览 / 左键应用并持久化 ---------- */
let themeHoverTimer = 0
let themeCloseTimer = 0
const isAnyDragging = () => !!(railDrag || rootDrag || dragState || themeBtnDrag)
function clearThemeHoverTimers() {
  if (themeHoverTimer) { clearTimeout(themeHoverTimer); themeHoverTimer = 0 }
  if (themeCloseTimer) { clearTimeout(themeCloseTimer); themeCloseTimer = 0 }
}

/* 时间虫洞：卡片悬停蓄力 1s 才触发整站预览（不写 localStorage）；移出/切卡/关菜单立即取消 */
const hoveredThemeKey = ref('')
const hoverThemeProgress = ref(0)
let wormholeTimer = 0
let wormholeRaf = 0
let wormholeStart = 0
let wormholePreviewed = false
let wormholeRestoreTimer = 0
function stopWormholeRaf() { if (wormholeRaf) { cancelAnimationFrame(wormholeRaf); wormholeRaf = 0 } }
function cancelWormholeRestore() {
  if (wormholeRestoreTimer) { clearTimeout(wormholeRestoreTimer); wormholeRestoreTimer = 0 }
}
function stopWormholeCharge() {
  if (wormholeTimer) { clearTimeout(wormholeTimer); wormholeTimer = 0 }
  stopWormholeRaf()
}
function clearWormhole(restorePreview = true) {
  stopWormholeCharge()
  cancelWormholeRestore()
  const wasPreviewed = wormholePreviewed || !!darkroom.previewKey
  wormholePreviewed = false
  hoveredThemeKey.value = ''
  hoverThemeProgress.value = 0
  if (restorePreview && wasPreviewed) cancelThemePreview()
}
/** 离开卡片后的延迟恢复：卡片间移动时不闪回当前主题，直接由上一预览演变到目标主题 */
function scheduleWormholeRestore(delay = 480) {
  if (!darkroom.previewKey) return
  cancelWormholeRestore()
  wormholeRestoreTimer = setTimeout(() => {
    wormholeRestoreTimer = 0
    if (hoveredThemeKey.value) return
    wormholePreviewed = false
    cancelThemePreview()
  }, delay)
}
function wormholeTick() {
  wormholeRaf = 0
  if (!hoveredThemeKey.value || wormholePreviewed) return
  const elapsed = performance.now() - wormholeStart
  hoverThemeProgress.value = wormholeProgress(elapsed)
  if (elapsed < THEME_WORMHOLE_MS && hoveredThemeKey.value && !wormholePreviewed) {
    wormholeRaf = requestAnimationFrame(wormholeTick)
  }
}
function onThemeCardEnter(key, event) {
  if (isTouchEvent(event)) return
  if (!key || isAnyDragging() || !themeMenuOpen.value) return
  if (hoveredThemeKey.value === key) return
  // 直接切到新卡蓄力：不在此处恢复原主题（保留上一预览），蓄满后再从上一预览直接演变到目标主题
  cancelWormholeRestore()
  stopWormholeCharge()
  hoveredThemeKey.value = key
  wormholePreviewed = darkroom.previewKey === key
  wormholeStart = performance.now()
  hoverThemeProgress.value = 0
  if (!isReducedMotion()) {
    wormholeRaf = requestAnimationFrame(wormholeTick)
  }
  wormholeTimer = setTimeout(() => {
    wormholeTimer = 0
    stopWormholeRaf()
    const elapsed = performance.now() - wormholeStart
    if (!shouldPreviewThemeOnHover({
      elapsed,
      stillHovered: hoveredThemeKey.value === key && themeMenuOpen.value,
      menuOpen: themeMenuOpen.value,
      dragging: isAnyDragging(),
      key,
      previewKey: darkroom.previewKey || '',
    })) return
    wormholePreviewed = true
    hoverThemeProgress.value = 1
    const prevKey = darkroom.previewKey
    // 关键：先量取卡片位置再做预览换肤；换肤后再读 getBoundingClientRect 会强制同步样式重算（长文档可达数百毫秒）
    const cardEl = document.querySelector(`[data-theme-key="${key}"]`) || document.querySelector('.theme-menu .tm-plain')
    const cardRect = cardEl ? rectSnapshot(cardEl.getBoundingClientRect()) : null
    previewThemeKey(key)
    if (prevKey !== key) playThemeShift(key, cardRect)
  }, THEME_WORMHOLE_MS + 24)
}
function onThemeCardLeave(key, event) {
  if (isTouchEvent(event)) return
  if (hoveredThemeKey.value !== key) return
  stopWormholeCharge()
  hoveredThemeKey.value = ''
  hoverThemeProgress.value = 0
  // 不立即恢复原主题：留出卡片间移动窗口，避免先闪回当前主题再演变到目标主题
  scheduleWormholeRestore(480)
}
const onThemeEnter = onThemeCardEnter
function onThemeMenuEnter(event) {
  if (isTouchEvent(event)) return
  clearThemeHoverTimers()
  cancelWormholeRestore()
  if (!themeMenuOpen.value) openThemeMenu()
}
function onThemeMenuLeave(event) {
  // 触屏：滑动 / 抬指产生的 pointerleave 不关闭主题矩阵，改为点击外部或再次点击主题按钮关闭
  if (isTouchEvent(event)) return
  if (themeMenuOpen.value) scheduleThemeMenuClose()
}
function scheduleThemeMenuOpen() {
  if (themeHoverTimer) clearTimeout(themeHoverTimer)
  themeHoverTimer = setTimeout(() => {
    themeHoverTimer = 0
    if (isAnyDragging() || isPlain.value || darkroom.focusMode) return
    openThemeMenu()
  }, THEME_HOVER.openDelay)
}
function scheduleThemeMenuClose() {
  if (themeCloseTimer) clearTimeout(themeCloseTimer)
  themeCloseTimer = setTimeout(() => {
    themeCloseTimer = 0
    closeThemeMenu()
  }, THEME_HOVER.closeDelay)
}
/** 指针是否在主题矩阵 / 主题按钮 / 桥接层区域（含容差）；移出后自动关闭矩阵并浮现原悬浮窗 */
function pointerInThemeRegion(e) {
  if (typeof document === 'undefined' || !e) return false
  const pad = 8
  const inRect = (r, px, py, py2) => r && r.width > 1 && r.height > 1 && px >= r.left - pad && px <= r.right + pad && py >= r.top - (py2 || pad) && py <= r.bottom + (py2 || pad)
  const menu = document.querySelector('[data-darkroom-theme-menu]')
  if (menu && inRect(menu.getBoundingClientRect(), e.clientX, e.clientY)) return true
  const btn = document.querySelector('[data-darkroom-theme-btn]')
  if (btn && inRect(btn.getBoundingClientRect(), e.clientX, e.clientY)) return true
  const bridge = document.querySelector('.theme-menu-bridge')
  if (bridge && inRect(bridge.getBoundingClientRect(), e.clientX, e.clientY, 14)) return true
  return false
}

/* 主题按钮悬停裂纹（Canvas）：停留越久向外延伸越远，移出/点击/拖拽回缩消散 */
const CRACK_SEED = 9137
const crackState = { raf: 0, start: 0, progress: 0, retracting: false, retractFrom: 0, retractStart: 0, rect: null }
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function clearCrackCanvas() {
  const c = crackEl.value
  if (!c) return
  try {
    const x = c.getContext('2d')
    if (!x) return
    x.setTransform(1, 0, 0, 1, 0, 0)
    x.clearRect(0, 0, c.width, c.height)
    c.setAttribute('data-crack-active', '0')
    c.setAttribute('data-crack-progress', '0')
  } catch (_) {}
}
function drawCracks(amount) {
  const c = crackEl.value
  if (!c) return
  let x = null
  try { x = c.getContext('2d') } catch (_) {}
  if (!x) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = Math.max(1, window.innerWidth)
  const H = Math.max(1, window.innerHeight)
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
  }
  x.setTransform(dpr, 0, 0, dpr, 0, 0)
  x.clearRect(0, 0, W, H)
  c.setAttribute('data-crack-active', amount > 0.01 ? '1' : '0')
  c.setAttribute('data-crack-progress', amount.toFixed(3))
  const r = crackState.rect
  if (amount <= 0.01 || !r) return
  let sig = '#00f0d4'
  let acc = '#38bdf8'
  try {
    const cs = getComputedStyle(document.documentElement)
    sig = cs.getPropertyValue('--signal').trim() || sig
    acc = cs.getPropertyValue('--accent2').trim() || acc
  } catch (_) {}
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const rnd = mulberry32(CRACK_SEED)
  const eco = darkroom.perfLevel === 'eco'
  const branches = eco ? 7 : 12
  const baseR = Math.max(r.width, r.height) / 2
  for (let i = 0; i < branches; i++) {
    const ang = (i / branches) * Math.PI * 2 + (rnd() - 0.5) * 0.5
    const stagger = ((i * 3) % 5) * 0.06
    const g = Math.max(0, Math.min(1, (amount - stagger) / Math.max(0.01, 1 - stagger)))
    if (g <= 0) continue
    const reach = (baseR + 26 + rnd() * 150) * g
    const segs = eco ? 4 : (6 + (i % 2))
    const sx = cx + Math.cos(ang) * r.width * 0.42
    const sy = cy + Math.sin(ang) * r.height * 0.42
    const pts = [[sx, sy]]
    let a = ang
    let px = sx
    let py = sy
    for (let k = 0; k < segs; k++) {
      a += (rnd() - 0.5) * 0.62
      const step = reach / segs
      px += Math.cos(a) * step
      py += Math.sin(a) * step
      pts.push([px, py])
    }
    const drawPath = (arr, alpha, lw, color) => {
      x.beginPath()
      for (let k = 0; k < arr.length; k++) {
        if (k) x.lineTo(arr[k][0], arr[k][1])
        else x.moveTo(arr[k][0], arr[k][1])
      }
      x.globalAlpha = Math.max(0, Math.min(1, alpha))
      x.strokeStyle = color
      x.lineWidth = lw
      x.stroke()
    }
    x.save()
    x.lineCap = 'round'
    x.lineJoin = 'round'
    x.shadowColor = sig
    x.shadowBlur = eco ? 5 : 12
    drawPath(pts, 0.2 + 0.62 * g, 1.15, sig)
    drawPath(pts, 0.34 * g, 2.6, acc)
    if (!eco && pts.length > 3) {
      const mid = pts[2]
      const fa = a + (rnd() > 0.5 ? 1 : -1) * (0.55 + rnd() * 0.4)
      const fl = reach * 0.36
      const fork = [mid, [mid[0] + Math.cos(fa) * fl * 0.55, mid[1] + Math.sin(fa) * fl * 0.55], [mid[0] + Math.cos(fa + 0.3) * fl, mid[1] + Math.sin(fa + 0.3) * fl]]
      drawPath(fork, 0.5 * g, 0.8, acc)
    }
    const tip = pts[pts.length - 1]
    x.shadowBlur = 0
    x.globalAlpha = Math.min(0.9, amount)
    x.fillStyle = acc
    x.beginPath()
    x.arc(tip[0], tip[1], 1.5, 0, 6.3)
    x.fill()
    x.restore()
  }
}
function crackAllowed() {
  if (typeof window === 'undefined') return false
  if (darkroom.focusMode || darkroom.boardOpen) return false
  if (!darkroom.fx.spotlight) return false
  if (window.innerWidth <= 900) return false
  if (isReducedMotion()) return false
  return true
}
function crackLoop(t) {
  crackState.raf = 0
  if (crackState.retracting) {
    const e = Math.min(1, (t - crackState.retractStart) / 420)
    const ease = 1 - Math.pow(1 - e, 2)
    const p = crackState.retractFrom * (1 - ease)
    crackState.progress = p
    drawCracks(p)
    if (e < 1) crackState.raf = requestAnimationFrame(crackLoop)
    else {
      crackState.progress = 0
      crackState.retracting = false
      crackState.rect = null
      clearCrackCanvas()
    }
    return
  }
  const elapsed = t - crackState.start
  crackState.progress = crackGrowProgress(elapsed)
  drawCracks(crackState.progress)
  if (crackState.progress < 1 && crackAllowed() && crackState.rect) {
    crackState.raf = requestAnimationFrame(crackLoop)
  }
}
function startCrack() {
  if (!crackAllowed()) return
  const btn = satEl.value?.querySelector?.('[data-darkroom-theme-btn]') || satEl.value
  if (!btn) return
  const rect = btn.getBoundingClientRect()
  if (!rect || !rect.width) return
  crackState.rect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  crackState.retracting = false
  crackState.progress = 0
  crackState.start = performance.now()
  if (crackState.raf) cancelAnimationFrame(crackState.raf)
  crackState.raf = requestAnimationFrame(crackLoop)
}
function stopCrack(immediate = false) {
  if (crackState.raf) { cancelAnimationFrame(crackState.raf); crackState.raf = 0 }
  if (immediate || crackState.progress <= 0 || !crackState.rect) {
    crackState.progress = 0
    crackState.retracting = false
    crackState.rect = null
    clearCrackCanvas()
    return
  }
  if (crackState.retracting) return
  crackState.retracting = true
  crackState.retractFrom = crackState.progress
  crackState.retractStart = performance.now()
  crackState.raf = requestAnimationFrame(crackLoop)
}
function onThemeBtnEnter(e) {
  const pointerType = e?.pointerType || 'mouse'
  if (themeCloseTimer) { clearTimeout(themeCloseTimer); themeCloseTimer = 0 }
  if (pointerType !== 'mouse') return
  if (shouldOpenThemeMenuOnHover({ pointerType, dragging: isAnyDragging(), menuOpen: themeMenuOpen.value })) {
    scheduleThemeMenuOpen()
    return
  }
  startCrack()
}
function onThemeBtnLeave() {
  if (themeHoverTimer) { clearTimeout(themeHoverTimer); themeHoverTimer = 0 }
  stopCrack()
  // 主题按钮点击后主题坞进入光粒子消散（satHidden）且按钮隐藏，浏览器重算悬停会产生伪 pointerleave，不据此关闭矩阵
  if (themeMorph.satHidden || themeMorph.menuIn) return
  if (themeMenuOpen.value) scheduleThemeMenuClose()
}
function openThemeMenu(opts = {}) {
  clearThemeHoverTimers()
  stopCrack(true)
  if (themeMenuOpen.value) { darkroom.themeMenuOpen = true; return }
  if (settingsOpen.value) closeSettingsMenu()
  if (userMenuOpen.value) closeUserMenu()
  if (searchOpen.value) closeSearch()
  if (opts.fromButton) {
    // 主题按钮点击：主题坞光粒子消散 → 主题矩阵列表由粒子 1s 聚合（无位移滑出）
    const originRect = opts.originEl && typeof opts.originEl.getBoundingClientRect === 'function'
      ? rectSnapshot(opts.originEl.getBoundingClientRect())
      : (satEl.value ? rectSnapshot(satEl.value.getBoundingClientRect()) : null)
    themeMenuOpen.value = true
    darkroom.themeMenuOpen = true
    dismissHint()
    playThemeMorphIn(originRect)
    scheduleHintPosition()
    return
  }
  if (slipped.sat) ensurePanelVisible('sat')
  themeMenuOpen.value = true
  darkroom.themeMenuOpen = true
  dismissHint()
  scheduleHintPosition()
}
function closeThemeMenu(opts = {}) {
  clearThemeHoverTimers()
  clearWormhole(true)
  stopCrack(true)
  const wasOpen = themeMenuOpen.value
  const morphHidden = themeMorph.satHidden
  let menuRect = null
  if (wasOpen && morphHidden && typeof document !== 'undefined') {
    const menuEl = document.querySelector('[data-darkroom-theme-menu]')
    if (menuEl) {
      const mr = menuEl.getBoundingClientRect()
      if (mr.width > 0 && mr.height > 0) menuRect = rectSnapshot(mr)
    }
  }
  if (themeMenuOpen.value) {
    themeMenuOpen.value = false
    darkroom.themeMenuOpen = false
  }
  cancelThemePreview()
  if (morphHidden) {
    themeMorph.satHidden = false
    themeMorph.menuIn = false
    if (wasOpen) {
      // 鼠标移出 / Esc / 点击外部关闭主题矩阵：矩阵碎散为光粒子 → 原悬浮窗自动浮现（1s 聚合）
      playThemeMorphOut(menuRect)
      ensurePanelVisible('sat', { skipParticles: true })
    } else {
      ensurePanelVisible('sat', { skipParticles: true })
    }
  }
}
function chooseTheme(key, ev) {
  // 应用并持久化（applyTheme 同时清除预览态与原虫洞）；菜单保持打开直到移出 / 点击外部 / Esc
  // 关键：换肤前先量取卡片位置快照，避免 applyTheme 之后再读布局触发一次同步全量样式重算
  const origin = ev?.currentTarget && typeof ev.currentTarget.getBoundingClientRect === 'function' ? rectSnapshot(ev.currentTarget.getBoundingClientRect()) : null
  clearWormhole(false)
  stopCrack(true)
  cancelGuideAssist()
  applyTheme(key, true, true)
  playThemeShift(key, origin)
  showThemeToast(key)
}

/* 朴素主题下主题按钮可鼠标拖动并持久化位置 */
let themeBtnDrag = null
let suppressThemeClick = false
function onThemeBtnPointerDown(e) {
  if (e.button !== 0) return
  if (typeof window === 'undefined' || window.innerWidth <= 900) return
  if (darkroom.focusMode || themeMenuOpen.value) return
  if (!isPlain.value) return
  const el = satEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  clearThemeHoverTimers()
  stopCrack(true)
  themeBtnDrag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width, h: r.height, el, moved: false }
}
function onThemeBtnClick(ev) {
  if (suppressThemeClick) { suppressThemeClick = false; return }
  if (themeBtnDrag && themeBtnDrag.moved) return
  cancelGuideAssist()
  dismissHint()
  if (themeMenuOpen.value) {
    clearThemeHoverTimers()
    darkroom.themeMenuOpen = true
    return
  }
  const btn = ev?.currentTarget || satEl.value?.querySelector?.('[data-darkroom-theme-btn]') || satEl.value
  openThemeMenu({ fromButton: true, originEl: btn })
}
function openSettingsMenu() {
  clearThemeHoverTimers()
  stopCrack(true)
  if (themeMenuOpen.value) closeThemeMenu()
  if (userMenuOpen.value) closeUserMenu()
  if (searchOpen.value) closeSearch()
  settingsOpen.value = true
  darkroom.settingsOpen = true
  dismissHint()
  unshipPanel('sat')
}
function closeSettingsMenu() {
  settingsOpen.value = false
  darkroom.settingsOpen = false
}
function onSettingsBtnClick() {
  unshipPanel('sat')
  if (settingsOpen.value) closeSettingsMenu()
  else openSettingsMenu()
}
function closeUserMenu() {
  userMenuOpen.value = false
  darkroom.userMenuOpen = false
}
function openUserMenu() {
  clearThemeHoverTimers()
  if (themeMenuOpen.value) closeThemeMenu()
  if (settingsOpen.value) closeSettingsMenu()
  if (searchOpen.value) closeSearch()
  userMenuOpen.value = true
  darkroom.userMenuOpen = true
  dismissHint()
  unshipPanel('sat')
}
function onUserBtnClick() {
  unshipPanel('sat')
  if (userMenuOpen.value) closeUserMenu()
  else openUserMenu()
}
function onUserBtnEnter() {}
function onUserBtnLeave() {}
function onLogout() {
  closeUserMenu()
  auth.logout(route.fullPath)
}
function toggleMenu(which) {
  if (which === 'theme') openThemeMenu()
  else if (which === 'settings') { if (settingsOpen.value) closeSettingsMenu(); else openSettingsMenu() }
  else if (which === 'user') { if (userMenuOpen.value) closeUserMenu(); else openUserMenu() }
  else { closeThemeMenu(); closeSettingsMenu(); closeUserMenu() }
}
watch(themeMenuOpen, (open) => {
  if (!open) {
    clearWormhole(true)
    cancelThemePreview()
    clearThemeHoverTimers()
    stopCrack(true)
  }
})

/* ---------- 菜单跳转：视图切换能量光束（从点击按钮飞向页面标题，参考 demo .energy-beam / beamFire） ---------- */
const scenePulseOn = ref(false)
const scenePulseSeq = ref(0)
const scenePulseStyle = reactive({ left: '0px', top: '0px', width: '40px', transform: 'rotate(0rad)' })
let scenePulseTimer = 0
let beamRetryTimer = 0
function eventOriginRect(ev) {
  const el = ev?.currentTarget || ev?.target || null
  if (el && typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) {
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
  }
  return null
}
function findBeamTitle() {
  if (typeof document === 'undefined') return null
  const sels = [
    '.dr-page h1', '.dr-page h2', '.dr-page .page-title', '.dr-page .view-title', '.dr-page [data-decode-title]',
    '.stage-host h1', '.stage-host h2', '.stage-host [data-decode-title]',
  ]
  for (const sel of sels) {
    const list = document.querySelectorAll(sel)
    for (const el of list) {
      const r = el.getBoundingClientRect()
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < window.innerHeight) return el
    }
  }
  return null
}
function fireEnergyBeam(originRect, tries = 3) {
  if (typeof window === 'undefined') return
  const title = findBeamTitle()
  if (!title && tries > 0) {
    if (beamRetryTimer) clearTimeout(beamRetryTimer)
    beamRetryTimer = setTimeout(() => {
      beamRetryTimer = 0
      fireEnergyBeam(originRect, tries - 1)
    }, 32)
    return
  }
  const a = originRect || { left: 20, right: 28, top: window.innerHeight / 2 - 14, bottom: window.innerHeight / 2 + 14, width: 8, height: 28 }
  let to
  if (title) {
    const r = title.getBoundingClientRect()
    to = { x: r.left, y: r.top + r.height / 2 }
  } else {
    const host = document.querySelector('.dr-page') || document.querySelector('.stage-host')
    const r = host ? host.getBoundingClientRect() : { left: 120, top: 110 }
    to = { x: r.left + 72, y: r.top + 56 }
  }
  const fromX = a.right
  const fromY = a.top + a.height / 2
  const dx = Math.max(-window.innerWidth, Math.min(window.innerWidth, to.x - fromX))
  const dy = to.y - fromY
  const len = Math.max(40, Math.round(Math.hypot(dx, dy)))
  const angle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI * 100) / 100
  if (scenePulseTimer) { clearTimeout(scenePulseTimer); scenePulseTimer = 0 }
  scenePulseStyle.left = `${Math.round(fromX)}px`
  scenePulseStyle.top = `${Math.round(fromY)}px`
  scenePulseStyle.width = `${len}px`
  scenePulseStyle.transform = `rotate(${angle}deg)`
  scenePulseSeq.value += 1
  scenePulseOn.value = true
  scenePulseTimer = setTimeout(() => {
    scenePulseTimer = 0
    scenePulseOn.value = false
  }, 580)
}
function triggerScenePulse(ev) {
  if (typeof window === 'undefined') return
  if (isPlain.value || darkroom.focusMode || darkroom.boardOpen) return
  if (isReducedMotion()) return
  if (darkroom.perfLevel === 'eco') return
  const origin = eventOriginRect(ev)
  if (scenePulseTimer) { clearTimeout(scenePulseTimer); scenePulseTimer = 0 }
  if (beamRetryTimer) { clearTimeout(beamRetryTimer); beamRetryTimer = 0 }
  scenePulseOn.value = false
  nextTick(() => { fireEnergyBeam(origin) })
}
/** 菜单（左侧星链导航）展示/隐藏：星尘坍缩粒子沿曲线收束进侧边栏，展示时由侧边栏星尘反向聚合成菜单 */
function railStardustFx(hidden) {
  if (isPlain.value || darkroom.focusMode || isReducedMotion()) return
  const el = panelEl('rail')
  if (!el) return
  const vw = window.innerWidth
  const vh = window.innerHeight
  const sidebars = domSidebars()
  let r
  if (hidden) {
    r = rectSnapshot(el.getBoundingClientRect())
    if (r && r.width > 4 && r.height > 4) shownRects.rail = r
  } else {
    r = shownRects.rail
    if (!r || r.width < 4 || r.height < 4) {
      const cr = rectSnapshot(el.getBoundingClientRect())
      r = cr && cr.width > 4
        ? { left: Math.max(0, cr.left), top: cr.top, width: cr.width, height: cr.height, right: Math.max(0, cr.left) + cr.width, bottom: cr.top + cr.height }
        : null
    }
  }
  if (!r || r.width < 4 || r.height < 4) return
  const dur = Math.max(360, Math.min(1200, Math.round((hidden ? floatOutMs() : floatInMs()) * 0.9)))
  const count = Math.min(slipParticleCount(), darkroom.perfLevel === 'eco' ? 64 : 220)
  const particles = buildSlipParticles({
    key: 'rail',
    rect: r,
    vw,
    vh,
    sidebars,
    count,
    seed: 9001 + (slipFx.seq + 1) * 53,
    reverse: !hidden,
    style: 'stardust',
    size: Number(floatParams().size) || 2.5,
    durationMs: dur,
  })
  if (!particles.length) return
  const target = pickNearestExit(r, sidebars, vw, vh)
  pushSlipGroup({
    key: 'rail',
    mode: hidden ? 'out' : 'in',
    particles,
    side: target?.side || '',
    pulse: null,
    ttl: dur + 80,
    rect: r,
    style: 'stardust',
  })
}
function togglePanel(key, force) {
  const wasHidden = !!darkroom.hiddenPanels[key]
  const nextHidden = force !== undefined ? !!force : !wasHidden
  if (key === 'rail' && nextHidden !== wasHidden && nextHidden) railStardustFx(true)
  togglePanelHidden(key, force)
  if (key === 'rail' && nextHidden !== wasHidden && !nextHidden) nextTick(() => railStardustFx(false))
}
function showAllPanels() { PANEL_KEYS.forEach((k) => togglePanel(k, false)) }
function toggleFocus() {
  const next = !darkroom.focusMode
  setFocusMode(next)
  if (next) {
    clearThemeHoverTimers()
    closeThemeMenu()
    closeSettingsMenu()
    closeUserMenu()
    hideThemeToast()
    dismissHint()
    cancelGuideAssist()
    stopCrack(true)
    searchOpen.value = false
    commandQuery.value = ''
    subOpen.value = false
    railOpen.value = false
    darkroom.railOpen = false
    cancelThemePreview()
  }
}

/* ---------- 全局搜索：真实数据源（文档 / 画板 / 设备 / 指令） ---------- */
const searchOpen = ref(false)
const searchActiveIdx = ref(0)
const { docs: searchDocs, devices: searchDevices, archiveConversations: searchArchiveConvs, archiveFiles: searchArchiveFiles, chatConversations: searchChatConvs, httpApis: searchHttpApis, loadDocs } = useSearchData()
let docsDebounce = 0
function scheduleDocsLoad(force = false) {
  clearTimeout(docsDebounce)
  docsDebounce = setTimeout(() => { loadDocs(force) }, 180)
}
const searchQuery = computed(() => commandQuery.value.trim())

const allBoards = computed(() => {
  const out = []
  for (const d of searchDocs.value) {
    const boards = extractBoardsFromContent(d.content)
    for (const b of boards) {
      out.push({
        id: `${d.id}:${b.index}`,
        docId: d.id,
        docTitle: d.title,
        boardIndex: b.index,
        title: b.title,
        subtitle: `文档：${d.title} · 画板 ${b.index + 1}`,
        text: `${b.text} ${d.title}`,
      })
    }
  }
  return out
})

const searchCommands = computed(() => {
  const list = []
  for (const m of railItems.value) {
    list.push({
      id: 'nav:' + m.path,
      title: `打开 ${m.label}`,
      subtitle: m.path,
      keywords: [m.label, m.short || '', m.path, '跳转 前往 打开 页面'],
      common: true,
      run: (ev) => go(m.path, ev),
    })
    for (const c of m.children || []) {
      list.push({
        id: 'nav:' + c.path,
        title: `打开 ${m.label} · ${c.label}`,
        subtitle: c.path,
        keywords: [m.label, c.label, c.short || '', c.path, '跳转 前往 打开 页面'],
        run: (ev) => go(c.path, ev),
      })
    }
  }
  list.push({
    id: 'cmd:theme',
    title: '切换主题 / 打开主题矩阵',
    subtitle: '暗房 · 朴素 · 晶白 · 极光 · 琥珀 · 海洋 · 森林 · 暮色 · 赛博',
    keywords: ['主题', '皮肤', '换肤', 'theme', '主题矩阵', '切换', '外观', '打开主题', '切换主题', '换主题'],
    quick: true,
    run: () => { ensurePanelVisible('sat'); toggleMenu('theme') },
  })
  list.push({
    id: 'cmd:focus',
    title: darkroom.focusMode ? '退出专注模式' : '开启专注模式',
    subtitle: '全屏沉浸 · Esc 退出',
    keywords: ['专注', '专注模式', '全屏', 'focus', '沉浸', '打开专注', '开启专注', '退出专注'],
    quick: true,
    run: () => toggleFocus(),
  })
  list.push({
    id: 'cmd:settings',
    title: '打开特效与性能设置',
    subtitle: '六类特效开关 · 性能档位 · 悬浮窗自动隐藏',
    keywords: ['设置', '特效', '性能', 'fx', 'perf', '开关', '打开设置', '特效设置', '性能设置', '打开特效'],
    quick: true,
    run: () => { ensurePanelVisible('sat'); toggleMenu('settings') },
  })
  list.push({
    id: 'cmd:next-theme',
    title: '切换到下一套主题',
    subtitle: `循环 ${THEMES.length} 套主题`,
    keywords: ['下一套主题', '轮换主题', '换主题', '主题', '切换下一套'],
    run: () => {
      const i = THEMES.findIndex((t) => t.k === darkroom.themeKey)
      applyTheme(THEMES[(i + 1) % THEMES.length].k, true, true)
    },
  })
  list.push({
    id: 'cmd:float',
    title: darkroom.floatAutoHide ? '关闭悬浮窗自动隐藏' : '开启悬浮窗自动隐藏',
    subtitle: '顶部胶囊 / 底部遥测 / 右上角坞',
    keywords: ['悬浮窗', '自动隐藏', '滑出', '悬浮', '打开自动隐藏', '关闭自动隐藏'],
    run: () => toggleFloatAutoHide(),
  })
  return list
})

const searchGroups = computed(() => {
  const docs = searchDocs.value.map((d) => ({
    id: d.id,
    title: d.title,
    subtitle: 'Markdown 文档',
  }))
  return buildSearchResults({
    query: searchQuery.value,
    docs,
    boards: allBoards.value,
    devices: searchDevices.value,
    commands: searchCommands.value,
    archiveConversations: searchArchiveConvs.value,
    archiveFiles: searchArchiveFiles.value,
    chatConversations: searchChatConvs.value,
    httpApis: searchHttpApis.value,
  })
})

const searchView = computed(() => {
  let idx = 0
  const groups = searchGroups.value.map((g) => ({
    ...g,
    items: g.items.map((it) => ({ ...it, _i: idx++ })),
  }))
  const flat = []
  for (const g of groups) for (const it of g.items) flat.push(it)
  return { groups, flat }
})

function highlight(text) { return highlightSegments(text, commandQuery.value) }
function searchIcon(it) {
  if (it.kind === 'doc') return '▤'
  if (it.kind === 'board') return '▦'
  if (it.kind === 'device') return '▣'
  if (it.kind === 'archive') return '✉'
  if (it.kind === 'archiveFile') return '▣'
  if (it.kind === 'chat') return '✦'
  if (it.kind === 'httpApi') return '⇄'
  return '⌘'
}
function searchKindLabel(kind) {
  return { doc: '文档', board: '画板', device: '设备', command: '指令', archive: '消息会话', archiveFile: '留存文件', chat: 'AI 对话', httpApi: 'HTTP 接口' }[kind] || ''
}
function onSearchFocus() {
  unshipPanel('cmd')
  // 搜索下拉与主题 / 设置 / 用户菜单互斥
  if (themeMenuOpen.value) closeThemeMenu()
  if (settingsOpen.value) closeSettingsMenu()
  if (userMenuOpen.value) closeUserMenu()
  searchOpen.value = true
  searchActiveIdx.value = 0
  scheduleDocsLoad(true)
  scheduleHintPosition()
}
function onSearchInput() {
  searchOpen.value = true
  searchActiveIdx.value = 0
  scheduleDocsLoad()
}
function closeSearch() {
  searchOpen.value = false
  commandQuery.value = ''
  searchActiveIdx.value = 0
}
function moveSearch(delta) {
  const len = searchView.value.flat.length
  if (!len) return
  searchActiveIdx.value = (searchActiveIdx.value + delta + len) % len
}
function runActiveSearch() {
  const flat = searchView.value.flat
  const item = flat[searchActiveIdx.value] || flat[0]
  if (item) runSearchItem(item)
}
function runSearchItem(item, ev) {
  if (!item) return
  const kind = item.kind
  if (kind === 'doc') {
    closeSearch()
    goDoc(item.id)
    return
  }
  if (kind === 'board') {
    closeSearch()
    router.push({ path: '/markdown-tool', query: { file: String(item.docId), board: String(item.boardIndex) } })
    return
  }
  if (kind === 'device') {
    closeSearch()
    go('/cast', ev)
    return
  }
  if (kind === 'archive') {
    closeSearch()
    router.push({ path: '/message-archive', query: { conv: String(item.refId ?? item.conversationId ?? ''), hl: 'archive' } })
    return
  }
  if (kind === 'archiveFile') {
    closeSearch()
    router.push({ path: '/message-archive', query: { conv: String(item.conversationId ?? ''), file: String(item.refId ?? ''), hl: 'file' } })
    return
  }
  if (kind === 'chat') {
    closeSearch()
    router.push({ path: '/chat', query: { conv: String(item.refId ?? ''), hl: 'chat' } })
    return
  }
  if (kind === 'httpApi') {
    closeSearch()
    router.push({ path: '/http-tool', query: { api: String(item.refId ?? ''), hl: 'api' } })
    return
  }
  // 指令：兼容历史数据无 kind 但带 run 闭包的快捷项
  if (kind === 'command' || typeof item.run === 'function') {
    closeSearch()
    item.run?.(ev)
    return
  }
}
function goDoc(id) {
  router.push({ path: '/markdown-tool', query: { file: String(id) } })
}

/* ---------- 星链整体拖拽（按钮区区分点击与拖拽，>阈值才拖） ---------- */
let railDrag = null
let suppressNavClick = false
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)) }

function onRailPointerDown(e) {
  if (isPlain.value || e.button !== 0) return
  if (typeof window !== 'undefined' && window.innerWidth <= 900) return
  const t = e.target
  if (t && t.closest && t.closest('.star-grip, .rail-sub, .sub-item, .plain-head, .plain-search, .plain-tools, .plain-tree, .panel-grip')) return
  if (!railEl.value) return
  clearThemeHoverTimers()
  railDrag = { sx: e.clientX, sy: e.clientY, moved: false, el: railEl.value }
}
function onRailClickCapture(e) {
  if (suppressNavClick) {
    e.preventDefault()
    e.stopPropagation()
    suppressNavClick = false
    return
  }
  if (isPlain.value) return
  const btn = e.target?.closest?.('.spine-btn')
  if (!btn) return
  const view = btn.getAttribute('data-view')
  const item = railItems.value.find((m) => String(m.short || '').toLowerCase() === view)
  const kids = item?.children || []
  if (!item || !kids.length) return
  const firstPath = kids[0]?.path
  if (!firstPath) return
  // 非朴素主题下点击带二级菜单的一级菜单，默认进入首个二级菜单（消息 → 消息留存）
  e.preventDefault()
  e.stopPropagation()
  // 小屏已处于默认二级菜单页时再次点击：展开二级菜单便于切换到其它子项
  if (isMobileViewport() && route.path === firstPath && railOpen.value) {
    openMobileSubMenu(item, e)
    return
  }
  go(firstPath, e)
}

/* ---------- 面板位置恢复 / 限制视口内 / resize 收敛 ---------- */
function panelEl(key) {
  if (key === 'rail') return railEl.value
  if (key === 'cmd') return cmdEl.value
  if (key === 'sat') return satEl.value
  if (key === 'tm') return tmEl.value
  return null
}
function clearInlinePos(el) {
  if (!el) return
  el.style.position = ''
  el.style.left = ''
  el.style.top = ''
  el.style.right = ''
  el.style.bottom = ''
  el.style.transform = ''
}
function applyRailPosition() {
  const el = railEl.value
  if (!el) return
  el.classList.remove('rail-floating')
  clearInlinePos(el)
  el.style.height = ''
  railFloating.value = false
  if (isPlain.value || darkroom.focusMode) return
  if (typeof window === 'undefined' || window.innerWidth <= 900) return
  const pos = darkroom.panelPositions.rail
  if (!pos || !Number.isFinite(Number(pos.x)) || !Number.isFinite(Number(pos.y))) return
  const h = Math.min(580, window.innerHeight)
  const left = clamp(Number(pos.x), 0, Math.max(0, window.innerWidth - 60))
  const top = clamp(Number(pos.y), 0, Math.max(0, window.innerHeight - h))
  el.classList.add('rail-floating')
  el.style.left = left + 'px'
  el.style.top = top + 'px'
  el.style.height = h + 'px'
  railFloating.value = true
}
function applyPanelPositions() {
  if (typeof window === 'undefined') return
  applyRailPosition()
  for (const key of ['cmd', 'sat', 'tm']) {
    const el = panelEl(key)
    if (!el) continue
    clearInlinePos(el)
    if (window.innerWidth <= 900) continue
    const pos = darkroom.panelPositions[key]
    if (!pos || !Number.isFinite(Number(pos.x)) || !Number.isFinite(Number(pos.y))) continue
    const r = el.getBoundingClientRect()
    const w = r.width || 220
    const h = r.height || 40
    const x = clamp(Number(pos.x), 0, Math.max(0, window.innerWidth - Math.min(w, window.innerWidth)))
    const y = clamp(Number(pos.y), 0, Math.max(0, window.innerHeight - Math.min(h, window.innerHeight)))
    el.style.position = 'fixed'
    el.style.left = x + 'px'
    el.style.top = y + 'px'
    el.style.right = 'auto'
    el.style.bottom = 'auto'
    el.style.transform = 'none'
  }
  updateShownRects()
}

/* ---------- 浮窗拖拽（避开内部输入框/按钮，带阈值） ---------- */
let dragState = null
let rootDrag = null
function startDrag(e, key) {
  if (isPlain.value || e.button !== 0) return
  if (key === 'rail' && window.innerWidth <= 900) return
  const el = panelEl(key)
  if (!el) return
  clearThemeHoverTimers()
  e.preventDefault()
  const r = el.getBoundingClientRect()
  el.style.position = 'fixed'
  el.style.left = r.left + 'px'
  el.style.top = r.top + 'px'
  el.style.right = 'auto'
  el.style.bottom = 'auto'
  el.style.transform = 'none'
  if (key === 'rail') {
    const h = Math.min(580, window.innerHeight)
    const stage = el.querySelector('.star-stage')
    const sr = stage ? stage.getBoundingClientRect() : null
    if (sr) {
      const offsetY = h / 2 + 20 - 255
      const top = clamp(sr.top - offsetY, 0, Math.max(0, window.innerHeight - h))
      el.style.height = h + 'px'
      el.style.top = top + 'px'
      el.classList.add('rail-floating')
      railFloating.value = true
    }
  }
  dragState = { key, el, sx: e.clientX, sy: e.clientY, ox: parseFloat(el.style.left) || r.left, oy: parseFloat(el.style.top) || r.top, w: r.width, h: r.height, moved: false }
  if (slipped[key]) { slipped[key] = false; slippingOut[key] = false; returning[key] = false }
}
function onPanelRootDown(e, key) {
  if (isPlain.value || e.button !== 0) return
  if (typeof window !== 'undefined' && window.innerWidth <= 900 && key !== 'cmd') return
  const t = e.target
  if (t && t.closest && t.closest('input, textarea, select, button, a, [data-no-drag], .panel-grip')) return
  const el = panelEl(key)
  if (!el) return
  clearThemeHoverTimers()
  const r = el.getBoundingClientRect()
  rootDrag = { key, el, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width, h: r.height, moved: false }
  if (slipped[key]) { slipped[key] = false; slippingOut[key] = false; returning[key] = false }
}

/* ---------- 三浮窗自动隐藏 / 滑出（默认开启，首页 HOME 固定展示） ---------- */
const slipped = reactive({ cmd: false, tm: false, sat: false })
/** 退散中 / 虚影召回中（由 Vue 响应式类绑定驱动，避免与 :class 补丁互相覆盖导致动画类丢失） */
const slippingOut = reactive({ cmd: false, tm: false, sat: false })
const returning = reactive({ cmd: false, tm: false, sat: false })
const shownRects = reactive({ cmd: null, tm: null, sat: null })
/* 朴素主题同样参与悬浮窗自动隐藏（仅主题坞 sat 可滑出/召回，与其它主题一致） */
const floatAutoActive = computed(() => darkroom.floatAutoHide && route.path !== '/' && !darkroom.focusMode && window.innerWidth > 900)
const floatAutoKeys = () => (isPlain.value ? ['sat'] : ['cmd', 'sat', 'tm'])
/* 隐藏消散的光粒子层状态（按浮窗分组；含落点脉冲光环与最近侧边栏方向） */
const slipFx = reactive({ seq: 0, groups: [] })
const slipFxTimers = new Set()
function clearSlipFx() {
  stopSlipCanvasLoop()
  for (const id of slipFxTimers) clearTimeout(id)
  slipFxTimers.clear()
  slipFx.groups = []
  slipFx.seq = 0
}
function rectSnapshot(r) {
  if (!r) return null
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
}
/* 消散/聚合期间锁定原悬浮窗区域：半透明遮罩 + 禁用光标 + 禁用类名（1s） */
const slipLocks = reactive({ cmd: null, tm: null, sat: null })
const slipLockViews = computed(() => {
  const out = []
  for (const key of ['cmd', 'sat', 'tm']) {
    const lk = slipLocks[key]
    if (!lk) continue
    out.push({
      key,
      seq: lk.seq,
      style: { left: lk.left + 'px', top: lk.top + 'px', width: lk.width + 'px', height: lk.height + 'px' },
    })
  }
  return out
})
const slipKeyTimers = { cmd: new Set(), tm: new Set(), sat: new Set() }
function clearSlipKeyTimers(key) {
  const set = slipKeyTimers[key]
  if (!set) return
  for (const id of set) clearTimeout(id)
  set.clear()
}
function slipKeyTimer(key, fn, ms) {
  const set = slipKeyTimers[key]
  const id = setTimeout(() => {
    set && set.delete(id)
    try { fn() } catch (_) {}
  }, ms)
  set && set.add(id)
  return id
}
function setSlipLock(key, rect) {
  if (!rect) { slipLocks[key] = null; return }
  const snap = rectSnapshot(rect)
  slipLocks[key] = { seq: (slipLocks[key]?.seq || 0) + 1, ...snap }
}
/** 当前可见的“行程侧边栏”候选（左：星链 .spine / 朴素 #app-sidebar；右：预留右栏） */
function domSidebars() {
  const out = []
  if (typeof document === 'undefined') return out
  const spine = document.querySelector('[data-darkroom-rail]')
  if (spine && !isPlain.value) {
    const r = spine.getBoundingClientRect()
    if (r.width > 1 && r.height > 1) out.push({ id: 'spine', side: 'left', rect: r })
  }
  const appSide = document.getElementById('app-sidebar')
  if (appSide) {
    const r = appSide.getBoundingClientRect()
    if (r.width > 1 && r.height > 1) out.push({ id: 'app-sidebar', side: 'left', rect: r })
  }
  const rightNodes = document.querySelectorAll('[data-sidebar-right], .dr-right-rail')
  for (const el of rightNodes) {
    const r = el.getBoundingClientRect()
    if (r.width > 1 && r.height > 1) out.push({ id: el.getAttribute('data-sidebar-right') || 'right-rail', side: 'right', rect: r })
  }
  return out
}
function floatParams() {
  const p = darkroom.fxParams && darkroom.fxParams.float
  return p && typeof p === 'object' ? p : { dissolve: 0.8, gather: 0.8, particles: 144, size: 2.5, style: 'stardust' }
}
/** 悬浮窗消散 / 聚合时长（毫秒，来自特效参数） */
function floatOutMs() {
  return Math.max(300, Math.min(4000, Math.round((Number(floatParams().dissolve) || 0.8) * 1000)))
}
function floatInMs() {
  return Math.max(300, Math.min(4000, Math.round((Number(floatParams().gather) || 0.8) * 1000)))
}
/** 按悬浮窗解析聚合消散样式：默认三窗各用专属样式，设置面板全局样式被显式修改时统一覆写 */
function floatStyleFor(key) {
  let overridden = false
  try { overridden = localStorage.getItem(STORAGE_KEYS.floatStyleOverride) === '1' } catch (_) {}
  const global = floatParams().style
  if (overridden && global && FLOAT_STYLE_IDS.includes(global)) return global
  return FLOAT_PANEL_STYLES[key] || 'stardust'
}
function slipParticleCount() {
  const base = Math.max(100, Math.min(2000, Math.round(Number(floatParams().particles) || FLOAT_SLIP_PARTICLES)))
  // 性能护栏：默认 144 不受影响；同时最多 3 个悬浮窗，按档位限定单窗与总粒子预算，避免高滑块值时首帧生成/绘制卡死
  const eco = darkroom.perfLevel === 'eco'
  const perGroupCap = eco ? 48 : darkroom.perfLevel === 'balanced' ? 180 : 260
  const totalBudget = eco ? 120 : darkroom.perfLevel === 'balanced' ? 540 : 780
  const active = slipFx.groups.reduce((s, g) => s + g.particles.length, 0)
  let n = Math.min(base, perGroupCap, Math.max(48, totalBudget - active))
  if (eco) n = Math.round(n * 0.5)
  return Math.max(32, n)
}
/** 传入 buildSlipParticles 的参数（样式 / 大小 / 时长） */
function slipBuildOptions(durationMs) {
  const p = floatParams()
  const style = p.style || 'stardust'
  return {
    style: p.style || 'stardust',
    size: Number(p.size) || 2.5,
    durationMs: durationMs || floatOutMs(),
  }
}
function pushSlipGroup({ key, mode = 'out', particles, side = '', pulse = null, ttl = floatOutMs() + 60, rect = null, style = '' }) {
  slipFx.seq += 1
  const id = slipFx.seq
  const group = {
    id,
    key,
    mode,
    side,
    start: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    particles,
    rect: rect
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: rect.left + rect.width, bottom: rect.top + rect.height }
      : null,
    style: style || '',
    pulse: pulse ? { x: pulse.x, y: pulse.y } : null,
    pulseStyle: pulse
      ? {
          left: `${Math.round(pulse.x)}px`,
          top: `${Math.round(pulse.y)}px`,
          '--pulse-delay': `${FLOAT_PULSE_DELAY_MS}ms`,
          '--pulse-ms': `${FLOAT_PULSE_MS}ms`,
        }
      : null,
  }
  slipFx.groups = [...slipFx.groups.filter((g) => !(g.key === key && g.mode === mode)), group]
  const timer = setTimeout(() => {
    slipFxTimers.delete(timer)
    slipFx.groups = slipFx.groups.filter((g) => g.id !== id)
    if (!slipFx.groups.length) stopSlipCanvasLoop()
  }, ttl)
  slipFxTimers.add(timer)
  startSlipCanvasLoop()
  return id
}

/* ---------- 单 Canvas 批量绘制贴形光粒子（消除数百 DOM 合成层，主线程 0 布局回流） ---------- */
const slipCanvasEl = ref(null)
let slipRaf = 0
let slipSprites = null
let slipSpriteColors = []
let slipSpriteTheme = ''
const SLIP_FALLBACK_TONES = ['#00f0d4', '#7dd3fc', '#a5b4fc', '#f6d38b']
function hexToRgb(hex) {
  const s = String(hex || '').trim()
  const m = s.match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)
  if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
  const r = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (r) return [Number(r[1]), Number(r[2]), Number(r[3])]
  return null
}
function mixSlipColor(a, b, ratio) {
  const c1 = hexToRgb(a)
  const c2 = hexToRgb(b)
  if (!c1 || !c2) return b
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * ratio)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * ratio)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * ratio)})`
}
function rgbaSlipColor(col, alpha) {
  const c = hexToRgb(col)
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})` : `rgba(0, 240, 212, ${alpha})`
}
function ensureSlipSprites() {
  const theme = typeof document !== 'undefined' ? document.documentElement.dataset.theme || '' : ''
  let sig = '#00f0d4'
  let amber = '#f6d38b'
  if (typeof document !== 'undefined') {
    const cs = getComputedStyle(document.documentElement)
    sig = cs.getPropertyValue('--signal').trim() || sig
    amber = cs.getPropertyValue('--amber').trim() || amber
  }
  const cacheKey = `${theme}|${sig}|${amber}`
  if (slipSprites && slipSpriteTheme === cacheKey) return slipSprites
  const colors = [sig, mixSlipColor(sig, SLIP_FALLBACK_TONES[1], 0.45), mixSlipColor(sig, SLIP_FALLBACK_TONES[2], 0.38), amber]
  slipSprites = colors.map((col) => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    const x = c.getContext('2d')
    const g = x.createRadialGradient(10, 10, 0, 10, 10, 10)
    g.addColorStop(0, 'rgba(255, 255, 255, .95)')
    g.addColorStop(0.28, col)
    g.addColorStop(0.58, rgbaSlipColor(col, 0.34))
    g.addColorStop(1, rgbaSlipColor(col, 0))
    x.fillStyle = g
    x.fillRect(0, 0, 20, 20)
    return c
  })
  slipSpriteTheme = cacheKey
  slipSpriteColors = colors.map((c) => hexToRgb(c) || [0, 240, 212])
  return slipSprites
}
function slipBezier(t, p1, p2) {
  const u = 1 - t
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t
}
function slipEase(x) {
  let t = x
  for (let i = 0; i < 5; i++) {
    const e = slipBezier(t, 0.34, 0.24) - x
    const d = 3 * (1 - t) * (1 - t) * 0.34 + 6 * (1 - t) * t * (0.24 - 0.34) + 3 * t * t * (1 - 0.24)
    if (Math.abs(d) < 1e-5) break
    t = Math.min(1, Math.max(0, t - e / d))
  }
  return slipBezier(t, 0.02, 1)
}
function slipClamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
function slipQuadPoint(p, u, reverse) {
  const inv = 1 - u
  const sx = reverse ? p.ex : p.x
  const sy = reverse ? p.ey : p.y
  const ex = reverse ? p.x : p.ex
  const ey = reverse ? p.y : p.ey
  return {
    x: inv * inv * sx + 2 * inv * u * p.cx + u * u * ex,
    y: inv * inv * sy + 2 * inv * u * p.cy + u * u * ey,
    sx, sy, ex, ey,
  }
}
function slipToneColor(tone) {
  return slipSpriteColors[tone] || [0, 240, 212]
}
function slipStyleOf(g) {
  if (g.style && FLOAT_STYLE_IDS.includes(g.style)) return g.style
  const parts = g.particles
  if (parts && parts.length && parts[0].style && FLOAT_STYLE_IDS.includes(parts[0].style)) return parts[0].style
  return 'stardust'
}
function slipGroupTotal(parts) {
  let total = 1
  for (let i = 0; i < parts.length; i++) {
    const end = (parts[i].delay || 0) + (parts[i].duration || 1)
    if (end > total) total = end
  }
  return total
}
function slipGroupExit(parts, sample = 32) {
  let tx = 0
  let ty = 0
  let n = 0
  for (let i = 0; i < parts.length && i < sample; i++) {
    tx += parts[i].ex
    ty += parts[i].ey
    n += 1
  }
  return n ? { x: tx / n, y: ty / n } : { x: 0, y: 0 }
}
function slipRectOf(g, parts) {
  if (g.rect) return g.rect
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of parts) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  if (!Number.isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) return null
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY, right: maxX, bottom: maxY }
}
function slipParticleFade(t) {
  let alpha = 1
  let scale = 1
  if (t < 0.1) {
    alpha *= t / 0.1
    scale = 0.72 + 0.44 * (t / 0.1)
  } else if (t < 0.3) {
    scale = 1.16 - 0.14 * ((t - 0.1) / 0.2)
  } else if (t < 0.8) {
    scale = 1.02 - 0.08 * ((t - 0.3) / 0.5)
  } else {
    alpha *= Math.max(0, (1 - t) / 0.2) * 0.88
    scale = 0.94 - 0.74 * ((t - 0.8) / 0.2)
  }
  return { alpha, scale }
}

/* ---------- 样式专属面板级覆盖层（雾化 / 数据碎片 / 像素扫描 / 空间折叠 / 光束 / 全息） ---------- */
function slipRgb(col, alpha) {
  return `rgba(${col[0]},${col[1]},${col[2]},${alpha})`
}
/** 短拖尾用纯色近似渐变（视觉一致，省去每粒子 createLinearGradient 分配） */
function slipTrailStroke(ctx, x1, y1, x2, y2, col, alpha, width) {
  ctx.globalAlpha = slipClamp01(alpha)
  ctx.lineWidth = width
  if (Math.hypot(x2 - x1, y2 - y1) < 26) {
    ctx.strokeStyle = slipRgb(col, 0.32)
  } else {
    const g = ctx.createLinearGradient(x1, y1, x2, y2)
    g.addColorStop(0, slipRgb(col, 0))
    g.addColorStop(1, slipRgb(col, 0.6))
    ctx.strokeStyle = g
  }
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}
function slipRing(ctx, x, y, r, alpha, col, width) {
  if (alpha <= 0.01 || r <= 0.5) return
  ctx.save()
  ctx.globalAlpha = slipClamp01(alpha)
  ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`
  ctx.lineWidth = width || 1.2
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}
/** 侧边栏吸附点的环形气流波纹 + 短暂辉光：k 0→1（消散向内收缩吸入 / 聚合向外释放） */
function slipExitPulse(ctx, exit, k, col, acc, reverse) {
  const kk = slipClamp01(k)
  if (kk <= 0.001 || kk >= 0.999) return
  const fade = Math.sin(kk * Math.PI)
  ctx.save()
  for (let i = 0; i < 3; i++) {
    const local = slipClamp01(kk * 1.25 - i * 0.16)
    if (local <= 0.01) continue
    const r = reverse ? 6 + local * 34 : 40 - local * 32
    slipRing(ctx, exit.x, exit.y, r, fade * (0.55 - i * 0.12), i % 2 ? acc : col, 1.3)
  }
  const glow = ctx.createRadialGradient(exit.x, exit.y, 0, exit.x, exit.y, 28)
  glow.addColorStop(0, `rgba(255,255,255,${(0.5 * fade).toFixed(3)})`)
  glow.addColorStop(0.4, slipRgb(col, (0.36 * fade).toFixed(3)))
  glow.addColorStop(1, slipRgb(col, 0))
  ctx.globalAlpha = 1
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(exit.x, exit.y, 28, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
/** 多层能量核心：径向光晕 + 两圈旋转光环 + 环绕粒子 + 内层强光 + 中心白点 */
function slipEnergyCore(ctx, x, y, radius, alpha, col, acc, elapsed, spin) {
  if (alpha <= 0.02 || radius <= 0.5) return
  const r = Math.max(2, radius)
  ctx.save()
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4)
  halo.addColorStop(0, slipRgb(col, (0.55 * alpha).toFixed(3)))
  halo.addColorStop(0.45, slipRgb(col, (0.2 * alpha).toFixed(3)))
  halo.addColorStop(1, slipRgb(col, 0))
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(x, y, r * 2.4, 0, Math.PI * 2)
  ctx.fill()
  for (let i = 0; i < 2; i++) {
    const rr = r * (1.15 + i * 0.45)
    const rot = (elapsed * 0.004 + i * 0.9) * (spin || 1)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.scale(1, 0.45 + i * 0.12)
    ctx.globalAlpha = slipClamp01(alpha * (0.75 - i * 0.2))
    ctx.strokeStyle = i ? `rgb(${acc[0]},${acc[1]},${acc[2]})` : `rgb(${col[0]},${col[1]},${col[2]})`
    ctx.lineWidth = Math.max(1, r * 0.09)
    ctx.beginPath()
    ctx.arc(0, 0, rr, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.fillStyle = `rgb(${acc[0]},${acc[1]},${acc[2]})`
  for (let i = 0; i < 6; i++) {
    const a = elapsed * 0.006 * (i % 2 ? -1 : 1) + i * 1.05
    const rr = r * (1.05 + (i % 3) * 0.28)
    ctx.globalAlpha = slipClamp01(alpha * 0.8)
    ctx.beginPath()
    ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.55, Math.max(1, r * 0.1), 0, Math.PI * 2)
    ctx.fill()
  }
  const inner = ctx.createRadialGradient(x, y, 0, x, y, r)
  inner.addColorStop(0, `rgba(255,255,255,${(0.95 * alpha).toFixed(3)})`)
  inner.addColorStop(0.32, slipRgb(col, (0.8 * alpha).toFixed(3)))
  inner.addColorStop(1, slipRgb(col, 0))
  ctx.globalAlpha = 1
  ctx.fillStyle = inner
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = `rgba(255,255,255,${(0.9 * alpha).toFixed(3)})`
  ctx.beginPath()
  ctx.arc(x, y, Math.max(1, r * 0.22), 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
/** 面板残影：半透明实体 + 主题描边 + 可选高光流动虚线边 */
function slipPanelGhost(ctx, rect, alpha, col, acc, opts = {}) {
  if (alpha <= 0.02 || !rect) return
  ctx.save()
  ctx.globalAlpha = slipClamp01(alpha)
  ctx.fillStyle = slipRgb(col, 0.42)
  ctx.fillRect(rect.left, rect.top, rect.width, rect.height)
  ctx.globalAlpha = slipClamp01(alpha * 1.5)
  ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`
  ctx.lineWidth = 1.1
  ctx.strokeRect(rect.left + 0.5, rect.top + 0.5, Math.max(1, rect.width - 1), Math.max(1, rect.height - 1))
  if (opts.highlight) {
    ctx.globalAlpha = slipClamp01(alpha * 1.25)
    ctx.strokeStyle = `rgb(${acc[0]},${acc[1]},${acc[2]})`
    ctx.lineWidth = 1.6
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -(opts.offset || 0)
    ctx.strokeRect(rect.left + 2.5, rect.top + 2.5, Math.max(1, rect.width - 5), Math.max(1, rect.height - 5))
    ctx.setLineDash([])
  }
  ctx.restore()
}
/** 面板内部骨架（标题条 / 文本行 / 按钮 / 输入框 / 状态点），供数据碎片与全息样式示意面板内容 */
function slipSkeletonRows(rect, key) {
  const rows = []
  const padX = Math.max(6, rect.width * 0.07)
  const innerW = Math.max(4, rect.width - padX * 2)
  if (key === 'cmd') {
    rows.push({ kind: 'title', x: rect.left + padX, y: rect.top + rect.height * 0.3, w: innerW * 0.5, h: Math.max(2, rect.height * 0.16) })
    rows.push({ kind: 'input', x: rect.left + padX, y: rect.top + rect.height * 0.6, w: innerW * 0.86, h: Math.max(2, rect.height * 0.2) })
    rows.push({ kind: 'dot', x: rect.right - padX - 8, y: rect.top + rect.height * 0.5, w: 6, h: 6 })
  } else if (key === 'tm') {
    rows.push({ kind: 'title', x: rect.left + padX, y: rect.top + rect.height * 0.18, w: innerW * 0.44, h: Math.max(2, rect.height * 0.12) })
    for (let i = 0; i < 2; i++) rows.push({ kind: 'line', x: rect.left + padX, y: rect.top + rect.height * (0.42 + i * 0.22), w: innerW * (0.9 - i * 0.18), h: Math.max(1.6, rect.height * 0.08) })
  } else {
    for (let i = 0; i < 3; i++) {
      rows.push({ kind: i === 0 ? 'title' : 'line', x: rect.left + padX, y: rect.top + rect.height * (0.22 + i * 0.24), w: innerW * (i === 1 ? 0.58 : 0.86), h: Math.max(2, rect.height * 0.1) })
    }
    rows.push({ kind: 'button', x: rect.left + padX, y: rect.top + rect.height * 0.8, w: innerW * 0.34, h: Math.max(3, rect.height * 0.14) })
  }
  return rows
}

/* 1) 烟雾吸入：面板雾化 → 烟雾翻滚 → 气流牵引 → 吸入消失（反向：侧边栏释放星尘 → 鼠标旋转雾团 → 凝实成面板） */
function slipDrawSmokeOverlay(ctx, g, rect, progress, elapsed, reverse, exit, pointer) {
  const col = slipToneColor(0)
  const acc = slipToneColor(1)
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const breathe = 0.85 + 0.15 * Math.sin(elapsed * 0.006)
  // 第一阶段：面板边缘柔和主题色光晕 + 面板残影渐隐（反向由雾中凝实）
  const ghostA = reverse ? slipClamp01((progress - 0.55) / 0.4) * 0.85 : slipClamp01(1 - progress / 0.42) * 0.85
  const haloA = reverse ? slipClamp01((progress - 0.45) / 0.45) : slipClamp01(1 - progress / 0.5)
  ctx.save()
  if (haloA > 0.02) {
    const grow = 1 + progress * 0.16
    const r = Math.max(rect.width, rect.height) * 0.72 * grow
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    grad.addColorStop(0, slipRgb(col, (0.2 * haloA * breathe).toFixed(3)))
    grad.addColorStop(0.5, slipRgb(col, (0.1 * haloA * breathe).toFixed(3)))
    grad.addColorStop(1, slipRgb(col, 0))
    ctx.globalAlpha = 1
    ctx.fillStyle = grad
    ctx.fillRect(rect.left - rect.width * 0.3, rect.top - rect.height * 0.3, rect.width * 1.6, rect.height * 1.6)
  }
  if (ghostA > 0.02) {
    ctx.globalAlpha = slipClamp01(ghostA * 0.55)
    ctx.fillStyle = slipRgb(col, 0.36)
    ctx.fillRect(rect.left, rect.top, rect.width, rect.height)
    ctx.globalAlpha = slipClamp01(ghostA)
    ctx.strokeStyle = slipRgb(col, 0.8)
    ctx.lineWidth = 1.2
    ctx.strokeRect(rect.left + 0.5, rect.top + 0.5, Math.max(1, rect.width - 1), Math.max(1, rect.height - 1))
  }
  // 聚合：鼠标位置先形成旋转雾团，面板再由虚到实
  if (reverse && pointer && pointer.has) {
    const cloud = Math.sin(slipClamp01(progress / 0.62) * Math.PI)
    if (cloud > 0.02) {
      const cr = 34 + 24 * cloud
      const cg = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, cr)
      cg.addColorStop(0, slipRgb(col, (0.26 * cloud).toFixed(3)))
      cg.addColorStop(0.55, slipRgb(acc, (0.12 * cloud).toFixed(3)))
      cg.addColorStop(1, slipRgb(col, 0))
      ctx.globalAlpha = 1
      ctx.fillStyle = cg
      ctx.beginPath()
      ctx.arc(pointer.x, pointer.y, cr, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
  slipExitPulse(ctx, exit, reverse ? progress / 0.32 : (progress - 0.45) / 0.55, col, acc, reverse)
}

/* 2) 数据碎片：碎片分离 → 漂浮旋转 → 路径飞行（文字溶解为字符、边框化为流光） → 数据回收（反向由字符/光点沿路径归位拼合） */
function slipDrawDataOverlay(ctx, g, rect, progress, elapsed, reverse, exit) {
  const col = slipToneColor(0)
  const acc = slipToneColor(2)
  ctx.save()
  // 面板残影 + 主题色描边与数据辉光
  const ghostA = reverse ? slipClamp01((progress - 0.5) / 0.45) * 0.8 : slipClamp01(1 - progress / 0.34) * 0.8
  if (ghostA > 0.02) {
    ctx.globalAlpha = slipClamp01(ghostA * 0.5)
    ctx.fillStyle = slipRgb(col, 0.32)
    ctx.fillRect(rect.left, rect.top, rect.width, rect.height)
    ctx.globalAlpha = slipClamp01(ghostA)
    ctx.strokeStyle = slipRgb(col, 0.85)
    ctx.lineWidth = 1.1
    ctx.strokeRect(rect.left + 0.5, rect.top + 0.5, Math.max(1, rect.width - 1), Math.max(1, rect.height - 1))
    ctx.globalAlpha = slipClamp01(ghostA * 0.5)
    ctx.strokeStyle = slipRgb(acc, 0.6)
    ctx.lineWidth = 4
    ctx.strokeRect(rect.left - 2, rect.top - 2, rect.width + 4, rect.height + 4)
  }
  // 碎片骨架行：标题 / 正文 / 按钮 / 输入框 / 状态点，拆解时虚线流动溶解，聚合时按原始坐标逐段长回
  const rows = slipSkeletonRows(rect, g.key)
  const rowA = reverse ? slipClamp01((progress - 0.35) / 0.4) : slipClamp01(1 - progress / 0.5)
  if (rowA > 0.02) {
    ctx.globalAlpha = slipClamp01(rowA * 0.8)
    ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`
    ctx.fillStyle = slipRgb(col, 0.4)
    ctx.lineWidth = 1
    const grow = reverse ? slipClamp01((progress - 0.4) / 0.45) : 1
    for (const r of rows) {
      const w = r.w * grow
      if (r.kind === 'dot') {
        ctx.beginPath()
        ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2)
        ctx.fill()
      } else if (r.kind === 'button') {
        ctx.setLineDash([5, 5])
        ctx.lineDashOffset = -elapsed * 0.04
        ctx.strokeRect(r.x, r.y, w, r.h)
        ctx.setLineDash([])
      } else if (r.kind === 'input') {
        ctx.strokeRect(r.x, r.y, w, r.h)
        ctx.setLineDash([4, 6])
        ctx.lineDashOffset = -elapsed * 0.05
        ctx.beginPath()
        ctx.moveTo(r.x + 4, r.y + r.h / 2)
        ctx.lineTo(r.x + Math.max(4, w - 6), r.y + r.h / 2)
        ctx.stroke()
        ctx.setLineDash([])
      } else {
        ctx.setLineDash(r.kind === 'title' ? [10, 6] : [6, 8])
        ctx.lineDashOffset = -elapsed * 0.06
        ctx.lineWidth = Math.max(1.2, r.h)
        ctx.beginPath()
        ctx.moveTo(r.x, r.y + r.h / 2)
        ctx.lineTo(r.x + Math.max(2, w), r.y + r.h / 2)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.lineWidth = 1
      }
    }
  }
  // 边框流光：边框化为沿周长流动的光带
  const bandA = reverse ? slipClamp01((progress - 0.45) / 0.45) : slipClamp01(1 - progress / 0.6)
  if (bandA > 0.02) {
    const per = 2 * (rect.width + rect.height)
    const seg = Math.max(18, per * 0.14)
    const head = ((elapsed * 0.0012) % 1) * per
    ctx.globalAlpha = slipClamp01(bandA * 0.8)
    ctx.strokeStyle = slipRgb(acc, 0.75)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (let s = 0; s < 2; s++) {
      const start = (head + s * per * 0.5) % per
      let first = true
      for (let d = 0; d <= seg; d += 6) {
        const pos = (start + d) % per
        let px
        let py
        if (pos < rect.width) { px = rect.left + pos; py = rect.top }
        else if (pos < rect.width + rect.height) { px = rect.right; py = rect.top + (pos - rect.width) }
        else if (pos < rect.width * 2 + rect.height) { px = rect.right - (pos - rect.width - rect.height); py = rect.bottom }
        else { px = rect.left; py = rect.bottom - (pos - rect.width * 2 - rect.height) }
        if (first) { ctx.moveTo(px, py); first = false } else ctx.lineTo(px, py)
      }
    }
    ctx.stroke()
  }
  // 侧边栏数据接收脉冲（代码字符闪烁）
  const pk = reverse ? slipClamp01(progress / 0.32) : slipClamp01((progress - 0.72) / 0.28)
  if (pk > 0 && pk < 1) {
    const env = Math.sin(pk * Math.PI)
    slipRing(ctx, exit.x, exit.y, 8 + pk * 20, env * 0.6, col, 1.2)
    ctx.globalAlpha = env
    ctx.fillStyle = `rgb(${acc[0]},${acc[1]},${acc[2]})`
    ctx.font = '10px ui-monospace, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const chars = ['{', '}', '<', '>', '0', '1']
    for (let i = 0; i < chars.length; i++) {
      if (Math.sin(elapsed * 0.03 + i * 2.1) > 0.1) {
        ctx.fillText(chars[i], exit.x + Math.cos(i * 1.05 + elapsed * 0.004) * 16, exit.y + Math.sin(i * 1.05) * 12)
      }
    }
  }
  ctx.restore()
}

/* 3) 像素崩解：边缘像素化（扫描推进）→ 行列脱落 → 飞行拖尾 → 压缩光点（反向：光点分裂成像素块，边缘先/内部后逐块拼回） */
function slipDrawPixelOverlay(ctx, g, rect, progress, elapsed, reverse, exit) {
  const col = slipToneColor(0)
  const acc = slipToneColor(2)
  const step = Math.max(8, Math.min(16, Math.round(rect.width / 16)))
  // 扫描推进量：消散 0~0.55 由边缘向内部推进；反向 0.35~0.85 由内向外拼回
  const sp = reverse ? 1 - slipClamp01((progress - 0.35) / 0.5) : slipClamp01(progress / 0.55)
  ctx.save()
  // 未被扫描的内部仍保持完整实体（残影）
  const innerA = reverse ? slipClamp01((progress - 0.35) / 0.5) * 0.7 : slipClamp01(1 - progress / 0.5) * 0.7
  if (innerA > 0.02 && sp < 0.98) {
    const inset = Math.min(rect.width, rect.height) * 0.5 * sp
    ctx.globalAlpha = slipClamp01(innerA * 0.55)
    ctx.fillStyle = slipRgb(col, 0.3)
    ctx.fillRect(rect.left + inset, rect.top + inset, Math.max(1, rect.width - inset * 2), Math.max(1, rect.height - inset * 2))
    ctx.globalAlpha = slipClamp01(innerA)
    ctx.strokeStyle = slipRgb(acc, 0.8)
    ctx.lineWidth = 1.4
    ctx.strokeRect(rect.left + inset + 0.5, rect.top + inset + 0.5, Math.max(1, rect.width - inset * 2 - 1), Math.max(1, rect.height - inset * 2 - 1))
  }
  // 像素化边缘：扫描线经过的边缘区域按行列拆成带缝隙的方块（颜色随主题明暗变化）
  const bandW = Math.max(step * 2, Math.min(rect.width, rect.height) * 0.36)
  if (sp > 0.01 && sp < 0.99) {
    const limit = bandW * sp
    for (let y = rect.top; y < rect.bottom; y += step) {
      for (let x = rect.left; x < rect.right; x += step) {
        const edgeDist = Math.min(x - rect.left, rect.right - x, y - rect.top, rect.bottom - y)
        if (edgeDist > limit) continue
        const k = 1 - edgeDist / Math.max(1, limit)
        const jitter = Math.sin(x * 0.7 + y * 0.9 + elapsed * 0.004) * 1.2
        ctx.globalAlpha = slipClamp01((reverse ? 0.3 : 0.5) * (1 - sp * 0.55) * (0.35 + 0.65 * k))
        ctx.fillStyle = slipRgb(k > 0.55 ? acc : col, 0.8)
        ctx.fillRect(Math.round(x + 1 + jitter * 0.4), Math.round(y + 1 + jitter * 0.4), Math.max(1, step - 2.4), Math.max(1, step - 2.4))
      }
    }
    // 像素化推进扫描线
    const inset = Math.min(rect.width, rect.height) * 0.5 * sp
    if (inset > 1 && inset < Math.min(rect.width, rect.height) * 0.5 - 1) {
      ctx.globalAlpha = 0.75
      ctx.strokeStyle = 'rgba(255,255,255,.8)'
      ctx.lineWidth = 1.2
      ctx.strokeRect(rect.left + inset, rect.top + inset, Math.max(1, rect.width - inset * 2), Math.max(1, rect.height - inset * 2))
    }
  }
  ctx.restore()
  // 侧边栏入口压缩光点 + 环形扩散脉冲
  const coreK = reverse ? slipClamp01(progress / 0.18) : slipClamp01((progress - 0.8) / 0.2)
  if (coreK > 0.02) {
    const ca = reverse ? 1 - slipClamp01((progress - 0.1) / 0.22) : coreK
    slipEnergyCore(ctx, exit.x, exit.y, 5 + 3 * coreK, slipClamp01(ca), col, acc, elapsed, 1)
  }
  slipExitPulse(ctx, exit, reverse ? progress / 0.3 : (progress - 0.84) / 0.16, col, acc, reverse)
}

/* 4) 能量折叠：折叠轴点亮 → 空间折叠（transform 压缩 + 轻微透视斜切） → 能量核心形成 → 核心吸入（反向：核心释放 → 沿折轴展开） */
function slipDrawFoldOverlay(ctx, g, rect, parts, progress, elapsed, reverse, exit, pointer) {
  const col = slipToneColor(0)
  const acc = slipToneColor(2)
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const axis = parts[0]?.foldAxis || (rect.width >= rect.height * 1.35 ? 'h' : rect.height >= rect.width * 1.35 ? 'v' : 'd')
  // 折叠进度：消散 0.12~0.7 沿折轴收拢；反向 0.25~0.8 沿折轴展开
  const foldK = reverse ? slipClamp01((progress - 0.25) / 0.55) : slipClamp01((progress - 0.12) / 0.58)
  const squeeze = reverse ? 0.06 + foldK * 0.94 : 1 - foldK * 0.94
  const ghostA = reverse ? foldK * 0.75 : (1 - foldK) * 0.75
  ctx.save()
  if (ghostA > 0.02) {
    // 用 transform（含轻微斜切透视）沿折轴压缩，不修改宽高
    ctx.save()
    ctx.translate(cx, cy)
    const skew = Math.sin(elapsed * 0.006) * 0.05 * (1 - foldK)
    const s = Math.max(0.04, squeeze)
    if (axis === 'h') ctx.transform(1, 0, skew, s, 0, 0)
    else if (axis === 'v') ctx.transform(s, skew * 0.4, 0, 1, 0, 0)
    else ctx.transform(s, 0, skew * 0.5, s, 0, 0)
    ctx.translate(-cx, -cy)
    slipPanelGhost(ctx, rect, ghostA, col, acc, { highlight: true, offset: elapsed * 0.08 })
    ctx.restore()
  }
  // 折叠轴能量线：从一端快速扫向另一端（消散 0~0.2 扫过；反向 0.18~0.48 重新点亮）
  const axisK = reverse ? slipClamp01((progress - 0.18) / 0.3) : slipClamp01(progress / 0.2)
  const axisA = reverse ? Math.sin(slipClamp01((progress - 0.15) / 0.75) * Math.PI) * 0.9 : slipClamp01(1 - (progress - 0.5) / 0.35)
  if (axisA > 0.02) {
    let x1
    let y1
    let x2
    let y2
    if (axis === 'h') { x1 = rect.left; y1 = cy; x2 = rect.right; y2 = cy }
    else if (axis === 'v') { x1 = cx; y1 = rect.top; x2 = cx; y2 = rect.bottom }
    else { x1 = rect.left; y1 = rect.top; x2 = rect.right; y2 = rect.bottom }
    const ex = x1 + (x2 - x1) * axisK
    const ey = y1 + (y2 - y1) * axisK
    ctx.globalAlpha = slipClamp01(axisA)
    const lg = ctx.createLinearGradient(x1, y1, x2, y2)
    const phase = (Math.sin(elapsed * 0.008) + 1) / 2
    lg.addColorStop(0, slipRgb(col, 0))
    lg.addColorStop(Math.max(0.05, Math.min(0.95, phase)), 'rgba(255,255,255,.95)')
    lg.addColorStop(1, slipRgb(acc, 0))
    ctx.strokeStyle = lg
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(ex, ey)
    ctx.stroke()
    ctx.globalAlpha = slipClamp01(axisA * 0.5)
    ctx.strokeStyle = slipRgb(col, 0.8)
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(ex, ey)
    ctx.stroke()
  }
  ctx.restore()
  // 能量核心：消散 0.5~0.7 在中心形成 → 0.7~1 沿微弯轨迹飞入侧边栏；反向 0~0.1 侧边栏释放 → 0.08~0.34 到鼠标 → 0.3~0.58 回到面板中心
  let coreX = cx
  let coreY = cy
  let coreA = 0
  let coreR = 12
  if (!reverse) {
    const form = slipClamp01((progress - 0.5) / 0.2)
    const fly = slipClamp01((progress - 0.7) / 0.3)
    const u = slipEase(fly)
    const mx = (cx + exit.x) / 2
    const my = (cy + exit.y) / 2 - Math.min(70, Math.hypot(exit.x - cx, exit.y - cy) * 0.16)
    const inv = 1 - u
    coreX = inv * inv * cx + 2 * inv * u * mx + u * u * exit.x
    coreY = inv * inv * cy + 2 * inv * u * my + u * u * exit.y
    coreA = slipClamp01(form * (1 - slipClamp01((progress - 0.92) / 0.08)))
    coreR = 10 + 7 * form - 5 * fly
    if (fly > 0.05 && fly < 0.95) {
      const u0 = slipEase(Math.max(0, fly - 0.16))
      const inv0 = 1 - u0
      const tx0 = inv0 * inv0 * cx + 2 * inv0 * u0 * mx + u0 * u0 * exit.x
      const ty0 = inv0 * inv0 * cy + 2 * inv0 * u0 * my + u0 * u0 * exit.y
      ctx.save()
      const tg = ctx.createLinearGradient(tx0, ty0, coreX, coreY)
      tg.addColorStop(0, slipRgb(col, 0))
      tg.addColorStop(1, slipRgb(acc, 0.75))
      ctx.strokeStyle = tg
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(tx0, ty0)
      ctx.lineTo(coreX, coreY)
      ctx.stroke()
      ctx.restore()
    }
  } else {
    const rel = slipClamp01(progress / 0.1)
    const u1 = slipEase(slipClamp01((progress - 0.08) / 0.26))
    const u2 = slipEase(slipClamp01((progress - 0.3) / 0.28))
    const px = pointer && pointer.has ? pointer.x : exit.x
    const py = pointer && pointer.has ? pointer.y : exit.y
    const ax = exit.x + (px - exit.x) * u1
    const ay = exit.y + (py - exit.y) * u1
    coreX = ax + (cx - ax) * u2
    coreY = ay + (cy - ay) * u2
    coreA = slipClamp01(rel * (1 - slipClamp01((progress - 0.55) / 0.12)))
    coreR = 13 - 3 * u2
  }
  if (coreA > 0.02) slipEnergyCore(ctx, coreX, coreY, coreR, coreA, col, acc, elapsed, reverse ? -1 : 1)
  slipExitPulse(ctx, exit, reverse ? progress / 0.3 : (progress - 0.82) / 0.18, col, acc, reverse)
}

/* 5) 光束牵引：光束建立（外层辉光 + 中层渐变 + 内层白线）→ 面板拉伸 → 内容分解为沿线光点 → 拉入侧边栏（反向：先连鼠标，再在光束末端展开面板） */
function slipDrawBeamOverlay(ctx, g, rect, parts, progress, elapsed, reverse, exit, pointer) {
  const col = slipToneColor(0)
  const acc = slipToneColor(2)
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const beamX = parts[0]?.beamX ?? cx
  const beamY = parts[0]?.beamY ?? cy
  const px = pointer && pointer.has ? pointer.x : beamX
  const py = pointer && pointer.has ? pointer.y : beamY
  // 光束终点：消散=面板中心；反向先连鼠标位置（0~0.3），再转向面板中心（0.3~0.6）
  let targetX = beamX
  let targetY = beamY
  let grow = slipClamp01(progress / 0.2)
  if (reverse) {
    const toPanel = slipClamp01((progress - 0.3) / 0.3)
    targetX = px + (beamX - px) * toPanel
    targetY = py + (beamY - py) * toPanel
    grow = slipClamp01(progress / 0.12)
  }
  const dx = targetX - exit.x
  const dy = targetY - exit.y
  const dl = Math.max(1, Math.hypot(dx, dy))
  const hx = exit.x + dx * grow
  const hy = exit.y + dy * grow
  const env = (0.55 + 0.45 * Math.sin(slipClamp01(progress) * Math.PI)) * (0.85 + 0.15 * Math.sin(elapsed * 0.012))
  ctx.save()
  // 面板沿光束方向轻微拉伸（1.03~1.15，克制不夸张）；反向由压缩状态展开恢复
  const stretch = reverse ? 0.3 + 0.72 * slipEase(slipClamp01(progress / 0.85)) : 1 + 0.13 * Math.sin(slipClamp01(progress / 0.75) * Math.PI)
  const angle = Math.atan2(dy, dx)
  const ghostA = reverse ? slipClamp01((progress - 0.3) / 0.45) * 0.7 : slipClamp01(1 - progress / 0.75) * 0.72
  if (ghostA > 0.02) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.scale(stretch, 1)
    ctx.rotate(-angle)
    ctx.translate(-cx, -cy)
    slipPanelGhost(ctx, rect, ghostA, col, acc, { highlight: true, offset: -elapsed * 0.12 })
    ctx.restore()
  }
  if (grow > 0.01) {
    ctx.lineCap = 'round'
    // 外层低透明度辉光
    ctx.globalAlpha = slipClamp01(env * 0.28)
    ctx.strokeStyle = slipRgb(col, 0.55)
    ctx.lineWidth = 20
    ctx.beginPath()
    ctx.moveTo(exit.x, exit.y)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    // 中层主题色渐变
    const grad = ctx.createLinearGradient(exit.x, exit.y, targetX, targetY)
    grad.addColorStop(0, slipRgb(acc, 0.75))
    grad.addColorStop(0.45, slipRgb(col, 0.55))
    grad.addColorStop(1, slipRgb(col, 0.15))
    ctx.globalAlpha = slipClamp01(env)
    ctx.strokeStyle = grad
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.moveTo(exit.x, exit.y)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    // 中层流动虚线
    ctx.globalAlpha = slipClamp01(env * 0.7)
    ctx.strokeStyle = slipRgb(acc, 0.8)
    ctx.lineWidth = 3
    ctx.setLineDash([10, 16])
    ctx.lineDashOffset = (reverse ? -1 : 1) * elapsed * 0.14
    ctx.beginPath()
    ctx.moveTo(exit.x, exit.y)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    ctx.setLineDash([])
    // 内层高亮白线
    ctx.globalAlpha = slipClamp01(env)
    ctx.strokeStyle = 'rgba(255,255,255,.9)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(exit.x, exit.y)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    // 沿光束流动的能量光点（由慢到快，靠近侧边栏加速）
    const pulseCount = 5
    for (let k = 0; k < pulseCount; k++) {
      const ft = (elapsed * 0.0011 + k / pulseCount) % 1
      const fe = ft * ft * (3 - 2 * ft)
      const fpos = reverse ? 1 - fe : fe
      const qx = exit.x + dx * grow * fpos
      const qy = exit.y + dy * grow * fpos
      const pr = 1.6 + 3 * Math.sin(ft * Math.PI)
      ctx.globalAlpha = slipClamp01(env * (0.85 - ft * 0.35))
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`
      ctx.beginPath()
      ctx.arc(qx, qy, pr, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
  slipExitPulse(ctx, exit, reverse ? progress / 0.3 : (progress - 0.84) / 0.16, col, acc, reverse)
}

/* 6) 全息投影回收：全息化（半透明 + 扫描线 + 细网格 + RGB 错位）→ 故障位移（≤400ms）→ 扫描线逐行关闭投影 → 粒子收束（反向：虚影 + 扫描线逐行恢复实体） */
function slipDrawHoloOverlay(ctx, g, rect, progress, elapsed, reverse, exit) {
  const col = slipToneColor(0)
  const acc = slipToneColor(2)
  // 关闭投影：0.28~0.9 扫描线自底部向上逐行擦除；聚合：0.08~0.63 自顶向下逐行恢复
  const visible = reverse ? slipClamp01((progress - 0.08) / 0.55) : 1 - slipClamp01((progress - 0.28) / 0.62)
  // 故障闪烁只在前 400ms 内衰减，不做长时间抖动
  const glitchEnv = reverse ? 1 - slipClamp01(progress / 0.38) : 1 - slipClamp01((progress - 0.12) / 0.3)
  if (visible <= 0.005 && glitchEnv <= 0.02) return
  const cutH = rect.height * visible
  const top = rect.top
  const flick = 0.82 + 0.18 * Math.sin(elapsed * 0.04)
  ctx.save()
  // 全息化：面板半透明（0.72~0.88 观感）+ 主题色全息描边 + 内容 RGB 错位重影（2~6px）
  const holoA = reverse ? slipClamp01((progress - 0.3) / 0.5) * 0.85 : slipClamp01(1 - progress / 0.55) * 0.85
  if (holoA > 0.02) {
    ctx.globalAlpha = slipClamp01(holoA * 0.5)
    ctx.fillStyle = slipRgb(col, 0.28)
    ctx.fillRect(rect.left, top, rect.width, Math.max(0, cutH))
    const shift = (2 + 4 * glitchEnv) * (Math.sin(elapsed * 0.05) > 0 ? 1 : -1)
    if (glitchEnv > 0.05) {
      ctx.globalAlpha = slipClamp01(holoA * 0.35 * glitchEnv)
      ctx.strokeStyle = 'rgba(255, 70, 110, .8)'
      ctx.lineWidth = 1.2
      ctx.strokeRect(rect.left + shift, top + 1, Math.max(1, rect.width - 4), Math.max(1, cutH - 2))
      ctx.strokeStyle = 'rgba(60, 220, 255, .8)'
      ctx.strokeRect(rect.left - shift, top + 1, Math.max(1, rect.width - 4), Math.max(1, cutH - 2))
    }
    ctx.globalAlpha = slipClamp01(holoA)
    ctx.strokeStyle = slipRgb(col, 0.75)
    ctx.lineWidth = 1.1
    ctx.strokeRect(rect.left + 0.5, top + 0.5, Math.max(1, rect.width - 1), Math.max(1, cutH - 1))
  }
  // 扫描线经过区域：半透明底 + 横向扫描线 + 细网格（24px）+ 内容骨架 + 故障横带
  if (cutH > 0.5) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(rect.left, top, rect.width, cutH)
    ctx.clip()
    ctx.globalAlpha = 0.1 * flick
    ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`
    ctx.fillRect(rect.left, top, rect.width, cutH)
    ctx.globalAlpha = 0.15 * flick
    for (let y = top + 2; y < top + cutH; y += 4) ctx.fillRect(rect.left, y, rect.width, 1)
    const gstep = 24
    ctx.globalAlpha = 0.11 * flick
    ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`
    ctx.lineWidth = 0.6
    ctx.beginPath()
    for (let x = rect.left + gstep; x < rect.right; x += gstep) { ctx.moveTo(x, top); ctx.lineTo(x, top + cutH) }
    for (let y = top + gstep; y < top + cutH; y += gstep) { ctx.moveTo(rect.left, y); ctx.lineTo(rect.right, y) }
    ctx.stroke()
    const rows = slipSkeletonRows(rect, g.key)
    ctx.globalAlpha = 0.22 * flick
    ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`
    for (const r of rows) {
      if (r.y < top || r.y > top + cutH) continue
      if (r.kind === 'dot') {
        ctx.beginPath()
        ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillRect(r.x, r.y, r.w, r.h)
      }
    }
    if (glitchEnv > 0.05) {
      for (let k = 0; k < 3; k++) {
        const seed = Math.sin(elapsed * 0.02 + k * 12.7)
        const by = top + cutH * (0.15 + 0.7 * ((Math.sin(elapsed * 0.013 + k * 7.3) + 1) / 2))
        const bh = Math.max(2, rect.height * 0.04)
        const off = seed * 6 * glitchEnv * (0.5 + 0.5 * (k % 2))
        ctx.globalAlpha = 0.22 * glitchEnv * flick
        ctx.fillStyle = k % 2 ? `rgb(${acc[0]},${acc[1]},${acc[2]})` : 'rgba(255,255,255,.6)'
        ctx.fillRect(rect.left + off, by, rect.width, bh)
      }
    }
    ctx.restore()
  }
  ctx.restore()
  // 关闭/开启投影的边界扫描亮线（细亮横向光带，不遮挡文字）
  if (cutH > 1 && visible < 0.995) {
    const edgeY = top + cutH
    const glowH = 12
    const grad = ctx.createLinearGradient(0, edgeY - glowH, 0, edgeY + glowH)
    grad.addColorStop(0, slipRgb(col, 0))
    grad.addColorStop(0.5, `rgba(255,255,255,${(0.8 * flick).toFixed(3)})`)
    grad.addColorStop(1, slipRgb(col, 0))
    ctx.save()
    ctx.globalAlpha = 1
    ctx.fillStyle = grad
    ctx.fillRect(rect.left, edgeY - glowH, rect.width, glowH * 2)
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillRect(rect.left, edgeY - 0.5, rect.width, 1.2)
    ctx.restore()
  }
  // 侧边栏全息环 + 扫描脉冲
  slipExitPulse(ctx, exit, reverse ? progress / 0.32 : (progress - 0.8) / 0.2, col, acc, reverse)
  const hk = reverse ? slipClamp01(progress / 0.32) : slipClamp01((progress - 0.78) / 0.22)
  if (hk > 0 && hk < 1) {
    const env = Math.sin(hk * Math.PI)
    ctx.save()
    ctx.globalAlpha = slipClamp01(env * 0.7)
    ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`
    ctx.lineWidth = 1.2
    ctx.setLineDash([4, 4])
    ctx.lineDashOffset = elapsed * 0.03
    ctx.beginPath()
    ctx.arc(exit.x, exit.y, 14 + hk * 10, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }
}

function renderSlipCanvas(now) {
  slipRaf = 0
  const canvas = slipCanvasEl.value
  if (!canvas || !slipFx.groups.length) return
  const dpr = Math.min(darkroom.perfLevel === 'ultra' ? 2 : 1.5, window.devicePixelRatio || 1)
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
    canvas.width = Math.round(vw * dpr)
    canvas.height = Math.round(vh * dpr)
  }
  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true })
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, vw, vh)
  const sprites = ensureSlipSprites()
  const eco = darkroom.perfLevel === 'eco'
  const groupCount = slipFx.groups.length
  const pointer = slipLastPointer
  for (const g of slipFx.groups) {
    const elapsed = now - (g.start || now)
    const reverse = g.mode === 'in'
    const parts = g.particles
    if (!parts || !parts.length) continue
    const style = slipStyleOf(g)
    const total = slipGroupTotal(parts)
    const progress = slipClamp01(elapsed / Math.max(1, total))
    const rect = slipRectOf(g, parts)
    const exit = slipGroupExit(parts)
    // 面板级覆盖层（在粒子之下）
    if (rect) {
      if (style === 'smoke') slipDrawSmokeOverlay(ctx, g, rect, progress, elapsed, reverse, exit, pointer)
      else if (style === 'data') slipDrawDataOverlay(ctx, g, rect, progress, elapsed, reverse, exit)
      else if (style === 'pixel') slipDrawPixelOverlay(ctx, g, rect, progress, elapsed, reverse, exit)
      else if (style === 'fold') slipDrawFoldOverlay(ctx, g, rect, parts, progress, elapsed, reverse, exit, pointer)
      else if (style === 'beam') slipDrawBeamOverlay(ctx, g, rect, parts, progress, elapsed, reverse, exit, pointer)
      else if (style === 'hologram') slipDrawHoloOverlay(ctx, g, rect, progress, elapsed, reverse, exit)
    }
    for (let pi = 0; pi < parts.length; pi++) {
      const p = parts[pi]
      const t = (elapsed - p.delay) / p.duration
      if (t < 0 || t > 1) continue
      const u = slipEase(t)
      const inv = 1 - u
      const sx = reverse ? p.ex : p.x
      const sy = reverse ? p.ey : p.y
      const ex = reverse ? p.x : p.ex
      const ey = reverse ? p.y : p.ey
      const x = inv * inv * sx + 2 * inv * u * p.cx + u * u * ex
      const y = inv * inv * sy + 2 * inv * u * p.cy + u * u * ey
      if (x < -80 || x > vw + 80 || y < -80 || y > vh + 80) continue
      const fs = slipParticleFade(t)
      const baseAlpha = p.opacity * fs.alpha
      if (baseAlpha < 0.02) continue
      const scale = fs.scale
      const col = slipToneColor(p.tone)
      const rgb = `rgb(${col[0]},${col[1]},${col[2]})`

      if (style === 'smoke') {
        // 烟雾吸入：先原地翻滚雾化，再被气流牵引沿弯曲轨迹吸入，靠近侧边栏收束缩小
        const roll = slipClamp01(t / 0.3)
        const rollAmp = (p.rollAmp || 8) * (1 - roll * 0.55)
        const turbX = Math.sin(elapsed * 0.0021 * (p.rotSpd || 1) + (p.turbSeed || 0)) * rollAmp * roll
        const turbY = Math.cos(elapsed * 0.0017 + (p.phase || 0)) * rollAmp * 0.8 * roll - rollAmp * 0.2 * roll
        const px = x + turbX
        const py = y + turbY
        const shrink = 1 - slipClamp01((t - 0.78) / 0.22) * 0.8
        const puff = Math.max(10, Math.round(p.size * scale * 6.4 * (p.puffScale || 1) * (0.8 + 0.35 * roll) * shrink))
        const roll2 = elapsed * 0.0009 * (p.rotSpd || 1) + (p.phase || 0)
        const breathe = 0.78 + 0.22 * Math.sin(roll2 * 2)
        ctx.globalAlpha = slipClamp01(baseAlpha * 0.44 * breathe)
        ctx.drawImage(sprites[p.tone], Math.round(px - puff / 2), Math.round(py - puff / 2), puff, puff)
        if (!eco) {
          const puff2 = Math.max(5, Math.round(puff * 0.62))
          ctx.globalAlpha = slipClamp01(baseAlpha * 0.3)
          ctx.drawImage(sprites[p.tone], Math.round(px + Math.cos(roll2) * puff * 0.16 - puff2 / 2), Math.round(py + Math.sin(roll2 * 1.3) * puff * 0.14 - puff2 / 2), puff2, puff2)
        }
        continue
      }
      if (style === 'data') {
        // 数据碎片：保留原位结构形态漂浮旋转 → 飞行段文字溶解为字符/光点、边框化为流光
        const rot = ((p.rot || 0) * Math.PI) / 180 + (reverse ? -1 : 1) * elapsed * 0.0014 * (p.rotSpd || 1)
        const morph = slipClamp01((t - 0.5) / 0.4)
        const floatAmp = 1 - slipClamp01(t / 0.32)
        const fx = x + (p.driftX || 0) * floatAmp + Math.sin(elapsed * 0.0022 + (p.phase || 0)) * 3 * floatAmp
        const fy = y + (p.driftY || 0) * floatAmp + Math.cos(elapsed * 0.0019 + (p.phase || 0)) * 3 * floatAmp
        // 短细拖尾
        if (!eco && t > 0.28 && morph < 0.85) {
          const tu = slipEase(Math.max(0, t - 0.05))
          const inv2 = 1 - tu
          const tx2 = inv2 * inv2 * sx + 2 * inv2 * tu * p.cx + tu * tu * ex
          const ty2 = inv2 * inv2 * sy + 2 * inv2 * tu * p.cy + tu * tu * ey
          slipTrailStroke(ctx, tx2, ty2, fx, fy, col, baseAlpha * 0.5,
            Math.max(0.8, (p.fragKind === 'edge' ? 1.5 : 1) * p.size * scale * 0.35))
        }
        ctx.save()
        ctx.translate(fx, fy)
        ctx.rotate(rot)
        if (morph > 0.72 && !eco) {
          // 文字碎片溶解为代码字符（两字符错位流动）
          ctx.globalAlpha = slipClamp01(baseAlpha)
          ctx.fillStyle = rgb
          ctx.font = `${Math.max(8, Math.round(p.size * scale * 3.1))}px ui-monospace, Menlo, monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const gs = p.glyphStr || '01'
          ctx.fillText(gs[0], -3, 0)
          ctx.globalAlpha = slipClamp01(baseAlpha * 0.6)
          ctx.fillText(gs[1], 4, -3 + Math.sin(elapsed * 0.02 + (p.phase || 0)) * 2)
        } else if (morph > 0.5) {
          const dot = Math.max(2, p.size * scale * 1.6 * (1 - (morph - 0.5) * 1.3))
          ctx.globalAlpha = slipClamp01(baseAlpha)
          ctx.drawImage(sprites[p.tone], -dot, -dot, dot * 2, dot * 2)
        } else {
          const w = (p.fragW || 8) * scale * (0.85 + 0.15 * (1 - morph))
          const h = Math.max(1.4, (p.fragH || 2) * scale)
          ctx.globalAlpha = slipClamp01(baseAlpha)
          if (p.fragKind === 'edge') {
            // 边框碎片 → 连续流动光带
            const ww = (p.fragW || 18) * scale * (0.8 + 0.6 * morph)
            const g2 = ctx.createLinearGradient(-ww / 2, 0, ww / 2, 0)
            g2.addColorStop(0, slipRgb(col, 0.15))
            g2.addColorStop(0.5, 'rgba(255,255,255,.85)')
            g2.addColorStop(1, slipRgb(col, 0.2))
            ctx.fillStyle = g2
            ctx.fillRect(-ww / 2, -h / 2, ww, h)
          } else if (p.fragKind === 'button') {
            ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.28)`
            ctx.fillRect(-w / 2, -h / 2, w, h)
            ctx.strokeStyle = 'rgba(255,255,255,.55)'
            ctx.lineWidth = 1
            ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, Math.max(1, w - 1), Math.max(1, h - 1))
          } else if (p.fragKind === 'icon') {
            ctx.fillStyle = rgb
            ctx.fillRect(-w / 2, -h / 2, w, h)
            ctx.fillStyle = 'rgba(255,255,255,.4)'
            ctx.fillRect(-w / 2 + 1.5, -h / 2 + 1.5, Math.max(1, w - 3), Math.max(1, h - 3))
          } else {
            ctx.fillStyle = rgb
            ctx.fillRect(-w / 2, -h / 2, w, h)
            ctx.fillStyle = 'rgba(255,255,255,.35)'
            ctx.fillRect(-w / 2, -h / 2, w * 0.55, Math.max(1, h * 0.45))
          }
        }
        ctx.restore()
        continue
      }
      if (style === 'pixel') {
        // 像素崩解：方块独立旋转 + 短促发光尾迹 + 进入侧边栏前向吸附点收拢压缩
        const compress = slipClamp01((t - 0.82) / 0.18)
        const ps = Math.max(2, Math.round((p.pixSize || p.size * 2) * scale * 0.92))
        const rot = ((p.rot || 0) * Math.PI) / 180 + (reverse ? -1 : 1) * elapsed * 0.004 * (p.rotSpd || 1)
        const px = x + (ex - x) * compress * 0.35
        const py = y + (ey - y) * compress * 0.35
        const size = Math.max(1.2, ps * (1 - compress * 0.78))
        if (!eco && t > 0.08 && compress < 0.92) {
          const tu = slipEase(Math.max(0, t - 0.045))
          const inv2 = 1 - tu
          const tx2 = inv2 * inv2 * sx + 2 * inv2 * tu * p.cx + tu * tu * ex
          const ty2 = inv2 * inv2 * sy + 2 * inv2 * tu * p.cy + tu * tu * ey
          ctx.lineCap = 'square'
          slipTrailStroke(ctx, tx2, ty2, px, py, col, baseAlpha * 0.55, Math.max(1, size * 0.55))
        }
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(rot)
        ctx.globalAlpha = slipClamp01(baseAlpha)
        ctx.fillStyle = rgb
        ctx.fillRect(-size / 2, -size / 2, size, size)
        if (!eco && size > 4) {
          ctx.globalAlpha = slipClamp01(baseAlpha * 0.45)
          ctx.fillStyle = 'rgba(255,255,255,.7)'
          ctx.fillRect(-size / 2, -size / 2, size * 0.42, Math.max(1, size * 0.28))
        }
        ctx.restore()
        continue
      }
      if (style === 'fold') {
        // 能量折叠：细亮光点沿折线卷入核心，带短拖尾
        const coreNear = slipClamp01((t - 0.5) / 0.5)
        const px = x + (ex - x) * coreNear * 0.25
        const py = y + (ey - y) * coreNear * 0.25
        const size = Math.max(2.4, p.size * scale * (1.6 + coreNear * 0.8) * (1 - coreNear * 0.3))
        ctx.globalAlpha = slipClamp01(baseAlpha * (0.75 + 0.25 * coreNear))
        ctx.drawImage(sprites[p.tone], Math.round(px - size / 2), Math.round(py - size / 2), size, size)
        if (!eco && t > 0.12) {
          const tu = slipEase(Math.max(0, t - 0.06))
          const inv2 = 1 - tu
          const tx2 = inv2 * inv2 * sx + 2 * inv2 * tu * p.cx + tu * tu * ex
          const ty2 = inv2 * inv2 * sy + 2 * inv2 * tu * p.cy + tu * tu * ey
          slipTrailStroke(ctx, tx2, ty2, px, py, col, baseAlpha * 0.5, Math.max(0.6, size * 0.26))
        }
        continue
      }
      if (style === 'beam') {
        // 光束牵引：沿线流动的拉长光点（沿光束方向）
        const dirX = exit.x - (p.beamX ?? x)
        const dirY = exit.y - (p.beamY ?? y)
        const dl = Math.max(1, Math.hypot(dirX, dirY))
        const ux = dirX / dl
        const uy = dirY / dl
        const stretch = 2.4 + 6.2 * Math.sin(Math.min(1, t * 1.25) * Math.PI)
        const size = Math.max(2, p.size * scale * 1.3)
        ctx.save()
        if (!eco && t > 0.1) {
          const tu = slipEase(Math.max(0, t - 0.05))
          const inv2 = 1 - tu
          const tx2 = inv2 * inv2 * sx + 2 * inv2 * tu * p.cx + tu * tu * ex
          const ty2 = inv2 * inv2 * sy + 2 * inv2 * tu * p.cy + tu * tu * ey
          slipTrailStroke(ctx, tx2, ty2, x, y, col, baseAlpha * 0.45, Math.max(0.8, size * 0.4))
        }
        ctx.globalAlpha = slipClamp01(baseAlpha * 0.95)
        ctx.strokeStyle = rgb
        ctx.lineWidth = Math.max(0.8, size * 0.75)
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x - ux * stretch * 0.5, y - uy * stretch * 0.5)
        ctx.lineTo(x + ux * stretch * 0.5, y + uy * stretch * 0.5)
        ctx.stroke()
        ctx.globalAlpha = slipClamp01(baseAlpha)
        const core = Math.max(2, Math.round(size * 1.5))
        ctx.drawImage(sprites[p.tone], Math.round(x - core / 2), Math.round(y - core / 2), core, core)
        ctx.restore()
        continue
      }
      if (style === 'hologram') {
        // 全息投影回收：扫描光条 / 网格片段 / 代码符号，带色散重影与故障闪烁
        const flick = 0.62 + 0.38 * Math.sin(elapsed * 0.045 + (p.phase || 0) * 2.3)
        const glitch = Math.sin(elapsed * 0.03 + (p.phase || 0)) * 2.2
        const kind = p.holoKind || 0
        if (kind === 2 && !eco) {
          ctx.save()
          ctx.globalAlpha = slipClamp01(baseAlpha * flick)
          ctx.fillStyle = rgb
          ctx.font = `${Math.max(8, Math.round(p.size * scale * 2.6))}px ui-monospace, Menlo, monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(p.holoGlyph || '#', x, y)
          ctx.globalAlpha = slipClamp01(baseAlpha * 0.35 * flick)
          ctx.fillStyle = `rgb(${col[2]},${col[0]},${col[1]})`
          ctx.fillText(p.holoGlyph || '#', x + 3 + glitch * 0.6, y)
          ctx.restore()
          continue
        }
        if (kind === 1) {
          // 网格片段：短竖线
          const len = Math.max(6, p.size * scale * 3.4)
          const h = Math.max(1, p.size * scale * 0.8)
          ctx.save()
          ctx.globalAlpha = slipClamp01(baseAlpha * flick * 0.85)
          ctx.fillStyle = rgb
          ctx.fillRect(Math.round(x - h / 2), Math.round(y - len / 2), h, len)
          if (!eco) {
            ctx.globalAlpha = slipClamp01(baseAlpha * 0.3 * flick)
            ctx.fillStyle = `rgb(${col[2]},${col[0]},${col[1]})`
            ctx.fillRect(Math.round(x - h / 2 + 2 + glitch * 0.5), Math.round(y - len / 2), h, len)
          }
          ctx.restore()
          continue
        }
        const w = Math.max(8, Math.round(p.size * scale * 4.2))
        const h = Math.max(1.6, Math.round(p.size * scale * 1.15))
        if (!eco) {
          ctx.globalAlpha = slipClamp01(baseAlpha * 0.26 * flick)
          ctx.fillStyle = `rgb(${col[2]},${col[0]},${col[1]})`
          ctx.fillRect(Math.round(x - w / 2 + 4 + glitch), Math.round(y - h / 2 + 1), w, h)
        }
        ctx.globalAlpha = slipClamp01(baseAlpha * flick)
        ctx.fillStyle = rgb
        ctx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), w, h)
        ctx.globalAlpha = slipClamp01(baseAlpha * flick * 0.7)
        ctx.fillStyle = 'rgba(255,255,255,.75)'
        ctx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), Math.max(2, w * 0.35), h)
        continue
      }
      // 星尘坍缩：贴形光粒子沿曲线收束成点（默认）
      const size = Math.max(3, Math.round(p.size * scale * 2.4))
      ctx.globalAlpha = slipClamp01(baseAlpha)
      ctx.drawImage(sprites[p.tone], Math.round(x - size / 2), Math.round(y - size / 2), size, size)
      if (p.trail && !eco && groupCount === 1 && t > 0.12) {
        const tp = slipQuadPoint(p, slipEase(Math.max(0, t - 0.05)), reverse)
        const ts = Math.max(2, Math.round(size * 0.84))
        ctx.globalAlpha = slipClamp01(baseAlpha * 0.28)
        ctx.drawImage(sprites[p.tone], Math.round(tp.x - ts / 2), Math.round(tp.y - ts / 2), ts, ts)
      }
    }
  }
  ctx.globalAlpha = 1
  if (slipFx.groups.length) slipRaf = requestAnimationFrame(renderSlipCanvas)
}

function startSlipCanvasLoop() {
  if (!slipRaf && !isReducedMotion()) slipRaf = requestAnimationFrame(renderSlipCanvas)
}
function stopSlipCanvasLoop() {
  if (slipRaf) { cancelAnimationFrame(slipRaf); slipRaf = 0 }
  const c = slipCanvasEl.value
  if (c) {
    const ctx = c.getContext('2d')
    if (ctx) ctx.clearRect(0, 0, c.width, c.height)
  }
}

function ensurePanelVisible(key, opts = {}) {
  const was = slipped[key]
  if (slipped[key]) slipped[key] = false
  slippingOut[key] = false
  slipLocks[key] = null
  clearSlipKeyTimers(key)
  if (was) {
    // 先归零再于下一帧拉起，保证连续多次召回时动画仍能重新播放
    returning[key] = false
    requestAnimationFrame(() => {
      if (slipped[key]) return
      returning[key] = true
      // 展示：光粒子从侧边栏/隐藏位置聚合成面板虚影，1s 由虚到实（无位移滑出）
      if (!opts.skipParticles) {
        const el = panelEl(key)
        const rect = el ? el.getBoundingClientRect() : shownRects[key]
        if (rect) {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const sidebars = domSidebars()
          const r = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
          const inMs = floatInMs()
          const inStyle = floatStyleFor(key)
          const particles = buildSlipParticles({
            key,
            rect: r,
            vw,
            vh,
            sidebars,
            count: slipParticleCount(),
            seed: 421 + (slipFx.seq + 1) * 37,
            reverse: true,
            ...slipBuildOptions(inMs),
            style: inStyle,
          })
          const target = pickNearestExit(r, sidebars, vw, vh)
          pushSlipGroup({ key, mode: 'in', particles, side: target?.side || '', pulse: null, ttl: inMs + 100, rect: r, style: inStyle })
        }
      }
      slipKeyTimer(key, () => { returning[key] = false }, floatInMs())
    })
    viewportTick.value += 1
  }
}
function unshipPanel(key) { ensurePanelVisible(key) }
function updateShownRects() {
  for (const key of ['cmd', 'sat', 'tm']) {
    if (slipped[key]) continue
    const el = panelEl(key)
    if (el) shownRects[key] = rectSnapshot(el.getBoundingClientRect())
  }
  viewportTick.value += 1
}
/**
 * 悬浮窗消散：面板拆解为光粒子烟雾，沿曲线收束进最近行程侧边栏（1s），
 * 侧边栏入口处出现低亮度主题色脉冲光环；期间锁定原区域（遮罩/冻结点击）。
 * opts: force 绕过点击外部开关；sidebars 自定义收束目标；mode 粒子模式；skipLock 不锁点击
 */
function slipPanel(key, opts = {}) {
  if (isPlain.value && key !== 'sat') return
  const guidedSat = key === 'sat' && guideAssist.value
  if (!floatAutoActive.value && !guidedSat && !opts.force) return
  if (darkroom.hiddenPanels[key]) return
  if (darkroom.focusMode || darkroom.boardOpen) return
  if (typeof window !== 'undefined' && window.innerWidth <= 900 && !opts.force) return
  const el = panelEl(key)
  if (!el || slipped[key]) return
  if (key === 'cmd' && (searchOpen.value || document.activeElement === searchInputEl.value)) return
  if (key === 'sat' && (themeMenuOpen.value || settingsOpen.value || userMenuOpen.value)) return
  if (dragState && dragState.key === key) return
  if (rootDrag && rootDrag.key === key) return
  if (themeBtnDrag && themeBtnDrag.moved) return
  const r = el.getBoundingClientRect()
  if (!r || !(r.width > 0) || !(r.height > 0)) return
  shownRects[key] = rectSnapshot(r)
  const vw = window.innerWidth
  const vh = window.innerHeight
  const sidebars = opts.sidebars || domSidebars()
  const rect = { left: r.left, top: r.top, width: r.width, height: r.height }
  const outMs = floatOutMs()
  const outStyle = floatStyleFor(key)
  const particles = buildSlipParticles({
    key,
    rect,
    vw,
    vh,
    sidebars,
    count: slipParticleCount(),
    seed: 1337 + (slipFx.seq + 1) * 97,
    ...slipBuildOptions(outMs),
    style: outStyle,
  })
  const target = pickNearestExit(rect, sidebars, vw, vh) || (particles[0] ? { side: '' } : null)
  const first = particles[0]
  const pulse = opts.noPulse || !first
    ? null
    : { x: first.ex, y: first.ey }
  pushSlipGroup({
    key,
    mode: opts.mode || 'out',
    particles,
    side: target?.side || '',
    pulse,
    ttl: outMs + 100,
    rect,
    style: outStyle,
  })
  slipped[key] = true
  returning[key] = false
  slippingOut[key] = true
  if (!opts.skipLock) setSlipLock(key, rect)
  // 动画时长内禁止点击原悬浮窗区域（遮罩 + pointer-events 禁用），动画结束后解除
  slipKeyTimer(key, () => {
    slippingOut[key] = false
    slipLocks[key] = null
  }, outMs)
  viewportTick.value += 1
}

/** 指针命中判定：rect ± pad（px）；用于收敛浮窗召回热区，避免大范围透明热区 */
function rectHit(r, x, y, pad = 4) {
  if (!r) return false
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad
}
function handleElRect(key) {
  if (typeof document === 'undefined') return null
  const hEl = document.querySelector(`[data-darkroom-handle="${key}"]`)
  if (!hEl) return null
  const r = hEl.getBoundingClientRect()
  return r && r.width > 0 && r.height > 0 ? r : null
}

/** 引导收隐后：仅边缘把手悬停可召回（无移出自动隐藏；点击外部才收起） */
function checkGuideAuto(e) {
  if (!guideAssist.value) return
  if (!e || darkroom.focusMode || darkroom.boardOpen) return
  if (typeof window === 'undefined' || window.innerWidth <= 900) return
  if (darkroom.hiddenPanels.sat) return
  if (slipped.sat) {
    const hr = handleElRect('sat')
    if (rectHit(hr, e.clientX, e.clientY, FLOAT_HANDLE_HIT_PAD)) {
      if (guideSlipTimer) { clearTimeout(guideSlipTimer); guideSlipTimer = 0 }
      ensurePanelVisible('sat')
    }
  }
}
function onHandleEnter(key) {
  ensurePanelVisible(key)
}
function onHandleActivate(key) {
  ensurePanelVisible(key)
}
function unshipAll() {
  for (const key of ['cmd', 'sat', 'tm']) {
    clearSlipKeyTimers(key)
    slipped[key] = false
    slippingOut[key] = false
    returning[key] = false
    slipLocks[key] = null
  }
}
watch(floatAutoActive, (on) => {
  if (!on) unshipAll()
})
watch(() => darkroom.hiddenPanels, () => {
  for (const key of ['cmd', 'sat', 'tm']) {
    if (darkroom.hiddenPanels[key]) {
      clearSlipKeyTimers(key)
      slipped[key] = false
      slippingOut[key] = false
      returning[key] = false
      slipLocks[key] = null
    }
  }
}, { deep: true })

/* ---------- 主题按钮点击：主题坞 ↔ 主题矩阵的光粒子转化（1s 无位移） ---------- */
const themeMorph = reactive({ menuIn: false, menuOut: false, satHidden: false, seq: 0 })
let themeMorphInTimer = 0
let themeMorphOutTimer = 0
function clearThemeMorphTimers() {
  if (themeMorphInTimer) { clearTimeout(themeMorphInTimer); themeMorphInTimer = 0 }
  if (themeMorphOutTimer) { clearTimeout(themeMorphOutTimer); themeMorphOutTimer = 0 }
}
/** 主题坞 → 光粒子 → 主题矩阵列表（1s 聚合） */
function playThemeMorphIn(originRect) {
  clearThemeMorphTimers()
  themeMorph.satHidden = true
  themeMorph.menuOut = false
  themeMorph.menuIn = true
  themeMorph.seq += 1
  const seq = themeMorph.seq
  const origin = originRect || shownRects.sat || (satEl.value ? rectSnapshot(satEl.value.getBoundingClientRect()) : null)
  if (satEl.value && origin) {
    shownRects.sat = rectSnapshot(origin)
    clearSlipKeyTimers('sat')
    slipped.sat = true
    returning.sat = false
    slippingOut.sat = true
    if (!isReducedMotion()) setSlipLock('sat', origin)
    slipKeyTimer('sat', () => { slippingOut.sat = false; slipLocks.sat = null }, floatOutMs())
  }
  themeMorphInTimer = setTimeout(() => {
    themeMorphInTimer = 0
    themeMorph.menuIn = false
  }, floatOutMs())
  if (isReducedMotion() || !origin) return
  nextTick(() => {
    const menuEl = document.querySelector('[data-darkroom-theme-menu]')
    const tr = menuEl ? menuEl.getBoundingClientRect() : null
    const toRect = tr
      ? { left: tr.left, top: tr.top, width: tr.width, height: tr.height }
      : { left: window.innerWidth - 388, top: 64, width: 372, height: 420 }
    const particles = buildTransformParticles({
      fromRect: origin,
      toRect,
      count: darkroom.perfLevel === 'eco' ? Math.max(24, Math.round(FLOAT_MORPH_PARTICLES * 0.5)) : FLOAT_MORPH_PARTICLES,
      seed: 311 + seq * 17,
    })
    pushSlipGroup({ key: 'theme', mode: 'morph-in', particles, side: 'menu', pulse: null, ttl: floatOutMs() + 100 })
  })
}
/** 主题矩阵 → 光粒子 → 原悬浮窗（鼠标移出/关闭后自动浮现） */
function playThemeMorphOut(menuRect) {
  clearThemeMorphTimers()
  themeMorph.menuIn = false
  themeMorph.menuOut = true
  themeMorph.seq += 1
  const seq = themeMorph.seq
  themeMorphOutTimer = setTimeout(() => {
    themeMorphOutTimer = 0
    themeMorph.menuOut = false
  }, floatInMs())
  if (isReducedMotion() || !menuRect) return
  const panel = panelEl('sat')
  const pr = panel ? panel.getBoundingClientRect() : shownRects.sat
  if (!pr) return
  const particles = buildTransformParticles({
    fromRect: menuRect,
    toRect: { left: pr.left, top: pr.top, width: pr.width, height: pr.height },
    count: darkroom.perfLevel === 'eco' ? Math.max(16, Math.round(FLOAT_MORPH_PARTICLES * 0.5)) : FLOAT_MORPH_PARTICLES,
    seed: 733 + seq * 13,
  })
  pushSlipGroup({ key: 'theme', mode: 'morph-out', particles, side: 'menu', pulse: null, ttl: floatInMs() + 100 })
}

/* ---------- 全局指针事件（rAF 节流）：拖拽 / 自动隐藏 / 关闭弹层 ---------- */
let globalMoveRaf = 0
let pendingGlobalMove = null
/** 光束牵引（反向召回）用于连接鼠标位置的能量束起点 */
const slipLastPointer = { x: 0, y: 0, has: false }
function onGlobalPointerMove(e) {
  slipLastPointer.x = e.clientX
  slipLastPointer.y = e.clientY
  slipLastPointer.has = true
  if (darkroom.focusMode && !railDrag && !rootDrag && !dragState && !themeBtnDrag) return
  pendingGlobalMove = e
  if (globalMoveRaf) return
  globalMoveRaf = requestAnimationFrame(processGlobalPointerMove)
}
function processGlobalPointerMove() {
  globalMoveRaf = 0
  const e = pendingGlobalMove
  pendingGlobalMove = null
  if (!e) return
  if (railDrag) {
    const dx = e.clientX - railDrag.sx
    const dy = e.clientY - railDrag.sy
    if (!railDrag.moved && Math.hypot(dx, dy) > 6) {
      const el = railDrag.el
      const stage = el.querySelector('.star-stage')
      const sr = stage ? stage.getBoundingClientRect() : el.getBoundingClientRect()
      const h = Math.min(580, window.innerHeight)
      const offsetY = h / 2 + 20 - 255
      const left0 = clamp(sr.left - 14, 0, Math.max(0, window.innerWidth - 60))
      const top0 = clamp(sr.top - offsetY, 0, Math.max(0, window.innerHeight - h))
      el.classList.add('rail-floating')
      railFloating.value = true
      el.style.position = 'fixed'
      el.style.left = left0 + 'px'
      el.style.top = top0 + 'px'
      el.style.height = h + 'px'
      el.style.transform = 'none'
      railDrag.moved = true
      railDrag.anchorX = e.clientX
      railDrag.anchorY = e.clientY
      railDrag.baseLeft = left0
      railDrag.baseTop = top0
      railDrag.h = h
      railDrag.w = Math.max(60, Math.min(268, el.offsetWidth || 60))
    }
    if (railDrag.moved) {
      const el = railDrag.el
      const nx = clamp(railDrag.baseLeft + (e.clientX - railDrag.anchorX), 0, Math.max(0, window.innerWidth - Math.min(railDrag.w, window.innerWidth)))
      const ny = clamp(railDrag.baseTop + (e.clientY - railDrag.anchorY), 0, Math.max(0, window.innerHeight - railDrag.h))
      el.style.left = nx + 'px'
      el.style.top = ny + 'px'
      suppressNavClick = true
      scheduleMeasure()
    }
  }
  if (rootDrag) {
    const dx = e.clientX - rootDrag.sx
    const dy = e.clientY - rootDrag.sy
    if (!rootDrag.moved && Math.hypot(dx, dy) > 5) {
      rootDrag.moved = true
      const el = rootDrag.el
      el.style.position = 'fixed'
      el.style.left = rootDrag.ox + 'px'
      el.style.top = rootDrag.oy + 'px'
      el.style.right = 'auto'
      el.style.bottom = 'auto'
      el.style.transform = 'none'
      el.classList.add('is-dragging')
    }
    if (rootDrag.moved) {
      const el = rootDrag.el
      const nx = clamp(rootDrag.ox + dx, 0, Math.max(0, window.innerWidth - rootDrag.w))
      const ny = clamp(rootDrag.oy + dy, 0, Math.max(0, window.innerHeight - rootDrag.h))
      el.style.left = nx + 'px'
      el.style.top = ny + 'px'
      if (slipped[rootDrag.key]) { slipped[rootDrag.key] = false; slippingOut[rootDrag.key] = false; returning[rootDrag.key] = false }
    }
  }
  if (dragState) {
    const dx = e.clientX - dragState.sx
    const dy = e.clientY - dragState.sy
    if (Math.hypot(dx, dy) > 4) dragState.moved = true
    if (dragState.moved) {
      const el = dragState.el
      const w = Math.min(dragState.w || 60, window.innerWidth)
      const h = Math.min(dragState.h || 40, window.innerHeight)
      el.style.left = clamp(dragState.ox + dx, 0, Math.max(0, window.innerWidth - w)) + 'px'
      el.style.top = clamp(dragState.oy + dy, 0, Math.max(0, window.innerHeight - h)) + 'px'
      if (dragState.key === 'rail') scheduleMeasure()
    }
  }
  if (themeBtnDrag) {
    const d = themeBtnDrag
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) > 6) {
      d.moved = true
      const el = d.el
      el.style.position = 'fixed'
      el.style.left = d.ox + 'px'
      el.style.top = d.oy + 'px'
      el.style.right = 'auto'
      el.style.bottom = 'auto'
      el.style.transform = 'none'
      el.classList.add('is-dragging')
      if (slipped.sat) { slipped.sat = false; slippingOut.sat = false; returning.sat = false }
    }
    if (d.moved) {
      d.el.style.left = clamp(d.ox + dx, 0, Math.max(0, window.innerWidth - d.w)) + 'px'
      d.el.style.top = clamp(d.oy + dy, 0, Math.max(0, window.innerHeight - d.h)) + 'px'
    }
  }
  if (themeMenuOpen.value && !themeMorph.menuIn && !isAnyDragging()) {
    if (pointerInThemeRegion(e)) {
      if (themeCloseTimer) { clearTimeout(themeCloseTimer); themeCloseTimer = 0 }
    } else if (!themeCloseTimer) {
      scheduleThemeMenuClose()
    }
  }
  if (guideAssist.value) checkGuideAuto(e)
}

function onGlobalPointerUp() {
  if (railDrag) {
    const d = railDrag
    railDrag = null
    if (d.moved) {
      const el = d.el
      const l = parseFloat(el.style.left) || 0
      const t = parseFloat(el.style.top) || 0
      savePanelPosition('rail', l, t)
      suppressNavClick = true
      addShellTimer(() => { suppressNavClick = false }, 0)
      scheduleMeasure(120)
    }
  }
  if (rootDrag) {
    const d = rootDrag
    rootDrag = null
    d.el?.classList.remove('is-dragging')
    if (d.moved) {
      const el = d.el
      const l = parseFloat(el.style.left) || 0
      const t = parseFloat(el.style.top) || 0
      if (d.key === 'rail') {
        d.el.classList.add('rail-floating')
        railFloating.value = true
      }
      savePanelPosition(d.key, l, t)
      updateShownRects()
      if (d.key === 'rail') scheduleMeasure(120)
    }
  }
  if (dragState) {
    const d = dragState
    dragState = null
    if (d.moved) {
      const el = d.el
      const l = parseFloat(el.style.left) || 0
      const t = parseFloat(el.style.top) || 0
      savePanelPosition(d.key, l, t)
      if (d.key === 'rail') { el.classList.add('rail-floating'); railFloating.value = true }
      updateShownRects()
      if (d.key === 'rail') scheduleMeasure(120)
    }
  }
  if (themeBtnDrag) {
    const d = themeBtnDrag
    themeBtnDrag = null
    d.el.classList.remove('is-dragging')
    if (d.moved) {
      suppressThemeClick = true
      const l = parseFloat(d.el.style.left) || d.ox
      const t = parseFloat(d.el.style.top) || d.oy
      savePanelPosition('sat', l, t)
      updateShownRects()
      addShellTimer(() => { suppressThemeClick = false }, 80)
    }
  }
}

/* ---------- 星尘：仅星链展开时运行；收起时静态一帧（空闲 0 rAF） ---------- */
const dustStart = performance.now()
let dustRaf = 0
let dustLast = 0
let dustColorsCache = null
let dustColorsAt = 0
function isReducedMotion() {
  try { return !!(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (_) { return false }
}
function getDustColors() {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (!dustColorsCache || now - dustColorsAt > 1500) {
    let sig = '#00f0d4'
    let acc = ''
    try {
      const cs = getComputedStyle(document.documentElement)
      sig = cs.getPropertyValue('--signal').trim() || '#00f0d4'
      acc = cs.getPropertyValue('--accent2').trim() || sig
    } catch (_) { acc = sig }
    dustColorsCache = { sig, acc }
    dustColorsAt = now
  }
  return dustColorsCache
}
function drawDust(phase) {
  const c = dustEl.value
  if (!c) return
  const x = c.getContext && c.getContext('2d')
  if (!x) return
  const compact = !railOpen.value
  x.clearRect(0, 0, 268, 510)
  const { sig, acc } = getDustColors()
  for (let i = 0; i < 48; i++) {
    const px = compact
      ? 3 + ((i * 43) % 13) + Math.sin(phase * 0.6 + i) * 2
      : 6 + ((i * 43) % 256) + Math.sin(phase * 0.6 + i) * 8
    const py = 8 + ((i * 61) % 494) + Math.cos(phase * 0.45 + i) * 10
    x.globalAlpha = 0.12 + 0.46 * Math.abs(Math.sin(phase * 1.2 + i * 1.7))
    x.fillStyle = i % 4 ? sig : acc
    const sz = i % 7 === 0 ? 3.2 : i % 3 === 0 ? 2.2 : 1.4
    x.fillRect(px - sz / 2, py - sz / 2, sz, sz)
  }
  x.globalAlpha = 1
}
function clearDustCanvas() {
  try { dustEl.value?.getContext?.('2d')?.clearRect(0, 0, 268, 510) } catch (_) {}
}
function dustActive() {
  return railOpen.value && !document.hidden && !hiddenPanels.value.rail && !isPlain.value && !darkroom.focusMode
}
function dustLoop(t) {
  dustRaf = 0
  if (!railOpen.value) {
    if (!document.hidden && !hiddenPanels.value.rail && !isPlain.value && !darkroom.focusMode) drawDust(0)
    return
  }
  if (!dustActive()) return
  const interval = darkroom.perfLevel === 'eco' ? 110 : 42
  if (t - dustLast >= interval) { dustLast = t; drawDust((t - dustStart) / 1000) }
  dustRaf = requestAnimationFrame(dustLoop)
}
function startDust() {
  if (dustRaf || document.hidden || hiddenPanels.value.rail || isPlain.value || darkroom.focusMode) return
  if (!railOpen.value) { drawDust(0); return }
  dustRaf = requestAnimationFrame(dustLoop)
}
function stopDust(keepStatic = false) {
  if (dustRaf) cancelAnimationFrame(dustRaf)
  dustRaf = 0
  if (keepStatic && !isPlain.value && !darkroom.focusMode && !hiddenPanels.value.rail) drawDust(0)
  else clearDustCanvas()
}
function onVisibilityChange() {
  if (document.hidden) {
    stopDust()
  } else if (dustActive()) {
    startDust()
  } else if (!isPlain.value && !darkroom.focusMode && !hiddenPanels.value.rail) {
    drawDust(0)
  }
}

/* ---------- 新手引导 / 登录引导：定位、自动淡出、按会话展示一次 ---------- */
function scheduleHintPosition() {
  nextTick(() => updateHintPosition())
}
function updateHintPosition() {
  if (!darkroom.welcomeVisible) return
  const btn = satEl.value?.querySelector?.('[data-darkroom-theme-btn]')
  if (!btn) return
  const r = btn.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  // 以提示真实宽度定位（含箭头），并将整块限制在视口内，避免过渡期间按钮坐标偏移导致溢出
  const measured = hintEl.value?.getBoundingClientRect?.().width || 0
  const hw = clamp(Math.round(measured) || 286, 180, Math.max(180, vw - 16))
  let left = r.left - hw - 34
  let top = r.top + r.height / 2 - 20
  let below = false
  if (left < 8) {
    below = true
    left = 8
    top = r.bottom + 14
  }
  left = clamp(left, 8, Math.max(8, vw - hw - 8))
  top = clamp(top, 8, Math.max(8, vh - 64))
  hintBelow.value = below
  hintPos.left = `${Math.round(left)}px`
  hintPos.top = `${Math.round(top)}px`
}
/* 登录/路由切换时右上角坞有滑入过渡：在稳定前后多次复测，保证提示最终贴合按钮且在视口内 */
function scheduleHintSettle() {
  for (const ms of [0, 120, 260, 440, 680]) addShellTimer(updateHintPosition, ms)
}
function ensureHintTimer() {
  if (hintTimer) return
  hintTimer = setTimeout(() => {
    hintTimer = 0
    dismissHint()
  }, HINT_DURATION_MS)
}
function showHint(kind) {
  const k = kind || 'first-visit'
  // 朴素主题：不渲染引导胶囊浮层，改为主题坞暗房色聚光虚影呼吸闪烁 5s（5s 后仍按引导流程收隐至边缘把手）
  if (isPlain.value) startPlainGuide()
  else stopPlainGuide()
  darkroom.welcomeKind = k
  darkroom.welcomeVisible = true
  if (hintTimer) { clearTimeout(hintTimer); hintTimer = 0 }
  ensureHintTimer()
  beginGuideHold()
  scheduleHintPosition()
  scheduleHintSettle()
}
function dismissHint() {
  if (hintTimer) { clearTimeout(hintTimer); hintTimer = 0 }
  if (!guideSlippedByHold) {
    clearGuideHoldTimer()
    satGuideHold.value = false
  }
  stopPlainGuide()
  if (darkroom.welcomeVisible || darkroom.welcomeKind) dismissWelcome(darkroom.welcomeKind || undefined)
}
function consumeLoginHint() {
  if (!shouldShowLoginHint(getLoginHintState())) return
  markLoginHintShown()
  if (darkroom.focusMode || darkroom.boardOpen || themeMenuOpen.value || userMenuOpen.value) return
  showHint('login')
}
function initHintOnMount() {
  if (shouldShowLoginHint(getLoginHintState())) {
    consumeLoginHint()
    return
  }
  if (darkroom.welcomeVisible) {
    if (!darkroom.welcomeKind) darkroom.welcomeKind = 'first-visit'
    if (isPlain.value) startPlainGuide()
    else stopPlainGuide()
    ensureHintTimer()
    beginGuideHold()
    scheduleHintPosition()
    scheduleHintSettle()
  }
}
watch(hintHidden, (hidden) => { if (hidden) dismissHint() })
watch(() => [isPlain.value, darkroom.themeKey], () => {
  if (!isPlain.value) stopPlainGuide()
  scheduleHintPosition()
})
watch(() => darkroom.welcomeVisible, (v) => {
  if (v) { ensureHintTimer(); beginGuideHold(); scheduleHintPosition(); scheduleHintSettle() }
})

/* ---------- 键盘：F 切换专注（带触发保护）/ Esc 关闭搜索·菜单·退出专注·关闭引导 ---------- */
function onGlobalKeydown(e) {
  if (shouldTriggerFocusShortcut(e, {
    isPlain: isPlain.value,
    focusMode: darkroom.focusMode,
    searchOpen: searchOpen.value,
    menuOpen: themeMenuOpen.value || settingsOpen.value || userMenuOpen.value,
    boardOpen: darkroom.boardOpen || !!document.querySelector('[data-board-editor]'),
    dialogOpen: typeof document !== 'undefined' && !!document.querySelector('[role="dialog"], .modal, .confirm-dialog'),
    composing: e.isComposing,
  })) {
    e.preventDefault()
    toggleFocus()
    return
  }
  // Alt+Q：快速展示顶部悬浮窗并聚焦搜索框，可直接输入内容检索
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'q' || e.key === 'Q' || e.code === 'KeyQ')) {
    e.preventDefault()
    if (darkroom.focusMode) setFocusMode(false)
    closeThemeMenu(); closeSettingsMenu(); closeUserMenu()
    ensurePanelVisible('cmd')
    nextTick(() => {
      searchInputEl.value?.focus?.()
      onSearchFocus()
    })
    return
  }
  // Alt+M：快速展示菜单栏（暗房展开星链侧栏；朴素显示侧栏目录）
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) {
    e.preventDefault()
    if (darkroom.focusMode) setFocusMode(false)
    closeThemeMenu(); closeSettingsMenu(); closeUserMenu()
    revealRail()
    return
  }
  if (e.key !== 'Escape') return
  if (darkroom.welcomeVisible) dismissHint()
  if (searchOpen.value) { closeSearch(); return }
  if (isMobileViewport() && (railOpen.value || subOpen.value)) {
    closeMobileRail()
    return
  }
  if (themeMenuOpen.value || settingsOpen.value || userMenuOpen.value) {
    clearThemeHoverTimers()
    closeThemeMenu()
    closeSettingsMenu()
    closeUserMenu()
    return
  }
  if (darkroom.focusMode) { setFocusMode(false); return }
}

/* ---------- 点击外部 / 关闭菜单 / 关闭引导 ---------- */
function onDocPointerDown(e) {
  const t = e.target
  if (darkroom.welcomeVisible) dismissHint()
  if (!t || !t.closest) return
  // 小屏移动菜单：点击菜单栏外的任意区域收起菜单；点击菜单栏内空白区域也收起
  if (isMobileViewport() && (railOpen.value || subOpen.value) && !isPlain.value) {
    const onMenuBtn = !!t.closest('[data-darkroom-mobile-menu], [data-darkroom-plain-wake], [data-darkroom-rail-wake]')
    if (!onMenuBtn) {
      const inRail = !!t.closest('[data-darkroom-rail]')
      const onRailItem = !!t.closest('.spine-btn, .rail-sub, .sub-item, .star-grip')
      if (!inRail || !onRailItem) closeMobileRail()
    }
  }
  if (t.closest('[data-darkroom-cmd]')) {
    // 点击输入框/按钮不强制关闭搜索，保持胶囊交互
  } else if (searchOpen.value) {
    closeSearch()
  }
  const themeWasOpen = themeMenuOpen.value
  if (themeMenuOpen.value && !t.closest('.theme-menu') && !t.closest('.theme-menu-bridge') && !t.closest('[data-darkroom-theme-btn]')) {
    // 点击外部关闭主题矩阵：矩阵碎散为光粒子并自动浮现原悬浮窗（无需等待鼠标移出）
    closeThemeMenu({ resurface: false })
  }
  if (settingsOpen.value && !t.closest('.settings-menu') && !t.closest('[data-darkroom-settings-btn]')) {
    closeSettingsMenu()
  }
  if (userMenuOpen.value && !t.closest('.user-menu') && !t.closest('[data-darkroom-user]')) {
    closeUserMenu()
  }
  for (const key of ['cmd', 'sat', 'tm']) {
    const insidePanel = !!t.closest(`[data-darkroom-${key}]`) || !!t.closest(`[data-darkroom-handle="${key}"]`)
    const insideSatPopup = key === 'sat' && !!(
      t.closest('.theme-menu') || t.closest('.theme-menu-bridge') || t.closest('.settings-menu') || t.closest('.user-menu')
    )
    if (key === 'sat' && themeWasOpen) {
      // 主题矩阵刚被外部点击关闭：主题坞已由矩阵光粒子聚合浮现，不再二次消散
      continue
    }
    if (insidePanel || insideSatPopup) {
      if (key !== 'sat' || !themeMorph.satHidden) ensurePanelVisible(key)
      continue
    }
    // 悬浮窗只在鼠标点击其区域外部时才收起（不因移出/不悬停而消失）
    if (!floatAutoKeys().includes(key)) continue
    if (!floatAutoActive.value) continue
    if (slipped[key] || darkroom.hiddenPanels[key]) continue
    if (key === 'cmd' && (searchOpen.value || document.activeElement === searchInputEl.value)) continue
    if (key === 'sat' && (themeMenuOpen.value || settingsOpen.value || userMenuOpen.value)) continue
    if (dragState || rootDrag || themeBtnDrag) continue
    slipPanel(key)
  }
}

/* ---------- resize：位置收敛 + 装饰重算 + 引导/把手坐标收敛 ---------- */
let resizeTimer = 0
function onWindowResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    resizeTimer = 0
    applyPanelPositions()
    scheduleMeasure()
    viewportTick.value += 1
    updateHintPosition()
    stopCrack(true)
    if (typeof window !== 'undefined' && window.innerWidth <= 900) cancelGuideAssist()
    if (guideAssist.value && slipped.sat) {
      const el = satEl.value
      if (el) {
        const r = el.getBoundingClientRect()
        shownRects.sat = rectSnapshot(r)
      }
    }
  }, 80)
}

/* ---------- 滚动 / 字体加载后重算装饰 ---------- */
function onAnyScroll() { if (railOpen.value || darkroom.panelPositions.rail) scheduleMeasure() }

watch(() => hiddenPanels.value.rail, (hidden) => {
  if (hidden) {
    stopDust()
    if (themeMenuOpen.value) closeThemeMenu()
  } else if (railOpen.value) startDust()
  else if (!isPlain.value && !darkroom.focusMode) drawDust(0)
})
watch(isPlain, (plain) => {
  stopCrack(true)
  if (!plain) stopPlainGuide()
  if (plain) {
    // 进入朴素主题：仅主题坞参与点击外部收起，清理其它两个不存在浮窗的消散状态
    for (const key of ['cmd', 'tm']) {
      clearSlipKeyTimers(key)
      slipped[key] = false; slippingOut[key] = false; returning[key] = false; slipLocks[key] = null
    }
    stopDust()
  } else if (railOpen.value) {
    startDust()
  } else {
    drawDust(0)
  }
  nextTick(() => { applyPanelPositions(); scheduleMeasure(); updateHintPosition() })
  scheduleHintPosition()
})
watch(() => darkroom.focusMode, (on) => {
  if (on) {
    stopDust()
    hideThemeToast()
    clearThemeHoverTimers()
    stopCrack(true)
    cancelGuideAssist()
    stopPlainGuide()
    closeThemeMenu(); closeSettingsMenu(); closeUserMenu()
  } else {
    if (railOpen.value) startDust()
    else if (!isPlain.value && !hiddenPanels.value.rail) drawDust(0)
    nextTick(() => { applyPanelPositions(); scheduleMeasure(); updateHintPosition() })
    scheduleHintPosition()
  }
})
watch(() => darkroom.panelPositions, () => {
  if (!dragState && !railDrag && !rootDrag) { applyPanelPositions(); updateHintPosition() }
}, { deep: true })
watch(() => railOpen.value, (open) => {
  scheduleMeasure()
  scheduleMeasure(380)
  if (open) {
    if (!isPlain.value && !darkroom.focusMode && !hiddenPanels.value.rail) startDust()
  } else {
    stopDust(true)
  }
})
watch(() => darkroom.boardOpen, (open) => {
  if (open) { dismissHint(); hideThemeToast(); closeUserMenu() }
})
watch(() => auth.isLoggedIn, () => { consumeLoginHint(); scheduleHintSettle() })
watch(() => route.fullPath, () => {
  syncActive()
  cancelGuideAssist()
  stopPlainGuide()
  stopCrack(true)
  subOpen.value = false
  hoverIndex.value = -1
  clearThemeHoverTimers()
  closeThemeMenu(); closeSettingsMenu(); closeUserMenu()
  if (typeof window !== 'undefined' && window.innerWidth <= 900) {
    railOpen.value = false
    darkroom.railOpen = false
  }
  if (route.path === '/') unshipAll()
  consumeLoginHint()
  nextTick(() => {
    measureDecor()
    updateHintPosition()
    scheduleHintSettle()
    // 进入解码动效：切换模块时文字收敛
    addShellTimer(() => fx.decodeNow(), 40)
  })
})

/* ---------- 生命周期 ---------- */
function onStreamFontsReady() { scheduleMeasure(); updateHintPosition() }
onMounted(() => {
  // 初始化主题（首次访问默认 plain 且不写入 localStorage）
  initDarkroom()
  syncActive()
  resetDecorPoints()
  drawDust(0)
  nextTick(() => {
    applyPanelPositions()
    measureDecor()
    updateShownRects()
    initHintOnMount()
  })
  window.addEventListener('pointermove', onGlobalPointerMove, { passive: true })
  window.addEventListener('pointerup', onGlobalPointerUp, { passive: true })
  window.addEventListener('pointercancel', onGlobalPointerUp, { passive: true })
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('resize', onWindowResize, { passive: true })
  window.addEventListener('scroll', onAnyScroll, true)
  window.addEventListener('pointerdown', onDocPointerDown, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(onStreamFontsReady).catch(() => {})
  }
  if (typeof window !== 'undefined') {
    window.__darkroomFx = fx
    window.__darkroomShellDebug = () => ({
      dustRaf,
      globalMoveRaf,
      measureRaf,
      themeMenuOpen: themeMenuOpen.value,
      settingsOpen: settingsOpen.value,
      userMenuOpen: userMenuOpen.value,
      hintVisible: darkroom.welcomeVisible,
      hintKind: darkroom.welcomeKind,
      toastVisible: toast.visible,
      toastKey: toast.key,
      slipped: { ...slipped },
      crackActive: crackState.progress > 0,
      crackProgress: Math.round(crackState.progress * 1000) / 1000,
      crackRaf: crackState.raf,
      hoveredThemeKey: hoveredThemeKey.value,
      hoverProgress: hoverThemeProgress.value,
      previewKey: darkroom.previewKey,
      guidedHandle: !!(guideAssist.value && slipped.sat),
      guideAssist: guideAssist.value,
      satGuideHold: satGuideHold.value,
      scenePulse: scenePulseOn.value,
      scenePulseStyle: { ...scenePulseStyle },
      themeShift: themeShift.active,
      themeShiftColor: themeShift.color,
      plainGuide: plainGuideOn.value,
      slipFx: {
        seq: slipFx.seq,
        groups: slipFx.groups.map((g) => ({
          key: g.key,
          mode: g.mode,
          side: g.side,
          style: g.style || '',
          particles: g.particles.length,
          pulse: !!g.pulse,
          pulseStyle: g.pulseStyle ? { ...g.pulseStyle } : null,
        })),
      },
      slipLocks: { cmd: !!slipLocks.cmd, tm: !!slipLocks.tm, sat: !!slipLocks.sat },
      floatAutoActive: floatAutoActive.value,
      floatSlipOutMs: floatOutMs(),
      floatSlipInMs: floatInMs(),
      floatPulseDelayMs: FLOAT_PULSE_DELAY_MS,
      floatPulseMs: FLOAT_PULSE_MS,
      floatSlipParticles: slipParticleCount(),
      floatParams: { ...floatParams() },
      floatStyle: floatParams().style || 'stardust',
      floatPanelStyles: { rail: floatStyleFor('rail'), cmd: floatStyleFor('cmd'), tm: floatStyleFor('tm'), sat: floatStyleFor('sat') },
      floatHandleSizes: { ...FLOAT_HANDLE_SIZES },
      floatHandleHitPad: FLOAT_HANDLE_HIT_PAD,
      returning: { ...returning },
      slippingOut: { ...slippingOut },
      themeMorph: { ...themeMorph },
      toastTotalMs: toast.totalMs,
      toastTiming: { inMs: toast.inMs, outMs: toast.outMs },
      wormholeRaf,
      themeBtnDragging: !!themeBtnDrag,
    })
  }
})
onUnmounted(() => {
  stopDust()
  clearWormhole(false)
  stopCrack(true)
  clearGuideHoldTimer()
  if (guideSlipTimer) { clearTimeout(guideSlipTimer); guideSlipTimer = 0 }
  if (scenePulseTimer) { clearTimeout(scenePulseTimer); scenePulseTimer = 0 }
  if (beamRetryTimer) { clearTimeout(beamRetryTimer); beamRetryTimer = 0 }
  if (themeShiftTimer) { clearTimeout(themeShiftTimer); themeShiftTimer = 0 }
  if (wormholeRestoreTimer) { clearTimeout(wormholeRestoreTimer); wormholeRestoreTimer = 0 }
  if (plainGuideTimer) { clearTimeout(plainGuideTimer); plainGuideTimer = 0 }
  plainGuideOn.value = false
  clearSlipFx()
  themeShift.active = false
  scenePulseOn.value = false
  themeBtnDrag = null
  clearTimeout(closeTimer)
  clearTimeout(docsDebounce)
  clearTimeout(resizeTimer)
  clearTimeout(hintTimer); hintTimer = 0
  clearTimeout(themeHoverTimer); themeHoverTimer = 0
  clearTimeout(themeCloseTimer); themeCloseTimer = 0
  hideThemeToast()
  clearThemeHoverTimers()
  clearShellTimers()
  clearThemeMorphTimers()
  for (const key of ['cmd', 'sat', 'tm']) {
    clearSlipKeyTimers(key)
    slipLocks[key] = null
  }
  if (globalMoveRaf) { cancelAnimationFrame(globalMoveRaf); globalMoveRaf = 0 }
  if (measureRaf) { cancelAnimationFrame(measureRaf); measureRaf = 0 }
  pendingGlobalMove = null
  window.removeEventListener('pointermove', onGlobalPointerMove)
  window.removeEventListener('pointerup', onGlobalPointerUp)
  window.removeEventListener('pointercancel', onGlobalPointerUp)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('resize', onWindowResize)
  window.removeEventListener('scroll', onAnyScroll, true)
  window.removeEventListener('pointerdown', onDocPointerDown)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (typeof window !== 'undefined' && window.__darkroomFx === fx) delete window.__darkroomFx
  if (typeof window !== 'undefined' && window.__darkroomShellDebug) delete window.__darkroomShellDebug
})

</script>

<style scoped>
/* 外壳视觉全部由 src/assets/darkroom-theme.css 提供 */
</style>
