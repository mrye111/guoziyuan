import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import sharp from 'sharp';
import { createGalleryServer } from './gallery.mjs';

// 测试仅使用本机临时目录、随机回环端口、现场生成的独立密钥和纯色图片。
const synthetic = sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#395b80' } });
const small = await synthetic.clone().resize(12, 8).webp().toBuffer();
const seed = {
  photos: [
    { id: 'photo-01', caption: '第一张', published: true, objectPosition: '50% 50%' },
    { id: 'photo-02', caption: '第二张', published: true, objectPosition: '63.5% 50%' },
  ],
  hero: ['photo-01'],
  covers: { '2026-12': 'photo-01' },
};

function fixture(t) {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'gallery-test-'));
  const dataDir = join(dir, 'gallery');
  const photosDir = join(dir, 'photos');
  const seedPath = join(dir, 'seed.json');
  writeFileSync(seedPath, JSON.stringify(seed));
  for (const size of ['screen', 'thumbs', 'grid']) {
    mkdirSync(join(photosDir, size), { recursive: true });
    for (const { id } of seed.photos) writeFileSync(join(photosDir, size, id + '.webp'), small);
  }
  let server;
  async function close() {
    if (!server?.listening) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  t.after(async () => {
    await close();
    const path = realpathSync(dir);
    assert.equal(dirname(path), root);
    assert.ok(basename(path).startsWith('gallery-test-'));
    rmSync(path, { recursive: true, maxRetries: 3 });
  });
  async function start() {
    server = createGalleryServer({ dataDir, seedPath, photosDir });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const token = readFileSync(join(dataDir, 'admin-token'), 'utf8').trim();
    async function call(path = '', options = {}) {
      const response = await fetch(origin + '/api/gallery' + path, options);
      const data = response.status === 304 ? null : await response.json();
      assert.ok(!JSON.stringify(data).includes(token), '响应泄露管理密钥');
      return { status: response.status, headers: response.headers, data };
    }
    const headers = { Authorization: `Bearer ${token}`, Origin: origin };
    const get = () => call('/admin', { headers });
    const put = data => call('/admin', {
      headers: { ...headers, 'Content-Type': 'application/json' }, method: 'PUT', body: JSON.stringify(data),
    });
    const upload = body => call('/upload', { method: 'POST', body, headers });
    return { get, put, call, upload };
  }
  return { start, close, seedPath, photosDir, dataDir, files: join(dataDir, 'files') };
}

test('种子只在首次导入，重新打开保留已编辑顺序、来源和发布状态', async t => {
  const env = fixture(t);
  const { call, get, put } = await env.start();
  const first = await call();
  assert.equal(first.status, 200);
  assert.equal(first.data.photos.length, 2);
  const tag = first.headers.get('etag');
  assert.ok(tag);
  assert.equal((await call('', { headers: { 'If-None-Match': `W/${tag}` } })).status, 304);
  const admin = await get();
  assert.equal(admin.headers.get('cache-control'), 'no-store');
  const state = admin.data;
  assert.deepEqual(state, first.data);
  assert.equal(state.photos[0].src, '/gallery-files/photo-01/screen.webp');
  assert.deepEqual(readFileSync(join(env.files, 'photo-02', 'thumbs.webp')), small);
  state.photos.reverse();
  state.photos[0].source = {
    url: 'https://example.org/test', title: '回放', date: '2026-12-17', kind: '回放',
    number: 2, second: 35.2, focusX: 0,
  };
  state.photos[1].published = false;
  state.hero = ['photo-02'];
  state.covers['2026-12'] = 'photo-02';
  const saved = await put(state);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data, { ...state, version: state.version + 1 });
  const publicView = await call('', { headers: { 'If-None-Match': tag } });
  assert.equal(publicView.status, 200);
  assert.deepEqual(publicView.data.photos, [state.photos[0]]);
  await env.close();
  writeFileSync(env.seedPath, '已移除初始种子');
  const restarted = await env.start();
  assert.deepEqual((await restarted.get()).data, saved.data);
});

test('部分种子缺失时拒绝启动，补齐后能完整重试', async t => {
  const env = fixture(t);
  const missing = join(env.photosDir, 'grid', 'photo-02.webp');
  rmSync(missing);
  await assert.rejects(env.start, { code: 'ENOENT' });
  assert.equal(readdirSync(env.dataDir).some(name => name.startsWith('.seed-')), false);
  assert.deepEqual(readdirSync(env.files), []);
  writeFileSync(missing, small);
  const { get } = await env.start();
  assert.equal((await get()).data.photos.length, 2);
  assert.deepEqual(readdirSync(env.files).sort(), ['photo-01', 'photo-02']);
});

test('并发上传按提交顺序递增版本，草稿可上架，过期编辑返回 409', async t => {
  const env = fixture(t);
  const { get, put, upload, call } = await env.start();
  const original = (await get()).data;
  const images = await Promise.all([
    synthetic.clone().jpeg().withMetadata({ orientation: 6 }).toBuffer(),
    synthetic.clone().png().toBuffer(),
  ]);
  const results = await Promise.all(images.map(upload));
  assert.deepEqual(results.map(r => r.status), [201, 201]);
  assert.deepEqual(results.map(r => r.data.version).sort(), [original.version + 1, original.version + 2]);
  const latest = (await get()).data;
  assert.equal(latest.photos.length, 4);
  assert.deepEqual((await call()).data.photos, original.photos);
  assert.equal((await put(original)).status, 409);
  assert.deepEqual((await get()).data, latest);
  for (const [index, result] of results.entries()) {
    const draft = result.data.photos[0];
    assert.equal(draft.caption, '新照片');
    assert.equal(draft.published, false);
    const folder = join(env.files, draft.id);
    assert.deepEqual(readdirSync(folder).sort(), ['grid.webp', 'screen.webp', 'thumbs.webp']);
    const screen = await sharp(readFileSync(join(folder, 'screen.webp'))).metadata();
    assert.equal(screen.format, 'webp');
    assert.equal(screen.orientation, undefined);
    assert.equal(Math.max(screen.width, screen.height), 1600);
    assert.equal(screen.height > screen.width, index === 0);
    const thumb = await sharp(readFileSync(join(folder, 'thumbs.webp'))).metadata();
    assert.equal(Math.max(thumb.width, thumb.height), 480);
  }
  latest.photos[0].published = true;
  const edits = await Promise.all([put(latest), put(latest)]);
  assert.deepEqual(edits.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual((await call()).data.photos[0], latest.photos[0]);
});

test('元数据错误、重复与缺失照片、图片路径变更、引用草稿均拒绝并保留原状态', async t => {
  const { get, put } = await fixture(t).start();
  const state = (await get()).data;
  const source = { url: 'https://example.org', title: '测试', kind: '投稿', date: '2026-12-17' };
  for (const change of [
    data => data.photos.pop(),
    data => { data.photos[1].id = data.photos[0].id; },
    data => { data.photos[0].caption = ''; },
    data => { data.photos[0].gridSrc = '/another.webp'; },
    data => { data.photos[0].objectPosition = '101% 50%'; },
    data => { data.photos[0].source = { ...source, url: 'http://example.org/' }; },
    data => { data.photos[0].source = { ...source, date: '2026-02-29' }; },
    data => { data.photos[0].source = { ...source, second: -1 }; },
    data => { data.hero = []; },
    data => { data.hero.push(data.hero[0]); },
    data => { data.photos[0].published = false; },
    data => { data.covers = {}; },
    data => { data.covers['2026-12'] = 'photo-02'; data.photos[1].published = false; },
  ]) {
    const next = structuredClone(state);
    change(next);
    const reply = await put(next);
    assert.equal(reply.status, 422);
    assert.ok(reply.data.error);
  }
  assert.deepEqual((await get()).data, state);
});

test('管理接口须有独立密钥，跨站请求和连续未授权操作被限制，公开接口仍可读', async t => {
  const { call } = await fixture(t).start();
  assert.equal((await call('/admin', { headers: { Origin: 'https://example.org' } })).status, 403);
  assert.equal((await call('', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await call('/admin')).status, 401);
  assert.equal((await call('/admin', { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await call('/upload', { method: 'POST', body: small })).status, 401);
  await call('/admin');
  await call('/admin');
  const limited = await call('/admin');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await call()).status, 200);
});

test('上传校验拒绝无效内容与超限文件，WebP 草稿可正常写入', async t => {
  const env = fixture(t);
  const { upload, get, put } = await env.start();
  const initial = (await get()).data;
  assert.equal((await upload(Buffer.from('测试'))).status, 415);
  assert.equal((await upload(small.subarray(0, 22))).status, 415);
  assert.equal((await upload(Buffer.alloc(8 * 1024 * 1024 + 1))).status, 413);
  assert.equal((await put({ ...initial, extra: 'x'.repeat(2 * 1024 * 1024) })).status, 413);
  assert.deepEqual((await get()).data, initial);
  assert.deepEqual(readdirSync(env.files).sort(), ['photo-01', 'photo-02']);
  assert.equal((await upload(small)).status, 201);
});

test('数据库拒绝提交后撤销三档文件，保留已发布内容和版本，恢复后可以重试', async t => {
  const env = fixture(t);
  const { upload, get } = await env.start();
  const before = (await get()).data;
  const db = new DatabaseSync(join(env.dataDir, 'private', 'gallery.sqlite'));
  try {
    db.exec(`CREATE TRIGGER simulated_failure BEFORE INSERT ON album
      BEGIN SELECT RAISE(ABORT, 'test write failure'); END;`);
    const failed = await upload(small);
    assert.equal(failed.status, 503);
    assert.deepEqual(Object.keys(failed.data), ['error']);
    assert.deepEqual((await get()).data, before);
    assert.deepEqual(readdirSync(env.files).sort(), ['photo-01', 'photo-02']);
    assert.equal(readdirSync(env.dataDir).some(name => name.startsWith('.upload-')), false);
    db.exec('DROP TRIGGER simulated_failure');
  } finally {
    db.close();
  }
  const retry = await upload(small);
  assert.equal(retry.status, 201);
  assert.equal(retry.data.version, before.version + 1);
});
