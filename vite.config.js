import { defineConfig } from 'vite';

// The host screen is a plain Vite build served by the game server.
export default defineConfig({
  root: 'host',
  base: './',
  build: {
    outDir: '../server/public',
    emptyOutDir: true,
    assetsDir: 'assets',
  },
});
