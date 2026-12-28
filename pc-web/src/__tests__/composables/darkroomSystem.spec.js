// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest'
import {
  THEMES, FX_DEFAULTS, FLOAT_HIDE_DEFAULT, STORAGE_KEYS, SESSION_KEYS, THEME_SWITCH_MS, THEME_PULSE_MS, THEME_SHIFT_MS, darkroom,
  resolveInitialTheme, shouldShowWelcome, applyTheme, previewTheme, cancelThemePreview,
  isPlain, isPreviewing, effectiveThemeKey, toggleFx, setPerfMode,
  setFloatAutoHide, toggleFloatAutoHide, dismissWelcome, setFocusMode, setBoardOpen,
  clearPanelPosition, savePanelPosition, togglePanelHidden, initDarkroom,
  shouldTriggerFocusShortcut, isEditableTarget, themeToastTimeline,
  shouldShowLoginHint, getLoginHintState, markLoginHintPending, markLoginHintShown, clearLoginHint,
  shouldShowEdgeHandle, shouldOpenThemeMenuOnHover, shouldCloseThemeMenuAfterLeave,
  getThemeGroups, shouldPreviewThemeOnHover, wormholeProgress, crackGrowProgress,
} from '../../composables/useDarkroom'
import {
  resolveFxState, computeTiltAngles, isSpotlightTarget, isSpotlightAllowed, SPOTLIGHT_SCOPE,
} from '../../composables/useDarkroomFx'
import {
  fuzzyMatch, highlightSegments, extractBoardsFromContent, buildSearchResults,
} from '../../composables/useGlobalSearch'

describe('DARKROOM 主题首访 / 预览 / 设置持久化（新增逻辑）', () => {
  beforeEach(() => {
    localStorage.clear()
    darkroom.previewKey = null
    darkroom.welcomeVisible = false
    darkroom.focusMode = false
    darkroom.boardOpen = false
    applyTheme('darkroom', false, false)
    setPerfMode('auto')
    Object.assign(darkroom.fx, FX_DEFAULTS)
    darkroom.hiddenPanels = {}
    darkroom.panelPositions = {}
  })

  it('首次访问（无主题记录）默认暗房主题；有记录按已选进入', () => {
    expect(resolveInitialTheme(null)).toBe('darkroom')
    expect(resolveInitialTheme(undefined)).toBe('darkroom')
    expect(resolveInitialTheme('')).toBe('darkroom')
    expect(resolveInitialTheme('not-a-theme')).toBe('darkroom')
    for (const t of THEMES) expect(resolveInitialTheme(t.k)).toBe(t.k)
    expect(shouldShowWelcome(null, false)).toBe(true)
    expect(shouldShowWelcome('darkroom', false)).toBe(false)
    expect(shouldShowWelcome(null, true)).toBe(false)
  })

  it('悬停预览：实时切换界面但不改已应用主题与 localStorage，移出恢复', () => {
    applyTheme('aurora', false, false)
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBeNull()
    previewTheme('ocean')
    expect(darkroom.previewKey).toBe('ocean')
    expect(darkroom.themeKey).toBe('aurora')
    expect(effectiveThemeKey.value).toBe('ocean')
    expect(isPreviewing.value).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('ocean')
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBeNull()
    // 预览 plain 时 isPlain 跟随变化
    previewTheme('plain')
    expect(isPlain.value).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('plain')
    // 非法 key 忽略
    previewTheme('nope')
    expect(darkroom.previewKey).toBe('plain')
    cancelThemePreview()
    expect(darkroom.previewKey).toBeNull()
    expect(isPreviewing.value).toBe(false)
    expect(isPlain.value).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('aurora')
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBeNull()
  })

  it('左键点击才真正应用并持久化，同时清除预览状态', () => {
    applyTheme('darkroom', false, true)
    previewTheme('prism')
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe('darkroom')
    applyTheme('prism', false, true)
    expect(darkroom.themeKey).toBe('prism')
    expect(darkroom.previewKey).toBeNull()
    expect(isPreviewing.value).toBe(false)
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe('prism')
    expect(document.documentElement.dataset.theme).toBe('prism')
  })

  it('initDarkroom 只同步 DOM 主题，不写 localStorage', () => {
    localStorage.clear()
    darkroom.themeKey = 'plain'
    darkroom.previewKey = null
    initDarkroom()
    expect(document.documentElement.dataset.theme).toBe('plain')
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBeNull()
  })

  it('悬浮窗自动隐藏开关默认开启，切换持久化', () => {
    expect(FLOAT_HIDE_DEFAULT).toBe(true)
    setFloatAutoHide(true)
    expect(darkroom.floatAutoHide).toBe(true)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.float))).toEqual({ autoHide: true })
    toggleFloatAutoHide()
    expect(darkroom.floatAutoHide).toBe(false)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.float))).toEqual({ autoHide: false })
    toggleFloatAutoHide()
    expect(darkroom.floatAutoHide).toBe(true)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.float))).toEqual({ autoHide: true })
  })

  it('新手引导关闭记录、专注模式与画板打开状态', () => {
    darkroom.welcomeVisible = true
    dismissWelcome()
    expect(darkroom.welcomeVisible).toBe(false)
    expect(localStorage.getItem(STORAGE_KEYS.welcome)).toBe('1')
    // 重复调用幂等，不重复写入
    localStorage.removeItem(STORAGE_KEYS.welcome)
    dismissWelcome()
    expect(localStorage.getItem(STORAGE_KEYS.welcome)).toBeNull()
    setFocusMode(true)
    expect(darkroom.focusMode).toBe(true)
    setFocusMode(false)
    expect(darkroom.focusMode).toBe(false)
    setBoardOpen(true)
    expect(darkroom.boardOpen).toBe(true)
    setBoardOpen(false)
    expect(darkroom.boardOpen).toBe(false)
  })

  it('位置持久化 / 清除与面板隐藏', () => {
    savePanelPosition('telemetry', 12.4, 33.6)
    expect(darkroom.panelPositions.telemetry).toEqual({ x: 12, y: 34 })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.panels)).telemetry).toEqual({ x: 12, y: 34 })
    clearPanelPosition('telemetry')
    expect(darkroom.panelPositions.telemetry).toBeUndefined()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.panels)).telemetry).toBeUndefined()
    togglePanelHidden('rail', true)
    expect(darkroom.hiddenPanels.rail).toBe(true)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.hide)).rail).toBe(true)
    toggleFx('spotlight')
    expect(darkroom.fx.spotlight).toBe(false)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.fx)).spotlight).toBe(false)
  })
})

describe('特效状态解析与倾斜计算（useDarkroomFx 纯函数）', () => {
  const ALL_ON = { ...FX_DEFAULTS }

  it('全部开启且 balanced：6 项生效，active 为 true', () => {
    const s = resolveFxState({ fx: ALL_ON, level: 'balanced' })
    expect(s).toEqual({ trail: true, spotlight: true, click: true, field: true, tilt: true, decode: true, active: true })
  })

  it('plain / 画板打开 / 页面隐藏 / reduced-motion / 专注模式 任一命中：全部禁用且 active=false', () => {
    for (const patch of [{ plain: true }, { boardOpen: true }, { hidden: true }, { reduce: true }, { focus: true }]) {
      const s = resolveFxState({ fx: ALL_ON, level: 'balanced', ...patch })
      expect(s).toEqual({ trail: false, spotlight: false, click: false, field: false, tilt: false, decode: false, active: false })
    }
  })

  it('eco 档位关闭连续动画（trail/field/tilt），保留 spotlight/click/decode', () => {
    const s = resolveFxState({ fx: ALL_ON, level: 'eco' })
    expect(s).toEqual({ trail: false, spotlight: true, click: true, field: false, tilt: false, decode: true, active: false })
  })

  it('单个开关即时生效，active 仅在 trail/field/tilt 其一开启时为 true', () => {
    const onlyClick = resolveFxState({ fx: { ...ALL_ON, trail: false, field: false, tilt: false }, level: 'balanced' })
    expect(onlyClick.click).toBe(true)
    expect(onlyClick.spotlight).toBe(true)
    expect(onlyClick.decode).toBe(true)
    expect(onlyClick.active).toBe(false)
    const onlyTilt = resolveFxState({ fx: { ...ALL_ON, trail: false, field: false }, level: 'balanced' })
    expect(onlyTilt.tilt).toBe(true)
    expect(onlyTilt.active).toBe(true)
    const allOff = resolveFxState({ fx: { trail: false, spotlight: false, click: false, field: false, tilt: false, decode: false } })
    expect(allOff).toEqual({ trail: false, spotlight: false, click: false, field: false, tilt: false, decode: false, active: false })
  })

  it('3D 视差倾角：中心为 0，四角对称且范围约 ±2°~±3.8°', () => {
    const center = computeTiltAngles(100, 50, 200, 100)
    expect(center.rx).toBeCloseTo(0, 6)
    expect(center.ry).toBeCloseTo(0, 6)
    expect(computeTiltAngles(0, 0, 200, 100)).toEqual({ rx: 1.7, ry: -1.9 })
    expect(computeTiltAngles(200, 100, 200, 100)).toEqual({ rx: -1.7, ry: 1.9 })
    expect(computeTiltAngles(0, 100, 200, 100)).toEqual({ rx: -1.7, ry: -1.9 })
    // 非法尺寸不产生 NaN
    const safe = computeTiltAngles(0, 0, 0, 0)
    expect(Number.isFinite(safe.rx)).toBe(true)
    expect(Number.isFinite(safe.ry)).toBe(true)
  })
})

describe('全局搜索纯函数（模糊匹配 / 高亮 / 画板提取 / 分组结果）', () => {
  it('fuzzyMatch：不区分大小写、空格分词且所有词都需命中', () => {
    expect(fuzzyMatch('DarkRoom 控制台', 'darkroom')).toMatchObject({ matched: true })
    expect(fuzzyMatch('DarkRoom 控制台', 'DARK room')).toMatchObject({ matched: true })
    expect(fuzzyMatch('设计文档', '设计 文档')).toMatchObject({ matched: true })
    expect(fuzzyMatch('设计文档', '设计 画板')).toEqual({ matched: false, score: 0 })
    expect(fuzzyMatch('', 'x')).toEqual({ matched: false, score: 0 })
    expect(fuzzyMatch('任意', '  ')).toEqual({ matched: true, score: 0 })
    // 命中位置越靠前分数越低（排序更优先）
    expect(fuzzyMatch('项目设计', '设计').score).toBe(2)
    expect(fuzzyMatch('设计项目', '设计').score).toBe(0)
  })

  it('highlightSegments：命中段标记 hit 且拼接还原原文', () => {
    const src = 'DarkRoom 主题'
    const segs = highlightSegments(src, 'room 主题')
    expect(segs).toEqual([
      { text: 'Dark', hit: false },
      { text: 'Room', hit: true },
      { text: ' ', hit: false },
      { text: '主题', hit: true },
    ])
    expect(segs.map((s) => s.text).join('')).toBe(src)
    expect(highlightSegments('abc', '')).toEqual([{ text: 'abc', hit: false }])
    const none = highlightSegments('abc', 'zzz')
    expect(none).toEqual([{ text: 'abc', hit: false }])
    // 大小写不敏感匹配
    expect(highlightSegments('Alpha Beta', 'BETA').some((s) => s.hit && s.text === 'Beta')).toBe(true)
  })

  it('extractBoardsFromContent：提取画板标题、标签与索引（与 .md-board 顺序一致）', () => {
    const b1 = { v: 1, nodes: [{ id: 'a', kind: 'root', label: '项目计划' }, { id: 'b', kind: 'node', label: '调研' }], edges: [] }
    const b2 = { v: 1, nodes: [{ id: 'c', kind: 'start', label: '发布流程' }], edges: [], settings: { title: '上线画板' } }
    const content = [
      '# 文档',
      '```aicast-board', JSON.stringify(b1), '```',
      '中间文字',
      '```board', JSON.stringify(b2), '```',
    ].join('\n')
    const boards = extractBoardsFromContent(content)
    expect(boards).toHaveLength(2)
    expect(boards[0]).toMatchObject({ index: 0, title: '项目计划', labels: ['项目计划', '调研'] })
    expect(boards[0].text).toContain('调研')
    expect(boards[1]).toMatchObject({ index: 1, title: '上线画板' })
    expect(extractBoardsFromContent('没有画板的普通文档')).toEqual([])
    // HTML data-board 形式兜底（单引号包裹 JSON）
    const html = `<div class="md-board" data-board='${JSON.stringify(b1)}'></div>`
    const fromHtml = extractBoardsFromContent(html)
    expect(fromHtml).toHaveLength(1)
    expect(fromHtml[0].title).toBe('项目计划')
  })

  it('buildSearchResults：按文档/画板/设备/指令分组、高亮排序、每组截断', () => {
    const docs = [
      { id: 'd1', title: '暗房主题设计', subtitle: '' },
      { id: 'd2', title: '画板使用手册', subtitle: '' },
      { id: 'd3', title: '无关文档', subtitle: '' },
    ]
    const boards = [
      { index: 0, docId: 'd1', docTitle: '暗房主题设计', title: '暗房画板', labels: [], text: '暗房画板 色板' },
      { index: 1, docId: 'd2', docTitle: '画板使用手册', title: '流程图', labels: [], text: '流程图 节点' },
    ]
    const devices = [
      { id: 'v1', name: '暗房投屏设备', subtitle: 'Windows · 在线', online: true },
      { id: 'v2', name: '客厅电视', subtitle: 'Android · 离线', online: false },
    ]
    const commands = [
      { id: 'c1', title: '切换主题', subtitle: '切换暗房主题', keywords: ['主题', 'theme'], run: () => {} },
      { id: 'c2', title: '打开设置', subtitle: '暗房设置', keywords: ['设置'], run: () => {} },
      { id: 'c3', title: '专注模式', subtitle: '进入专注', keywords: ['专注'], run: () => {} },
    ]
    const res = buildSearchResults({ query: '暗房', docs, boards, devices, commands })
    expect(res.map((g) => g.key)).toEqual(['doc', 'board', 'device', 'cmd'])
    expect(res.map((g) => g.label)).toEqual(['文档', '画板', '设备', '指令'])
    expect(res[0].items.map((i) => i.id)).toEqual(['d1'])
    expect(res[0].items[0].kind).toBe('doc')
    expect(res[1].items[0]).toMatchObject({ kind: 'board', docId: 'd1' })
    expect(res[2].items.map((i) => i.id)).toEqual(['v1'])
    expect(res[2].items[0].kind).toBe('device')
    expect(res[3].items.map((i) => i.id)).toEqual(['c2', 'c1'])
    expect(res[3].items[0].kind).toBe('command')
    // 多词且不区分大小写
    const lower = buildSearchResults({ query: 'dark', docs: [{ id: 'd9', title: 'Dark 模式', subtitle: '' }], boards: [], devices: [], commands: [] })
    expect(lower[0].items[0].id).toBe('d9')
    // 每组截断
    const many = buildSearchResults({
      query: '暗房',
      docs: Array.from({ length: 10 }, (_, i) => ({ id: `d${i}`, title: `暗房文档${i}` })),
      maxPerGroup: 3,
    })
    expect(many[0].items).toHaveLength(3)
    // 无结果
    expect(buildSearchResults({ query: 'zzz-不存在', docs, boards, devices, commands })).toEqual([])
  })

  it('buildSearchResults：空输入默认展示常用菜单（真实导航菜单 + 常用指令）', () => {
    const commands = [
      { id: 'nav:/chat', title: '打开 AI 对话', common: true, run: () => {} },
      { id: 'nav:/cast', title: '打开 投屏接收', common: true, run: () => {} },
      { id: 'c1', title: '切换主题', quick: true, run: () => {} },
      { id: 'c2', title: '打开设置' },
      { id: 'c3', title: '专注模式', quick: true, run: () => {} },
    ]
    const groups = buildSearchResults({ query: '   ', commands })
    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe('common')
    expect(groups[0].label).toBe('常用菜单')
    expect(groups[0].items.map((i) => i.id)).toEqual(['nav:/chat', 'nav:/cast', 'c1', 'c3'])
    // 空查询常用菜单必须补齐 kind:'command'，否则点击项无法命中指令分支
    expect(groups[0].items.every((i) => i.kind === 'command')).toBe(true)
    // 最多展示 12 条常用入口，避免遮挡
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, title: `菜单${i}`, common: true }))
    expect(buildSearchResults({ query: '', commands: many })[0].items).toHaveLength(12)
    expect(buildSearchResults({ query: '', commands: [] })).toEqual([])
  })

  it('主题切换中心文字与过渡动画时长常量（3D 脉冲 960ms / 蓄力过渡 760ms）', () => {
    expect(THEME_PULSE_MS).toBe(960)
    expect(THEME_SHIFT_MS).toBe(760)
    // 海洋 / 森林主题色板加深（背景与次级容器）
    const ocean = THEMES.find((t) => t.k === 'ocean')
    const forest = THEMES.find((t) => t.k === 'forest')
    expect(ocean.c).toEqual(['#e9f4fd', '#cde5f6', '#0369a1'])
    expect(forest.c).toEqual(['#e9f5ec', '#d3ebd9', '#0b7032'])
  })
})

describe('第二轮交互纯函数（专注快捷键 / 主题提示 / 把手 / 悬停菜单 / 登录提示）', () => {
  beforeEach(() => {
    localStorage.clear()
    try { sessionStorage.clear() } catch (_) {}
    darkroom.previewKey = null
    darkroom.welcomeVisible = false
    darkroom.welcomeKind = ''
    darkroom.focusMode = false
    darkroom.fx = { ...FX_DEFAULTS }
  })

  it('shouldTriggerFocusShortcut：仅无修饰的 F 且不在输入/弹层/菜单/画板/IME/重复/plain 下触发', () => {
    const base = { key: 'f', target: { tagName: 'DIV' } }
    expect(shouldTriggerFocusShortcut(base, {})).toBe(true)
    expect(shouldTriggerFocusShortcut({ key: 'F', target: { tagName: 'BODY' } }, {})).toBe(true)
    expect(shouldTriggerFocusShortcut({ key: 'f', ctrlKey: true }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', metaKey: true }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', altKey: true }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', repeat: true }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', isComposing: true }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f' }, { composing: true })).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', target: { tagName: 'INPUT' } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', target: { tagName: 'TEXTAREA' } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', target: { tagName: 'SELECT' } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', target: { tagName: 'DIV', isContentEditable: true } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'f', target: { tagName: 'DIV', getAttribute: (n) => (n === 'contenteditable' ? '' : null) } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { editable: true })).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { isPlain: true })).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { searchOpen: true })).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { menuOpen: true })).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { boardOpen: true })).toBe(false)
    expect(shouldTriggerFocusShortcut(base, { dialogOpen: true })).toBe(false)
    expect(shouldTriggerFocusShortcut({ key: 'g', target: { tagName: 'DIV' } }, {})).toBe(false)
    expect(shouldTriggerFocusShortcut(null, {})).toBe(false)
    expect(isEditableTarget({ tagName: 'input' })).toBe(true)
    expect(isEditableTarget({ tagName: 'DIV' })).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })

  it('专注模式阻断所有特效并可退出恢复；主题切换冷却时长约 0.4s', () => {
    darkroom.fx = { ...FX_DEFAULTS }
    setFocusMode(true)
    const blocked = resolveFxState({ fx: darkroom.fx, plain: isPlain.value, boardOpen: darkroom.boardOpen, focus: darkroom.focusMode, level: 'balanced' })
    expect(blocked).toEqual({ trail: false, spotlight: false, click: false, field: false, tilt: false, decode: false, active: false })
    setFocusMode(false)
    const restored = resolveFxState({ fx: darkroom.fx, plain: false, boardOpen: false, focus: darkroom.focusMode, level: 'balanced' })
    expect(restored).toEqual({ trail: true, spotlight: true, click: true, field: true, tilt: true, decode: true, active: true })
    expect(THEME_SWITCH_MS).toBeGreaterThanOrEqual(350)
    expect(THEME_SWITCH_MS).toBeLessThanOrEqual(450)
  })

  it('themeToastTimeline：常规 180+500+280=960ms；reduced-motion 仅约 200ms 不缩放', () => {
    const normal = themeToastTimeline(false)
    expect(normal).toEqual({ inMs: 180, holdMs: 500, outMs: 280, totalMs: 960, reduced: false })
    expect(normal.totalMs).toBeGreaterThanOrEqual(900)
    expect(normal.totalMs).toBeLessThanOrEqual(1100)
    const reduced = themeToastTimeline(true)
    expect(reduced.totalMs).toBe(200)
    expect(reduced.reduced).toBe(true)
  })

  it('登录提示：仅 pending 状态展示一次（会话级），退出清理后再登录可再次出现', () => {
    expect(shouldShowLoginHint('')).toBe(false)
    expect(shouldShowLoginHint('shown')).toBe(false)
    expect(shouldShowLoginHint('pending')).toBe(true)
    markLoginHintPending()
    expect(getLoginHintState()).toBe('pending')
    expect(shouldShowLoginHint(getLoginHintState())).toBe(true)
    markLoginHintShown()
    expect(getLoginHintState()).toBe('shown')
    expect(shouldShowLoginHint(getLoginHintState())).toBe(false)
    clearLoginHint()
    expect(getLoginHintState()).toBe('')
    expect(sessionStorage.getItem(SESSION_KEYS.loginHint)).toBeNull()
  })

  it('dismissWelcome：login 引导不写永久已看过标记，首次访问引导写入', () => {
    localStorage.removeItem(STORAGE_KEYS.welcome)
    darkroom.welcomeVisible = true
    darkroom.welcomeKind = 'first-visit'
    dismissWelcome('first-visit')
    expect(darkroom.welcomeVisible).toBe(false)
    expect(localStorage.getItem(STORAGE_KEYS.welcome)).toBe('1')

    localStorage.removeItem(STORAGE_KEYS.welcome)
    darkroom.welcomeVisible = true
    darkroom.welcomeKind = 'login'
    dismissWelcome('login')
    expect(darkroom.welcomeVisible).toBe(false)
    expect(darkroom.welcomeKind).toBe('')
    expect(localStorage.getItem(STORAGE_KEYS.welcome)).toBeNull()
  })

  it('shouldShowEdgeHandle：仅在自动隐藏开启、非专注/首页/画板、宽屏且已滑出时显示（plain 同样支持边缘把手召回）', () => {
    const on = { autoHide: true, plain: false, focus: false, routePath: '/chat', width: 1600, hidden: false, slipped: true, boardOpen: false }
    expect(shouldShowEdgeHandle(on)).toBe(true)
    // 朴素主题：主题坞同样支持自动隐藏 + 边缘把手召回（与其它主题一致）
    expect(shouldShowEdgeHandle({ ...on, plain: true })).toBe(true)
    expect(shouldShowEdgeHandle({ ...on, autoHide: false })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, focus: true })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, routePath: '/' })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, width: 390 })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, hidden: true })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, slipped: false })).toBe(false)
    expect(shouldShowEdgeHandle({ ...on, boardOpen: true })).toBe(false)
  })

  it('聚光虚影作用域：仅顶部搜索胶囊与左侧菜单栏，右侧主题坞/底部遥测不产生聚光；朴素主题整体禁用', () => {
    document.body.innerHTML = `
      <div class="cmdbar"><input id="cmd-in" /><div class="cmd-drop"><button id="cmd-item">x</button></div></div>
      <nav class="spine"><button id="spine-btn">s</button><div class="rail-sub"><button id="sub-btn">sub</button></div></nav>
      <div class="sat-dock"><button id="theme-btn">t</button></div>
      <footer class="telemetry"><b id="tm-txt">tm</b></footer>
    `
    const q = (id) => document.getElementById(id)
    expect(SPOTLIGHT_SCOPE).toContain('.cmdbar')
    expect(SPOTLIGHT_SCOPE).toContain('.spine')
    expect(SPOTLIGHT_SCOPE).not.toContain('.sat-dock')
    expect(SPOTLIGHT_SCOPE).not.toContain('.telemetry')
    expect(isSpotlightTarget(q('cmd-in'))).toBe(true)
    expect(isSpotlightTarget(q('cmd-item'))).toBe(true)
    expect(isSpotlightTarget(q('spine-btn'))).toBe(true)
    expect(isSpotlightTarget(q('sub-btn'))).toBe(true)
    // 右侧主题按钮悬浮窗与底部遥测悬浮窗：不产生聚光虚影
    expect(isSpotlightTarget(q('theme-btn'))).toBe(false)
    expect(isSpotlightTarget(q('tm-txt'))).toBe(false)
    expect(isSpotlightTarget(document.body)).toBe(false)
    expect(isSpotlightTarget(null)).toBe(false)
    // 朴素主题：完全不启用聚光
    expect(isSpotlightAllowed({ enabled: true, plain: true })).toBe(false)
    expect(isSpotlightAllowed({ enabled: true, plain: false })).toBe(true)
    expect(isSpotlightAllowed({ enabled: false, plain: false })).toBe(false)
    expect(isSpotlightAllowed({ enabled: true, plain: false, boardOpen: true })).toBe(false)
    expect(isSpotlightAllowed({ enabled: true, plain: false, focus: true })).toBe(false)
    expect(isSpotlightAllowed({ enabled: true, plain: false, reduce: true })).toBe(false)
    expect(isSpotlightAllowed({ enabled: true, plain: false, hidden: true })).toBe(false)
  })

  it('主题菜单仅点击展开：悬停永不自动展开 / 移出不再强制关闭', () => {
    expect(shouldOpenThemeMenuOnHover({ pointerType: 'mouse', dragging: false, menuOpen: false })).toBe(false)
    expect(shouldOpenThemeMenuOnHover({ pointerType: 'touch', dragging: false, menuOpen: false })).toBe(false)
    expect(shouldOpenThemeMenuOnHover({ pointerType: 'mouse', dragging: true, menuOpen: false })).toBe(false)
    expect(shouldOpenThemeMenuOnHover({ pointerType: 'mouse', dragging: false, menuOpen: true })).toBe(false)
    expect(shouldCloseThemeMenuAfterLeave({ menuOpen: true, toMenu: false })).toBe(false)
    expect(shouldCloseThemeMenuAfterLeave({ menuOpen: true, toMenu: true })).toBe(false)
    expect(shouldCloseThemeMenuAfterLeave({ menuOpen: false, toMenu: false })).toBe(false)
  })

  it('引导收隐（guided）：plain 与首页在宽屏且已滑出时也显示边缘把手；专注/窄屏/画板/未滑出不显示', () => {
    const base = { guided: true, plain: true, routePath: '/', width: 1600, slipped: true, focus: false, boardOpen: false, hidden: false }
    expect(shouldShowEdgeHandle(base)).toBe(true)
    expect(shouldShowEdgeHandle({ ...base, plain: false })).toBe(true)
    expect(shouldShowEdgeHandle({ ...base, slipped: false })).toBe(false)
    expect(shouldShowEdgeHandle({ ...base, width: 390 })).toBe(false)
    expect(shouldShowEdgeHandle({ ...base, focus: true })).toBe(false)
    expect(shouldShowEdgeHandle({ ...base, boardOpen: true })).toBe(false)
    expect(shouldShowEdgeHandle({ ...base, hidden: true })).toBe(false)
  })

  it('主题分组与悬停 1s 虫洞纯函数：暗色系 / 亮色系分组、1s 内不预览、移出/切卡/关菜单/拖拽取消', () => {
    expect(getThemeGroups(THEMES).map((g) => g.key)).toEqual(['dark', 'light'])
    const dark = getThemeGroups(THEMES).find((g) => g.key === 'dark')
    const light = getThemeGroups(THEMES).find((g) => g.key === 'light')
    expect(dark.items.map((t) => t.k)).toEqual(['darkroom', 'aurora', 'dusk', 'cyber'])
    expect(light.items.map((t) => t.k)).toEqual(['prism', 'amber', 'ocean', 'forest'])
    expect(THEMES.find((t) => t.k === 'plain').d).toBe('纯白零装饰 / 目录树菜单')
    expect(THEMES.find((t) => t.k === 'plain').d).not.toContain('源码同款')
    expect(THEMES.some((t) => t.k === 'rose')).toBe(false)
    expect(THEMES.find((t) => t.k === 'ocean').tone).toBe('light')
    expect(THEMES.find((t) => t.k === 'forest').tone).toBe('light')
    // 1s 内不预览
    expect(shouldPreviewThemeOnHover({ elapsed: 999, stillHovered: true, menuOpen: true, dragging: false, key: 'ocean', previewKey: '' })).toBe(false)
    expect(shouldPreviewThemeOnHover({ elapsed: 1000, stillHovered: true, menuOpen: true, dragging: false, key: 'ocean', previewKey: '' })).toBe(true)
    expect(shouldPreviewThemeOnHover({ elapsed: 1200, stillHovered: false, menuOpen: true, dragging: false, key: 'ocean', previewKey: '' })).toBe(false)
    expect(shouldPreviewThemeOnHover({ elapsed: 1200, stillHovered: true, menuOpen: false, dragging: false, key: 'ocean', previewKey: '' })).toBe(false)
    expect(shouldPreviewThemeOnHover({ elapsed: 1200, stillHovered: true, menuOpen: true, dragging: true, key: 'ocean', previewKey: '' })).toBe(false)
    expect(shouldPreviewThemeOnHover({ elapsed: 1200, stillHovered: true, menuOpen: true, dragging: false, key: 'ocean', previewKey: 'ocean' })).toBe(false)
    expect(shouldPreviewThemeOnHover({ elapsed: 1200, stillHovered: true, menuOpen: true, dragging: false, key: '', previewKey: '' })).toBe(false)
    expect(wormholeProgress(0)).toBe(0)
    expect(wormholeProgress(500)).toBeCloseTo(0.5, 4)
    expect(wormholeProgress(1500)).toBe(1)
    expect(wormholeProgress(-20)).toBe(0)
    expect(crackGrowProgress(0)).toBe(0)
    expect(crackGrowProgress(2100)).toBeCloseTo(0.5, 4)
    expect(crackGrowProgress(99999)).toBe(1)
  })
})
