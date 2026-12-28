import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {Walker} from '../../src/city/play/walker.js';

const flat = (ground = () => 0) => new Solids(ground), box = (x0, z0, x1, z1, to = 3, from = -9) => ({outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], from, to});
const E = Math.PI / 2, W = -E, S = 0;
const walk = (w, seconds, way, fast, {dt = 1 / 60, jump = false, see = () => {}} = {}) => { for (let t = 0; t < seconds - 1e-9; t += dt) { w.update(dt, way, fast, jump); see(w); } return w; };

test('one is quickly under way and stops at once', () => {
  const w = new Walker(flat()); w.put(0, 0, E);
  walk(w, .2, E, 1.5); assert.ok(w.pace > 1.4, `${w.pace}`);
  walk(w, .15, null, 0); assert.ok(w.pace < .05, `${w.pace}`);
  walk(w, .6, E, 4.6); assert.ok(w.pace > 4.5);
  const {x} = w.at; walk(w, .5, null, 0); assert.ok(w.pace < .01 && w.at.x - x < .9 && w.at.x - x > .3, `${w.at.x - x}`);
});

test('the speed never stays between walking and jogging, and feet do not slide sideways', () => {
  const w = new Walker(flat()); w.put(0, 0, E); let between = 0, aside = 0;
  walk(w, 1, E, 1.55); walk(w, 2, E, 3.1, {see: () => { if (w.pace > 1.75 && w.pace < 2.8) between += 1 / 60; }});
  assert.ok(between < .15, `${between}`);
  walk(w, 1, S, 1.55, {see: () => { aside = Math.max(aside, Math.abs(w.speed.x * Math.cos(w.heading) - w.speed.z * Math.sin(w.heading))); }});
  assert.ok(aside < .55, `${aside}`);
});

test('turning round is quick, soft and without a jerk', () => {
  const w = new Walker(flat()); w.put(0, 0, E); let last = 0, jerk = 0;
  walk(w, .75, W, 1.5, {see: () => { jerk = Math.max(jerk, Math.abs(w.turning - last)); last = w.turning; }});
  assert.ok(Math.abs(Math.atan2(Math.sin(w.heading - W), Math.cos(w.heading - W))) < .02); assert.ok(jerk < 4.5, `${jerk}`);
});

test('kerbs and steps are taken without a jump, on slopes the feet stay on the ground', () => {
  const s = flat(x => (x > 2 ? .14 : 0)); s.add(box(6, -2, 7, 2, .5)); s.add(box(6.35, -2, 9, 2, .85));
  const w = new Walker(s); w.put(0, 0, E); let most = 0, y = 0;
  walk(w, 4.5, E, 1.5, {see: () => { most = Math.max(most, Math.abs(w.at.y - y)); y = w.at.y; assert.ok(w.standing); }});
  assert.ok(w.at.x > 6 && w.at.y > .8, `${w.at.x} ${w.at.y}`); assert.ok(most < .09, `${most}`);
  const hill = new Walker(flat(x => x * .18)); hill.put(0, 0, E); let off = 0;
  walk(hill, 4, E, 5, {see: h => { off = Math.max(off, Math.abs(h.at.y - h.at.x * .18)); }});
  assert.ok(off < .004, `${off}`);
});

test('one jumps up on a bench and a low wall, not on a house', () => {
  const s = flat(); s.add(box(2, -1, 3, 1, .46)); s.add(box(5, -1, 8, 1, .9)); s.add(box(11, -3, 14, 3, 4));
  const w = new Walker(s); w.put(0, 0, E);
  walk(w, 2, E, 1.5); assert.ok(w.at.x < 1.75 && w.at.y === 0, 'the bench is in the way');
  w.update(1 / 60, E, 1.5, true); walk(w, .7, E, 1.5); assert.ok(w.at.y > .4 && w.at.x > 2, `${w.at.x} ${w.at.y}`);
  walk(w, 2, E, 1.5); assert.ok(Math.abs(w.at.y) < .01);
  let high = 0; for (let i = 0; i < 90; i++) { w.update(1 / 60, E, 3.1, i % 45 === 0); high = Math.max(high, w.at.y); } assert.ok(high >= .89, `${high}`);
  walk(w, 6, E, 3.1, {jump: true}); assert.ok(w.at.x < 11 && w.at.y < 1);
});

test('through a labyrinth of walls nobody gets into a wall or stays stuck', () => {
  let a = 7; const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const s = flat(), walls = [];
  for (let i = 0; i < 90; i++) { const x = rng() * 40 - 20, z = rng() * 40 - 20, w = .2 + rng() * 5, d = .2 + rng() * 5; if (Math.hypot(x, z) < 4) continue; const c = rng() * 6; const o = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + (p * Math.cos(c) - q * Math.sin(c)) / 2, z + (p * Math.sin(c) + q * Math.cos(c)) / 2]); walls.push(s.add({outline: o, from: 0, to: 3})); }
  for (let i = 0; i < 60; i++) s.add({at: [rng() * 40 - 20, rng() * 40 - 20], r: .1 + rng() * .5, from: 0, to: 3});
  const w = new Walker(s); w.put(0, 0, 0); let way = 0, still = 0, longest = 0, x = 0, z = 0;
  for (let i = 0; i < 40000; i++) {
    if (i % 40 === 0) way = rng() * 6.283;
    if (Math.hypot(w.at.x, w.at.z) > 26 && i % 40 === 0) way = Math.atan2(-w.at.x, -w.at.z) + rng() * 2 - 1;
    w.update([1 / 144, 1 / 60, 1 / 30, .1][i % 4], way, 4.6, rng() < .01);
    assert.ok(Number.isFinite(w.at.x + w.at.y + w.at.z + w.heading));
    if (Math.hypot(w.at.x - x, w.at.z - z) > .8) { x = w.at.x; z = w.at.z; still = 0; } else longest = Math.max(longest, still += [1 / 144, 1 / 60, 1 / 30, .1][i % 4]);
    if (i % 50 === 0) { const p = {...w.at}; s.move(p, 0, 0, w.shape); assert.ok(Math.hypot(p.x - w.at.x, p.z - w.at.z) < .12 || !w.standing, `inside a wall at ${i}`); }
  }
  assert.ok(longest < 20, `${longest}`);
});

test('along a wall one looks along the wall, and against it one stands', () => {
  const s = flat(); s.add(box(-50, 2, 50, 3)); const w = new Walker(s); w.put(0, 0, S);
  walk(w, 3, Math.PI / 4, 1.5); assert.ok(Math.abs(w.heading - E) < .08, `${w.heading}`); assert.ok(w.pace > .9 && w.pace < 1.2, `${w.pace}`);
  let swing = 0; walk(w, 1, Math.PI / 4, 1.5, {see: () => { swing = Math.max(swing, Math.abs(w.turning)); }}); assert.ok(swing < .1, `${swing}`);
  walk(w, 1.5, S, 1.5); assert.ok(w.pace < .05, `${w.pace}`);
});

test('nobody stands in a wall, in the air or in deep water after being put somewhere', () => {
  const s = flat(x => (x > 20 ? -5 : 0)); s.add(box(-5, -5, 5, 5, 8)); s.add({at: [10, 0], r: 1, from: 0, to: Infinity});
  const w = new Walker(s, {water: () => -1.7});
  for (const [x, z] of [[0, 0], [10, 0], [4.9, 0], [30, 0]]) { w.put(x, z, 0); assert.ok(w.open(w.at.x, w.at.z, w.at.y), `${x}`); assert.ok(w.at.y === 0 && w.at.x < 21); }
});

test('whoever is shut in and tries all directions comes out', () => {
  const s = flat(), w = new Walker(s); w.put(0, 0, 0); walk(w, 4, 0, 1.5);
  const {x, z} = w.at; for (const [a, b, c, d] of [[-1, -1, 1, -.31], [-1, .31, 1, 1], [-1, -1, -.31, 1], [.31, -1, 1, 1]]) s.add(box(x + a, z + b, x + c, z + d));
  let freed = false; for (let i = 0; i < 600 && !freed; i++) { w.update(1 / 60, i * .1, 1.5); freed ||= w.freed; }
  assert.ok(freed); assert.ok(w.open(w.at.x, w.at.z, w.at.y)); assert.ok(Math.hypot(w.at.x - x, w.at.z - z) > .8);
});

test('no step of time breaks anything', () => {
  for (const dt of [0, 1 / 1000, 1 / 144, .1, .4, NaN, undefined]) for (const way of [null, 0, NaN, 40]) {
    const w = new Walker(flat()); w.put(0, 0, 1); for (let i = 0; i < 30; i++) w.update(dt, way, 4, i % 7 === 0);
    for (const v of [w.at.x, w.at.y, w.at.z, w.speed.x, w.speed.z, w.heading, w.turning, w.pace]) assert.ok(Number.isFinite(v), `${dt} ${way}`);
  }
  const a = new Walker(flat()), b = new Walker(flat()); a.put(0, 0, E); b.put(0, 0, E); walk(a, 2, 1, 4.6, {dt: 1 / 144}); walk(b, 2, 1, 4.6, {dt: .1});
  assert.ok(Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < .25, `${Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)}`);
});

const plan = makePlan(1), town = new Solids(plan.ground), water = (x, z) => (plan.land.toLake(x, z) > -6 ? plan.land.lakeLevel : plan.sea);

test('at the beach one wades to the knee and no further, and stays on the pier', () => {
  const w = new Walker(town, {water}), [x, z] = plan.places.find(p => p.id === 'beach').at; w.put(x, z, 0);
  walk(w, 60, 0, 4.6); assert.ok(w.depth > .35 && w.depth <= .42, `${w.depth}`); assert.ok(w.at.y >= plan.sea - .52);
  assert.ok(w.real < .1); walk(w, 3, Math.PI, 1.5); assert.ok(w.depth < .5);
  const pier = plan.places.find(p => p.id === 'pier'); w.put(...pier.at, 0); walk(w, 30, 0, 4.6, {jump: true}); assert.ok(plan.onPier(w.at.x, w.at.z), 'fell off the pier'); walk(w, 1.5, null, 0); assert.ok(Math.abs(w.at.y - .14) < .01);
  const lake = plan.places.find(p => p.id === 'lake'); w.put(...lake.at, 0); walk(w, 30, Math.atan2(lake.look[0] - lake.at[0], lake.look[1] - lake.at[1]), 3); assert.ok(w.at.y > plan.land.lakeLevel - .52, `${w.at.y}`);
});

test('somebody by each place of the plan stands on open ground, and moves about cheaply', () => {
  const w = new Walker(town, {water});
  for (const p of plan.places) { w.put(...p.at, 0); assert.ok(Math.hypot(w.at.x - p.at[0], w.at.z - p.at[1]) < .5, p.id); }
  w.put(...plan.spawn, 0); const t = performance.now(); walk(w, 60, 1, 4.6); assert.ok((performance.now() - t) / 3600 < .4, `${(performance.now() - t) / 3600} ms`);
});

test('whoever gets up from a bench steps forwards and not to somewhere else', () => {
  const s = flat(); s.add(box(-1, -.35, 1, .3, .45)); const w = new Walker(s); w.put(0, .4, S, .3);
  assert.ok(Math.abs(w.at.x) < .01 && w.at.z > .5 && w.at.z < .8 && w.at.y === 0, `${w.at.x} ${w.at.z} ${w.at.y}`);
});

test('two who were put down in the same place get out of each other, and then nobody is shoved about', () => {
  const a = new Walker(flat()), b = new Walker(flat()); a.put(0, 0, S); b.put(0, 0, S);
  for (let i = 0; i < 90; i++) { const {x, z} = a.at; a.among = [{x: b.at.x, z: b.at.z, r: .28}]; b.among = [{x, z, r: .28}]; walk(a, 1 / 60, null, 0); walk(b, 1 / 60, null, 0); }
  assert.ok(Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) > .5, `${Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)}`);
  walk(a, 2, null, 0); const {x, z} = a.at; a.among = [{x: x + .1, z, r: .28}]; walk(a, 2, null, 0); assert.ok(Math.hypot(a.at.x - x, a.at.z - z) < .01);
});

test('put down somewhere one stands on what was built over the ground there, not beside it, and never on a roof', () => {
  const s = flat(); s.add(box(0, 0, 20, 20, 1.4)); s.add(box(30, 0, 34, 4, 2.6)); s.add(box(40, 0, 41, 1, 1)); const w = new Walker(s);
  w.put(10, 10, 0); assert.ok(w.at.y === 1.4 && w.at.x === 10 && w.at.z === 10); // the turf of the football pitch
  w.put(32, 2, 0); assert.ok(w.at.y === 0 && (w.at.x < 30 || w.at.x > 34 || w.at.z < 0 || w.at.z > 4)); // a kiosk
  w.put(40.5, .5, 0); assert.equal(w.at.y, 0); // a table
});
