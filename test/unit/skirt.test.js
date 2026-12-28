import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';

globalThis.self ??= globalThis; // three.js expects a browser
const {MeshPhysicalMaterial, Vector3} = await import('three/webgpu');
const {BodyModel} = await import('../../src/engine/body.js');
const {Build} = await import('../../src/engine/build.js');
const {Rig} = await import('../../src/engine/rig.js');
const {hangs} = await import('../../src/engine/skirt.js');

const pak = async path => {
  const file = await readFile(new URL(`../../public/data/${path}`, import.meta.url));
  return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const model = new BodyModel(await pak('body.pak')), paint = {skin: {material: null, mouth: null, tongue: null}, eyes: {material: null}};
const catalogue = JSON.parse(await readFile(new URL('../../public/data/wear/index.json', import.meta.url)));

async function wearing(ids, spec = {seed: 2, gender: 0}) {
  const it = new Build(model, spec, new Rig(model), {current: null});
  const wear = await Promise.all(ids.split(' ').map(async id => ({id, materials: Array(4).fill(new MeshPhysicalMaterial()), pak: await pak(`wear/${id}.pak`)})));
  await it.dress({wear, hair: [], ...paint});
  return it;
}

/** Bends the legs by [hip, knee] degrees each and lays the cloth over them. */
function pose({rig, skirts: [skirt]}, left, right, height = .9) {
  for (const [side, [hip, knee]] of [['left', left], ['right', right]]) {
    rig.bones[rig.at[`${side}_leg`]].rotation.x = -hip * Math.PI / 180;
    rig.bones[rig.at[`${side}_knee`]].rotation.x = knee * Math.PI / 180;
  }
  rig.root.position.y = height;
  rig.root.updateMatrixWorld(true);
  skirt.last = null;
  skirt.update();
  return skirt.drape;
}

test('skirts, dresses and robes hang, trousers and tops do not', async () => {
  for (const {id, slot} of catalogue.filter(i => ['dress', 'bottom'].includes(i.slot))) {
    assert.equal(hangs(await pak(`wear/${id}.pak`)), slot === 'dress' || /skirt/.test(id), id);
  }
  for (const id of ['tshirt', 'sweater']) assert.equal(hangs(await pak(`wear/${id}.pak`)), false, id);
});

test('cloth keeps its length, stays above the floor and out of the legs in any pose', async () => {
  for (const id of ['gown', 'skirt_pencil', 'skirt_pleated']) {
    const it = await wearing(id), poses = [['standing', [0, 0], [0, 0]], ['walking', [30, 10], [-20, 30]], ['sitting', [85, 85], [85, 85], .5]];
    if (id !== 'skirt_pencil') poses.push(['kneeling', [80, 90], [0, 95], .5]); // too narrow to kneel in
    for (const [name, ...how] of poses) {
      const {x, rows, count, length, limb, fine} = pose(it, ...how), what = `${id}, ${name}`;
      assert.ok(x.every(Number.isFinite), what);
      for (let i = 0; i < count; i++) {
        assert.ok(x[i * 3 + 1] > -.001, `${what}: ${x[i * 3 + 1]} m high`);
        if (i % (rows + 1) === rows) continue;
        const long = Math.hypot(...[0, 1, 2].map(k => x[i * 3 + 3 + k] - x[i * 3 + k]));
        assert.ok(Math.abs(long - length[i]) < .001, `${what}: a link of ${length[i]} m is ${long} m long`);
      }
      let deep = 0;
      for (let s = 0; s < fine.count; s++) {
        const at = [0, 1, 2].map(c => [0, 1, 2, 3].reduce((sum, k) => sum + fine.list[s * 8 + 4 + k] * x[fine.list[s * 8 + k] * 3 + c], 0));
        for (let i = 0; i < limb.length; i += 8) {
          const d = [0, 1, 2].map(k => limb[i + 4 + k] - limb[i + k]), v = at.map((c, k) => c - limb[i + k]);
          const t = Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
          deep = Math.max(deep, limb[i + 3] + (limb[i + 7] - limb[i + 3]) * t - Math.hypot(...v.map((c, k) => c - t * d[k])) - fine.slack[s]);
        }
      }
      assert.ok(deep < .03, `${what}: ${deep} m inside a leg`);
    }
    it.dispose();
  }
});

test('the same pose gives the same folds, whatever came before', async () => {
  const it = await wearing('dress_plain'), sit = [[85, 85], [80, 90], .5], first = pose(it, ...sit).x.slice();
  pose(it, [30, 10], [-20, 30]);
  assert.deepEqual(pose(it, ...sit).x, first);
});

test('a skirt follows a body that is reshaped', async () => {
  const from = {seed: 4, gender: 0, weight: 0}, to = {...from, weight: 1.5, heightCm: 180};
  const quick = await wearing('gown', from), slow = await wearing('gown', to);
  quick.reshape(to);
  assert.equal(quick.skirts[0].columns, slow.skirts[0].columns); // or there is nothing to compare
  const [a, b] = [quick, slow].map(it => pose(it, [30, 10], [-20, 30]).x);
  const off = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  assert.ok(off < .08, `${off} m off`);
});

test('a step does not push cloth off the hips', async () => {
  for (const id of ['skirt_plain', 'dress_plain']) {
    const it = await wearing(id), {x, rest, rows, columns} = pose(it, [20, 20], [-15, 10]), [hx] = it.rig.rest, side = Math.round(columns / 4) * (rows + 1) + 1;
    const out = x[side * 3] - it.rig.root.matrixWorld.elements[12] - (rest[side * 3] - hx);
    assert.ok(Math.abs(out) < .006, `${id}: ${out} m`);
  }
});

/** Where the points of a mesh are in the pose it is in. */
function posed(mesh) {
  const {position} = mesh.geometry.attributes, p = new Vector3();
  mesh.skeleton.update();
  return Array.from({length: position.count}, (_, v) => mesh.applyBoneTransform(v, p.fromBufferAttribute(position, v)).toArray());
}

/** How many points of the front of a raised thigh are above the cloth that lies on it. */
function above(inner, outer) {
  const P = posed(inner), Q = posed(outer), index = outer.geometry.index.array;
  return [...new Set(inner.geometry.index.array)].filter(v => {
    const [x, y, z] = P[v];
    let top = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [Q[index[i]], Q[index[i + 1]], Q[index[i + 2]]], area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (area > -1e-9) continue; // cloth that faces down
      const s = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area, t = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area;
      if (s >= 0 && t >= 0 && s + t <= 1) top = Math.max(top, s * a[1] + t * b[1] + (1 - s - t) * c[1]);
    }
    return top && y > top + .001;
  }).length;
}

test('trousers do not come through a tunic that lies on a raised leg', async () => {
  for (const spec of [{seed: 6, gender: 1}, {seed: 2, gender: 0}]) {
    const it = await wearing('trousers_viking tunic_viking', spec), [inner, outer] = it.worn.map(w => w.mesh);
    for (const [name, ...how] of [['sitting', [85, 85], [85, 85], .5], ['kneeling', [80, 90], [0, 95], .5]]) {
      pose(it, ...how);
      const n = above(inner, outer);
      assert.ok(n <= 2, `${JSON.stringify(spec)}, ${name}: ${n} points`);
    }
    it.dispose();
  }
});

test('a long dress hangs down in front of a seat and hardly climbs back onto it', async () => {
  const it = await wearing('gown', {seed: 2, gender: 0, weight: 0}), [skirt] = it.skirts;
  let hung = 0, climbs = 0;
  for (const [wide, y, knee] of [[0, .5, 70], [0, .5, 85], [.14, .45, 70], [.14, .45, 85], [.14, .5, 70], [.14, .5, 85]]) {
    for (const [k, side] of [[1, 'left'], [-1, 'right']]) it.rig.bones[it.rig.at[`${side}_leg`]].rotation.z = k * wide;
    const seat = {x: 0, y, z: 0, width: 1.6, depth: .5, fall: .02, cos: 1, sin: 0, share: 1};
    pose(it, [75, knee], [75, knee], y + .12); skirt.last = null; skirt.update(seat);
    const {x, rows, columns} = skirt.drape, step = rows + 1;
    for (let c = 0; c < columns; c++) for (let r = 1; r < rows; r++) {
      const o = (c * step + r) * 3; if (x[o + 1] > y - .02 || x[o + 2] < seat.depth / 2) continue; // hangs in front
      hung++; if (x[o + 4] > x[o + 1] + .02) climbs++;
    }
  }
  assert.ok(hung > 100, `${hung}`); assert.ok(climbs <= 5, `${climbs} of ${hung} pieces go up again`);
  it.dispose();
});
