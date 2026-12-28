import { describe, it, expect } from 'vitest'
import {
  FLOAT_SLIP_OUT_MS, FLOAT_SLIP_IN_MS, FLOAT_SLIP_MS,
  FLOAT_DISSOLVE_DECOMPOSE_MS, FLOAT_DISSOLVE_FLOW_MS, FLOAT_DISSOLVE_COLLAPSE_MS,
  FLOAT_PULSE_DELAY_MS, FLOAT_PULSE_MS,
  FLOAT_SLIP_PARTICLES, FLOAT_MORPH_PARTICLES,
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
    expect(FLOAT_SLIP_PARTICLES).toBe(96)
    expect(FLOAT_MORPH_PARTICLES).toBe(64)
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
    const ps = shapePoints(rect, 'cmd', 96)
    expect(ps).toHaveLength(96)
    const border = ps.filter((p) => p.kind === 'border')
    const structure = ps.filter((p) => p.kind === 'structure')
    expect(border.length).toBe(53)
    expect(structure.length).toBe(29)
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
    expect(Math.max(...centerDur)).toBeLessThanOrEqual(710)
    expect(Math.min(...edgeDur)).toBeGreaterThanOrEqual(750)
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
    expect(buildSlipParticles({ key: 'cmd', rect, count: 999, seed: 2 })).toHaveLength(160)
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
})
