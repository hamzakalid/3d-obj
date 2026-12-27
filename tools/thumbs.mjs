// Draws the small pictures the app shows for clothes, hair and movements.
//   node tools/thumbs.mjs [wear hair anim] [--all] [--only id,id] [--seconds 600]
// Only draws what is missing or older than its data, unless told --all. Writes
// public/data/thumbs/<folder>/<id>.webp and thumbs/index.json. Exits 1 on page errors.
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createServer} from 'vite';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), root = new URL('..', import.meta.url).pathname, data = `${root}public/data`;
const flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const only = flag('only')?.split(','), end = Date.now() + 1000 * Number(flag('seconds', 3600)), LIMIT = 6000;
const chosen = ['wear', 'hair', 'anim'].filter(f => args.includes(f)), folders = chosen.length ? chosen : ['wear', 'hair', 'anim'];
const list = folder => existsSync(`${data}/${folder}`) ? readdirSync(`${data}/${folder}`).filter(f => /^_.*\.json$/.test(f))
  .flatMap(f => JSON.parse(readFileSync(`${data}/${folder}/${f}`, 'utf8'))).filter(i => existsSync(`${data}/${folder}/${i.id}.pak`)) : [];

const catalogue = Object.fromEntries(['wear', 'hair', 'anim'].map(f => [f, list(f)]));
const target = (folder, id) => `${data}/thumbs/${folder}/${id}.webp`;
const jobs = folders.flatMap(folder => catalogue[folder].filter(i => i.kind !== 'lashes').filter(({id}) => {
  if (only) return only.includes(id);
  const file = target(folder, id);
  return args.includes('--all') || !existsSync(file) || statSync(file).mtimeMs < statSync(`${data}/${folder}/${id}.pak`).mtimeMs;
}).map(item => ({folder, item})));

const outfit = ['top', 'bottom', 'shoes'].map(slot => catalogue.wear.filter(i => i.slot === slot)
  .sort((a, b) => (b.style?.[0] === 'casual') - (a.style?.[0] === 'casual') || (a.layer ?? 0) - (b.layer ?? 0))[0]).filter(Boolean).map(i => ({id: i.id}));

const pose = {wear: outfit, clip: ['relaxed-stand', 'idle-female', 'idle-male'].find(id => catalogue.anim.some(c => c.id === id))};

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
    let done = 0;
    for (const {folder, item} of jobs) {
      if (Date.now() > end) break;
      try {
        const bytes = Buffer.from(await page.evaluate(([f, i, o, limit]) => window.thumb(f, i, o, limit), [folder, item, pose, LIMIT]), 'base64');
        mkdirSync(`${data}/thumbs/${folder}`, {recursive: true});
        writeFileSync(target(folder, item.id), bytes);
        done++;
      } catch (error) {
        failed = true;
        console.error(`${folder}/${item.id}:`, error.message.split('\n')[0]);
      }
    }
    console.log(`${done} of ${jobs.length} pictures drawn`);
  } finally {
    await browser.close();
    await server.close();
  }
}

const index = {};
for (const folder of ['wear', 'hair', 'anim']) {
  const dir = `${data}/thumbs/${folder}`, known = new Set(catalogue[folder].map(i => i.id));
  const files = existsSync(dir) ? readdirSync(dir).map(f => f.replace('.webp', '')) : [];
  for (const id of files) if (!known.has(id)) rmSync(target(folder, id));
  index[folder] = files.filter(id => known.has(id)).sort();
}
mkdirSync(`${data}/thumbs`, {recursive: true});
writeFileSync(`${data}/thumbs/index.json`, JSON.stringify(index));
console.log(Object.entries(index).map(([f, ids]) => `${f} ${ids.length}`).join(', '));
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

  window.thumb = async (folder, item, usual, limit) => {
    const spec = {seed: 3, variety: 0, gender: item.gender === 'male' ? 1 : item.gender === 'female' ? 0 : .5, age: 25, weight: 0, features: 0, uneven: 0,
      ancestry: {}, skin: {color: '#b0a69c'}, eyes: {color: 'brown'}, expression: {}, wear: [], hair: []};
    if (folder === 'wear') spec.wear = [{id: item.id}];
    if (folder === 'hair') spec.hair = [{id: item.id, color: '#3b2a20'}];
    if (folder === 'anim') spec.wear = usual.wear;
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
    human.live.blink = 0;
    human.nextBlink = 9;
    human.update(0);
    human.group.updateMatrixWorld(true);
    const worn = human.group.children.filter(o => o.isSkinnedMesh && o !== human.body);
    if (folder === 'anim') frame(box([human.body, ...worn]), .45, .08, 1.06);
    else if (folder === 'hair') {
      const {kind} = item;
      if (kind === 'hair') frame(box(worn).union(around('head', .2, .26, .06)), .5, .05, 1.08);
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
    for (let quality = .82; ; quality -= .08) {
      const url = small.toDataURL('image/webp', quality), bytes = url.slice(url.indexOf(',') + 1);
      if (bytes.length * .75 < limit || quality < .3) return bytes;
    }
  };
}
