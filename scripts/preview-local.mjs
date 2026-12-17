import { once } from 'node:events';
import { createReadStream, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import { createMemeServer } from '../server/meme-api.mjs';
import { localGallery } from './gallery-local.mjs';

// 验收使用独立目录与回环端口，模拟生产环境中由 Nginx 提供的静态图片。
const host = '127.0.0.1';
const storage = mkdtempSync(join(tmpdir(), 'guoziyuan-preview-'));
const api = createMemeServer(storage);
api.listen(0, host);
await once(api, 'listening');

const mime = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };

function serveImage(req, res) {
  const match = /^\/([a-f0-9]{32}\.(jpg|png|gif|webp))$/.exec(req.url.split('?')[0]);
  if (!match || req.method !== 'GET') {
    res.writeHead(404).end();
    return;
  }
  const file = createReadStream(join(storage, 'files', match[1]));
  file.on('error', () => {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  });
  res.setHeader('Content-Type', mime[match[2]]);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  file.pipe(res);
}

try {
  const site = await preview({
    configFile: false,
    preview: {
      host,
      port: 4173,
      strictPort: true,
      proxy: {
        '/api/': { target: `http://${host}:${api.address().port}`, headers: { 'X-Real-IP': host } },
      },
    },
    plugins: [localGallery, {
      name: 'local-meme-files',
      configurePreviewServer(server) {
        server.middlewares.use('/memes/uploads', serveImage);
      },
    }],
  });
  site.httpServer.once('close', () => api.close());
  site.printUrls();
  console.log(`本地验收数据目录 ${storage}`);
} catch (error) {
  api.close();
  throw error;
}
