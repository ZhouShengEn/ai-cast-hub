import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../utils/model_config.dart';
import 'local_storage.dart';

/// 本地 AI 服务 — 不经过服务端，直接从 App 调用大模型 API
///
/// 使用 OpenAI 兼容的 Chat Completions 接口 + SSE 流式响应。
class LocalAIService {
  final LocalStorage _storage = LocalStorage.instance;
  Dio? _dio;
  /// 当前活跃的请求取消令牌集合（每次请求独立令牌，避免并发请求互相覆盖）
  final Set<CancelToken> _activeTokens = {};

  Dio get _client {
    _dio ??= Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 60),
      headers: {'Content-Type': 'application/json'},
    ));
    return _dio!;
  }

  /// 获取本地存储的 API Key
  String? _getApiKey(String provider) {
    final keys = _storage.getApiKeys();
    for (final k in keys) {
      if (k['provider'] == provider) return k['key'];
    }
    return null;
  }

  /// 发送消息并返回 SSE 流式 Token 流
  ///
  /// [model] 格式: "openai:gpt-4o"
  /// [messages] 消息列表 [{role, content}]
  Stream<String> sendMessage(
    String model,
    List<Map<String, String>> messages,
  ) async* {
    final parsed = ModelConfig.parseModelId(model);
    final providerKey = parsed.provider;
    final modelName = parsed.model;

    // 检查提供商是否支持本地直连
    final provider = ModelConfig.getProvider(providerKey);
    if (provider == null || !provider.localSupported || provider.endpoint == null) {
      yield* _errorStream('「${provider?.displayName ?? providerKey}」不支持本地直连，请切换到服务端模式');
      return;
    }

    // 获取 API Key
    final apiKey = _getApiKey(providerKey);
    if (apiKey == null || apiKey.isEmpty) {
      yield* _errorStream('未配置「${provider.displayName}」的 API Key，请在设置 → 模型配置中填写');
      return;
    }

    final url = '${provider.endpoint}/chat/completions';

    // 每次请求独立取消令牌（不覆盖其它并发请求的令牌）
    final cancelToken = CancelToken();
    _activeTokens.add(cancelToken);

    Response<ResponseBody>? response;
    try {
      response = await _client.post(
        url,
        data: {
          'model': modelName,
          'messages': messages,
          'stream': true,
        },
        options: Options(
          headers: {
            'Authorization': 'Bearer $apiKey',
            'Accept': 'text/event-stream',
          },
          responseType: ResponseType.stream,
          // 接受所有状态码，手动处理错误
          validateStatus: (status) => true,
        ),
        cancelToken: cancelToken,
      );
    } on DioException catch (e) {
      _activeTokens.remove(cancelToken);
      if (e.type == DioExceptionType.cancel) return;
      yield* _errorStream(_extractDioError(e));
      return;
    }

    // 检查 HTTP 错误
    final statusCode = response.statusCode ?? 0;
    if (statusCode >= 400) {
      final errorBody = await _readResponseBody(response.data!);
      _activeTokens.remove(cancelToken);
      final msg = _parseApiError(errorBody, statusCode);
      yield* _errorStream(msg);
      return;
    }

    // 处理 SSE 流
    try {
      // 用 utf8.decoder 做跨 chunk 流式解码：中文多字节字符被 TCP 分片切断时不会解码成乱码
      final rawStream = response.data!.stream;
      final stringStream = utf8.decoder.bind(rawStream);
      // 行缓冲：只保留尚未收到换行符的尾部，逐行解析，避免每次拼接整个历史文本
      final pending = StringBuffer();

      await for (final text in stringStream) {
        pending.write(text);
        while (true) {
          final content = pending.toString();
          final nl = content.indexOf('\n');
          if (nl < 0) break;
          final line = content.substring(0, nl).trim();
          pending.clear();
          pending.write(content.substring(nl + 1));

          if (line.isEmpty) continue;
          if (line == 'data: [DONE]') return;
          if (!line.startsWith('data: ')) continue;

          final jsonStr = line.substring(6);
          Map<String, dynamic> chunk;
          try {
            chunk = jsonDecode(jsonStr) as Map<String, dynamic>;
          } catch (_) {
            // 非法/不完整行直接跳过（完整单行仍解析失败说明对端发送了非 JSON 数据）
            continue;
          }

          // 检查流式错误
          if (chunk.containsKey('error')) {
            final error = chunk['error'];
            final msg = error is Map
                ? (error['message'] ?? '流式响应错误')
                : error.toString();
            yield* _errorStream(msg.toString());
            return;
          }

          final choices = chunk['choices'] as List<dynamic>?;
          if (choices != null && choices.isNotEmpty) {
            final delta = choices[0]['delta'] as Map<String, dynamic>?;
            final content = delta?['content'] as String?;
            if (content != null && content.isNotEmpty) {
              yield content;
            }
          }
        }
      }
    } on DioException catch (e) {
      if (e.type != DioExceptionType.cancel) {
        yield* _errorStream(_extractDioError(e));
      }
    } finally {
      _activeTokens.remove(cancelToken);
    }
  }

  /// 读取 ResponseBody 为字符串
  Future<String> _readResponseBody(ResponseBody body) async {
    try {
      final bytes = await body.stream.fold<List<int>>(
        <int>[],
        (acc, chunk) => acc..addAll(chunk),
      );
      return utf8.decode(bytes);
    } catch (_) {
      return '';
    }
  }

  /// 解析 API 错误响应
  String _parseApiError(String body, int statusCode) {
    if (body.isEmpty) return 'API 调用失败 (HTTP $statusCode)';
    try {
      final json = jsonDecode(body) as Map<String, dynamic>;
      final error = json['error'];
      if (error is Map) {
        return '${error['message'] ?? 'API 调用失败'} (HTTP $statusCode)';
      }
      if (error is String) return '$error (HTTP $statusCode)';
      return '$body (HTTP $statusCode)';
    } catch (_) {
      return 'API 调用失败 (HTTP $statusCode)';
    }
  }

  /// 从 DioException 提取错误信息
  String _extractDioError(DioException e) {
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout) {
      return '连接超时，请检查网络或代理设置';
    }
    if (e.type == DioExceptionType.receiveTimeout) {
      return '响应超时，请稍后重试';
    }
    if (e.type == DioExceptionType.connectionError) {
      if (kIsWeb) {
        return '网络连接失败 — 浏览器可能因 CORS 策略阻止了请求，请尝试在桌面/移动端运行或配置代理';
      }
      return '网络连接失败，请检查网络或 API 地址是否正确';
    }
    return '请求失败: ${e.message}';
  }

  /// 生成错误流（单条错误消息）
  Stream<String> _errorStream(String message) async* {
    // 使用特殊前缀标记错误，由 chat_provider 识别
    yield '\x00ERROR:$message';
  }

  /// 取消所有进行中的流式响应
  void cancel() {
    for (final token in _activeTokens.toList()) {
      try { token.cancel('用户取消'); } catch (_) {}
    }
    _activeTokens.clear();
  }

  /// 释放 HTTP 客户端（应用退出/切换时调用）
  void dispose() {
    cancel();
    try { _dio?.close(force: true); } catch (_) {}
    _dio = null;
  }
}
