/**
 * AI 上游错误分类
 *
 * 把各家 SDK / fetch 抛出的错误统一归类，便于前端给出明确提示：
 *  - auth       鉴权失败（API Key 错误/失效，401/403）
 *  - rate_limit 限流（429）
 *  - model      模型不存在 / 无权限（404、model_not_found）
 *  - timeout    超时（ETIMEDOUT / timeout / 408/504）
 *  - network    网络错误（ECONNRESET / fetch failed / ENOTFOUND）
 *  - stream     流中断（中途断开、SSE 解析失败）
 *  - quota      额度不足（insufficient_quota / billing）
 *  - unknown    其它
 */

/** 用户可读的默认文案 */
const MESSAGES = {
  auth: 'API Key 鉴权失败：请检查密钥是否正确或已过期（可在「API Key」中重新配置）',
  rate_limit: '请求过于频繁或已达限流阈值，请稍后重试',
  model: '模型不存在或当前密钥无权访问，请更换模型（可能已下线）',
  timeout: '上游模型响应超时，请稍后重试或减小上下文',
  network: '网络连接异常，无法访问上游模型服务，请检查网络后重试',
  stream: '流式响应中断，已生成的内容已保留，可重试',
  quota: '账户额度不足或已欠费，请检查上游账户余额',
  unknown: '上游模型服务返回错误',
};

/**
 * 从错误对象中提取 HTTP status（兼容 OpenAI/Anthropic SDK 与 fetch）
 */
function extractStatus(err) {
  if (!err) return null;
  if (typeof err.status === 'number') return err.status;
  if (typeof err.statusCode === 'number') return err.statusCode;
  const resp = err.response;
  if (resp && typeof resp.status === 'number') return resp.status;
  const m = /\b(4\d{2}|5\d{2})\b/.exec(String(err.message || ''));
  return m ? parseInt(m[1], 10) : null;
}

/**
 * 分类错误
 * @param {Error|string} err
 * @returns {{type:string, message:string, detail:string}}
 */
function classifyAiError(err) {
  const message = String(err?.message || err || '');
  const lower = message.toLowerCase();
  const status = extractStatus(err);

  let type = 'unknown';

  if (/\b(401|403)\b/.test(String(status)) || /invalid_api_key|incorrect api key|authentication|unauthorized|permission_denied|invalid x-api-key|signature/.test(lower)) {
    type = 'auth';
  } else if (status === 429 || /rate.?limit|too many requests/.test(lower)) {
    type = 'rate_limit';
  } else if (status === 404 || /model.*not found|model_not_found|unknown model|does not exist|invalid model|not a valid model|supported api model names|you passed .*model/i.test(lower)) {
    type = 'model';
  } else if (/insufficient_quota|billing|quota exceeded|credit balance|out of credit/.test(lower)) {
    type = 'quota';
  } else if (status === 408 || status === 504 || /timeout|timed out|etimedout|esockettimedout|deadline exceeded/.test(lower)) {
    type = 'timeout';
  } else if (/econnreset|enotfound|econrefused|fetch failed|network error|socket hang up|epipe|dns/.test(lower)) {
    type = 'network';
  } else if (/stream|premature close|aborted|connection closed|unexpected end of stream/.test(lower)) {
    type = 'stream';
  }

  return {
    type,
    message: MESSAGES[type],
    // detail 保留上游原文，便于定位但不直接展示给用户
    detail: message.slice(0, 500),
  };
}

module.exports = { classifyAiError, MESSAGES };
