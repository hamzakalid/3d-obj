// Sheets of large pictures for judging every item by eye, one row for each.
//   node tools/sheets.mjs wear|hair|anim|props out-folder [--only id,id] [--slot top,outer] [--rows 4] [--size 240x360] [--seconds 600] [--part 1/3]
// Writes <out-folder>/<first id>.jpg and prints which items are on it. Run again, it goes on where it stopped;
// delete a sheet, or name items with --only, to draw them anew.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), [kind, out] = args, root = fileURLToPath(new URL('..', import.meta.url));
const flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const [width, height] = flag('size', '240x360').split('x').map(Number), rows = Number(flag('rows', 4)), end = Date.now() + 1000 * Number(flag('seconds', 3600));
const read = name => JSON.parse(readFileSync(`${root}public/data/${name}/index.json`, 'utf8'));
const wear = read('wear'), hair = read('hair'), anim = read('anim');
const has = (list, id) => list.some(i => i.id === id), pick = (list, ...ids) => ids.find(id => has(list, id));

const person = (gender, more = {}) => ({
  seed: 11, gender, age: 32, heightCm: gender > .5 ? 178 : 166, weight: 0, muscle: .2, ancestry: {white: .5, asian: .25, black: .25},
  features: .8, uneven: .1, skin: {color: '#b98263'}, eyes: {color: 'brown'}, expression: {gentle: .7}, hair: short(gender), wear: [], ...more
});
const short = (gender, tied) => [{id: pick(hair, gender > .5 ? 'short-side-part' : tied ? 'bun' : 'bob'), color: '#2a1d16'}, {id: 'brows-natural', color: '#2a1d16'}];
const long = [{id: pick(hair, 'long', 'long-straight'), color: '#8a5a33'}, short(0)[1]];
const BODIES = {
  usual: g => person(g), heavy: g => person(g, {weight: 2.4, heightCm: 168, skin: {color: '#6b4430'}}),
  tall: g => person(g, {weight: -1.5, heightCm: 196, skin: {color: '#e3bda0'}}), strong: g => person(g, {muscle: 1.4, weight: .8, heightCm: 184})
};
const TOP = {id: 'tshirt'}, JEANS = {id: 'jeans'}, SHOES = {id: 'sneakers_white'};
/** What is worn with an item so that nobody stands there half dressed. */
const outfit = ({id, slot}) => ({
  top: [JEANS, SHOES], under: [], bottom: [TOP, SHOES], outer: [TOP, JEANS, SHOES], shoes: [TOP, JEANS], socks: [TOP, {id: 'shorts'}], dress: [{id: 'shoes_flat'}],
  suit: [{id: 'shoes_black'}], full: []
}[slot] ?? [TOP, JEANS, SHOES]).concat({id}, id === 'vest' || id === 'long_sleeves' ? [JEANS, SHOES] : [], slot === 'under' && !['vest', 'long_sleeves'].includes(id) ? [TOP] : []);
const [stand, walk, sit] = [['idle-female', 'idle-male'], ['walk-female', 'walk-male'], ['sit-female', 'sit-male']].map(pair => g => pair[g > .5 ? 1 : 0]);

const CLOSE = {top: [1.25, 1], outer: [1.2, 1.1], shoes: [.12, .5], socks: [.2, .6], head: [1.72, .6], face: [1.66, .4], scarf: [1.5, .8], neck: [1.4, .7], hands: [.8, .8], bottom: [.6, 1.2]};
function wearViews(item) {
  const main = item.gender === 'male' ? 1 : item.gender === 'female' ? 0 : Number(item.slot !== 'dress' && /_men|suit/.test(item.id)), other = item.gender === 'any' ? 1 - main : main;
  const w = outfit(item), close = CLOSE[item.slot], scale = g => (g > .5 ? 178 : 166) / 172;
  const near = (g, yaw, clip = stand(g), time = .6) => ({clip, time, yaw, look: [0, close[0] * scale(g), 0], span: close[1]});
  const on = (body, g, view, more = {}) => ({spec: {...BODIES[body](g), wear: w, ...more}, view});
  const clear = item.slot === 'face' ? {hair: short(main, true)} : {}; // or a bob hides the sides of glasses
  if (['head', 'face', 'scarf', 'neck'].includes(item.slot)) return [
    ['front', on('usual', main, near(main, 0), clear)], ['side', on('usual', main, near(main, 80), clear)], ['back', on('usual', main, near(main, 180), clear)],
    ['long hair', on('usual', other, near(other, 25), {hair: long})], ['heavy, big head', on('heavy', main, near(main, -30))], ['whole', on('tall', other, {clip: walk(other), time: .3, yaw: 25, look: [0, .98, 0], span: 2.25})]
  ];
  return [
    ['front', on('usual', main, {clip: stand(main), time: .6, yaw: 0})], ['back', on('usual', main, {clip: stand(main), time: .6, yaw: 180})],
    ['heavy', on('heavy', other, {clip: stand(other), time: .6, yaw: 35})], ['tall, thin, walking', on('tall', main, {clip: walk(main), time: .3, yaw: 70, look: [0, .98, 0], span: 2.2})],
    ['sitting', on('usual', other, {clip: sit(other), time: 1, yaw: 40, look: [0, .7, 0], span: 1.6})],
    ['strong, close', on('strong', main, close ? near(main, 20) : {clip: stand(main), time: .6, yaw: 20, look: [0, 1.25, 0], span: 1.1})]
  ];
}

/** Faces are looked at from between the eyes, so much lower and so far back, to show: brows, lashes, or the whole beard. */
const FACE = {brows: {eyes: [-.015, -.02], span: .24}, lashes: {eyes: [0, -.01], span: .15}, beard: {eyes: [-.085, -.03], span: .36}, moustache: {eyes: [-.055, -.02], span: .24}};
function hairViews(item) {
  const g = item.gender === 'male' || ['beard', 'moustache'].includes(item.kind) ? 1 : item.gender === 'female' ? 0 : Number(item.length === 'short' || item.length === 'buzz'), face = FACE[item.kind], w = [TOP, JEANS, SHOES];
  const on = (body, tint, view, who = g, more = {}) => ({spec: {...BODIES[body](who), wear: w, hair: [...item.kind === 'hair' ? [] : short(who, true).filter(h => hair.find(i => i.id === h.id).kind !== item.kind),
    ...item.kind === 'hair' ? [short(who)[1]] : [], {id: item.id, color: tint}].map(h => ({...h, color: item.kind === 'lashes' && h.id === item.id ? '#17110f' : h.id === item.id || item.kind === 'hair' ? tint : h.color})), ...more},
    view: {clip: stand(who), time: .6, look: 'head', span: item.length === 'long' ? .85 : .55, ...face, ...view}});
  return [
    ['front', on('usual', '#2a1a12', {yaw: 0})], ['side', on('usual', '#2a1a12', {yaw: 85})], [face ? 'three quarters' : 'back', on('usual', '#2a1a12', {yaw: face ? 40 : 180})],
    [item.kind === 'lashes' ? 'light skin' : 'light', on('tall', '#d9b77e', {yaw: 35})], [item.kind === 'lashes' ? 'dark skin, heavy' : 'grey, heavy', on('heavy', '#a9a7a3', {yaw: -35})],
    item.kind === 'lashes' ? ['eyes shut', on('usual', '#2a1a12', {yaw: 10}, g, {expression: {blink: 1}})] : item.kind === 'brows' ? ['other sex', on('usual', '#5b3218', {yaw: 10}, 1 - g)]
      : face ? ['chin up, red', on('usual', '#7a2f1c', {yaw: 10, clip: 'thinking', time: 1.2})] : ['running', on('strong', '#7a2f1c', {clip: 'run', time: .3, settle: .7, yaw: 120, span: .95})]
  ];
}

const FRAMES = 8;
function animViews(item) {
  const g = item.gender === 'male' ? 1 : item.gender === 'female' ? 0 : Number(item.id.length % 2), w = [TOP, JEANS, SHOES], view = {yaw: 30, span: 2.35, look: [0, 1, 0], ...item.keywords.includes('lying down') && {yaw: 70, span: 2.9, look: [0, .5, .1]}};
  return [...Array.from({length: FRAMES}, (_, i) => [`${(item.seconds * i / FRAMES).toFixed(1)} s`, {spec: {...BODIES.usual(g), wear: w}, view: {...view, clip: item.id, time: item.seconds * i / FRAMES}}]),
    ['heavy', {spec: {...BODIES.heavy(1 - g), wear: w}, view: {...view, yaw: -10 - view.yaw, clip: item.id, time: item.seconds * .4}}],
    ['long robe', {spec: {...BODIES.tall(0), wear: [{id: pick(wear, 'abaya', 'gown')}, {id: 'shoes_flat'}]}, view: {...view, span: view.span + .15, clip: item.id, time: item.seconds * .6 - .6, settle: .6}}]];
}

function propViews(item) {
  const g = item.gender === 'male' ? 1 : 0, w = [TOP, JEANS, SHOES], touched = item.props.find(p => p.hand), at = touched?.hand ?? item.props.find(p => p.at !== 'floor')?.at ?? 'floor';
  const hand = at === 'floor' ? null : at === 'hand_l' ? 'left_hand_middle_1' : 'right_hand_middle_1', near = {look: hand ?? [0, .7, 0], span: hand ? .7 : 1.7};
  const round = yaw => touched ? 180 + (at === 'hand_l' ? -yaw : yaw) : yaw; // a door or a button is seen from the person's side
  const thrown = item.props.find(p => p.flies), pace = thrown ? 1.6 * thrown.to : 1; // what is thrown is seen while it is in the hand
  const shot = (body, who, part, view) => ({spec: {...BODIES[body](who), wear: w}, view: {clip: item.id, time: item.seconds * part * pace, ...view}});
  return [['whole, front', shot('usual', g, .35, {yaw: 10, span: 2.35, look: [0, 1, 0]})], ['whole, side', shot('usual', g, .35, {yaw: 95, span: 2.35, look: [0, 1, 0]})],
    ['close', shot('usual', g, .35, {yaw: round(35), ...near})], ['close, other side', shot('usual', g, .6, {yaw: round(-60), ...near})], ['heavy, close', shot('heavy', 1 - g, .5, {yaw: round(20), ...near})], ['tall, whole', shot('tall', 1 - g, .75, {yaw: -35, span: 2.6, look: [0, 1.1, 0]})]];
}

const [part, parts] = flag('part', '1/1').split('/').map(Number), only = flag('only')?.split(','), slots = flag('slot')?.split(',');
const all = {wear, hair: hair, anim, props: anim.filter(i => i.props?.length)}[kind].filter(i => only ? only.includes(i.id) : !slots || slots.includes(i.slot ?? i.kind ?? i.category));
const items = all.filter((_, i) => only || i >= Math.floor(all.length * (part - 1) / parts) && i < Math.floor(all.length * part / parts));
const views = {wear: wearViews, hair: hairViews, anim: animViews, props: propViews}[kind];
mkdirSync(out, {recursive: true});
const pages = Array.from({length: Math.ceil(items.length / rows)}, (_, i) => items.slice(i * rows, (i + 1) * rows)).filter(p => only || !existsSync(`${out}/${p[0].id}.jpg`));

const server = await createServer({root, logLevel: 'silent', server: {port: 0}});
await server.listen();
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
let failed = false;
try {
  const page = await browser.newPage({viewport: {width, height}});
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
  page.on('console', m => { if (m.type() === 'error') { failed = true; console.error('console:', m.text()); } });
  await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
  const sheet = await browser.newPage();
  for (const items of pages) {
    if (Date.now() > end) { console.log('out of time, run again to go on'); break; }
    const lines = [];
    for (const item of items) {
      const shots = [];
      for (const [label, {spec, view}] of views(item)) {
        try {
          shots.push([label, await page.evaluate(async ([s, {eyes, ...v}]) => {
            const picture = await window.bench.show(s, v);
            if (!eyes) return picture;
            const [a, b] = ['left_eye', 'right_eye'].map(name => window.bench.human.rig.byName.get(name).matrixWorld.elements);
            return window.bench.view({...v, look: [(a[12] + b[12]) / 2, (a[13] + b[13]) / 2 + eyes[0], (a[14] + b[14]) / 2 + eyes[1]]});
          }, [spec, view])]);
        } catch (error) {
          failed = true;
          console.error(`${item.id}, ${label}:`, error.message.split('\n')[0]);
        }
      }
      lines.push(`<h2>${item.id} · ${item.name}${item.props?.length ? ` · ${[...new Set(item.props.map(p => p.type))].join(', ')}` : ''}</h2><div>${shots.map(([label, src]) =>
        `<figure style="width:${width}px"><img src="${src}" style="width:${width}px;height:${height}px"><figcaption>${label}</figcaption></figure>`).join('')}</div>`);
    }
    const count = views(items[0]).length;
    await sheet.setViewportSize({width: width * count, height: 100});
    await sheet.setContent(`<style>*{margin:0;box-sizing:border-box}body{font:14px sans-serif;background:#fff}h2{font-size:16px;padding:3px 6px;background:#222;color:#fff}div{display:flex}img{display:block}figure{position:relative}figcaption{position:absolute;left:0;top:0;background:#fffc;padding:1px 5px}</style>${lines.join('')}`);
    writeFileSync(`${out}/${items[0].id}.jpg`, await sheet.screenshot({fullPage: true, type: 'jpeg', quality: 86}));
    console.log(`${items[0].id}.jpg: ${items.map(i => i.id).join(', ')}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
