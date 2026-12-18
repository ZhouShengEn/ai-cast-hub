import { ref } from 'vue'
import { useFileStore } from '../stores/file'
import client from '../api/client.js'

/**
 * 文件传输接收 Composable
 *
 * 通过 DataChannel 接收分片文件数据，支持进度、
 * 内存缓冲（Blob 降级）和 SHA-256 校验。
 *
 * 支持断点续传：
 * - 每接收一个分片即向服务器报告，供发送方查询已收分片
 * - 连接中断后保留分片缓冲，重连后可继续接收
 * - 30 分钟无活动自动过期
 *
 * @returns {{ startReceiving, onProgress, onComplete, onError, progress, isReceiving, getReceivedChunks, markInterrupted, cleanup }}
 */
export function useFileTransfer() {
  const fileStore = useFileStore()
  const progress = ref(0)
  const isReceiving = ref(false)

  let _onProgress = null
  let _onComplete = null
  let _onError = null
  let chunks = []
  let transferMeta = null
  let receivedCount = 0
  let _transferId = null
  let _transferTimeout = null

  /** 传输超时：30 分钟（中断态保留缓冲 10 分钟便于续传） */
  const TRANSFER_TIMEOUT_MS = 30 * 60 * 1000
  const INTERRUPTED_TIMEOUT_MS = 10 * 60 * 1000
  /** 安全上限：分片数 / 单分片大小 / 文件大小（2GB） */
  const MAX_CHUNKS = 100000
  const MAX_CHUNK_BYTES = 16 * 1024 * 1024
  const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024

  function _isValidChunkCount(n) {
    return Number.isInteger(n) && n > 0 && n <= MAX_CHUNKS
  }

  /**
   * 开始接收文件
   * @param {object} meta - { id, fileName, fileSize, totalChunks, checksum, transferId }
   */
  function startReceiving(meta) {
    if (!meta || typeof meta !== 'object') throw new Error('文件传输元数据非法')
    const totalChunks = Number(meta.totalChunks)
    const fileSize = Number(meta.fileSize) || 0
    // 边界校验：拒绝超大文件/异常分片数，避免按恶意 totalChunks 预分配海量数组导致内存溢出
    if (!_isValidChunkCount(totalChunks)) throw new Error('文件分片数非法或超出上限')
    if (fileSize < 0 || fileSize > MAX_FILE_BYTES) throw new Error('文件大小超出上限（2GB）')
    // 如果已有正在进行中的传输，先清理
    if (transferMeta && isReceiving.value) {
      console.warn('[FileTransfer] 已有进行中的传输，先清理旧传输')
    }

    _clearTransferTimeout()
    transferMeta = {
      id: meta.id || `transfer_${Date.now()}`,
      fileName: String(meta.fileName || 'unknown').slice(0, 255),
      fileSize,
      totalChunks,
      checksum: meta.checksum || null,
    }
    _transferId = meta.transferId || null

    // 断点续传：保留已有分片，仅把缓冲数组调整到新的 totalChunks 长度
    if (meta.resume && chunks.length > 0) {
      if (chunks.length !== totalChunks) {
        const newChunks = new Array(totalChunks)
        const copyLen = Math.min(chunks.length, totalChunks)
        for (let i = 0; i < copyLen; i++) {
          newChunks[i] = chunks[i]
        }
        chunks = newChunks
      }
      // 以实际已收分片数重算，避免旧计数与缓冲不一致
      receivedCount = chunks.filter(Boolean).length
      console.log(`[FileTransfer] 断点续传: 已有 ${receivedCount}/${transferMeta.totalChunks} 分片`)
    } else {
      // 全新传输或缓冲已丢失，重新初始化
      chunks = new Array(totalChunks)
      receivedCount = 0
    }

    progress.value = transferMeta.totalChunks > 0
      ? Math.min(100, Math.round((receivedCount / transferMeta.totalChunks) * 100))
      : 0
    isReceiving.value = true

    const item = fileStore.addTransfer({
      ...transferMeta,
      status: 'transferring',
    })

    // 启动超时计时器
    _resetTransferTimeout()

    return item
  }

  /**
   * 处理接收到的数据分片
   * @param {object} header - { type, seq, total }
   * @param {ArrayBuffer} data
   */
  function handleChunk(header, data) {
    if (!transferMeta || !isReceiving.value) return
    if (!header || typeof header !== 'object') return

    const seq = Number(header.seq)
    const total = header.total !== undefined ? Number(header.total) : transferMeta.totalChunks
    if (!_isValidChunkCount(total)) {
      console.warn('[FileTransfer] 非法分片总数，忽略:', header.total)
      return
    }
    if (!Number.isInteger(seq) || seq < 0 || seq >= total) {
      console.warn('[FileTransfer] 分片序号越界，忽略:', header.seq)
      return
    }
    if (!data || typeof data.byteLength !== 'number' || data.byteLength > MAX_CHUNK_BYTES) {
      console.warn('[FileTransfer] 分片数据非法或过大，忽略')
      return
    }

    if (total !== transferMeta.totalChunks) {
      transferMeta.totalChunks = total
      // 调整缓冲数组大小
      if (chunks.length !== total) {
        const newChunks = new Array(total)
        const copyLen = Math.min(chunks.length, total)
        for (let i = 0; i < copyLen; i++) {
          newChunks[i] = chunks[i]
        }
        chunks = newChunks
        receivedCount = newChunks.filter(Boolean).length
      }
    }
    if (chunks.length < total) chunks.length = total

    if (!chunks[seq]) {
      chunks[seq] = data
      receivedCount++
    }

    // 向服务器报告已接收分片（用于断点续传），fire-and-forget
    if (_transferId) {
      client.post(`/file/transfer/${_transferId}/chunk`, { chunkIndex: seq })
        .catch(() => { /* 静默失败，不影响传输 */ })
    }

    const pct =
      transferMeta.totalChunks > 0
        ? Math.min(100, Math.round((receivedCount / transferMeta.totalChunks) * 100))
        : 0
    progress.value = pct
    fileStore.updateTransferProgress(transferMeta.id, {
      receivedChunks: receivedCount,
      totalChunks: transferMeta.totalChunks,
    })

    if (_onProgress) _onProgress(pct)

    // 活动重置超时计时器
    _resetTransferTimeout()

    // 检查是否完成
    if (receivedCount >= transferMeta.totalChunks) {
      finishReceiving()
    }
  }

  /** 完成接收，拼装 Blob */
  async function finishReceiving() {
    isReceiving.value = false
    progress.value = 100
    _clearTransferTimeout()

    try {
      // 拼装所有分片
      const totalSize = chunks.reduce((sum, c) => sum + (c ? c.byteLength : 0), 0)
      const merged = new Uint8Array(totalSize)
      let offset = 0
      for (let i = 0; i < chunks.length; i++) {
        if (chunks[i]) {
          merged.set(new Uint8Array(chunks[i]), offset)
          offset += chunks[i].byteLength
        }
      }

      // 校验 SHA-256（如果提供了）
      if (transferMeta.checksum) {
        const hashBuffer = await crypto.subtle.digest('SHA-256', merged)
        const hashArray = Array.from(new Uint8Array(hashBuffer))
        const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
        if (hashHex !== transferMeta.checksum) {
          throw new Error(`文件校验失败: 期望 ${transferMeta.checksum.slice(0, 8)}..., 实际 ${hashHex.slice(0, 8)}...`)
        }
      }

      const blob = new Blob([merged])
      fileStore.completeTransfer(transferMeta.id, blob)
      if (_onComplete) _onComplete(blob, transferMeta)

      // 清理
      chunks = []
      transferMeta = null
      receivedCount = 0
      _transferId = null
    } catch (err) {
      fileStore.updateTransferProgress(transferMeta.id, {
        receivedChunks: receivedCount,
        totalChunks: transferMeta.totalChunks,
        status: 'failed',
      })
      if (_onError) _onError(err)
    }
  }

  /**
   * 获取已接收的分片索引列表（用于断点续传查询）
   */
  function getReceivedChunks() {
    const received = []
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i]) received.push(i)
    }
    return received
  }

  /**
   * 标记传输中断（连接断开但保留缓冲以便恢复）
   */
  function markInterrupted() {
    if (!transferMeta) return
    isReceiving.value = false
    fileStore.markTransferInterrupted(transferMeta.id, receivedCount, transferMeta.totalChunks)
    console.log(`[FileTransfer] 传输中断: ${transferMeta.fileName}, 已收 ${receivedCount}/${transferMeta.totalChunks}`)
    // 保留 chunks/transferMeta/_transferId 以便续传，但缩短保留时长避免长期占用内存
    _clearTransferTimeout()
    const metaId = transferMeta.id
    _transferTimeout = setTimeout(() => {
      if (transferMeta && transferMeta.id === metaId && !isReceiving.value) {
        fileStore.expireTransfer(metaId)
        cleanup()
      }
    }, INTERRUPTED_TIMEOUT_MS)
  }

  /**
   * 清理所有传输状态
   */
  function cleanup() {
    _clearTransferTimeout()
    chunks = []
    transferMeta = null
    receivedCount = 0
    _transferId = null
    progress.value = 0
    isReceiving.value = false
  }

  // ---- 内部方法 ----

  /** 重置超时计时器（每次活动时调用） */
  function _resetTransferTimeout() {
    _clearTransferTimeout()
    _transferTimeout = setTimeout(() => {
      console.warn(`[FileTransfer] 传输超时: ${transferMeta?.fileName}, 已收 ${receivedCount}/${transferMeta?.totalChunks}`)
      if (transferMeta) {
        fileStore.expireTransfer(transferMeta.id)
      }
      cleanup()
    }, TRANSFER_TIMEOUT_MS)
  }

  /** 清除超时计时器 */
  function _clearTransferTimeout() {
    if (_transferTimeout) {
      clearTimeout(_transferTimeout)
      _transferTimeout = null
    }
  }

  /** 注册进度回调 */
  function onProgress(callback) {
    _onProgress = callback
  }

  /** 注册完成回调 */
  function onComplete(callback) {
    _onComplete = callback
  }

  /** 注册错误回调 */
  function onError(callback) {
    _onError = callback
  }

  return {
    startReceiving,
    handleChunk,
    onProgress,
    onComplete,
    onError,
    progress,
    isReceiving,
    getReceivedChunks,
    markInterrupted,
    cleanup,
  }
}
