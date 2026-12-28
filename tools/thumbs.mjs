// Draws the small pictures the app shows for clothes, hair and movements.
//   node tools/thumbs.mjs [wear hair anim] [--all] [--only id,id] [--seconds 600]
// Only draws what is missing or was made from older data, unless told --all. They go onto the sheets
// public/data/thumbs/<folder>-<n>.webp; thumbs/index.json says where: {folder: {id: [place, mark]}},
// the mark telling which data a picture was made from. Exits 1 on page errors.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {PER_SHEET, placeOf, SHEET} from '../src/app/thumbs.js';
import {dressed} from '../src/app/wardrobe.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const FOLDERS = ['wear', 'hair', 'anim'], BATCH = 24; // pictures to draw between two savings
const args = process.argv.slice(2), root = fileURLToPath(new URL('..', import.meta.url)), data = `${root}public/data`, thumbs = `${data}/thumbs`;
const flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const only = flag('only')?.split(','), end = Date.now() + 1000 * Number(flag('seconds', 3600));
const chosen = FOLDERS.filter(f => args.includes(f)), folders = chosen.length ? chosen : FOLDERS;
const list = folder => existsSync(`${data}/${folder}`) ? readdirSync(`${data}/${folder}`).filter(f => /^_.*\.json$/.test(f))
  .flatMap(f => JSON.parse(readFileSync(`${data}/${folder}/${f}`, 'utf8'))).filter(i => existsSync(`${data}/${folder}/${i.id}.pak`)) : [];
const mark = (folder, id) => createHash('md5').update(readFileSync(`${data}/${folder}/${id}.pak`)).digest('hex').slice(0, 8);
const sheet = (folder, n) => `${thumbs}/${folder}-${n}.webp`;
const readIndex = () => existsSync(`${thumbs}/index.json`) ? JSON.parse(readFileSync(`${thumbs}/index.json`, 'utf8')) : {};

const catalogue = Object.fromEntries(FOLDERS.map(f => [f, list(f)])), old = readIndex();
const jobs = folders.flatMap(folder => catalogue[folder].filter(i => i.kind !== 'lashes')
  .filter(({id}) => only ? only.includes(id) : args.includes('--all') || old[folder]?.[id]?.[1] !== mark(folder, id))
  .map(item => ({folder, item})));

const outfit = ['top', 'bottom', 'shoes'].map(slot => catalogue.wear.filter(i => i.slot === slot)
  .sort((a, b) => (b.style?.[0] === 'casual') - (a.style?.[0] === 'casual') || (a.layer ?? 0) - (b.layer ?? 0))[0]).filter(Boolean).map(i => ({id: i.id}));

const pose = {wear: outfit, clip: ['relaxed-stand', 'idle-female', 'idle-male'].find(id => catalogue.anim.some(c => c.id === id))};

/** Plain grey underwear for the mannequin, where the item itself leaves it bare. */
const beneath = (folder, {id}) => folder === 'anim' ? [] : dressed(folder === 'wear' ? [{id}] : [], catalogue.wear, 0).filter(w => w.id !== id)
  .map(w => ({id: w.id, colors: Object.fromEntries((catalogue.wear.find(i => i.id === w.id).regions ?? []).map(r => [r.name, '#8b9595']))}));

let failed = false;
if (jobs.length) {
  const server = await createServer({root, logLevel: 'silent', server: {port: 0}});
  await server.listen();
  const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport: {width: 480, height: 600}});
    page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
    await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html?transparent`);
    await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
    await page.evaluate(prepare);
    let done = 0, drawn = [];
    for (const {folder, item} of jobs) {
      if (Date.now() > end) break;
      try {
        const made = mark(folder, item.id), picture = await page.evaluate(([f, i, o]) => window.thumb(f, i, o), [folder, item, {...pose, beneath: beneath(folder, item)}]);
        drawn.push({folder, id: item.id, made, picture});
        done++;
      } catch (error) {
        failed = true;
        console.error(`${folder}/${item.id}:`, error.message.split('\n')[0]);
      }
      if (drawn.length === BATCH) await save(page, drawn.splice(0));
    }
    await save(page, drawn);
    console.log(`${done} of ${jobs.length} pictures drawn`);
  } finally {
    await browser.close();
    await server.close();
  }
}

/** Puts pictures on their sheets. Reads everything again first: somebody else may have drawn some meanwhile. */
async function save(page, drawn) {
  mkdirSync(thumbs, {recursive: true});
  await locked(async () => {
    const index = readIndex(), changes = new Map();
    for (const {folder, id, made, picture} of drawn) {
      const places = index[folder] ??= {}, taken = new Set(Object.values(places).map(([n]) => n));
      let n = places[id]?.[0];
      if (n === undefined) for (n = 0; taken.has(n);) n++;
      places[id] = [n, made];
      const key = sheet(folder, placeOf(n).sheet);
      changes.set(key, [...changes.get(key) ?? [], {picture, ...placeOf(n)}]);
    }
    for (const [file, pictures] of changes) {
      const before = existsSync(file) ? `data:image/webp;base64,${readFileSync(file, 'base64')}` : null;
      write(file, Buffer.from(await page.evaluate(([b, p, s]) => window.compose(b, p, s), [before, pictures, SHEET]), 'base64'));
    }
    writeIndex(index);
  });
}

function write(file, content) {
  writeFileSync(`${file}.new`, content);
  renameSync(`${file}.new`, file);
}

/** Leaves out what is gone from the catalogue; its place on the sheet is free for the next. */
function writeIndex(index) {
  const lines = FOLDERS.map(folder => {
    const ids = new Set(list(folder).map(i => i.id));
    return `${JSON.stringify(folder)}: ${JSON.stringify(Object.fromEntries(Object.entries(index[folder] ?? {}).filter(([id]) => ids.has(id)).sort(([a], [b]) => a < b ? -1 : 1)))}`;
  });
  write(`${thumbs}/index.json`, `{${lines.join(',\n')}}\n`);
}

/** One at a time, also between several runs of this script. */
async function locked(job) {
  const lock = `${thumbs}/.lock`;
  for (;;) {
    try { mkdirSync(lock); break; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 60000) rmdirSync(lock); } catch { /* just let go */ }
      await new Promise(next => setTimeout(next, 200));
    }
  }
  try { return await job(); } finally { rmdirSync(lock); }
}

await locked(async () => {
  const index = readIndex();
  writeIndex(index);
  const used = new Set(FOLDERS.flatMap(f => Object.values(index[f] ?? {}).map(([n]) => `${f}-${placeOf(n).sheet}.webp`)));
  for (const file of readdirSync(thumbs)) if (/^\w+-\d+\.webp$/.test(file) && !used.has(file)) rmSync(`${thumbs}/${file}`);
});
console.log(Object.entries(readIndex()).map(([f, places]) => `${f} ${Object.keys(places).length}`).join(', '));
process.exit(failed ? 1 : 0);

/** Runs in the page. */
function prepare() {
  const {THREE, stage, human, library} = window.bench, {camera, controls} = stage;
  stage.floor.visible = stage.contact.mesh.visible = false;
  stage.scene.background = null;
  stage.key.castShadow = true;
  const dummy = new THREE.MeshStandardMaterial({color: '#aeb6b6', roughness: .75});
  const small = document.createElement('canvas'), g = small.getContext('2d');
  Object.assign(small, {width: 160, height: 200});
  const box = meshes => {
    const all = new THREE.Box3();
    for (const mesh of meshes) { mesh.computeBoundingBox(); all.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld)); }
    return all;
  };
  const frame = (bounds, yaw, tilt, margin) => {
    const size = bounds.getSize(new THREE.Vector3()), middle = bounds.getCenter(new THREE.Vector3());
    const wide = Math.abs(Math.cos(yaw)) * size.x + Math.abs(Math.sin(yaw)) * size.z, high = Math.max(size.y, wide * 1.25) * margin;
    const d = high / 2 / Math.tan(camera.fov * Math.PI / 360) + size.z / 2;
    controls.enableDamping = false;
    controls.minDistance = .1;
    controls.target.copy(middle);
    camera.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(d).add(middle);
  };
  const around = (bone, w, h, up = 0) => {
    const at = human.rig.byName.get(bone).getWorldPosition(new THREE.Vector3());
    at.y += up;
    return new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(w, h, w));
  };

  const image = async url => createImageBitmap(await (await fetch(url)).blob());

  /** Draws pictures into a sheet, on top of what it held `before`. */
  window.compose = async (before, pictures, {across, down, width, height, step}) => {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
    Object.assign(canvas, {width: across * width, height: down * step});
    if (before) c.drawImage(await image(before), 0, 0);
    for (const {picture, x, y} of pictures) {
      c.clearRect(x, y, width, step);
      c.drawImage(await image(picture), x, y);
    }
    return canvas.toDataURL('image/webp', .84).split(',')[1];
  };

  window.thumb = async (folder, item, usual) => {
    const spec = {seed: 3, variety: 0, gender: item.gender === 'male' ? 1 : item.gender === 'female' ? 0 : .5, age: 25, weight: 0, features: 0, uneven: 0,
      ancestry: {}, skin: {color: '#b0a69c'}, eyes: {color: 'brown'}, expression: {}, wear: [], hair: []};
    spec.wear = [...usual.beneath, ...(folder === 'wear' ? [{id: item.id}] : [])];
    if (folder === 'hair') spec.hair = [{id: item.id, color: '#3b2a20'}];
    if (folder === 'anim') spec.wear = usual.wear;
    else spec.props = false;
    await human.build(spec);
    human.body.material = [].concat(human.body.material).map(() => dummy);
    const pose = folder === 'anim' ? item.id : usual.clip;
    human.player.tracks = [];
    if (pose && folder !== 'hair') {
      const clip = await library.clip(pose);
      human.player.play(clip);
      human.player.current.time = folder === 'anim' ? clip.duration * (clip.meta.loop ? .3 : .5) : 0;
      human.update(0);
      for (let i = 0; i < 20; i++) { human.player.current.time -= 1 / 60; human.update(1 / 60); }
    }
    human.group.updateMatrixWorld(true);
    const worn = human.group.children.filter(o => o.isSkinnedMesh && o !== human.body && !usual.beneath.some(w => w.id === o.userData.wear?.id));
    if (folder === 'anim') {
      // Things count too, as long as the person stays the larger part of the picture.
      const person = box([human.body, ...worn]), all = person.clone();
      for (const {object} of human.props.of(human.player.current.clip)) if (object.visible) all.expandByObject(object);
      frame(all.intersect(person.clone().expandByScalar(.22)), .45, .08, 1.06);
    }
    else if (folder === 'hair') {
      const {kind} = item;
      if (kind === 'hair') {
        const bounds = box(worn).union(around('head', .2, .26, .06));
        bounds.min.y = Math.max(bounds.min.y, bounds.max.y - .6); // hair to the hips would leave the head too small to see
        frame(bounds, .5, .05, 1.08);
      }
      else if (kind === 'brows') frame(around('left_eye', .1, .08, .006).translate(new THREE.Vector3(-.03, 0, 0)), .12, 0, 1);
      else frame(around('head', .2, .24, .02), .4, 0, 1);
    } else {
      const bounds = box(worn);
      if (['head', 'face', 'scarf', 'neck'].includes(item.slot)) bounds.union(around('head', .2, .28, .05));
      if (['shoes', 'socks', 'hands'].includes(item.slot)) bounds.min.x = bounds.max.x - .12; // one of the two, larger
      frame(bounds, item.slot === 'shoes' ? .8 : .35, item.slot === 'shoes' ? .35 : .06, item.slot === 'shoes' ? 1 : 1.08);
    }
    stage.render();
    stage.render();
    g.clearRect(0, 0, 160, 200);
    g.imageSmoothingQuality = 'high';
    g.drawImage(stage.renderer.domElement, 0, 0, 160, 200);
    return small.toDataURL('image/png');
  };
}
