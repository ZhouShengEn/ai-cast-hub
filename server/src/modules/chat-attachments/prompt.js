/**
 * AI 对话附件 → 模型输入解析
 *
 * 用户消息中的附件以 Markdown 行保存（图片 / 文件），发送给模型前：
 * - 文本类文件：读取内容并拼接进模型输入；
 * - 图片：以 data URL 形式拼接进模型输入（供多模态 / 文本模型读取标记）；
 * - 二进制文件：附带元信息占位说明。
 *
 * 对话完成后由 conversationService 调用 cleanupAttachments 清理服务端文件与元数据。
 */

const fs = require('fs');
const path = require('path');
const store = require('./store');

const ATTACHMENT_URL_RE = /\/api\/v1\/chat\/attachments\/([A-Za-z0-9_-]+)/g;
const ATT_IMAGE_LINE_RE = /^!\[([^\]]*)\]\(\/api\/v1\/chat\/attachments\/([^)\s/]+)\)\s*$/;
const ATT_FILE_LINE_RE = /^\[📎 ([^\]]+)\]\(\/api\/v1\/chat\/attachments\/([^)\s/]+)\)\s*$/;

const TEXT_MIME_RE = /^(text\/|application\/(json|xml|javascript|x-javascript|x-yaml|yaml|x-sh|sql|rtf)|image\/svg\+xml)/i;
const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.log', '.xml', '.yaml', '.yml',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h',
  '.css', '.scss', '.html', '.htm', '.sql', '.sh', '.bat', '.env', '.ini', '.conf', '.toml',
]);

/** 提取消息内容中引用的附件 id（去重、保持顺序） */
function extractAttachmentIds(content) {
  const text = String(content || '');
  const ids = [];
  const seen = new Set();
  let m;
  ATTACHMENT_URL_RE.lastIndex = 0;
  while ((m = ATTACHMENT_URL_RE.exec(text))) {
    const id = m[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function isTextLike(mimeType, fileName, buffer) {
  const mime = String(mimeType || '');
  if (TEXT_MIME_RE.test(mime)) return true;
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (TEXT_EXT.has(ext)) return true;
  if (!mime || mime === 'application/octet-stream') {
    // 简单探测：不含 NUL 且大部分为可打印字符时按文本处理
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    let printable = 0;
    for (let i = 0; i < sample.length; i++) {
      const b = sample[i];
      if (b === 0) return false;
      if (b === 9 || b === 10 || b === 13 || (b >= 32 && b !== 127)) printable++;
    }
    return sample.length > 0 && printable / sample.length > 0.9;
  }
  return false;
}

/**
 * 将含附件引用的用户消息转换为发给模型的内容
 * @returns {{ modelContent: string, attachmentIds: string[], attachments: Array<object> }}
 */
function materializeContent(content) {
  const raw = String(content ?? '');
  const attachmentIds = extractAttachmentIds(raw);
  const keptLines = [];
  const attachmentBlocks = [];
  const meta = [];

  for (const line of raw.split(/\r?\n/)) {
    const img = line.match(ATT_IMAGE_LINE_RE);
    if (img) continue;
    const file = line.match(ATT_FILE_LINE_RE);
    if (file) continue;
    keptLines.push(line);
  }
  const textPart = keptLines.join('\n').trim();

  for (const id of attachmentIds) {
    const record = store.findAttachment(id);
    const filePath = store.getFilePath(id);
    if (!record || !filePath) {
      meta.push({ id, found: false });
      attachmentBlocks.push(`[附件不可用：${id}]`);
      continue;
    }
    let buffer;
    try {
      buffer = fs.readFileSync(filePath);
    } catch (_) {
      meta.push({ id, found: false, name: record.file_name });
      attachmentBlocks.push(`[附件读取失败：${record.file_name}]`);
      continue;
    }
    const mime = String(record.mime_type || 'application/octet-stream');
    const name = String(record.file_name || '未命名文件');
    meta.push({ id, found: true, name, mimeType: mime, size: buffer.length });
    if (/^image\//i.test(mime)) {
      const base64 = buffer.toString('base64');
      attachmentBlocks.push(`[图片附件：${name}（${mime}，${buffer.length} 字节）]\n![${name}](data:${mime};base64,${base64})`);
    } else if (isTextLike(mime, name, buffer)) {
      const text = buffer.toString('utf8').slice(0, 200000);
      attachmentBlocks.push(`[文件附件：${name}]\n${text}`);
    } else {
      attachmentBlocks.push(`[二进制附件：${name}（${mime}，${buffer.length} 字节）]`);
    }
  }

  const modelContent = [textPart, ...attachmentBlocks].filter(Boolean).join('\n\n');
  return { modelContent: modelContent || raw, attachmentIds, attachments: meta };
}

/**
 * 异步版本：流式接口/对话链路使用，避免大文件 readFileSync 阻塞事件循环。
 * 与 materializeContent 逻辑一致，仅将文件读取替换为 fs.promises.readFile。
 */
async function materializeContentAsync(content) {
  const raw = String(content ?? '');
  const attachmentIds = extractAttachmentIds(raw);
  const keptLines = [];
  const attachmentBlocks = [];
  const meta = [];
  for (const line of raw.split(/\r?\n/)) {
    if (ATT_IMAGE_LINE_RE.test(line)) continue;
    if (ATT_FILE_LINE_RE.test(line)) continue;
    keptLines.push(line);
  }
  const textPart = keptLines.join('\n').trim();
  for (const id of attachmentIds) {
    const record = store.findAttachment(id);
    const filePath = store.getFilePath(id);
    if (!record || !filePath) {
      meta.push({ id, found: false });
      attachmentBlocks.push(`[附件不可用：${id}]`);
      continue;
    }
    let buffer;
    try {
      buffer = await fs.promises.readFile(filePath);
    } catch (_) {
      meta.push({ id, found: false, name: record.file_name });
      attachmentBlocks.push(`[附件读取失败：${record.file_name}]`);
      continue;
    }
    const mime = String(record.mime_type || 'application/octet-stream');
    const name = String(record.file_name || '未命名文件');
    meta.push({ id, found: true, name, mimeType: mime, size: buffer.length });
    if (/^image\//i.test(mime)) {
      const base64 = buffer.toString('base64');
      attachmentBlocks.push(`[图片附件：${name}（${mime}，${buffer.length} 字节）]\n![${name}](data:${mime};base64,${base64})`);
    } else if (isTextLike(mime, name, buffer)) {
      const text = buffer.toString('utf8').slice(0, 200000);
      attachmentBlocks.push(`[文件附件：${name}]\n${text}`);
    } else {
      attachmentBlocks.push(`[二进制附件：${name}（${mime}，${buffer.length} 字节）]`);
    }
  }
  const modelContent = [textPart, ...attachmentBlocks].filter(Boolean).join('\n\n');
  return { modelContent: modelContent || raw, attachmentIds, attachments: meta };
}

/** 清理已处理的附件（删除服务端文件与元数据） */
function cleanupAttachments(ids = []) {
  const removed = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    try {
      if (store.removeAttachment(id)) removed.push(id);
    } catch (_) {
      /* 单个清理失败不影响对话收尾 */
    }
  }
  return removed;
}

module.exports = {
  extractAttachmentIds,
  materializeContent,
  materializeContentAsync,
  cleanupAttachments,
  isTextLike,
};
