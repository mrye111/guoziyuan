import { createReadStream, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 本地管理操作与生产数据库隔离。Vite 构建时不启动服务。
async function connect(server) {
  const { createGalleryServer } = await import('../server/gallery.mjs');
  const dataDir = mkdtempSync(join(tmpdir(), 'guoziyuan-gallery-'));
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
  console.log(`本地照片管理密钥文件 ${join(dataDir, 'admin-token')}`);
}

export const localGallery = {
  name: 'local-gallery',
  configureServer: connect,
  configurePreviewServer: connect,
};
