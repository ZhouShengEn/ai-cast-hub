<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      @click.self="$emit('close')"
    >
      <div class="w-full max-w-3xl max-h-[86vh] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h3 class="text-base font-semibold text-surface-900">AI 厂商 API Key 配置</h3>
            <p class="text-xs text-gray-500 mt-0.5">
              同一厂商可录入多条 Key，选择其中一条作为当前生效 Key；Key 加密保存在服务端
            </p>
          </div>
          <button
            type="button"
            class="w-8 h-8 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            aria-label="关闭"
            @click="$emit('close')"
          >✕</button>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto p-5 space-y-3">
          <div
            v-for="row in rows"
            :key="row.provider"
            class="rounded-xl border p-4 transition-colors"
            :class="row.configured ? 'border-green-200 bg-green-50/40' : 'border-surface-200 bg-white'"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-wrap">
                <span class="w-2 h-2 rounded-full shrink-0" :class="row.configured ? 'bg-green-500' : 'bg-gray-300'"></span>
                <span class="text-sm font-semibold text-surface-900">{{ row.label }}</span>
                <code class="text-[11px] text-gray-400 font-mono">{{ row.provider }}</code>
                <span
                  v-if="row.activeKey"
                  class="text-[10px] px-1.5 py-0.5 rounded-full bg-green-100 text-green-700"
                >当前生效 · {{ row.activeKey.keyHint || '已配置' }}</span>
                <span v-else class="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">未配置</span>
              </div>
              <a
                v-if="row.homepage"
                :href="row.homepage"
                target="_blank"
                rel="noopener noreferrer"
                class="text-[11px] text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                :title="`前往 ${row.label} 开放平台官网`"
                :data-provider-homepage="row.provider"
              >开放平台官网 ↗</a>
            </div>

            <!-- 已录入的多条 Key -->
            <div v-if="row.keys.length" class="mt-3 space-y-1.5">
              <div
                v-for="key in row.keys"
                :key="key.id"
                class="flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs"
                :class="key.active ? 'border-primary-500 bg-white' : 'border-surface-200 bg-white/60'"
              >
                <span class="font-mono text-gray-700">{{ key.keyHint || '****' }}</span>
                <template v-if="editingKeyId === key.id">
                  <input
                    v-model="editLabelDraft"
                    maxlength="60"
                    class="w-32 px-2 py-0.5 rounded border border-primary-400 text-xs outline-none"
                    placeholder="输入备注，如：主力账号"
                    :data-key-label-input="key.id"
                    @keydown.enter.prevent="submitKeyLabel(key)"
                    @keydown.esc.prevent="cancelEditKeyLabel"
                  />
                  <button
                    type="button"
                    class="text-[11px] px-1.5 py-0.5 rounded bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
                    :disabled="busy === `label_${key.id}`"
                    :data-save-key-label="key.id"
                    @click="submitKeyLabel(key)"
                  >保存</button>
                  <button
                    type="button"
                    class="text-[11px] px-1.5 py-0.5 rounded border border-surface-200 text-gray-500 hover:bg-surface-50"
                    @click="cancelEditKeyLabel"
                  >取消</button>
                </template>
                <template v-else>
                  <span v-if="key.label" class="text-gray-500 truncate max-w-[160px]" :title="key.label">{{ key.label }}</span>
                  <span v-else class="text-gray-300">未备注</span>
                  <span v-if="key.active" class="text-[10px] px-1.5 py-0.5 rounded-full bg-primary-50 text-primary-600">生效中</span>
                </template>
                <div class="ml-auto flex items-center gap-1.5 shrink-0">
                  <button
                    v-if="editingKeyId !== key.id"
                    type="button"
                    class="text-[11px] px-2 py-1 rounded-lg border border-surface-200 text-gray-600 hover:text-primary-600 hover:border-primary-500 disabled:opacity-50"
                    :disabled="busy === key.id"
                    :data-edit-key-label="key.id"
                    @click="startEditKeyLabel(key)"
                  >改备注</button>
                  <button
                    v-if="!key.active"
                    type="button"
                    class="text-[11px] px-2 py-1 rounded-lg border border-surface-200 text-gray-600 hover:text-primary-600 hover:border-primary-500 disabled:opacity-50"
                    :disabled="busy === key.id"
                    :data-activate-key="key.id"
                    @click="handleActivate(key)"
                  >设为生效</button>
                  <button
                    v-if="editingKeyId !== key.id"
                    type="button"
                    class="text-[11px] px-2 py-1 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 disabled:opacity-50"
                    :disabled="busy === key.id"
                    :data-delete-key="key.id"
                    @click="handleDelete(key)"
                  >删除</button>
                </div>
              </div>
            </div>

            <!-- 新增 Key -->
            <div class="mt-3 flex flex-col sm:flex-row gap-2">
              <input
                v-model="draft[row.provider].apiKey"
                type="password"
                autocomplete="off"
                spellcheck="false"
                class="flex-1 min-w-0 px-3 py-2 rounded-lg border border-surface-200 text-sm font-mono outline-none focus:border-primary-500"
                :placeholder="row.configured ? '新增一条 API Key（备用或替换）' : '输入 API Key'"
                :data-key-input="row.provider"
                @keydown.enter="handleSave(row)"
              />
              <input
                v-model="draft[row.provider].label"
                maxlength="60"
                class="sm:w-40 px-3 py-2 rounded-lg border border-surface-200 text-sm outline-none focus:border-primary-500"
                placeholder="备注（可选）"
                :data-key-label="row.provider"
                @keydown.enter="handleSave(row)"
              />
              <button
                type="button"
                class="shrink-0 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                :disabled="busy === row.provider || !draft[row.provider].apiKey.trim()"
                :data-save-key="row.provider"
                @click="handleSave(row)"
              >{{ busy === row.provider ? '保存中…' : '新增 Key' }}</button>
            </div>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-gray-100 text-[11px] text-gray-400 shrink-0">
          当前已配置 {{ configuredCount }} / {{ rows.length }} 家厂商；在下方为每个厂商选择一条 Key 设为当前生效，对话页将自动使用生效 Key
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, inject, reactive, ref, watch } from 'vue'
import modelApi from '../../api/model'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 厂商信息：[{ provider, label, configured, keyLabel, activeKeyId }] */
  providers: { type: Array, default: () => [] },
  /** 已配置的 Key 列表：[{ id, provider, label, keyHint, active }] */
  apiKeys: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'changed'])

const showToast = inject('showToast', null)
const toast = (message, type = 'info') => {
  if (typeof showToast === 'function') showToast(message, type)
}

const DEFAULT_PROVIDERS = [
  { provider: 'openai', label: 'OpenAI', homepage: 'https://platform.openai.com/' },
  { provider: 'claude', label: 'Claude (Anthropic)', homepage: 'https://console.anthropic.com/' },
  { provider: 'gemini', label: 'Gemini (Google)', homepage: 'https://aistudio.google.com/' },
  { provider: 'qwen', label: '通义千问', homepage: 'https://bailian.console.aliyun.com/' },
  { provider: 'ernie', label: '文心一言', homepage: 'https://console.bce.baidu.com/qianfan/' },
  { provider: 'deepseek', label: 'DeepSeek', homepage: 'https://platform.deepseek.com/' },
  { provider: 'glm', label: '智谱 GLM', homepage: 'https://open.bigmodel.cn/' },
]

const busy = ref('')
const draft = reactive({})
/** 保存 / 删除 / 切换后立即回显，不等待父组件重新拉取 */
const localKeys = ref(null)
/** 备注编辑状态 */
const editingKeyId = ref(null)
const editLabelDraft = ref('')

function ensureDraft() {
  for (const p of DEFAULT_PROVIDERS) {
    if (!draft[p.provider]) draft[p.provider] = { apiKey: '', label: '' }
  }
}
ensureDraft()

const allKeys = computed(() => localKeys.value ?? props.apiKeys ?? [])

const rows = computed(() => {
  const providerByKey = new Map(props.providers.map((p) => [p.provider, p]))
  const all = [...DEFAULT_PROVIDERS]
  for (const p of props.providers) {
    if (!all.some((x) => x.provider === p.provider)) all.push({ provider: p.provider, label: p.label || p.provider })
  }
  return all.map((base) => {
    const meta = providerByKey.get(base.provider) || {}
    const keys = allKeys.value.filter((k) => k?.provider === base.provider)
    const activeKey = keys.find((k) => k.active === true) || keys[0] || null
    return {
      provider: base.provider,
      label: meta.label || base.label || base.provider,
      homepage: meta.homepage || base.homepage || '',
      keys,
      activeKey,
      configured: keys.length > 0 || !!meta.configured,
    }
  })
})

const configuredCount = computed(() => rows.value.filter((r) => r.configured).length)

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    for (const key of Object.keys(draft)) {
      draft[key].apiKey = ''
      draft[key].label = ''
    }
  }
)

watch(
  () => props.apiKeys,
  () => { localKeys.value = null }
)

/** 乐观更新本地 Key 列表：服务端响应后再由父组件刷新校准 */
function optimistic(next) {
  localKeys.value = next
}

async function handleSave(row) {
  const entry = draft[row.provider]
  if (!entry) return
  const apiKey = entry.apiKey.trim()
  if (!apiKey) {
    toast?.('请输入 API Key', 'warning')
    return
  }
  busy.value = row.provider
  try {
    const saved = await modelApi.addApiKey(row.provider, apiKey, entry.label.trim())
    const normalized = {
      id: saved?.id ?? saved?.key?.id ?? null,
      provider: row.provider,
      label: entry.label.trim(),
      keyHint: saved?.keyHint ?? saved?.key?.keyHint ?? '',
      active: saved?.active ?? true,
    }
    const next = allKeys.value.map((k) => (normalized.active ? { ...k, active: false } : k))
    optimistic([...next, normalized])
    entry.apiKey = ''
    entry.label = ''
    toast?.(`${row.label} API Key 已新增`, 'success')
    emit('changed')
  } catch (err) {
    toast?.(`保存失败：${err.message || err}`, 'error')
  } finally {
    busy.value = ''
  }
}

/** 开始修改 Key 备注 */
function startEditKeyLabel(key) {
  editingKeyId.value = key.id
  editLabelDraft.value = key.label || ''
}

function cancelEditKeyLabel() {
  editingKeyId.value = null
  editLabelDraft.value = ''
}

/** 保存 Key 备注（调用后端持久化并本地回显） */
async function submitKeyLabel(key) {
  const label = String(editLabelDraft.value || '').trim().slice(0, 60)
  busy.value = `label_${key.id}`
  try {
    const data = await modelApi.updateApiKeyLabel(key.id, label)
    const savedLabel = data?.key?.label ?? data?.label ?? label
    optimistic(allKeys.value.map((k) => (k.id === key.id ? { ...k, label: savedLabel } : k)))
    editingKeyId.value = null
    editLabelDraft.value = ''
    toast?.('Key 备注已更新', 'success')
    emit('changed')
  } catch (err) {
    toast?.(`修改备注失败：${err.message || err}`, 'error')
  } finally {
    busy.value = ''
  }
}

async function handleActivate(key) {
  busy.value = key.id
  try {
    await modelApi.activateApiKey(key.id)
    optimistic(allKeys.value.map((k) => ({ ...k, active: k.provider === key.provider ? k.id === key.id : k.active })))
    toast?.('已切换当前生效 Key', 'success')
    emit('changed')
  } catch (err) {
    toast?.(`切换失败：${err.message || err}`, 'error')
  } finally {
    busy.value = ''
  }
}

async function handleDelete(key) {
  busy.value = key.id
  try {
    const data = await modelApi.deleteApiKey(key.id)
    let next = allKeys.value.filter((k) => k.id !== key.id)
    if (key.active && data?.replacement) {
      next = next.map((k) => (k.id === data.replacement.id ? { ...k, active: true } : k))
    }
    optimistic(next)
    toast?.('API Key 已删除', 'success')
    emit('changed')
  } catch (err) {
    toast?.(`删除失败：${err.message || err}`, 'error')
  } finally {
    busy.value = ''
  }
}
</script>
