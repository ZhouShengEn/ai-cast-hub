import { reactive } from 'vue'
import archiveApi from '../api/messageArchive'

/**
 * 消息留存上传管理器（模块级单例）：
 * 上传状态与 rAF 进度循环独立于页面组件生命周期，切换页面后继续上传，
 * 回到消息留存界面仍能看到进行中的进度与已上传内容；
 * 上传异常中断时会在对应会话落库一条「文件上传失败」消息。
 */
const state = reactive({ groups: [], revision: 0 })
let progressRaf = 0
let hooks = { onCommit: null, onRefresh: null }
const MAX_CONCURRENT_UPLOADS = 3

export function getOutgoingGroups() {
  return state.groups
}
export function getUploadRevision() {
  return state.revision
}
export function configureArchiveUploadHooks(next) {
  hooks = { ...hooks, ...(next || {}) }
}

export function scheduleProgress() {
  if (!progressRaf && typeof requestAnimationFrame === 'function') {
    progressRaf = requestAnimationFrame(tickProgress)
  }
}
function tickProgress() {
  progressRaf = 0
  let animating = false
  let waiting = false
  for (const group of state.groups) {
    if (group.state !== 'uploading') continue
    for (const item of group.items) {
      const target = item.state === 'done' ? 100 : item.state === 'error' ? item.shown : Math.min(item.percent, 99)
      if (item.shown === target) continue
      const next = item.shown + (target - item.shown) * 0.2
      item.shown = Math.abs(target - next) < 0.3 ? target : next
      if (item.shown !== target) animating = true
    }
    if (group.items.length && group.items.every((t) => t.state === 'done' || t.state === 'error')) {
      if (group.items.every((t) => t.shown >= 99.5)) {
        group.ready = true
        group.resolveReady?.()
      } else waiting = true
    } else waiting = true
  }
  if (animating || waiting) scheduleProgress()
}

/** 上传单个文件，实时更新进度 / 速度 / 剩余时间 */
function uploadItem(item, convId) {
  return new Promise((resolve) => {
    const request = archiveApi.uploadFileStream(item.file, {
      conversationId: convId,
      onProgress: (percent, loaded, total) => {
        if (item.aborted) return
        const now = performance.now()
        const dt = (now - item.lastT) / 1000
        if (!item.lastT) {
          item.lastT = now
          item.lastLoaded = loaded
        } else if (dt > 0.08) {
          const instant = (loaded - item.lastLoaded) / dt
          item.speed = item.speed ? item.speed * 0.65 + instant * 0.35 : instant
          item.eta = item.speed > 0 ? ((total || item.file.size) - loaded) / item.speed : 0
          item.lastT = now
          item.lastLoaded = loaded
        }
        item.percent = percent
        item.loaded = loaded
        item.total = total || item.file.size
        scheduleProgress()
      },
    })
    item.xhr = request.xhr
    request
      .then((uploaded) => {
        item.fileId = uploaded.file.id
        item.state = 'done'
        item.percent = 100
        item.speed = 0
        item.eta = 0
        scheduleProgress()
        resolve(true)
      })
      .catch((err) => {
        if (item.aborted) return resolve(false)
        item.state = 'error'
        item.error = '上传失败：' + err.message
        scheduleProgress()
        resolve(false)
      })
  })
}

async function uploadGroupFiles(group, convId) {
  const queue = group.items.filter((t) => t.state !== 'done')
  const workers = Array.from({ length: Math.min(MAX_CONCURRENT_UPLOADS, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift()
      item.state = 'uploading'
      await uploadItem(item, convId)
    }
  })
  await Promise.all(workers)
}

function waitGroupReady(group) {
  if (group.ready) return Promise.resolve()
  return new Promise((resolve) => {
    group.resolveReady = resolve
    scheduleProgress()
  })
}

/** 上传失败时在会话内落库一条失败提示消息，切换页面/刷新后仍可见 */
async function reportFailureMessage(group, reason) {
  if (group.failureReported) return
  group.failureReported = true
  const names = group.items.filter((t) => t.state === 'error').map((t) => t.file?.name).filter(Boolean).join('、')
  try {
    await archiveApi.sendMessage({
      conversationId: group.convId,
      content: `⚠️ 文件上传失败：${names || '未知文件'}（${reason || '网络异常'}）`,
      type: 'text',
    })
    state.revision += 1
    hooks.onRefresh?.()
  } catch (_) {}
}

export function removeGroup(group) {
  group.discarded = true
  group.resolveReady?.()
  const idx = state.groups.findIndex((g) => g.id === group.id)
  if (idx !== -1) state.groups.splice(idx, 1)
  for (const item of group.items) {
    item.aborted = true
    try { item.xhr?.abort?.() } catch (_) {}
    if (item.previewUrl) {
      try { URL.revokeObjectURL(item.previewUrl) } catch (_) {}
      item.previewUrl = ''
    }
  }
}

async function runGroup(group) {
  const convId = group.convId
  group.state = 'uploading'
  group.error = ''
  if (group.items.some((t) => t.state !== 'done')) {
    scheduleProgress()
    await uploadGroupFiles(group, convId)
  }
  if (group.discarded) return
  if (group.items.some((t) => t.state === 'error')) {
    group.state = 'failed'
    group.error = '部分文件上传失败，可点击重试'
    await reportFailureMessage(group, group.error)
    return
  }
  if (group.items.length) await waitGroupReady(group)
  if (group.discarded) return
  group.state = 'sending'
  try {
    const data = await archiveApi.sendMessage({
      conversationId: convId,
      content: group.content,
      type: group.items.length ? undefined : 'text',
      fileIds: group.items.length ? group.items.map((t) => t.fileId) : undefined,
      quote: group.quote,
    })
    removeGroup(group)
    state.revision += 1
    hooks.onCommit?.(group, data.message)
    hooks.onRefresh?.()
  } catch (err) {
    group.state = 'failed'
    group.error = '发送失败：' + err.message
    await reportFailureMessage(group, group.error)
  }
}

export function enqueueUploadGroup(group) {
  state.groups.push(group)
  runGroup(group)
}

export function retryUploadGroup(group) {
  if (group.state !== 'failed') return
  for (const item of group.items) {
    if (item.state === 'error') {
      item.state = 'queued'
      item.percent = 0
      item.shown = 0
      item.loaded = 0
      item.error = ''
    }
  }
  group.ready = false
  runGroup(group)
}

export function discardUploadGroup(group) {
  removeGroup(group)
}
