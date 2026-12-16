import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  appType: 'mpa',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500, // Three.js yalnızca büyük ekranda; telefon paketi ayrı ve küçük
    emptyOutDir: true,
    rollupOptions: {
      input: {
        host: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play.html'),
      },
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
} as never);
