// The game of the town: `npm run city` to work on it, `npm run city:build` for the finished page in dist-city/.
import {readdirSync, renameSync, rmSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {defineConfig} from 'vite';
import {Brain} from './server/brain.mjs';
import app, {fewerFiles} from './vite.config.js';

export default defineConfig({
  ...app,
  cacheDir: process.env.CITY_CACHE ?? 'node_modules/.vite-city', // several can work at once, each with its own
  plugins: [{name: 'city-page', apply: 'build', writeBundle: ({dir}) => finish(dir)}, {name: 'boss-brain', apply: 'serve', configureServer: ({middlewares}) => { const brain = Brain.fromEnv(); middlewares.use((request, response, next) => brain.handle(request, response).then(done => done || next(), next)); }}],
  build: {...app.build, outDir: 'dist-city', emptyOutDir: true, rollupOptions: {input: 'city.html'}}
});

/** The page is index.html; what only the studio shows stays out. */
function finish(dir) {
  renameSync(join(dir, 'city.html'), join(dir, 'index.html'));
  for (const name of ['data/thumbs', 'lineup']) rmSync(join(dir, name), {recursive: true, force: true});
  fewerFiles(join(dir, 'data'));
  const count = at => readdirSync(at, {withFileTypes: true}).reduce((sum, e) => { const path = join(at, e.name); if (!e.isDirectory()) return [sum[0] + 1, sum[1] + statSync(path).size]; const [n, size] = count(path); return [sum[0] + n, sum[1] + size]; }, [0, 0]);
  const [files, bytes] = count(dir);
  console.log(`${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
  if (files > 500) throw new Error('More than 500 files: some hosts take no more than 512.');
}
