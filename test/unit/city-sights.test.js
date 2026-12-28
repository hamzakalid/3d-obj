// The sights without a screen: they can be built, nobody's way leads through them, and whoever walks about there comes out again.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {Walker} from '../../src/city/play/walker.js';
import {softShores} from '../../src/city/world/shores.js';
import {buildSight} from '../../src/city/world/sights/build.js';
import {PANEL, buildNotices, noticesOf} from '../../src/city/world/sights/notices.js';
import {layDeck, sitesOf} from '../../src/city/world/sights/plans.js';
import {COUNT, PERIOD, wheelAt} from '../../src/city/world/sights/wheel.js';

const plan = layDeck(softShores(makePlan())), sites = sitesOf(plan), made = new Map(sites.map(s => [s.id, buildSight(s, true)])), solids = new Solids(plan.ground);
for (const [id, m] of made) for (const s of m.solids) solids.add({...s, tag: id});
const water = (x, z) => (plan.land.toLake(x, z) > -6 ? plan.land.lakeLevel : plan.sea), free = (x, z, y, r = .28) => { const p = {x, y, z}; solids.move(p, 0, 0, {r}); return Math.hypot(p.x - x, p.z - z) < .03; };
const local = (s, u, w) => { const c = Math.cos(s.turn), q = Math.sin(s.turn); return [s.at[0] + c * u + q * w, s.at[1] - q * u + c * w]; };

test('all sights are there, near and far, without broken numbers', () => {
  assert.deepEqual([...made.keys()].sort(), ['fountain', 'harbour', 'lighthouse', 'mosque', 'museum', 'pavilion', 'pier', 'pitch', 'playground', 'tower', 'wheel']);
  for (const site of sites) {
    const near = made.get(site.id), simple = buildSight(site, false);
    for (const m of [near, simple]) for (const a of [m.solid, m.cut, m.water, m.light, ...Object.values(m.parts)].filter(Boolean)) for (const v of a.positions) if (!Number.isFinite(v)) assert.fail(`${site.id}: ${v}`);
    assert.ok(simple.solid.indices.length < 28.5e3, `${site.id} from far away: ${simple.solid.indices.length / 3} triangles`);
    assert.ok(near.solid.indices.length < 24e4, `${site.id} near by: ${near.solid.indices.length / 3} triangles`);
    assert.equal(near.solids.length, simple.solids.length);
  }
});

test('nobody who follows a path of the town walks into a sight', () => {
  const bad = [];
  for (const e of plan.walks.edges) for (let i = 1; i < e.line.length; i++) {
    const [a, b] = [e.line[i - 1], e.line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    for (let t = 0; t < l; t += .5) for (const side of [-1, -.6, -.3, 0, .3, .6, 1]) { const x = a[0] + (b[0] - a[0]) * t / l + n[0] * side * e.half, z = a[1] + (b[1] - a[1]) * t / l + n[1] * side * e.half, y = plan.ground(x, z); if (!free(x, z, y, .2) || solids.floor(x, z, y + .42) > y + .05) bad.push([e.kind, side, x.toFixed(1), z.toFixed(1)].join(' ')); }
  }
  assert.deepEqual([...new Set(bad)], []);
});

test('nothing of the town stands inside a sight', () => {
  const mine = new Set(['mosque', 'museum', 'wheel', 'lighthouse', 'pavilion', 'playground', 'pitch', 'fountain']);
  assert.deepEqual(plan.things.filter(t => !mine.has(t.kind)).filter(t => { const y = plan.ground(...t.at); return !free(...t.at, y, .1); }).map(t => `${t.kind} ${t.at.map(v => v.toFixed(1))}`), []);
});

test('seats have names of their own, stand at the right height and are free in front', () => {
  const seats = [...made.values()].flatMap(m => m.seats), names = new Set(seats.map(s => s.id)); assert.equal(names.size, seats.length); assert.ok(seats.length > 100);
  for (const s of seats) {
    assert.match(s.id, /^[a-z0-9-]{1,40}$/);
    const [x, y, z] = s.at, front = [x + Math.sin(s.heading) * .5, z + Math.cos(s.heading) * .5], floor = solids.floor(...front, y + .1);
    assert.ok(y - floor > .28 && y - floor < .62, `${s.id}: ${(y - floor).toFixed(2)} above the floor`);
    assert.ok(free(...front, floor, .2), `${s.id}: something stands in front of it`);
  }
});

test('the big wheel: one cabin is at the bottom, it stands level with the deck, and all hang above the ground', () => {
  const site = sites.find(s => s.id === 'wheel'), wheel = wheelAt(site);
  for (const time of [0, 3.3, 1234.5, 1.79e9 + 7]) {
    const low = wheel.lowest(time), heights = Array.from({length: COUNT}, (_, i) => wheel.cabin(i, time).at.y);
    assert.equal(heights.indexOf(Math.min(...heights)), low); assert.ok(heights[low] - site.y > .85 && heights[low] - site.y < 1.2); assert.ok(Math.max(...heights) - site.y > 34);
  }
  const a = wheel.cabin(4, 100).at, b = wheel.cabin(4, 100 + PERIOD).at; assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6);
});

/** Walks a way of [u, w] points; returns where one ends. */
function walk(site, points, y) {
  const w = new Walker(solids, {water}), [x, z] = local(site, ...points[0]); w.put(x, z, 0, y);
  for (const p of points.slice(1)) { const [tx, tz] = local(site, ...p); for (let i = 0; i < 60 * 60 && Math.hypot(tx - w.at.x, tz - w.at.z) > .35; i++) w.update(1 / 60, Math.atan2(tx - w.at.x, tz - w.at.z), 1.6); }
  const [tx, tz] = local(site, ...points.at(-1)); return {off: Math.hypot(tx - w.at.x, tz - w.at.z), y: w.at.y - site.y};
}
const of = id => sites.find(s => s.id === id);

test('one can walk where one should: steps, gate, courtyard, deck, pier, stairs of the playground', () => {
  const ways = [
    ['museum', [[0, 26], [0, 9]], 1.65], ['museum', [[-9, 24], [-9.2, 8]], 1.65], ['mosque', [[0, 24], [0, 11.5], [5, 5]], 0], ['mosque', [[0, 24], [0, 12.5], [-11, 11], [-12, 0]], 0], ['wheel', [[0, 14], [0, 3]], .88],
    ['pavilion', [[0, 9], [0, 0]], .45], ['pitch', [[0, 29], [0, 5]], 0], ['pitch', [[-30, 28], [-14, 8]], 0], ['playground', [[-9.5, 5], [-4.2, 5.4], [0, 5.35], [3.8, 2.4]], 1.12], ['playground', [[-14, -2], [-7.6, -2]], 0],
    ['pier', [[0, -14], [0, 60], [0, 114.5], [6, 117]], 0], ['lighthouse', [[0, 100], [0, 6]], 0], ['tower', [[-6, 36], [0, 18]], 0]
  ];
  for (const [id, points, high] of ways) { const {off, y} = walk(of(id), points); assert.ok(off < .5, `${id} ${JSON.stringify(points)}: stopped ${off.toFixed(1)} m before the end`); assert.ok(Math.abs(y - high) < .12, `${id} ${JSON.stringify(points)}: at ${y.toFixed(2)} instead of ${high}`); }
});

test('the docks: over the edge stone of the quay by a ramp and on to the end, as high as the plan says', () => {
  for (const dock of plan.piers.filter(p => p.id.startsWith('dock'))) {
    const l = Math.hypot(dock.to[0] - dock.from[0], dock.to[1] - dock.from[1]), d = [(dock.to[0] - dock.from[0]) / l, (dock.to[1] - dock.from[1]) / l], way = Math.atan2(...d), w = new Walker(solids, {water}); w.put(dock.from[0] - d[0] * 3, dock.from[1] - d[1] * 3, way); let most = 0;
    for (let i = 0; i < 60 * 60; i++) { w.update(1 / 60, way, 1.6); const y = plan.ground(w.at.x, w.at.z); most = Math.max(most, w.at.y); if (w.depth === 0 && Math.hypot(w.at.x - dock.from[0], w.at.z - dock.from[1]) < l - .5) assert.ok(Math.abs(w.at.y - y) < .06, `${dock.id}: ${w.at.y.toFixed(2)} instead of ${y.toFixed(2)}`); }
    const past = Math.hypot(w.at.x - dock.from[0], w.at.z - dock.from[1]) - l; assert.ok(past > 0 && past < dock.half + .01, `${dock.id}: stopped ${past.toFixed(1)} m after the end`); assert.ok(most > .25, dock.id);
  }
});

test('nobody gets into the closed buildings, off the roof or out of the gallery, and nobody stays stuck', () => {
  const closed = {museum: [[-14, 14, -18, 5.5], [-26, 26, -18, 4]], mosque: [[-14, 14, -16, -5]], tower: [[-29, 29, -22, 16]], wheel: [[-11, 11, -8, 1], [-11, -4.4, -8, 8], [4.4, 11, -8, 8]], harbour: [[-17, -8.5, -8.5, -2.5]]};
  let seed = 9; const rng = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const site of sites) {
    const lift = made.get(site.id).lifts[0], starts = [], zones = closed[site.id] ?? [];
    while (starts.length < 26) { const a = rng() * 6.283, r = (site.reach ? 10 : site.size) * (.35 + .6 * rng()), u = Math.sin(a) * r, v = Math.cos(a) * r; if (!zones.some(([b, c, d, e]) => u > b - 1.5 && u < c + 1.5 && v > d - 1.5 && v < e + 1.5)) starts.push([local(site, u, v)]); } if (lift) for (let i = 0; i < 10; i++) starts.push([[lift.above.at[0], lift.above.at[2]], lift.above.at[1]]);
    for (const [[x, z], up] of starts) {
      const w = new Walker(solids, {water}); w.put(x, z, 0, up === undefined ? undefined : up + .3); let way = rng() * 6.283;
      for (let i = 0; i < 60 * 30; i++) {
        if (i % 70 === 0) way += (rng() - .5) * 3; w.update(1 / 60, way, 5.2, i % 37 === 0);
        if (i % 20) continue;
        const dx = w.at.x - site.at[0], dz = w.at.z - site.at[1], c = Math.cos(site.turn), q = Math.sin(site.turn), u = c * dx - q * dz, v = q * dx + c * dz;
        if (up === undefined) for (const [a, b, d, e] of zones) assert.ok(!(u > a && u < b && v > d && v < e && w.at.y < site.y + 5), `${site.id}: inside at ${u.toFixed(1)}, ${v.toFixed(1)}, height ${(w.at.y - site.y).toFixed(1)}`);
        else assert.ok(w.at.y > up - .6, `${site.id}: fell to ${(w.at.y - site.y).toFixed(1)} at ${u.toFixed(1)}, ${v.toFixed(1)}`);
      }
      const from = {...w.at}; let most = 0; for (let k = 0; k < 8; k++) { const t = new Walker(solids, {water}); t.put(from.x, from.z, k / 8 * 6.283, from.y + .2); for (let i = 0; i < 90; i++) t.update(1 / 60, k / 8 * 6.283, 3, i === 20); most = Math.max(most, Math.hypot(t.at.x - from.x, t.at.z - from.z)); }
      assert.ok(most > 1, `${site.id}: stuck at ${from.x.toFixed(1)}, ${from.z.toFixed(1)}`);
    }
  }
});

test('every place has a board: in two languages, on the ground, beside the way, with room to stand and read', () => {
  const list = noticesOf(plan, sites, (x, z) => solids.floor(x, z, plan.ground(x, z) + .5)), {solid, solids: posts} = buildNotices(list);
  assert.equal(list.length, plan.places.length + 1); assert.equal(posts.length, list.length); assert.ok(solid.indices.length > 0 && solid.indices.length < 9e3);
  for (const {name, text, x, y, z, heading} of list) {
    for (const t of [name.en, text.en]) assert.match(t, /^[A-Z][ -~]+$/);
    for (const t of [name.ar, text.ar]) { assert.match(t, /^[\u0600-\u06ff0-9 .:]+$/, t); assert.doesNotMatch(t, /[\ufb50-\ufeff\u200e\u200f]/); } // letters as one writes them: the browser joins them and turns the line
    assert.ok(text.en.length < 125 && text.ar.length < 125, name.en);
    assert.ok(Math.abs(y - plan.ground(x, z)) < .3, name.en); assert.ok(!plan.onRoad(x, z), name.en);
    const c = Math.cos(heading), s = Math.sin(heading); for (const [u, w] of [[-PANEL.wide / 2, 0], [PANEL.wide / 2, 0], [0, 1.2], [.4, 1.8], [-.4, 1.8]]) assert.ok(free(x + c * u + s * w, z - s * u + c * w, y), `${name.en}: something is in the way at ${u}, ${w}`);
    for (const e of plan.walks.edges) for (let i = 1; i < e.line.length; i++) { const [a, b] = [e.line[i - 1], e.line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l / l)); assert.ok(Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t) > Math.min(e.half, 2) + .35, `${name.en} stands on a ${e.kind}`); }
  }
});

test('telescopes: there is room to stand behind them, and nothing right before the lens', () => {
  const all = ['tower', 'pier'].flatMap(id => made.get(id).scopes); assert.equal(all.length, 10);
  for (const {at: [x, y, z], lens: [a, h, b], heading} of all) {
    assert.ok(Math.abs(solids.floor(x, z, y + .5) - y) < .12, 'one stands on the floor there'); assert.ok(free(x, z, y, .28), `something is in the way at ${x.toFixed(1)} ${z.toFixed(1)}`);
    assert.ok(Math.abs(Math.atan2(a - x, b - z) - Math.atan2(Math.sin(heading), Math.cos(heading))) < .01);
    assert.ok(solids.ray({x: a, y: h, z: b}, {x: a + Math.sin(heading) * 60, y: h + 2, z: b + Math.cos(heading) * 60}, 0, s => s.to > y + 2.5) === 1, 'a wall before the lens'); // railings are guarded higher than they look
  }
});
