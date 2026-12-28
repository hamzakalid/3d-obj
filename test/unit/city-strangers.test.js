import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import {packLink} from '../../src/app/character.js';
import {Seats} from '../../src/city/core/seats.js';
import {Solids} from '../../src/city/core/solids.js';
import {Track} from '../../src/city/net/wire.js';
import {Strangers, decent} from '../../src/city/people/strangers.js';
import {Likenesses} from '../../src/city/people/likenesses.js';

/** People without pictures: what the crowd, the movements and the worker would do. */
function stage({pages = 3, answer = spec => (spec.name === 'broken' ? {error: 'broken'} : {figure: {sex: 'female', hip: .9, height: 1.7}})} = {}) {
  const city = {clock: {time: 100}, camera: {position: {x: 0, y: 1.6, z: 0}}, solids: new Solids(() => 0), seats: new Seats(), party: {others: new Map()}, told: [], tell(...a) { this.told.push(a); }};
  const cast = Array.from({length: 6}, (_, i) => ({sex: i % 2 ? 'male' : 'female', hip: .9, height: 1.7, rest: new Float32Array(66), fixed: true}));
  const crowd = {figures: [...cast], freePages: Array.from({length: pages}, (_, i) => i), people: new Set(), data: new Float32Array(9), most: 60,
    add(f) { this.freePages.pop(); return this.figures.push({...f, rest: new Float32Array(66)}) - 1; }, remove(n) { this.freePages.push(n); this.figures[n] = null; },
    spawn(number, mover) { if (this.people.size >= this.most) return null; const p = {number, figure: this.figures[number], mover, x: 0, y: 0, z: 0, heading: 0, here: 1, there: 1, plain: 0, lift: 0, bench: null, level: -1, hidden: false}; this.people.add(p); return p; }, leave(p) { assert.ok(this.people.delete(p), 'nobody leaves twice'); }};
  // hipZ: where the hips are at the beginning and at the end, in heights of the hips: from the feet to the seat and back.
  const clip = {duration: 1, loop: true, hipZ: [0, 0], shift: 0}, ways = {'sit-down': {...clip, hipZ: [.5, 0]}, 'stand-up': {...clip, hipZ: [0, .5]}}, asked = [];
  const need = id => (/-female|-male|walk|jog|run|idle|sit|stand|wave|dance|jump/.test(id) ? ways[id.replace(/-(fe)?male$/, '')] ?? clip : null);
  globalThis.Worker = class { postMessage(job) { asked.push(job); setTimeout(() => this.onmessage?.({data: {id: job.id, steps: {}, ...answer(job.spec)}})); } terminate() { this.gone = true; } };
  const people = {city, crowd, seen: new Map(), figures: cast, reader: {catalogues: {wear: []}, check: s => s}, likenesses: new Likenesses(crowd, need, {base: ''})}, strangers = people.strangers = new Strangers(people);
  const hear = (id, state) => { let one = city.party.others.get(id); if (!one) city.party.others.set(id, one = {id, name: id, track: new Track(.16), code: null, words: null}); one.code = state.c ?? one.code; one.track.push({p: [0, 0, 5], h: 0, m: 'walk', s: 0, t: city.clock.time, ...state}, city.clock.time); return one; };
  const go = async (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) { city.clock.time += dt; strangers.update(dt); for (const p of crowd.people) p.mover.update(dt); if (i % 10 === 0) await new Promise(r => setTimeout(r)); } };
  return {city, crowd, people, strangers, hear, go, need, asked};
}
const codeOf = async (spec = {}) => `p-${await packLink({text: '', seed: 1, choices: {}, spec: {gender: .2, wear: [], ...spec}})}`;

test('somebody new comes softly as a plain figure and then becomes who they are', async () => {
  const {people, crowd, hear, go} = stage(), code = await codeOf();
  hear('a', {c: code});
  await go(1); const own = people.seen.get('a');
  assert.ok(own.like.person.here < .1 && own.like.person.plain === 1, `${own.like.person.here} ${own.like.person.plain}`);
  for (let i = 0; i < 50 && !own.like.key; i++) await go(10); // unpacking takes as long as the computer likes
  await go(60);
  assert.ok(own.like.key && own.like.person.here === 1 && own.like.person.plain === 0);
  assert.equal(crowd.people.size, 1);
});

test('a person without a code, with a broken one or one that cannot be made stays somebody of the cast', async () => {
  const {people, hear, go} = stage(), broken = await codeOf({name: 'broken'});
  hear('a', {}); hear('b', {c: 'p-not-a-person'}); hear('c', {c: broken});
  await go(90);
  for (const id of 'abc') { const {like} = people.seen.get(id); assert.ok(like.done && !like.key && like.person.plain === 0 && like.person.here === 1, id); }
});

test('the nearest get the pages, the others keep a figure of the cast', async () => {
  const {people, city, crowd, hear, go} = stage({pages: 3}); const codes = await Promise.all(Array.from({length: 8}, (_, i) => codeOf({heightCm: 160 + i})));
  codes.forEach((c, i) => hear(`p${i}`, {c, p: [0, 0, 5 + i * 30]}));
  await go(200);
  const own = () => [...people.seen.values()].filter(o => o.like.key).map(o => o.id).sort().join();
  assert.equal(own(), 'p0,p1,p2');
  city.camera.position.z = 215; await go(900);
  assert.equal(own(), 'p5,p6,p7', 'who comes near is made');
  assert.equal(crowd.people.size, 8);
  assert.ok([...people.seen.values()].every(o => crowd.figures[o.like.person.number]), 'nobody wears a figure that is gone');
});

test('they walk on smoothly, come back and leave without anything left over', async () => {
  const {people, city, crowd, hear, go} = stage(), code = await codeOf(); let last = null, most = 0;
  hear('a', {c: code}); await go(30);
  for (let i = 0; i < 40; i++) {
    hear('a', {p: [i * .15, 0, 5], h: Math.PI / 2, s: 1.4, t: city.clock.time - (i % 3) * .03});
    for (let k = 0; k < 3; k++) { await go(1, .107 / 3); const {x} = people.seen.get('a').like.person; if (last !== null) most = Math.max(most, Math.abs(x - last)); last = x; }
  }
  assert.ok(last > 5 && most < .12, `${last} ${most}`);
  city.party.others.delete('a'); await go(5); hear('a', {c: code}); await go(80);
  assert.equal(crowd.people.size, 1);
  city.party.others.clear(); await go(80);
  assert.equal(crowd.people.size, 0); assert.equal(people.seen.size, 0); assert.equal(crowd.freePages.length, 2, 'the looks are kept for a return');
});

test('they take their seat, keep it for themselves and give it back', async () => {
  const {people, city, hear, go, need} = stage(), seat = {id: 't1-0', at: [2, .45, 6], heading: 1}; city.seats.add(seat);
  hear('a', {p: [2.4, 0, 6.2]}); await go(30);
  const own = people.seen.get('a'), {person: p} = own.like;
  hear('a', {p: [2, 0, 6], h: 1, m: 'sit', a: {k: 'seat', i: 't1-0'}});
  await go(60);
  assert.equal(city.seats.get('t1-0').by, 'a'); assert.equal(p.mover.state, 'sit');
  assert.ok(Math.abs(p.bench - .45) < .01 && Math.hypot(p.x - 2, p.z - 6) < .02, `${p.x} ${p.z}`);
  hear('a', {p: [2.4, 0, 6.3], h: 1, m: 'walk', a: null});
  // From the seat to one's feet without a jump: where the hips are drawn, frame by frame.
  const hips = () => { let z = 0, all = 0; for (const t of p.mover.tracks) if (!t.mask) { const {hipZ: [a, b], duration} = need(t.id); all += t.weight; z += t.weight * (t.z + .9 * (a + (b - a) * Math.min(1, t.time / duration))); } return [p.x + Math.sin(p.heading) * z / all, p.z + Math.cos(p.heading) * z / all]; };
  let most = 0, before = hips();
  for (let i = 0; i < 90; i++) { await go(1); const at = hips(); most = Math.max(most, Math.hypot(at[0] - before[0], at[1] - before[1])); before = at; }
  assert.ok(most < .1, `${most} m in one frame`);
  assert.equal(city.seats.get('t1-0').by, null); assert.equal(p.mover.state, 'move'); assert.equal(p.bench, null);
  assert.ok(Math.hypot(p.x - 2.4, p.z - 6.3) < .02);
  hear('a', {p: [2, 0, 6], h: 1, m: 'sit', a: {k: 'seat', i: 't1-0'}}); await go(60); hear('a', {p: [2.4, 0, 6.3], h: 1, m: 'walk', a: null}); await go(3);
  assert.equal(p.mover.state, 'rising'); city.party.others.clear(); await go(40); assert.equal(people.seen.size, 0); // gone from the town while getting up
  hear('b', {a: {k: 'seat', i: 'nowhere'}}); await go(40); assert.equal(people.seen.get('b').like.person.mover.state, 'sit'); // a seat that is not there: they sit where they are
});

test('who moves up in a cabin of the big wheel slides over and does not stand up', async () => {
  const {people, city, hear, go} = stage(); city.world = {sights: {wheel: {count: 18, seats: [{at: [0, .45, 0], heading: 0}, {at: [.54, .45, 0], heading: 0}]}, cabin: () => ({at: {x: 5, y: 9, z: 5}, heading: 0})}};
  hear('a', {p: [5, 9, 5]}); await go(20); hear('a', {p: [5, 9, 5], m: 'sit', a: {k: 'seat', i: 'wheel-7-0'}}); await go(60); const {person: p} = people.seen.get('a').like; let last = p.x, most = 0; assert.ok(Math.abs(p.x - 5) < .02 && p.mover.state === 'sit', `${p.x}`);
  hear('a', {p: [5.54, 9, 5], m: 'sit', a: {k: 'seat', i: 'wheel-7-1'}});
  for (let i = 0; i < 60; i++) { await go(1); most = Math.max(most, Math.abs(p.x - last)); last = p.x; assert.equal(p.mover.state, 'sit'); }
  assert.ok(Math.abs(p.x - 5.54) < .02 && most < .2, `${p.x} ${most}`);
});

test('nobody hangs in the air whose window was hidden in the middle of a jump', async () => {
  const {people, city, hear, go} = stage(); hear('a', {}); await go(20); hear('a', {p: [0, 1.1, 5], m: 'air'}); const one = city.party.others.get('a'); one.heard = city.clock.time; await go(20);
  const {person: p} = people.seen.get('a').like; assert.ok(p.y > .9, `${p.y}`);
  await go(90); assert.ok(p.y < .05, `${p.y}`); assert.notEqual(p.mover.state, 'air');
});

test('gestures begin when they are told and end with them', async () => {
  const {people, city, hear, go} = stage(); hear('a', {}); await go(20);
  hear('a', {g: {i: 'dance', t: 99}}); await go(30);
  const {mover} = people.seen.get('a').like.person; assert.equal(mover.state, 'act'); assert.equal(city.told.length, 1);
  const phase = () => mover.layers.find(l => l.id === 'dance' && l.goal).time % 1, off = () => { const d = Math.abs(phase() - (city.clock.time - 99) % 1); return Math.min(d, 1 - d); };
  mover.layers.find(l => l.id === 'dance').time += .4; hear('a', {g: {i: 'dance', t: 99}}); await go(90); assert.ok(off() < .06, `${off()}: everybody dances in time`);
  hear('a', {g: null}); await go(30); assert.equal(mover.state, 'move');
  hear('a', {g: {i: 'wave', t: 1}}); await go(20); assert.equal(city.told.length, 1, 'long ago');
  for (let i = 0; i < 30; i++) { hear('a', {g: {i: 'wave', t: city.clock.time + i * .001}}); await go(2); }
  assert.ok(city.told.length < 7, `${city.told.length} for a flood`);
});

test('names over heads: the nearest first, words for a while, hidden behind walls', async () => {
  const {people, city, strangers, hear, go} = stage(), wall = {outline: [[-3, 8], [3, 8], [3, 9], [-3, 9]], from: 0, to: 9};
  city.solids.add(wall); hear('far', {p: [0, 0, 20]}); hear('near', {p: [0, 0, 4]}).words = {text: 'Hello', t: 100.5}; await go(40);
  let list; for (let i = 0; i < 10; i++) { list = strangers.labels(); await go(5); }
  assert.deepEqual(list.map(l => [l.id, l.seen]), [['near', true], ['far', false]]);
  assert.equal(list[0].text, 'Hello'); assert.ok(list[0].at[1] > 1.6 && list[0].at[1] < 2.2);
  await go(200); assert.equal(strangers.labels()[0].text, null); assert.equal(strangers.labels()[0], list[0]);
});

test('strangers are always dressed for the street', async () => {
  const all = JSON.parse(await readFile(new URL('../../public/data/wear/index.json', import.meta.url))), ids = (wear, gender = 0) => decent({gender, wear}, all).wear.map(w => w.id);
  assert.deepEqual(ids([{id: 'boxers'}, {id: 'vest'}]), ['boxers', 'vest', 'shorts']);
  assert.deepEqual(ids([{id: 'boxers'}], 1), ['boxers', 'shorts']);
  assert.deepEqual(ids([{id: 'leggings'}, {id: 'long_sleeves'}]), ['leggings', 'long_sleeves']);
  assert.deepEqual(ids([{id: 'jeans'}]), ['jeans', 'tshirt']);
  assert.deepEqual(ids([{id: 'abaya'}]), ['abaya']);
  const shop = ids(all.map(i => ({id: i.id}))), of = slots => shop.filter(id => slots.includes(all.find(i => i.id === id).slot)).length; // nobody wears the whole shop
  assert.deepEqual([of(['full', 'suit', 'dress']), of(['top']), of(['outer']), of(['shoes']), of(['under'])], [1, 1, 1, 1, 3]);
  assert.deepEqual(ids(['shirt_denim', 'trousers_wool', 'rb_blazer_red', 'boxers', 'socks', 'shoes_black', 'beanie', 'sunglasses'].map(id => ({id}))).length, 8, 'and everybody all of what they chose');
  // Tight and in the colour of skin is as good as nothing; a wide dress in beige is a beige dress.
  for (const skin of ['#f1cdb4', '#d9a583', '#8d5a3c', '#4a2c1c']) assert.deepEqual(decent({gender: 0, wear: [{id: 'leggings', colors: {leggings: skin}}, {id: 'long_sleeves', colors: {shirt: skin}}, {id: 'dress_plain', colors: {dress: skin}}]}, all).wear, [{id: 'leggings'}, {id: 'long_sleeves'}, {id: 'dress_plain', colors: {dress: skin}}], skin);
  assert.deepEqual(decent({gender: 0, wear: [{id: 'leggings', colors: {leggings: '#1f3a7a'}}, {id: 'long_sleeves', colors: {shirt: '#ffffff'}}]}, all).wear.map(w => Object.values(w.colors)[0]), ['#1f3a7a', '#ffffff']);
});
