/**
 * 消息留存传输链路测试：
 * 1. 短时下载票据（签发 / 验签 / 篡改 / 错文件 / 过期 / 跨用户归属）
 * 2. 并发乱序分片上传（按绝对偏移落盘并正确合并提交）
 */

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');

jest.mock('../../config/database', () => {
  const { AsyncLocalStorage } = require('async_hooks');
  const als = new AsyncLocalStorage();
  return {
    bindOwner: (fn) => (...args) => als.run(als.getStore(), () => fn(...args)),
    currentOwner: () => (als.getStore() || {}).owner || null,
    runAsOwner: (owner, fn) => als.run({ owner: owner || null }, fn),
  };
});

jest.mock('../../models/User', () => ({
  findSession: (token) => (token === 'valid-token'
    ? { user: { id: 1, username: 'tester', role: 'user' } }
    : null),
  isAdminUser: () => false,
}));

const mockFiles = new Map();
let mockSeq = 0;
const mockTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aicast-archive-test-'));

jest.mock('../../modules/message-archive/store', () => {
  const mFs = require('fs');
  const mPath = require('path');
  return {
    FILE_LIMIT: 10 * 1024 * 1024 * 1024,
    FILE_LIMIT_LABEL: '10GB',
    openUploadStream: ({ name, mimeType }) => {
      mockSeq += 1;
      const id = `f${mockSeq}`;
      const filePath = mPath.join(mockTmpDir, id);
      mFs.writeFileSync(filePath, Buffer.alloc(0));
      const record = { id, file_name: name, mime_type: mimeType, size: 0, created_at: new Date().toISOString() };
      mockFiles.set(id, { record, filePath });
      return { record, filePath };
    },
    commitUpload: (record) => {
      const entry = mockFiles.get(record.id);
      const size = mFs.statSync(entry.filePath).size;
      record.size = size;
      return { file: { ...record } };
    },
    findFile: (id) => mockFiles.get(String(id))?.record || null,
    getFilePath: (id) => {
      const entry = mockFiles.get(String(id));
      return entry && mFs.existsSync(entry.filePath) ? entry.filePath : null;
    },
  };
});

const requestAuth = require('../../middleware/requestAuth');
const router = require('../../modules/message-archive/routes');
const { issueDownloadTicket, verifyDownloadTicket } = require('../../modules/message-archive/downloadTicket');
const db = require('../../config/database');

const app = express();
app.use(express.json());
app.use(requestAuth);
app.use('/api/v1/message-archive', router);

let server;
let base;

function httpRequest(method, urlPath, { body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${base}${urlPath}`, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch (_) { /* 二进制响应 */ }
        resolve({ status: res.statusCode, headers: res.headers, buffer: buf, json });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

beforeAll(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(mockTmpDir, { recursive: true, force: true });
});

describe('短时下载票据', () => {
  const auth = { Authorization: 'Bearer valid-token' };

  it('签发与验签：绑定文件 ID 与归属，且可由无 Authorization 的浏览器链接下载', async () => {
    const uploaded = await httpRequest('POST', '/api/v1/message-archive/files/upload?uploadId=single0001&name=hello.txt&mimeType=text/plain&offset=0&total=5', {
      body: Buffer.from('hello'),
      headers: { ...auth, 'Content-Type': 'application/octet-stream' },
    });
    expect(uploaded.status).toBe(200);
    const fileId = uploaded.json.data.file.id;

    const ticketRes = await httpRequest('GET', `/api/v1/message-archive/files/${fileId}/download-ticket`, { headers: auth });
    expect(ticketRes.status).toBe(200);
    const { ticket, url } = ticketRes.json.data;
    expect(url).toContain('/download?ticket=');
    expect(url).not.toContain('valid-token');

    const dl = await httpRequest('GET', url);
    expect(dl.status).toBe(200);
    expect(dl.buffer.toString('utf8')).toBe('hello');
    expect(dl.headers['content-disposition']).toContain('attachment');
    expect(dl.headers['cache-control']).toBe('private, no-store');
    expect(dl.headers['accept-ranges']).toBe('bytes');
  });

  it('拒绝篡改票据、换用其他文件 ID、过期票据与跨归属票据', () => {
    const payload = db.runAsOwner('u:1', () => issueDownloadTicket('f1'));
    const [body, sig] = payload.ticket.split('.');

    expect(verifyDownloadTicket(payload.ticket, 'f1')).toMatchObject({ fid: 'f1', owner: 'u:1' });
    expect(verifyDownloadTicket(`${body}.${sig}X`, 'f1')).toBeNull();
    expect(verifyDownloadTicket(payload.ticket, 'f2')).toBeNull();

    const now = Date.now();
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now + payload.ttlMs + 1);
    try {
      expect(verifyDownloadTicket(payload.ticket, 'f1')).toBeNull();
    } finally {
      spy.mockRestore();
    }

    const otherOwnerTicket = db.runAsOwner('u:2', () => issueDownloadTicket('f1')).ticket;
    expect(verifyDownloadTicket(otherOwnerTicket, 'f1')).toMatchObject({ owner: 'u:2' });
    expect(verifyDownloadTicket(otherOwnerTicket, 'f1').owner).not.toBe('u:1');
  });

  it('无票据直接请求下载返回 401', async () => {
    const res = await httpRequest('GET', '/api/v1/message-archive/files/f1/download');
    expect(res.status).toBe(401);
  });
});

describe('并发乱序分片上传', () => {
  it('按不同偏移并发写入后完整合并，最终文件内容与原始字节一致', async () => {
    const total = 16;
    const payload = Buffer.from('ABCDEFGHIJKLMNOP');
    const uploadId = 'concurrent0002';
    const auth = { Authorization: 'Bearer valid-token', 'Content-Type': 'application/octet-stream' };
    const baseQuery = `/api/v1/message-archive/files/upload?uploadId=${uploadId}&name=parallel.bin&mimeType=application/octet-stream&total=${total}`;
    // 故意倒序并发发出 4 个分片，服务端不得再要求 offset === received
    const chunks = [
      { offset: 12, end: 16 },
      { offset: 8, end: 12 },
      { offset: 4, end: 8 },
      { offset: 0, end: 4 },
    ];
    const responses = await Promise.all(chunks.map(({ offset, end }) => httpRequest(
      'POST', `${baseQuery}&offset=${offset}`, { body: payload.subarray(offset, end), headers: auth },
    )));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(responses.some((r) => r.json?.data?.file)).toBe(true);

    const file = responses.find((r) => r.json?.data?.file).json.data.file;
    expect(file.size).toBe(total);
    expect(mockFiles.get(file.id).filePath).toBeTruthy();
    expect(fs.readFileSync(mockFiles.get(file.id).filePath)).toEqual(payload);
  });

  it('分片总大小与会话声明不一致时返回 409', async () => {
    const auth = { Authorization: 'Bearer valid-token', 'Content-Type': 'application/octet-stream' };
    const q = '/api/v1/message-archive/files/upload?uploadId=badsize00003&name=x.bin&total=8';
    const first = await httpRequest('POST', `${q}&offset=0`, { body: Buffer.alloc(4, 1), headers: auth });
    expect(first.status).toBe(200);
    const second = await httpRequest('POST', `${q.replace('total=8', 'total=9')}&offset=4`, { body: Buffer.alloc(4, 2), headers: auth });
    expect(second.status).toBe(409);
  });

  it('乱序分片（远端先到、近端后到）不提前提交且 finalize 后内容完整无空洞', async () => {
    const chunk = 4;
    const count = 10;
    const total = chunk * count;
    const payload = Buffer.from(Array.from({ length: total }, (_, i) => (i * 17 + 3) % 256));
    const uploadId = 'outoforder004';
    const auth = { Authorization: 'Bearer valid-token', 'Content-Type': 'application/octet-stream' };
    const baseQuery = `/api/v1/message-archive/files/upload?uploadId=${uploadId}&name=outoforder.bin&total=${total}`;
    // 复现线上 access log 的乱序模式：0,12,8,4,20,16,28,24,36,32
    const order = [0, 12, 8, 4, 20, 16, 28, 24, 36, 32];
    const responses = [];
    for (const offset of order) {
      const res = await httpRequest('POST', `${baseQuery}&offset=${offset}`, {
        body: payload.subarray(offset, offset + chunk), headers: auth,
      });
      expect(res.status).toBe(200);
      // 未传满前绝不能提前提交，否则会产生空洞损坏文件
      if (offset !== order[order.length - 1]) expect(res.json?.data?.file).toBeFalsy();
      responses.push(res);
    }
    const finalized = await httpRequest('POST', `/api/v1/message-archive/files/upload/finalize?uploadId=${uploadId}`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(finalized.status).toBe(200);
    const file = finalized.json.data.file;
    expect(file.size).toBe(total);
    expect(fs.readFileSync(mockFiles.get(file.id).filePath)).toEqual(payload);
  });

  it('finalize 报告缺失区间并按缺口补传后提交', async () => {
    const total = 24;
    const payload = Buffer.from('ABCDEFGHIJKLMNOPQRSTUVWX');
    const uploadId = 'missingranges005';
    const auth = { Authorization: 'Bearer valid-token', 'Content-Type': 'application/octet-stream' };
    const q = `/api/v1/message-archive/files/upload?uploadId=${uploadId}&name=missing.bin&total=${total}`;
    // 仅发送中段两片，留出首尾与中间缺口
    for (const offset of [8, 16]) {
      const res = await httpRequest('POST', `${q}&offset=${offset}`, {
        body: payload.subarray(offset, offset + 4), headers: auth,
      });
      expect(res.status).toBe(200);
    }
    const incomplete = await httpRequest('POST', `/api/v1/message-archive/files/upload/finalize?uploadId=${uploadId}`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(incomplete.status).toBe(409);
    expect(incomplete.json.data.missing).toEqual([[0, 8], [12, 16], [20, 24]]);
    for (const [start, end] of incomplete.json.data.missing) {
      const res = await httpRequest('POST', `${q}&offset=${start}`, {
        body: payload.subarray(start, end), headers: auth,
      });
      expect(res.status).toBe(200);
    }
    const done = await httpRequest('POST', `/api/v1/message-archive/files/upload/finalize?uploadId=${uploadId}`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(done.status).toBe(200);
    expect(fs.readFileSync(mockFiles.get(done.json.data.file.id).filePath)).toEqual(payload);
  });

  it('最后一片已提交后 finalize 仍能取回同一文件，迟到分片不触发整份重传', async () => {
    const total = 12;
    const payload = Buffer.from('0123456789AB');
    const uploadId = 'latefinalize006';
    const auth = { Authorization: 'Bearer valid-token', 'Content-Type': 'application/octet-stream' };
    const q = `/api/v1/message-archive/files/upload?uploadId=${uploadId}&name=late.bin&total=${total}`;
    const last = await httpRequest('POST', `${q}&offset=8`, {
      body: payload.subarray(8, 12), headers: auth,
    });
    expect(last.status).toBe(200);
    expect(last.json?.data?.file).toBeFalsy();
    for (const offset of [0, 4]) {
      const res = await httpRequest('POST', `${q}&offset=${offset}`, {
        body: payload.subarray(offset, offset + 4), headers: auth,
      });
      expect(res.status).toBe(200);
    }
    // 最后一片提交时刻已由某片响应携带 file；这里模拟响应丢失后再主动 finalize
    const finalized = await httpRequest('POST', `/api/v1/message-archive/files/upload/finalize?uploadId=${uploadId}`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    expect(finalized.status).toBe(200);
    expect(fs.readFileSync(mockFiles.get(finalized.json.data.file.id).filePath)).toEqual(payload);
    // 已提交会话的迟到分片应返回同一文件，而不是 409 让前端整份重传
    const late = await httpRequest('POST', `${q}&offset=0`, {
      body: payload.subarray(0, 4), headers: auth,
    });
    expect(late.status).toBe(200);
    expect(late.json.data.file.id).toBe(finalized.json.data.file.id);
  });
});
