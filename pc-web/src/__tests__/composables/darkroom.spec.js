// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest'
import {
  THEMES, FX_DEFAULTS, PERF_LEVELS,
  parseColor, luminance, contrastRatio, mixColor, adaptContentColor,
  detectPerfLevel, applyTheme, setThemeByIndex, toggleFx, setPerfMode,
  togglePanelHidden, savePanelPosition, darkroom, useDarkroom,
} from '../../composables/useDarkroom'

describe('DARKROOM 主题与特效系统', () => {
  beforeEach(() => {
    localStorage.clear()
    applyTheme('darkroom', false)
    setPerfMode('auto')
    Object.assign(darkroom.fx, FX_DEFAULTS)
    darkroom.hiddenPanels = {}
    darkroom.panelPositions = {}
  })

  it('提供 9 套主题且朴素主题置顶第二位，色板合法', () => {
    expect(THEMES).toHaveLength(9)
    expect(THEMES.map((t) => t.k)).toEqual(['darkroom', 'plain', 'prism', 'aurora', 'amber', 'ocean', 'forest', 'dusk', 'cyber'])
    for (const t of THEMES) {
      expect(t.c).toHaveLength(3)
      for (const c of t.c) expect(parseColor(c).every((v) => v >= 0 && v <= 255)).toBe(true)
    }
  })

  it('颜色解析 / 亮度 / 对比度 / 混色', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255])
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(luminance('#ffffff')).toBeCloseTo(1, 4)
    expect(luminance('#000000')).toBeCloseTo(0, 4)
    expect(contrastRatio('#ffffff', '#000000')).toBe(21)
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('内容色适配：严格保真 / 跟随语义 / 智能对比度', () => {
    const raw = adaptContentColor('#ffffff', '#06090f', '#e8f0f8', 'raw')
    expect(raw.color).toBe('#ffffff')
    expect(raw.action).toContain('原色保真')
    const semantic = adaptContentColor('#ffffff', '#06090f', '#e8f0f8', 'semantic')
    expect(semantic.action).toContain('var(--panel)')
    const smart = adaptContentColor('#ffffff', '#06090f', '#e8f0f8', 'smart')
    expect(smart.color).not.toBe('#ffffff')
    expect(smart.ratio).toBeGreaterThan(5)
    const light = adaptContentColor('#fb7185', '#ffffff', '#111111', 'smart')
    expect(light.ratio).toBeGreaterThan(3)
  })

  it('性能档位自动探测与手动切换', () => {
    expect(detectPerfLevel('auto', { cores: 2, mem: 2, reduced: false })).toBe('eco')
    expect(detectPerfLevel('auto', { cores: 4, mem: 4, reduced: false })).toBe('balanced')
    expect(detectPerfLevel('auto', { cores: 8, mem: 8, reduced: false })).toBe('ultra')
    expect(detectPerfLevel('auto', { cores: 8, mem: 8, reduced: true })).toBe('eco')
    expect(detectPerfLevel('eco')).toBe('eco')
    setPerfMode('ultra')
    expect(darkroom.perfLevel).toBe('ultra')
    expect(darkroom.perf.particles).toBe(PERF_LEVELS.ultra.particles)
    expect(localStorage.getItem('darkroom.perf')).toBe('ultra')
  })

  it('主题切换 / 特效开关 / 面板隐藏与位置持久化', () => {
    setThemeByIndex(1)
    expect(darkroom.themeKey).toBe('plain')
    expect(document.documentElement.dataset.theme).toBe('plain')
    expect(localStorage.getItem('darkroom.theme')).toBe('plain')
    setThemeByIndex(-1)
    expect(darkroom.themeKey).toBe('cyber')
    toggleFx('trail')
    expect(darkroom.fx.trail).toBe(false)
    expect(JSON.parse(localStorage.getItem('darkroom.fx')).trail).toBe(false)
    togglePanelHidden('rail', true)
    expect(darkroom.hiddenPanels.rail).toBe(true)
    savePanelPosition('cmd', 120, 40)
    expect(darkroom.panelPositions.cmd).toEqual({ x: 120, y: 40 })
    expect(useDarkroom().THEMES).toHaveLength(9)
  })
})
