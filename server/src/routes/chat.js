/**
 * AI 对话路由
 *
 * POST /send               — 发送消息（SSE 流式响应）
 * GET  /conversations      — 对话列表（分页）
 * GET  /conversation/:id/messages — 消息历史
 * DELETE /conversation/:id — 删除对话
 */

const { Router } = require('express');
const { chatSendSchema, chatConfigSchema } = require('../utils/validators');
const conversationService = require('../services/ai/conversation');
const ConversationModel = require('../models/Conversation');
const logger = require('../utils/logger');

const router = Router();

/**
 * POST /api/v1/chat/send
 * 发送消息 — SSE 流式响应
 * Body: { conversationId?, content, model }
 */
router.post('/send', async (req, res, next) => {
  try {
    const { conversationId, content, model, temperature, contextWindow, maxTokens } = chatSendSchema.parse(req.body);
    const abortController = new AbortController();
    const chatConfig = {
      temperature,
      contextWindow,
      maxTokens,
      signal: abortController.signal,
    };

    // 设置 SSE 响应头
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // 禁用 nginx 缓冲

    // 300s 超时
    req.setTimeout(300000);
    res.setTimeout(300000);

    // 客户端中途断开：标记关闭并中止上游模型请求，避免继续消耗 token/连接
    let clientClosed = false;
    const markClosed = () => {
      if (clientClosed) return;
      clientClosed = true;
      try { abortController.abort(); } catch (_) {}
    };
    res.on('close', () => {
      if (res.writableEnded) return;
      markClosed();
      logger.info(`[Chat] 客户端已断开，终止 SSE 流: ${conversationId || '(新建)'}`);
    });
    res.on('error', (err) => {
      // 对端提前断开导致的写入异常不再冒泡为未捕获异常
      markClosed();
      const code = err && err.code;
      if (!['ERR_STREAM_WRITE_AFTER_END', 'ECONNRESET', 'EPIPE', 'ERR_STREAM_DESTROYED'].includes(code)) {
        logger.warn(`[Chat] SSE 响应异常: ${(err && err.message) || err}`);
      }
    });

    /** 安全写 SSE：客户端已断开/写入失败返回 false；处理慢客户端背压（等待 drain 或超时/断开） */
    const writeSse = async (payload) => {
      if (clientClosed || res.writableEnded || res.destroyed) return false;
      const chunk = `data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`;
      try {
        const ok = res.write(chunk);
        if (!ok) {
          await new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              res.off('drain', finish);
              res.off('close', finish);
              res.off('error', finish);
              resolve();
            };
            const timer = setTimeout(finish, 5000);
            if (timer.unref) timer.unref();
            res.once('drain', finish);
            res.once('close', finish);
            res.once('error', finish);
          });
        }
        return !clientClosed && !res.writableEnded && !res.destroyed;
      } catch (err) {
        markClosed();
        logger.debug && logger.debug(`[Chat] SSE 写入失败（已忽略）: ${err.message}`);
        return false;
      }
    };

    let convId = conversationId;

    // 如无 conversationId → 创建新对话
    if (!convId) {
      const conv = await conversationService.createConversation(
        req.deviceUuid,
        model
      );
      convId = conv.id;

      // 发送 conversation_created 事件
      if (!(await writeSse({ type: 'conversation_created', conversationId: convId }))) return;
    }

    // 验证对话存在（归属校验属鉴权范围，另行处理）
    const conv = await ConversationModel.findById(convId);
    if (!conv) {
      await writeSse({ type: 'error', error: '对话不存在' });
      await writeSse('[DONE]');
      try { res.end(); } catch (_) {}
      return;
    }

    // 流式发送
    try {
      for await (const event of conversationService.sendMessage(convId, content, model, chatConfig)) {
        if (clientClosed || abortController.signal.aborted) {
          logger.info(`[Chat] SSE 流因客户端断开提前结束`);
          break;
        }
        if (event.type === 'token') {
          const ok = await writeSse({ token: event.token });
          if (!ok) break;
        } else if (event.type === 'done') {
          const ok = await writeSse({ type: 'done', usage: event.usage });
          if (!ok) break;
        } else if (event.type === 'error') {
          const ok = await writeSse({
            type: 'error',
            error: event.error,
            errorType: event.errorType || 'unknown',
            detail: event.detail || '',
          });
          if (!ok) break;
        }
      }
    } catch (streamErr) {
      if (!clientClosed) {
        logger.error(`[Chat] SSE 流错误: ${streamErr.message}`);
        await writeSse({ type: 'error', error: streamErr.message });
      }
    }

    if (!clientClosed && !res.writableEnded && !res.destroyed) {
      await writeSse('[DONE]');
      try { res.end(); } catch (_) {}
    }
  } catch (err) {
    // 如果还没设置 SSE 头，则返回普通 JSON 错误
    if (!res.headersSent) {
      next(err);
    } else {
      try {
        if (!res.writableEnded && !res.destroyed) {
          res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        }
      } catch (_) {
        try { res.destroy(); } catch (_) {}
      }
    }
  }
});

/**
 * POST /api/v1/chat/conversations
 * 创建空对话（返回 JSON，非 SSE）
 * Body: { model }
 */
router.post('/conversations', async (req, res, next) => {
  try {
    const { model, config } = req.body;
    if (!model) {
      return res.status(400).json({ code: 400, data: null, message: 'model 不能为空' });
    }
    const conv = await conversationService.createConversation(
      req.deviceUuid,
      model,
      config || {}
    );
    res.json({ code: 0, data: conv, message: 'ok' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/chat/conversations
 * 获取对话列表
 * Query: limit=20, offset=0
 */
router.get('/conversations', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 20;
    const offset = parseInt(req.query.offset, 10) || 0;

    const result = await conversationService.listConversations(
      req.deviceUuid,
      Math.min(limit, 100),
      offset
    );

    res.json({
      code: 0,
      data: {
        list: result.list,
        total: result.total,
        limit,
        offset,
      },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/chat/conversation/:id/config
 * 更新对话级配置（模型 / 上下文窗口 / 推理强度）
 */
router.put('/conversation/:id/config', async (req, res, next) => {
  try {
    const convId = parseInt(req.params.id, 10);
    if (isNaN(convId)) {
      return res.status(400).json({ code: 400, data: null, message: '对话 ID 格式无效' });
    }
    const config = chatConfigSchema.parse(req.body || {});
    const conv = await conversationService.updateConversationConfig(convId, config);
    if (!conv) {
      return res.status(404).json({ code: 404, data: null, message: '对话不存在' });
    }
    res.json({ code: 0, data: conv, message: 'ok' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/chat/conversation/:id/messages
 * 获取对话消息历史
 */
router.get('/conversation/:id/messages', async (req, res, next) => {
  try {
    const convId = parseInt(req.params.id, 10);
    if (isNaN(convId)) {
      return res.status(400).json({
        code: 400,
        data: null,
        message: '对话 ID 格式无效',
      });
    }

    const messages = await conversationService.getHistory(convId);

    res.json({
      code: 0,
      data: { messages },
      message: 'ok',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/chat/conversation/:id
 * 修改对话标题
 * Body: { title }
 */
router.put('/conversation/:id', async (req, res, next) => {
  try {
    const convId = parseInt(req.params.id, 10);
    if (isNaN(convId)) {
      return res.status(400).json({ code: 400, data: null, message: '对话 ID 格式无效' });
    }
    const title = String(req.body?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!title) {
      return res.status(400).json({ code: 400, data: null, message: '对话标题不能为空' });
    }
    const updated = await ConversationModel.updateTitle(convId, title);
    if (!updated) {
      return res.status(404).json({ code: 404, data: null, message: '对话不存在' });
    }
    const conv = await ConversationModel.findById(convId);
    res.json({
      code: 0,
      data: { ...conv, isPrimary: conv?.is_primary === true },
      message: '对话标题已更新',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/chat/conversation/:id
 * 删除对话
 */
router.delete('/conversation/:id', async (req, res, next) => {
  try {
    const convId = parseInt(req.params.id, 10);
    if (isNaN(convId)) {
      return res.status(400).json({
        code: 400,
        data: null,
        message: '对话 ID 格式无效',
      });
    }

    const result = await conversationService.deleteConversation(convId);

    if (!result.ok) {
      return res.status(result.code).json({
        code: result.code,
        data: null,
        message: result.message,
      });
    }

    res.json({
      code: 0,
      data: null,
      message: '对话已删除',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
