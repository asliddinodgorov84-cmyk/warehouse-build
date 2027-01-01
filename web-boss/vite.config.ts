import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Stamps public/sw.js in dist with a per-build version and the hashed files to precache,
// so a new release replaces the old cache by itself.
function stampServiceWorker(): Plugin {
  let outDir = 'dist';
  let files: string[] = [];
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    generateBundle(_options, bundle) {
      files = Object.keys(bundle).filter((name) => name.startsWith('assets/') && !name.endsWith('.map')).map((name) => `/${name}`);
    },
    closeBundle() {
      const path = resolve(outDir, 'sw.js');
      const version = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
      const source = readFileSync(path, 'utf8')
        .replace('__BUILD_VERSION__', version)
        .replace('/*__BUILD_FILES__*/[]', JSON.stringify(files));
      writeFileSync(path, source);
    },
  };
}

// Speech comes from the API (/api/v1/tts), so local dev and Render use the same Uzbek voice.
export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8090', changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:8090', changeOrigin: true },
    },
  },
});
