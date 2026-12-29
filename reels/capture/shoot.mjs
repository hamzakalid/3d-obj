// Films the people of one reel in the real engine: node reels/capture/shoot.mjs ep1 [shot ...] [--again]
// Reads reels/episodes/<ep>/shots.mjs and writes reels/assets/<ep>/<shot>/0001.png ... and meta.json.
// A shot that was filmed before with the same description is left alone, unless --again is given.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../..', import.meta.url)), reels = `${root}reels`;
const args = process.argv.slice(2), again = args.includes('--again'), [episode, ...only] = args.filter(a => !a.startsWith('--'));
if (!episode) { console.error('usage: node reels/capture/shoot.mjs <episode> [shot ...] [--again]'); process.exit(2); }

const lerp = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t);
/** A number, or [from, to] over the shot, or [from, to, 'linear']. */
const at = (value, t) => Array.isArray(value) ? lerp(value[0], value[1], value[2] === 'linear' ? t : smooth(t)) : value;
const viewAt = (view = {}, t) => ({...view, yaw: at(view.yaw ?? 0, t), tilt: at(view.tilt ?? 3, t), span: at(view.span ?? 2.3, t), look: Array.isArray(view.look?.[0]) ? view.look[0].map((v, i) => lerp(v, view.look[1][i], smooth(t))) : view.look});

const {default: shots} = await import(pathToFileURL(`${reels}/episodes/${episode}/shots.mjs`));
const list = (await shots()).filter(s => !only.length || only.includes(s.id));

let server, browser, page;
async function open() {
  if (page) return page;
  server = await createServer({root, logLevel: 'silent', server: {port: 0, hmr: false, watch: null}});
  await server.listen();
  browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  page = await browser.newPage({viewport: {width: 400, height: 400}});
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html?transparent`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 120000});
  await page.evaluate(async () => { window.cap = await import('/reels/capture/cap.js'); });
  return page;
}
const call = async (name, ...a) => (await open()).evaluate(([n, a]) => window.cap[n](...a), [name, a]);

for (const shot of list) {
  const {id, size: [width, height] = [810, 1440], fps = 30, frames, spec, specAt, clip, start = 0, speed = 1, settle = 30, view, track = ['ground', 'crown', 'head'], light, paper, shadow, quality, type = 'image/png', facts = {}} = shot;
  // view: {yaw, tilt, span, look}, each a number or [from, to]; or a function (frame, frames) => view
  const views = Array.from({length: frames}, (_, i) => typeof view === 'function' ? view(i, frames) : viewAt(view, frames > 1 ? i / (frames - 1) : 0));
  const dir = `${reels}/assets/${episode}/${id}`, ext = type === 'image/png' ? 'png' : 'webp';
  const mark = createHash('md5').update(JSON.stringify([shot, views, specAt ? Array.from({length: frames}, (_, i) => specAt(i, frames)) : 0, readFileSync(`${reels}/capture/cap.js`, 'utf8')])).digest('hex').slice(0, 10);
  if (!again && existsSync(`${dir}/meta.json`) && JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8')).mark === mark) { console.log(`${id}: as before`); continue; }
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(dir, {recursive: true});
  const began = Date.now();
  await call('setup', {width, height, light, paper, shadow});
  await call('person', specAt ? specAt(0, frames) : spec);
  const moves = await call('play', clip ?? spec.animation, start, settle);
  const spots = [];
  for (let i = 0; i < frames; i++) {
    if (specAt && i) await call('person', specAt(i, frames), true);
    const {picture, spots: s} = await call('shoot', {dt: i ? speed / fps : 0, view: views[i], track, quality, type});
    writeFileSync(`${dir}/${String(i + 1).padStart(4, '0')}.${ext}`, Buffer.from(picture.split(',')[1], 'base64'));
    spots.push(s);
    if (i % 30 === 29) process.stdout.write(`\r${id}: ${i + 1}/${frames}`);
  }
  const lens = {span: views[0].span ?? 2.3, lookY: Array.isArray(views[0].look) ? views[0].look[1] : undefined}; // the kit stands people on the floor with these
  writeFileSync(`${dir}/meta.json`, JSON.stringify({mark, id, width, height, fps, frames, ext, clip: clip ?? spec?.animation, moves, facts: {...lens, ...facts}, spots}));
  console.log(`\r${id}: ${frames} frames, ${((Date.now() - began) / 1000).toFixed(0)} s`);
}
await browser?.close();
await server?.close();
process.exit(0);
