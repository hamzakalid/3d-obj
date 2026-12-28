// The water of the town: the net it is drawn with, the map of the ground below it, and that only one water at a time costs a second view.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlan} from '../../src/city/plan/plan.js';
import {BED, bedBox, mapOfWater, softShores, standing} from '../../src/city/world/shores.js';
import {rings} from '../../src/city/world/water.js';
import {World} from '../../src/city/world/world.js';

const plan = softShores(makePlan(1)), {sea, land} = plan, map = mapOfWater(plan), [left, top, right] = map.box, step = (right - left) / map.size;
/** What the shader reads at a place, blended between four pixels as the graphics card does it. */
function read(x, z) {
  const u = (x - left) / step - .5, v = (z - top) / step - .5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, out = [0, 0, 0, 0];
  for (const [a, b, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]]) for (let c = 0; c < 4; c++) out[c] += map.bytes[((j + b) * map.size + i + a) * 4 + c] * w;
  return {ground: (out[0] * 256 + out[1]) / 65535 * (BED.high - BED.low) + BED.low, solid: out[2] / 255 * BED.reach, beach: out[3] / 255};
}

test('the net of the sea has no gaps where squares of two sizes meet', () => {
  for (const make of [{}, {half: 16, levels: 9}, {half: 4, levels: 3}]) {
    const g = rings(make), p = g.attributes.position, index = g.index.array, edges = new Map(), name = i => `${p.getX(i)},${p.getZ(i)}`; let reach = 0, area = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]], up = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      assert.ok(up >= 0, 'every face looks up'); if (!up) continue; // left out on purpose
      area += up / 2;
      for (const [q, r] of [[a, b], [b, c], [c, a]]) { reach = Math.max(reach, Math.abs(p.getX(q))); const key = [name(q), name(r)].sort().join(' '); edges.set(key, (edges.get(key) ?? 0) + 1); }
    }
    assert.equal(area, (2 * reach) ** 2, 'all of the square is covered once');
    for (const [key, n] of edges) { const at = key.split(/[ ,]/).map(Number), rim = [0, 1].some(k => Math.abs(at[k]) === reach && at[k] === at[k + 2]); assert.equal(n, rim ? 1 : 2, key); }
  }
});

test('the net reaches as far as the camera sees', () => { for (const make of [{}, {half: 16, levels: 9}]) { const g = rings(make); g.computeBoundingBox(); assert.ok(g.boundingBox.max.x > 2600 && g.index.count / 3 < 36000, `${g.boundingBox.max.x} m, ${g.index.count / 3} faces`); } });

test('the sand goes on under the sea without a step', () => {
  for (const x of [-300, -120, 40, 230]) {
    let before = null;
    for (let z = 345; z < 460; z += 1) {
      const {ground, beach} = read(x, z); assert.ok(beach > .8, `beach at ${x}, ${z}`);
      if (land.sand(x, z) > 2 && land.sand(x, z) < 50) assert.ok(Math.abs(ground - land.height(x, z)) < .03, `${x}, ${z}: ${ground} and ${land.height(x, z)}`);
      if (before !== null) assert.ok(before - ground > -.01 && before - ground < .12, `${x}, ${z}: ${before} to ${ground}`);
      before = ground;
    }
    assert.ok(before < sea - 4);
  }
});

test('ships find water at the quay, and the lake is deepest in its middle', () => {
  for (const z of [-100, 0, 110, 200]) { const at = plan.coast.reduce((a, p) => (Math.abs(p[1] - z) < Math.abs(a[1] - z) && p[0] < -400 ? p : a)); assert.ok(sea - read(at[0] - 1.5, at[1]).ground > 1.3, `${at}`); assert.ok(read(at[0] - 3, at[1]).beach < .05); }
  const [x, z] = plan.lake.reduce((s, p) => [s[0] + p[0] / plan.lake.length, s[1] + p[1] / plan.lake.length], [0, 0]), middle = read(x, z).ground;
  assert.ok(middle < land.lakeLevel - 3); for (const p of plan.lake) assert.ok(Math.abs(read(...p).ground - land.height(...p)) < .15);
  assert.equal(read(x, z).beach, 0);
});

test('the map knows posts, quays, boats and the mole', () => {
  const all = standing(plan); assert.ok(all.length > 150);
  for (const {a, b, r} of all) assert.ok(read((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).solid < .75, `${a} ${r}`);
  assert.ok(read(-300, 430).solid > 7.9);
  const box = bedBox(plan); for (const p of [...plan.coast, ...plan.piers.map(q => q.to)]) assert.ok(p[0] > box.left + 40 && p[1] > box.top + 40 && p[0] < box.left + box.side - 40 && p[1] < box.top + box.side - 40);
});

test('only one water at a time has the second view and the copies, and none far from the shore', () => {
  const water = () => ({userData: {mirror: {value: 0}, clear: {value: 0}, follow() {}}}), waters = {mirror: true, list: [water(), water()]}, self = {city: {plan, camera: {position: {x: 0, y: 2, z: 0}}}, waters, glints: {visible: false}, light: {night: {value: 1}}}, look = (x, z) => { World.prototype.mirrors.call(self, {x, z}); return waters.list.map(w => w.userData.mirror.value); };
  assert.deepEqual(look(40, 350), [1, 0]); assert.deepEqual(look(-98, -200), [0, 1]); assert.deepEqual(look(65, 30), [0, 0]);
  for (let x = -480; x < 480; x += 40) for (let z = -400; z < 400; z += 40) { const [a, b] = look(x, z); assert.ok(a === 0 || b === 0, `${x}, ${z}: ${a}, ${b}`); assert.deepEqual(waters.list.map(w => w.userData.clear.value), [a, b]); }
});
