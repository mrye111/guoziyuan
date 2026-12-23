import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { localGallery } from './scripts/gallery-local.mjs';

export default defineConfig({
  plugins: [react(), tailwindcss(), localGallery],
  base: './',
  build: {
    rollupOptions: { input: ['index.html', 'admin.html', 'christmas.html'] },
  },
  server: {
    proxy: {
      // 开发模式仅将原有表情包接口和其上传文件代理到线上。
      '/api/memes': { target: 'https://guoziyuan.cn', changeOrigin: true },
      '/api/health': { target: 'https://guoziyuan.cn', changeOrigin: true },
      '/memes/uploads': { target: 'https://guoziyuan.cn', changeOrigin: true },
    },
  },
});
