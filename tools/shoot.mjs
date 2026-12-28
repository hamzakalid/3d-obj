// Takes pictures of characters in the real engine.
//   node tools/shoot.mjs jobs.json out.png [--cols 6] [--size 300x600] [--webgpu] [--scale 1]
// jobs.json: [{"spec": {...}, "view": {"clip": "idle", "time": 1, "yaw": 20, "span": 2, "look": [0,.9,0]}, "views": [...]}]
// `views` takes several pictures of the same build. Prints page errors; exits 1 if there were any.
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const [jobsPath, out] = args;
const [width, height] = flag('size', '300x600').split('x').map(Number);
const cols = Number(flag('cols', 6)), scale = Number(flag('scale', 1)), webgpu = args.includes('--webgpu');
const jobs = JSON.parse(readFileSync(jobsPath, 'utf8'));

const server = await createServer({root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: {port: 0}});
await server.listen();
const {port} = server.httpServer.address();
const browser = await chromium.launch({args: webgpu
  ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
    '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
let failed = false;
const shots = [];
try {
  const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: scale});
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
  page.on('console', m => { if (m.type() === 'error') { failed = true; console.error('console:', m.text()); } });
  await page.goto(`http://localhost:${port}/dev/bench.html${webgpu ? '?gl=webgpu' : ''}`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
  if (webgpu) console.log('webgpu backend:', await page.evaluate(() => window.bench.webgpu));
  for (const job of jobs) {
    const views = job.views ?? [job.view ?? {}];
    for (const [i, view] of views.entries()) {
      const t = Date.now();
      const url = await page.evaluate(([spec, v, first]) => first ? window.bench.show(spec, v) : window.bench.view(v), [job.spec, view, i === 0 || view.clip !== undefined]);
      shots.push(url);
      if (args.includes('--times')) console.log(shots.length, Date.now() - t, 'ms');
    }
  }
  const sheet = await browser.newPage({viewport: {width: Math.min(cols, shots.length) * width, height: Math.ceil(shots.length / cols) * height}, deviceScaleFactor: scale});
  await sheet.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap;background:#fff">${shots.map(s =>
    `<img src="${s}" style="width:${width}px;height:${height}px;display:block">`).join('')}`);
  writeFileSync(out, await sheet.screenshot(out.endsWith('.png') ? {type: 'png'} : {type: 'jpeg', quality: 88}));
  console.log(`${shots.length} pictures -> ${out}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
