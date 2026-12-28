// The small life of the town: how flocks behave, where gulls and boats go, where smoke comes from.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {COURSES, FERRY, sail} from '../../src/city/life/boats.js';
import {birdGeometry} from '../../src/city/life/bird.js';
import {floorOf} from '../../src/city/life/floor.js';
import {Flock, KINDS, soar} from '../../src/city/life/flock.js';
import {burns, chimney} from '../../src/city/life/smoke.js';
import {inside, onLine} from '../../src/city/plan/flat.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {designOf} from '../../src/city/world/house.js';

const plan = makePlan(1), DT = 1 / 30, luck = seed => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const flock = (more = {}) => new Flock({at: [0, 0], reach: 7, count: 14, random: luck(42), ...more}), run = (f, seconds, threats = [], each = () => {}) => { for (let i = 0; i < seconds / DT; i++) { const t = typeof threats === 'function' ? threats(i * DT) : threats; f.update(DT, t); each(i * DT, t); } };
const states = f => f.birds.reduce((o, b) => ({...o, [b.state]: (o[b.state] ?? 0) + 1}), {});

test('left alone they stay on the ground, walk, peck, keep apart and near their place', () => {
  const f = flock(), seen = new Set(); let pecked = 0;
  run(f, 90, [], () => { for (const b of f.birds) { seen.add(b.state); pecked = Math.max(pecked, b.peck); assert.equal(b.y, 0); assert.ok(Math.hypot(b.x, b.z) < 10.5); assert.ok([b.x, b.z, b.heading, b.peck, b.stride].every(Number.isFinite)); } });
  assert.deepEqual([...seen].sort(), ['peck', 'stand', 'walk']); assert.ok(pecked > .9);
  for (const a of f.birds) for (const b of f.birds) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > .12, 'two in one place');
});

test('nobody slides: a bird that does not move its legs does not move', () => {
  const f = flock(); let before = f.birds.map(b => [b.x, b.z]);
  run(f, 40, [], () => { f.birds.forEach((b, i) => { const way = Math.hypot(b.x - before[i][0], b.z - before[i][1]); assert.ok(way < KINDS.pigeon.walk * 2.5 * DT + .02); if (!b.stride) assert.equal(way, 0); }); before = f.birds.map(b => [b.x, b.z]); });
});

test('somebody who strolls past moves them aside, somebody who runs at them makes all of them fly', () => {
  const calm = flock(); run(calm, 9, t => [{x: -9 + t * 1.3, y: 0, z: 9, speed: 1.3}]); assert.ok(!states(calm).fly, 'nine metres away nobody cares');
  const near = flock(); let aside = 0; run(near, 10, t => [{x: -7 + t * 1.3, y: 0, z: 0, speed: 1.3}], () => { aside = Math.max(aside, states(near).aside ?? 0); }); assert.ok(aside > 0);
  const wild = flock(); run(wild, 3, t => [{x: -9 + t * 4, y: 0, z: 0, speed: 4}]); assert.ok((states(wild).fly ?? 0) >= 13, JSON.stringify(states(wild)));
});

test('they circle over the roofs, never through the ground, and come down again when it is quiet', () => {
  const f = flock(); let high = 0, far = 0; run(f, 2.5, t => [{x: -7 + t * 4, y: 0, z: 0, speed: 4}]);
  run(f, 90, [], () => { for (const b of f.birds) { assert.ok(b.y >= 0 && [b.x, b.y, b.z, b.roll, b.pitch, b.beat, b.amp].every(Number.isFinite)); high = Math.max(high, b.y); far = Math.max(far, Math.hypot(b.x, b.z)); } });
  assert.ok(high > 8 && high < 30, `${high}`); assert.ok(far < 40, `${far}`); assert.ok(!states(f).fly && !states(f).land, JSON.stringify(states(f)));
  for (const b of f.birds) assert.ok(b.spread < .01 && b.y === 0);
});

test('a bird that flies low towards somebody goes round, not through', () => {
  let closest = 9;
  for (let i = 0; i < 48; i++) {
    const f = flock({count: 1, random: luck(i + 7)}), a = i / 48 * 2 * Math.PI, [b] = f.birds; f.rise(b, null); Object.assign(b, {x: 0, y: .7, z: 0, vx: Math.sin(a) * 5, vy: .5, vz: Math.cos(a) * 5, heading: a});
    const x = Math.sin(a) * 1.9, z = Math.cos(a) * 1.9; let least = 9;
    for (let k = 0; k < 40; k++) { f.update(1 / 60, [{x, y: 0, z, speed: 0}]); if (b.y < 1.75) least = Math.min(least, Math.hypot(b.x - x, b.z - z)); }
    closest = Math.min(closest, least);
  }
  assert.ok(closest > .28, `${closest.toFixed(2)} m from the middle of somebody`);
});

test('they do not come down at the feet of somebody who stands there', () => {
  const f = flock({reach: 5}), one = [{x: 0, y: 0, z: 0, speed: 0}], was = []; let landed = 0;
  for (let round = 0; round < 6; round++) {
    run(f, 1.5, [{x: 0, y: 0, z: 0, speed: 5}]); f.birds.forEach((b, i) => { was[i] = b.state; });
    run(f, 45, one, () => f.birds.forEach((b, i) => { if (was[i] === 'land' && b.state === 'stand') { landed++; assert.ok(Math.hypot(b.x, b.z) > 1.1, `down at ${Math.hypot(b.x, b.z).toFixed(2)} m`); } was[i] = b.state; }));
  }
  assert.ok(landed > 40, `${landed}`);
});

test('they do not fly into walls', () => { // a yard between walls of twelve metres
  const wall = 9, clear = (a, b) => ![0, .25, .5, .75, 1].some(t => Math.abs(a.x + (b.x - a.x) * t) > wall && a.y + (b.y - a.y) * t < 12), f = flock({clear, reach: 5, free: (x, z) => Math.hypot(x, z) < 8.5}); let inWall = 0, steps = 0;
  run(f, 70, t => (t < 2 ? [{x: -6 + t * 4, y: 0, z: 0, speed: 4}] : []), () => { for (const b of f.birds) { steps++; if (Math.abs(b.x) > wall + .3 && b.y < 11.5) inWall++; } });
  assert.ok(inWall / steps < .004, `${inWall} of ${steps}`);
});

test('by night they are gone, in the morning they come back', () => {
  const f = flock(); f.active = true; run(f, 5); for (let i = 0; i < 40 / DT; i++) f.update(DT, [], false); assert.equal(states(f).gone, 14);
  for (let i = 0; i < 60 / DT; i++) f.update(DT, [], true); assert.ok(!states(f).gone && !states(f).fly, JSON.stringify(states(f)));
  assert.equal(states(flock({active: false})).gone, 14);
});

test('a long or a short step does no harm', () => {
  for (const dt of [1e-4, .1]) { const f = flock(); for (let i = 0; i < 600; i++) f.update(dt, i % 200 < 50 ? [{x: 0, y: 0, z: 0, speed: 4}] : []); for (const b of f.birds) assert.ok([b.x, b.y, b.z, b.roll, b.pitch, b.heading].every(Number.isFinite) && b.y >= 0 && b.y < 40); }
});

test('gulls in the wind fly as they look, softly, and stay over the water', async () => {
  const ring = {at: [0, 0], round: 24, high: 15, turn: 1, phase: 2}, a = {}, b = {};
  for (let t = 1000; t < 1200; t += .5) {
    soar(ring, t, DT, a); soar(ring, t + .05, DT, b); const way = Math.atan2(b.x - a.x, b.z - a.z), speed = Math.hypot(b.x - a.x, b.z - a.z) / .05;
    assert.ok(Math.abs(Math.sin((way - a.heading) / 2)) < .03, 'flies sideways'); assert.ok(speed > 5 && speed < 10); assert.ok(a.y > 11 && a.y < 19 && Math.abs(a.roll) < .6);
  }
});

test('boats keep to the open sea, clear of land, piers and each other’s shape', () => {
  for (const c of [...COURSES, FERRY]) for (let t = 0; t < 4000; t += 7) {
    const {x, z, heading} = sail(c, t), long = c === FERRY ? 60 : 9; assert.ok([x, z, heading].every(Number.isFinite));
    assert.ok(!inside([x, z], plan.coast) && onLine([x, z], plan.coast, true).far > 60 + long, `on land at ${x.toFixed()}, ${z.toFixed()}`);
    for (const p of plan.piers) assert.ok(onLine([x, z], [p.from, p.to]).far > 40 + long, `${p.id} at ${x.toFixed()}, ${z.toFixed()}`);
    const next = sail(c, t + .2), way = Math.atan2(next.x - x, next.z - z); assert.ok(Math.abs(Math.sin((way - heading) / 2)) < .02, 'the bow goes first');
  }
});

test('smoke comes out of chimneys, inside the house they belong to', () => {
  const houses = plan.plots.filter(p => designOf(p).style?.roof === 'hip'), ground = (x, z) => plan.land.height(x, z) + .14; assert.ok(houses.length > 50);
  for (const p of houses) { const [x, y, z] = chimney(p, ground); assert.ok(inside([x, z], p.poly), p.id); assert.ok(y > ground(x, z) + 6 && y < ground(x, z) + 40); }
  assert.ok(houses.filter(p => burns(p, 19)).length > houses.filter(p => burns(p, 13)).length && houses.some(p => burns(p, 13)));
});

test('a bird is light enough and whole', () => {
  for (const kind of ['pigeon', 'gull']) {
    const g = birdGeometry(kind), {position, fly, normal, flyNormal, look} = g.attributes; assert.ok(g.index.count / 3 < 700);
    for (const a of [position, fly, normal, flyNormal, look]) { assert.equal(a.count, position.count); assert.ok(a.array.every(Number.isFinite)); }
    let low = 9, wide = 0; for (let i = 0; i < position.count; i++) { low = Math.min(low, position.getY(i)); wide = Math.max(wide, Math.abs(fly.getX(i))); }
    assert.ok(low > -.002 && low < .002, `feet at ${low}`); assert.ok(wide > (kind === 'gull' ? .6 : .3));
  }
});

test('the kept heights of the ground are the real ones', () => {
  const floor = floorOf(plan.ground); let worst = 0;
  for (let i = 0; i < 6000; i++) { const x = plan.box[0] + (plan.box[2] - plan.box[0]) * ((i * .61803) % 1), z = plan.box[1] + (plan.box[3] - plan.box[1]) * ((i * .7548) % 1); worst = Math.max(worst, Math.abs(floor(x, z) - plan.ground(x, z))); }
  assert.ok(worst < .08, `${worst.toFixed(3)} m off`);
});
