import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {crash, glass, gravel} from '../../src/city/sound/made.js';
import {Crashes, dent, DENTS} from '../../src/city/traffic/damage.js';
import {Handling} from '../../src/city/traffic/handling.js';
import {Knocks} from '../../src/city/traffic/knock.js';
import {Springs} from '../../src/city/traffic/springs.js';
import {Victims} from '../../src/city/traffic/victims.js';

const SALOON = {long: 4.66, wide: 1.86, high: 1.44, front: 1.38, base: 2.7};
/** Cars on a flat place, as traffic.js keeps them. */
function place() {
  const solids = new Solids(() => 0), traffic = {city: {solids}, cars: new Map(), dry: () => true, onFootBy: () => [], rock() {}, level(car) { car.dx = Math.sin(car.heading); car.dz = Math.cos(car.heading); }};
  const crashes = traffic.crashes = new Crashes(traffic);
  traffic.solid = (car, on) => { if (car.solid) { solids.remove(car.solid); car.solid = null; } if (on) { const {x, z, dx, dz, long, wide} = car; car.solid = solids.add({outline: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, a]) => [x + dx * f * long / 2 + dz * a * wide / 2, z + dz * f * long / 2 - dx * a * wide / 2]), from: -1, to: 1.4}); crashes.arm(car); } };
  const park = (id, x, z, heading) => { const car = {...SALOON, id, x, y: 0, z, heading, speed: 0, driver: null, lamps: {}, sway: {}}; traffic.level(car); traffic.cars.set(id, car); traffic.solid(car, true); return car; };
  return {solids, traffic, crashes, park};
}

test('a parked car that is hit is pushed on, dented where it was hit, and stands still again', () => {
  const {solids, traffic, crashes, park} = place(), other = park('a', 0, 14, 0), h = new Handling(solids, SALOON).put(0, 0, 0, 0), mine = {...SALOON, id: 'me', driver: 'me'}; traffic.cars.set('me', mine); h.speed = 15; let most = 0;
  for (let t = 0; t < 6; t += 1 / 30) { h.update(1 / 30, {brake: h.hit ? 1 : 0}); most = Math.max(most, crashes.own(mine, h)); crashes.update(1 / 30); }
  assert.ok(other.z > 15 && other.z < 30, `pushed to ${other.z}`); assert.equal(crashes.loose.size, 0); assert.ok(other.solid); assert.ok(most > 3);
  assert.ok(other.harm.dents[0].z < -2 && other.harm.dents[0].dz > .8, 'its tail is pushed in'); assert.ok(mine.harm.dents[0].z > 2 && mine.harm.dents[0].dz < -.8, 'our nose too');
  crashes.mend(other); assert.equal(other.harm, null);
});

test('dents stay few, on the car and not too deep', () => {
  const car = {...SALOON}; let seed = 1; const rng = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  assert.equal(dent(car, {ahead: 2, aside: 0, nx: 0, nz: -1, force: 1}), null);
  for (let i = 0; i < 200; i++) { const a = rng() * 6.3; dent(car, {ahead: rng() * 4 - 2, aside: rng() * 1.6 - .8, nx: Math.sin(a), nz: Math.cos(a), force: rng() * 25}); }
  assert.equal(car.harm.dents.length, DENTS); assert.ok(car.harm.all <= 1);
  for (const d of car.harm.dents) { assert.ok(Math.abs(d.x) <= .931 && Math.abs(d.z) <= 2.331 && d.deep <= .31, JSON.stringify(d)); assert.ok(Math.abs(d.x) > .92 || Math.abs(d.z) > 2.32, 'on its skin'); }
});

test('the body dives under the brakes, squats under gas, leans out of bends and comes to rest', () => {
  const lean = (pull, push, feet = [0, 0, 0, 0]) => { const s = new Springs(SALOON), sway = {}; for (let i = 0; i < 120; i++) s.step(1 / 30, feet, pull, push, {y: 0, slope: 0, tilt: 0}, sway); return sway; };
  const deg = 180 / Math.PI, dive = lean(-9.4, 0).pitch * deg, squat = lean(5, 0).pitch * deg, out = lean(0, 7).roll * deg;
  assert.ok(dive > 1.2 && dive < 4, `${dive}`); assert.ok(squat < -.6 && squat > -3, `${squat}`); assert.ok(out > 1.5 && out < 5.5, `${out}`); // left up in a bend to the left
  const s = new Springs(SALOON), sway = {}; let most = 0; for (let i = 0; i < 150; i++) { const up = i > 5 ? .14 : 0; s.step(1 / 30, [up, up, up, up], 0, 0, {y: up, slope: 0, tilt: 0}, sway); most = Math.max(most, Math.abs(sway.up)); } assert.ok(most > .02, `a kerb is felt: ${most}`); assert.ok(Math.abs(sway.up) < .002, 'and dies away');
});

test('made sounds are loud enough, never too loud, and die away', () => {
  for (const make of [crash, glass, gravel]) for (const rate of [24000, 32000]) { const data = make(rate, 2), most = data.reduce((a, v) => Math.max(a, Math.abs(v)), 0); assert.ok(data.every(Number.isFinite) && most > .4 && most <= .91); if (make !== gravel) assert.ok(Math.abs(data.at(-1)) < .02); }
});

test('fast cars hit whoever does not jump aside, slow ones stop, and nobody is hit beside the mosque', () => {
  const run = (speed, at, mosque = [900, 900]) => {
    const p = {id: 3, x: at[0], z: at[1], hp: 3, dx: 0, dz: 0, speed: 0}, told = [], passers = {people: [p], open: q => q.doing !== 'down' && q.hp > 0, strike(q, from, much) { q.hp -= much; q.doing = 'hurt'; return {dead: q.hp <= 0}; }, scare() { this.scared = true; return false; }};
    const handling = new Handling(new Solids(() => 0), SALOON).put(0, 0, 0, 0); handling.speed = speed;
    const victims = new Victims({handling, vehicle: SALOON, eye: {hit() {}}, play: {city: {plan: {places: [{id: 'mosque', at: mosque}]}, people: {passers}, tell: (...a) => told.push(a[0])}}});
    for (let t = 0; t < 3; t += 1 / 30) handling.update(1 / 30, {gas: speed > 8 ? 1 : .4}, {top: speed, people: victims.meet(passers.people, 1 / 30)});
    return {p, told, scared: passers.scared, v: handling.speed};
  };
  const fast = run(15, [0, 14]); assert.equal(fast.p.doing, 'hurt'); assert.ok(fast.scared, 'was warned'); assert.ok(fast.told.includes('struck')); assert.ok(fast.v > 8, 'the car goes on');
  assert.equal(run(5, [0, 14]).p.doing, undefined, 'stops when slow'); assert.equal(run(15, [0, 22], [0, 30]).p.doing, undefined, 'stops beside the mosque');
});

test('a bin rolls away, a lamp post falls only when it is hit hard', () => {
  const run = (model, speed) => {
    const solids = new Solids(() => 0), items = [{model, x: 0, y: 0, z: 12}], herd = {items, data: Float32Array.from([0, 0, 12, 1, 0, 0, 0, 1, 0, 0, 0, 0])}, traffic = {city: {solids, plan: {ground: () => 0}, tell() {}, world: {things: {herd}}}, seen: () => false}, knocks = new Knocks(traffic);
    solids.add({at: [0, 12], r: .2, from: -.5, to: 3, tag: 'thing'}); knocks.update(0); const h = new Handling(solids, SALOON).put(.3, 0, 0, 0); h.speed = speed;
    for (let t = 0; t < 5; t += 1 / 30) { h.update(1 / 30, {gas: .4}, {top: speed}); knocks.update(1 / 30); } const state = {z: h.z, count: solids.count, data: [...herd.data], rests: [...knocks.down].map(t => t.rests)};
    for (let t = 0; t < 110; t++) knocks.update(1); return {...state, after: solids.count, home: herd.data[2]};
  };
  const bin = run('bin', 10), post = run('lamp_street', 14), slow = run('lamp_street', 5);
  assert.ok(bin.z > 25 && bin.count === 0 && bin.data[2] > 13, JSON.stringify(bin)); assert.ok(Math.abs(bin.data[7] - Math.SQRT1_2) < .01 && bin.rests[0], 'lies'); assert.ok(bin.after === 1 && bin.home === 12, 'and stands again later');
  assert.ok(post.count === 0 && post.z > 14 && post.data[2] < 16); assert.ok(slow.count === 1 && slow.z < 11, 'holds'); assert.ok([...bin.data, ...post.data].every(Number.isFinite));
});
