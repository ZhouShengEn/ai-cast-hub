// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  FX_EFFECTS, FX_PARAM_DEFAULTS, FLOAT_PANEL_STYLES, getFxEffectDef, normalizeFxEffect, normalizeFxParams,
  fxParam, isDefaultFxEffect, formatFxParamValue,
} from '../../utils/fxParams'
import { darkroom, STORAGE_KEYS, setFxParam, resetFxEffect, toggleFx, setFloatAutoHide } from '../../composables/useDarkroom'

describe('第十三轮：特效参数精简与默认值（fxParams）', () => {
  it('6 个特效模块参数清单完整且已移除指定配置项', () => {
    expect(FX_EFFECTS.map((e) => e.key)).toEqual(['trail', 'spotlight', 'click', 'field', 'decode', 'float'])
    const float = FX_EFFECTS.find((e) => e.key === 'float')
    expect(float.name).toBe('悬浮窗聚合消散')
    expect(float.toggleKey).toBe('floatAutoHide')
    const keysOf = (key) => getFxEffectDef(key).params.map((p) => p.key)
    // 1. 拖尾去除“平滑程度”
    expect(keysOf('trail')).toEqual(['length', 'life', 'style'])
    expect(keysOf('spotlight')).toEqual(['radius', 'intensity', 'feather', 'mask', 'scope'])
    // 2. 点击去除“阻力衰减”
    expect(keysOf('click')).toEqual(['rings', 'ringRadius', 'duration', 'particles', 'particleSpeed', 'particleLife', 'scope', 'types'])
    // 3. 粒子信号场去除连线距离/鼠标交互强度/连接样式，新增粒子存活时长
    expect(keysOf('field')).toEqual(['count', 'size', 'speed', 'life', 'linkOpacity', 'mouseRadius', 'mouseMode', 'drift', 'scope', 'style'])
    expect(getFxEffectDef('field').params.find((p) => p.key === 'life').label).toBe('粒子存活时长')
    // 4. 解码去除辉光强度/乱码密度/逐字延迟/扫描线速度，时长上限 5s，默认全部文本
    expect(keysOf('decode')).toEqual(['duration', 'scope'])
    expect(getFxEffectDef('decode').params.find((p) => p.key === 'duration').max).toBe(5)
    expect(FX_PARAM_DEFAULTS.decode).toEqual({ duration: 0.42, scope: 'all' })
    expect(FX_PARAM_DEFAULTS.decode.scanSpeed).toBeUndefined()
    // 5. 悬浮窗去除粒子聚合密度
    expect(keysOf('float')).toEqual(['dissolve', 'gather', 'particles', 'size', 'style'])
    // 粒子信号场仅保留 2 种样式；悬浮窗保留 7 种样式
    expect(getFxEffectDef('field').params.find((p) => p.key === 'style').options.map((o) => o.value))
      .toEqual(['scatter', 'orbit'])
    expect(getFxEffectDef('field').params.find((p) => p.key === 'style').options.map((o) => o.label))
      .toEqual(['散漫粒子', '引力轨道'])
    expect(getFxEffectDef('float').params.find((p) => p.key === 'style').options.map((o) => o.value))
      .toEqual(['stardust', 'smoke', 'data', 'pixel', 'fold', 'beam', 'hologram'])
    // 点击光圈最大半径最小 5px，默认 15px
    const ringRadiusDef = getFxEffectDef('click').params.find((p) => p.key === 'ringRadius')
    expect(ringRadiusDef.min).toBe(5)
    // 默认值
    expect(FX_PARAM_DEFAULTS.spotlight).toEqual({ radius: 80, intensity: 25, feather: 60, mask: 0, scope: 'scope' })
    expect(FX_PARAM_DEFAULTS.click.ringRadius).toBe(15)
    expect(FX_PARAM_DEFAULTS.click.particles).toBe(10)
    expect(FX_PARAM_DEFAULTS.click.particleSpeed).toBe(1.5)
    expect(FX_PARAM_DEFAULTS.click.particleLife).toBe(1)
    expect(FX_PARAM_DEFAULTS.field.count).toBe(100)
    expect(FX_PARAM_DEFAULTS.field.life).toBe(10)
    expect(FX_PARAM_DEFAULTS.field.size).toBe(1.5)
    expect(FX_PARAM_DEFAULTS.field.linkOpacity).toBe(50)
    expect(FX_PARAM_DEFAULTS.field.mouseRadius).toBe(150)
    expect(FX_PARAM_DEFAULTS.field.style).toBe('scatter')
    expect(FX_PARAM_DEFAULTS.float.density).toBeUndefined()
    expect(FX_PARAM_DEFAULTS.trail.smooth).toBeUndefined()
    // 第二十轮：鼠标拖尾寿命默认 0.2s
    expect(FX_PARAM_DEFAULTS.trail.life).toBe(0.2)
    expect(normalizeFxEffect('trail', {}).life).toBe(0.2)
    expect(FX_PARAM_DEFAULTS.click.drag).toBeUndefined()
    expect(FX_PARAM_DEFAULTS.decode.density).toBeUndefined()
    expect(FX_PARAM_DEFAULTS.decode.charDelay).toBeUndefined()
    expect(FX_PARAM_DEFAULTS.decode.glow).toBeUndefined()
    // 第十五轮：悬浮窗默认样式按面板分配（搜索框全息 / 底部烟雾 / 主题按钮能量折叠 / 菜单星尘）
    expect(FLOAT_PANEL_STYLES).toEqual({ rail: 'stardust', cmd: 'hologram', tm: 'smoke', sat: 'fold' })
  })

  it('normalizeFxEffect：范围夹取、非法枚举回落、多选去重过滤、返回全新对象', () => {
    const raw = normalizeFxEffect('trail', { length: 999, life: 0.01, style: 'nope' })
    expect(raw).toEqual({ length: 200, life: 0.2, style: 'line' })
    expect(normalizeFxEffect('trail', { length: 'abc' })).toEqual(FX_PARAM_DEFAULTS.trail)
    const click = normalizeFxEffect('click', { types: ['ring', 'ring', 'spark', 'bad'], rings: 5, scope: 'buttons', ringRadius: 1 })
    expect(click.types).toEqual(['ring', 'spark'])
    expect(click.rings).toBe(3)
    expect(click.scope).toBe('buttons')
    expect(click.ringRadius).toBe(5)
    expect(normalizeFxEffect('click', { types: 'ring' }).types).toEqual(FX_PARAM_DEFAULTS.click.types)
    // 默认数组不被复用共享
    const a = normalizeFxEffect('click', {})
    const b = normalizeFxEffect('click', {})
    a.types.push('x')
    expect(b.types).toEqual(['ring', 'spark', 'wave'])
    expect(normalizeFxEffect('not-exist', {})).toEqual({})
    // 保留两位小数
    expect(normalizeFxEffect('decode', { duration: 1.23456 }).duration).toBe(1.23)
    expect(normalizeFxEffect('decode', { duration: 9, scope: 'bad' })).toEqual({ duration: 5, scope: 'all' })
    expect(normalizeFxEffect('decode', { duration: 0.01 }).duration).toBe(0.3)
    // 粒子信号场非法样式回落 scatter
    expect(normalizeFxEffect('field', { style: 'vortex' }).style).toBe('scatter')
    // 粒子存活时长夹取
    expect(normalizeFxEffect('field', { life: 999 }).life).toBe(30)
    expect(normalizeFxEffect('field', { life: 0 }).life).toBe(1)
  })

  it('normalizeFxParams / fxParam / isDefaultFxEffect / formatFxParamValue', () => {
    const all = normalizeFxParams({ field: { style: 'orbit', count: 500 }, float: { style: 'pixel' } })
    expect(Object.keys(all)).toEqual(['trail', 'spotlight', 'click', 'field', 'decode', 'float'])
    expect(all.field.style).toBe('orbit')
    expect(all.field.count).toBe(500)
    expect(all.field.size).toBe(FX_PARAM_DEFAULTS.field.size)
    expect(all.float.style).toBe('pixel')
    expect(normalizeFxParams(null).trail).toEqual(FX_PARAM_DEFAULTS.trail)
    expect(fxParam(all, 'field', 'style')).toBe('orbit')
    expect(fxParam(all, 'field', 'drift')).toBe('random')
    expect(fxParam(null, 'decode', 'duration')).toBe(0.42)
    expect(fxParam(null, 'decode', 'scope')).toBe('all')
    expect(fxParam(null, 'field', 'life')).toBe(10)
    expect(isDefaultFxEffect('trail', FX_PARAM_DEFAULTS)).toBe(true)
    expect(isDefaultFxEffect('trail', { length: 150 })).toBe(false)
    const styleDef = getFxEffectDef('field').params.find((p) => p.key === 'style')
    expect(formatFxParamValue(styleDef, 'orbit')).toBe('引力轨道')
    const typesDef = getFxEffectDef('click').params.find((p) => p.key === 'types')
    expect(formatFxParamValue(typesDef, ['ring', 'wave'])).toBe('光圈 / 冲击波')
    expect(formatFxParamValue(typesDef, [])).toBe('未选择')
    const lenDef = getFxEffectDef('trail').params.find((p) => p.key === 'length')
    expect(formatFxParamValue(lenDef, 120)).toBe('120px')
  })

  it('setFxParam / resetFxEffect：立即生效并写入 localStorage，只影响目标参数', () => {
    localStorage.clear()
    darkroom.fxParams = normalizeFxParams({})
    setFxParam('trail', 'length', 180)
    setFxParam('trail', 'style', 'stream')
    expect(darkroom.fxParams.trail.length).toBe(180)
    expect(darkroom.fxParams.trail.style).toBe('stream')
    expect(darkroom.fxParams.trail.life).toBe(FX_PARAM_DEFAULTS.trail.life)
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.fxParams))
    expect(stored.trail.length).toBe(180)
    expect(stored.trail.style).toBe('stream')
    // 越界值自动夹取
    setFxParam('click', 'particles', 9999)
    expect(darkroom.fxParams.click.particles).toBe(120)
    setFxParam('field', 'style', 'orbit')
    expect(darkroom.fxParams.field.style).toBe('orbit')
    setFxParam('field', 'life', 12)
    expect(darkroom.fxParams.field.life).toBe(12)
    // 恢复默认只重置该特效，不影响其它特效与总开关
    const fxBefore = { ...darkroom.fx }
    resetFxEffect('trail')
    expect(darkroom.fxParams.trail).toEqual(FX_PARAM_DEFAULTS.trail)
    expect(darkroom.fxParams.field.style).toBe('orbit')
    expect(darkroom.fxParams.click.particles).toBe(120)
    expect(darkroom.fx).toEqual(fxBefore)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.fxParams)).trail).toEqual(FX_PARAM_DEFAULTS.trail)
    // 显式选择悬浮窗样式会写入覆写标记，恢复默认清除（用于区分三窗默认样式与全局覆写）
    expect(localStorage.getItem(STORAGE_KEYS.floatStyleOverride)).toBeNull()
    setFxParam('float', 'style', 'stardust')
    expect(localStorage.getItem(STORAGE_KEYS.floatStyleOverride)).toBe('1')
    resetFxEffect('float')
    expect(localStorage.getItem(STORAGE_KEYS.floatStyleOverride)).toBeNull()
    // 未知特效忽略
    setFxParam('nope', 'x', 1)
    resetFxEffect('nope')
  })

  it('关闭总开关不重置已设参数（保留用户设置）', () => {
    localStorage.clear()
    darkroom.fxParams = normalizeFxParams({})
    setFxParam('float', 'style', 'smoke')
    setFxParam('float', 'particles', 600)
    darkroom.floatAutoHide = true
    setFloatAutoHide(false)
    expect(darkroom.floatAutoHide).toBe(false)
    expect(darkroom.fxParams.float.style).toBe('smoke')
    expect(darkroom.fxParams.float.particles).toBe(600)
    // 闪烁主题开关同理
    setFxParam('spotlight', 'radius', 260)
    darkroom.fx.spotlight = true
    toggleFx('spotlight')
    expect(darkroom.fx.spotlight).toBe(false)
    expect(darkroom.fxParams.spotlight.radius).toBe(260)
  })
})
