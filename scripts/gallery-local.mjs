import { randomBytes } from 'node:crypto';
import { createReadStream, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 本地管理操作与生产数据库隔离。Vite 构建时不启动服务。
async function connect(server) {
  const { createGalleryServer, initializeGalleryAccount } = await import('../server/gallery.mjs');
  // 验收存档升级时复用同一次本地预览，只接受 mkdtemp 生成的目录后缀。
  const session = process.env.GZY_PREVIEW_SESSION;
  if (session && !/^[a-zA-Z0-9]{6}$/.test(session)) throw new Error('本地预览编号无效');
  const prefix = join(tmpdir(), 'guoziyuan-gallery-');
  const dataDir = session ? prefix + session : mkdtempSync(prefix);
  const loginFile = join(dataDir, 'local-login.json');
  if (!session) {
    const account = { username: 'guoziyuan', password: randomBytes(18).toString('base64url') };
    await initializeGalleryAccount(dataDir, account);
    writeFileSync(loginFile, JSON.stringify(account, null, 2), { mode: 0o600, flag: 'wx' });
  }
  const api = createGalleryServer({
    dataDir,
    seedPath: fileURLToPath(new URL('../server/gallery-seed.json', import.meta.url)),
    photosDir: fileURLToPath(new URL('../public/photos/', import.meta.url)),
  });
  server.httpServer?.once('close', () => api.close());
  server.middlewares.use((req, res, next) => {
    const path = req.url.split('?')[0];
    if (path === '/admin' || path === '/admin/') {
      res.writeHead(302, { Location: '/admin.html' });
      res.end();
      return;
    }
    if (path === '/api/gallery' || path.startsWith('/api/gallery/')) {
      api.emit('request', req, res);
      return;
    }
    if (!path.startsWith('/gallery-files/')) return next();
    const match = /^\/gallery-files\/(photo-[a-f0-9]+)\/(thumbs|grid|screen)\.webp$/.exec(path);
    if (!match || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    const file = createReadStream(join(dataDir, 'files', match[1], `${match[2]}.webp`));
    file.on('error', () => {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    });
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    file.pipe(res);
  });
  console.log(`本次预览的照片管理账号和初始密码见 ${loginFile}`);
}

export const localGallery = {
  name: 'local-gallery',
  configureServer: connect,
  configurePreviewServer: connect,
};
