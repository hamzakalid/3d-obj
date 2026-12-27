import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  appType: 'mpa', // a missing data file is a 404, not the front page
  // One copy of three.js: its addons ask for 'three', everything else for 'three/webgpu'.
  resolve: {alias: [{find: /^three$/, replacement: 'three/webgpu'}]},
  build: {target: 'esnext', chunkSizeWarningLimit: 2500},
  server: {hmr: false, watch: null}
});
