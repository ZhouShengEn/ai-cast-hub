<template>
  <div class="p-4 md:p-6 w-full space-y-4">
    <!-- ==================== 地址输入 ==================== -->
    <section class="tool-card tool-card-pad">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-lg">⬇️</span>
            <h2 class="tool-section-title">反向代理下载</h2>
          </div>
          <p class="text-xs text-gray-500 mt-1 leading-relaxed">
            粘贴文件直链后，由服务器代为访问源站并实时中转给浏览器下载：隐藏本机 IP / 地区，
            支持 Range 时自动开启多路并发拉取，缓解源站单连接限速。文件不落服务器磁盘、不整份进内存。
          </p>
        </div>
        <button type="button" class="tool-btn shrink-0" @click="fillExample">填入示例地址</button>
      </div>

      <div class="mt-3 flex flex-col md:flex-row gap-2">
        <input
          v-model="urlInput"
          type="url"
          spellcheck="false"
          autocomplete="off"
          class="tool-input tool-input-mono flex-1 min-w-0"
          placeholder="粘贴 http:// 或 https:// 文件直链，例如带签名的 zip / apk / mp4 下载地址"
          @keydown.enter.prevent="handleProbe"
        />
        <button type="button" class="tool-btn-primary shrink-0" :disabled="probing || !urlInput.trim()" @click="handleProbe">
          {{ probing ? '正在探测…' : '解析地址' }}
        </button>
      </div>

      <div v-if="formError" class="mt-2.5 tool-alert-error">✗ {{ formError }}</div>

      <p class="mt-2.5 text-xs text-gray-400 leading-relaxed">
        示例：<code class="px-1.5 py-0.5 rounded bg-surface-100 text-gray-600 break-all">https://github.com/ZhouShengEn/ai-cast-hub/actions/runs/52748913620/artifacts/18240642225</code>
      </p>
    </section>

    <!-- ==================== 解析结果与下载 ==================== -->
    <section v-if="result" class="tool-card tool-card-pad">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <h3 class="tool-section-title truncate" :title="result.fileName">{{ result.fileName || '未命名文件' }}</h3>
            <span class="tool-chip">{{ formatSize(result.size) }}</span>
            <span v-if="result.multiConnection" class="tool-chip">⚡ {{ result.connections }} 路并发</span>
            <span v-else class="tool-chip">单流透传</span>
          </div>
          <p class="mt-1.5 text-xs text-gray-500 break-all">
            类型：<span class="tool-mono">{{ result.mimeType }}</span>
            <span class="mx-2 text-gray-300">|</span>
            Range：<span :class="result.supportsRange ? 'text-green-600' : 'text-gray-400'">{{ result.supportsRange ? '支持' : '不支持' }}</span>
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            v-if="result.downloadUrl"
            type="button"
            class="tool-btn-primary"
            @click="startDownload"
          >
            ⬇ 立即通过服务器下载
          </button>
          <button type="button" class="tool-btn-ghost" :disabled="probing" @click="handleProbe">重新解析</button>
        </div>
      </div>

      <div v-if="result.warning" class="mt-3 tool-alert-warn">⚠ {{ result.warning }}</div>

      <div v-if="started" class="mt-3 tool-alert-info">
        <div>✓ 已触发浏览器下载：<b>{{ result.fileName }}</b>。服务器正在从源站拉取并实时转发，可在浏览器下载列表中查看进度。</div>
        <div class="mt-1 text-gray-500">下载凭证为一次性：若中途取消或失败，请点「重新解析」获取新的下载地址。</div>
      </div>
    </section>

    <!-- ==================== 使用说明 ==================== -->
    <section class="tool-card tool-card-pad">
      <h3 class="tool-section-title">工作原理与注意事项</h3>
      <ol class="mt-2.5 space-y-1.5 text-xs text-gray-500 leading-relaxed list-decimal list-inside">
        <li>服务器先探测目标地址并签发一次性短时凭证，浏览器点击后<u>立刻</u>从本站发起原生下载，无需等待服务器提前下完。</li>
        <li>源站支持 <span class="tool-mono">Accept-Ranges: bytes</span> 且文件大于 8MB 时，服务器并行建立多条 Range 连接，按序写回浏览器，降低单连接限速影响。</li>
        <li>出于安全考虑，禁止代理本机、内网、云元数据地址以及非 80 / 443 端口。</li>
        <li>GitHub Actions Artifact / 网盘等需要登录态的页面地址会返回 HTML 登录页，请先在浏览器点击下载并复制浏览器生成的<b>真实文件直链</b>（通常带签名参数）后再粘贴。</li>
      </ol>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import proxyDownloadApi, { triggerProxyDownload, formatSize } from '../../api/proxyDownload'

const EXAMPLE = 'https://github.com/ZhouShengEn/ai-cast-hub/actions/runs/52748913620/artifacts/18240642225'

const urlInput = ref('')
const probing = ref(false)
const formError = ref('')
const result = ref(null)
const started = ref(false)

function fillExample() {
  urlInput.value = EXAMPLE
  formError.value = ''
}

async function handleProbe() {
  const url = urlInput.value.trim()
  if (!url) { formError.value = '请先粘贴要下载的文件地址'; return }
  probing.value = true
  formError.value = ''
  started.value = false
  result.value = null
  try {
    result.value = await proxyDownloadApi.probe(url)
    if (result.value.warning && !result.value.downloadUrl) {
      formError.value = ''
    }
  } catch (err) {
    formError.value = err?.response?.data?.message || err?.message || '地址解析失败'
  } finally {
    probing.value = false
  }
}

function startDownload() {
  if (!result.value?.downloadUrl) return
  try {
    triggerProxyDownload(result.value.downloadUrl, result.value.fileName)
    started.value = true
  } catch (err) {
    formError.value = err?.message || '触发下载失败'
  }
}
</script>
