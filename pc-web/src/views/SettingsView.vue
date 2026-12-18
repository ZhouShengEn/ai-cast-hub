<template>
  <div class="p-3 md:p-4 h-full min-h-0 overflow-y-auto">
    <div class="max-w-3xl mx-auto space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-lg font-semibold text-surface-900">设置</h1>
        <span class="text-[11px] text-gray-400">应用偏好与快捷操作配置</span>
      </div>

      <!-- 快捷键配置模块 -->
      <section class="rounded-2xl border border-surface-200 bg-white overflow-hidden" data-shortcuts-section>
        <div class="px-4 py-3 border-b border-surface-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-surface-900">快捷键配置</h2>
            <p class="text-[11px] text-gray-500 mt-0.5">自定义快捷键，快速跳转打开对应功能页面；快捷键全局生效（输入框/编辑中不触发）</p>
          </div>
          <button
            type="button"
            class="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-surface-200 text-gray-600 hover:bg-surface-50 transition-colors"
            data-shortcuts-reset-all
            @click="resetAll"
          >全部重置</button>
        </div>

        <ul class="divide-y divide-surface-100">
          <li
            v-for="item in rows"
            :key="item.id"
            class="px-4 py-3 flex flex-wrap items-center gap-3 transition-colors"
            :class="recordingId === item.id ? 'bg-primary-50' : 'hover:bg-surface-50'"
            :data-shortcut-row="item.id"
          >
            <span class="w-8 h-8 rounded-lg bg-surface-100 flex items-center justify-center text-base shrink-0">{{ item.icon }}</span>
            <div class="flex-1 min-w-[150px]">
              <div class="text-sm text-gray-800 font-medium">{{ item.label }}</div>
              <div class="text-[11px] text-gray-400">{{ item.description }} · <span class="font-mono">{{ item.path }}</span></div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <template v-if="recordingId === item.id">
                <span
                  class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-primary-400 bg-white text-xs text-primary-700 min-w-[148px] justify-center animate-pulse"
                  data-shortcut-recording
                >请按下快捷键…（Esc 取消）</span>
              </template>
              <template v-else>
                <span class="inline-flex items-center gap-1" data-shortcut-value>
                  <kbd
                    v-for="part in splitShortcut(rowShortcuts[item.id])"
                    :key="part"
                    class="px-1.5 py-0.5 rounded-md border border-surface-200 bg-surface-50 text-[11px] font-medium text-gray-700 shadow-sm"
                  >{{ part }}</kbd>
                  <span v-if="!rowShortcuts[item.id]" class="text-[11px] text-gray-400">未设置</span>
                </span>
                <button
                  type="button"
                  class="px-2 py-1 rounded-lg text-xs font-medium bg-primary-600 text-white hover:bg-primary-700 transition-colors"
                  :data-shortcut-edit="item.id"
                  @click="startRecording(item.id)"
                >修改</button>
                <button
                  type="button"
                  class="px-2 py-1 rounded-lg text-xs font-medium border border-surface-200 text-gray-500 hover:bg-surface-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  :data-shortcut-reset="item.id"
                  :disabled="isDefault(item.id)"
                  @click="resetOne(item.id)"
                >重置</button>
              </template>
            </div>

            <p
              v-if="errors[item.id]"
              class="w-full text-[11px] text-red-500"
              data-shortcut-error
            >{{ errors[item.id] }}</p>
          </li>
        </ul>

        <div class="px-4 py-2.5 bg-surface-50 border-t border-surface-100 text-[11px] text-gray-500 leading-relaxed">
          规则：快捷键至少包含 Ctrl / Alt / ⌘ 之一（F1–F12 可单独使用）；不可使用 Esc；不能与其它功能冲突（冲突时会提示并拒绝保存）。修改后立即生效，保存在当前浏览器本地。
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { inject, onMounted, onUnmounted, reactive, ref } from 'vue'
import {
  SHORTCUT_DEFS,
  loadShortcuts,
  saveShortcut,
  resetShortcut,
  resetAllShortcuts,
  normalizeEventCombo,
  isValidShortcut,
  findShortcutConflict,
  formatShortcut,
  splitShortcut,
  setShortcutRecording,
} from '../utils/shortcuts'

const showToast = inject('showToast', (msg, type) => console.log('[Toast]', type, msg))

const rows = SHORTCUT_DEFS
const shortcuts = reactive({ ...loadShortcuts() })
const rowShortcuts = shortcuts
const recordingId = ref(null)
const errors = reactive({})

function isDefault(id) {
  const def = SHORTCUT_DEFS.find((d) => d.id === id)
  return def ? shortcuts[id] === def.defaultShortcut : false
}

function clearError(id) {
  if (id) delete errors[id]
}

function startRecording(id) {
  if (recordingId.value && recordingId.value !== id) {
    errors[recordingId.value] = '已取消上一次修改，请重新按下快捷键'
  }
  clearError(id)
  recordingId.value = id
  setShortcutRecording(true)
}

function stopRecording() {
  if (recordingId.value) clearError(recordingId.value)
  recordingId.value = null
  setShortcutRecording(false)
}

function cancelRecording() {
  stopRecording()
}

function resetOne(id) {
  if (recordingId.value === id) stopRecording()
  const def = SHORTCUT_DEFS.find((d) => d.id === id)
  if (!def) return
  // 默认快捷键若与当前其它自定义项冲突：提示并拒绝重置（保持原值）
  const conflict = findShortcutConflict(def.defaultShortcut, id, shortcuts)
  if (conflict) {
    errors[id] = `默认快捷键「${formatShortcut(def.defaultShortcut)}」已被「${conflict.label}」占用，请先修改该项`
    showToast(errors[id], 'error')
    return
  }
  shortcuts[id] = resetShortcut(id)
  clearError(id)
  showToast(`「${def.label}」快捷键已重置为 ${formatShortcut(shortcuts[id])}`, 'success')
}

function resetAll() {
  if (recordingId.value) stopRecording()
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (!window.confirm('确认将所有快捷键重置为默认值？')) return
  }
  const map = resetAllShortcuts()
  Object.assign(shortcuts, map)
  for (const key of Object.keys(errors)) delete errors[key]
  showToast('全部快捷键已重置为默认值', 'success')
}

function onKeydown(event) {
  if (!recordingId.value) return
  // 防止输入法合成期间误判
  if (event.isComposing) return
  // Esc：取消录制（独立处理，不写入配置）
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelRecording()
    return
  }
  // 只按修饰键：等待用户继续按主键，不报错
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS'].includes(event.key)) {
    event.preventDefault()
    return
  }
  event.preventDefault()
  event.stopPropagation()

  const combo = normalizeEventCombo(event)
  if (!combo) return
  const id = recordingId.value
  if (!isValidShortcut(combo)) {
    errors[id] = '快捷键需包含 Ctrl / Alt 修饰键（F1–F12 除外），Esc 不可用'
    return
  }
  const conflict = findShortcutConflict(combo, id, shortcuts)
  if (conflict) {
    errors[id] = `快捷键「${formatShortcut(combo)}」已被「${conflict.label}」占用，请更换`
    showToast(errors[id], 'error')
    return
  }
  const result = saveShortcut(id, combo)
  if (!result.ok) {
    errors[id] = result.message
    showToast(result.message, 'error')
    return
  }
  shortcuts[id] = result.combo
  clearError(id)
  recordingId.value = null
  setShortcutRecording(false)
  const def = SHORTCUT_DEFS.find((d) => d.id === id)
  showToast(`「${def?.label || id}」快捷键已设置为 ${formatShortcut(result.combo)}`, 'success')
}

function onStorageSync() {
  Object.assign(shortcuts, loadShortcuts())
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('aicast:shortcuts-changed', onStorageSync)
  window.addEventListener('storage', onStorageSync)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('aicast:shortcuts-changed', onStorageSync)
  window.removeEventListener('storage', onStorageSync)
  stopRecording()
})
</script>
