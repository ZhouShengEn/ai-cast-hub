/**
 * 统一错误处理中间件
 *
 * - 捕获所有未处理异常
 * - ZodError 特殊处理，返回校验失败详情
 * - 开发环境附加 stack trace
 */

const { ZodError } = require('zod');
const logger = require('../utils/logger');

/**
 * Express 全局错误处理中间件
 * @param {Error} err - 错误对象
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function errorHandler(err, req, res, _next) {
  // Zod 校验错误
  if (err instanceof ZodError) {
    const errors = err.errors.map(e => ({
      field: e.path.join('.'),
      message: e.message,
    }));

    logger.warn(`[ErrorHandler] 参数校验失败: ${JSON.stringify(errors)}`);

    return res.status(400).json({
      code: 400,
      data: { errors },
      message: '参数校验失败',
    });
  }

  // body-parser / express 抛出的 HTTP 错误（如 413 请求体过大、400 JSON 解析失败）
  const httpStatus = Number(err.statusCode || err.status || err.statusCodeFromBody);
  if (Number.isInteger(httpStatus) && httpStatus >= 400 && httpStatus < 500) {
    const isPayloadTooLarge = httpStatus === 413 || err.type === 'entity.too.large';
    const isParseError = err.type === 'entity.parse.failed';
    const status = isPayloadTooLarge ? 413 : (isParseError ? 400 : httpStatus);
    const message = isPayloadTooLarge
      ? '请求体过大'
      : (isParseError ? '请求体不是合法的 JSON' : (err.expose === false ? '请求错误' : err.message || '请求错误'));
    return res.status(status).json({
      code: status,
      data: null,
      message,
    });
  }

  // 未知错误
  logger.error(`[ErrorHandler] 未处理错误: ${err.message}`, {
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  const isDev = process.env.NODE_ENV === 'development';

  res.status(500).json({
    code: 500,
    data: isDev ? { stack: err.stack } : null,
    message: isDev ? err.message : 'Internal Server Error',
  });
}

module.exports = errorHandler;
