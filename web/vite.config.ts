import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages の /<repo>/ 配下でも動くよう相対パスで出力する
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
});
