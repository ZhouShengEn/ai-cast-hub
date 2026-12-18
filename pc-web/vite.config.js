import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

/**
 * 把 pdf.js 的标准字体与 CMap 资源随构建产物一起发布到 /pdfjs/。
 * PDF 内未嵌入字体（如 Helvetica）和中文扫描件依赖这些资源才能正常渲染。
 */
function pdfjsAssets() {
  return {
    name: 'pdfjs-assets',
    apply: 'build',
    closeBundle() {
      const pkgRoot = path.resolve(path.dirname(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs')), '..')
      const target = path.resolve(__dirname, 'dist', 'pdfjs')
      for (const dir of ['standard_fonts', 'cmaps']) {
        if (!existsSync(path.join(pkgRoot, dir))) continue
        mkdirSync(target, { recursive: true })
        cpSync(path.join(pkgRoot, dir), path.join(target, dir), { recursive: true })
      }
    },
  }
}

export default defineConfig({
  plugins: [vue(), pdfjsAssets()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true
      }
    }
  },
  // 本地部署验证：npm run preview 托管构建产物（dist），同样把接口转发到后端
  preview: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true
      }
    }
  }
})
