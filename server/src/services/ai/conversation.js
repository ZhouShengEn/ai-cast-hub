/**
 * 对话管理服务
 *
 * 封装完整的对话生命周期管理:
 * - 创建对话 → 发送消息(流式) → 存储AI回复 → 记录Token用量
 */

const logger = require('../../utils/logger');
const ConversationModel = require('../../models/Conversation');
const MessageModel = require('../../models/Message');
const TokenUsageModel = require('../../models/TokenUsage');
const adapter = require('./adapter');
const { classifyAiError } = require('./aiError');
const { computeCostRmb } = require('./pricing');
const { materializeContentAsync, cleanupAttachments } = require('../../modules/chat-attachments/prompt');

/** 新对话自动标题：取首个提问内容，压缩空白并截断固定长度 */
const AUTO_TITLE_LENGTH = 20;
function buildAutoTitle(content) {
  const clean = String(content || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > AUTO_TITLE_LENGTH ? `${clean.slice(0, AUTO_TITLE_LENGTH)}…` : clean;
}

/**
 * 解析模型标识为 provider + modelName
 * @param {string} modelId - 格式: "openai:gpt-4o"
 * @returns {{ provider: string, modelName: string }}
 */
function parseModel(modelId) {
  const colonIdx = modelId.indexOf(':');
  if (colonIdx === -1) {
    return { provider: 'openai', modelName: modelId };
  }
  return {
    provider: modelId.substring(0, colonIdx),
    modelName: modelId.substring(colonIdx + 1),
  };
}

/**
 * 创建新对话
 * @param {string} deviceId - 设备 UUID
 * @param {string} model - 模型标识 (如 "openai:gpt-4o")
 * @returns {Promise<object>} 创建的对话对象
 */
async function createConversation(deviceId, model, config = {}) {
  const { provider, modelName } = parseModel(model);
  const conv = await ConversationModel.create(
    deviceId,
    provider,
    modelName,
    '新对话',
    { ...config, model }
  );
  logger.info(`[Conversation] 新对话 #${conv.id} 设备=${deviceId} 模型=${model}`);
  return conv;
}

/**
 * 更新对话级配置（模型 / 上下文窗口 / 推理强度）
 * @param {number} convId - 对话 ID
 * @param {object} config - 配置片段
 * @returns {Promise<object|null>} 更新后的对话，不存在时返回 null
 */
async function updateConversationConfig(convId, config = {}) {
  const conv = await ConversationModel.updateConfig(convId, config);
  if (conv) logger.info(`[Conversation] 对话 #${conv.id} 配置已更新`);
  return conv;
}

/**
 * 发送消息（流式 AsyncGenerator）
 * @param {number} convId - 对话 ID
 * @param {string} content - 用户消息内容
 * @param {string} model - 模型标识
 * @returns {AsyncGenerator<{type: string, token?: string, error?: string, done?: boolean, usage?: object}>}
 */
async function* sendMessage(convId, content, model, config = {}) {
  const { provider, modelName } = parseModel(model);
  const fullModelId = model.includes(':') ? model : `openai:${model}`;
  // 对话级参数：推理强度 / 最大输出 token（由上下文窗口换算，上限保护）
  const temperature = typeof config.temperature === 'number'
    ? Math.min(2, Math.max(0, config.temperature))
    : 0.7;
  // 推理模型（如 DeepSeek Flash）会先消耗 reasoning tokens，
  // 过小的 max_tokens 会导致只有思考过程、没有可见回复，故下限设为 1024。
  const maxTokens = typeof config.maxTokens === 'number'
    ? Math.min(32768, Math.max(1024, Math.round(config.maxTokens)))
    : 4096;

  // 解析消息中的上传附件：读取文件内容用于发送给大模型（对话结束后清理服务端文件）
  const materialized = await materializeContentAsync(content);
  const conversationFinished = { value: false };
  try {
    // 1. 存储用户消息（保留原始附件 Markdown，供历史消息展示）
    await MessageModel.create(convId, 'user', content, {
      modelName: fullModelId,
    });

    // 1.1 新对话：用第一条提问内容自动生成标题（截断固定长度）
    try {
      const conv = await ConversationModel.findById(convId);
      if (conv && !conv.is_primary && (!conv.title || conv.title === '新对话')) {
        const titleSource = String(content || '')
          .split(/\r?\n/)
          .filter((line) => !/^!\[[^\]]*\]\(\/api\/v1\/chat\/attachments\//.test(line) && !/^\[📎 [^\]]+\]\(\/api\/v1\/chat\/attachments\//.test(line))
          .join('\n');
        const autoTitle = buildAutoTitle(titleSource);
        if (autoTitle) await ConversationModel.updateTitle(convId, autoTitle);
      }
    } catch (err) {
      logger.warn(`[Conversation] 自动标题失败: ${err.message}`);
    }

    // 2. 获取历史消息（最近20条）
    const history = await MessageModel.findByConversation(convId, 20);

    // 3. 构造消息数组（只包含 role + content）；最新用户消息替换为含附件内容的模型输入
    const lastUserIndex = (() => {
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].role === 'user') return i;
      }
      return -1;
    })();
    const messages = history.map((msg, idx) => ({
      role: msg.role,
      content: idx === lastUserIndex ? materialized.modelContent : msg.content,
    }));

    // 估算输入 token
    const inputTokens = await adapter.countTokens(messages, fullModelId);

    // 4. 流式调用 AI
    let fullResponse = '';
    let errorOccurred = false;
    const signal = config && config.signal ? config.signal : null;

    try {
      for await (const token of adapter.chat(messages, {
        model: fullModelId,
        temperature,
        max_tokens: maxTokens,
        signal,
      })) {
        if (signal && signal.aborted) return;
        fullResponse += token;
        yield { type: 'token', token };
      }
    } catch (err) {
      // 客户端已断开：静默结束，不再写回错误
      if (signal && signal.aborted) return;
      errorOccurred = true;
      logger.error(`[Conversation] AI 调用失败 convId=${convId}: ${err.message}`);
      const classified = classifyAiError(err);
      yield {
        type: 'error',
        error: classified.message,
        errorType: classified.type,
        detail: classified.detail,
      };
      return;
    }
    if (signal && signal.aborted) return;

    if (errorOccurred) {
      return;
    }

    // 5. 估算输出 token 并折算人民币成本
    const outputTokens = Math.ceil(fullResponse.length / 4);
    const costRmb = computeCostRmb(provider, modelName, inputTokens, outputTokens);

    // 6. 存储 AI 回复（附带本轮 tokens 与人民币成本，供消息下方展示）
    const aiMessage = await MessageModel.create(convId, 'assistant', fullResponse, {
      modelName: fullModelId,
      inputTokens,
      outputTokens,
      costRmb,
    });

    // 7. 获取对话所属设备 ID 并记录 token 用量（会话 + 模型 + 全局维度）
    try {
      const conversation = await ConversationModel.findById(convId);
      if (conversation) {
        await TokenUsageModel.record(
          conversation.device_id,
          modelName,
          provider,
          inputTokens,
          outputTokens,
          { conversationId: convId, cost: costRmb }
        );
      }
    } catch (err) {
      logger.warn(`[Conversation] Token 用量记录失败: ${err.message}`);
    }

    // 8. 发送完成信号（携带 usage，供前端即时展示消耗与金额）
    yield {
      type: 'done',
      done: true,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        costRmb,
        model: fullModelId,
      },
    };
    conversationFinished.value = true;
  } finally {
    // 对话完成（含失败 / 客户端中断）后，不保留服务端上传的附件文件与元数据
    if (materialized.attachmentIds.length) {
      cleanupAttachments(materialized.attachmentIds);
      logger.info(`[Conversation] 已清理本轮附件 ${materialized.attachmentIds.length} 个`);
    }
  }
}

/**
 * 获取对话消息历史
 * @param {number} convId - 对话 ID
 * @returns {Promise<Array<object>>} 消息列表
 */
async function getHistory(convId) {
  return MessageModel.findByConversation(convId, 50);
}

/**
 * 删除对话及所有消息
 * @param {number} convId - 对话 ID
 * @returns {Promise<boolean>} 是否删除成功
 */
async function deleteConversation(convId) {
  const conv = await ConversationModel.findById(convId);
  if (!conv) return { ok: false, code: 404, message: '对话不存在' };
  if (conv.is_primary) return { ok: false, code: 400, message: '主对话为常驻会话，不可删除' };
  // 先删除消息
  await MessageModel.deleteByConversation(convId);
  // 再删除对话
  await ConversationModel.deleteById(convId);
  logger.info(`[Conversation] 对话 #${convId} 已删除`);
  return { ok: true };
}

/**
 * 分页查询设备对话列表
 * @param {string} deviceId - 设备 UUID
 * @param {number} [limit=20] - 每页数量
 * @param {number} [offset=0] - 偏移量
 * @returns {Promise<{list: Array<object>, total: number}>} 分页结果
 */
async function listConversations(deviceId, limit = 20, offset = 0) {
  // 首次访问时自动补建主对话，保证每个设备始终有一条常驻会话
  await ConversationModel.ensurePrimary(deviceId);
  const [list, total] = await Promise.all([
    ConversationModel.findByDevice(deviceId, limit, offset),
    ConversationModel.countByDevice(deviceId),
  ]);
  return {
    list: list.map((c) => ({ ...c, isPrimary: c.is_primary === true })),
    total,
  };
}

module.exports = {
  createConversation,
  updateConversationConfig,
  sendMessage,
  getHistory,
  deleteConversation,
  listConversations,
};
