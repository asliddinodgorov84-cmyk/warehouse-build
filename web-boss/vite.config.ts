import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Speech comes from the API (/api/v1/tts), so local dev and Render use the same Uzbek voice.
export default defineConfig({
  plugins: [react()],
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
