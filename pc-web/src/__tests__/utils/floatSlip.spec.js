import { describe, it, expect } from 'vitest'
import {
  FLOAT_SLIP_OUT_MS, FLOAT_SLIP_IN_MS, FLOAT_SLIP_MS,
  FLOAT_DISSOLVE_DECOMPOSE_MS, FLOAT_DISSOLVE_FLOW_MS, FLOAT_DISSOLVE_COLLAPSE_MS,
  FLOAT_PULSE_DELAY_MS, FLOAT_PULSE_MS, FLOAT_GHOST_MS, FLOAT_GHOST_GATHER_MS, FLOAT_GHOST_CLARIFY_MS,
  FLOAT_SLIP_PARTICLES, FLOAT_GHOST_PARTICLES, FLOAT_MORPH_PARTICLES,
  FLOAT_HANDLE_HIT_PAD, FLOAT_HANDLE_SIZES,
  rectDistance, pickNearestSidebar, buildSlipParticles, buildTransformParticles,
  buildGhostAggregateParticles, ghostStageAt, particleStyle,
} from '../../utils/floatSlip'

const leftSidebar = { id: 'spine', side: 'left', rect: { left: 0, top: 0, width: 18, height: 900 } }
const rightSidebar = { id: 'right-rail', side: 'right', rect: { left: 1582, top: 0, width: 18, height: 900 } }

describe('悬浮窗光粒子烟雾消散/聚合纯逻辑（floatSlip 第六轮）', () => {
  it('时长常量：消散/聚合均 1s，三段 0.3/0.5/0.2s，虚影聚合阶段 0.25/0.6/1s', () => {
    expect(FLOAT_SLIP_OUT_MS).toBe(1000)
    expect(FLOAT_SLIP_IN_MS).toBe(1000)
    expect(FLOAT_SLIP_MS).toBe(1000)
    expect(FLOAT_DISSOLVE_DECOMPOSE_MS).toBe(300)
    expect(FLOAT_DISSOLVE_FLOW_MS).toBe(500)
    expect(FLOAT_DISSOLVE_COLLAPSE_MS).toBe(200)
    expect(FLOAT_DISSOLVE_DECOMPOSE_MS + FLOAT_DISSOLVE_FLOW_MS + FLOAT_DISSOLVE_COLLAPSE_MS).toBe(FLOAT_SLIP_OUT_MS)
    expect(FLOAT_PULSE_DELAY_MS).toBe(760)
    expect(FLOAT_PULSE_MS).toBe(280)
    expect(FLOAT_GHOST_MS).toBe(1000)
    expect(FLOAT_GHOST_GATHER_MS).toBe(250)
    expect(FLOAT_GHOST_CLARIFY_MS).toBe(600)
    expect(FLOAT_SLIP_PARTICLES).toBe(64)
    expect(FLOAT_GHOST_PARTICLES).toBe(20)
    expect(FLOAT_MORPH_PARTICLES).toBe(46)
    expect(FLOAT_HANDLE_HIT_PAD).toBe(12)
    expect(FLOAT_HANDLE_SIZES).toEqual({ cmd: { w: 46, h: 10 }, tm: { w: 52, h: 10 }, sat: { w: 10, h: 48 } })
  })

  it('pickNearestSidebar：左右都存在时按欧氏距离取最近一侧，非法输入返回 null', () => {
    const nearRight = { left: 1300, top: 16, width: 270, height: 44 }
    const nearLeft = { left: 120, top: 420, width: 480, height: 44 }
    const right = pickNearestSidebar(nearRight, [leftSidebar, rightSidebar])
    const left = pickNearestSidebar(nearLeft, [leftSidebar, rightSidebar])
    expect(right.side).toBe('right')
    expect(left.side).toBe('left')
    // 单侧候选直接选中；无候选/非法矩形返回 null
    expect(pickNearestSidebar(nearRight, [leftSidebar]).id).toBe('spine')
    expect(pickNearestSidebar(nearRight, [])).toBeNull()
    expect(pickNearestSidebar(null, [leftSidebar, rightSidebar])).toBeNull()
    expect(pickNearestSidebar(nearRight, [{ side: 'top', rect: leftSidebar.rect }])).toBeNull()
    expect(rectDistance(nearRight, leftSidebar.rect)).toBeGreaterThan(rectDistance(nearRight, rightSidebar.rect))
  })

  it('隐藏粒子：起点贴合面板、终点曲线收束到最近侧边栏入口，中心快/边缘慢且总时长 ≤1s', () => {
    const vw = 1600
    const vh = 900
    const rect = { left: 1230, top: 16, width: 300, height: 46 }
    const ps = buildSlipParticles({ key: 'sat', rect, vw, vh, sidebars: [leftSidebar, rightSidebar], seed: 42 })
    expect(ps).toHaveLength(FLOAT_SLIP_PARTICLES)
    const ids = new Set()
    let gold = 0
    let centerDur = []
    let edgeDur = []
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
      expect(p.duration).toBeGreaterThanOrEqual(840)
      expect(p.delay + p.duration).toBeLessThanOrEqual(FLOAT_SLIP_OUT_MS)
      // 最近侧边栏为右侧：终点落在右栏左缘附近
      expect(p.ex).toBeCloseTo(rightSidebar.rect.left + 3 + (p.ex - (rightSidebar.rect.left + 3)), 0)
      expect(Math.abs(p.ex - (rightSidebar.rect.left + 3))).toBeLessThanOrEqual(2.5)
      expect(p.ey).toBeGreaterThanOrEqual(0)
      expect(p.ey).toBeLessThanOrEqual(vh)
      // 曲线控制点与直线偏离（非纯线性）
      const lineX = p.x + (p.ex - p.x) * 0.4
      expect(Math.abs(p.cx - lineX) + Math.abs(p.cy - (p.y + (p.ey - p.y) * 0.4))).toBeGreaterThan(0)
      if (p.edge <= 0.4) centerDur.push(p.duration)
      if (p.edge >= 0.8) edgeDur.push(p.duration)
    }
    expect(ids.size).toBe(ps.length)
    // 少量鎏金光点（约 7.5%，存在但不喧宾夺主）
    expect(gold).toBeGreaterThan(0)
    expect(gold).toBeLessThan(ps.length * 0.3)
    // 中心粒子快（duration 短）、边缘粒子慢
    expect(centerDur.length).toBeGreaterThan(0)
    expect(edgeDur.length).toBeGreaterThan(0)
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length
    expect(avg(centerDur)).toBeLessThan(avg(edgeDur))
    expect(Math.max(...centerDur)).toBeLessThanOrEqual(920)
    expect(Math.min(...edgeDur)).toBeGreaterThanOrEqual(940)
  })

  it('收束目标按拖动后位置决定：靠左面板吸入左侧栏、靠右面板吸入右侧栏，无侧栏兜底最近视口边', () => {
    const vw = 1600
    const vh = 900
    const leftPanel = buildSlipParticles({ key: 'cmd', rect: { left: 120, top: 16, width: 520, height: 46 }, vw, vh, sidebars: [leftSidebar, rightSidebar], count: 12, seed: 7 })
    const rightPanel = buildSlipParticles({ key: 'cmd', rect: { left: 1250, top: 16, width: 320, height: 46 }, vw, vh, sidebars: [leftSidebar, rightSidebar], count: 12, seed: 7 })
    for (const p of leftPanel) {
      expect(p.ex).toBeGreaterThanOrEqual(10)
      expect(p.ex).toBeLessThanOrEqual(18)
    }
    for (const p of rightPanel) {
      expect(p.ex).toBeGreaterThanOrEqual(rightSidebar.rect.left)
      expect(p.ex).toBeLessThanOrEqual(rightSidebar.rect.left + 8)
    }
    // 兜底：无侧边栏时朝最近视口边收束
    const fbLeft = buildSlipParticles({ key: 'tm', rect: { left: 100, top: 840, width: 400, height: 30 }, vw, vh, sidebars: [], count: 6, seed: 9 })
    const fbRight = buildSlipParticles({ key: 'tm', rect: { left: 1200, top: 840, width: 300, height: 30 }, vw, vh, sidebars: [], count: 6, seed: 9 })
    expect(fbLeft.every((p) => p.ex < 100)).toBe(true)
    expect(fbRight.every((p) => p.ex > 1200)).toBe(true)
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
    // 反向：路径起点在侧边栏入口、终点在面板表面
    for (const p of rev) {
      expect(p.path.startsWith(`M ${p.ex} ${p.ey} Q`)).toBe(true)
      expect((p.delay + p.duration) <= FLOAT_SLIP_OUT_MS).toBe(true)
    }
    expect(buildSlipParticles({ key: 'cmd', rect: null })).toEqual([])
    expect(buildSlipParticles({ key: 'cmd', rect: { left: 0, top: 0, width: 0, height: 40 } })).toEqual([])
    expect(buildSlipParticles({ key: 'cmd', rect, count: 1, seed: 2 })).toHaveLength(1)
    expect(buildSlipParticles({ key: 'cmd', rect, count: 3, seed: 2 })).toHaveLength(3)
    expect(buildSlipParticles({ key: 'cmd', rect, count: 999, seed: 2 })).toHaveLength(120)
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

  it('主题坞 → 主题矩阵转化粒子：从 fromRect 表面沿曲线汇入 toRect 轮廓', () => {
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
    const again = buildTransformParticles({ fromRect, toRect, seed: 3 })
    expect(again).toEqual(ps)
  })

  it('侧边栏虚影聚合粒子与阶段：0–0.25s 外圈光雾向轮廓收束，阶段边界 0.25/0.6/1s', () => {
    const rect = { left: 40, top: 300, width: 236, height: 170 }
    const ps = buildGhostAggregateParticles({ rect, seed: 5 })
    expect(ps).toHaveLength(FLOAT_GHOST_PARTICLES)
    for (const p of ps) {
      // 起点在轮廓外（光雾），终点落在面板轮廓上
      const inside = p.x >= rect.left && p.x <= rect.left + rect.width && p.y >= rect.top && p.y <= rect.top + rect.height
      expect(inside).toBe(false)
      expect(p.ex).toBeGreaterThanOrEqual(rect.left)
      expect(p.ex).toBeLessThanOrEqual(rect.left + rect.width)
      expect(p.ey).toBeGreaterThanOrEqual(rect.top)
      expect(p.ey).toBeLessThanOrEqual(rect.top + rect.height)
      expect(p.path).toContain(' Q ')
      expect(p.delay + p.duration).toBeLessThanOrEqual(FLOAT_GHOST_GATHER_MS)
      expect(p.tone >= 0 && p.tone <= 3).toBe(true)
    }
    expect(buildGhostAggregateParticles({ rect: null })).toEqual([])
    expect(buildGhostAggregateParticles({ rect, seed: 5 })).toEqual(ps)
    expect(ghostStageAt(0)).toBe(0)
    expect(ghostStageAt(249)).toBe(0)
    expect(ghostStageAt(250)).toBe(1)
    expect(ghostStageAt(599)).toBe(1)
    expect(ghostStageAt(600)).toBe(2)
    expect(ghostStageAt(999)).toBe(2)
    expect(ghostStageAt(1000)).toBe(3)
    expect(ghostStageAt(9999)).toBe(3)
    expect(ghostStageAt(-5)).toBe(0)
  })
})
