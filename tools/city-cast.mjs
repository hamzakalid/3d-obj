// Bakes the passers-by of the city (src/city/people/cast.js) into public/city/people/cast.pak, in a browser, from the running development page of the game.
//   node tools/city-cast.mjs URL FOLDER               bakes whoever has no file in FOLDER yet, and then packs them all
//   node tools/city-cast.mjs URL FOLDER number ...    bakes only the named ones, again if need be, and packs nothing: so several can work side by side
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {CAST} from '../src/city/people/cast.js';

const [url, folder, ...named] = process.argv.slice(2), {chromium} = createRequire(import.meta.url)('playwright'), at = i => `${folder}/${i}.pak`, out = new URL('../public/city/people/cast.pak', import.meta.url);
mkdirSync(folder, {recursive: true});
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(`${url}/city.html?parts=none`);

/** One member of the cast as a .pak of its own, in base64. */
const bake = i => page.evaluate(async i => {
  const [{bakeFigure}, {CAST, castSpec}, {writePack}, {safeName}, {Library}, {PersonReader}] = await Promise.all(['city/people/bake', 'city/people/cast', 'city/people/pack', 'export/names', 'engine/library', 'app/reader'].map(p => import(`/src/${p}.js`)));
  const library = globalThis.library ??= new Library(new URL('data/', document.baseURI).href), [wear, hair, anim] = await Promise.all(['wear', 'hair', 'anim'].map(c => library.index(c)));
  const member = CAST[i], {spec, tints, partOf, parts} = castSpec(member, new PersonReader({wear, hair, anim}, ['soft']).fresh(member.t, member.s, null).spec, wear);
  const figure = await bakeFigure(library, spec, {partOf: partOf(new Map([...parts].map(([name, part]) => [safeName(name), part]))), name: member.t.split(',').slice(0, 2).join(',')});
  Object.assign(figure, {tints, walk: member.walk ?? 'walk', sport: Boolean(member.sport)});
  const bytes = await writePack([figure], {credits: figure.credits}, 1); let text = '';
  for (let k = 0; k < bytes.length; k += 32768) text += String.fromCharCode(...bytes.subarray(k, k + 32768));
  return {pack: btoa(text), about: `${figure.triangles.join('/')} triangles, ${spec.wear.map(w => w.id).join(' ')} | ${spec.hair.map(h => h.id).join(' ')}`};
}, i);
for (const i of named.length ? named.map(Number) : [...CAST.keys()].filter(i => !existsSync(at(i)))) { const {pack, about} = await bake(i); writeFileSync(at(i), Buffer.from(pack, 'base64')); console.log(i, about); }

if (named.length) { await browser.close(); process.exit(); }
const packed = await page.evaluate(async list => {
  const {readPack, writePack} = await import('/src/city/people/pack.js'), all = await Promise.all(list.map(t => readPack(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer)));
  const bytes = await writePack(all.flatMap(p => p.figures), {of: 'passers-by', credits: [...new Set(all.flatMap(p => p.meta.credits))].sort()}); let text = '';
  for (let k = 0; k < bytes.length; k += 32768) text += String.fromCharCode(...bytes.subarray(k, k + 32768));
  return btoa(text);
}, [...CAST.keys()].map(i => readFileSync(at(i)).toString('base64')));
writeFileSync(out, Buffer.from(packed, 'base64'));
console.log('cast.pak', packed.length * 3 >> 2, 'bytes');
await browser.close();
