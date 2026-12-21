/**
 * 磁力下载 — 跨用户文件共用
 *
 * 不发起真实网络下载：在运行时任务表里预置其它用户的任务与磁盘文件，
 * 验证后来的用户能够直接复用，以及删除任务不会误删别人仍在使用的文件。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('../../modules/magnet-tool/history', () => ({
  ACTIVE_STATUSES: ['metadata', 'downloading'],
  upsertHistory: jest.fn(),
  listHistory: jest.fn(() => []),
  removeHistory: jest.fn(),
  dropOwner: jest.fn(),
  flushNow: jest.fn(),
}));

const db = require('../../config/database');
const manager = require('../../modules/magnet-tool/manager');
const { parseMagnet } = require('../../modules/magnet-tool/magnet');

const { tasks, tryReuseExistingFiles, removeTask, completeTask, failTask } = manager._test;

const INFO_HASH_A = 'a'.repeat(40);
const INFO_HASH_B = 'b'.repeat(40);
const MAGNET_A = `magnet:?xt=urn:btih:${INFO_HASH_A}&dn=shared`;
const MAGNET_B = `magnet:?xt=urn:btih:${INFO_HASH_B}&dn=other`;

let downloadRoot;
let ownerOfA;
let ownerOfB;

/** 预置一条「用户 A 已下载完成」的任务，文件真实落在下载目录中 */
function seedDoneTask(id, infoHash, magnet, files) {
  const savePath = path.join(downloadRoot, id);
  for (const f of files) {
    const full = path.join(savePath, f.path);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.alloc(f.length, 1));
  }
  const task = {
    id,
    magnet,
    infoHash,
    owner: ownerOfA,
    name: 'shared',
    status: 'done',
    error: '',
    createdAt: 1,
    updatedAt: 1,
    finishedAt: 1,
    totalLength: files.reduce((n, f) => n + f.length, 0),
    downloaded: files.reduce((n, f) => n + f.length, 0),
    progress: 1,
    downloadSpeed: 0,
    uploadSpeed: 0,
    peers: 0,
    files: files.map((f, index) => ({ ...f, index, downloaded: f.length, progress: 1 })),
    savePath,
    sharedFrom: null,
    torrent: null,
    metadataTimer: null,
    lastProgressAt: 1,
    peerAddrSet: new Set(),
  };
  tasks.set(id, task);
  return task;
}

beforeAll(() => {
  downloadRoot = path.join(__dirname, '..', '..', '..', 'data', 'magnet-tool', 'downloads');
  fs.mkdirSync(downloadRoot, { recursive: true });
  ownerOfA = `u:${Date.now().toString(36)}a`;
  ownerOfB = `u:${Date.now().toString(36)}b`;
});

afterAll(() => {
  for (const task of [...tasks.values()]) {
    tasks.delete(task.id);
    try { fs.rmSync(task.savePath, { recursive: true, force: true }); } catch (_) {}
  }
});

describe('不同用户下载同一磁力链接时共用文件', () => {
  const FILES = [{ name: 'movie.mp4', path: 'movie.mp4', length: 4096 }];

  beforeEach(() => {
    tasks.clear();
    seedDoneTask('aaaaaaaa-0000-0000-0000-000000000001', INFO_HASH_A, MAGNET_A, FILES);
  });

  test('其它用户提交同一链接：直接得到已完成任务，引用同一份文件，不创建下载', async () => {
    const result = await db.runAsOwner(ownerOfB, () => manager.createTask(MAGNET_A));

    expect(result.shared).toBe(true);
    expect(result.task.status).toBe('done');
    expect(result.task.progress).toBe(1);
    expect(result.task.files[0].path).toBe('movie.mp4');
    // 新任务记录属于用户 B，但下载目录与用户 A 的任务相同
    const created = tasks.get(result.task.id);
    const source = tasks.get('aaaaaaaa-0000-0000-0000-000000000001');
    expect(created.owner).toBe(ownerOfB);
    expect(created.savePath).toBe(source.savePath);
    expect(created.torrent).toBeNull();
  });

  test('每个用户只能看到自己的任务记录', async () => {
    await db.runAsOwner(ownerOfB, () => manager.createTask(MAGNET_A));

    const idsA = db.runAsOwner(ownerOfA, () => manager.listTasks()).map((t) => t.id);
    const idsB = db.runAsOwner(ownerOfB, () => manager.listTasks()).map((t) => t.id);
    expect(idsA).toHaveLength(1);
    expect(idsB).toHaveLength(1);
    expect(idsA[0]).not.toBe(idsB[0]);
  });

  test('一方删除任务时，文件仍被另一方使用，因此保留；最后使用者删除后才清理', async () => {
    const { task } = await db.runAsOwner(ownerOfB, () => manager.createTask(MAGNET_A));
    const sharedFile = path.join(tasks.get(task.id).savePath, 'movie.mp4');
    expect(fs.existsSync(sharedFile)).toBe(true);

    await db.runAsOwner(ownerOfA, () => manager.deleteTask('aaaaaaaa-0000-0000-0000-000000000001'));
    expect(fs.existsSync(sharedFile)).toBe(true);

    await db.runAsOwner(ownerOfB, () => manager.deleteTask(task.id));
    expect(fs.existsSync(sharedFile)).toBe(false);
  });

  test('不能删除或暂停其它用户的任务', async () => {
    await expect(
      db.runAsOwner(ownerOfB, () => manager.deleteTask('aaaaaaaa-0000-0000-0000-000000000001'))
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('其它用户正在下载同一个磁力链接', () => {
  // 前一组用例留下的任务记录会干扰「同链接」判断，这里从空任务表开始
  beforeEach(() => {
    for (const task of [...tasks.values()]) tasks.delete(task.id)
  })

  const fakeTorrent = (downloaded) => ({
    length: 1000,
    downloaded,
    progress: downloaded / 1000,
    downloadSpeed: 500,
    uploadSpeed: 0,
    numPeers: 3,
    files: [{ name: 'movie.mp4', path: 'movie.mp4', length: 1000, progress: downloaded / 1000, downloaded }],
  })

  test('后提交的用户跟随同一下载进度；下载完成后同时完成，且没有创建自己的种子', async () => {
    const leaderId = 'ffffffff-0000-0000-0000-000000000001'
    const leader = {
      id: leaderId,
      magnet: MAGNET_A,
      infoHash: INFO_HASH_A,
      owner: ownerOfA,
      name: 'shared',
      status: 'downloading',
      error: '',
      createdAt: 1,
      updatedAt: 1,
      finishedAt: null,
      totalLength: 1000,
      downloaded: 400,
      progress: 0.4,
      downloadSpeed: 500,
      uploadSpeed: 0,
      peers: 3,
      files: [{ index: 0, name: 'movie.mp4', path: 'movie.mp4', length: 1000, progress: 0.4, downloaded: 400 }],
      savePath: path.join(downloadRoot, leaderId),
      sharedFrom: null,
      torrent: fakeTorrent(400),
      metadataTimer: null,
      lastProgressAt: 1,
      peerAddrSet: new Set(),
    }
    tasks.set(leaderId, leader)
    fs.mkdirSync(leader.savePath, { recursive: true })

    const result = await db.runAsOwner(ownerOfB, () => manager.createTask(MAGNET_A))
    const follower = tasks.get(result.task.id)
    expect(result.shared).toBe(true);
    expect(result.task.status).toBe('downloading');
    expect(result.task.progress).toBeCloseTo(0.4, 5);
    expect(follower.sharedFrom).toBe(leaderId);
    expect(follower.torrent).toBeNull();
    expect(follower.savePath).toBe(leader.savePath);

    // 被跟随方下载完成 → 跟随方同时完成，共用同一份文件
    leader.torrent = fakeTorrent(1000);
    completeTask(leader);
    expect(follower.status).toBe('done');
    expect(follower.progress).toBe(1);
    expect(follower.sharedFrom).toBeNull();
    expect(leader.torrent).toBeNull();

    removeTask(leader);
    tasks.delete(follower.id);
  });

  test('被跟随方下载失败时，跟随方一并提示失败', async () => {
    const leaderId = 'ffffffff-0000-0000-0000-000000000002';
    const leader = {
      id: leaderId,
      magnet: MAGNET_A,
      infoHash: INFO_HASH_A,
      owner: ownerOfA,
      name: 'shared',
      status: 'downloading',
      error: '',
      createdAt: 1,
      updatedAt: 1,
      finishedAt: null,
      totalLength: 1000,
      downloaded: 0,
      progress: 0,
      downloadSpeed: 0,
      uploadSpeed: 0,
      peers: 0,
      files: [{ index: 0, name: 'movie.mp4', path: 'movie.mp4', length: 1000, progress: 0, downloaded: 0 }],
      savePath: path.join(downloadRoot, leaderId),
      sharedFrom: null,
      torrent: fakeTorrent(0),
      metadataTimer: null,
      lastProgressAt: 1,
      peerAddrSet: new Set(),
    }
    tasks.set(leaderId, leader)
    const { task } = await db.runAsOwner(ownerOfB, () => manager.createTask(MAGNET_A));
    const follower = tasks.get(task.id);
    expect(follower.sharedFrom).toBe(leaderId);

    failTask(leader, '下载失败：没有可用节点');
    expect(follower.status).toBe('error');
    expect(follower.error).toBe('下载失败：没有可用节点');
    tasks.delete(leaderId);
    tasks.delete(follower.id);
  });
});

describe('元数据就绪后复用服务器上已有的相同文件', () => {
  test('种子内所有文件都能找到同名同大小的完整文件时，用硬链接复用', () => {
    const source = seedDoneTask('bbbbbbbb-0000-0000-0000-000000000001', INFO_HASH_A, MAGNET_A, [
      { name: 'a.bin', path: 'a.bin', length: 1024 },
      { name: 'b.bin', path: 'sub/b.bin', length: 2048 },
    ]);
    const target = {
      id: 'cccccccc-0000-0000-0000-000000000001',
      infoHash: INFO_HASH_B,
      savePath: path.join(downloadRoot, 'cccccccc-0000-0000-0000-000000000001'),
      files: [],
    };
    tasks.set(target.id, target);
    const torrent = {
      downloaded: 0,
      files: [
        { name: 'a.bin', path: 'a.bin', length: 1024 },
        { name: 'b.bin', path: 'sub/b.bin', length: 2048 },
      ],
    };

    expect(tryReuseExistingFiles(target, torrent)).toBe(true);
    expect(fs.statSync(path.join(target.savePath, 'sub', 'b.bin')).size).toBe(2048);
    // 硬链接：两处指向同一个文件，不占用额外空间
    const a = fs.statSync(path.join(source.savePath, 'a.bin'));
    const b = fs.statSync(path.join(target.savePath, 'a.bin'));
    expect(a.ino).toBe(b.ino);

    removeTask(target);
  });

  test('有文件对不上（大小或名称不同）时不复用，仍走正常下载', () => {
    seedDoneTask('dddddddd-0000-0000-0000-000000000001', INFO_HASH_A, MAGNET_A, [
      { name: 'a.bin', path: 'a.bin', length: 1024 },
    ]);
    const target = {
      id: 'eeeeeeee-0000-0000-0000-000000000001',
      infoHash: INFO_HASH_B,
      savePath: path.join(downloadRoot, 'eeeeeeee-0000-0000-0000-000000000001'),
      files: [],
    };
    tasks.set(target.id, target);

    expect(tryReuseExistingFiles(target, { downloaded: 0, files: [{ name: 'a.bin', path: 'a.bin', length: 2048 }] })).toBe(false);
    expect(fs.existsSync(path.join(target.savePath, 'a.bin'))).toBe(false);
    removeTask(target);
  });
});

describe('磁力链接解析（共用场景使用的链接）', () => {
  test('两个用户提交同一条链接时解析出的 infoHash 一致（大小写不敏感）', () => {
    const upper = parseMagnet(`magnet:?xt=urn:btih:${INFO_HASH_A.toUpperCase()}`);
    expect(parseMagnet(MAGNET_A).infoHash).toBe(upper.infoHash);
  });
});


describe('管理员删除账号时清理磁力任务与文件', () => {
  test('清理该账号的任务并删除无其它任务引用的下载目录', async () => {
    tasks.clear();
    const dir = `cleanup-${Date.now().toString(36)}`;
    seedDoneTask(dir, INFO_HASH_B, MAGNET_B, [{ name: 'secret.mp4', path: 'secret.mp4', length: 2048 }])
    const task = tasks.get(dir)
    expect(fs.existsSync(task.savePath)).toBe(true)
    const result = await manager.cleanupOwnerData(ownerOfA)
    expect(result.tasks).toBe(1)
    expect(tasks.has(dir)).toBe(false)
    expect(fs.existsSync(task.savePath)).toBe(false)
    expect(require('../../modules/magnet-tool/history').dropOwner).toHaveBeenCalledWith(ownerOfA)
  })
})
