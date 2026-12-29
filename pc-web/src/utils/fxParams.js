/**
 * 特效参数配置（纯数据与纯函数，供设置面板与特效引擎共用）。
 * 每个特效参数都有默认值、范围与可选项；localStorage 持久化由 useDarkroom 负责。
 */

export const FX_EFFECTS = [
  {
    key: 'trail',
    name: '鼠标拖尾光束',
    desc: '指针后方的渐隐光带',
    params: [
      { key: 'length', label: '拖尾长度', type: 'range', min: 20, max: 200, step: 1, unit: 'px' },
      { key: 'life', label: '拖尾寿命', type: 'range', min: 0.2, max: 2, step: 0.05, unit: 's' },
      {
        key: 'style',
        label: '拖尾样式',
        type: 'select',
        options: [
          { value: 'line', label: '细线' },
          { value: 'ribbon', label: '光带' },
          { value: 'stream', label: '粒子流' },
        ],
      },
    ],
  },
  {
    key: 'spotlight',
    name: '悬停聚光光斑',
    desc: '悬停时跟随指针的径向光斑',
    params: [
      { key: 'radius', label: '光斑半径', type: 'range', min: 80, max: 400, step: 1, unit: 'px' },
      { key: 'intensity', label: '光斑强度', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
      { key: 'feather', label: '边缘羽化', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
      { key: 'mask', label: '遮罩透明度', type: 'range', min: 0, max: 80, step: 1, unit: '%' },
      {
        key: 'scope',
        label: '作用范围',
        type: 'select',
        options: [
          { value: 'scope', label: '菜单栏&搜索框' },
          { value: 'page', label: '全页面' },
        ],
      },
    ],
  },
  {
    key: 'click',
    name: '点击效果',
    desc: '光圈、冲击波与粒子爆闪',
    params: [
      { key: 'rings', label: '光圈数量', type: 'range', min: 1, max: 3, step: 1, unit: '个' },
      { key: 'ringRadius', label: '光圈最大半径', type: 'range', min: 5, max: 200, step: 1, unit: 'px' },
      { key: 'duration', label: '扩散时长', type: 'range', min: 0.3, max: 1.5, step: 0.05, unit: 's' },
      { key: 'particles', label: '粒子数量', type: 'range', min: 0, max: 120, step: 1, unit: '个' },
      { key: 'particleSpeed', label: '粒子速度', type: 'range', min: 0.5, max: 3, step: 0.1, unit: '倍' },
      { key: 'particleLife', label: '粒子寿命', type: 'range', min: 0.3, max: 2, step: 0.05, unit: 's' },
      {
        key: 'scope',
        label: '触发范围',
        type: 'select',
        options: [
          { value: 'buttons', label: '仅按钮' },
          { value: 'page', label: '全页面' },
        ],
      },
      {
        key: 'types',
        label: '效果类型',
        type: 'multi',
        options: [
          { value: 'ring', label: '光圈' },
          { value: 'spark', label: '粒子爆闪' },
          { value: 'wave', label: '冲击波' },
        ],
      },
    ],
  },
  {
    key: 'field',
    name: '粒子信号场',
    desc: '背景粒子与连线网络',
    params: [
      { key: 'count', label: '粒子数量', type: 'range', min: 10, max: 500, step: 1, unit: '个' },
      { key: 'size', label: '粒子大小', type: 'range', min: 0.5, max: 4, step: 0.1, unit: 'px' },
      { key: 'speed', label: '移动速度', type: 'range', min: 0.1, max: 2, step: 0.1, unit: '倍' },
      { key: 'life', label: '粒子存活时长', type: 'range', min: 1, max: 30, step: 0.5, unit: 's' },
      { key: 'linkOpacity', label: '连线透明度', type: 'range', min: 0, max: 80, step: 1, unit: '%' },
      { key: 'mouseRadius', label: '鼠标交互半径', type: 'range', min: 50, max: 300, step: 1, unit: 'px' },
      {
        key: 'mouseMode',
        label: '鼠标交互模式',
        type: 'select',
        options: [
          { value: 'repel', label: '排斥' },
          { value: 'attract', label: '吸附' },
        ],
      },
      {
        key: 'drift',
        label: '漂浮方向',
        type: 'select',
        options: [
          { value: 'random', label: '随机' },
          { value: 'up', label: '向上' },
          { value: 'down', label: '向下' },
          { value: 'orbit', label: '环绕' },
        ],
      },
      {
        key: 'scope',
        label: '触发范围',
        type: 'select',
        options: [
          { value: 'non-main', label: '非主体' },
          { value: 'page', label: '全页面' },
        ],
      },
      {
        key: 'style',
        label: '样式类型',
        type: 'select',
        options: [
          { value: 'scatter', label: '散漫粒子' },
          { value: 'orbit', label: '引力轨道' },
        ],
      },
    ],
  },
  {
    key: 'decode',
    name: '进入解码动效',
    desc: '切换模块时文字收敛',
    params: [
      { key: 'duration', label: '解码时长', type: 'range', min: 0.3, max: 5, step: 0.05, unit: 's' },
      {
        key: 'scope',
        label: '触发范围',
        type: 'select',
        options: [
          { value: 'title', label: '标题' },
          { value: 'all', label: '全部文本' },
        ],
      },
    ],
  },
  {
    key: 'float',
    name: '悬浮窗聚合消散',
    desc: '悬浮窗隐藏与召回时的粒子聚合消散',
    toggleKey: 'floatAutoHide',
    params: [
      { key: 'dissolve', label: '消散时长', type: 'range', min: 0.5, max: 2, step: 0.05, unit: 's' },
      { key: 'gather', label: '聚合时长', type: 'range', min: 0.5, max: 2, step: 0.05, unit: 's' },
      { key: 'particles', label: '粒子数量', type: 'range', min: 100, max: 2000, step: 1, unit: '个' },
      { key: 'size', label: '粒子大小', type: 'range', min: 0.5, max: 5, step: 0.1, unit: 'px' },
      {
        key: 'style',
        label: '样式类型',
        type: 'select',
        options: [
          { value: 'stardust', label: '星尘坍缩' },
          { value: 'smoke', label: '烟雾吸入' },
          { value: 'data', label: '数据碎片' },
          { value: 'pixel', label: '像素崩解' },
          { value: 'fold', label: '能量折叠' },
          { value: 'beam', label: '光束牵引' },
          { value: 'hologram', label: '全息投影回收' },
        ],
      },
    ],
  },
]

export const FX_PARAM_DEFAULTS = {
  trail: { length: 90, life: 0.55, style: 'line' },
  spotlight: { radius: 80, intensity: 25, feather: 60, mask: 0, scope: 'scope' },
  click: {
    rings: 1,
    ringRadius: 15,
    duration: 0.58,
    particles: 10,
    particleSpeed: 1.5,
    particleLife: 1,
    scope: 'page',
    types: ['ring', 'spark', 'wave'],
  },
  field: {
    count: 100,
    size: 1.5,
    speed: 1,
    life: 10,
    linkOpacity: 50,
    mouseRadius: 150,
    mouseMode: 'repel',
    drift: 'random',
    scope: 'non-main',
    style: 'scatter',
  },
  decode: { duration: 0.42, scope: 'all' },
  float: { dissolve: 0.8, gather: 0.8, particles: 144, size: 2.5, style: 'stardust' },
}

/** 悬浮窗默认样式（按面板）：仅在未通过全局「样式类型」显式覆写时生效；菜单显隐同样使用星尘坍缩 */
export const FLOAT_PANEL_STYLES = {
  rail: 'stardust',
  cmd: 'hologram',
  tm: 'smoke',
  sat: 'fold',
}

const EFFECT_BY_KEY = new Map(FX_EFFECTS.map((e) => [e.key, e]))

export function getFxEffectDef(key) {
  return EFFECT_BY_KEY.get(key) || null
}

function clampNumber(value, def) {
  const fallback = FX_PARAM_DEFAULTS[def.__effect]?.[def.key]
  const raw = Number(value)
  const base = Number.isFinite(raw) ? raw : (Number.isFinite(Number(fallback)) ? Number(fallback) : def.min)
  const clamped = Math.min(def.max, Math.max(def.min, base))
  return Math.round(clamped * 100) / 100
}

function cloneValue(v) {
  return Array.isArray(v) ? v.slice() : v
}

/** 归一化单个特效参数（夹取范围、校验枚举/多选，保证返回全新对象） */
export function normalizeFxEffect(key, raw) {
  const def = EFFECT_BY_KEY.get(key)
  if (!def) return {}
  const defaults = FX_PARAM_DEFAULTS[key] || {}
  const src = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const p of def.params) {
    const fallback = defaults[p.key]
    const v = src[p.key]
    if (p.type === 'range') {
      out[p.key] = clampNumber(v, { ...p, __effect: key })
    } else if (p.type === 'select') {
      const valid = p.options.some((o) => o.value === v)
      out[p.key] = valid ? v : fallback
    } else if (p.type === 'multi') {
      const allowed = new Set(p.options.map((o) => o.value))
      const list = Array.isArray(v) ? v.filter((x, i, arr) => allowed.has(x) && arr.indexOf(x) === i) : null
      out[p.key] = list ? list : cloneValue(fallback)
    } else if (p.type === 'color') {
      out[p.key] = typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback
    } else if (p.type === 'switch') {
      out[p.key] = typeof v === 'boolean' ? v : !!fallback
    } else {
      out[p.key] = v !== undefined ? v : fallback
    }
  }
  return out
}

/** 归一化全部特效参数 */
export function normalizeFxParams(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const eff of FX_EFFECTS) out[eff.key] = normalizeFxEffect(eff.key, src[eff.key])
  return out
}

/** 单个参数取值（供绘制层快捷读取，带 defaults 兜底） */
export function fxParam(params, effect, key) {
  const src = params && typeof params === 'object' ? params[effect] : null
  if (src && src[key] !== undefined) return src[key]
  return FX_PARAM_DEFAULTS[effect]?.[key]
}

/** 仅参数值是否与默认一致（用于恢复默认按钮状态） */
export function isDefaultFxEffect(key, params) {
  const current = normalizeFxEffect(key, params)
  const defaults = normalizeFxEffect(key, FX_PARAM_DEFAULTS[key])
  return JSON.stringify(current) === JSON.stringify(defaults)
}

export function formatFxParamValue(param, value) {
  if (!param) return String(value ?? '')
  if (param.type === 'select') {
    const hit = param.options.find((o) => o.value === value)
    return hit ? hit.label : String(value ?? '')
  }
  if (param.type === 'multi') {
    const arr = Array.isArray(value) ? value : []
    return arr.length ? arr.map((v) => param.options.find((o) => o.value === v)?.label || v).join(' / ') : '未选择'
  }
  if (Number.isFinite(Number(value))) {
    const n = Number(value)
    const dec = param.step && param.step < 0.1 ? 2 : param.step && param.step < 1 ? 2 : (param.step === 1 ? 0 : 1)
    return `${n.toFixed(dec).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}${param.unit || ''}`
  }
  return `${value ?? ''}${param.unit || ''}`
}
