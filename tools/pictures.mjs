// What tools/thumbs.mjs and tools/lineup.mjs share: the page that draws pictures, and marks that tell what a picture was made from.
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
export const root = fileURLToPath(new URL('..', import.meta.url)), data = `${root}public/data`;
const VERSION = 1; // count up after changing how dev/pictures.js draws

export const read = path => JSON.parse(readFileSync(path, 'utf8'));
export function write(file, content) {
  writeFileSync(`${file}.new`, content);
  renameSync(`${file}.new`, file);
}

const known = new Map();
const hashOf = path => known.get(path) ?? known.set(path, existsSync(path) ? createHash('md5').update(readFileSync(path)).digest('hex') : '').get(path);
/** Tells whether a picture still shows what it should: the data and the description it was made from. */
export function markOf(shot) {
  const {spec, clip, alone, light, props} = shot, packs = [...spec.wear.map(i => `wear/${i.id}`), ...spec.hair.map(i => `hair/${i.id}`)];
  if (clip) packs.push(`anim/${clip}`);
  if (!alone) packs.push('body');
  const files = packs.map(f => `${data}/${f}.pak`), engine = [...props?.length ? ['prop-shapes'] : [], ...light ? ['lights', 'set'] : []].map(f => `${root}src/engine/${f}.js`);
  return createHash('md5').update(JSON.stringify([VERSION, shot, [...files, ...engine].map(hashOf)])).digest('hex').slice(0, 8);
}

/** Opens dev/bench.html with dev/pictures.js. call(name, ...) runs one of its functions; `failed` tells of page errors. */
export async function openPictures() {
  const server = await createServer({root, logLevel: 'silent', server: {port: 0, hmr: false, watch: null}});
  await server.listen();
  const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport: {width: 320, height: 400}});
  const it = {
    failed: false,
    call: (name, ...args) => page.evaluate(([n, a]) => window.pictures[n](...a), [name, args]),
    async close() { await browser.close(); await server.close(); }
  };
  const wrong = (kind, text) => { it.failed = true; console.error(`${kind}:`, text); };
  page.on('pageerror', e => wrong('page error', e.message));
  page.on('console', m => { if (m.type() === 'error') wrong('console', m.text()); });
  try {
    await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html?transparent`);
    await page.waitForFunction(() => document.title === 'ready', null, {timeout: 120000});
    await page.evaluate(async () => { window.pictures = await import('/dev/pictures.js'); });
  } catch (error) {
    await it.close();
    throw error;
  }
  return it;
}
