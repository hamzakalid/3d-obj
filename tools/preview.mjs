// Takes the picture at the top of README.md: the studio with a person made from words, and beside it the first visit on a phone.
//   node tools/preview.mjs [docs/preview.jpg] [--words "chef with an afro"] [--seed 4]
// Another seed brings somebody else for the same words.
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {packLink} from '../src/app/character.js';
import {understand} from '../src/parse/index.js';

const args = process.argv.slice(2), option = (name, usual) => { const i = args.indexOf(`--${name}`); return i < 0 ? usual : args.splice(i, 2)[1]; };
const words = option('words', 'young woman, red curly hair, freckles, green jumper, waving'), seed = Number(option('seed', 4));
const {chromium} = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('..', import.meta.url));
const {spec} = understand(words, Object.fromEntries(['wear', 'hair', 'anim'].map(name => [name, JSON.parse(readFileSync(`${root}public/data/${name}/index.json`))])), {seed, choices: {}});
const server = await createServer({root, logLevel: 'silent', server: {port: 0}});
await server.listen();
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const url = `http://localhost:${server.httpServer.address().port}/`, wait = {state: 'attached', timeout: 300000};
const shoot = page => page.screenshot({type: 'png', timeout: 300000}).then(png => `data:image/png;base64,${png.toString('base64')}`);
try {
  const phone = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 1.5, hasTouch: true, reducedMotion: 'reduce'});
  await phone.goto(url);
  await phone.locator('.line img').evaluateAll(all => Promise.all(all.map(i => i.decode())));
  const first = await shoot(phone);
  await phone.close();
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1.25, reducedMotion: 'reduce'});
  await page.goto(`${url}#p-${await packLink({text: words, seed, choices: {}, spec})}`);
  await page.waitForSelector('html[data-app=studio][data-state=ready]', wait);
  await page.waitForFunction(() => document.querySelectorAll('.six canvas').length === 6 && document.querySelectorAll('.strip canvas').length === 6, null, wait);
  const moment = page.getByRole('slider', {name: 'Moment in the movement'});
  for (let i = 0; i < 2; i++) await moment.press('PageUp'); // two seconds in, the hand is up
  await moment.blur();
  await page.waitForTimeout(1500);
  const studio = await shoot(page);
  await page.setViewportSize({width: 1527, height: 756});
  await page.setContent(`<style>body { margin: 0; background: #c9d3d6; } img { position: absolute; display: block; border-radius: 10px; box-shadow: 0 3px 24px rgb(20 28 32 / .16); }</style>
    <img src="${studio}" style="left: 28px; top: 28px; width: 1120px"><img src="${first}" style="right: 28px; top: 28px; height: 700px; border-radius: 22px">`);
  await page.locator('img').evaluateAll(all => Promise.all(all.map(i => i.decode())));
  writeFileSync(args[0] ?? `${root}docs/preview.jpg`, await page.screenshot({type: 'jpeg', quality: 86}));
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
