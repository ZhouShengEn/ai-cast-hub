/**
 * 模型计费工具
 *
 * 模型目录中的单价单位为「美元 / 百万 tokens」，
 * 这里统一折算为人民币金额（估算汇率 7.2），供消息级与统计级成本展示。
 */

const catalog = require('./modelCatalog');

/** 美元 → 人民币估算汇率 */
const USD_TO_CNY = 7.2;

/**
 * 计算一次调用折合人民币金额
 * @param {string} provider - 厂商
 * @param {string} modelName - 模型名（支持历史别名，取目录中对应条目单价）
 * @param {number} inputTokens
 * @param {number} outputTokens
 * @returns {number} 人民币金额（保留 6 位小数）
 */
function computeCostRmb(provider, modelName, inputTokens = 0, outputTokens = 0) {
  const meta = catalog.getModelMeta(provider, modelName) || {};
  const inputPrice = Number(meta.inputPrice) || 0;
  const outputPrice = Number(meta.outputPrice) || 0;
  const usd = ((Number(inputTokens) || 0) * inputPrice + (Number(outputTokens) || 0) * outputPrice) / 1e6;
  return Math.round(usd * USD_TO_CNY * 1e6) / 1e6;
}

module.exports = { computeCostRmb, USD_TO_CNY };
