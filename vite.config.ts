/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// /api/v1 proxies to the Node API (MongoDB + Cloudinary + Firebase Auth) on port 8788.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/v1': 'http://127.0.0.1:8788',
    },
  },
  clearScreen: false,
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
});
