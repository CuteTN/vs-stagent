import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  // one bundle on purpose: it loads from localhost, so splitting saves nothing you'd notice; no size warning at all.
  // 📱 a second page, phone.html: what your phone opens through Tailscale (Phase 29b, D-1080). Its own small bundle
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 100_000,
    rollupOptions: { input: { main: fileURLToPath(new URL('./web/index.html', import.meta.url)), phone: fileURLToPath(new URL('./web/phone.html', import.meta.url)) } },
  },
  // `npm run dev:web` = hot-reloading UI against a running server
  server: { port: 4778, proxy: { '/api': 'http://127.0.0.1:4777' } },
});
