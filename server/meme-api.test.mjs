import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createMemeServer, slidingWindow } from './meme-api.mjs';

// 仅使用临时目录、随机回环端口和 1 × 1 测试图片。
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const minute = 60_000;

async function fixture(t, initial = []) {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'guozi-meme-test-'));
  const index = join(dir, 'index.json');
  const files = join(dir, 'files');
  const admin = randomBytes(24).toString('hex');
  mkdirSync(files);
  writeFileSync(index, JSON.stringify(initial));
  writeFileSync(join(dir, 'admin-token'), admin);
  for (const entry of initial) writeFileSync(join(files, basename(entry.url)), image);
  let now = Date.now();
  const server = createMemeServer(dir, () => now);
  t.after(async () => {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
    const actual = realpathSync(dir);
    assert.equal(dirname(actual), root);
    assert.ok(basename(actual).startsWith('guozi-meme-test-'));
    rmSync(actual, { recursive: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/memes`;
  async function call(method, suffix = '', headers = {}, body) {
    const res = await fetch(url + suffix, { method, headers, body });
    return { status: res.status, headers: res.headers, data: await res.json() };
  }
  return { call, files, index, admin, url, advance: ms => { now += ms; } };
}

test('同时上传两张图片，索引保留两项，列表与磁盘均不暴露新令牌', async t => {
  const { call, index, files } = await fixture(t);
  const upload = () => call('POST', '', { 'X-Meme-Top': encodeURIComponent('加油！') }, image);
  const [first, second] = await Promise.all([upload(), upload()]);
  for (const reply of [first, second]) {
    assert.equal(reply.status, 201);
    assert.equal(reply.headers.get('cache-control'), 'no-store');
    assert.match(reply.data.deleteToken, /^[0-9a-f]{64}$/);
    assert.ok(!readFileSync(index, 'utf8').includes(reply.data.deleteToken));
  }
  const { data } = await call('GET', '?page=1&size=12');
  assert.equal(data.total, 2);
  for (const item of data.items) {
    assert.equal(item.top, '加油！');
    assert.deepEqual(Object.keys(item).sort(), ['bottom', 'id', 'top', 'ts', 'url']);
  }
  const result = await call('DELETE', '/' + first.data.id, { 'X-Delete-Token': first.data.deleteToken });
  assert.equal(result.status, 200);
  assert.deepEqual(readdirSync(files), [basename(second.data.url)]);
});

test('每分钟上传配额按代理确认的来源独立计数，在边界恢复', async t => {
  const { call, advance } = await fixture(t);
  const submit = addr => call('POST', '', { 'X-Real-IP': addr }, image);
  const ip = '192.0.2.1';
  assert.equal((await submit(ip)).status, 201);
  assert.equal((await submit(ip)).status, 201);
  const limited = await submit(ip);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal((await submit('192.0.2.2')).status, 201);
  advance(minute);
  assert.equal((await submit(ip)).status, 201);
});

test('多重窗口同时计满时按较长的期限等待，过期来源回收后释放容量', () => {
  const day = 24 * 60 * minute;
  const quota = slidingWindow([[2, minute], [15, day]], 1);
  for (let i = 0; i < 15; i++) {
    const time = Math.floor((i + 1) / 2) * minute;
    assert.equal(quota.wait('A', time), 0);
    quota.record('A', time);
  }
  assert.equal(quota.wait('A', 7 * minute), day - 7 * minute);
  assert.equal(quota.wait('A', day - 1), 1);
  assert.equal(quota.wait('A', day), 0);
  assert.ok(quota.wait('B', day) > 0);
  assert.equal(quota.wait('B', day + 8 * minute), 0);
});

test('未提供令牌的删除进入限时冷却，冷却结束后旧令牌仍可用', async t => {
  const old = { id: 'old1', token: randomBytes(12).toString('hex'), url: '/memes/uploads/old1.png' };
  const { call, advance, files } = await fixture(t, [old]);
  for (let i = 0; i < 5; i++) assert.equal((await call('DELETE', '/old1')).status, 403);
  advance(minute);
  const owner = { 'X-Delete-Token': old.token };
  const blocked = await call('DELETE', '/old1', owner);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '540');
  assert.equal((await call('GET')).data.total, 1);
  assert.deepEqual(readdirSync(files), ['old1.png']);
  advance(9 * minute);
  assert.equal((await call('DELETE', '/old1', owner)).status, 200);
  assert.equal((await call('GET')).data.total, 0);
});

test('历史记录没有有效令牌时需由管理员删除', async t => {
  const { call, admin } = await fixture(t, [{ id: 'old2', token: '', url: '/memes/uploads/old2.png' }]);
  assert.equal((await call('DELETE', '/old2')).status, 403);
  assert.equal((await call('DELETE', '/old2', { 'X-Admin-Token': admin })).status, 200);
});

test('拒绝超限和非图片请求，文件目录与索引均无新增', async t => {
  const { url, call, files } = await fixture(t);
  const req = request(url, { method: 'POST', headers: { 'Content-Length': 8 * 1024 * 1024 + 1 } });
  const response = once(req, 'response');
  req.flushHeaders();
  const [res] = await response;
  res.resume();
  assert.equal(res.statusCode, 413);
  assert.equal((await call('POST', '', {}, 'test')).status, 415);
  assert.deepEqual(readdirSync(files), []);
  assert.equal((await call('GET')).data.total, 0);
});

test('索引无法读取时拒绝写入并保留原始数据', async t => {
  const { index, call, files } = await fixture(t);
  const broken = '[{"id":"unfinished"';
  writeFileSync(index, broken);
  assert.equal((await call('POST', '', {}, image)).status, 503);
  assert.deepEqual(readdirSync(files), []);
  assert.equal(readFileSync(index, 'utf8'), broken);
});
