// Writes public/data/photo/hair.json: how much of each spot around the head every hairstyle of the catalogue covers,
// seen from the front. src/photo/groom.js compares the hair in a photo with these. Run it again after adding hair.
//   node tools/hair-shapes.mjs [picture.png]
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {BodyModel} from '../src/engine/body.js';
import {shapeOf} from '../src/engine/build.js';
import {parsePak} from '../src/lib/pak.js';
import {FIELD} from '../src/photo/groom.js';

const {chromium} = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('..', import.meta.url)), data = `${root}public/data/`;
const pak = path => parsePak(new Uint8Array(readFileSync(data + path)).buffer);
const model = new BodyModel(await pak('body.pak')), {verts} = (await pak('photo/points.pak')).arrays;
const styles = JSON.parse(readFileSync(`${data}hair/index.json`)).filter(h => h.kind === 'hair');
const specOf = gender => ({seed: 1, gender, age: 30, heightCm: 170, weight: 0, muscle: .2, ancestry: {}, features: 0, uneven: 0, expression: {}, skin: {}, eyes: {}, wear: [], hair: []});
const middles = [0, 1].map(gender => { const {V} = shapeOf(model, specOf(gender)); return [0, 1, 2].map(k => verts.reduce((s, v) => s + V[v * 3 + k], 0) / verts.length); });

const {cols, rows, left, top, step} = FIELD, SCALE = 8, server = await createServer({root, logLevel: 'silent', server: {port: 0}});
await server.listen();
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']}), shapes = {}, shots = [];
try {
  const page = await browser.newPage({viewport: {width: cols * SCALE, height: rows * SCALE}});
  page.on('pageerror', e => { throw e; });
  await page.goto(`http://localhost:${server.httpServer.address().port}/dev/bench.html`);
  await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
  for (const {id, gender} of styles) {
    const sex = gender === 'female' ? 0 : 1, [x, y, z] = middles[sex];
    const {cover, url} = await page.evaluate(async ([spec, look, span, cols, rows, SCALE]) => {
      const {THREE, stage, human} = window.bench;
      await human.build(spec);
      human.player.tracks = [];
      human.update(0);
      const hair = new Set(human.figure.hair.map(h => h.mesh)); // everything black but the hair
      stage.scene.background = new THREE.Color(0);
      stage.scene.environment = null;
      stage.scene.traverse(o => {
        if (o.isLight) o.intensity = 0;
        if (!o.isMesh) return;
        if (!hair.has(o)) o.material = new THREE.MeshBasicMaterial({color: 0});
        else for (const m of [o.material].flat()) { m.emissive = new THREE.Color(9, 9, 9); m.emissiveNode = null; m.needsUpdate = true; }
      });
      const url = await window.bench.view({look, span}, 'image/png'), im = new Image();
      im.src = url;
      await im.decode();
      const c = new OffscreenCanvas(cols * SCALE, rows * SCALE).getContext('2d');
      c.drawImage(im, 0, 0, cols * SCALE, rows * SCALE);
      const {data} = c.getImageData(0, 0, cols * SCALE, rows * SCALE), cover = new Array(cols * rows).fill(0);
      for (let y = 0, p = 0; y < rows * SCALE; y++) for (let x = 0; x < cols * SCALE; x++, p += 4) if (data[p] > 60) cover[(y / SCALE | 0) * cols + (x / SCALE | 0)]++;
      return {cover, url};
    }, [{...specOf(sex), hair: [{id, color: '#ffffff'}]}, [x + left + cols * step / 2, y + top - rows * step / 2, z], rows * step, cols, rows, SCALE]);
    shapes[id] = cover.map(c => Math.round(c / SCALE ** 2 * 9)).join('');
    shots.push(url);
  }
  if (process.argv[2]) {
    const sheet = await browser.newPage({viewport: {width: 10 * cols * SCALE / 2, height: Math.ceil(shots.length / 10) * rows * SCALE / 2}});
    await sheet.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap">${shots.map(s => `<img src="${s}" style="width:10%">`).join('')}`);
    writeFileSync(process.argv[2], await sheet.screenshot());
  }
  writeFileSync(`${data}photo/hair.json`, JSON.stringify({format: 1, ...FIELD, shapes}));
  console.log(`${styles.length} hairstyles`);
} finally {
  await browser.close();
  await server.close();
}
