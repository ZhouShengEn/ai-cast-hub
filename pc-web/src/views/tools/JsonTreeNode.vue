<template>
  <!-- 基本类型叶子节点 -->
  <div
    v-if="node.kind === 'primitive'"
    class="leading-6 whitespace-pre-wrap break-all"
    :style="{ paddingLeft: depth * 18 + 16 + 'px' }"
  >
    <template v-if="keyText !== null">
      <span class="text-sky-700">{{ keyText }}</span><span class="text-gray-400">: </span>
    </template>
    <span :class="valueClass">{{ node.text }}</span>
  </div>

  <!-- 对象 / 数组容器 -->
  <template v-else>
    <div class="leading-6 whitespace-pre hover:bg-surface-50 rounded" :style="{ paddingLeft: depth * 18 + 'px' }">
      <button
        type="button"
        class="inline-block w-4 text-center text-gray-400 hover:text-surface-900 select-none align-baseline"
        :title="isCollapsed ? '展开' : '折叠'"
        :aria-expanded="!isCollapsed"
        @click="$emit('toggle', node.path)"
      >
        {{ isCollapsed ? '▸' : '▾' }}
      </button>
      <template v-if="keyText !== null">
        <span class="text-sky-700">{{ keyText }}</span><span class="text-gray-400">: </span>
      </template>
      <span class="text-gray-600">{{ isArray ? '[' : '{' }}</span>
      <template v-if="isCollapsed">
        <span class="text-gray-400"> … </span>
        <span class="text-gray-600">{{ isArray ? ']' : '}' }}</span>
        <span class="ml-1.5 text-[11px] text-gray-400 font-sans">{{ node.count }} 项</span>
      </template>
    </div>

    <template v-if="!isCollapsed">
      <JsonTreeNode
        v-for="entry in visibleEntries"
        :key="entry.node.path"
        :node="entry.node"
        :key-text="entry.keyText"
        :depth="depth + 1"
        :collapsed="collapsed"
        @toggle="$emit('toggle', $event)"
      />
      <button
        v-if="hasMore"
        type="button"
        class="leading-6 text-[11px] text-sky-600 hover:text-sky-800 font-sans"
        :style="{ paddingLeft: depth * 18 + 16 + 'px' }"
        @click.stop="showMore"
      >▸ 显示更多（剩余 {{ node.entries.length - limit }} 项）</button>
      <div
        class="leading-6 whitespace-pre text-gray-600"
        :style="{ paddingLeft: depth * 18 + 16 + 'px' }"
      >
        {{ isArray ? ']' : '}' }}
      </div>
    </template>
  </template>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  node: { type: Object, required: true },
  keyText: { type: String, default: null },
  depth: { type: Number, default: 0 },
  collapsed: { type: Set, required: true },
})

defineEmits(['toggle'])

const CHILD_STEP = 40
const limit = ref(CHILD_STEP)
const visibleEntries = computed(() => (props.node.entries || []).slice(0, limit.value))
const hasMore = computed(() => (props.node.entries?.length || 0) > limit.value)
function showMore() { limit.value += CHILD_STEP }
watch(() => props.node.path, () => { limit.value = CHILD_STEP })

const isArray = computed(() => props.node.kind === 'array')
const isCollapsed = computed(() => props.collapsed.has(props.node.path))

const valueClass = computed(() => {
  switch (props.node.primitiveType) {
    case 'string':
      return 'text-emerald-700'
    case 'number':
      return 'text-amber-600'
    case 'boolean':
      return 'text-purple-600'
    default:
      return 'text-gray-400'
  }
})
</script>
