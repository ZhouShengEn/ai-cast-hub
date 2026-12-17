<template>
  <div data-token-usage>
    <!-- 标题栏 -->
    <div class="flex items-center justify-between mb-2">
      <h3 class="text-sm font-semibold text-gray-700">📊 Token 用量</h3>
      <button
        type="button"
        class="text-xs text-primary-600 hover:text-primary-700"
        data-toggle-token-detail
        @click="collapsed = !collapsed"
      >
        {{ collapsed ? '展开明细' : '收起明细' }}
      </button>
    </div>

    <!-- 全局 / 当前设备汇总 -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
      <div class="rounded-lg border border-primary-100 bg-primary-50/60 px-3 py-2" data-token-global>
        <p class="text-[11px] text-gray-500 mb-0.5">🌐 全局总消耗（全部设备）</p>
        <p class="text-base font-bold text-primary-700 leading-tight">
          {{ formatNum(global.totalTokens) }} <span class="text-[11px] font-normal text-gray-500">tokens</span>
        </p>
        <p class="text-[11px] text-gray-500 mt-0.5">
          输入 {{ formatNum(global.totalInputTokens) }} / 输出 {{ formatNum(global.totalOutputTokens) }}
          · {{ global.totalRequests }} 次请求 · 约 ¥{{ formatCost(global.totalCost) }}
        </p>
      </div>
      <div class="rounded-lg border border-surface-200 bg-surface-50 px-3 py-2" data-token-device>
        <p class="text-[11px] text-gray-500 mb-0.5">💻 当前设备消耗</p>
        <p class="text-base font-bold text-gray-800 leading-tight">
          {{ formatNum(summary.totalTokens) }} <span class="text-[11px] font-normal text-gray-500">tokens</span>
        </p>
        <p class="text-[11px] text-gray-500 mt-0.5">
          输入 {{ formatNum(summary.totalInputTokens) }} / 输出 {{ formatNum(summary.totalOutputTokens) }}
          · {{ summary.totalRequests }} 次请求 · 约 ¥{{ formatCost(summary.totalCost) }}
        </p>
      </div>
    </div>

    <!-- 明细：按模型 / 按会话 -->
    <div v-if="!collapsed" class="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <div>
        <h4 class="text-xs font-semibold text-gray-500 mb-1.5">按模型统计</h4>
        <div class="space-y-1.5 max-h-44 overflow-y-auto pr-1">
          <div v-for="item in modelStats" :key="item.model" class="flex items-center gap-2" data-token-model>
            <span class="text-xs text-gray-600 w-28 truncate" :title="item.model">{{ item.model }}</span>
            <div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
              <div
                class="h-full bg-primary-500 rounded-full transition-all duration-300"
                :style="{ width: barWidth('model', item) + '%' }"
              ></div>
            </div>
            <span class="text-[11px] text-gray-500 w-24 text-right shrink-0">
              {{ formatNum(item.totalTokens) }} · ¥{{ formatCost(item.cost) }}
            </span>
          </div>
          <p v-if="!modelStats.length" class="text-xs text-gray-400 text-center py-3">暂无数据，开始对话后自动统计</p>
        </div>
      </div>

      <div>
        <h4 class="text-xs font-semibold text-gray-500 mb-1.5">按会话统计</h4>
        <div class="space-y-1.5 max-h-44 overflow-y-auto pr-1">
          <div v-for="item in convStats" :key="item.conversationId ?? 'none'" class="flex items-center gap-2" data-token-conv>
            <span class="text-xs text-gray-600 w-28 truncate" :title="item.title">{{ item.title }}</span>
            <div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
              <div
                class="h-full bg-emerald-500 rounded-full transition-all duration-300"
                :style="{ width: barWidth('conv', item) + '%' }"
              ></div>
            </div>
            <span class="text-[11px] text-gray-500 w-24 text-right shrink-0">
              {{ formatNum(item.totalTokens) }} · ¥{{ formatCost(item.cost) }}
            </span>
          </div>
          <p v-if="!convStats.length" class="text-xs text-gray-400 text-center py-3">暂无会话消耗记录</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  /** Token 统计数据：{ summary, global, byModel, byConversation } */
  stats: {
    type: Object,
    default: () => ({ summary: {}, global: {}, byModel: [], byConversation: [] }),
  },
})

const collapsed = ref(true)

const summary = computed(() => props.stats?.summary || {})
const global = computed(() => props.stats?.global || {})
const modelStats = computed(() => (Array.isArray(props.stats?.byModel) ? props.stats.byModel : []))
const convStats = computed(() => (Array.isArray(props.stats?.byConversation) ? props.stats.byConversation : []))

const maxModelTokens = computed(() => Math.max(...modelStats.value.map((m) => m.totalTokens || 0), 1))
const maxConvTokens = computed(() => Math.max(...convStats.value.map((c) => c.totalTokens || 0), 1))

function barWidth(kind, item) {
  const max = kind === 'model' ? maxModelTokens.value : maxConvTokens.value
  if (!max) return 0
  return Math.max(2, Math.round(((item.totalTokens || 0) / max) * 100))
}

/** 格式化数字：>=1M 用 M，>=1K 用 K */
function formatNum(n) {
  const v = Number(n) || 0
  if (v >= 1000000) return (v / 1000000).toFixed(2) + 'M'
  if (v >= 1000) return (v / 1000).toFixed(1) + 'K'
  return String(v)
}

/** 人民币金额 */
function formatCost(n) {
  const v = Number(n) || 0
  if (v === 0) return '0.0000'
  if (v < 0.01) return v.toFixed(6)
  return v.toFixed(4)
}
</script>
