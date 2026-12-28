// Where the things of the town stand: the same for everybody, on the ground, out of the houses, with seats one can reach.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePak} from '../../src/lib/pak.js';
import {Solids} from '../../src/city/core/solids.js';
import {inside, nearest} from '../../src/city/plan/flat.js';
import {doorOf} from '../../src/city/plan/parcels.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {softShores} from '../../src/city/world/shores.js';
import {placeAll} from '../../src/city/world/things/place.js';

const file = readFileSync(new URL('../../public/city/things/things.pak', import.meta.url)), pak = await parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const plan = softShores(makePlan()), town = placeAll(plan, pak.meta.models), solids = new Solids(plan.ground);
for (const s of town.solids) solids.add(s);

test('everybody gets the same town', () => {
  const again = placeAll(softShores(makePlan()), pak.meta.models);
  assert.deepEqual(again.items, town.items);
  assert.deepEqual(again.seats, town.seats);
});

test('every kind of the plan is there', () => {
  const kinds = ['lamp', 'lampold', 'walllamp', 'bench', 'bin', 'busstop', 'kiosk', 'stall', 'boat', 'light', 'table', 'parasol'], many = plan.things.filter(t => kinds.includes(t.kind)).length;
  assert.ok(town.items.length > many);
  for (const i of town.items) { assert.ok(pak.meta.models[i.model], i.model); assert.ok([i.x, i.y, i.z, i.size, ...i.turn, i.paint, i.seed].every(Number.isFinite), i.model); assert.ok(i.size > .1 && i.size < 4, `${i.model} ${i.size}`); }
});

test('on a bench there is room between two people and beside the arm rests', () => {
  const benches = Map.groupBy(town.seats.filter(s => s.kind === 'bench' && s.rests.length), s => s.id.split('-')[0]);
  assert.ok(benches.size > 50, `${benches.size} benches with arm rests`);
  for (const [id, seats] of benches) {
    assert.ok(seats.every(({rests}) => rests.every(({x}) => Math.abs(x) >= .33)), `${id}: an arm rest is too near`);
    if (seats.length > 1) assert.ok(Math.hypot(seats[0].at[0] - seats[1].at[0], seats[0].at[2] - seats[1].at[2]) > .62, `${id}: two sit too near to each other`);
  }
});

test('seats have their own names, the right height and free ground in front', () => {
  assert.equal(new Set(town.seats.map(s => s.id)).size, town.seats.length);
  let blocked = 0;
  for (const {at: [x, y, z], heading, id} of town.seats) {
    const high = y - plan.ground(x, z);
    assert.ok(high > .3 && high < .65, `${id} ${high}`);
    const fx = x + Math.sin(heading) * .45, fz = z + Math.cos(heading) * .45;
    if (solids.floor(fx, fz, y + 1.4) > plan.ground(fx, fz) + .5) blocked++;
  }
  assert.ok(blocked < town.seats.length * .02, `${blocked} seats have something in front of them`);
});

test('no trunk, lamp, bench or hedge stands in a house', () => {
  const wrong = town.items.filter(i => i.model !== 'lamp_wall' && plan.plots.some(p => Math.abs(p.poly[0][0] - i.x) < 80 && inside([i.x, i.z], p.poly)));
  assert.deepEqual(wrong.map(i => `${i.model} ${i.x.toFixed(1)} ${i.z.toFixed(1)}`), []);
});

test('crossings, the quay and the gate of the mosque are free', () => {
  const {at} = plan.things.find(t => t.kind === 'mosque');
  for (const {model, x, z} of town.items) {
    if (/tree|lime|oak|pine|palm|cypress|olive|bed|planter/.test(model)) for (const c of plan.crossings) assert.ok(nearest([x, z], ...c.ends).far > c.wide / 2 + .3, `${model} on a crossing at ${x.toFixed(1)} ${z.toFixed(1)}`);
    assert.ok(!(Math.abs(x - at[0]) < 4 && z > at[1] + 14 && z < at[1] + 30), `${model} before the gate`);
  }
  const ways = plan.walks.edges.filter(e => e.kind === 'path' || e.kind === 'promenade');
  for (const {model, x, z} of town.items) if (/lime|oak|pine|palm|cypress|olive|bench|rock/.test(model)) for (const {line, half} of ways) for (let i = 1; i < line.length; i++) assert.ok(nearest([x, z], line[i - 1], line[i]).far > Math.min(.6, half), `${model} in the middle of a path at ${x.toFixed(1)} ${z.toFixed(1)}`);
  assert.deepEqual(town.items.filter(i => /rock/.test(i.model) && i.x > -416 && i.x < -400 && i.z > -180 && i.z < 260), []);
});

test('lanterns on walls hang on a wall', () => {
  for (const i of town.items.filter(i => i.model === 'lamp_wall')) { const d = Math.min(...plan.plots.flatMap(p => p.poly.map((a, k) => nearest([i.x, i.z], a, p.poly[(k + 1) % p.poly.length]).far))); assert.ok(d < .02, `${d}`); }
});

test('one can walk to the door of every house with a garden', () => {
  for (const p of plan.plots.filter(p => p.lot)) {
    const {at, out} = doorOf(p), who = {x: at[0] + out[0] * 1.2, z: at[1] + out[1] * 1.2}; who.y = plan.ground(who.x, who.z);
    const from = {...who};
    for (let k = 0; k < 40; k++) { solids.move(who, out[0] * .2, out[1] * .2); who.y = plan.ground(who.x, who.z); }
    assert.ok(Math.hypot(who.x - from.x, who.z - from.z) > 6, `house at ${at.map(v => v.toFixed(0))}: ${Math.hypot(who.x - from.x, who.z - from.z).toFixed(1)} m`);
  }
});
