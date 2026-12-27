import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  build: {target: 'esnext', chunkSizeWarningLimit: 2500},
  server: {hmr: false, watch: null}
});
