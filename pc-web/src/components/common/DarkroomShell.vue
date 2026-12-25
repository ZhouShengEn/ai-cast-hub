<template>
  <div class="darkroom-root" :class="{ 'is-plain': isPlain, 'is-focus': darkroom.focusMode, 'is-theme-switching': darkroom.themeSwitching }" data-darkroom-root :data-perf-level="darkroom.perfLevel">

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
      @pointerenter="openRail"
      @pointerleave="scheduleCloseRail"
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
          @pointerenter="onModuleEnter(item, i)"
          @pointerleave="onModuleLeave(i)"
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
      <div class="tm-plain" :class="{ sel: darkroom.themeKey === 'plain', 'is-preview': darkroom.previewKey === 'plain' }" data-ti="1" @mouseenter="onThemeCardEnter('plain')" @mouseleave="onThemeCardLeave('plain')" @click="chooseTheme('plain', $event)">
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
            @mouseenter="onThemeCardEnter(t.k)"
            @mouseleave="onThemeCardLeave(t.k)"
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
      @pointerenter="onThemeMenuEnter"
      @pointermove="onThemeMenuEnter"
      @pointerleave="onThemeMenuLeave"
    ></div>

    <!-- 特效与性能设置 -->
    <div v-if="settingsOpen" class="settings-menu on" data-darkroom-settings @pointerdown.stop>
      <div class="tm-head"><span>特效设置 / FX CONTROLS</span><span>即时生效 · 自动保存</span></div>
      <div v-for="row in fxRows" :key="row.key" class="set-row">
        <div><div class="set-name">{{ row.name }}</div><div class="set-desc">{{ row.desc }}</div></div>
        <button type="button" class="toggle" :class="{ on: darkroom.fx[row.key] }" :data-fx="row.key" @click="toggleFx(row.key)"></button>
      </div>
      <div class="set-row">
        <div><div class="set-name">悬浮窗自动隐藏滑出</div><div class="set-desc">顶部胶囊 / 底部遥测 / 右上角坞，移开自动滑出，靠近边缘滑入（首页 HOME 固定展示）</div></div>
        <button type="button" class="toggle" :class="{ on: darkroom.floatAutoHide }" data-float-auto @click="toggleFloatAutoHide"></button>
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
      :style="h.style"
      :aria-label="h.label"
      :title="h.label"
      @pointerenter="onHandleEnter(h.key)"
      @focus="onHandleEnter(h.key)"
      @click="onHandleActivate(h.key)"
    >
      <span class="handle-mark" aria-hidden="true"></span>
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

    <!-- 悬浮窗消散/聚合光粒子层：曲线路径收束至最近行程侧边栏 + 入口低亮度脉冲光环（1s） -->
    <template v-for="g in slipFx.groups" :key="g.id">
      <div
        class="slip-fx-layer"
        :data-slip-fx="g.key"
        :data-slip-fx-mode="g.mode"
        :data-slip-fx-seq="g.id"
        :data-slip-target-side="g.side || ''"
        aria-hidden="true"
      >
        <i
          v-for="p in g.particles"
          :key="p.id"
          class="slip-particle"
          :class="['tone-' + p.tone, { 'has-trail': p.trail }]"
          :style="particleStyle(p)"
        ></i>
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

    <!-- 侧边栏区域悬停：光雾虚影在鼠标当前位置 1s 聚合成实体面板（0–0.25s 聚集 / 0.25–0.6s 清晰 / 0.6–1s 稳定） -->
    <div
      v-if="sidebarGhost.visible"
      class="sidebar-ghost"
      :class="[
        'is-' + sidebarGhost.side,
        'stage-' + sidebarGhost.stage,
        { 'is-locked': sidebarGhost.locked, 'is-ready': !sidebarGhost.locked, 'is-reduced': sidebarGhost.reduced },
      ]"
      :style="{ left: sidebarGhost.x + 'px', top: sidebarGhost.y + 'px', '--sg-seq': sidebarGhost.seq }"
      :data-sidebar-ghost="sidebarGhost.panelKey"
      :data-ghost-stage="sidebarGhost.stage"
      :data-ghost-locked="sidebarGhost.locked ? '1' : '0'"
      :data-ghost-side="sidebarGhost.side"
      @pointerdown.stop
      @pointerenter="onGhostPointerEnter"
      @pointerleave="onGhostPointerLeave"
    >
      <span class="sg-halo" aria-hidden="true"></span>
      <span class="sg-contour" aria-hidden="true"></span>
      <span class="sg-particles" aria-hidden="true">
        <i v-for="p in sidebarGhost.particles" :key="p.id" class="sg-particle" :class="['tone-' + p.tone, { 'has-trail': p.trail }]" :style="particleStyle(p)"></i>
      </span>
      <span class="sg-sweep" aria-hidden="true"></span>
      <div class="sg-panel">
        <div class="sg-head">
          <span class="sg-title">{{ displayedTheme.n }} · 行程面板</span>
          <span class="sg-sub">{{ activeTitle || 'DARKROOM' }}</span>
        </div>
        <div class="sg-nodes" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
        <div class="sg-row">
          <button type="button" class="sg-btn" data-ghost-action="theme" :disabled="sidebarGhost.locked" @click="onGhostAction('theme', $event)">主题矩阵</button>
          <button type="button" class="sg-btn" data-ghost-action="settings" :disabled="sidebarGhost.locked" @click="onGhostAction('settings', $event)">特效设置</button>
        </div>
        <div class="sg-row">
          <button type="button" class="sg-btn" data-ghost-action="search" :disabled="sidebarGhost.locked" @click="onGhostAction('search')">全局搜索</button>
          <button type="button" class="sg-btn" data-ghost-action="focus" :disabled="sidebarGhost.locked" @click="onGhostAction('focus')">专注模式</button>
        </div>
        <div class="sg-foot"><span>{{ deviceStatusText }}</span><span>{{ sidebarGhost.locked ? '聚合中…' : '已就绪' }}</span></div>
      </div>
      <span v-if="sidebarGhost.locked" class="sg-lock" data-ghost-lock aria-disabled="true" title="虚影聚合中，暂不可交互"></span>
    </div>

    <div class="stage-host" :class="{ 'focus-on': darkroom.focusMode }"><slot /></div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  useDarkroom, THEMES, PERF_LEVELS,
  applyTheme, previewTheme as previewThemeKey, cancelThemePreview,
  toggleFx, setPerfMode, togglePanelHidden, savePanelPosition,
  toggleFloatAutoHide, dismissWelcome, setFocusMode, initDarkroom,
  shouldTriggerFocusShortcut, themeToastTimeline, THEME_HOVER,
  shouldOpenThemeMenuOnHover, shouldCloseThemeMenuAfterLeave, shouldShowEdgeHandle,
  shouldShowLoginHint, getLoginHintState, markLoginHintShown,
  getThemeGroups, THEME_WORMHOLE_MS, CRACK_HOVER_MS, GUIDE_BUTTON_HOLD_MS, HINT_DURATION_MS,
  THEME_PULSE_MS, THEME_SHIFT_MS,
  shouldPreviewThemeOnHover, wormholeProgress, crackGrowProgress,
} from '../../composables/useDarkroom'
import { useDarkroomFx } from '../../composables/useDarkroomFx'
import { useSearchData, buildSearchResults, highlightSegments, extractBoardsFromContent } from '../../composables/useGlobalSearch'
import { useAuthStore } from '../../stores/auth'
import { NAV_ITEMS, filterNavItems, findActiveNav } from '../../config/nav'
import {
  buildSlipParticles, buildTransformParticles, buildGhostAggregateParticles,
  particleStyle, pickNearestSidebar,
  FLOAT_HANDLE_SIZES, FLOAT_HANDLE_HIT_PAD,
  FLOAT_SLIP_OUT_MS, FLOAT_SLIP_IN_MS,
  FLOAT_PULSE_DELAY_MS, FLOAT_PULSE_MS,
  FLOAT_GHOST_MS, FLOAT_GHOST_GATHER_MS, FLOAT_GHOST_CLARIFY_MS,
  FLOAT_SLIP_PARTICLES, FLOAT_GHOST_PARTICLES, FLOAT_MORPH_PARTICLES,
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
    if (key === 'cmd') {
      const w = FLOAT_HANDLE_SIZES.cmd.w
      const cx = clamp(r.left + r.width / 2, w / 2 + 4, Math.max(w / 2 + 4, vw - w / 2 - 4))
      out.push({ key, label: '召回顶部搜索胶囊（点击或悬停）', cls: '', style: { left: `${Math.round(cx)}px`, width: `${w}px` } })
    } else if (key === 'tm') {
      const w = FLOAT_HANDLE_SIZES.tm.w
      const cx = clamp(r.left + r.width / 2, w / 2 + 4, Math.max(w / 2 + 4, vw - w / 2 - 4))
      out.push({ key, label: '召回底部遥测条（点击或悬停）', style: { left: `${Math.round(cx)}px`, width: `${w}px` } })
    } else {
      const h = FLOAT_HANDLE_SIZES.sat.h
      const cy = clamp(r.top + r.height / 2, h / 2 + 4, Math.max(h / 2 + 4, vh - h / 2 - 4))
      out.push({ key, label: '召回主题按钮（悬停/点击滑出）', cls: isGuided ? 'is-guide' : '', style: { top: `${Math.round(cy)}px`, height: `${h}px` } })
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

const fxRows = [
  { key: 'trail', name: '鼠标拖尾光束', desc: '指针后方的渐隐光带' },
  { key: 'spotlight', name: '悬停聚光虚影', desc: '卡片跟随鼠标的径向光斑' },
  { key: 'click', name: '点击效果', desc: '光圈、冲击波与粒子爆闪' },
  { key: 'field', name: '粒子信号场', desc: '背景星图与连线' },
  { key: 'tilt', name: '3D 视差倾斜', desc: '舞台随指针微幅透视' },
  { key: 'decode', name: '进入解码动效', desc: '切换模块时文字收敛' },
]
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
function openRail() {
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
function onModuleEnter(item, i) {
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
function onModuleLeave(i) {
  if (hoverIndex.value === i) hoverIndex.value = -1
}
function onModuleClick(item, ev) {
  if (item && item.path && route.path !== item.path) triggerScenePulse(ev)
  subOpen.value = false
  if (typeof window !== 'undefined' && window.innerWidth <= 900) {
    railOpen.value = false
    hoverIndex.value = -1
    darkroom.railOpen = false
    activeModule.value = activeNavItem.value?.path || ''
    scheduleMeasure(320)
  }
}
function runSub(item, ev) { if (item?.path) go(item.path, ev); subOpen.value = false }
function togglePlainExpand() {
  darkroom.plainExpanded = !darkroom.plainExpanded
  if (typeof document !== 'undefined') document.documentElement.style.setProperty('--dr-plain-w', darkroom.plainExpanded ? '236px' : '56px')
}
function runPlainTool(kind) { emit('plain-tool', kind) }
function toggleMobileRail() {
  railOpen.value = !railOpen.value
  darkroom.railOpen = railOpen.value
  if (railOpen.value) { startDust(); scheduleMeasure(360) }
  else {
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
function onThemeCardEnter(key) {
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
    previewThemeKey(key)
    if (prevKey !== key) {
      const cardEl = document.querySelector(`[data-theme-key="${key}"]`) || document.querySelector('.theme-menu .tm-plain')
      playThemeShift(key, cardEl)
    }
  }, THEME_WORMHOLE_MS + 24)
}
function onThemeCardLeave(key) {
  if (hoveredThemeKey.value !== key) return
  stopWormholeCharge()
  hoveredThemeKey.value = ''
  hoverThemeProgress.value = 0
  // 不立即恢复原主题：留出卡片间移动窗口，避免先闪回当前主题再演变到目标主题
  scheduleWormholeRestore(480)
}
const onThemeEnter = onThemeCardEnter
function onThemeMenuEnter() {
  clearThemeHoverTimers()
  cancelWormholeRestore()
  if (!themeMenuOpen.value) openThemeMenu()
}
function onThemeMenuLeave() {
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
  const origin = ev?.currentTarget && typeof ev.currentTarget.getBoundingClientRect === 'function' ? ev.currentTarget : null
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
function togglePanel(key, force) { togglePanelHidden(key, force) }
function showAllPanels() { PANEL_KEYS.forEach((k) => togglePanelHidden(k, false)) }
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
  if (!suppressNavClick) return
  e.preventDefault()
  e.stopPropagation()
  suppressNavClick = false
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
function slipParticleCount() {
  return darkroom.perfLevel === 'eco' ? Math.max(16, Math.round(FLOAT_SLIP_PARTICLES * 0.5)) : FLOAT_SLIP_PARTICLES
}
function pushSlipGroup({ key, mode = 'out', particles, side = '', pulse = null, ttl = FLOAT_SLIP_OUT_MS + 60 }) {
  slipFx.seq += 1
  const id = slipFx.seq
  const group = {
    id,
    key,
    mode,
    side,
    particles,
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
  }, ttl)
  slipFxTimers.add(timer)
  return id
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
          const particles = buildSlipParticles({
            key,
            rect: r,
            vw,
            vh,
            sidebars,
            count: slipParticleCount(),
            seed: 421 + (slipFx.seq + 1) * 37,
            reverse: true,
          })
          const target = pickNearestSidebar(r, sidebars)
          pushSlipGroup({ key, mode: 'in', particles, side: target?.side || '', pulse: null, ttl: FLOAT_SLIP_IN_MS + 120 })
        }
      }
      slipKeyTimer(key, () => { returning[key] = false }, FLOAT_SLIP_IN_MS)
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
  const particles = buildSlipParticles({
    key,
    rect,
    vw,
    vh,
    sidebars,
    count: slipParticleCount(),
    seed: 1337 + (slipFx.seq + 1) * 97,
  })
  const target = pickNearestSidebar(rect, sidebars) || (particles[0] ? { side: '' } : null)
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
    ttl: FLOAT_SLIP_OUT_MS + 120,
  })
  slipped[key] = true
  returning[key] = false
  slippingOut[key] = true
  if (!opts.skipLock) setSlipLock(key, rect)
  // 1s 内禁止点击原悬浮窗区域（遮罩 + pointer-events 禁用），动画结束后解除
  slipKeyTimer(key, () => {
    slippingOut[key] = false
    slipLocks[key] = null
  }, FLOAT_SLIP_OUT_MS)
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

/* ---------- 侧边栏区域悬停：光雾虚影 1s 聚合成实体面板（锁定至稳定后解锁） ---------- */
const GHOST_W = 236
const GHOST_H = 170
const sidebarGhost = reactive({
  visible: false,
  locked: false,
  stage: 0,
  reduced: false,
  x: 0,
  y: 0,
  side: 'left',
  panelKey: 'sat',
  seq: 0,
  particles: [],
})
let ghostLastRect = { left: 0, top: 0, right: GHOST_W, bottom: GHOST_H, width: GHOST_W, height: GHOST_H }
let ghostHideTimer = 0
let ghostSuppressUntil = 0
const ghostTimers = new Set()
function clearGhostTimers() {
  for (const id of ghostTimers) clearTimeout(id)
  ghostTimers.clear()
}
function ghostTimer(fn, ms) {
  const id = setTimeout(() => {
    ghostTimers.delete(id)
    try { fn() } catch (_) {}
  }, ms)
  ghostTimers.add(id)
  return id
}
function pointInRect(r, x, y, pad = 0) {
  return !!r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad
}
function hideSidebarGhost(immediate = false) {
  if (ghostHideTimer) { clearTimeout(ghostHideTimer); ghostHideTimer = 0 }
  clearGhostTimers()
  if (!sidebarGhost.visible) return
  const finish = () => {
    clearGhostTimers()
    sidebarGhost.visible = false
    sidebarGhost.locked = false
    sidebarGhost.stage = 0
    sidebarGhost.particles = []
  }
  if (immediate || sidebarGhost.reduced) finish()
  else ghostHideTimer = setTimeout(() => { ghostHideTimer = 0; finish() }, 160)
}
function ghostPosFor(e, side) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  // 在鼠标当前位置旁侧出现（不遮住指针，避免阻断侧栏自身点击）；平滑吸附并限制在视口内
  const x = side === 'right'
    ? clamp(e.clientX - GHOST_W - 14, 8, Math.max(8, vw - GHOST_W - 8))
    : clamp(e.clientX + 14, 8, Math.max(8, vw - GHOST_W - 8))
  const y = clamp(e.clientY - 22, 8, Math.max(8, vh - GHOST_H - 8))
  return { x, y }
}
function startSidebarGhost(e, sb) {
  const reduced = isReducedMotion()
  const pos = ghostPosFor(e, sb.side)
  sidebarGhost.seq += 1
  sidebarGhost.side = sb.side
  sidebarGhost.reduced = reduced
  sidebarGhost.locked = !reduced
  sidebarGhost.stage = reduced ? 3 : 0
  sidebarGhost.x = pos.x
  sidebarGhost.y = pos.y
  sidebarGhost.panelKey = 'sat'
  sidebarGhost.visible = true
  ghostLastRect = { left: pos.x, top: pos.y, right: pos.x + GHOST_W, bottom: pos.y + GHOST_H, width: GHOST_W, height: GHOST_H }
  sidebarGhost.particles = reduced
    ? []
    : buildGhostAggregateParticles({
        rect: ghostLastRect,
        count: darkroom.perfLevel === 'eco' ? 8 : FLOAT_GHOST_PARTICLES,
        seed: 97 + sidebarGhost.seq * 31,
      })
  clearGhostTimers()
  if (!reduced) {
    // 0–0.25s 粒子聚集/轮廓虚影 → 0.25–0.6s 清晰/流光 → 0.6–1s 稳定并解锁交互
    ghostTimer(() => { if (sidebarGhost.visible) sidebarGhost.stage = 1 }, FLOAT_GHOST_GATHER_MS)
    ghostTimer(() => { if (sidebarGhost.visible) sidebarGhost.stage = 2 }, FLOAT_GHOST_CLARIFY_MS)
    ghostTimer(() => {
      if (!sidebarGhost.visible) return
      sidebarGhost.stage = 3
      sidebarGhost.locked = false
    }, FLOAT_GHOST_MS)
  }
}
function updateSidebarGhostPos(e) {
  if (!sidebarGhost.visible) return
  const pos = ghostPosFor(e, sidebarGhost.side)
  if (Math.abs(pos.x - sidebarGhost.x) > 0.5 || Math.abs(pos.y - sidebarGhost.y) > 0.5) {
    sidebarGhost.x = pos.x
    sidebarGhost.y = pos.y
    ghostLastRect = { left: pos.x, top: pos.y, right: pos.x + GHOST_W, bottom: pos.y + GHOST_H, width: GHOST_W, height: GHOST_H }
  }
}
function ghostAllowed() {
  if (typeof window === 'undefined' || window.innerWidth <= 900) return false
  if (darkroom.focusMode || darkroom.boardOpen) return false
  if (themeMenuOpen.value || settingsOpen.value || userMenuOpen.value || searchOpen.value) return false
  if (railDrag || rootDrag || dragState || themeBtnDrag) return false
  return true
}
function findSidebarAt(x, y) {
  for (const sb of domSidebars()) {
    if (pointInRect(sb.rect, x, y, 0)) return sb
  }
  return null
}
function updateSidebarGhostFromPointer(e) {
  if (!e || typeof e.clientX !== 'number') return
  if (typeof performance !== 'undefined' && performance.now() < ghostSuppressUntil) {
    if (sidebarGhost.visible) hideSidebarGhost()
    return
  }
  if (!ghostAllowed()) {
    if (sidebarGhost.visible) hideSidebarGhost()
    return
  }
  const t = e.target
  if (t && t.closest && t.closest('.sidebar-ghost')) return
  if (t && t.closest && t.closest('[data-darkroom-cmd], [data-darkroom-sat], [data-darkroom-tm], .cmdbar, .sat-dock, .telemetry, .theme-menu, .settings-menu, .user-menu, .cmd-drop')) {
    if (sidebarGhost.visible) hideSidebarGhost()
    return
  }
  const sb = findSidebarAt(e.clientX, e.clientY)
  if (sb) {
    if (!sidebarGhost.visible) startSidebarGhost(e, sb)
    else updateSidebarGhostPos(e)
    return
  }
  if (sidebarGhost.visible && pointInRect(ghostLastRect, e.clientX, e.clientY, 4)) return
  if (sidebarGhost.visible) hideSidebarGhost()
}
function onGhostPointerEnter() {
  if (ghostHideTimer) { clearTimeout(ghostHideTimer); ghostHideTimer = 0 }
}
function onGhostPointerLeave() {}
function onGhostAction(which, ev) {
  if (sidebarGhost.locked) return
  hideSidebarGhost(true)
  if (which === 'theme') {
    ensurePanelVisible('sat')
    const btn = satEl.value?.querySelector?.('[data-darkroom-theme-btn]') || satEl.value
    openThemeMenu({ fromButton: true, originEl: btn })
  } else if (which === 'settings') {
    ensurePanelVisible('sat')
    openSettingsMenu()
  } else if (which === 'search') {
    ensurePanelVisible('cmd')
    nextTick(() => {
      searchInputEl.value?.focus?.()
      onSearchFocus()
    })
  } else if (which === 'focus') {
    toggleFocus()
  }
}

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
    slipKeyTimer('sat', () => { slippingOut.sat = false; slipLocks.sat = null }, FLOAT_SLIP_OUT_MS)
  }
  themeMorphInTimer = setTimeout(() => {
    themeMorphInTimer = 0
    themeMorph.menuIn = false
  }, FLOAT_SLIP_OUT_MS)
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
      count: darkroom.perfLevel === 'eco' ? Math.max(16, Math.round(FLOAT_MORPH_PARTICLES * 0.5)) : FLOAT_MORPH_PARTICLES,
      seed: 311 + seq * 17,
    })
    pushSlipGroup({ key: 'theme', mode: 'morph-in', particles, side: 'menu', pulse: null, ttl: FLOAT_SLIP_OUT_MS + 120 })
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
  }, FLOAT_SLIP_IN_MS)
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
  pushSlipGroup({ key: 'theme', mode: 'morph-out', particles, side: 'menu', pulse: null, ttl: FLOAT_SLIP_IN_MS + 120 })
}

/* ---------- 全局指针事件（rAF 节流）：拖拽 / 自动隐藏 / 关闭弹层 ---------- */
let globalMoveRaf = 0
let pendingGlobalMove = null
function onGlobalPointerMove(e) {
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
  if (!railDrag && !rootDrag && !dragState && !themeBtnDrag) updateSidebarGhostFromPointer(e)
  else if (sidebarGhost.visible) hideSidebarGhost()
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
  if (e.key !== 'Escape') return
  if (darkroom.welcomeVisible) dismissHint()
  if (searchOpen.value) { closeSearch(); return }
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
  if (typeof performance !== 'undefined') ghostSuppressUntil = performance.now() + 420
  if (sidebarGhost.visible && !(t && t.closest && t.closest('.sidebar-ghost'))) hideSidebarGhost(true)
  if (!t || !t.closest) return
  if (t.closest('.sidebar-ghost')) return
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
    hideSidebarGhost(true)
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
  if (open) { dismissHint(); hideThemeToast(); hideSidebarGhost(true); closeUserMenu() }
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
  hideSidebarGhost(true)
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
          particles: g.particles.length,
          pulse: !!g.pulse,
          pulseStyle: g.pulseStyle ? { ...g.pulseStyle } : null,
        })),
      },
      slipLocks: { cmd: !!slipLocks.cmd, tm: !!slipLocks.tm, sat: !!slipLocks.sat },
      floatAutoActive: floatAutoActive.value,
      floatSlipOutMs: FLOAT_SLIP_OUT_MS,
      floatSlipInMs: FLOAT_SLIP_IN_MS,
      floatPulseDelayMs: FLOAT_PULSE_DELAY_MS,
      floatPulseMs: FLOAT_PULSE_MS,
      floatGhostMs: FLOAT_GHOST_MS,
      floatGhostGatherMs: FLOAT_GHOST_GATHER_MS,
      floatGhostClarifyMs: FLOAT_GHOST_CLARIFY_MS,
      floatSlipParticles: FLOAT_SLIP_PARTICLES,
      floatHandleSizes: { ...FLOAT_HANDLE_SIZES },
      floatHandleHitPad: FLOAT_HANDLE_HIT_PAD,
      returning: { ...returning },
      slippingOut: { ...slippingOut },
      sidebarGhost: {
        visible: sidebarGhost.visible,
        locked: sidebarGhost.locked,
        stage: sidebarGhost.stage,
        side: sidebarGhost.side,
        x: Math.round(sidebarGhost.x),
        y: Math.round(sidebarGhost.y),
        particles: sidebarGhost.particles.length,
        reduced: sidebarGhost.reduced,
      },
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
  hideSidebarGhost(true)
  clearGhostTimers()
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
