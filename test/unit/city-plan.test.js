import assert from 'node:assert/strict';
import test from 'node:test';
import {far, inside, middle, onLine, resample} from '../../src/city/plan/flat.js';
import {lights, mayWalk} from '../../src/city/plan/lanes.js';
import {makePlan} from '../../src/city/plan/plan.js';

const plan = makePlan(1);
const bare = ({onRoad, onPier, ground, ...rest}) => JSON.stringify(rest, (key, value) => (key === 'face' || key === 'arms' ? undefined : value));

test('the city is the same for everybody', () => {
  assert.equal(bare(makePlan(1)), bare(plan));
});

test('every block of the town has a use', () => {
  assert.ok(plan.blocks.length > 40);
  assert.deepEqual(plan.blocks.filter(b => b.use === 'open').map(b => b.at), []);
  for (const use of ['square', 'park', 'market', 'mosque', 'museum', 'towers', 'houses', 'old', 'seafront', 'sports']) assert.ok(plan.blocks.some(b => b.use === use), use);
  assert.ok(plan.blocks.every(b => b.island >= 0));
});

test('no house stands on a street, and none in another', () => {
  for (const p of plan.plots) {
    for (const at of [middle(p.poly), ...p.poly]) assert.ok(!plan.onRoad(...at), `plot ${p.id}`);
    for (const q of plan.plots) if (q !== p && far(p.poly[0], q.poly[0]) < 90) assert.ok(!inside(middle(p.poly), q.poly), `${p.id} in ${q.id}`);
    assert.equal(p.sides.length, p.poly.length);
    assert.ok(p.sides.includes('front'), p.id);
  }
});

test('cars stay on the street and can drive on for ever', () => {
  for (const lane of plan.lanes) {
    assert.ok(lane.next.length > 0, `lane ${lane.id} ends`);
    for (const at of resample(lane.line, 3)) assert.ok(plan.onRoad(...at), `lane ${lane.id} leaves the street at ${at}`);
    for (const id of lane.next) assert.ok(far(lane.line.at(-1), plan.lanes[id].line[0]) < .01);
  }
  const seen = new Set([0]), open = [0];
  while (open.length) for (const id of plan.lanes[open.pop()].next) if (!seen.has(id)) { seen.add(id); open.push(id); }
  assert.equal(seen.size, plan.lanes.length, 'every lane can be reached from the first');
});

test('people can walk from anywhere to anywhere, and to every place there is to find', () => {
  const {nodes, edges} = plan.walks, seen = new Set([0]), open = [0];
  while (open.length) for (const e of nodes[open.pop()].edges) for (const n of [edges[e].a, edges[e].b]) if (!seen.has(n)) { seen.add(n); open.push(n); }
  assert.equal(seen.size, nodes.length);
  for (const place of plan.places) {
    const near = Math.min(...edges.map(e => onLine(place.at, e.line).far));
    assert.ok(near < 34, `${place.id} is ${near.toFixed(1)} m from the next path`);
  }
  for (const e of edges) assert.ok(far(e.line[0], nodes[e.a].at) < .6 && far(e.line.at(-1), nodes[e.b].at) < .6, `edge ${e.id} does not reach its ends`);
});

test('walkers use the street only at crossings and never walk through houses', () => {
  for (const e of plan.walks.edges) for (const at of resample(e.line, 1.5)) {
    if (e.kind !== 'crossing') assert.ok(!plan.onRoad(...at), `${e.kind} ${e.id} on the street at ${at}`);
    assert.ok(!plan.plots.some(p => Math.abs(p.poly[0][0] - at[0]) < 70 && Math.abs(p.poly[0][1] - at[1]) < 70 && inside(at, p.poly)), `${e.kind} ${e.id} in a house at ${at}`);
  }
});

test('nothing but the palms and lights of a street stands in the way of cars', () => {
  for (const t of plan.things) if (plan.onRoad(...t.at)) assert.equal(t.kind, 'palm', `${t.kind} at ${t.at}`);
  for (const c of plan.parked) {
    assert.ok(plan.onRoad(...c.at));
    for (const lane of plan.lanes) if (far(lane.line[0], c.at) < 250) assert.ok(onLine(c.at, lane.line).far > 1.8, `car ${c.id} in lane ${lane.id}`);
  }
});

test('things stand on land, boats in water', () => {
  for (const t of plan.things) {
    const land = inside(t.at, plan.coast) || plan.onPier(...t.at);
    if (t.kind === 'boat') assert.ok(!land, `boat ${t.id} on land`);
    else if (t.kind !== 'lighthouse') assert.ok(land, `${t.kind} ${t.id} in the water`);
    if (t.kind !== 'boat') assert.ok(!plan.plots.some(p => far(p.poly[0], t.at) < 60 && inside(t.at, p.poly)), `${t.kind} ${t.id} in a house`);
  }
});

test('the lights of a junction never let both streets go, and walkers have time to cross', () => {
  const j = plan.junctions.find(j => j.lights), crossing = plan.crossings.find(c => c.junction === j.index);
  let went = [0, 0], walked = 0;
  for (let t = 0; t < 68; t += .25) {
    const show = lights(j, t);
    assert.ok(show.includes('stop'));
    show.forEach((s, i) => { went[i] += s === 'go'; });
    if (mayWalk(crossing, j, t)) { walked++; assert.equal(show[crossing.group], 'stop'); }
  }
  assert.ok(went.every(n => n > 60) && walked > 20);
});

test('the ground is even where one walks and drives', () => {
  for (const e of plan.walks.edges) {
    const at = resample(e.line, 1);
    for (let i = 1; i < at.length; i++) assert.ok(Math.abs(plan.ground(...at[i]) - plan.ground(...at[i - 1])) < .32, `step in ${e.kind} ${e.id} at ${at[i]}`);
  }
  assert.ok(plan.land.height(...plan.spawn) < .5);
});
