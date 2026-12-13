import { defineConfig } from 'vite';

export default defineConfig({
  root: 'host',
  base: './', // relative paths, so it works from a GitHub Pages subfolder
  build: { outDir: '../docs', emptyOutDir: true }, // docs/ is what GitHub Pages serves
  server: { fs: { allow: ['..'] } }, // the relay module lives in ../shared
});
