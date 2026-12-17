import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import {
  chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';

const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_CREDENTIALS = 4096;
const MAX_PIXELS = 50_000_000;
const MINUTE = 60_000;
const SESSION_SECONDS = 8 * 60 * 60;
const USERNAME = /^[a-zA-Z0-9_.-]{3,48}$/;
const scryptAsync = promisify(scrypt);
const sizes = { src: 'screen', gridSrc: 'grid', thumbSrc: 'thumbs' };

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, message) {
  if (!condition) throw new RequestError(422, message);
}

function text(value, max, name) {
  check(typeof value === 'string' && value.trim() && !/[\u0000-\u001f\u007f]/.test(value)
    && [...value.trim()].length <= max, `${name}须填写 1 至 ${max} 个字符`);
  return value.trim();
}

function sourceInfo(raw) {
  if (raw == null) return undefined;
  const url = text(raw.url, 2048, '来源网址');
  const parsed = URL.parse(url);
  check(/^https:\/\//i.test(url) && parsed?.protocol === 'https:' && !parsed.username && !parsed.password,
    '来源请填写有效的 HTTPS 网址');
  const title = text(raw.title, 200, '来源标题');
  const date = text(raw.date, 10, '来源日期');
  const time = Date.parse(date);
  check(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(time)
    && new Date(time).toISOString().startsWith(date), '请填写有效日期，格式为 YYYY-MM-DD');
  check(['投稿', '回放', '其他'].includes(raw.kind), '来源类型请选择投稿、回放或其他');
  const source = { url, title, date, kind: raw.kind };
  if (raw.second != null) {
    check(Number.isFinite(raw.second) && raw.second >= 0, '视频秒数须为非负数字');
    source.second = raw.second;
  }
  if (raw.focusX != null) {
    check(Number.isFinite(raw.focusX) && raw.focusX >= 0 && raw.focusX <= 100, '焦点须在 0 至 100 之间');
    source.focusX = raw.focusX;
  }
  if (raw.number != null) {
    check(Number.isSafeInteger(raw.number) && raw.number > 0, '来源编号须为正整数');
    source.number = raw.number;
  }
  return source;
}

function withUrls(photo) {
  const result = { ...photo };
  for (const [field, size] of Object.entries(sizes)) {
    result[field] = `/gallery-files/${photo.id}/${size}.webp`;
  }
  return result;
}

function validateAlbum(input, previous) {
  check(Array.isArray(input?.photos) && input.photos.length, '相册不能为空');
  const old = new Map(previous?.photos.map(photo => [photo.id, photo]));
  check(!previous || input.photos.length === old.size, '请保留全部照片，无需展示的照片可下架');
  const ids = new Set();
  const published = new Set();
  const photos = input.photos.map(item => {
    const id = item?.id;
    check(typeof id === 'string' && (previous ? old.has(id) : /^photo-\d{2,6}$/.test(id)), '照片编号无效');
    check(!ids.has(id), '照片编号不可重复');
    ids.add(id);
    const paths = withUrls({ id });
    for (const field of Object.keys(sizes)) {
      check(!(field in item) || item[field] === paths[field], '不能修改照片路径');
    }
    check(typeof item.published === 'boolean', '请设置上架状态');
    if (item.published) published.add(id);
    const caption = text(item.caption, 120, '照片标题');
    const position = typeof item.objectPosition === 'string'
      && /^(\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%$/.exec(item.objectPosition);
    check(position && Number(position[1]) <= 100 && Number(position[2]) <= 100,
      '照片位置须为两项 0 至 100 的百分比');
    return { id, caption, objectPosition: item.objectPosition, published: item.published, source: sourceInfo(item.source) };
  });
  const { hero, covers } = input;
  check(Array.isArray(hero) && hero.length && new Set(hero).size === hero.length, '首页至少选一张照片，且不可重复');
  check(hero.every(id => published.has(id)), '首页只能使用已上架的照片');
  check(covers && typeof covers === 'object' && !Array.isArray(covers), '请填写时光轴封面');
  for (const month of Object.keys(previous?.covers ?? {})) {
    check(Object.hasOwn(covers, month), `请保留 ${month} 的封面`);
  }
  for (const [month, id] of Object.entries(covers)) {
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && published.has(id), '每个月份都须选择已上架的封面');
  }
  return { photos, hero, covers };
}

function view(album, admin) {
  const photos = admin ? album.photos : album.photos.filter(photo => photo.published);
  return { ...album, photos: photos.map(withUrls) };
}

// 将三个文件放在同一文件系统的临时目录，最后一次重命名才对静态服务可见。
function importSeed(dataDir, seedPath, photosDir) {
  const seed = JSON.parse(readFileSync(seedPath, 'utf8').replace(/^\uFEFF/, ''));
  const album = validateAlbum(seed);
  const temp = mkdtempSync(join(dataDir, '.seed-'));
  try {
    for (const { id } of album.photos) {
      const dest = join(dataDir, 'files', id);
      const staged = join(temp, id);
      const existing = existsSync(dest);
      if (!existing) mkdirSync(staged);
      for (const size of Object.values(sizes)) {
        const source = join(photosDir, size, `${id}.webp`);
        if (existing) {
          // 进程中断后重试时，只复用与种子一致的已落盘文件。
          const saved = readFileSync(join(dest, `${size}.webp`));
          if (!saved.equals(readFileSync(source))) throw new Error('种子图片内容冲突');
        } else {
          copyFileSync(source, join(staged, `${size}.webp`));
        }
      }
    }
    for (const { id } of album.photos) {
      const staged = join(temp, id);
      if (existsSync(staged)) renameSync(staged, join(dataDir, 'files', id));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return { ...album, version: 1 };
}

function openAlbum(dataDir, seedPath, photosDir) {
  const privateDir = join(dataDir, 'private');
  mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, 'files'), { recursive: true });
  const db = new DatabaseSync(join(privateDir, 'gallery.sqlite'));
  // 相册以完整快照编辑。事务内重新读取版本，使并行上传和管理员保存共享同一个版本序列。
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS album (id INTEGER PRIMARY KEY CHECK (id=1), snapshot TEXT NOT NULL);`);
  const select = db.prepare('SELECT snapshot FROM album WHERE id=1');
  const save = db.prepare('INSERT OR REPLACE INTO album(id,snapshot) VALUES(1,?)');
  function read() {
    const row = select.get();
    return row && JSON.parse(row.snapshot);
  }

  function update(change) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = read();
      const next = change(current);
      if (next !== current) {
        if (Buffer.byteLength(JSON.stringify(view(next, true))) > MAX_JSON) {
          throw new RequestError(413, '相册信息已达容量上限');
        }
        save.run(JSON.stringify(next));
      }
      db.exec('COMMIT');
      return next;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  try {
    update(current => current ?? importSeed(dataDir, seedPath, photosDir));
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    read,
    close: () => db.close(),
    replace(input) {
      return update(current => {
        if (input?.version !== current.version) throw new RequestError(409, '相册已更新，请刷新后重新编辑');
        return { ...validateAlbum(input, current), version: current.version + 1 };
      });
    },
    add(id, temp) {
      const dest = join(dataDir, 'files', id);
      let moved = false;
      try {
        return update(current => {
          const photo = { id, caption: '新照片', objectPosition: '50% 50%', published: false };
          renameSync(temp, dest);
          moved = true;
          return { ...current, photos: [photo, ...current.photos], version: current.version + 1 };
        });
      } catch (error) {
        if (moved) rmSync(dest, { recursive: true, force: true });
        throw error;
      }
    },
  };
}

async function decodeImage(bytes) {
  const invalid = new RequestError(415, '请上传有效的单张 JPG、PNG 或 WebP 图片');
  const signature = bytes.subarray(0, 12).toString('hex');
  if (!/^(ffd8ff|89504e470d0a1a0a|52494646.{8}57454250)/.test(signature)) throw invalid;
  try {
    const info = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(info.format) || info.pages > 1) throw invalid;
    if (info.width * info.height > MAX_PIXELS) throw new RequestError(413, '图片不能超过 5000 万像素');
    return await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'warning' })
      .rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw invalid;
  }
}

async function upload(bytes, dataDir, add) {
  const { data, info } = await decodeImage(bytes);
  const image = sharp(data, { raw: info });
  const id = `photo-${randomBytes(16).toString('hex')}`;
  const temp = mkdtempSync(join(dataDir, '.upload-'));
  try {
    await image.clone().webp({ quality: 87 }).toFile(join(temp, 'screen.webp'));
    await image.clone().resize(480, 600, { fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 81 }).toFile(join(temp, 'grid.webp'));
    await image.clone().resize(480, 480, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 }).toFile(join(temp, 'thumbs.webp'));
    chmodSync(temp, 0o755);
    return add(id, temp);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function derivePassword(password, salt) {
  return scryptAsync(password, Buffer.from(salt, 'hex'), 32, {
    N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024,
  });
}

async function makeAccount(username, password) {
  check(typeof username === 'string' && USERNAME.test(username), '账号需填写 3 至 48 位字母、数字、点、下划线或连字符');
  check(typeof password === 'string' && password.trim() && !/[\u0000-\u001f\u007f]/.test(password)
    && [...password].length >= 12 && [...password].length <= 128, '密码需填写 12 至 128 个字符');
  check(username !== password, '密码不能与账号相同');
  const salt = randomBytes(16).toString('hex');
  const hash = await derivePassword(password, salt);
  return { username, salt, hash: hash.toString('hex') };
}

function storeAccount(path, account, initialize = false) {
  const temp = `${path}.${randomBytes(12).toString('hex')}`;
  try {
    writeFileSync(temp, JSON.stringify(account), { flag: 'wx', mode: 0o600, flush: true });
    // 首次初始化只允许创建，两个初始化进程并行时也不会覆盖已有账号。
    if (initialize) linkSync(temp, path);
    else renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export async function initializeGalleryAccount(dataDir, input) {
  const account = await makeAccount(input?.username, input?.password);
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(join(dataDir, 'private'), { recursive: true, mode: 0o700 });
  storeAccount(join(dataDir, 'private', 'account.json'), account, true);
}

function readAccount(path) {
  if (!existsSync(path)) throw new Error('请先通过 --init-account 初始化相册管理账号');
  const account = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof account?.username !== 'string' || !USERNAME.test(account.username)
    || !/^[a-f0-9]{32}$/.test(account.salt) || !/^[a-f0-9]{64}$/.test(account.hash)) {
    throw new Error('相册管理账号数据无效');
  }
  return account;
}

function sessionId(req) {
  return /(?:^|;\s*)gzy_gallery=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}

function setSession(req, res, id) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `gzy_gallery=${id}; Path=/api/gallery/; HttpOnly; SameSite=Strict; Max-Age=${
    id ? SESSION_SECONDS : 0}${secure ? '; Secure' : ''}`);
}

function galleryAuth(dataDir) {
  const path = join(dataDir, 'private', 'account.json');
  let account = readAccount(path);
  const failures = quota(5, 10 * MINUTE);
  const sessions = new Map();
  let checking = 0;

  function requireSession(req) {
    const id = sessionId(req);
    if (!(sessions.get(id) > Date.now())) {
      sessions.delete(id);
      throw new RequestError(401, '请先登录照片管理后台');
    }
    return { username: account.username };
  }

  function logout(req, res) {
    sessions.delete(sessionId(req));
    setSession(req, res, '');
    return { ok: true };
  }

  async function authenticate(req, res, ip, changingPassword) {
    failures(ip, res, false);
    const input = await readJson(req, MAX_CREDENTIALS);
    if (checking >= 2) {
      res.setHeader('Retry-After', '1');
      throw new RequestError(429, '登录请求较多，请稍后重试');
    }
    checking++;
    try {
      const current = account;
      const username = changingPassword ? current.username : input?.username;
      const password = changingPassword ? input?.currentPassword : input?.password;
      const hash = await derivePassword(typeof password === 'string' ? password : '', current.salt);
      if (changingPassword) requireSession(req);
      const usernameMatches = timingSafeEqual(digest(typeof username === 'string' ? username : ''), digest(current.username));
      if (!timingSafeEqual(hash, Buffer.from(current.hash, 'hex')) || !usernameMatches || current !== account) {
        failures(ip, res);
        if (changingPassword) throw new RequestError(422, '当前密码不正确');
        throw new RequestError(401, '账号或密码不正确');
      }
      if (changingPassword) {
        check(input.newPassword !== password, '新密码不能与当前密码相同');
        const next = await makeAccount(username, input.newPassword);
        // 哈希期间另一个会话可能已改密，也可能发生退出或过期。
        requireSession(req);
        storeAccount(path, next);
        account = next;
        sessions.clear();
        return logout(req, res);
      }
      const now = Date.now();
      sessions.delete(sessionId(req));
      for (const [id, expires] of sessions) if (expires <= now) sessions.delete(id);
      if (sessions.size >= 16) sessions.delete(sessions.keys().next().value);
      const id = randomBytes(32).toString('hex');
      sessions.set(id, now + SESSION_SECONDS * 1000);
      setSession(req, res, id);
      return { username };
    } finally {
      checking--;
    }
  }

  return { requireSession, logout, authenticate };
}

// Nginx 在回环连接上覆盖 X-Real-IP 和 X-Forwarded-Proto，并保留浏览器请求的 Host。
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  return origin === `${protocol}://${req.headers.host}`;
}

function quota(limit, duration) {
  const clients = new Map();
  let sweep = 0;
  return (ip, res, count = true) => {
    const now = Date.now();
    if (now >= sweep) {
      for (const [key, record] of clients) if (record.end <= now) clients.delete(key);
      sweep = now + MINUTE;
    }
    const entry = clients.get(ip);
    const record = entry?.end > now ? entry : undefined;
    if (record?.count >= limit || (!record && clients.size >= 8192)) {
      res.setHeader('Retry-After', Math.ceil(((record?.end ?? sweep) - now) / 1000));
      throw new RequestError(429, '请求过于频繁，请稍后重试');
    }
    if (!count) return;
    if (record) record.count++;
    else clients.set(ip, { count: 1, end: now + duration });
  };
}

async function body(req, limit) {
  const tooBig = new RequestError(413, limit === MAX_IMAGE ? '图片超过 8 MiB 上限' : '提交内容超过大小上限');
  if (Number(req.headers['content-length']) > limit) throw tooBig;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooBig;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function readJson(req, limit) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new RequestError(415, '请使用 JSON 提交');
  }
  const bytes = await body(req, limit);
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new RequestError(400, '请提交有效的 JSON');
  }
}

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

export function createGalleryServer({ dataDir, seedPath, photosDir }) {
  const auth = galleryAuth(dataDir);
  const album = openAlbum(dataDir, seedPath, photosDir);
  const requests = quota(180, MINUTE);
  const uploads = quota(30, MINUTE);
  let processing = 0;

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!sameOrigin(req)) throw new RequestError(403, '仅允许本站请求');
    const peer = req.socket.remoteAddress;
    const real = req.headers['x-real-ip'];
    const ip = peer === '127.0.0.1' && isIP(real) ? real : peer;
    requests(ip, res);
    if (req.method === 'GET' && (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0)) {
      throw new RequestError(400, '查询相册时请勿发送请求体');
    }
    const path = req.url.split('?')[0];
    if (path === '/api/gallery' && req.method === 'GET') {
      const gallery = view(album.read(), false);
      const etag = `"gallery-${gallery.version}"`;
      res.setHeader('Cache-Control', 'public, no-cache');
      res.setHeader('ETag', etag);
      const tags = (req.headers['if-none-match'] ?? '').split(',').map(value => value.trim().replace(/^W\//, ''));
      if (tags.includes(etag) || tags.includes('*')) return res.writeHead(304).end();
      return send(res, 200, gallery);
    }
    if (path === '/api/gallery/login' && req.method === 'POST') {
      return send(res, 200, await auth.authenticate(req, res, ip, false));
    }
    if (path === '/api/gallery/logout' && req.method === 'POST') {
      return send(res, 200, auth.logout(req, res));
    }
    if (path === '/api/gallery/session' && req.method === 'GET') {
      return send(res, 200, auth.requireSession(req));
    }
    if (path === '/api/gallery/password' && req.method === 'PUT') {
      auth.requireSession(req);
      return send(res, 200, await auth.authenticate(req, res, ip, true));
    }
    const admin = path === '/api/gallery/admin';
    const adding = path === '/api/gallery/upload' && req.method === 'POST';
    if (!adding && !(admin && ['GET', 'PUT'].includes(req.method))) {
      throw new RequestError(404, '相册接口不存在');
    }
    auth.requireSession(req);
    if (req.method === 'GET') return send(res, 200, view(album.read(), true));
    if (adding) {
      uploads(ip, res);
      if (processing >= 2) throw new RequestError(503, '照片处理中，请稍后重试');
      processing++;
      try {
        const next = await upload(await body(req, MAX_IMAGE), dataDir, (id, temp) => {
          auth.requireSession(req);
          return album.add(id, temp);
        });
        return send(res, 201, view(next, true));
      } finally {
        processing--;
      }
    }
    const input = await readJson(req, MAX_JSON);
    auth.requireSession(req);
    return send(res, 200, view(album.replace(input), true));
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(error => {
      if (res.destroyed || res.writableEnded) return;
      req.resume();
      if (error instanceof RequestError) return send(res, error.status, { error: error.message });
      console.error('相册服务处理失败', error.code || error.name);
      send(res, 503, { error: '相册服务暂时不可用，请稍后重试' });
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxConnections = 128;
  server.maxRequestsPerSocket = 100;
  server.once('close', album.close);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = process.env.GALLERY_DIR || '/opt/guoziyuan/gallery';
  if (process.argv[2] === '--init-account') {
    try {
      await initializeGalleryAccount(dataDir, JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '')));
      console.log('相册管理账号已创建');
    } catch (error) {
      if (error.code === 'EEXIST') console.error('相册管理账号已存在');
      else console.error(error instanceof RequestError ? error.message : '无法初始化相册管理账号');
      process.exitCode = 1;
    }
  } else {
    const server = createGalleryServer({
      dataDir,
      seedPath: process.env.GALLERY_SEED || fileURLToPath(new URL('./gallery-seed.json', import.meta.url)),
      photosDir: process.env.GALLERY_PHOTOS || fileURLToPath(new URL('../public/photos', import.meta.url)),
    });
    server.listen(Number(process.env.PORT || 8788), '127.0.0.1', () => {
      console.log(`相册服务已在回环端口 ${server.address().port} 启动`);
    });
  }
}
