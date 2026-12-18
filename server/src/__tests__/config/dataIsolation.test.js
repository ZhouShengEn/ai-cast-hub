/**
 * 数据隔离与认证规则
 */
const { dataStore, runAsOwner, currentOwner } = require('../../config/database');
const { authPolicy } = require('../../middleware/requestAuth');

describe('dataStore 按归属隔离', () => {
  const KEY = 'test.isolation';

  beforeEach(() => {
    dataStore.global.delete('__ns');
    dataStore.global.delete(KEY);
  });

  test('无归属时读写全局键值', () => {
    expect(currentOwner()).toBeNull();
    dataStore.set(KEY, 'global');
    expect(dataStore.get(KEY)).toBe('global');
  });

  test('不同归属互不可见，删除也不会影响其它归属', () => {
    runAsOwner('u:a', () => dataStore.set(KEY, ['a']));
    runAsOwner('u:b', () => dataStore.set(KEY, ['b']));

    expect(runAsOwner('u:a', () => dataStore.get(KEY))).toEqual(['a']);
    expect(runAsOwner('u:b', () => dataStore.get(KEY))).toEqual(['b']);
    // 归属内的写入不污染全局键值
    expect(dataStore.get(KEY)).toBeUndefined();

    runAsOwner('u:b', () => dataStore.delete(KEY));
    expect(runAsOwner('u:a', () => dataStore.get(KEY))).toEqual(['a']);
    expect(runAsOwner('u:b', () => dataStore.get(KEY))).toBeUndefined();
  });

  test('嵌套切换归属后恢复外层归属', () => {
    const seen = runAsOwner('u:outer', () => [
      currentOwner(),
      runAsOwner('u:inner', () => currentOwner()),
      currentOwner(),
    ]);
    expect(seen).toEqual(['u:outer', 'u:inner', 'u:outer']);
  });

  test('归属为 null 时回到全局键值', () => {
    const value = runAsOwner('u:a', () => runAsOwner(null, () => {
      dataStore.set(KEY, 'back-to-global');
      return dataStore.get(KEY);
    }));
    expect(value).toBe('back-to-global');
    expect(dataStore.get(KEY)).toBe('back-to-global');
  });

  test('global 读写不受归属影响，keys 不包含系统数据', () => {
    dataStore.global.set('auth.users', []);
    dataStore.global.set(KEY, 1);
    expect(runAsOwner('u:a', () => dataStore.global.get(KEY))).toBe(1);
    expect(dataStore.global.keys()).not.toContain('auth.users');
    expect(dataStore.global.keys()).toContain(KEY);
    dataStore.global.delete('auth.users');
  });
});

describe('接口认证规则', () => {
  test('登录注册与健康检查无需认证', () => {
    for (const p of ['/api/v1/auth/register', '/api/v1/auth/login', '/api/v1/health', '/api/v1/device/pair-code']) {
      expect(authPolicy.PUBLIC_PATHS.some((x) => authPolicy.matchesPrefix(p, x))).toBe(true);
    }
  });

  test('投屏、消息、防盗等设备接口不在受保护范围内', () => {
    for (const p of ['/api/v1/device/bind', '/api/v1/device/list', '/api/v1/device/unbind', '/api/v1/webrtc/config']) {
      expect(authPolicy.PROTECTED_PATHS.some((x) => authPolicy.matchesPrefix(p, x))).toBe(false);
    }
  });

  test('AI 对话、消息留存、Markdown、HTTP 调试、磁力下载、服务监控均受保护', () => {
    for (const p of ['/api/v1/chat/send', '/api/v1/model/list', '/api/v1/stats/tokens', '/api/v1/message-archive/conversations',
      '/api/v1/markdown-tool/files', '/api/v1/http-tool/apis', '/api/v1/magnet-tool/tasks', '/api/v1/server-monitor/services']) {
      expect(authPolicy.PROTECTED_PATHS.some((x) => authPolicy.matchesPrefix(p, x))).toBe(true);
    }
  });

  test('仅设备身份可访问的受保护接口只有 AI 相关部分', () => {
    expect(authPolicy.DEVICE_ALLOWED_PATHS).toEqual(['/api/v1/chat', '/api/v1/model', '/api/v1/stats']);
  });
});
