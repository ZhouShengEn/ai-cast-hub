import { describe, it, expect } from 'vitest'
import {
  FLOAT_SLIP_OUT_MS, FLOAT_SLIP_IN_MS, FLOAT_SLIP_MS,
  FLOAT_DISSOLVE_DECOMPOSE_MS, FLOAT_DISSOLVE_FLOW_MS, FLOAT_DISSOLVE_COLLAPSE_MS,
  FLOAT_PULSE_DELAY_MS, FLOAT_PULSE_MS,
  FLOAT_SLIP_PARTICLES, FLOAT_MORPH_PARTICLES, FLOAT_PARTICLE_MAX, FLOAT_STYLE_IDS,
  FLOAT_HANDLE_HIT_PAD, FLOAT_HANDLE_SIZES,
  rectDistance, pickNearestSidebar, pickNearestExit, viewportCandidates,
  shapePoints, buildSlipParticles, buildTransformParticles, particleStyle,
} from '../../utils/floatSlip'

const leftSidebar = { id: 'spine', side: 'left', rect: { left: 0, top: 0, width: 18, height: 900 } }
const rightSidebar = { id: 'right-rail', side: 'right', rect: { left: 1582, top: 0, width: 18, height: 900 } }

describe('悬浮窗贴形光粒子消散/聚合纯逻辑（floatSlip 第七轮）', () => {
  it('时长常量：消散/聚合均 0.8s（较上一轮略加快），三段 0.24/0.4/0.16s，粒子增多且热区外扩', () => {
    expect(FLOAT_SLIP_OUT_MS).toBe(800)
    expect(FLOAT_SLIP_IN_MS).toBe(800)
    expect(FLOAT_SLIP_MS).toBe(800)
    expect(FLOAT_DISSOLVE_DECOMPOSE_MS).toBe(240)
    expect(FLOAT_DISSOLVE_FLOW_MS).toBe(400)
    expect(FLOAT_DISSOLVE_COLLAPSE_MS).toBe(160)
    expect(FLOAT_DISSOLVE_DECOMPOSE_MS + FLOAT_DISSOLVE_FLOW_MS + FLOAT_DISSOLVE_COLLAPSE_MS).toBe(FLOAT_SLIP_OUT_MS)
    expect(FLOAT_PULSE_DELAY_MS).toBe(600)
    expect(FLOAT_PULSE_MS).toBe(240)
    expect(FLOAT_SLIP_PARTICLES).toBeGreaterThanOrEqual(140)
    expect(FLOAT_MORPH_PARTICLES).toBeGreaterThanOrEqual(88)
    expect(FLOAT_HANDLE_HIT_PAD).toBe(20)
    expect(FLOAT_HANDLE_SIZES).toEqual({ cmd: { w: 64, h: 14 }, tm: { w: 70, h: 14 }, sat: { w: 14, h: 60 } })
  })

  it('pickNearestSidebar：左右都存在时按欧氏距离取最近一侧，非法输入返回 null', () => {
    const nearRight = { left: 1300, top: 16, width: 270, height: 44 }
    const nearLeft = { left: 120, top: 420, width: 480, height: 44 }
    expect(pickNearestSidebar(nearRight, [leftSidebar, rightSidebar]).side).toBe('right')
    expect(pickNearestSidebar(nearLeft, [leftSidebar, rightSidebar]).side).toBe('left')
    expect(pickNearestSidebar(nearRight, [leftSidebar]).id).toBe('spine')
    expect(pickNearestSidebar(nearRight, [])).toBeNull()
    expect(pickNearestSidebar(null, [leftSidebar, rightSidebar])).toBeNull()
    expect(rectDistance(nearRight, leftSidebar.rect)).toBeGreaterThan(rectDistance(nearRight, rightSidebar.rect))
  })

  it('pickNearestExit：真实侧边栏 + 视口四边共同参选，靠近哪个方向往哪个方向消散', () => {
    const vw = 1600
    const vh = 900
    expect(viewportCandidates(vw, vh).map((c) => c.side)).toEqual(['left', 'right', 'top', 'bottom'])
    // 仅存在左侧栏时，也不再全部吸向左侧
    expect(pickNearestExit({ left: 40, top: 400, width: 300, height: 46 }, [leftSidebar], vw, vh).side).toBe('left')
    expect(pickNearestExit({ left: 1260, top: 400, width: 300, height: 46 }, [leftSidebar], vw, vh).side).toBe('right')
    expect(pickNearestExit({ left: 600, top: 2, width: 300, height: 46 }, [leftSidebar], vw, vh).side).toBe('top')
    expect(pickNearestExit({ left: 600, top: 846, width: 300, height: 46 }, [leftSidebar], vw, vh).side).toBe('bottom')
    // 左右侧栏都存在时仍按欧氏距离择优；紧贴顶边时优先向上而非右侧栏
    expect(pickNearestExit({ left: 1300, top: 400, width: 270, height: 44 }, [leftSidebar, rightSidebar], vw, vh).side).toBe('right')
    expect(pickNearestExit({ left: 1300, top: 16, width: 270, height: 44 }, [leftSidebar, rightSidebar], vw, vh).side).toBe('top')
    expect(pickNearestExit(null, [leftSidebar], vw, vh)).toBeNull()
  })

  it('shapePoints：55% 沿真实圆角轮廓、30% 沿内部 UI 骨架，全部落在面板范围内', () => {
    const rect = { left: 100, top: 40, width: 820, height: 46 }
    const ps = shapePoints(rect, 'cmd', 144)
    expect(ps).toHaveLength(144)
    const border = ps.filter((p) => p.kind === 'border')
    const structure = ps.filter((p) => p.kind === 'structure')
    expect(border.length).toBe(Math.ceil(144 * 0.55))
    expect(structure.length).toBe(Math.ceil(144 * 0.85) - Math.ceil(144 * 0.55))
    for (const p of ps) {
      expect(p.x).toBeGreaterThanOrEqual(rect.left)
      expect(p.x).toBeLessThanOrEqual(rect.left + rect.width)
      expect(p.y).toBeGreaterThanOrEqual(rect.top)
      expect(p.y).toBeLessThanOrEqual(rect.top + rect.height)
    }
    expect(shapePoints(null, 'cmd', 10)).toEqual([])
  })

  it('隐藏粒子：起点严格贴合面板轮廓与内部结构，终点曲线收束到最近方向，中心快/边缘慢且总时长 ≤0.8s', () => {
    const vw = 1600
    const vh = 900
    const rect = { left: 1230, top: 400, width: 300, height: 46 }
    const ps = buildSlipParticles({ key: 'sat', rect, vw, vh, sidebars: [leftSidebar, rightSidebar], seed: 42 })
    expect(ps).toHaveLength(FLOAT_SLIP_PARTICLES)
    const ids = new Set()
    let gold = 0
    const centerDur = []
    const edgeDur = []
    for (const p of ps) {
      ids.add(p.id)
      expect(p.x).toBeGreaterThanOrEqual(rect.left)
      expect(p.x).toBeLessThanOrEqual(rect.left + rect.width)
      expect(p.y).toBeGreaterThanOrEqual(rect.top)
      expect(p.y).toBeLessThanOrEqual(rect.top + rect.height)
      expect(p.size).toBeGreaterThan(0)
      expect(p.opacity).toBeGreaterThan(0)
      expect(p.tone >= 0 && p.tone <= 3).toBe(true)
      if (p.tone === 3) gold += 1
      expect(p.path).toMatch(/^M -?\d+(\.\d+)? -?\d+(\.\d+)? Q -?\d+(\.\d+)? -?\d+(\.\d+)? -?\d+(\.\d+)? -?\d+(\.\d+)?$/)
      expect(p.delay).toBeGreaterThanOrEqual(0)
      expect(p.duration).toBeGreaterThanOrEqual(656)
      expect(p.delay + p.duration).toBeLessThanOrEqual(FLOAT_SLIP_OUT_MS)
      // 最近侧栏为右侧：终点落在右栏左缘附近
      expect(Math.abs(p.ex - (rightSidebar.rect.left + 2))).toBeLessThanOrEqual(2.5)
      expect(p.ey).toBeGreaterThanOrEqual(0)
      expect(p.ey).toBeLessThanOrEqual(vh)
      const lineX = p.x + (p.ex - p.x) * 0.4
      expect(Math.abs(p.cx - lineX) + Math.abs(p.cy - (p.y + (p.ey - p.y) * 0.4))).toBeGreaterThan(0)
      if (p.edge <= 0.4) centerDur.push(p.duration)
      if (p.edge >= 0.8) edgeDur.push(p.duration)
    }
    expect(ids.size).toBe(ps.length)
    expect(gold).toBeGreaterThan(0)
    expect(gold).toBeLessThan(ps.length * 0.3)
    expect(centerDur.length).toBeGreaterThan(0)
    expect(edgeDur.length).toBeGreaterThan(0)
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length
    expect(avg(centerDur)).toBeLessThan(avg(edgeDur))
    expect(Math.max(...centerDur)).toBeLessThanOrEqual(730)
    expect(Math.min(...edgeDur)).toBeGreaterThanOrEqual(740)
  })

  it('收束目标按当前位置决定四方向：靠左/右/上/下分别收束到对应入口', () => {
    const vw = 1600
    const vh = 900
    const nearLeft = buildSlipParticles({ key: 'cmd', rect: { left: 40, top: 400, width: 300, height: 46 }, vw, vh, sidebars: [leftSidebar], count: 12, seed: 7 })
    const nearRight = buildSlipParticles({ key: 'cmd', rect: { left: 1260, top: 400, width: 300, height: 46 }, vw, vh, sidebars: [leftSidebar], count: 12, seed: 7 })
    const nearTop = buildSlipParticles({ key: 'cmd', rect: { left: 600, top: 2, width: 300, height: 46 }, vw, vh, sidebars: [leftSidebar], count: 12, seed: 7 })
    const nearBottom = buildSlipParticles({ key: 'tm', rect: { left: 600, top: 846, width: 300, height: 46 }, vw, vh, sidebars: [leftSidebar], count: 12, seed: 7 })
    expect(nearLeft.every((p) => p.ex <= 20)).toBe(true)
    expect(nearRight.every((p) => p.ex >= vw - 20)).toBe(true)
    expect(nearTop.every((p) => p.ey <= 20)).toBe(true)
    expect(nearBottom.every((p) => p.ey >= vh - 20)).toBe(true)
  })

  it('反向（展示聚合）与确定性：同 seed 一致、不同 seed 不同、数量夹取、样式映射 offset-path', () => {
    const rect = { left: 300, top: 420, width: 500, height: 46 }
    const a = buildSlipParticles({ key: 'cmd', rect, vw: 1600, vh: 900, sidebars: [leftSidebar], seed: 11, count: 10 })
    const b = buildSlipParticles({ key: 'cmd', rect, vw: 1600, vh: 900, sidebars: [leftSidebar], seed: 11, count: 10 })
    const c = buildSlipParticles({ key: 'cmd', rect, vw: 1600, vh: 900, sidebars: [leftSidebar], seed: 12, count: 10 })
    expect(a).toEqual(b)
    expect(a).not.toEqual(c)
    const rev = buildSlipParticles({ key: 'cmd', rect, vw: 1600, vh: 900, sidebars: [leftSidebar], seed: 11, count: 10, reverse: true })
    expect(rev).toHaveLength(10)
    for (const p of rev) {
      expect(p.path.startsWith(`M ${p.ex} ${p.ey} Q`)).toBe(true)
      expect(p.delay + p.duration).toBeLessThanOrEqual(FLOAT_SLIP_OUT_MS)
    }
    expect(buildSlipParticles({ key: 'cmd', rect: null })).toEqual([])
    expect(buildSlipParticles({ key: 'cmd', rect: { left: 0, top: 0, width: 0, height: 40 } })).toEqual([])
    expect(buildSlipParticles({ key: 'cmd', rect, count: 1, seed: 2 })).toHaveLength(1)
    expect(buildSlipParticles({ key: 'cmd', rect, count: 3, seed: 2 })).toHaveLength(3)
    expect(buildSlipParticles({ key: 'cmd', rect, count: 999, seed: 2 })).toHaveLength(999)
    expect(buildSlipParticles({ key: 'cmd', rect, count: 9999, seed: 2 })).toHaveLength(FLOAT_PARTICLE_MAX)
    const style = particleStyle(a[0])
    expect(style.width).toBe(`${a[0].size}px`)
    expect(style.height).toBe(`${a[0].size}px`)
    expect(style['--pd']).toBe(`${a[0].delay}ms`)
    expect(style['--pdur']).toBe(`${a[0].duration}ms`)
    expect(style['--psize']).toBe(`${a[0].size}px`)
    expect(style['--po']).toBe(`${a[0].opacity}`)
    expect(style.offsetPath).toBe(`path("${a[0].path}")`)
    expect(style.offsetRotate).toBe('0deg')
  })

  it('主题坞 → 主题矩阵转化粒子：两端均贴合轮廓，沿曲线汇入 toRect', () => {
    const fromRect = { left: 1390, top: 14, width: 196, height: 44 }
    const toRect = { left: 1212, top: 64, width: 372, height: 420 }
    const ps = buildTransformParticles({ fromRect, toRect, seed: 3 })
    expect(ps).toHaveLength(FLOAT_MORPH_PARTICLES)
    for (const p of ps) {
      expect(p.x).toBeGreaterThanOrEqual(fromRect.left)
      expect(p.x).toBeLessThanOrEqual(fromRect.left + fromRect.width)
      expect(p.y).toBeGreaterThanOrEqual(fromRect.top)
      expect(p.y).toBeLessThanOrEqual(fromRect.top + fromRect.height)
      expect(p.ex).toBeGreaterThanOrEqual(toRect.left - 0.1)
      expect(p.ex).toBeLessThanOrEqual(toRect.left + toRect.width + 0.1)
      expect(p.ey).toBeGreaterThanOrEqual(toRect.top - 0.1)
      expect(p.ey).toBeLessThanOrEqual(toRect.top + toRect.height + 0.1)
      expect(p.path).toContain(' Q ')
      expect(p.delay + p.duration).toBeLessThanOrEqual(FLOAT_SLIP_OUT_MS)
    }
    expect(buildTransformParticles({ fromRect, toRect: null })).toEqual([])
    expect(buildTransformParticles({ fromRect, toRect, seed: 3 })).toEqual(ps)
  })

  it('第十三轮参数化：7 种样式、时长 / 大小可配置且时序不超总时长', () => {
    const rect = { left: 1270, top: 400, width: 196, height: 48 }
    expect(FLOAT_STYLE_IDS).toEqual(['stardust', 'smoke', 'data', 'pixel', 'fold', 'beam', 'hologram'])
    for (const style of FLOAT_STYLE_IDS) {
      const ps = buildSlipParticles({ key: 'cmd', rect, count: 60, seed: 5, style, durationMs: 1400 })
      expect(ps).toHaveLength(60)
      for (const p of ps) {
        expect(p.style).toBe(style)
        expect(p.delay + p.duration).toBeLessThanOrEqual(1400)
        expect(p.duration).toBeGreaterThan(0)
      }
      // 反向聚合：路径起点为侧边栏入口
      const rev = buildSlipParticles({ key: 'cmd', rect, count: 12, seed: 5, style, durationMs: 1400, reverse: true })
      expect(rev).toHaveLength(12)
      expect(rev[0].path.startsWith(`M ${rev[0].ex} ${rev[0].ey} Q`)).toBe(true)
    }
    // 像素崩解：按行列网格铺满面板
    const px = buildSlipParticles({ key: 'cmd', rect, count: 200, seed: 1, style: 'pixel' })
    for (const p of px) {
      expect(p.col).toBeGreaterThanOrEqual(0)
      expect(p.row).toBeGreaterThanOrEqual(0)
      expect(p.pixSize).toBeGreaterThan(0)
      expect(typeof p.rot).toBe('number')
      expect(typeof p.rotSpd).toBe('number')
    }
    // 数据碎片：保留原位结构形态（边框/文字/按钮/图标）并带字符/漂浮字段
    const data = buildSlipParticles({ key: 'cmd', rect, count: 40, seed: 1, style: 'data' })
    expect(data.some((p) => p.glyph)).toBe(true)
    expect(data.every((p) => typeof p.rot === 'number')).toBe(true)
    expect(data.every((p) => ['edge', 'text', 'button', 'icon'].includes(p.fragKind))).toBe(true)
    expect(data.every((p) => p.fragW > 0 && p.fragH > 0)).toBe(true)
    // 能量折叠：折叠轴 / 折线投影 / 核心坐标
    const fold = buildSlipParticles({ key: 'cmd', rect, count: 30, seed: 1, style: 'fold' })
    expect(fold.every((p) => p.foldX != null && p.foldY != null && p.foldAxis && p.coreX != null && p.coreY != null)).toBe(true)
    expect(fold.every((p) => p.foldNorm >= 0 && p.foldNorm <= 1)).toBe(true)
    // 光束牵引 / 全息投影：专属字段
    const beam = buildSlipParticles({ key: 'cmd', rect, count: 30, seed: 1, style: 'beam' })
    expect(beam.every((p) => p.beamX != null && p.beamY != null)).toBe(true)
    const holo = buildSlipParticles({ key: 'cmd', rect, count: 30, seed: 1, style: 'hologram' })
    expect(holo.every((p) => p.holo === true && typeof p.holoY === 'number')).toBe(true)
    // 烟雾：翻滚相位与体积系数
    const smoke = buildSlipParticles({ key: 'cmd', rect, count: 30, seed: 1, style: 'smoke' })
    expect(smoke.every((p) => p.puffScale > 0 && typeof p.phase === 'number')).toBe(true)
    // 大小参数影响粒子尺寸（密度参数已去除）
    const small = buildSlipParticles({ key: 'cmd', rect, count: 20, seed: 1, size: 0.5 })
    const big = buildSlipParticles({ key: 'cmd', rect, count: 20, seed: 1, size: 5 })
    expect(big[0].size).toBeGreaterThan(small[0].size * 4)
    // 未知样式回退星尘
    expect(buildSlipParticles({ key: 'cmd', rect, count: 5, seed: 1, style: 'nope' })[0].style).toBe('stardust')
  })
})
