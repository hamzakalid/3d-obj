import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  appType: 'mpa', // a missing data file is a 404, not the front page
  // One copy of three.js: its addons ask for 'three', everything else for 'three/webgpu'.
  resolve: {alias: [{find: /^three$/, replacement: 'three/webgpu'}]},
  build: {target: 'esnext', chunkSizeWarningLimit: 2500},
  worker: {
    format: 'es',
    // The painting workers need materials and textures, but none of the renderer.
    plugins: () => [{name: 'three-core', enforce: 'pre', resolveId: id => id === 'three/webgpu' ? fromRoot('node_modules/three/build/three.core.js') : null}]
  },
  server: {hmr: false, watch: null}
});

function fromRoot(path) { return decodeURIComponent(new URL(path, import.meta.url).pathname); }
