// Draws a reel frame by frame and makes the film: node reels/render.mjs ep1
//   --stills 0,1.5,4   pictures of these seconds into reels/work/<ep>/ (to look at)
//   --sheet 12         that many pictures, evenly spread, side by side in reels/work/<ep>-sheet.jpg
//   --from 4 --to 9    only these seconds        --scale .5   smaller, faster        --mute   without sound
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url)), reels = `${root}reels`;
const args = process.argv.slice(2), option = (name, usual) => { const i = args.indexOf(`--${name}`); return i < 0 ? usual : args.splice(i, 2)[1]; };
const stills = option('stills'), sheet = option('sheet'), from = Number(option('from', 0)), scale = Number(option('scale', 1)), fps = Number(option('fps', 30));
const until = option('to'), mute = args.includes('--mute'), [id] = args.filter(a => !a.startsWith('--'));
if (!id) { console.error('usage: node reels/render.mjs <episode> [--stills 0,1,2] [--sheet 12] [--from s] [--to s] [--scale .5] [--mute]'); process.exit(2); }

const server = await createServer({root, logLevel: 'silent', server: {port: 0, hmr: false, watch: null}});
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 1080, height: 1920}, deviceScaleFactor: scale});
let failed = false;
page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
page.on('console', m => { if (m.type() === 'error') { failed = true; console.error('console:', m.text()); } });
await page.goto(`http://localhost:${server.httpServer.address().port}/reels/comp/index.html?ep=${id}&still`);
await page.waitForFunction(() => document.title === 'ready', null, {timeout: 120000});
const {duration, cues, title} = await page.evaluate(() => window.episode);
const shoot = async (t, type = 'png') => { await page.evaluate(s => window.reel.seek(s), t); return page.screenshot(type === 'png' ? {type} : {type, quality: 90}); };
const work = `${reels}/work/${id}`;
mkdirSync(work, {recursive: true});

if (stills || sheet) {
  const end = Number(until ?? duration);
  const times = stills ? stills.split(',').map(Number) : Array.from({length: Number(sheet)}, (_, i) => from + (end - from) * i / (Number(sheet) - 1 || 1));
  const files = [];
  for (const t of times) {
    const file = `${work}/t${t.toFixed(2).padStart(5, '0')}.${sheet ? 'jpg' : 'png'}`;
    writeFileSync(file, await shoot(Math.min(t, duration - 1 / fps), sheet ? 'jpeg' : 'png'));
    files.push(file);
  }
  await browser.close();
  await server.close();
  if (sheet) spawnSync('node', [`${reels}/capture/sheet.mjs`, `${reels}/work/${id}-sheet.jpg`, '--h', option('h', '560'), '--cols', option('cols', '6'), '--bg', '#222', ...files], {cwd: root, stdio: 'inherit'});
  console.log(`${id}: ${duration.toFixed(2)} s; ${files.length} pictures in reels/work/${id}${sheet ? ` and reels/work/${id}-sheet.jpg` : ''}`);
  process.exit(failed ? 1 : 0);
}

const end = Number(until ?? duration), first = Math.round(from * fps), last = Math.round(end * fps), out = `${reels}/out/${id}${from || until ? '-part' : ''}.mp4`;
mkdirSync(`${reels}/out`, {recursive: true});
writeFileSync(`${work}/cues.json`, JSON.stringify({id, title, duration, cues}));
let sound = null;
if (!mute && existsSync(`${reels}/audio.mjs`)) {
  sound = `${work}/sound.wav`;
  const made = spawnSync('node', [`${reels}/audio.mjs`, `${work}/cues.json`, sound], {cwd: root, stdio: 'inherit'});
  if (made.status) sound = null;
}
// Pictures are sRGB; the film says so (BT.709), or phones would show other colours.
const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
  ...sound ? ['-ss', String(from), '-i', sound] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'],
  '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], {stdio: ['pipe', 'inherit', 'inherit']});
const done = new Promise(resolve => ffmpeg.on('close', resolve));
const began = Date.now();
for (let f = first; f < last; f++) {
  const png = await shoot(f / fps);
  if (!ffmpeg.stdin.write(png)) await new Promise(resolve => ffmpeg.stdin.once('drain', resolve));
  if (f % 30 === 29) process.stdout.write(`\r${id}: ${f + 1 - first}/${last - first} frames`);
}
ffmpeg.stdin.end();
const code = await done;
await browser.close();
await server.close();
console.log(`\r${id}: ${last - first} frames in ${((Date.now() - began) / 1000).toFixed(0)} s -> reels/out/${id}${from || until ? '-part' : ''}.mp4${sound ? '' : ' (silent)'}`);
process.exit(code || failed ? 1 : 0);
