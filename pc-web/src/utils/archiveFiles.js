/**
 * 消息留存：文件从右侧文件列表删除后，把消息内对应的文件同步标记为「已删除」。
 *
 * 服务端 clearFiles 会保留文件元数据并把 cleared_at 置位，publicMessage 中
 * 每个文件带 cleared 标记、全部文件被清除时 fileCleared 为 true。
 * 前端在文件列表清除成功后立即调用本函数，无需重新拉取消息即可让气泡内的
 * 文件卡片显示「已删除」并禁用点击/预览/下载。
 *
 * @param {Array} messages 消息数组（支持响应式对象，原地修改）
 * @param {Iterable} ids 被清除的文件 id 集合
 * @returns {boolean} 是否有消息内的文件状态发生变化
 */
export function applyFilesCleared(messages, ids) {
  const wanted = new Set(Array.from(ids || [], String))
  if (!wanted.size || !Array.isArray(messages)) return false
  let changedAny = false
  for (const msg of messages) {
    if (!msg) continue
    const hasFilesArray = Array.isArray(msg.files) && msg.files.length > 0
    let changed = false
    if (hasFilesArray) {
      for (const f of msg.files) {
        if (f && wanted.has(String(f.id)) && !f.cleared) {
          f.cleared = true
          changed = true
        }
      }
    } else if (msg.fileId && wanted.has(String(msg.fileId)) && !msg.fileCleared) {
      // 兼容旧版仅单文件字段的消息
      msg.fileCleared = true
      changed = true
    }
    if (!changed) continue
    changedAny = true
    if (hasFilesArray) {
      // 以 files 的整体清除状态为准（全部文件被清除才视为整条消息已清除）
      msg.fileCleared = msg.files.every((f) => !!(f && f.cleared))
    }
  }
  return changedAny
}
