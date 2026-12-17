import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import sharp from 'sharp';
import { createGalleryServer, initializeGalleryAccount } from './gallery.mjs';

// 测试仅使用本机临时目录、随机回环端口、一次性账号和纯色图片。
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
  const accountPath = join(dataDir, 'private', 'account.json');
  const credentials = { username: 'gallery-test', password: randomBytes(20).toString('hex') };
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
  async function start(password = credentials.password) {
    if (!existsSync(accountPath)) await initializeGalleryAccount(dataDir, credentials);
    server = createGalleryServer({ dataDir, seedPath, photosDir });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    async function call(path = '', options = {}) {
      const response = await fetch(origin + '/api/gallery' + path, options);
      const data = response.status === 304 ? null : await response.json();
      assert.ok(!JSON.stringify(data).includes(password), '响应泄露密码');
      return { status: response.status, headers: response.headers, data };
    }
    const login = (input = credentials, extra = {}) => call('/login', {
      headers: { Origin: origin, 'Content-Type': 'application/json', ...extra },
      method: 'POST', body: JSON.stringify(input),
    });
    const signedIn = await login({ username: credentials.username, password });
    assert.equal(signedIn.status, 200);
    const headers = { Cookie: signedIn.headers.get('set-cookie').split(';')[0], Origin: origin };
    const changePassword = (currentPassword, newPassword) => call('/password', {
      method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const get = () => call('/admin', { headers });
    const put = data => call('/admin', {
      headers: { ...headers, 'Content-Type': 'application/json' }, method: 'PUT', body: JSON.stringify(data),
    });
    const upload = body => call('/upload', { method: 'POST', body, headers });
    return { get, put, call, upload, headers, login, changePassword };
  }
  return { start, close, seedPath, photosDir, dataDir, files: join(dataDir, 'files'), credentials, accountPath };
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

test('旧密钥不能初始化账号或登录，并发初始化只写入一份带盐凭据', async t => {
  const env = fixture(t);
  const legacy = randomBytes(32).toString('hex');
  mkdirSync(env.dataDir);
  writeFileSync(join(env.dataDir, 'admin-token'), legacy);
  assert.throws(() => createGalleryServer(env), /init-account/);
  await assert.rejects(initializeGalleryAccount(env.dataDir, { ...env.credentials, password: 'short' }), { status: 422 });
  assert.equal(existsSync(env.accountPath), false);
  const writes = await Promise.allSettled([initializeGalleryAccount(env.dataDir, env.credentials),
    initializeGalleryAccount(env.dataDir, env.credentials)]);
  assert.equal(writes.filter(w => w.status === 'fulfilled').length, 1);
  assert.equal(writes.find(w => w.status === 'rejected').reason.code, 'EEXIST');
  const stored = readFileSync(env.accountPath, 'utf8');
  assert.ok(!stored.includes(env.credentials.password));
  assert.match(JSON.parse(stored).salt, /^[0-9a-f]{32}$/);
  const { call } = await env.start();
  assert.equal((await call('/admin', { headers: { Authorization: `Bearer ${legacy}` } })).status, 401);
});

test('管理接口需要会话，跨站请求和连续登录失败受限，公开接口仍可读', async t => {
  const env = fixture(t);
  const { call, login, headers } = await env.start();
  assert.equal((await call('/admin', { headers: { Origin: 'https://example.org' } })).status, 403);
  assert.equal((await call('', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await login(env.credentials, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await call('/admin')).status, 401);
  assert.equal((await call('/session')).status, 401);
  assert.equal((await call('/password', { method: 'PUT' })).status, 401);
  assert.equal((await call('/admin', { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await call('/upload', { method: 'POST', body: small })).status, 401);
  const wrongUser = await login({ ...env.credentials, username: 'someone' });
  assert.equal(wrongUser.status, 401);
  assert.equal(wrongUser.headers.get('set-cookie'), null);
  for (let i = 0; i < 4; i++) {
    const wrongPassword = await login({ ...env.credentials, password: 'incorrect' });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword.data, wrongUser.data);
  }
  const limited = await login();
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await call()).status, 200);
  assert.equal((await call('/session', { headers })).status, 200);
});

test('HTTPS 会话支持页面刷新、独立退出和过期，退出后原 Cookie 失效', async t => {
  const env = fixture(t);
  const { call, headers, login } = await env.start();
  const result = await login(env.credentials, {
    'X-Forwarded-Proto': 'https', Origin: headers.Origin.replace('http:', 'https:'),
  });
  const cookie = result.headers.get('set-cookie');
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Path=/api/gallery/', 'Secure', 'Max-Age=28800']) {
    assert.ok(cookie.split('; ').includes(flag), flag);
  }
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(result.data, { username: env.credentials.username });
  const other = { Cookie: cookie.split(';')[0] };
  assert.deepEqual((await call('/session', { headers: other })).data, result.data);
  const logout = await call('/logout', { headers: other, method: 'POST' });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await call('/admin', { headers: other })).status, 401);
  assert.equal((await call('/session', { headers })).status, 200);
  const future = Date.now() + 8 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => future);
  assert.equal((await call('/admin', { headers })).status, 401);
});

test('改密须验证当前密码，并发改密仅一次生效，重启后新密码和原相册仍可使用', async t => {
  const env = fixture(t);
  const { call, get, login, changePassword } = await env.start();
  const before = (await get()).data;
  const other = { Cookie: (await login()).headers.get('set-cookie').split(';')[0] };
  const { password } = env.credentials;
  const next = randomBytes(24).toString('hex');
  assert.equal((await changePassword('wrong', next)).status, 422);
  assert.equal((await changePassword(password, 'short')).status, 422);
  assert.equal((await changePassword(password, password)).status, 422);
  const results = await Promise.all([changePassword(password, next), changePassword(password, next)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 401]);
  assert.match(results.find(r => r.status === 200).headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await get()).status, 401);
  assert.equal((await call('/session', { headers: other })).status, 401);
  assert.equal((await login()).status, 401);
  assert.ok(!readFileSync(env.accountPath, 'utf8').includes(next));
  await env.close();
  const restarted = await env.start(next);
  assert.deepEqual((await restarted.get()).data, before);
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
