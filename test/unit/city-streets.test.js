// What the streets are made of, checked without a screen: shores, the map of the land, the meshes of all cells.
import assert from 'node:assert/strict';
import test from 'node:test';
import {makePlan} from '../../src/city/plan/plan.js';
import {Cells} from '../../src/city/world/cells.js';
import {CUT} from '../../src/city/world/ground.js';
import {SURFACES, TURNED} from '../../src/city/world/looks.js';
import {MAP, mapOfLand, shoreAt, softShores} from '../../src/city/world/shores.js';

const plan = softShores(makePlan(1)), cells = new Cells(plan), middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

test('nobody can walk out into the sea, but onto the piers', () => {
  const [x0, z0, x1, z1] = plan.box;
  for (const [x, z] of [[x0 - 8, 0], [x1 + 8, 0], [0, z0 - 8]]) assert.ok(plan.ground(x, z) < plan.sea - .85, `${x},${z}`);
  for (const p of plan.piers) assert.ok(plan.ground(...middle(p.from, p.to)) > 0, p.id);
  assert.ok(plan.ground(...plan.spawn) > -.5);
});

test('all three kinds of coast exist and change only where the plan says', () => {
  const kinds = plan.coast.map((p, i) => shoreAt(plan, middle(plan.coast[(i || plan.coast.length) - 1], p))), changes = kinds.filter((k, i) => k !== kinds[(i || kinds.length) - 1]).length;
  assert.deepEqual([...new Set(kinds)].sort(), ['beach', 'quay', 'rock']);
  assert.ok(changes <= 6, `${changes} changes`);
});

test('the map knows paths, depth and kerbs', () => {
  const {bytes, size, box} = mapOfLand(plan, cells.made.kerbs.map(k => k.kerb)), at = (x, z) => { const i = Math.floor((x - box[0]) / (box[2] - box[0]) * size), j = Math.floor((z - box[1]) / (box[3] - box[1]) * size); return bytes.subarray((j * size + i) * 4, (j * size + i) * 4 + 4); };
  for (const p of plan.paths) assert.ok(at(...middle(p.line[0], p.line[1]))[0] > 128, 'on a path');
  const lake = plan.lake.reduce((s, p) => [s[0] + p[0] / plan.lake.length, s[1] + p[1] / plan.lake.length], [0, 0]), under = v => v / 255 * (MAP.high - MAP.low) + MAP.low;
  assert.ok(under(at(...lake)[1]) < plan.land.lakeLevel - .3, 'the lake is deep in its middle');
  assert.ok(at(...plan.islands[0].kerb[0])[2] > 200, 'at a kerb');
});

test('every cell gives whole, finite meshes within the budget', () => {
  let far = 0;
  for (const {id} of cells.list) for (const near of [false, true]) {
    const {solid, cut, solids} = cells.build(id, near);
    for (const m of [solid, cut]) {
      if (!m) continue;
      assert.ok(m.positions.every(Number.isFinite) && m.uvs.every(Number.isFinite), `cell ${id}`);
      assert.ok(m.indices.every(i => i < m.corners), `cell ${id}`);
      for (let i = 0; i < m.corners; i++) assert.ok(m === cut ? m.looks[i * 4] <= CUT.thing : m.looks[i * 4] % TURNED < SURFACES.length, `cell ${id} surface ${m.looks[i * 4]}`);
    }
    for (const s of solids) assert.ok(s.to > s.from && (s.r > 0 || s.outline.length > 2));
    if (!near && solid) far += solid.indices.length / 3;
    if (near && solid) assert.ok(solid.indices.length / 3 < 70000, `cell ${id}`);
  }
  assert.ok(far < 400000, `${far} triangles for the whole town from afar`);
});

test('the quick way to ask for the lake says what the plan says', () => {
  const {land} = plan, slow = Object.getPrototypeOf(land).toLake.bind(land);
  for (let x = -240; x < 20; x += 3.7) for (let z = -350; z < -140; z += 3.7) { const a = slow(x, z), b = land.toLake(x, z); assert.ok(a === -99 || Math.abs(a - b) < 1e-9, `${x},${z}: ${a}, ${b}`); }
});
