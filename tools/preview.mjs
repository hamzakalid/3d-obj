// Draws the picture at the top of README.md: people made from words, with their words below them.
//   node tools/preview.mjs [docs/preview.jpg]
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {dressed} from '../src/app/wardrobe.js';
import {understand} from '../src/parse/index.js';

const PEOPLE = [ // words, seed, seconds into the movement, degrees turned
  ['Korean student, black hair, leather jacket', 4, 1, 14],
  ['muscular woman, red hair, dancing', 1, 1.6, 10],
  ['heavy man in a suit, laughing', 6, 1.2, 14],
  ['woman in a hijab, waving', 5, 1.3, 6],
  ['رجل عجوز، لحية بيضاء، ثوب أبيض', 4, 1, 12],
  ['short, freckles, green coat, walking', 2, .5, 28]
];
const WIDTH = 250, REACH = 540, HEIGHT = 560, SPAN = 2.08; // pixels per person, and with arms and shadow; metres of height shown, the same for all

const {chromium} = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('..', import.meta.url));
const read = folder => JSON.parse(readFileSync(`${root}public/data/${folder}/index.json`, 'utf8'));
const lists = {wear: read('wear'), hair: read('hair'), anim: read('anim')};
const jobs = PEOPLE.map(([words, seed, time, yaw]) => {
  const {spec} = understand(words, lists, {seed});
  return {words, spec: {...spec, wear: dressed(spec.wear, lists.wear, spec.gender)}, view: {clip: spec.animation, time, yaw, settle: .6, span: SPAN, look: [0, SPAN / 2 - .13, 0]}};
});

const server = await createServer({root, logLevel: 'silent', server: {port: 0}});
await server.listen();
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
let failed = false;
try {
  const page = await browser.newPage({viewport: {width: REACH, height: HEIGHT}, deviceScaleFactor: 2});
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
  await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html?transparent`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 120000});
  const people = [];
  for (const {words, spec, view} of jobs) people.push({words, picture: await page.evaluate(([s, v]) => window.bench.show(s, v, 'image/png'), [spec, view])});
  await page.setViewportSize({width: WIDTH * people.length, height: HEIGHT + 90});
  await page.evaluate(async ([people, reach]) => {
    document.body.innerHTML = '<style>@import "/node_modules/@fontsource-variable/anybody/index.css";'
      + 'body{margin:0;height:100vh;display:flex;overflow:hidden;isolation:isolate;background:#d5dedc;color:#14211f;font:19px/1.35 "Anybody Variable",sans-serif}'
      + `figure{margin:0;flex:1;min-width:0;position:relative}img{display:block;width:${reach}px;margin-left:calc(50% - ${reach / 2}px)}`
      + 'figcaption{padding:0 14px;text-align:center;text-wrap:balance}</style>';
    for (const [i, {words, picture}] of people.entries()) {
      const figure = document.body.appendChild(document.createElement('figure')), image = figure.appendChild(new Image());
      figure.style.zIndex = -i; // shadows fall to the left, behind the person there
      image.src = picture;
      await image.decode();
      Object.assign(figure.appendChild(document.createElement('figcaption')), {textContent: words, dir: 'auto'});
    }
    await document.fonts.load('19px "Anybody Variable"');
    await document.fonts.ready;
  }, [people, REACH]);
  writeFileSync(process.argv[2] ?? `${root}docs/preview.jpg`, await page.screenshot({type: 'jpeg', quality: 78, scale: 'device'}));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
