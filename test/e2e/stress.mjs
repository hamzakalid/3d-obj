// Builds many random people one after the other in the bench page and watches for page errors,
// broken numbers, builds that overtake each other, memory that is never given back, and time.
//   node test/e2e/stress.mjs [--people 60] [--seed 1] [--size 240x480] [--verbose]
// Half of them come from random words, half from random and extreme specs, as a hostile link could hold.
// Exits 1 when anything is wrong; the same seed always makes the same people.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {checkSpec} from '../../src/app/character.js';
import {dressed} from '../../src/app/wardrobe.js';
import {mulberry32} from '../../src/engine/body.js';
import {STRAND_STYLES} from '../../src/engine/strand-styles.js';
import {parsePak} from '../../src/lib/pak.js';
import {understand} from '../../src/parse/index.js';
import {Reader} from '../../src/parse/reader.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const people = Number(flag('people', 60)), verbose = args.includes('--verbose');
const [width, height] = flag('size', '240x480').split('x').map(Number);

// --- random people ---------------------------------------------------------------
const random = mulberry32(Number(flag('seed', 1)));
const int = n => Math.floor(random() * n), pick = list => list[int(list.length)], some = (n, make) => Array.from({length: int(n + 1)}, make);
const data = path => readFileSync(new URL(`../../public/data/${path}`, import.meta.url));
const [wear, hair, anim] = ['wear', 'hair', 'anim'].map(folder => JSON.parse(data(`${folder}/index.json`)));
const {expressions} = (await parsePak(new Uint8Array(data('body.pak')).buffer)).meta;
const check = raw => {
  const spec = checkSpec(raw, {wear, hair, anim, expressions, strandStyles: STRAND_STYLES});
  spec.wear = dressed(spec.wear, wear, spec.gender);
  return spec;
};

const words = [...Reader.base.words.keys(), ...[...wear, ...hair, ...anim].flatMap(i => i.keywords), '150 cm', '45 kg', '160 kg', '#7a3b12', 'and', 'with', 'not', 'very'];
function fromWords() {
  const text = [pick(words), ...some(6, () => pick(words))].join(' ');
  return {text, spec: check(understand(text, {wear, hair, anim}, {seed: int(2 ** 32)}).spec)};
}

const color = () => `#${int(2 ** 24).toString(16).padStart(6, '0')}`;
/** Often one of the ends, or beyond them; checkSpec brings it back. */
const amount = (lo, hi) => random() < .5 ? pick([lo, hi, lo - 9, hi + 9]) : lo + random() * (hi - lo);
const maybe = make => random() < .6 ? make() : undefined;
function fromNumbers() {
  const groups = ['middle_eastern', 'asian', 'white', 'black', 'martian'];
  return {text: 'random numbers', spec: check({
    seed: int(2 ** 32), gender: amount(0, 1), age: maybe(() => amount(18, 90)), heightCm: maybe(() => amount(140, 210)), weight: maybe(() => amount(-2.5, 3)),
    muscle: maybe(() => amount(0, 1.6)), features: maybe(() => amount(0, 2.2)), uneven: maybe(() => amount(0, 1)), variety: maybe(() => amount(0, 1.5)),
    ancestry: Object.fromEntries(some(3, () => [pick(groups), pick([0, 0, 1, random()])])),
    expression: Object.fromEntries(some(3, () => [pick(expressions), amount(0, 1.2)])),
    skin: {
      color: maybe(color), freckles: maybe(() => amount(0, 1.5)), blush: maybe(() => amount(0, 1.5)), wrinkles: maybe(() => pick([null, amount(0, 1)])),
      lips: maybe(color), shadow: maybe(color), stubble: maybe(() => ({amount: amount(0, 1), color: maybe(color)})), scalp: maybe(() => ({amount: amount(0, 1), color: maybe(color)}))
    },
    eyes: {color: maybe(() => pick([color(), 'brown', 'hazel', 'amber', 'green', 'blue', 'grey']))},
    hair: some(6, () => ({id: pick(hair).id, color: maybe(color)})),
    wear: some(7, () => { const {id, regions} = pick(wear); return {id, colors: Object.fromEntries(regions.map(r => [r.name, maybe(color)]))}; }),
    strands: maybe(() => ({style: pick(STRAND_STYLES).id, color: color()})), animation: pick(anim).id
  })};
}

// --- in the page -----------------------------------------------------------------
/** Everything about the person on the stage that can be wrong, as text. */
function inspect(spec, clip) {
  const {bench: {human, THREE}} = window, wrong = [], point = new THREE.Vector3();
  const broken = array => { let n = 0; for (const v of array) if (!Number.isFinite(v)) n++; return n; };
  const {position, index} = human.body.geometry.attributes;
  let tall = 0;
  for (let i = 0; i < position.count; i++) tall = Math.max(tall, position.getY(i));
  if (spec.heightCm && Math.abs(tall * 100 - spec.heightCm) > 4) wrong.push(`${(tall * 100).toFixed(0)} cm tall instead of ${spec.heightCm.toFixed(0)}`);
  if (index?.count === 0) wrong.push('no body');
  const worn = human.group.children.filter(m => m.userData.wear).map(m => m.name).sort().join(), asked = spec.wear.map(w => w.id).sort().join();
  if (worn !== asked) wrong.push(`wears ${worn} instead of ${asked}`);
  human.group.updateMatrixWorld(true);
  for (const mesh of human.group.children) {
    if (!mesh.isMesh) continue;
    const {attributes, morphAttributes} = mesh.geometry;
    for (const [name, a] of [...Object.entries(attributes), ...Object.values(morphAttributes).flat().map((a, i) => [`morph ${i}`, a])]) {
      const n = broken(a.array);
      if (n) wrong.push(`${n} broken numbers in ${mesh.name} ${name}`);
    }
    for (const bone of mesh.skeleton?.bones ?? []) if (broken(bone.matrixWorld.elements)) { wrong.push(`broken bone ${bone.name}`); break; }
    let far = 0;
    for (let i = 0; i < attributes.position.count; i += 41) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      if (!(point.length() < 4)) far++;
    }
    if (far) wrong.push(`${far} points of ${mesh.name} fly away in ${clip}`);
    for (const m of [mesh.material].flat()) {
      if (!m) { wrong.push(`${mesh.name} has no material`); continue; }
      if (broken([m.roughness, m.metalness, m.opacity, ...m.color.toArray()])) wrong.push(`broken material on ${mesh.name}`);
      if (m.map && !(m.map.image?.width > 0)) wrong.push(`empty picture on ${mesh.name}`);
    }
  }
  return wrong;
}

/** What the graphics card and the page hold at the moment. */
function held() {
  const {bench: {stage, library}} = window, {geometries, textures, attributes, total} = stage.renderer.info.memory;
  window.gc?.();
  return Promise.all([...library.cache.values()].map(job => job.catch(() => null))).then(all => {
    const seen = new Set(); // bytes of the files kept: whole packs, unpacked pictures
    let bytes = 0;
    const add = (key, size) => { if (key && !seen.has(key)) { seen.add(key); bytes += size; } };
    for (const v of all) {
      if (v instanceof ImageBitmap) add(v, v.width * v.height * 4);
      for (const a of Object.values(v?.arrays ?? v ?? {})) if (ArrayBuffer.isView(a)) add(a.buffer, a.buffer.byteLength);
    }
    return {geometries, textures, attributes, gpu: total / 1e6, heap: performance.memory.usedJSHeapSize / 1e6, files: bytes / 1e6};
  });
}

// --- the run ---------------------------------------------------------------------
const server = await createServer({root: fileURLToPath(new URL('../..', import.meta.url)), logLevel: 'silent', server: {port: 0}});
await server.listen();
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc']});
const problems = [], times = [];
const system = await browser.newBrowserCDPSession();
/** Megabytes the page's own process takes up, or 0 where that cannot be read. */
async function pageSize() {
  const {processInfo} = await system.send('SystemInfo.getProcessInfo');
  return Math.max(0, ...processInfo.filter(p => p.type === 'renderer').map(p => {
    try { return Number(readFileSync(`/proc/${p.id}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) / 1e3; } catch { return 0; }
  }));
}
const report = (who, what) => { problems.push(`${who}: ${what}`); console.log(`WRONG  ${who}: ${what}`); };
let now = 'loading';
try {
  const page = await browser.newPage({viewport: {width, height}});
  page.on('pageerror', e => report(now, `page error: ${e.message}`));
  page.on('console', m => { // the driver grumbles when the bench copies its picture
    if (['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall due to ReadPixels')) report(now, `${m.type()}: ${m.text().slice(0, 300)}`);
  });
  await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
  await page.evaluate(`window.inspect = ${inspect}; window.held = ${held};`);
  const show = async (spec, clip = spec.animation) => {
    const {ms, wrong} = await page.evaluate(async ([spec, clip]) => {
      const t = performance.now();
      if (!await window.bench.human.build(spec)) return {ms: 0, wrong: ['the build said it was overtaken']};
      const ms = performance.now() - t;
      await window.bench.show(spec, {clip, time: .4, settle: .2});
      return {ms, wrong: window.inspect(spec, clip)};
    }, [spec, clip]);
    for (const w of wrong) report(now, w);
    return ms;
  };

  // The same person at the start, now and then, and at the end: what they need must not grow.
  const usual = check({seed: 5, gender: 0, age: 30, ancestry: {white: 1}, hair: [{id: 'curls', color: '#553322'}], wear: [{id: wear[0].id}], animation: 'relaxed-stand'});
  const measure = async () => { now = 'the usual person'; await show(usual); return {...await page.evaluate(() => window.held()), page: await pageSize()}; };
  await measure();
  const first = await measure();
  const say = (label, m) => console.log(`${label.padEnd(12)} ${m.geometries} geometries, ${m.attributes} buffers, ${m.textures} textures, ${m.gpu.toFixed(0)} MB drawn from; ` +
    `script ${m.heap.toFixed(0)} MB, files kept ${m.files.toFixed(0)} MB, whole page ${m.page.toFixed(0)} MB`);
  say('at first', first);

  for (let i = 1; i <= people; i++) {
    const {text, spec} = i % 2 ? fromWords() : fromNumbers();
    now = `person ${i} (${text})`;
    const problemsBefore = problems.length;
    times.push(await show(spec));
    if (i % 5 === 0) { // three at once: only the last may win
      const three = [fromNumbers().spec, fromWords().spec, fromWords().spec];
      const wrong = await page.evaluate(async specs => {
        const {human} = window.bench, done = await Promise.all(specs.map(s => human.build(s)));
        return [...(done.join() === 'false,false,true' ? [] : [`three builds at once ended ${done}`]), ...window.inspect(specs[2], 'three at once')];
      }, three);
      for (const w of wrong) report(now, w);
      spec.wear = three[2].wear;
    }
    if (i % 5 === 1) { // new colours for the same person, as when a colour is dragged
      const counts = await page.evaluate(async spec => {
        const {bench} = window, out = [], shade = () => `#${Math.floor(Math.random() * 2 ** 24).toString(16).padStart(6, '0')}`;
        for (let k = 0; k < 4; k++) {
          await bench.human.build({...spec, skin: {...spec.skin, color: shade()}, hair: spec.hair.map(h => ({...h, color: shade()}))});
          bench.stage.render();
          const {geometries, attributes, textures} = bench.stage.renderer.info.memory;
          out.push({geometries, buffers: attributes, textures});
        }
        return out;
      }, spec);
      for (const key of ['geometries', 'buffers', 'textures']) if (counts[3][key] > counts[1][key]) report(now, `new colours leave ${key} behind: ${counts.map(c => c[key]).join(', ')}`);
    }
    if (verbose || problems.length > problemsBefore) console.log(`       ${now}\n       ${JSON.stringify(spec)}`);
    if (i % 10 === 0 && i < people) say(`after ${i}`, await measure());
  }
  const last = await measure();
  say('at the end', last);
  now = 'memory';
  for (const key of ['geometries', 'attributes']) if (last[key] > first[key]) report(now, `the same person needs ${last[key]} ${key} instead of ${first[key]}`);
  // A few textures are shared by everybody and stay once somebody has needed them.
  if (last.textures > first.textures + 3) report(now, `the same person needs ${last.textures} textures instead of ${first.textures}`);
  if (last.gpu > first.gpu * 1.1) report(now, `the same person needs ${last.gpu.toFixed(0)} MB of graphics memory instead of ${first.gpu.toFixed(0)}`);
} catch (error) {
  report(now, error.message.split('\n').slice(0, 4).join(' '));
} finally {
  await browser.close();
  await server.close();
}
times.sort((a, b) => a - b);
console.log(`${times.length} people: a build takes ${times[times.length >> 1]?.toFixed(0)} ms, the slowest ${times.at(-1)?.toFixed(0)} ms. ${problems.length} problems.`);
process.exit(problems.length ? 1 : 0);
