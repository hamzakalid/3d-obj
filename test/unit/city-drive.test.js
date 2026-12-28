import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {randomOf} from '../../src/city/people/passers.js';
import {inside, onLine} from '../../src/city/plan/flat.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {dryLand, Handling} from '../../src/city/traffic/handling.js';

const SALOON = {long: 4.66, wide: 1.86, high: 1.44, front: 1.38, base: 2.7}, VAN = {long: 5.35, wide: 1.97, high: 1.97, front: 1.75, base: 3.45}, COMPACT = {long: 3.59, wide: 1.55, high: 1.44, front: 1.1, base: 2.2};
const flat = () => new Solids(() => 0), plan = makePlan(1), dry = dryLand(plan, {inside, onLine});
const drive = (car, seconds, hands, more, see = () => {}) => { for (let t = 0; t < seconds; t += 1 / 30) { car.update(1 / 30, hands, more); see(car); } return car; };
/** How far a car reaches into walls: its own outline against theirs. */
function depth(car, solids) {
  const dx = Math.sin(car.heading), dz = Math.cos(car.heading), P = {x: 0, y: 0, z: 0}; let most = 0;
  for (const [f, a] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [.5, 1], [.5, -1], [-.5, 1], [-.5, -1]]) {
    const u = f * (car.size.long / 2 - .1), v = a * (car.size.wide / 2 - .1); P.x = car.x + dx * u + dz * v; P.z = car.z + dz * u - dx * v; P.y = car.y; const {x, z} = P;
    solids.move(P, 0, 0, {r: .02, tall: 1.4, step: .3}); most = Math.max(most, Math.hypot(P.x - x, P.z - z));
  }
  return most;
}

/** The houses of the plan as walls, its trees and lamps as posts, its parked cars as boxes. */
function town() {
  const solids = new Solids((x, z) => plan.ground(x, z));
  for (const {poly, use} of plan.plots) if (!/park|square|green/.test(use)) solids.add({outline: poly, from: -50, to: 90});
  for (const {kind, at} of plan.things) if (/tree|lamp|sign|light|bollard/.test(kind)) solids.add({at, r: .16, from: -50, to: 90});
  for (const {at, turn} of plan.parked) { const s = Math.sin(turn), c = Math.cos(turn); solids.add({outline: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, a]) => [at[0] + s * f * 2.2 + c * a * .92, at[1] + c * f * 2.2 - s * a * .92]), from: -50, to: 90}); }
  return solids;
}

test('gas, brakes and top speed', () => {
  const car = new Handling(flat(), SALOON).put(0, 0, 0, 0);
  drive(car, 4, {gas: 1}); assert.ok(car.speed > 12 && car.speed < 19, `after 4 seconds ${car.speed}`);
  drive(car, 14, {gas: 1}); assert.ok(car.speed > 23 && car.speed <= 25.01, `top ${car.speed}`);
  const z = car.z; drive(car, 5, {brake: 1, gas: 0}); assert.ok(car.z - z < 45, `stops within ${car.z - z} m`);
  drive(car, 4, {brake: 1}); assert.ok(car.speed < -4 && car.speed > -6, 'then goes backwards');
  drive(car, 5, {}); assert.ok(Math.abs(car.speed) < .01, 'and rolls out');
  assert.ok(Math.abs(car.x) < 1e-6, 'straight ahead all the time');
});

test('steers to the side one asks for, calmer when fast', () => {
  const radius = (speed, top) => { const car = new Handling(flat(), SALOON).put(0, 0, 0, 0); car.speed = speed; drive(car, 1, {gas: .6, x: 1}, {top}); const h = car.heading, v = car.speed; drive(car, 1, {gas: .6, x: 1}, {top}); assert.ok(car.x < 0, 'right of north-looking is -x'); return Math.abs((v + car.speed) / 2 / (car.heading - h)); };
  const slow = radius(4, 4), fast = radius(22, 22);
  assert.ok(slow < 6.5, `slow: ${slow} m`); assert.ok(fast > 45 && fast < 110, `fast: ${fast} m`);
});

test('the hand brake lets it slide, and it comes back', () => {
  const car = new Handling(flat(), SALOON).put(0, 0, 0, 0); car.speed = 16; let most = 0;
  drive(car, 1.2, {x: 1, hand: true}, {}, c => { most = Math.max(most, Math.abs(c.side)); });
  assert.ok(most > 1.5, `slides at ${most}`);
  drive(car, 1, {gas: .4}); assert.ok(Math.abs(car.side) < .1);
});

test('walls stop it, softly, and it never ends inside one', () => {
  for (const size of [SALOON, VAN, COMPACT]) for (const angle of [0, .3, .8, 1.2]) for (const speed of [3, 12, 25]) {
    const solids = flat(); solids.add({outline: [[-60, 20], [60, 20], [60, 30], [-60, 30]]});
    const car = new Handling(solids, size).put(0, 0, 0, angle); car.speed = speed;
    drive(car, 4, {gas: 1}, {}, c => { const d = depth(c, solids); assert.ok(d < .07, `${speed} m/s at ${angle}: ${d} m deep`); });
    if (angle > .7) assert.ok(car.speed > 3, `slides along (${car.speed})`);
  }
});

test('posts and the corners of houses do not get into its side', () => {
  const rng = randomOf(4);
  for (let k = 0; k < 60; k++) {
    const solids = flat(); solids.add({at: [0, 12], r: .12}); solids.add({outline: [[4, 9], [14, 10], [13, 20], [5, 19]]});
    const car = new Handling(solids, SALOON).put(rng() * 6 - 3, 0, 0, rng() * .8 - .4); car.speed = 4 + rng() * 16;
    const x = rng() * 2 - 1; drive(car, 3, {gas: 1, x}, {}, c => { const p = c.pierced(Math.sin(c.heading), Math.cos(c.heading)); assert.ok(!p || p.deep < .07, `${p?.deep}`); });
  }
});

test('always gets out of a corner again', () => {
  const rng = randomOf(9);
  for (let k = 0; k < 40; k++) {
    const solids = flat(); solids.add({outline: [[-10, 10], [30, 10], [30, 12], [-10, 12]]}); solids.add({outline: [[8, -30], [10, -30], [10, 12], [8, 12]]});
    const car = new Handling(solids, SALOON).put(2, 0, 2, rng() * 1.6); drive(car, 3, {gas: 1, x: rng() * 2 - 1});
    car.speed = 0; const x = car.x, z = car.z; drive(car, 3, {brake: 1});
    assert.ok(Math.hypot(car.x - x, car.z - z) > 5, `backwards out of the corner: ${Math.hypot(car.x - x, car.z - z)} m`);
  }
});

test('ten minutes of wild driving through the town: never in a house, never in the sea', () => {
  const rng = randomOf(2), solids = town(), car = new Handling(solids, SALOON, dry), lane = plan.lanes.find(l => l.junction === undefined && l.length > 80);
  const [x, z] = lane.line[1], [x2, z2] = lane.line[2]; car.put(x, plan.ground(x, z), z, Math.atan2(x2 - x, z2 - z));
  let hands = {}, left = 0, deepest = 0, wet = 0, km = 0, still = 0, longest = 0;
  for (let t = 0; t < 600; t += 1 / 30) {
    if ((left -= 1 / 30) <= 0) { left = .5 + rng() * 2; const back = Math.abs(car.speed) < .5 ? Boolean(hands.gas) : rng() < .12; // whoever stands tries the other way
      hands = {gas: back ? 0 : .5 + rng() * .5, brake: back ? 1 : 0, x: (rng() * 2 - 1) * (rng() < .5 ? .25 : 1), hand: rng() < .06}; }
    car.update(1 / 30, hands, {top: 20}); km += Math.abs(car.speed) / 30 / 1000;
    deepest = Math.max(deepest, depth(car, solids)); if (!dry(car.x, car.z)) wet++;
    still = Math.abs(car.speed) < .1 ? still + 1 / 30 : 0; longest = Math.max(longest, still);
  }
  assert.ok(km > 2, `drove ${km} km`); assert.ok(deepest < .12, `${deepest} m into something`); assert.equal(wet, 0); assert.ok(longest < 6, `stood for ${longest} s`);
});

test('people at the side of the road do not hold it up', () => {
  const car = new Handling(flat(), SALOON).put(0, 0, 0, 0), people = Array.from({length: 12}, (_, i) => ({x: i % 2 ? 1.9 : -2.2, z: 4 + i * 5, dx: 0, dz: -1, speed: 1.3}));
  drive(car, 4, {gas: 1}, {people}); assert.ok(car.z > 25, `${car.z} m in 4 seconds`);
});

test('nobody is run over, whatever the driver does', () => {
  const rng = randomOf(7);
  for (let k = 0; k < 150; k++) {
    const car = new Handling(flat(), rng() < .5 ? SALOON : VAN).put(0, 0, 0, 0); car.speed = rng() * 25;
    const people = Array.from({length: 4}, () => { const a = rng() * 6.3; return {x: rng() * 10 - 5, z: 8 + rng() * 45, dx: Math.sin(a), dz: Math.cos(a), speed: rng() < .4 ? 0 : 1.4}; }), x = (rng() * 2 - 1) * .5, back = rng() < .2;
    if (back) { car.speed = -5; for (const p of people) p.z = -p.z; }
    for (let t = 0; t < 5; t += 1 / 30) {
      for (const p of people) { const d = Math.hypot(p.x - car.x, p.z - car.z); if (d > 4.5) { p.x += p.dx * p.speed / 30; p.z += p.dz * p.speed / 30; } } // whoever is next to a car waits
      const was = people.map(p => car.touches(p)); car.update(1 / 30, back ? {brake: 1, x} : {gas: 1, x}, {people});
      people.forEach((p, i) => assert.ok(car.touches(p) <= Math.max(.02, was[i] + .001), `${k}: touched at ${car.speed} m/s by ${car.touches(p)}`));
    }
  }
});
