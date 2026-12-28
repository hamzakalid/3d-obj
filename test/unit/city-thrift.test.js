// What keeps the game light: smaller pictures, a smaller model of the body, quick answers about the ground.
import assert from 'node:assert/strict';
import {copyFileSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import * as THREE from 'three/webgpu';
import {halved, Wardrobe} from '../../src/city/core/wardrobe.js';
import {shrunk} from '../../src/city/people/atlas.js';
import {inside} from '../../src/city/plan/flat.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {parsePak} from '../../src/lib/pak.js';
import {coarser} from '../../vite.city.config.js';

test('pictures get smaller by the mean of their pixels', () => {
  const data = new Uint8Array(4 * 4 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 4 < 2 ? 10 : 200)), half = halved({data, width: 4, height: 4});
  assert.deepEqual([half.width, half.height, ...half.data.slice(0, 8)], [2, 2, 10, 10, 10, 255, 200, 200, 200, 255]);
  assert.deepEqual([...shrunk(data, 4, 2)], [...half.data]);
});

test('the player wears no larger pictures than the level wants, and shared ones are made smaller once', async () => {
  const library = new Wardrobe('./'), {painter} = library, of = (side, srgb) => Object.assign(new THREE.DataTexture(new Uint8Array(side * side * 4), side, side), srgb && {colorSpace: THREE.SRGBColorSpace});
  library.suit({skins: 128, bumps: 64, shelf: 1e6});
  const [map, normalMap, small] = [of(512, true), of(512, false), of(32, true)];
  await Promise.all([map, normalMap, small, map].map(t => painter.fit(t)));
  assert.deepEqual([map, normalMap, small].map(t => t.image.width), [128, 64, 32]);
  assert.equal(painter.fit(map), painter.fit(map));
  const person = () => { const aoMap = of(8, false); aoMap.userData.shared = true; return {material: new THREE.MeshPhysicalMaterial({aoMap, roughnessMap: aoMap})}; };
  Object.getPrototypeOf(Object.getPrototypeOf(painter)).paint = async () => person();
  const first = await painter.paint('skin'), second = await painter.paint('skin');
  clearTimeout(painter.late);
  assert.ok(first.material !== second.material && first.material.aoMap === second.material.aoMap && second.material.roughnessMap === first.material.aoMap, 'what is the same for everybody is one texture');
  library.dismiss();
  assert.equal(library.hands, null, 'the painters have gone home');
  assert.notEqual(library.painter, painter, 'and others come when somebody dresses again');
});

test('the kept answers about the street are the real ones', () => {
  const plan = makePlan(1), [x0, z0, x1, z1] = plan.box, kerbs = plan.islands.map(i => i.kerb);
  for (let i = 0; i < 6000; i++) {
    const x = x0 - 20 + (x1 - x0 + 40) * (i * .61803398875 % 1), z = z0 - 20 + (z1 - z0 + 40) * (i * .7548776662 % 1);
    assert.equal(plan.onRoad(x, z), inside([x, z], plan.coastRing) && !kerbs.some(k => inside([x, z], k)), `${x}, ${z}`);
  }
});

test('the model of the body for the finished page: a quarter smaller, and the same people', async () => {
  const at = mkdtempSync(join(tmpdir(), 'city-')), file = join(at, 'body.pak'), of = async path => { const b = readFileSync(path); return (await parsePak(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))).arrays; }, from = new URL('../../public/data/body.pak', import.meta.url).pathname;
  try {
    copyFileSync(from, file);
    coarser(file, {body: 2e-5, faceA: 5e-6}, 4);
    assert.ok(statSync(file).size < .75 * statSync(from).size, `${statSync(file).size} bytes`);
    const [was, now] = [await of(from), await of(file)];
    for (const name of Object.keys(was)) {
      const most = {body: 1.01e-5, faceA: 2.6e-6}[name], a = was[name], b = now[name], bytes = v => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      if (!most) { assert.equal(Buffer.compare(bytes(a), bytes(b)), 0, `${name} has changed`); continue; }
      const scale = was[`${name}Scale`], n = a.length / scale.length;
      let far = 0; for (let i = 0; i < a.length; i += 7) far = Math.max(far, Math.abs(a[i] - b[i]) * scale[Math.floor(i / n)]);
      assert.ok(far > 0 && far <= most, `${name}: ${far}`);
    }
  } finally { rmSync(at, {recursive: true}); }
});
