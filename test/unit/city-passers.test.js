import assert from 'node:assert/strict';
import test from 'node:test';
import {Seats} from '../../src/city/core/seats.js';
import {Solids} from '../../src/city/core/solids.js';
import {LOOKS} from '../../src/city/people/cast.js';
import {Passers} from '../../src/city/people/passers.js';
import {mayWalk} from '../../src/city/plan/lanes.js';
import {makePlan} from '../../src/city/plan/plan.js';

const plan = makePlan(1);
/** A town with something to bump into: houses, benches with seats, lamps, tables. */
function town(more = {}) {
  const solids = new Solids(plan.ground), seats = new Seats();
  for (const p of plan.plots) solids.add({outline: p.poly, from: -9, to: 30, tag: 'house'});
  for (const t of plan.things) {
    const y = plan.ground(...t.at);
    if (t.kind === 'bench') { for (const k of [-.4, .4]) seats.add({id: `t${t.id}-${k > 0 ? 1 : 0}`, at: [t.at[0] + Math.cos(t.turn) * k, y + .45, t.at[1] - Math.sin(t.turn) * k], heading: t.turn}); solids.add({at: t.at, r: .3, from: y, to: y + .45}); }
    else if (['lamp', 'lampold', 'tree', 'palm', 'table', 'planter', 'stall', 'light'].includes(t.kind)) solids.add({at: t.at, r: {table: .5, stall: 1, planter: .5}[t.kind] ?? .15, from: y, to: y + 1});
  }
  return {solids, seats, passers: new Passers(plan, {solids, seats, cast: LOOKS, around: 80, seed: 3, ...more})};
}
/** What people.js does with whoever gets up. */
const live = (passers, t, viewer, more) => { passers.update(1 / 30, t, viewer, more); for (const p of [...passers.people]) { if (p.doing === 'rise') passers.risen(p); if (p.gone) p.faded = true; } };
const at = ([x, z]) => ({x, z}), spawn = at(plan.spawn);

test('people walk, stand, sit and jog where there is room for them', () => {
  const {solids, seats, passers} = town(), viewer = {...spawn};
  passers.arrive(viewer, () => 80);
  assert.ok(passers.people.length >= 78, `${passers.people.length}`);
  const doing = () => passers.people.reduce((o, p) => ({...o, [p.doing]: (o[p.doing] ?? 0) + 1}), {}), first = doing();
  assert.ok(first.walk > 25 && first.sit > 5 && first.stand > 8, JSON.stringify(first));
  let inside = 0, looks = 0, close = 0, pairs = 0, moved = 0, slow = 0;
  for (let i = 0; i < 3000; i++) {
    live(passers, i / 30, viewer, {count: 80, bodies: [viewer]});
    if (i % 10) continue;
    for (const p of passers.people) {
      if (['sit', 'approach'].includes(p.doing)) continue;
      looks++;
      if (solids.move({x: p.x, y: p.y, z: p.z}, 0, 0, {r: .18, tall: 1.7, step: .45})) inside++;
      if (p.doing === 'walk' && !p.lead) { moved += p.speed / p.pace; slow++; }
      for (const o of passers.people) if (o.id < p.id && o.doing !== 'sit') { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < 2) pairs++; if (d < .38) close++; }
    }
  }
  assert.equal(inside, 0, 'nobody inside something');
  assert.ok(close / pairs < .02, `${close} of ${pairs} too close`);
  assert.ok(moved / slow > .8, `they get on: ${moved / slow}`);
  assert.ok([...seats.all.values()].filter(s => s.by === 'passer').length === passers.people.filter(p => p.seat).length, 'every seat is given back');
});

test('nobody crosses against the lights or stops on the street', () => {
  const crossing = plan.crossings.find(c => c.junction !== null), {passers} = town(), viewer = at(crossing.at);
  passers.arrive(viewer, () => 60);
  const on = new Map(); let went = 0;
  for (let i = 0; i < 6000; i++) {
    const t = i / 30; live(passers, t, viewer, {count: 60});
    for (const p of passers.people) {
      if (p.lead || p.crossing === on.get(p.id)) continue;
      if (p.crossing !== null) { went++; const c = plan.crossings[p.crossing]; assert.ok(mayWalk(c, plan.junctions[c.junction], t - .2) || mayWalk(c, plan.junctions[c.junction], t), 'went at red'); }
      on.set(p.id, p.crossing);
    }
  }
  assert.ok(went > 5, `${went} crossed`);
});

test('nobody appears or vanishes before the eyes of the player', () => {
  const heading = 0, sees = (x, z) => (z - viewer.z) > Math.abs(x - viewer.x) * .6, viewer = {...spawn}, news = [];
  const {passers} = town({sees, come: p => news.push(p), go: p => { if (!p.faded) news.push(p); }});
  passers.arrive(viewer, () => 60); news.length = 0;
  for (let i = 0; i < 4000; i++) {
    viewer.x += .04;
    live(passers, i / 30, viewer, {count: i < 2000 ? 60 : 30});
    for (const p of news.splice(0)) { const d = Math.hypot(p.x - viewer.x, p.z - viewer.z); assert.ok(d > 58 || d > 13 && !sees(p.x, p.z), `${d} ${heading}`); }
  }
  assert.ok(passers.people.length <= 34);
});

test('a player gets the seat of a passer-by, and room to pass', () => {
  const {passers} = town(), viewer = {...spawn};
  passers.arrive(viewer, () => 80);
  const p = passers.people.find(p => p.doing === 'sit'), {seat} = p;
  seat.by = 'me';
  live(passers, 1, viewer, {count: 80});
  assert.ok(p.doing !== 'sit' && seat.by === 'me');
  const q = passers.people.find(p => p.doing === 'sit'), before = {x: q.x + Math.sin(q.heading) * .7, z: q.z + Math.cos(q.heading) * .7, speed: 0}, theirs = q.seat;
  for (let i = 0; i < 90; i++) live(passers, 2 + i / 30, viewer, {count: 80, bodies: [before]});
  assert.ok(theirs.by === null, 'whoever waits before a bench gets it');
  const s = passers.people.find(p => p.doing === 'stand');
  for (let i = 0; i < 60; i++) live(passers, 6 + i / 30, viewer, {count: 80, bodies: [{x: s.home.x, z: s.home.z}]});
  assert.ok(Math.hypot(s.x - s.home.x, s.z - s.home.z) > .4);
});

test('whoever is waved at looks and mostly waves back', () => {
  const {passers} = town(), viewer = {...spawn}; let looked = 0, waved = 0, asked = 0;
  passers.arrive(viewer, () => 80);
  for (let k = 0; k < 20; k++) {
    const p = passers.people.filter(p => ['walk', 'stand'].includes(p.doing) && p.crossing === null)[k], who = {x: p.x + Math.sin(p.heading) * 3, z: p.z + Math.cos(p.heading) * 3};
    passers.notice(who, 'wave', 100 + k * 5); asked++;
    if (p.look?.keen) looked++; if (p.reply?.what === 'wave') waved++;
  }
  assert.ok(looked >= 15 && waved >= 8, `${looked} ${waved} of ${asked}`);
});

test('the crowd is quick to think', () => {
  const {passers} = town({around: 95}), viewer = {...spawn}; passers.arrive(viewer, () => 150);
  for (let i = 0; i < 100; i++) live(passers, i / 30, viewer, {count: 150, bodies: [viewer]});
  const t = performance.now(); for (let i = 100; i < 400; i++) live(passers, i / 30, viewer, {count: 150, bodies: [viewer]});
  const ms = (performance.now() - t) / 300; console.log(`150 people: ${ms.toFixed(2)} ms a frame`); assert.ok(ms < 8, `${ms}`);
});

test('people pass each other without zigzags and without walking through each other', () => {
  const {passers} = town(), viewer = {...spawn}; passers.arrive(viewer, () => 90);
  const last = new Map(); let walked = 0, turns = 0, through = 0;
  for (let i = 0; i < 2400; i++) {
    live(passers, i / 30, viewer, {count: 90});
    for (const p of passers.people) {
      if (!['walk', 'jog'].includes(p.doing) || p.speed < .2) continue;
      walked += 1 / 30; const way = p.turning > .35 ? 1 : p.turning < -.35 ? -1 : 0; if (way && last.get(p.id) === -way) turns++; if (way) last.set(p.id, way);
      if (i > 60) for (const o of passers.people) if (o !== p && o.doing !== 'sit' && Math.hypot(o.x - p.x, o.z - p.z) < .33) through += 1 / 30;
    }
  }
  assert.ok(turns / walked * 60 < 17, `${turns / walked * 60} changes of direction in a minute`); assert.ok(through / walked < .0005, `${through} of ${walked} seconds`);
});
