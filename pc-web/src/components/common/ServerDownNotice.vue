<template>
  <!-- 全局一次性服务端不可用提示：独立于任何页面与主题外壳，样式由当前主题 CSS 变量驱动 -->
  <Transition name="sd-pop">
    <div v-if="visible" class="sd-wrap" role="alert" aria-live="assertive" data-server-down-notice>
      <div class="sd-card" :class="{ 'is-eco': eco }">
        <span class="sd-corner sd-tl"></span>
        <span class="sd-corner sd-tr"></span>
        <span class="sd-corner sd-bl"></span>
        <span class="sd-corner sd-br"></span>
        <span class="sd-sweep"></span>
        <span class="sd-scan"></span>

        <div class="sd-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <circle class="sd-ring sd-ring-1" cx="24" cy="24" r="20" />
            <circle class="sd-ring sd-ring-2" cx="24" cy="24" r="14" />
            <path class="sd-bolt" d="M26 8 14 26h8l-2 14 13-19h-8z" />
          </svg>
        </div>

        <div class="sd-body">
          <div class="sd-kicker"><span class="sd-led"></span>SYSTEM ALERT · CONNECTION LOST</div>
          <div class="sd-title">服务端连接中断</div>
          <div class="sd-desc">暂时无法连接到服务，请检查服务状态或网络；恢复后刷新页面即可继续。</div>
        </div>

        <div class="sd-actions">
          <button type="button" class="sd-retry" @click="reload">重新检测</button>
          <button type="button" class="sd-close" title="关闭提示" aria-label="关闭提示" @click="dismiss">×</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { SERVER_UNAVAILABLE_EVENT } from '../../composables/useServerUnavailable'

const visible = ref(false)
const eco = ref(false)
let hideTimer = 0

function dismiss() {
  visible.value = false
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0 }
}
function reload() {
  try { window.location.reload() } catch (_) { dismiss() }
}
function onUnavailable() {
  if (visible.value) return
  try { eco.value = localStorage.getItem('darkroom.perf') === 'eco' } catch (_) { eco.value = false }
  visible.value = true
  hideTimer = setTimeout(dismiss, 8000)
}

onMounted(() => {
  window.addEventListener(SERVER_UNAVAILABLE_EVENT, onUnavailable)
})
onUnmounted(() => {
  window.removeEventListener(SERVER_UNAVAILABLE_EVENT, onUnavailable)
  if (hideTimer) clearTimeout(hideTimer)
})
</script>

<style scoped>
.sd-wrap {
  position: fixed;
  top: 52px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  width: min(560px, calc(100vw - 24px));
  pointer-events: none;
}
.sd-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 12px;
  overflow: hidden;
  pointer-events: auto;
  color: var(--text, #e8f0f8);
  font-family: var(--font-sans, system-ui, sans-serif);
  background: color-mix(in srgb, var(--panel, #0b111b) 93%, transparent);
  border: 1px solid color-mix(in srgb, var(--danger, #ff5d6c) 65%, var(--line-strong, #8fa3b8));
  backdrop-filter: blur(12px);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--danger, #ff5d6c) 16%, transparent),
    0 18px 52px rgba(0, 0, 0, .46),
    0 0 34px color-mix(in srgb, var(--danger, #ff5d6c) 26%, transparent);
  animation: sdIn .42s var(--spring, cubic-bezier(.16, 1, .3, 1)) both;
}
.sd-sweep {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(112deg,
    transparent 18%,
    color-mix(in srgb, var(--danger, #ff5d6c) 20%, transparent) 46%,
    color-mix(in srgb, var(--signal, #00f0d4) 18%, transparent) 54%,
    transparent 82%);
  background-size: 220% 100%;
  animation: sdSweep 3.4s ease-in-out infinite;
}
.sd-scan {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: .55;
  background: repeating-linear-gradient(to bottom,
    color-mix(in srgb, var(--signal, #00f0d4) 7%, transparent) 0 1px,
    transparent 1px 4px);
}
.sd-corner {
  position: absolute;
  width: 12px;
  height: 12px;
  pointer-events: none;
  border-color: var(--danger, #ff5d6c);
  border-style: solid;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--danger, #ff5d6c) 70%, transparent));
}
.sd-tl { left: 0; top: 0; border-width: 2px 0 0 2px; border-radius: 10px 0 0 0; }
.sd-tr { right: 0; top: 0; border-width: 2px 2px 0 0; border-radius: 0 10px 0 0; }
.sd-bl { left: 0; bottom: 0; border-width: 0 0 2px 2px; border-radius: 0 0 0 10px; }
.sd-br { right: 0; bottom: 0; border-width: 0 2px 2px 0; border-radius: 0 0 10px 0; }
.sd-icon {
  position: relative;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.sd-icon svg { width: 100%; height: 100%; overflow: visible; }
.sd-ring {
  fill: none;
  stroke: var(--danger, #ff5d6c);
  transform-origin: 24px 24px;
}
.sd-ring-1 { stroke-width: 1.2; stroke-dasharray: 5 4; opacity: .85; animation: sdSpin 9s linear infinite; }
.sd-ring-2 { stroke: var(--signal, #00f0d4); stroke-width: 1; opacity: .5; animation: sdSpin 6s linear infinite reverse; }
.sd-bolt {
  fill: var(--danger, #ff5d6c);
  filter: drop-shadow(0 0 7px color-mix(in srgb, var(--danger, #ff5d6c) 80%, transparent));
  animation: sdPulse 1.6s ease-in-out infinite;
}
.sd-body { position: relative; flex: 1; min-width: 0; }
.sd-kicker {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--danger, #ff5d6c);
  font: 600 9px/1.2 var(--font-mono, monospace);
  letter-spacing: .14em;
  text-transform: uppercase;
}
.sd-led {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--danger, #ff5d6c);
  box-shadow: 0 0 8px var(--danger, #ff5d6c);
  animation: sdPulse 1.4s ease-in-out infinite;
}
.sd-title {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: .04em;
}
.sd-desc {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted, #8ba0b8);
  overflow-wrap: anywhere;
}
.sd-actions { position: relative; display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.sd-retry {
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  cursor: pointer;
  font: 600 11px/1 var(--font-sans, system-ui, sans-serif);
  color: var(--text, #e8f0f8);
  background: color-mix(in srgb, var(--danger, #ff5d6c) 16%, var(--elev2, #162133));
  border: 1px solid color-mix(in srgb, var(--danger, #ff5d6c) 60%, transparent);
  box-shadow: 0 0 14px color-mix(in srgb, var(--danger, #ff5d6c) 20%, transparent);
  transition: transform .16s ease, box-shadow .16s ease, background .16s ease;
}
.sd-retry:hover {
  background: color-mix(in srgb, var(--danger, #ff5d6c) 28%, var(--elev2, #162133));
  box-shadow: 0 0 20px color-mix(in srgb, var(--danger, #ff5d6c) 42%, transparent);
  transform: translateY(-1px);
}
.sd-close {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
  color: var(--muted, #8ba0b8);
  background: transparent;
  border: 1px solid var(--line-strong, rgba(143, 163, 184, .28));
  transition: color .16s ease, border-color .16s ease;
}
.sd-close:hover { color: var(--text, #e8f0f8); border-color: var(--danger, #ff5d6c); }

.sd-pop-enter-active { transition: opacity .3s ease, transform .36s var(--spring, cubic-bezier(.16, 1, .3, 1)); }
.sd-pop-leave-active { transition: opacity .22s ease, transform .22s ease; }
.sd-pop-enter-from { opacity: 0; transform: translate(-50%, -18px) scale(.94); }
.sd-pop-leave-to { opacity: 0; transform: translate(-50%, -10px) scale(.97); }

@keyframes sdIn {
  0% { opacity: 0; transform: translateY(-14px) scale(.96); filter: brightness(1.5); }
  60% { opacity: 1; transform: translateY(1px) scale(1.005); }
  100% { opacity: 1; transform: translateY(0) scale(1); filter: brightness(1); }
}
@keyframes sdSweep { 0%, 100% { background-position: 120% 0; } 50% { background-position: -120% 0; } }
@keyframes sdSpin { to { transform: rotate(360deg); } }
@keyframes sdPulse { 0%, 100% { opacity: .65; } 50% { opacity: 1; } }

.sd-card.is-eco .sd-sweep,
.sd-card.is-eco .sd-ring,
.sd-card.is-eco .sd-bolt,
.sd-card.is-eco .sd-led { animation: none !important; }
@media (prefers-reduced-motion: reduce) {
  .sd-card, .sd-sweep, .sd-ring, .sd-bolt, .sd-led { animation: none !important; }
}
@media (max-width: 600px) {
  .sd-wrap { top: 8px; }
  .sd-card { padding: 10px 12px; gap: 10px; }
  .sd-icon { flex-basis: 34px; width: 34px; height: 34px; }
  .sd-kicker { font-size: 8px; letter-spacing: .08em; }
  .sd-title { font-size: 13px; }
  .sd-desc { font-size: 10px; }
  .sd-retry { padding: 0 8px; font-size: 10px; }
}
</style>
