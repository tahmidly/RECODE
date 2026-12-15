import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: { outDir: '../public', emptyOutDir: true, chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: { index: path.resolve(import.meta.dirname, 'index.html'), 'landing-account': path.resolve(import.meta.dirname, 'src/landing-account.js') },
      output: { entryFileNames: c => (c.name === 'landing-account' ? 'assets/[name].js' : 'assets/[name]-[hash].js') },
    } },
  server: { proxy: { '/api': 'http://localhost:4600', '/output': 'http://localhost:4600' } },
});
