import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';
import {STRAND_STYLES, fallbackFor, nearestHair, strandStyle, supported} from '../../src/engine/strand-styles.js';

globalThis.self ??= globalThis; // three.js expects a browser
const {Object3D} = await import('three/webgpu');
const {BodyModel, normalsOf} = await import('../../src/engine/body.js');
const {Scalp, blend} = await import('../../src/engine/scalp.js');
const {GROW} = await import('../../src/engine/strand-looks.js');
const {bakeField} = await import('../../src/engine/strand-field.js');

const pak = async path => {
  const file = await readFile(new URL(`../../public/data/${path}`, import.meta.url));
  return parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const model = new BodyModel(await pak('body.pak')), scalp = new Scalp(model, await pak('hair/scalp.pak'));

/** Distances to the average body from the head joint, as far as hair reaches. */
function surroundings() {
  const V = model.a.position, o = model.a.joint.subarray(scalp.head * 3, scalp.head * 3 + 3), outer = v => scalp.outer[v >> 3] >> (v & 7) & 1;
  const index = [];
  for (let i = 0; i < model.triangles.length; i += 3) {
    const t = model.triangles.subarray(i, i + 3);
    if (t.every(v => outer(v) && Math.abs(V[v * 3]) < .3 && V[v * 3 + 1] > .95)) index.push(...t);
  }
  const shell = {position: V.map((v, i) => v - o[i % 3]), normal: normalsOf(V, model.triangles), index};
  return bakeField(new Object3D(), [shell], {min: [-.25, -.45, -.25], max: [.25, .25, .25]}, .008).distance;
}

test('every strand style has words, lengths, a groom and a stand-in', () => {
  assert.equal(new Set(STRAND_STYLES.map(s => s.id)).size, STRAND_STYLES.length);
  for (const {id, name, keywords, lengths} of STRAND_STYLES) {
    assert.ok(name && keywords.length && lengths.medium, id);
    assert.ok(GROW[id], id);
    assert.ok(fallbackFor(id).words.length, id);
  }
  assert.equal(strandStyle('nothing'), undefined);
});

test('strands need WebGPU, and say so', () => {
  assert.equal(supported({webgpu: true}).ok, true);
  assert.equal(supported({webgpu: false}).ok, false);
  assert.match(supported(null).why, /WebGPU/);
});

test('the stand-in matches in words, texture and length', () => {
  const index = [
    {id: 'long', name: 'Very long', kind: 'hair', length: 'long', texture: 'straight'},
    {id: 'afro', name: 'Afro', kind: 'hair', length: 'short', texture: 'coily'},
    {id: 'bob', name: 'Bob', kind: 'hair', length: 'medium', texture: 'straight'},
    {id: 'braid', name: 'Long braid', kind: 'hair', length: 'long', texture: 'straight'},
    {id: 'full-beard', name: 'Full beard', kind: 'beard', length: 'long', texture: 'coily'}
  ];
  assert.equal(nearestHair('afro', 'medium', index).id, 'afro');
  assert.equal(nearestHair('bob', 'medium', index).id, 'bob');
  assert.equal(nearestHair('braids', 'long', index).id, 'braid');
  assert.equal(nearestHair('long', 'long', index).id, 'long');
  assert.equal(nearestHair('locs', 'medium', []), null);
});

test('braids, locs, twists and cornrows have a mesh of every length to stand in for them', async () => {
  const index = JSON.parse(await readFile(new URL('../../public/data/hair/index.json', import.meta.url)));
  const near = (id, ...lengths) => lengths.map(l => nearestHair(id, l, index).id);
  assert.deepEqual(near('braids', 'short', 'medium', 'long'), ['box-braids-bob', 'box-braids', 'box-braids-long']);
  assert.deepEqual(near('locs', 'short', 'medium', 'long'), ['locs-short', 'locs', 'locs-long']);
  assert.deepEqual(near('twists', 'short', 'medium', 'long'), ['twists-short', 'twists', 'twists-long']);
  assert.deepEqual(near('cornrows', 'short', 'medium', 'long'), ['cornrows', 'cornrows', 'cornrows-long']);
  assert.deepEqual(near('chunky', 'medium', 'long'), ['locs-thick', 'locs-thick']);
});

test('every style grows from the scalp and stays out of the body', () => {
  const near = surroundings();
  for (const {id, lengths} of STRAND_STYLES) for (const length of Object.values(lengths)) {
    const ground = {scalp, near, part: 0, length, detail: .05}, {shade, grooms} = GROW[id](ground);
    assert.ok(shade.map && shade.uv.length === scalp.count * 2, id);
    for (const {roots, options} of grooms) {
      const segments = options.segments ?? 20; // as in the presets of ropes
      assert.ok(roots.length > 5, id);
      let points = 0, inside = 0;
      for (const root of roots) {
        assert.ok(root.edge >= -.002 && root.own >= 0 && root.own < 1, `${id} ${root.edge} ${root.own}`);
        const n = blend(scalp.average.normal, root.from, root.w), long = Math.hypot(...n), r = {...root, n: n.map(v => v / long)};
        const shape = options.shape?.(r) ?? {}, step = options.length * (shape.length ?? 1) / segments;
        assert.ok(step > 0 && step < .05, id);
        if (!shape.path) continue;
        const [x, y, z] = root.a, at = {x, y, z};
        for (let k = 0; k < segments; k++) {
          const way = shape.path(at, k * step, step), size = Math.hypot(way[0], way[1], way[2]);
          assert.ok(size > 1e-6 && Number.isFinite(size), `${id} has a direction everywhere`);
          at.x += way[0] / size * step; at.y += way[1] / size * step; at.z += way[2] / size * step;
          points++;
          if (near(at.x, at.y, at.z) < -.006) inside++;
        }
      }
      assert.ok(inside <= .02 * points, `${id} ${length}: ${inside} of ${points} points are inside the body`);
    }
  }
});
