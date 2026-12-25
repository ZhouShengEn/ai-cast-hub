import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  parseHexColor,
  relativeLuminance,
  contrastRatioHex,
  parseThemeBlocks,
  buildThemeTokenTable,
  auditThemeContrast,
  missingContentTokens,
  AA_FOREGROUND_TOKENS,
  AA_TEXT_SURFACES,
} from '../../utils/themeContrast.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const themeCssPath = path.resolve(here, '../../assets/darkroom-theme.css')
const bridgeCssPath = path.resolve(here, '../../assets/darkroom-bridge.css')
const themeCss = fs.readFileSync(themeCssPath, 'utf8')
const bridgeCss = fs.readFileSync(bridgeCssPath, 'utf8')
const tokens = buildThemeTokenTable(themeCss, bridgeCss)

const THEME_KEYS = ['darkroom', 'plain', 'prism', 'aurora', 'amber', 'ocean', 'forest', 'dusk', 'cyber']

describe('themeContrast 纯函数', () => {
  it('解析颜色 / 亮度 / 对比度', () => {
    expect(parseHexColor('#fff')).toEqual([255, 255, 255])
    expect(parseHexColor('#0b111b')).toEqual([11, 17, 27])
    expect(parseHexColor('#11223380')).toEqual([17, 34, 51])
    expect(parseHexColor('red')).toBeNull()
    expect(relativeLuminance(parseHexColor('#ffffff'))).toBeCloseTo(1, 5)
    expect(relativeLuminance(parseHexColor('#000000'))).toBe(0)
    expect(contrastRatioHex('#ffffff', '#000000')).toBeCloseTo(21, 5)
    // 4.53 级别不能被四舍五入抬成 4.6 以上
    expect(contrastRatioHex('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
  })

  it('解析主题块且 bridge 派生 token 合并', () => {
    const blocks = parseThemeBlocks(themeCss)
    expect(Object.keys(blocks)).toEqual(expect.arrayContaining(THEME_KEYS))
    expect(blocks.ocean.signal).toBe('#0369a1')
    expect(tokens.ocean['dr-accent-text']).toBe('#0369a1')
    expect(tokens.forest['dr-accent-solid']).toBe('#15803d')
  })

  it('全部 9 套主题均包含内容区语义 token', () => {
    for (const key of THEME_KEYS) {
      expect(tokens[key], key).toBeTruthy()
      expect(missingContentTokens(tokens[key]), key).toEqual([])
    }
  })

  it('全部 8 套非朴素主题：正文/次级/强调/危险等前景在 5 个表面与实底按钮均达 WCAG AA（≥4.5）', () => {
    const audited = THEME_KEYS.filter((k) => k !== 'plain')
    const report = auditThemeContrast(tokens, { themes: audited })
    expect(report.issues).toEqual([])
    expect(report.ok).toBe(true)
    // 确认真的校验了足量组合：8 主题 × 8 前景 × 5 表面 + 实底按钮
    expect(report.checked).toBeGreaterThanOrEqual(audited.length * AA_FOREGROUND_TOKENS.length * AA_TEXT_SURFACES.length)
    // 朴素主题保留源码原样式，不做主题化的对比度改写
    expect(tokens.plain.text).toBe('#111111')
    expect(tokens.plain.bg).toBe('#ffffff')
  })

  it('异常 token 会被审计捕获（防止校验函数本身失真）', () => {
    const broken = { ...tokens, darkroom: { ...tokens.darkroom, text: '#111111' } }
    const report = auditThemeContrast(broken, { themes: ['darkroom'] })
    expect(report.ok).toBe(false)
    expect(report.issues.some((x) => x.fg === 'text' && x.bg === 'bg' && x.ratio < 4.5)).toBe(true)
  })

  it('文档 / 画板 / 聊天 / 消息留存使用的表格与代码 token 对比达标', () => {
    for (const key of THEME_KEYS) {
      const t = tokens[key]
      // 表格单元格（正文/表头/斑马纹基底 elev、elev2）
      expect(contrastRatioHex(t.text, t.elev)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatioHex(t.text, t.elev2)).toBeGreaterThanOrEqual(4.5)
      // 代码块、引用、选中态文字
      expect(contrastRatioHex(t.text, t['code-bg'])).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatioHex(t.muted, t['code-bg'])).toBeGreaterThanOrEqual(4.5)
      // 画板表格表头强调色与画布底
      expect(contrastRatioHex(t.signal, t.bg)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
