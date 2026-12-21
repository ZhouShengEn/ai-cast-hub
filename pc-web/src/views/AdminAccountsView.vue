<template>
  <div class="p-3 md:p-5 max-w-[1380px] mx-auto" data-admin-accounts-page>
    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div>
        <h1 class="text-lg font-semibold text-surface-900">账户列表</h1>
        <p class="text-[11px] text-gray-400 mt-0.5">仅管理员可访问 · 管理员账号固定唯一不可删除，删除普通账号将彻底清理其名下全部数据</p>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-[11px] text-gray-400" data-admin-account-count>{{ accounts.length }} 个账户</span>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border border-surface-200 bg-white text-xs text-gray-600 hover:bg-surface-50 transition-colors"
          :disabled="loading"
          data-admin-refresh
          @click="load"
        >{{ loading ? '加载中…' : '刷新' }}</button>
      </div>
    </div>

    <div v-if="error" class="mb-3 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600" data-admin-error>{{ error }}</div>

    <div class="rounded-2xl border border-surface-200 bg-white overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse min-w-[900px]" data-admin-accounts-table>
          <thead>
            <tr class="bg-surface-50 text-[11px] text-gray-500 border-b border-surface-200">
              <th class="px-3 py-2.5 font-medium whitespace-nowrap">用户名</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap">密码</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap">创建时间</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap">创建 IP</th>
              <th class="px-3 py-2.5 font-medium">磁盘占用</th>
              <th class="px-3 py-2.5 font-medium whitespace-nowrap text-right">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-surface-100">
            <tr v-if="loading && !accounts.length">
              <td colspan="6" class="px-4 py-10 text-center text-xs text-gray-400">加载中…</td>
            </tr>
            <tr v-else-if="!accounts.length">
              <td colspan="6" class="px-4 py-10 text-center text-xs text-gray-400">暂无账户</td>
            </tr>
            <tr
              v-for="acc in accounts"
              :key="acc.id"
              class="align-top transition-colors hover:bg-surface-50/60"
              :data-admin-account-row="acc.id"
              :data-admin-account-username="acc.username"
              :data-admin-account-admin="acc.isAdmin ? 'true' : 'false'"
            >
              <td class="px-3 py-3 whitespace-nowrap">
                <div class="flex items-center gap-1.5">
                  <span class="text-sm font-medium text-gray-800" data-admin-username>{{ acc.username }}</span>
                  <span
                    v-if="acc.isAdmin"
                    class="px-1.5 py-0.5 rounded-full text-[10px] bg-primary-50 text-primary-700 border border-primary-200"
                  >管理员</span>
                  <span v-else class="px-1.5 py-0.5 rounded-full text-[10px] bg-surface-100 text-gray-500">普通账户</span>
                </div>
              </td>
              <td class="px-3 py-3 whitespace-nowrap">
                <code class="px-1.5 py-0.5 rounded bg-surface-50 border border-surface-100 text-xs text-gray-700 select-all" data-admin-password>{{ acc.password || '未记录' }}</code>
              </td>
              <td class="px-3 py-3 whitespace-nowrap text-xs text-gray-600" data-admin-created-at>{{ formatDateTime(acc.createdAt) }}</td>
              <td class="px-3 py-3 whitespace-nowrap text-xs text-gray-600 font-mono" data-admin-created-ip>{{ acc.createdIp || '未记录' }}</td>
              <td class="px-3 py-3 min-w-[240px]" :data-admin-usage-total="acc.diskUsage?.total ?? 0">
                <div class="text-xs font-medium text-gray-800" data-admin-usage-total-text>总占用 {{ formatBytes(acc.diskUsage?.total) }}</div>
                <div class="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-gray-500">
                  <span data-admin-usage-module="chat">AI 对话 {{ formatBytes(acc.diskUsage?.chat) }}</span>
                  <span data-admin-usage-module="messageArchive">消息留存 {{ formatBytes(acc.diskUsage?.messageArchive) }}</span>
                  <span data-admin-usage-module="httpTool">HTTP 调试 {{ formatBytes(acc.diskUsage?.httpTool) }}</span>
                  <span data-admin-usage-module="markdownTool">Markdown On {{ formatBytes(acc.diskUsage?.markdownTool) }}</span>
                  <span data-admin-usage-module="magnetTool">磁力下载 {{ formatBytes(acc.diskUsage?.magnetTool) }}</span>
                </div>
              </td>
              <td class="px-3 py-3 whitespace-nowrap text-right">
                <span v-if="acc.isAdmin" class="text-[11px] text-gray-400">唯一管理员 · 不可删除</span>
                <button
                  v-else
                  type="button"
                  class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 border border-red-200 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-40"
                  :disabled="deletingId === acc.id"
                  :data-admin-delete="acc.id"
                  @click="askDelete(acc)"
                >{{ deletingId === acc.id ? '删除中…' : '删除账户' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <p class="mt-2 text-[10px] text-gray-400 leading-relaxed">
      磁盘占用统计包含该账号在 store.json 中的业务数据与磁盘文件（对话附件、消息留存文件、Markdown 文档、HTTP 接口与记录、磁力任务与下载文件）。
    </p>

    <!-- 删除确认（二次确认） -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="deleteTarget"
          class="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-4"
          data-admin-delete-modal
          @click.self="closeDeleteModal"
        >
          <div class="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-surface-200 p-5" @click.stop>
            <h3 class="text-base font-semibold text-surface-900">确认删除账户</h3>
            <p class="mt-2 text-sm text-gray-600 leading-relaxed">
              确定要删除普通账户 <b class="text-gray-900">「{{ deleteTarget.username }}」</b> 吗？
            </p>
            <div class="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 leading-relaxed">
              删除后将<b>不可恢复</b>，并会彻底清理该账号名下的 AI 对话、消息留存、HTTP 调试、Markdown On、磁力下载任务与文件等全部数据；唯一管理员账号不在可删除范围内。
            </div>
            <p v-if="deleteError" class="mt-2 text-xs text-red-500" data-admin-delete-error>{{ deleteError }}</p>
            <div class="mt-4 flex justify-end gap-2">
              <button
                type="button"
                class="px-3.5 py-2 rounded-lg border border-surface-200 text-xs text-gray-600 hover:bg-surface-50 transition-colors"
                :disabled="!!deletingId"
                data-admin-delete-cancel
                @click="closeDeleteModal"
              >取消</button>
              <button
                type="button"
                class="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
                :disabled="!!deletingId"
                data-admin-delete-confirm
                @click="confirmDelete"
              >{{ deletingId ? '正在清理数据…' : '确认删除' }}</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup>
import { inject, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import adminApi from '../api/admin'

const showToast = inject('showToast', (msg) => console.log('[Toast]', msg))
const router = useRouter()
const accounts = ref([])
const loading = ref(false)
const error = ref('')
const deleteTarget = ref(null)
const deletingId = ref('')
const deleteError = ref('')

function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}
function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const data = await adminApi.listAccounts()
    accounts.value = Array.isArray(data?.list) ? data.list : []
  } catch (err) {
    if (err.status === 403 || err.status === 401) {
      router.replace('/403')
      return
    }
    error.value = '加载账户列表失败：' + (err.message || '未知错误')
  } finally {
    loading.value = false
  }
}

function askDelete(acc) {
  if (!acc || acc.isAdmin) return
  deleteError.value = ''
  deleteTarget.value = acc
}
function closeDeleteModal() {
  if (deletingId.value) return
  deleteTarget.value = null
  deleteError.value = ''
}
async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || target.isAdmin || deletingId.value) return
  deletingId.value = target.id
  deleteError.value = ''
  try {
    await adminApi.deleteAccount(target.id)
    accounts.value = accounts.value.filter((a) => a.id !== target.id)
    deleteTarget.value = null
    showToast(`账户「${target.username}」及全部数据已删除`, 'success')
  } catch (err) {
    if (err.status === 403 && /管理员/.test(err.message || '')) {
      deleteError.value = err.message
    } else {
      deleteError.value = '删除失败：' + (err.message || '未知错误')
    }
    showToast(deleteError.value, 'error')
  } finally {
    deletingId.value = ''
  }
}

onMounted(load)
</script>
