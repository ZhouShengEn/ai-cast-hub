/**
 * 统计路由
 *
 * GET /tokens          — Token 用量统计：全局汇总 + 设备汇总 + 按模型 + 按会话
 * GET /tokens/by-model — 按模型维度统计（兼容旧接口）
 */

const { Router } = require('express');
const tokenCounter = require('../services/ai/tokenCounter');
const ConversationModel = require('../models/Conversation');

const router = Router();

function shapeSummary(s) {
  return {
    totalTokens: Number(s?.total_tokens) || 0,
    totalInputTokens: Number(s?.total_input_tokens) || 0,
    totalOutputTokens: Number(s?.total_output_tokens) || 0,
    totalRequests: Number(s?.request_count) || 0,
    totalCost: Number(s?.total_cost) || 0,
  };
}

function shapeByModel(stats) {
  return (stats || []).map((s) => ({
    model: s.model_name,
    provider: s.model_provider,
    totalTokens: Number(s.total_tokens) || 0,
    inputTokens: Number(s.total_input_tokens) || 0,
    outputTokens: Number(s.total_output_tokens) || 0,
    requests: Number(s.request_count) || 0,
    cost: Number(s.total_cost) || 0,
  }));
}

/**
 * GET /api/v1/stats/tokens
 * 获取 Token 用量统计（当前设备 + 全局汇总 + 按模型 + 按会话）
 * Query: startDate, endDate (ISO 8601)
 */
router.get('/tokens', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const [byModelRaw, byConvRaw, deviceSummary, globalSummary] = await Promise.all([
      tokenCounter.getStats(req.deviceUuid, startDate, endDate),
      tokenCounter.getConversationStats(req.deviceUuid, startDate, endDate),
      tokenCounter.getDeviceSummary(req.deviceUuid, startDate, endDate),
      tokenCounter.getGlobalSummary(startDate, endDate),
    ]);

    // 会话标题映射
    const conversations = await ConversationModel.findByDevice(req.deviceUuid, 100, 0);
    const titleMap = new Map(conversations.map((c) => [String(c.id), c.title || '新对话']));

    const byConversation = (byConvRaw || []).map((c) => ({
      conversationId: c.conversation_id,
      title: titleMap.get(String(c.conversation_id)) || (c.conversation_id == null ? '未归属会话' : `会话 #${c.conversation_id}`),
      totalTokens: Number(c.total_tokens) || 0,
      inputTokens: Number(c.total_input_tokens) || 0,
      outputTokens: Number(c.total_output_tokens) || 0,
      requests: Number(c.request_count) || 0,
      cost: Number(c.total_cost) || 0,
    }));

    res.json({
      code: 0,
      data: {
        summary: shapeSummary(deviceSummary),
        global: shapeSummary(globalSummary),
        byModel: shapeByModel(byModelRaw),
        byConversation,
      },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/stats/tokens/by-model
 * 按模型维度统计（当前设备）
 * Query: startDate, endDate
 */
router.get('/tokens/by-model', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const stats = await tokenCounter.getStats(req.deviceUuid, startDate, endDate);
    res.json({
      code: 0,
      data: { models: shapeByModel(stats) },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
