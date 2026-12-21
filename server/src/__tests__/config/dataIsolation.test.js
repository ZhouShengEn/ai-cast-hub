/**
 * 数据隔离与认证规则
 */
const { dataStore, runAsOwner, currentOwner } = require('../../config/database');
const { authPolicy } = require('../../middleware/requestAuth');
const db = require('../../config/database');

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

  test('新归属尚未写入时读取不到全局旧数据，也不会被首读复制污染', () => {
    dataStore.set(KEY, 'global-legacy');
    const fresh = 'u:fresh-user-no-data';
    dataStore.global.delete('__ns');
    // 没有该归属的 namespace：get/has/all 都必须为空，不能回退读取全局
    expect(runAsOwner(fresh, () => dataStore.get(KEY))).toBeUndefined();
    expect(runAsOwner(fresh, () => dataStore.has(KEY))).toBe(false);
    expect(runAsOwner(fresh, () => dataStore.all())).toEqual({});
    // 全局数据保持不变
    expect(dataStore.get(KEY)).toBe('global-legacy');
    // 在该归属下写入只影响自己
    runAsOwner(fresh, () => dataStore.set(KEY, 'own'));
    expect(runAsOwner(fresh, () => dataStore.get(KEY))).toBe('own');
    expect(dataStore.get(KEY)).toBe('global-legacy');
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

describe('bindOwner：事件回调延续数据归属', () => {
  test('在归属上下文之外触发回调时，仍读写原来的命名空间', () => {
    let delayedWrite = null;
    let delayedRead = null;
    db.runAsOwner('u:uploader', () => {
      const bound = db.bindOwner(() => {
        db.dataStore.set('bindOwnerProbe', ['from-callback']);
        return db.currentOwner();
      });
      delayedWrite = () => bound();
      delayedRead = db.bindOwner(() => db.dataStore.get('bindOwnerProbe'));
    });
    // 模拟流事件：回调在没有任何归属上下文的异步资源里触发
    expect(db.currentOwner()).toBeNull();
    expect(delayedWrite()).toBe('u:uploader');
    expect(delayedRead()).toEqual(['from-callback']);
    // 全局命名空间不受影响
    expect(db.dataStore.get('bindOwnerProbe')).toBeUndefined();
    // 没有归属上下文时原样返回
    const plain = () => 'plain';
    expect(db.bindOwner(plain)).toBe(plain);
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

  test('服务监控与账户管理接口仅管理员可访问', () => {
    expect(authPolicy.ADMIN_ONLY_PATHS).toEqual(['/api/v1/server-monitor', '/api/v1/admin']);
    expect(authPolicy.PROTECTED_PATHS).toContain('/api/v1/admin');
    for (const p of ['/api/v1/admin/accounts', '/api/v1/server-monitor/services', '/api/v1/server-monitor/health']) {
      expect(authPolicy.ADMIN_ONLY_PATHS.some((x) => authPolicy.matchesPrefix(p, x))).toBe(true);
    }
    // 账户管理也不允许设备身份访问
    expect(authPolicy.DEVICE_ALLOWED_PATHS.some((x) => authPolicy.matchesPrefix('/api/v1/admin/accounts', x))).toBe(false);
  });
});
