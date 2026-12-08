import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// In development /api goes to a running portal: the demo by default, or set SRELEDGER_PORTAL.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': { target: process.env.SRELEDGER_PORTAL ?? 'http://127.0.0.1:17007', changeOrigin: true },
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
