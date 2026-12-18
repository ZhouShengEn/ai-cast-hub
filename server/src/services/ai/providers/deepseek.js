/**
 * DeepSeek Provider
 *
 * 使用 openai npm SDK + 自定义 baseURL。
 * apiEndpoint: https://api.deepseek.com/v1/chat/completions
 */

const OpenAI = require('openai');
const ProviderBase = require('../providerBase');
const logger = require('../../../utils/logger');
const catalog = require('../modelCatalog');

class DeepSeekProvider extends ProviderBase {
  constructor({ apiKey }) {
    super({
      apiEndpoint: 'https://api.deepseek.com/v1/chat/completions',
      apiKey,
    });

    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://api.deepseek.com/v1',
    });
  }

  /**
   * 流式对话
   */
  async *chat(messages, options = {}) {
    // 旧模型 id（如 deepseek-v4.1-flash）映射到官方当前名称，避免 400 invalid_request_error
    const model = catalog.resolveModelName('deepseek', options.model || catalog.getDefaultModel('deepseek'));

    try {
      const stream = await this.client.chat.completions.create({
        model,
        messages,
        stream: true,
        max_tokens: options.max_tokens || 4096,
        temperature: options.temperature !== undefined ? options.temperature : 0.7,
      }, { signal: options.signal });

      let chunkCount = 0;
      let charCount = 0;
      for await (const chunk of stream) {
        chunkCount += 1;
        const delta = chunk.choices?.[0]?.delta || {};
        const content = delta.content;
        if (content) {
          charCount += String(content).length;
          yield content;
        }
      }
      logger.debug(`[DeepSeek] 流式结束 model=${model} chunks=${chunkCount} chars=${charCount}`);
    } catch (err) {
      logger.error(`[DeepSeek] 流式调用失败: ${err.message}`);
      throw err;
    }
  }

  /**
   * 非流式对话
   */
  async chatSync(messages, options = {}) {
    const model = catalog.resolveModelName('deepseek', options.model || catalog.getDefaultModel('deepseek'));

    try {
      const response = await this.client.chat.completions.create({
        model,
        messages,
        stream: false,
        max_tokens: options.max_tokens || 4096,
        temperature: options.temperature !== undefined ? options.temperature : 0.7,
      }, { signal: options.signal });
      return response.choices?.[0]?.message?.content || '';
    } catch (err) {
      logger.error(`[DeepSeek] 同步调用失败: ${err.message}`);
      throw err;
    }
  }

  getModels() {
    return catalog.getModelsForProvider('deepseek');
  }
}

module.exports = DeepSeekProvider;
