import colors from 'tailwindcss/colors'

/**
 * 颜色统一走 CSS 变量（--dr-*）：
 * - :root 默认值 = Tailwind 原始色板（朴素主题完全保持源码样式）
 * - 非朴素主题由 src/assets/darkroom-bridge.css 重映射到 DARKROOM 语义 token
 * - 支持 /透明度 修饰符（color-mix 保留 token 的 1.5s 色彩过渡）
 */
const v = (name) => {
  const ref = `var(${name})`
  return ({ opacityValue } = {}) => {
    if (opacityValue === undefined || opacityValue === null) return ref
    return `color-mix(in srgb, ${ref} calc(${opacityValue} * 100%), transparent)`
  }
}

const groups = [
  'gray', 'slate', 'zinc', 'neutral', 'stone',
  'red', 'orange', 'amber', 'yellow', 'lime',
  'green', 'emerald', 'teal', 'cyan', 'sky',
  'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
]
const themed = {}
for (const g of groups) {
  const src = colors[g]
  const out = {}
  for (const shade of Object.keys(src)) {
    if (typeof src[shade] === 'string') out[shade] = v(`--dr-${g}-${shade}`)
  }
  themed[g] = out
}

const primary = {}
for (const shade of ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900']) {
  primary[shade] = v(`--dr-primary-${shade}`)
}
const surface = {}
for (const shade of ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900']) {
  surface[shade] = v(`--dr-surface-${shade}`)
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        ...themed,
        white: v('--dr-white'),
        black: v('--dr-black'),
        primary,
        surface,
      },
    },
  },
  plugins: [],
}
