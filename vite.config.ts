import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  server: {
    proxy: {
      // 本地开发时把 API 和上传文件代理到线上服务器
      '/api': { target: 'https://guoziyuan.cn', changeOrigin: true },
      '/memes/uploads': { target: 'https://guoziyuan.cn', changeOrigin: true },
    },
  },
});
