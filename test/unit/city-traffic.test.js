import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {randomOf} from '../../src/city/people/passers.js';
import {mayWalk} from '../../src/city/plan/lanes.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {Flow} from '../../src/city/traffic/flow.js';
import {makeOf} from '../../src/city/traffic/kinds.js';

const plan = makePlan(1), about = JSON.parse(readFileSync(new URL('../../public/city/cars/cars.json', import.meta.url))).cars, make = () => makeOf(new Map(about.map(c => [c.id, c])));
const corners = c => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => { const f = a * c.long * .485, s = b * c.wide * .465; return [c.x + c.dx * f + c.dz * s, c.z + c.dz * f - c.dx * s]; });
/** Whether two boxes do not touch: there is a side with all of the other one beyond it. */
const apart = (P, Q) => [[P, Q], [Q, P]].some(([a, b]) => [0, 1].some(i => { const ex = a[i + 1][0] - a[i][0], ez = a[i + 1][1] - a[i][1], on = L => L.map(([x, z]) => z * ex - x * ez), p = on(a), q = on(b); return Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p); }));

/** People who cross the streets on the zebras when they may, and some who do not care. */
function crowd(count, viewer) {
  const rng = randomOf(3), near = plan.crossings.filter(c => Math.hypot(c.at[0] - viewer.x, c.at[1] - viewer.z) < 150);
  const start = (p, cars = []) => { do { const c = near[Math.floor(rng() * near.length)], [ax, az] = c.dir, way = rng() < .5 ? 1 : -1, along = p.wild ? rng() * 24 - 12 : (rng() - .5) * c.wide * .6; Object.assign(p, {crossing: c, dx: -az * way, dz: ax * way, left: c.half * 2 + 3, wait: 2 + rng() * 14, go: 1.2 + rng() * .4, speed: 0}); p.x = c.at[0] - p.dx * (c.half + 1.5) + ax * along; p.z = c.at[1] - p.dz * (c.half + 1.5) + az * along; } while (cars.some(k => Math.hypot(k.x - p.x, k.z - p.z) < k.long / 2 + 3)); }; // on free ground
  const people = Array.from({length: count}, (_, i) => { const p = {wild: i % 6 === 0}; start(p); return p; });
  const junctions = new Map(plan.junctions.map(j => [j.index, j]));
  return {people, step(dt, cars, time) {
    for (const p of people) {
      if (p.wait > 0 || p.left > p.crossing.half * 2 + 2 && !p.wild && !mayWalk(p.crossing, junctions.get(p.crossing.junction), time)) { p.wait -= dt; p.speed = 0; continue; }
      const threat = cars.some(c => { // nobody walks before a car that cannot stop, nor into one that stands
        const at = d => { const dx = p.x + p.dx * d - c.x, dz = p.z + p.dz * d - c.z; return [dx * c.dx + dz * c.dz, Math.abs(dz * c.dx - dx * c.dz)]; }, [f, o] = at(0), [g, q] = at(.6);
        return c.speed > .4 && f > -c.long / 2 - .5 && f < c.long / 2 + 1 + c.speed * 2.2 && o < 3.2 || Math.abs(g) < c.long / 2 + .3 && q < c.wide / 2 + .3;
      });
      if (threat && (p.stood = (p.stood ?? 0) + dt) > 12) { p.stood = 0; start(p, cars); continue; }
      p.speed = threat ? 0 : p.go; p.x += p.dx * p.speed * dt; p.z += p.dz * p.speed * dt; p.left -= p.speed * dt; if (p.left < 0) start(p, cars);
    }
  }};
}

test('ten minutes of traffic: no car through another one or through people, no jam that stays', () => {
  const flow = new Flow(plan, {around: 200}), viewer = {x: -40, z: 100}, {people, step} = crowd(60, viewer); let time = 500, km = 0, longest = 0;
  flow.resize(40, viewer, make(), () => {});
  assert.equal(flow.cars.length, 40);
  for (let i = 0; i < 12000; i++) {
    time += .05; step(.05, flow.cars, time); flow.update(.05, time, viewer, {people, seen: () => true});
    for (const c of flow.cars) { km += c.speed * .05 / 1000; longest = Math.max(longest, c.wait); assert.ok(Number.isFinite(c.x + c.z + c.heading)); }
    if (i % 5) continue;
    const boxes = flow.cars.map(corners);
    flow.cars.forEach((c, a) => {
      flow.cars.forEach((d, b) => { if (b > a && Math.hypot(c.x - d.x, c.z - d.z) < 14) assert.ok(apart(boxes[a], boxes[b]), `${c.model} and ${d.model} at ${time - 500} s`); });
      for (const p of people) { const dx = p.x - c.x, dz = p.z - c.z; assert.ok(i < 60 || c.speed < .3 || Math.abs(dx * c.dx + dz * c.dz) > c.long / 2 || Math.abs(dz * c.dx - dx * c.dz) > c.wide / 2, `somebody touched at ${c.speed} m/s`); }
    });
  }
  assert.ok(km > 40, `${km} km together`); assert.ok(longest < 120, `one stood for ${longest} s`);
});

test('a car waits behind what a player left in the lane, and goes on when it is away', () => {
  const flow = new Flow(plan, {around: 200}), lane = flow.long.find(l => l.length > 80 && l.wide > 5), at = lane.path.at(60, {}), viewer = {x: at.x, z: at.z}, blocks = [{x: at.x, z: at.z, r: 1, vx: 0, vz: 0}], car = Object.assign(make()(() => .4), {id: 't0', s: 20, speed: lane.speed, wait: 0, steer: 0, lane: null, claim: null});
  flow.enter(car, lane); const back = lane.path.at(car.s - car.base, {}); car.rx = back.x; car.rz = back.z; flow.stand(car); flow.cars.push(car);
  for (let i = 0; i < 300; i++) flow.update(.05, i * .05, viewer, {blocks, seen: () => true});
  const gap = Math.hypot(car.x - at.x, car.z - at.z) - car.long / 2 - 1; assert.ok(car.speed < .05 && gap > .2 && gap < 4, `stands ${gap} m behind it`);
  for (let i = 0; i < 200; i++) flow.update(.05, 15 + i * .05, viewer, {seen: () => true});
  assert.ok(car.speed > 1 || car.lane !== lane || car.s > 60, 'drives on');
});

test('buses only go where there is room for them', () => {
  const flow = new Flow(plan, {around: 260}), bus = about.find(c => c.id === 'bus'), viewer = {x: 0, z: 0}, makeBus = make(); let first = null; const rng = randomOf(1);
  while (!first?.bus) first = makeBus(rng);
  flow.resize(3, viewer, () => ({...first}), () => {}); let over = 0, all = 0;
  for (let i = 0; i < 6000; i++) { flow.update(.05, i * .05, viewer, {seen: () => true}); for (const c of flow.cars) { all++; if (corners(c).some(([x, z]) => !plan.onRoad(x, z))) over++; } }
  assert.ok(bus && flow.cars.length === 3); assert.ok(over / all < .02, `${(over / all * 100).toFixed(1)} % of the time over a kerb`);
});
