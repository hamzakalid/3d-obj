import {readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  plugins: [{name: 'fewer-files', apply: 'build', writeBundle: ({dir}) => { rmSync(join(dir, 'city'), {recursive: true, force: true}); fewerFiles(join(dir, 'data')); }}], // city/ belongs to the game, see vite.city.config.js
  appType: 'mpa', // a missing data file is a 404, not the front page
  // One copy of three.js: its addons ask for 'three', everything else for 'three/webgpu'.
  resolve: {alias: [{find: /^three$/, replacement: 'three/webgpu'}]},
  build: {target: 'esnext', chunkSizeWarningLimit: 2500},
  worker: {
    format: 'es',
    // The painting workers need materials and textures, but none of the renderer.
    plugins: () => [{name: 'three-core', enforce: 'pre', resolveId: id => id === 'three/webgpu' ? fromRoot('node_modules/three/build/three.core.js') : null}]
  },
  optimizeDeps: {include: ['@litertjs/core', '@litertjs/core/wasm/litert_wasm_compat_internal.js']}, // found late otherwise: photos are read in a worker
  server: {hmr: false, watch: null}
});

/**
 * Puts the many small movement files together, by kind, up to about 200 kB each, and leaves out what only the pipeline reads.
 * Some hosts take no more than 500 files. src/engine/library.js finds the bundle of a movement in the catalogue.
 */
export function fewerFiles(data) {
  for (const folder of ['anim', 'hair', 'wear']) for (const name of readdirSync(join(data, folder))) if (/^_.*\.json$/.test(name)) rmSync(join(data, folder, name));
  const at = name => join(data, 'anim', name), clips = JSON.parse(readFileSync(at('index.json'))), bundles = [];
  for (const clip of clips) {
    const bytes = readFileSync(at(`${clip.id}.pak`));
    let bundle = bundles.findLast(b => b.kind === clip.category);
    if (!bundle || bundle.size + bytes.length > 220e3) bundles.push(bundle = {kind: clip.category, name: `${clip.category}-${bundles.filter(b => b.kind === clip.category).length}.paks`, size: 0, table: {}, files: []});
    bundle.table[clip.id] = [bundle.size, bytes.length];
    bundle.files.push(bytes);
    bundle.size += bytes.length;
    clip.bundle = bundle.name;
    rmSync(at(`${clip.id}.pak`));
  }
  for (const {name, table, files} of bundles) {
    const head = Buffer.from(JSON.stringify(table)), size = Buffer.alloc(4);
    size.writeUInt32LE(head.length);
    writeFileSync(at(name), Buffer.concat([size, head, ...files]));
  }
  writeFileSync(at('index.json'), JSON.stringify(clips));
}

function fromRoot(path) { return decodeURIComponent(new URL(path, import.meta.url).pathname); }
