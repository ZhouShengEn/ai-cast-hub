import { ref, computed } from 'vue'
import markdownApi from '../api/markdownTool'
import archiveApi from '../api/messageArchive'
import chatApi from '../api/chat'
import httpToolApi from '../api/httpTool'
import { useDeviceStore } from '../stores/device'

/** 模糊匹配：不区分大小写，按空格分词，所有词都需命中 */
export function fuzzyMatch(text, query) {
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return { matched: true, score: 0 }
  const hay = String(text || '').toLowerCase()
  let score = 0
  for (const t of tokens) {
    const idx = hay.indexOf(t)
    if (idx < 0) return { matched: false, score: 0 }
    score += idx
  }
  return { matched: true, score }
}

/** 返回高亮分段 [{ text, hit }]，用于下拉结果高亮 */
export function highlightSegments(text, query) {
  const src = String(text ?? '')
  const tokens = [...new Set(String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean))]
  if (!tokens.length) return [{ text: src, hit: false }]
  const lower = src.toLowerCase()
  const marks = new Array(src.length).fill(false)
  for (const t of tokens) {
    if (!t) continue
    let from = 0
    while (from <= lower.length - t.length) {
      const idx = lower.indexOf(t, from)
      if (idx < 0) break
      for (let i = idx; i < idx + t.length; i++) marks[i] = true
      from = idx + Math.max(1, t.length)
    }
  }
  const out = []
  let start = 0
  for (let i = 1; i <= src.length; i++) {
    if (i === src.length || marks[i] !== marks[start]) {
      out.push({ text: src.slice(start, i), hit: marks[start] })
      start = i
    }
  }
  return out
}

const BOARD_FENCE_RE = /```[ \t]*(?:aicast-board|aicast_board|board)[ \t]*\r?\n([\s\S]*?)```/gi
const HTML_BOARD_RE = /data-board\s*=\s*(["'])([\s\S]*?)\1/gi

function safeParseBoard(raw) {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed && Array.isArray(parsed.nodes)) return parsed
    if (typeof parsed === 'string') {
      const again = JSON.parse(parsed)
      if (again && Array.isArray(again.nodes)) return again
    }
  } catch (_) {}
  return null
}

/** 从 Markdown 正文提取画板块：index 与渲染后 .md-board 顺序一致 */
export function extractBoardsFromContent(content) {
  const text = String(content || '')
  const boards = []
  let m
  BOARD_FENCE_RE.lastIndex = 0
  while ((m = BOARD_FENCE_RE.exec(text)) !== null) {
    const board = safeParseBoard(m[1].trim())
    boards.push(describeBoard(board, boards.length))
  }
  if (!boards.length) {
    HTML_BOARD_RE.lastIndex = 0
    const seen = new Set()
    while ((m = HTML_BOARD_RE.exec(text)) !== null) {
      const raw = m[2]
      if (seen.has(raw)) continue
      seen.add(raw)
      boards.push(describeBoard(safeParseBoard(raw), boards.length))
    }
  }
  return boards
}

function describeBoard(board, index) {
  const nodes = Array.isArray(board?.nodes) ? board.nodes : []
  const labels = nodes.map((n) => String(n?.label || '').trim()).filter(Boolean)
  let title = ''
  const settingTitle = board?.settings?.title || board?.title
  if (settingTitle) title = String(settingTitle).trim()
  if (!title) {
    const root = nodes.find((n) => ['root', 'start', 'swimlane_pool', 'frame'].includes(String(n?.kind || '')) && String(n?.label || '').trim())
    title = root ? String(root.label).trim() : (labels[0] || '')
  }
  if (!title) title = `画板 ${index + 1}`
  // 搜索文本：标题 + 所有节点文字，便于按画板内文字定位
  const text = [title, ...labels].join(' ')
  return { index, title, labels, text }
}

/** 纯函数：根据查询构建分组搜索结果 */
export function buildSearchResults({
  query = '',
  docs = [],
  boards = [],
  devices = [],
  commands = [],
  archiveConversations = [],
  archiveFiles = [],
  chatConversations = [],
  httpApis = [],
  maxPerGroup = 6,
} = {}) {
  const q = String(query || '').trim()
  if (!q) {
    // 空查询默认展示常用菜单（真实导航菜单 + 常用指令）：必须补齐 kind:'command'，否则点击项无法命中指令分支
    const limit = Math.max(Number(maxPerGroup) || 6, 12)
    const common = commands
      .filter((c) => c.common || c.quick)
      .map((c) => ({ ...c, kind: 'command' }))
      .slice(0, limit)
    if (!common.length) return []
    return [{ key: 'common', label: '常用菜单', items: common }]
  }
  const groups = []

  const docHits = []
  for (const d of docs) {
    const m = fuzzyMatch(`${d.title || ''} ${d.subtitle || ''}`, q)
    if (m.matched) docHits.push({ ...d, kind: 'doc', score: m.score })
  }
  docHits.sort((a, b) => a.score - b.score)
  if (docHits.length) groups.push({ key: 'doc', label: '文档', items: docHits.slice(0, maxPerGroup) })

  const boardHits = []
  for (const b of boards) {
    const m = fuzzyMatch(`${b.title || ''} ${b.docTitle || ''} ${b.text || ''}`, q)
    if (m.matched) boardHits.push({ ...b, kind: 'board', score: m.score })
  }
  boardHits.sort((a, b) => a.score - b.score)
  if (boardHits.length) groups.push({ key: 'board', label: '画板', items: boardHits.slice(0, maxPerGroup) })

  const deviceHits = []
  for (const dv of devices) {
    const m = fuzzyMatch(`${dv.name || ''} ${dv.subtitle || ''}`, q)
    if (m.matched) deviceHits.push({ ...dv, kind: 'device', score: m.score })
  }
  deviceHits.sort((a, b) => a.score - b.score)
  if (deviceHits.length) groups.push({ key: 'device', label: '设备', items: deviceHits.slice(0, maxPerGroup) })

  const cmdHits = []
  for (const c of commands) {
    const m = fuzzyMatch(`${c.title || ''} ${c.subtitle || ''} ${(c.keywords || []).join(' ')}`, q)
    if (m.matched) cmdHits.push({ ...c, kind: 'command', score: m.score })
  }
  cmdHits.sort((a, b) => a.score - b.score)
  if (cmdHits.length) groups.push({ key: 'cmd', label: '指令', items: cmdHits.slice(0, maxPerGroup) })

  const archiveHits = []
  for (const c of archiveConversations) {
    const title = String(c.title || '未命名会话')
    const m = fuzzyMatch(title, q)
    if (m.matched) archiveHits.push({ ...c, id: `archive:${c.id}`, refId: c.id, conversationId: c.id, kind: 'archive', title, subtitle: '消息留存 · 会话', score: m.score })
  }
  archiveHits.sort((a, b) => a.score - b.score)
  if (archiveHits.length) groups.push({ key: 'archive', label: '消息留存 · 会话', items: archiveHits.slice(0, maxPerGroup) })

  const archiveFileHits = []
  for (const f of archiveFiles) {
    const name = String(f.name || f.filename || '未命名文件')
    const m = fuzzyMatch(name, q)
    if (m.matched) archiveFileHits.push({ ...f, id: `archiveFile:${f.id}`, refId: f.id, kind: 'archiveFile', title: name, subtitle: `消息留存 · ${f.conversationTitle || '会话'} · 文件`, score: m.score + 1 })
  }
  archiveFileHits.sort((a, b) => a.score - b.score)
  if (archiveFileHits.length) groups.push({ key: 'archiveFile', label: '消息留存 · 文件', items: archiveFileHits.slice(0, maxPerGroup) })

  const chatHits = []
  for (const c of chatConversations) {
    const title = String(c.title || '未命名对话')
    const m = fuzzyMatch(title, q)
    if (m.matched) chatHits.push({ ...c, id: `chat:${c.id}`, refId: c.id, kind: 'chat', title, subtitle: 'AI 对话 · 对话标题', score: m.score })
  }
  chatHits.sort((a, b) => a.score - b.score)
  if (chatHits.length) groups.push({ key: 'chat', label: 'AI 对话', items: chatHits.slice(0, maxPerGroup) })

  const httpHits = []
  for (const a of httpApis) {
    const name = String(a.name || '未命名接口')
    const m = fuzzyMatch(`${name} ${a.folderName || ''} ${a.method || ''}`, q)
    if (m.matched) httpHits.push({ ...a, id: `http:${a.id}`, refId: a.id, kind: 'httpApi', title: name, subtitle: `HTTP 调试 · ${a.method || 'GET'}${a.folderName ? ' · ' + a.folderName : ''}`, score: m.score })
  }
  httpHits.sort((a, b) => a.score - b.score)
  if (httpHits.length) groups.push({ key: 'httpApi', label: 'HTTP 调试 · 接口', items: httpHits.slice(0, maxPerGroup) })

  return groups
}

const CONTENT_CONCURRENCY = 6
// 列表接口不返回正文；按 id + updatedAt 缓存已拉取的正文，避免重复请求
const contentCache = new Map()

async function hydrateDocContents(target, items, list) {
  const queue = []
  items.forEach((d, idx) => {
    const raw = list[idx] || {}
    if (typeof raw.content === 'string') {
      d.content = raw.content
      return
    }
    const cached = contentCache.get(d.id)
    if (cached && cached.updatedAt === d.updatedAt) {
      d.content = cached.content
      return
    }
    queue.push(idx)
  })
  let cursor = 0
  async function worker() {
    while (cursor < queue.length) {
      const idx = queue[cursor++]
      const item = items[idx]
      try {
        const res = await markdownApi.getFile(item.id)
        const file = res?.file || res?.data || res || {}
        const content = String(file.content ?? '')
        contentCache.set(item.id, { updatedAt: item.updatedAt, content })
        if (target.value[idx]) target.value[idx].content = content
      } catch (_) {
        // 单个文档失败不影响其它文档与搜索
      }
    }
  }
  const workers = Array.from({ length: Math.min(CONTENT_CONCURRENCY, queue.length) }, () => worker())
  await Promise.all(workers)
}

/** 真实数据源：文档列表 + 画板（文档内容内） + 设备 store */
export function useSearchData() {
  const deviceStore = useDeviceStore()
  const docs = ref([])
  const archiveConversations = ref([])
  const archiveFiles = ref([])
  const chatConversations = ref([])
  const httpApis = ref([])
  const loading = ref(false)
  const loadedAt = ref(0)

  async function loadBusinessLists() {
    const [arcConvRes, arcFileRes, chatRes, httpRes, httpFolderRes] = await Promise.allSettled([
      archiveApi.listConversations(),
      archiveApi.listFiles(),
      chatApi.getConversations(),
      httpToolApi.listApis(),
      httpToolApi.listFolders ? httpToolApi.listFolders() : Promise.resolve({ list: [] }),
    ])
    try {
      const convs = arcConvRes.status === 'fulfilled' ? arcConvRes.value : null
      const list = Array.isArray(convs?.list) ? convs.list : Array.isArray(convs) ? convs : []
      archiveConversations.value = list.map((c) => ({ id: c.id, title: String(c.title || '未命名会话') }))
      const titleOf = new Map(archiveConversations.value.map((c) => [String(c.id), c.title]))
      const fv = arcFileRes.status === 'fulfilled' ? arcFileRes.value : null
      const files = Array.isArray(fv?.list) ? fv.list : Array.isArray(fv) ? fv : []
      archiveFiles.value = files.map((f) => ({
        id: f.id,
        name: String(f.name || f.filename || '未命名文件'),
        conversationId: f.conversationId ?? f.conversation_id ?? null,
        conversationTitle: titleOf.get(String(f.conversationId ?? f.conversation_id)) || '',
      }))
    } catch (_) {}
    try {
      const cv = chatRes.status === 'fulfilled' ? chatRes.value : null
      const list = Array.isArray(cv) ? cv : Array.isArray(cv?.list) ? cv.list : []
      chatConversations.value = list.map((c) => ({ id: c.id, title: String(c.title || '未命名对话') }))
    } catch (_) {}
    try {
      const hv = httpRes.status === 'fulfilled' ? httpRes.value : null
      const list = Array.isArray(hv?.list) ? hv.list : Array.isArray(hv) ? hv : []
      const fv = httpFolderRes.status === 'fulfilled' ? httpFolderRes.value : null
      const folders = Array.isArray(fv?.list) ? fv.list : []
      const folderName = new Map(folders.map((f) => [String(f.id), f.name]))
      httpApis.value = list.map((a) => ({ id: a.id, name: String(a.name || '未命名接口'), method: a.method || 'GET', url: a.url || '', folderName: folderName.get(String(a.folderId)) || '' }))
    } catch (_) {}
  }

  async function loadDocs(force = false) {
    const now = Date.now()
    if (!force && loadedAt.value && now - loadedAt.value < 5000) return docs.value
    loading.value = true
    loadBusinessLists().catch(() => {})
    try {
      const res = await markdownApi.listFiles()
      const list = Array.isArray(res?.list) ? res.list : Array.isArray(res) ? res : []
      const items = list.map((f) => ({
        id: f.id,
        title: String(f.title || '无标题文档'),
        content: String(f.content || ''),
        updatedAt: f.updatedAt || f.createdAt || '',
      }))
      docs.value = items
      loadedAt.value = Date.now()
      // 正文异步补齐（画板从文档内容检索）；期间标题/设备/指令已可搜索
      await hydrateDocContents(docs, items, list)
    } catch (_) {
      // 未登录 / 网络异常时保持已有缓存（不阻塞本地搜索）
    } finally {
      loading.value = false
    }
    return docs.value
  }

  const devices = computed(() => {
    const out = []
    const seen = new Set()
    const push = (d) => {
      if (!d) return
      const key = String(d.uuid || d.id || d.deviceUuid || d.name || d.deviceName || '')
      if (!key || seen.has(key)) return
      seen.add(key)
      const name = String(d.name || d.deviceName || d.device_name || '未命名设备')
      const platform = String(d.platform || d.os || '设备')
      const online = d.isOnline === true || d.online === true
      out.push({
        id: key,
        name,
        title: name,
        subtitle: `${platform} · ${online ? '在线' : '离线'}`,
        online,
        raw: d,
      })
    }
    for (const d of deviceStore.pairedDevices || []) push(d)
    push(deviceStore.device)
    return out
  })

  return { docs, devices, archiveConversations, archiveFiles, chatConversations, httpApis, loading, loadDocs }
}
