import 'package:flutter_test/flutter_test.dart';
import 'package:ai_cast_hub/browser/models/search_engine.dart';
import 'package:ai_cast_hub/browser/services/search_engine_service.dart';

void main() {
  group('SearchEngine 配置', () {
    test('默认包含 Google 与百度，并支持 Bing / DuckDuckGo', () {
      final engines = SearchEngine.defaults();
      expect(engines.map((e) => e.id), containsAll(['google', 'baidu', 'bing', 'duckduckgo']));
      // 无 VPN 环境默认百度，Google 可达时由网络探测自动切回
      expect(engines.firstWhere((e) => e.id == 'baidu').isDefault, isTrue);
      expect(engines.firstWhere((e) => e.id == 'google').isDefault, isFalse);
      expect(
        engines.firstWhere((e) => e.id == 'google').buildSearchUrl('flutter 教程'),
        'https://www.google.com/search?q=flutter%20%E6%95%99%E7%A8%8B',
      );
      expect(
        engines.firstWhere((e) => e.id == 'baidu').buildSearchUrl('flutter'),
        'https://www.baidu.com/s?wd=flutter',
      );
    });

    test('解析多种搜索建议响应格式', () {
      expect(
        SearchEngineService.parseSuggestionResponse('["flutter","flutter web"]', 'google'),
        ['flutter', 'flutter web'],
      );
      expect(
        SearchEngineService.parseSuggestionResponse('window.google.acx(["dart","dart frog"])', 'google'),
        ['dart', 'dart frog'],
      );
      expect(
        SearchEngineService.parseSuggestionResponse('window.baidu.sug({q:"f",s:["flutter","flask"]})', 'baidu'),
        ['flutter', 'flask'],
      );
    });
  });
}
