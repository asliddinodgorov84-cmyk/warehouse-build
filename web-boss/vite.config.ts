import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function uzbekVoice(): Plugin {
  return {
    name: 'uzbek-voice',
    configureServer(server) {
      server.middlewares.use('/tts', async (req, res) => {
        const url = new URL(req.url || '', 'http://127.0.0.1');
        const text = (url.searchParams.get('q') || '').trim().slice(0, 2500);
        if (!text) {
          res.statusCode = 400;
          res.end();
          return;
        }
        const dir = await mkdtemp(join(tmpdir(), 'yordam-'));
        try {
          const src = join(dir, 'in.txt');
          const out = join(dir, 'out.mp3');
          await writeFile(src, text, 'utf8');
          await new Promise<void>((resolve, reject) => {
            const child = spawn('python3', [
              '-m', 'edge_tts',
              '--voice', 'uz-UZ-SardorNeural',
              '--rate=+0%',
              '--file', src,
              '--write-media', out,
            ], { stdio: 'ignore' });
            child.on('error', reject);
            child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(String(code)))));
          });
          const audio = await readFile(out);
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'no-store');
          res.end(audio);
        } catch {
          res.statusCode = 502;
          res.end();
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), uzbekVoice()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8090', changeOrigin: true },
    },
  },
});
