// What is heard where: the mix of the town, what feet stand on, and when they touch the ground.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {makePlan} from '../../src/city/plan/plan.js';
import {turns} from '../../src/city/sound/cars.js';
import {heard} from '../../src/city/sound/desk.js';
import {Feet} from '../../src/city/sound/feet.js';
import {busy, hush, Places, singing, talking, wind} from '../../src/city/sound/places.js';

const plan = makePlan(1), places = new Places(plan), spot = id => plan.places.find(p => p.id === id).at, beds = ([x, z], hour, more) => places.beds(places.around(x, z), hour, more), loudest = b => Object.entries(b).filter(([k]) => !['birds', 'gulls'].includes(k)).sort((p, q) => q[1] - p[1])[0][0];

test('every bed stays between silent and full, everywhere and at every hour', () => {
  const [x0, z0, x1, z1] = plan.box;
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
    const a = places.around(x0 - 40 + (x1 - x0 + 80) * i / 12, z0 - 40 + (z1 - z0 + 80) * j / 12);
    for (let hour = 0; hour <= 24; hour += 3) for (const gust of [0, 1]) for (const [id, v] of Object.entries(places.beds(a, hour, {gust, rain: gust, high: gust * 60}))) assert.ok(v >= 0 && v <= 1, `${id} ${v} at ${hour}`);
  }
});

test('places sound like themselves', () => {
  assert.equal(loudest(beds(spot('pier'), 14)), 'sea');
  assert.equal(loudest(beds(spot('lighthouse'), 3)), 'sea');
  assert.equal(loudest(beds([-266, -17], 13)), 'market_murmur');
  assert.ok(beds([-90, 16], 14).fountain > .9 && beds([200, -73], 14).fountain === 0);
  assert.ok(beds(spot('lake'), 23).crickets > .4 && beds(spot('lake'), 14).crickets === 0 && beds(spot('pier'), 23).crickets < .1);
  assert.ok(beds(spot('lake'), 6.5).birds > .5 && beds(spot('lake'), 1).birds === 0);
  assert.ok(beds(spot('beach'), 12).gulls > .3 && beds(spot('fountain'), 12).gulls === 0);
  assert.ok(beds(spot('museum'), 14).sea === 0);
});

test('the day has its course, and nothing jumps', () => {
  for (const curve of [busy, hush, singing, talking]) {
    assert.ok(Math.abs(curve(0) - curve(24)) < 1e-9);
    for (let i = 0; i < 480; i++) assert.ok(Math.abs(curve((i + 1) / 20) - curve(i / 20)) < .08);
  }
  assert.ok(busy(18) > busy(3) * 5 && hush(23) === 1 && hush(12) === 0);
  for (let t = 0; t < 400; t += .5) assert.ok(wind(t) >= 0 && wind(t) <= 1 && Math.abs(wind(t + .5) - wind(t)) < .2);
});

test('walking from one place to another changes the beds softly', () => {
  const [a, b] = [spot('fountain'), spot('beach')]; let last = null;
  for (let i = 0; i <= 400; i++) { // about 85 centimetres a step
    const now = beds([a[0] + (b[0] - a[0]) * i / 400, a[1] + (b[1] - a[1]) * i / 400], 14);
    if (last) for (const id in now) assert.ok(Math.abs(now[id] - last[id]) < .2, `${id} jumps from ${last[id]} to ${now[id]} at ${i}`);
    last = now;
  }
});

test('rain covers the rest', () => {
  const dry = beds([-266, -17], 13), wet = beds([-266, -17], 13, {rain: 1});
  assert.equal(wet.rain, 1); assert.ok(wet.market_murmur < dry.market_murmur * .3 && wet.birds <= dry.birds * .3);
});

test('what feet stand on', () => {
  const under = (x, z, y = plan.ground(x, z)) => places.under(x, y, z), path = plan.paths[0].line[1];
  assert.equal(under(...spot('fountain')), 'stone');
  assert.equal(under(...spot('pier')), 'wood');
  assert.equal(under(...path), 'sand');
  assert.equal(under(38, 352), 'sand');
  let z = 352; while (plan.ground(38, z) > plan.sea - .1) z += .5; assert.equal(under(38, z), 'water', 'wading');
  const lawn = plan.things.find(t => t.kind === 'bigtree').at; assert.equal(under(...lawn), 'grass');
  assert.equal(under(...lawn, plan.ground(...lawn) + 2), 'stone', 'on top of something');
  const [u, w] = plan.things.find(t => t.kind === 'pitch').at; assert.equal(under(u + 5, w, plan.ground(u + 5, w) + 1.4), 'grass', 'the turf of the pitch lies on a bank');
  assert.equal(new Places(plan, () => .5).under(38, .5, 352), 'sand', 'the ground that is drawn counts');
});

test('feet are heard when they touch, once each, and only then', () => {
  const feet = new Feet(), mover = {clock: .2, speed: 1.4, state: 'move', up: 0, turn: 0}, got = [];
  for (let i = 0; i < 300; i++) { mover.clock = (mover.clock + .9 / 60) % 1; const s = feet.read(mover); if (s) got.push([s.what, mover.clock]); }
  assert.ok(got.length >= 8 && got.length <= 10, String(got.length));
  for (let i = 0; i < got.length; i++) { const [what, clock] = got[i]; assert.ok(what === 'left' ? clock < .03 : Math.abs(clock - .5) < .03, `${what} at ${clock}`); if (i) assert.notEqual(what, got[i - 1][0]); }
  mover.speed = 0; for (let i = 0; i < 60; i++) assert.equal(feet.read(mover), null);
  mover.state = 'air'; mover.up = .4; assert.equal(feet.read(mover), null, 'only a step down'); mover.state = 'move'; feet.read(mover);
  mover.state = 'air'; mover.up = 3; assert.equal(feet.read(mover)?.what, 'jump'); assert.equal(feet.read(mover), null);
  mover.state = 'move'; assert.equal(feet.read(mover)?.what, 'land');
});

test('an engine turns faster with speed and gas, changes gear, and never stops or howls', () => {
  let shifts = 0; for (let v = 0; v <= 40; v += .25) { const now = turns(v, .6); assert.ok(now > 800 && now < 3800, `${now} at ${v}`); if (v > 1 && now < turns(v - .25, .6)) shifts++; }
  assert.ok(shifts >= 4 && turns(0, 0) < turns(0, 1) && turns(0, 0) < turns(6, .5));
});

test('sounds fade with distance and lie on their side', () => {
  const ear = {x: 0, y: 1.6, z: 0, heading: 0}, at = (x, z) => heard({x, y: 1.6, z}, ear, {near: 3, reach: 60});
  assert.ok(at(0, 2).gain > at(0, 10).gain && at(0, 10).gain > at(0, 40).gain && at(0, 61).gain === 0);
  assert.ok(at(-8, 0).pan > .3 && at(8, 0).pan < -.3 && Math.abs(at(0, 8).pan) < .01, 'the right of somebody who looks along +z is -x');
  assert.ok(heard({x: 0, y: 1.6, z: 9}, ear, {near: 3, reach: 60, wall: 1}).dull < at(0, 9).dull);
});

test('the file of sounds is whole, and everything in it has an author and a licence', () => {
  const bytes = readFileSync(new URL('../../public/city/sounds/sounds.paks', import.meta.url)), long = bytes.readUInt32LE(0), head = JSON.parse(bytes.subarray(4, 4 + long)), credits = new Map(JSON.parse(readFileSync(new URL('../../public/city/sounds/credits.json', import.meta.url))).map(c => [c.id, c])), from = (4 + long + 3) & ~3;
  assert.ok(Object.keys(head).length >= 50 && bytes.length < 2e6);
  for (const [id, [offset, size]] of Object.entries(head)) {
    const a = bytes[from + offset], b = bytes[from + offset + 1]; assert.ok(a === 0xff && (b & 0xe0) === 0xe0 || bytes.toString('latin1', from + offset, from + offset + 3) === 'ID3', `${id} is no mp3`); assert.ok(from + offset + size <= bytes.length);
    const c = credits.get(id); assert.ok(c?.author && /^(CC0|CC-BY|CC BY|MIT|Public domain|own)/i.test(c.licence), `${id}: ${c?.licence}`);
  }
});

test('a door opens once before one gets in and once before one gets out, and a ball is heard when it is touched, not as a drum roll', async () => {
  globalThis.localStorage ??= {getItem: () => null, setItem() {}};
  const {Sound} = await import('../../src/city/sound/sound.js'), play = {state: 'walk', mode: {}, at: {x: 0, y: 0, z: 0}}, sound = new Sound({play, solids: {ray: () => 1}}), heardOf = [], notes = []; sound.play = id => { heardOf.push(id); return {}; }; sound.note = f => notes.push(f); sound.sounds.set('car_door_open', {}); sound.sounds.set('step_grass_2', {});
  const go = (state, mode, n = 5) => { Object.assign(play, {state, mode}); for (let i = 0; i < n; i++) sound.doors(); };
  go('walk', {}); go('drive', {step: 'walk'}); assert.equal(heardOf.length, 0); go('drive', {step: 'walk', wait: .1}); assert.equal(heardOf.length, 1);
  go('drive', {step: 'drive', asked: 0, car: {speed: 9}}); go('drive', {step: 'drive', asked: .1, car: {speed: 9}}); assert.equal(heardOf.length, 1, 'not while it still rolls'); go('drive', {step: 'drive', asked: .4, car: {speed: .5}}); assert.deepEqual(heardOf, ['car_door_open', 'car_door_open']);
  sound.desk = {context: {currentTime: 1}}; for (let i = 0; i < 20; i++) { sound.desk.context.currentTime += .02; sound.single({id: 'ball', at: [1, 0, 1], volume: .7}); } assert.ok(notes.length >= 2 && notes.length <= 4, `${notes.length}`);
  notes.length = 0; sound.desk.context.currentTime = 9; sound.single({id: 'ball', at: [90, 0, 1], volume: 1}); assert.equal(notes.length, 0, 'too far away');
});

test('a bus that comes to a stand lets out its air once', async () => {
  const {Cars} = await import('../../src/city/sound/cars.js'), told = [], bus = {kind: 'bus', x: 5, y: 0, z: 0, speed: 9}, car = {kind: 'suv', x: 8, y: 0, z: 0, speed: 9}, cars = new Cars({play: () => null, behindWall: () => 0, echo: 0, single: s => told.push(s.id)}), go = (speed, n) => { bus.speed = car.speed = speed; for (let i = 0; i < n; i++) cars.update(.05, [bus, car], {x: 0, y: 1.6, z: 0, heading: 0}, null); };
  go(9, 5); go(1, 5); assert.equal(told.length, 0); go(0, 40); assert.deepEqual(told, ['bus_door_air']); go(1, 3); go(0, 5); assert.equal(told.length, 1); go(5, 3); go(0, 3); assert.equal(told.length, 2);
});
