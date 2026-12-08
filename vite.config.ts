import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  // one bundle on purpose: it loads from localhost, so splitting saves nothing you'd notice; no size warning at all
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 100_000 },
  // `npm run dev:web` = hot-reloading UI against a running server
  server: { port: 4778, proxy: { '/api': 'http://127.0.0.1:4777' } },
});
