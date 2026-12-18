/**
 * 磁力链接下载工具 — REST API 路由
 *
 * 挂载于 /api/v1/magnet-tool（在 src/routes/index.js 中挂载）。
 * 常规接口复用全局 deviceAuth；流媒体接口 /stream/** 在 src/index.js 中放行
 * （<video>/<audio> 标签与下载链接无法携带自定义认证头，任务 UUID 不可枚举）。
 *
 * 接口：
 *   GET    /tasks                         任务 / 历史列表（按创建时间倒序）
 *   POST   /tasks                         创建下载任务 { magnet }
 *   GET    /tasks/:id                     单个任务详情
 *   POST   /tasks/:id/pause               暂停任务
 *   POST   /tasks/:id/resume              继续 / 重试任务
 *   DELETE /tasks/:id                     删除任务（含文件与历史）
 *   POST   /history/clear                 清空非活动历史记录
 *   GET    /stream/:id/:fileIndex         边下边播 / 下载文件（支持 Range，?download=1 以附件下载）
 */

const { Router } = require('express')
const fs = require('fs')
const path = require('path')
const { pipeline } = require('stream')

const logger = require('../../utils/logger')
const manager = require('./manager')
const { extractMagnetFromText } = require('./magnet')

const router = Router()

const ok = (res, data, message = 'ok') => res.json({ code: 0, data, message })
const fail = (res, status, message) => res.status(status).json({ code: status, data: null, message })

function handleError(res, err) {
  const status = Number(err && err.status) || 500
  if (status >= 500) logger.error(`[Magnet] 请求处理失败: ${err && err.stack ? err.stack : err}`)
  if (res.headersSent) return res.destroy()
  return fail(res, status, (err && err.message) || '操作失败')
}

// ============================================================
// 任务管理
// ============================================================

router.get('/tasks', (req, res) => {
  try {
    ok(res, { list: manager.listTasks() })
  } catch (err) {
    handleError(res, err)
  }
})

/** 下载历史（后端持久化于 server/data/store.json 的 magnetTool.history，可直接读取；同一磁力仅一条） */
router.get('/history', (req, res) => {
  try {
    ok(res, { list: manager.listTasks() })
  } catch (err) {
    handleError(res, err)
  }
})

router.post('/tasks', async (req, res) => {
  try {
    const body = req.body || {}
    let magnet = typeof body.magnet === 'string' ? body.magnet.trim() : ''
    // 容错：即使请求里带了一段包含 magnet 链接的文字，也自动提取第一条链接
    if (magnet && !/^magnet:\?/i.test(magnet)) {
      const extracted = extractMagnetFromText(magnet)
      if (extracted) magnet = extracted
    }
    const result = await manager.createTask(magnet)
    let message = '已开始解析并下载'
    if (result.shared) {
      const status = result.task && result.task.status
      if (status === 'done') message = '服务器上已有该文件，已直接加入你的历史记录（无需重复下载）'
      else if (status === 'metadata' || status === 'downloading') message = '该文件正在下载中，已加入你的历史记录，与其它下载共用进度'
      else message = '已加入你的历史记录，接着下载服务器上未完成的部分'
    } else if (result.reused) {
      const status = result.task && result.task.status
      if (status === 'done') message = '该磁力链接已下载完成，已更新历史记录时间'
      else if (status === 'metadata' || status === 'downloading') message = '该磁力链接已在下载中，已更新历史记录时间'
      else message = '已重新开始下载并更新历史记录时间'
    }
    ok(res, result, message)
  } catch (err) {
    handleError(res, err)
  }
})

router.get('/tasks/:id', (req, res) => {
  try {
    const task = manager.getTask(req.params.id)
    if (!task) return fail(res, 404, '任务不存在或已被删除')
    ok(res, { task })
  } catch (err) {
    handleError(res, err)
  }
})

router.post('/tasks/:id/pause', async (req, res) => {
  try {
    const task = await manager.pauseTask(req.params.id)
    ok(res, { task }, '任务已暂停')
  } catch (err) {
    handleError(res, err)
  }
})

router.post('/tasks/:id/resume', async (req, res) => {
  try {
    const task = await manager.resumeTask(req.params.id)
    ok(res, { task }, '已重新开始下载')
  } catch (err) {
    handleError(res, err)
  }
})

router.delete('/tasks/:id', async (req, res) => {
  try {
    await manager.deleteTask(req.params.id)
    ok(res, {}, '任务已删除')
  } catch (err) {
    handleError(res, err)
  }
})

router.post('/history/clear', async (req, res) => {
  try {
    const removed = await manager.clearInactiveTasks()
    ok(res, { removed }, `已清理 ${removed} 条历史记录`)
  } catch (err) {
    handleError(res, err)
  }
})

// ============================================================
// 流媒体 / 文件下载（无需认证头，已在 index.js 白名单放行）
// ============================================================

/**
 * 解析 HTTP Range 请求头
 * @param {string|undefined} header
 * @param {number} size 文件总字节数
 * @returns {{start:number,end:number,partial:boolean}|{error:string}}
 */
function parseRange(header, size) {
  if (!header) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim())
  if (!match) return { error: '不支持的 Range 请求格式' }
  const [, startText, endText] = match
  if (startText === '' && endText === '') return { error: 'Range 请求为空' }

  let start
  let end
  if (startText === '') {
    const suffix = Number(endText)
    if (!Number.isFinite(suffix) || suffix <= 0) return { error: 'Range 请求无效' }
    start = Math.max(size - suffix, 0)
    end = size - 1
  } else {
    start = Number(startText)
    end = endText === '' ? size - 1 : Math.min(Number(endText), size - 1)
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
    return { error: '请求的范围超出文件大小' }
  }
  return { start, end, partial: true }
}

/** 解析并限制文件绝对路径在任务下载目录内，防止路径穿越 */
function resolveInside(savePath, relativePath) {
  try {
    const root = path.resolve(savePath)
    const target = path.resolve(root, relativePath)
    if (target !== root && target.startsWith(root + path.sep)) return target
  } catch (_) {}
  return null
}

/** 生成 Content-Disposition（filename* 支持中文文件名） */
function contentDisposition(type, filename) {
  const fallback = String(filename || 'download').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename || 'download')}`
}

router.get('/stream/:id/:fileIndex', async (req, res) => {
  let stream = null
  try {
    const task = manager.getRuntimeTask(req.params.id, true)
    if (!task) return fail(res, 404, '任务不存在或已被删除')

    const index = Number(req.params.fileIndex)
    if (!Number.isInteger(index) || index < 0) return fail(res, 400, '文件编号无效')

    const fileMeta = (task.files || [])[index]
    if (!fileMeta) {
      if (task.status === 'metadata' || !task.files || task.files.length === 0) {
        if (task.status === 'metadata') return fail(res, 409, '种子元数据尚未解析完成，请稍候再试')
        if (task.status === 'error' && task.error) return fail(res, 409, task.error)
        return fail(res, 409, '种子元数据尚未解析完成，请稍候再试')
      }
      return fail(res, 404, '文件不存在')
    }

    const size = Number(fileMeta.length) || 0
    const baseHeaders = {
      'Content-Type': fileMeta.mime || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Content-Disposition': contentDisposition(req.query.download === '1' ? 'attachment' : 'inline', fileMeta.name),
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; media-src 'self'; img-src 'self'; sandbox",
    }

    if (size <= 0) {
      res.writeHead(200, { ...baseHeaders, 'Content-Length': 0 })
      return res.end()
    }

    const range = parseRange(req.headers.range, size)
    if (range.error) {
      res.setHeader('Content-Range', `bytes */${size}`)
      return fail(res, 416, range.error)
    }
    const { start, end, partial } = range
    const headers = { ...baseHeaders, 'Content-Length': end - start + 1 }
    if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${size}`

    const status = partial ? 206 : 200

    // 已下载完成（任务 done 或该文件进度 100%）：直接复用本地已有文件，不再走 P2P / 重新下载
    const fileDone = task.status === 'done' || Number(fileMeta.progress) >= 1
    if (fileDone) {
      const candidate = resolveInside(task.savePath, fileMeta.path)
      if (!candidate) {
        return fail(res, 410, '文件已不在下载目录中（可能被移动或清理），请删除该任务后重新下载')
      }
      try {
        const stat = fs.statSync(candidate)
        if (!stat.isFile() || stat.size !== size) {
          return fail(res, 410, '文件已不在下载目录中（可能被移动或清理），请删除该任务后重新下载')
        }
      } catch (_) {
        return fail(res, 410, '文件已不在下载目录中（可能被移动或清理），请删除该任务后重新下载')
      }
      res.writeHead(status, headers)
      stream = fs.createReadStream(candidate, { start, end })
    } else {
      // 未下载完成：必须处于下载中，使用 WebTorrent 文件流按 Range 边下边播
      if (task.status === 'metadata') {
        return fail(res, 409, '种子元数据尚未解析完成，请稍候再试')
      }
      if (task.status === 'paused' || task.status === 'error' || task.status === 'interrupted') {
        return fail(res, 409, '任务当前未在下载中，请先继续下载后再播放或下载该文件')
      }
      if (!task.torrent || !task.torrent.files) {
        return fail(res, 409, '任务当前未在下载中，请先继续下载后再播放或下载该文件')
      }
      const torrentFile = task.torrent.files[index]
      if (!torrentFile) return fail(res, 404, '文件不存在')
      try {
        stream = torrentFile.createReadStream({ start, end })
      } catch (err) {
        logger.warn(`[Magnet] 创建文件流失败 ${task.id}/${index}: ${err.message}`)
        return fail(res, 500, '创建文件流失败，请稍后重试')
      }
      res.writeHead(status, headers)
    }

    // 客户端中断（取消下载 / 拖动播放进度 / 关闭页面）或本地读取失败时安全结束，避免未捕获异常导致服务退出
    res.on('error', (err) => {
      if (!err || !['ERR_STREAM_WRITE_AFTER_END', 'ECONNRESET', 'EPIPE'].includes(err.code)) {
        logger.warn(`[Magnet] 响应写入异常 ${task.id}/${index}: ${(err && err.message) || err}`)
      }
      if (stream && !stream.destroyed) stream.destroy()
    })
    res.on('close', () => {
      if (stream && !stream.destroyed) stream.destroy()
    })
    pipeline(stream, res, (err) => {
      if (!err) return
      if (['ERR_STREAM_PREMATURE_CLOSE', 'ERR_STREAM_DESTROYED', 'ECONNRESET', 'EPIPE'].includes(err.code)) {
        if (logger.debug) logger.debug(`[Magnet] 客户端中断文件流 ${task.id}/${index}: ${err.message}`)
        return
      }
      logger.warn(`[Magnet] 流传输中断 ${task.id}/${index}: ${err.message}`)
    })
  } catch (err) {
    if (stream && !stream.destroyed) stream.destroy()
    handleError(res, err)
  }
})

module.exports = router
