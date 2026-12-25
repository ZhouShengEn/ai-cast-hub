/**
 * 主题可读性（WCAG AA）离线校验工具。
 * - 从 darkroom-theme.css / darkroom-bridge.css 的真实 token 文本解析每套主题
 * - 纯函数计算对比度并给出不达标清单，避免“文档化 token 与实现漂移”
 */

/** 解析 #rgb / #rrggbb / #rrggbbaa 为 [r,g,b] */
export function parseHexColor(input) {
  let h = String(input || '').trim()
  if (!h.startsWith('#')) return null
  h = h.slice(1)
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  if (h.length === 8) h = h.slice(0, 6)
  if (h.length !== 6) return null
  const v = parseInt(h, 16)
  if (!Number.isFinite(v)) return null
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

function channel(v) {
  const s = v / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(rgb) {
  if (!rgb) return 0
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
}

/** WCAG 对比度（保留两位小数，不四舍五入到 0.1，避免 4.49 被抬成 4.5） */
export function contrastRatioHex(a, b) {
  const ca = parseHexColor(a)
  const cb = parseHexColor(b)
  if (!ca || !cb) return null
  const la = relativeLuminance(ca)
  const lb = relativeLuminance(cb)
  const ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
  return Math.round(ratio * 100) / 100
}

/** 解析 CSS 中所有 html[data-theme="x"] { --token: value; } 的块（保留原始值，仅取纯色） */
export function parseThemeBlocks(cssText) {
  const out = {}
  const src = String(cssText || '')
  const re = /html\[data-theme="([a-z0-9-]+)"\][^{]*\{([^}]*)\}/gi
  let m
  while ((m = re.exec(src))) {
    const key = m[1]
    out[key] = out[key] || {}
    const declRe = /--([\w-]+)\s*:\s*([^;]+);/g
    let d
    while ((d = declRe.exec(m[2]))) {
      const name = d[1]
      const val = d[2].trim()
      if (!(name in out[key])) out[key][name] = val
    }
  }
  return out
}

/** 每套主题必须满足 WCAG AA 的前景/背景组合 */
export const AA_TEXT_SURFACES = ['bg', 'panel', 'elev', 'elev2', 'code-bg']
export const AA_FOREGROUND_TOKENS = ['text', 'muted', 'faint', 'signal', 'amber', 'danger', 'success', 'dr-accent-text']
/** 实底强调色上的白字（按钮/头像/徽标） */
export const AA_SOLID_BUTTON_TOKENS = ['dr-accent-solid', 'dr-accent-hover']
export const AA_MIN_RATIO = 4.5

/**
 * 审计解析后的 token：
 * @param {Record<string, Record<string,string>>} tokens theme -> token map
 * @returns {{ok:boolean, checked:number, issues:Array<{theme:string,fg:string,bg:string,ratio:number,min:number}>}}
 */
export function auditThemeContrast(tokens, options = {}) {
  const min = options.min ?? AA_MIN_RATIO
  const themes = options.themes || Object.keys(tokens)
  const issues = []
  let checked = 0
  for (const theme of themes) {
    const t = tokens[theme] || {}
    for (const fg of AA_FOREGROUND_TOKENS) {
      const fgVal = t[fg]
      if (!parseHexColor(fgVal)) continue
      for (const bg of AA_TEXT_SURFACES) {
        const bgVal = t[bg] || (bg === 'code-bg' ? t.codeBg : null)
        if (!parseHexColor(bgVal)) continue
        const ratio = contrastRatioHex(fgVal, bgVal)
        if (ratio == null) continue
        checked += 1
        if (ratio < min) issues.push({ theme, fg, bg, ratio, min })
      }
    }
    for (const fg of AA_SOLID_BUTTON_TOKENS) {
      const fgVal = t[fg]
      if (!parseHexColor(fgVal)) continue
      const ratio = contrastRatioHex(fgVal, '#ffffff')
      checked += 1
      if (ratio != null && ratio < min) issues.push({ theme, fg, bg: 'white', ratio, min })
    }
  }
  return { ok: issues.length === 0, checked, issues }
}

/**
 * 把主题 CSS 合并为 token 表（theme.css 提供语义色，bridge.css 追加派生强调色/成功色）。
 * bridge.css 的块只在其 data-theme 精确匹配时覆盖同名 token。
 */
export function buildThemeTokenTable(themeCss, bridgeCss = '') {
  const base = parseThemeBlocks(themeCss)
  const extra = parseThemeBlocks(bridgeCss)
  const table = {}
  for (const key of Object.keys(base)) {
    table[key] = { ...base[key], ...(extra[key] || {}) }
  }
  for (const key of Object.keys(extra)) {
    if (!table[key]) table[key] = { ...extra[key] }
  }
  return table
}

/** 主题内容区（文档/画板/消息留存/聊天）关键 token 是否齐全，用于避免缺省回退到硬编码浅色 */
export const REQUIRED_CONTENT_TOKENS = ['bg', 'panel', 'elev', 'elev2', 'line', 'line-strong', 'text', 'muted', 'faint', 'signal', 'code-bg']
export function missingContentTokens(tokens) {
  const list = tokens || {}
  return REQUIRED_CONTENT_TOKENS.filter((k) => !list[k] || !String(list[k]).trim())
}
