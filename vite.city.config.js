// The game of the town: `npm run city` to work on it, `npm run city:build` for the finished page in dist-city/, `npm run app:build` for the files of the Android app in dist-app/ (android/).
import {readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync, gzipSync} from 'node:zlib';
import {defineConfig} from 'vite';
import {Brain} from './server/brain.mjs';
import app, {fewerFiles} from './vite.config.js';

const APP = process.env.FOR_APP === '1'; // everything comes along and nothing is fetched: no file is made smaller

export default defineConfig({
  ...app,
  cacheDir: process.env.CITY_CACHE ?? 'node_modules/.vite-city', // several can work at once, each with its own
  plugins: [{name: 'city-page', apply: 'build', writeBundle: ({dir}) => finish(dir)}, {name: 'boss-brain', apply: 'serve', configureServer: ({middlewares}) => { const brain = Brain.fromEnv(); middlewares.use((request, response, next) => brain.handle(request, response).then(done => done || next(), next)); }}],
  build: {...app.build, outDir: APP ? 'dist-app' : 'dist-city', emptyOutDir: true, rollupOptions: {input: 'city.html'}}
});

/** The page is index.html; what only the studio shows stays out. */
function finish(dir) {
  renameSync(join(dir, 'city.html'), join(dir, 'index.html'));
  for (const name of ['data/thumbs', 'lineup']) rmSync(join(dir, name), {recursive: true, force: true});
  fewerFiles(join(dir, 'data'));
  if (!APP) coarser(join(dir, 'data/body.pak'), {body: 2e-5, faceA: 5e-6});
  const count = at => readdirSync(at, {withFileTypes: true}).reduce((sum, e) => { const path = join(at, e.name); if (!e.isDirectory()) return [sum[0] + 1, sum[1] + statSync(path).size]; const [n, size] = count(path); return [sum[0] + n, sum[1] + size]; }, [0, 0]);
  const [files, bytes] = count(dir);
  console.log(`${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
  if (files > 500) throw new Error('More than 500 files: some hosts take no more than 512.');
}

/**
 * The model of the body is half of what one waits for before a person is there, and stored to a thousandth of a millimetre. Rounds shapes to steps of at most
 * `steps` metres, which nobody sees and which packs far better. The file stays of the same kind (src/lib/pak.js reads it, pipeline/pak.py wrote it).
 */
export function coarser(file, steps, level = 9) {
  const raw = gunzipSync(readFileSync(file)), long = raw.readUInt32LE(4), {arrays} = JSON.parse(raw.subarray(8, 8 + long).toString()), from = name => 8 + long + arrays[name].offset;
  for (const [name, most] of Object.entries(steps)) {
    const {shape: [shapes, ...rest], step, dtype} = arrays[name], n = rest.reduce((a, b) => a * b, 1), count = shapes * n, at = from(name), low = raw.subarray(at, at + count), high = raw.subarray(at + count, at + 2 * count), v = new Int16Array(count);
    if (dtype !== 'int16' || !step) throw new Error(`${name}: not kept as differences of 16 bits`);
    for (let i = 0; i < count; i++) v[i] = (low[i] | high[i] << 8) + (i < step ? 0 : v[i - step]);
    for (let k = 0; k < shapes; k++) {
      const unit = Math.max(1, 2 ** Math.floor(Math.log2(most / raw.readFloatLE(from(`${name}Scale`) + 4 * k))));
      for (let i = k * n; i < (k + 1) * n; i++) v[i] = Math.min(32767, Math.round(v[i] / unit) * unit);
    }
    for (let i = count - 1; i >= 0; i--) { const d = v[i] - (i < step ? 0 : v[i - step]); low[i] = d; high[i] = d >> 8; }
  }
  writeFileSync(file, gzipSync(raw, {level}));
}
