// Hands, feet and camera together: the same at any number of pictures a second, no overshoot, and never inside of anything.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {Mover} from '../../src/city/people/mover.js';
import {Input, stick} from '../../src/city/play/input.js';
import {Walk} from '../../src/city/play/modes/walk.js';
import {Spring, Turn} from '../../src/city/play/springs.js';
import {sweep} from '../../src/city/play/sweep.js';
import {View} from '../../src/city/play/view.js';
import {Walker} from '../../src/city/play/walker.js';

const wrap = d => Math.atan2(Math.sin(d), Math.cos(d)), box = (x0, z0, x1, z1, to = 3, from = -9) => ({outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], from, to}), KEYS = {x: 0, y: 0, look: [0, 0], run: false, zoom: 0};
/** Somebody on foot with a camera, without a picture. */
function game(solids = new Solids(() => 0)) {
  const position = {x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, {x, y, z}); }}, camera = {aspect: 1.6, position, layers: {enable() {}}, lookAt() {}, updateProjectionMatrix() {}, updateMatrixWorld() {}};
  const city = {solids, plan: {sea: -99, land: {toLake: () => -99, lakeLevel: -99}, things: []}, camera, world: null, tell() {}}, view = new View(city), walker = new Walker(solids), play = city.play = {city, view, walker, around: [], body: null, input: {kind: 'keys'}, pace: 'walk', paces: {walk: 1.5, jog: 3.2, run: 4.6}, eyes: null, gazeTo() {}}, mode = play.mode = new Walk(play);
  walker.put(0, 0, 0); mode.enter('choose');
  const run = (fps, seconds, keys, see = () => {}) => { for (let i = 0, n = Math.round(seconds * fps); i < n; i++) { const k = {...KEYS, ...(typeof keys === 'function' ? keys(i / fps, 1 / fps) : keys)}; if (k.jump) mode.press('jump'); view.look(k.look, k.zoom); mode.update(1 / fps, k); see((i + 1) / fps); } };
  return {city, view, walker, camera, play, mode, run};
}
const inside = (s, {x, y, z}) => { let hit = null; s.near(x, z, x, z, o => { if (y <= o.from || y >= o.to) return; if (o.p ? within(o.p, x, z) : Math.hypot(x - o.x, z - o.z) < o.r) hit = o; }); return hit; };
const within = (p, x, z) => { let odd = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd; return odd; };

test('a spring goes the same way in few long steps as in many short ones, and not beyond', () => {
  const few = new Spring(9, 0), many = new Spring(9, 0); let most = 0;
  for (let i = 0; i < 15; i++) few.to(1 + i * .1, 1 / 15); for (let i = 0; i < 1500; i++) { const t = (i + 1) / 1500; many.to(t * 15 <= 1 ? t * 15 : 1 + (t * 15 - 1) * .1, 1 / 1500); }
  assert.ok(Math.abs(few.value - many.value) < 1e-6 && Math.abs(few.speed - many.speed) < 1e-5, `${few.value} ${many.value}`);
  const s = new Spring(9, 0); for (let i = 0; i < 90; i++) most = Math.max(most, s.to(1, 1 / 30)); assert.ok(most <= 1 + 1e-9 && most > .999);
  const t = new Turn(9, 3); for (let i = 0; i < 90; i++) t.to(-3, 1 / 30); assert.ok(Math.abs(wrap(t.value + 3)) < 1e-3 && t.value > 3); // over the back, not all the way round
});

test('a ball stops where it touches a wall, a corner or a ceiling, and slips off what it leans on', () => {
  const s = new Solids(() => 0); s.add(box(2, -5, 3, 5)); s.add(box(-9, -9, 9, 9, 2.6, 2.4)); const from = {x: 0, y: 1.5, z: 0};
  assert.ok(Math.abs(sweep(s, from, {x: 4, y: 1.5, z: 0}, .2) - .45) < 1e-6); assert.ok(Math.abs(sweep(s, from, {x: 0, y: 3.5, z: 0}, .2) - .35) < 1e-6);
  assert.equal(sweep(s, {x: 1.85, y: 1.5, z: 0}, {x: -2, y: 1.5, z: 1}, .2), 1); assert.equal(sweep(s, {x: 1.85, y: 1.5, z: 0}, {x: 4, y: 1.5, z: 0}, .2), 0);
  const c = new Solids(() => 0); c.add(box(2, .15, 3, 5)); assert.ok(sweep(c, from, {x: 4, y: 1.5, z: 0}, .1) === 1 && sweep(c, from, {x: 4, y: 1.5, z: 0}, .2) < .5); // a line would graze by
  assert.ok(sweep(new Solids(() => 0), {x: 0, y: 1, z: 0}, {x: 2, y: -1, z: 0}, .2) < .5);
});

test('the same keys lead to the same place at 60, 30, 20 and 15 pictures a second, and so does the camera', () => {
  const ends = [60, 30, 20, 15].map(fps => { const g = game(); g.run(fps, 9, t => ({y: t < 4 ? 1 : t < 6 ? -1 : 0, x: t >= 2 && t < 3 ? 1 : t >= 6 && t < 8 ? -1 : 0, run: t >= 3 && t < 7})); return {...g.walker.at, cam: {...g.camera.position}}; });
  for (const e of ends) { assert.ok(Math.hypot(e.x - ends[0].x, e.z - ends[0].z) < .04, JSON.stringify(ends)); assert.ok(Math.hypot(e.cam.x - ends[0].cam.x, e.cam.y - ends[0].cam.y, e.cam.z - ends[0].cam.z) < .06, JSON.stringify(ends)); }
});

test('one answers within a tenth of a second, and turns round on the spot without swinging the camera', () => {
  for (const fps of [60, 30]) for (const fast of [false, true]) {
    const g = game(), {walker: w, view: v} = g; let first = null; g.run(fps, 2, {y: 1, run: fast}, t => { if (first === null && w.at.z > .01) first = t; }); assert.ok(first < .1, `${first}`);
    let beyond = 0, wide = 0, round = null, off = null; g.run(fps, 2, {y: -1, run: fast}, t => { wide = Math.max(wide, Math.abs(w.at.x)); if (round === null && w.speed.z < (fast ? -4 : -1.3)) round = t; const now = wrap(w.heading - Math.PI); if (off !== null && Math.abs(off) < 1 && Math.sign(now) !== Math.sign(off)) beyond = Math.max(beyond, Math.abs(now)); off = now; });
    assert.ok(round < .85, `${round}`); assert.ok(wide < .25, `${wide}`); assert.ok(beyond < .03, `${beyond}`); assert.ok(Math.abs(v.around) < .01, `${v.around}`);
  }
});

test('the camera comes round behind by itself only after a while, slowly, and not for whoever walks across or towards it', () => {
  for (const x of [1, -1]) { const g = game(); g.run(30, 8, {x}); assert.ok(Math.abs(g.view.around) < .02, `${g.view.around}`); }
  const g = game(); g.run(30, 3, {x: .6, y: .8}); assert.ok(Math.abs(g.view.around) < 1e-9); let most = 0, last = g.view.around; g.run(30, 12, {x: .6, y: .8}, () => { most = Math.max(most, Math.abs(wrap(g.view.around - last)) * 30); last = g.view.around; }); assert.ok(g.view.around < -.3 && most < .81, `${g.view.around} ${most}`);
  const turned = g.view.around; g.run(30, 3, () => ({x: .6, y: .8, look: [.001, 0]})); assert.ok(Math.abs(turned - g.view.around - .09) < 1e-6, 'it does not pull against the hand');
});

test('five minutes about a town of walls, posts and awnings: the camera is never in one of them, shows no jumps on open ground, and stays near', () => {
  let a = 11; const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const s = new Solids((x, z) => Math.sin(x * .2) * .4 + Math.cos(z * .17) * .4);
  for (let i = 0; i < 90; i++) { const x = rng() * 60 - 30, z = rng() * 60 - 30, w = .3 + rng() * 6, d = .3 + rng() * 5, c = rng() * 6; if (Math.hypot(x, z) < 5) continue; s.add({outline: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + (p * Math.cos(c) - q * Math.sin(c)) / 2, z + (p * Math.sin(c) + q * Math.cos(c)) / 2]), from: i % 6 ? -9 : 2.3, to: i % 6 ? .5 + rng() * 5 : 2.6}); }
  for (let i = 0; i < 50; i++) s.add({at: [rng() * 60 - 30, rng() * 60 - 30], r: .05 + rng() * .3, from: -9, to: 5});
  const g = game(s), {walker: w, view: v} = g; let keys = {}, turn = [0, 0], bad = 0, moved = 0, last = {...w.at};
  for (let i = 0; i < 9000; i++) {
    if (i % 25 === 0) { const k = rng() * 6.283, home = Math.hypot(w.at.x, w.at.z) > 32; keys = {x: Math.sin(k), y: home ? 0 : Math.cos(k), run: rng() < .4}; if (home) { v.around = Math.atan2(-w.at.x, -w.at.z); keys = {y: 1}; } turn = rng() < .5 ? [0, 0] : [(rng() - .5) * 6, (rng() - .5) * 2]; }
    const dt = [1 / 60, 1 / 30, 1 / 15][i % 3], k = {...KEYS, ...keys, look: turn.map(t => t * dt), jump: rng() < .01}; if (k.jump) g.mode.press('jump'); v.look(k.look, 0); g.mode.update(dt, k); moved += Math.hypot(w.at.x - last.x, w.at.z - last.z); last = {...w.at};
    const p = g.camera.position; assert.ok(Number.isFinite(p.x + p.y + p.z)); if (inside(s, p) || p.y < s.ground(p.x, p.z)) bad++; assert.ok(Math.hypot(p.x - w.at.x, p.z - w.at.z) < 5.2);
  }
  assert.ok(moved > 200, `${moved}`); assert.equal(bad, 0);
});

test('over stairs and kerbs the camera rises evenly, and a jump lifts it half as high', () => {
  const s = new Solids(() => 0); for (let i = 0; i < 12; i++) s.add(box(-2, 3 + i * .3, 2, i === 11 ? 20 : 3.3 + i * .3, .17 * (i + 1)));
  for (const fps of [60, 20]) { const g = game(s); g.run(fps, 1, {}); let last = g.view.eye.y, most = 0, least = 0; g.run(fps, 5, {y: 1}, () => { const v = (g.view.eye.y - last) * fps; last = g.view.eye.y; most = Math.max(most, v); least = Math.min(least, v); }); assert.ok(g.walker.at.y > 2 && most < 1.1 && least > -.05, `${most} ${least}`); }
  const g = game(); g.run(60, 1, {}); const {y} = g.view.eye; let up = 0, high = 0; g.run(60, .8, t => ({jump: t === 0}), () => { up = Math.max(up, g.view.eye.y - y); high = Math.max(high, g.walker.at.y); }); assert.ok(high > .65 && up < high * .7, `${up} ${high}`);
});

test('looking one way one walks in every direction, slower to the side and backwards, and the hips show where the feet go', () => {
  const g = game(), {walker: w} = g; w.faces = 0;
  for (const [x, y, sx, sz] of [[1, 0, -1, 0], [-1, 0, 1, 0], [0, -1, 0, -1], [0, 1, 0, 1]]) { g.run(30, 1.2, {x, y, run: true}); assert.ok(Math.abs(wrap(w.heading)) < 1e-6); const v = Math.hypot(w.speed.x, w.speed.z); assert.ok((w.speed.x * sx + w.speed.z * sz) / v > .999, `${x} ${y}`); assert.ok(y === 1 ? v > 4.5 : v < 2.4 && v > 1.6, `${v}`); }
  const m = new Mover(id => ({duration: 1, travel: id === 'walk-backwards' ? -1.1 : 1.6, hipZ: [0, 0]}));
  const go = (speed, side) => { m.go(speed, 0, side); for (let i = 0; i < 60; i++) m.update(1 / 30); return m; };
  assert.ok(go(1.4, 0).twist === 0); assert.ok(go(1, 1).twist > .7 && m.speed > 1.3); assert.ok(go(0, 1.4).twist > 1.3 && m.speed > 0); assert.ok(go(-1, -1).twist > .7 && m.speed < -1.3 && m.tracks.some(t => t.id === 'walk-backwards')); assert.ok(Math.abs(go(-1.4, .001).twist) < .01 && m.speed < 0); go(0, 0); assert.ok(Math.abs(m.twist) < .01);
});

test('whoever jumps at a crate or a low wall gets onto it, not over a railing and not into a house', () => {
  for (const [to, gets] of [[.6, true], [1.1, true], [1.35, false]]) { const s = new Solids(() => 0); s.add(box(-2, 2, 2, 4, to)); const g = game(s); g.run(30, 1.5, {y: 1}); assert.ok(g.walker.at.y === 0); g.run(30, .7, t => ({y: 1, jump: t === 0})); assert.equal(g.walker.at.y > to - .02 && g.walker.standing, gets, `${to}: ${g.walker.at.y}`); }
  const rail = new Solids(() => 0); rail.add(box(-2, 2, 2, 2.08, 1)); const g = game(rail); g.run(30, 1.5, {y: 1}); g.run(30, 1, t => ({y: 1, jump: t === 0})); assert.ok(g.walker.at.z < 2);
});

test('sneaking one gets under a low beam, and does not stand up below it', () => {
  const s = new Solids(() => 0); s.add(box(-9, 2, 9, 4, 3, 1.4)); const g = game(s); g.run(30, 2, {y: 1}); assert.ok(g.walker.at.z < 1.8); g.mode.press('sneak'); g.run(30, 1.6, {y: 1}); assert.ok(g.walker.at.z > 2.3 && g.walker.at.z < 4, `${g.walker.at.z}`);
  g.mode.press('sneak'); assert.ok(g.mode.low); g.run(30, 4, {y: 1}); g.mode.press('sneak'); assert.ok(!g.mode.low && g.walker.shape.tall === 1.75);
});

test('a little beside a door one still gets through', () => {
  const s = new Solids(() => 0); s.add(box(-20, 3, -.5, 3.3)); s.add(box(.5, 3, 20, 3.3));
  for (const x of [0, .3, .5, -.5, .6]) { const g = game(s); g.walker.put(x, 0, 0); g.run(30, 5, {y: 1}); assert.ok(g.walker.at.z > 5, `${x}: ${g.walker.at.z}`); }
  const g = game(s); g.walker.put(2, 0, 0); g.run(30, 3, {y: 1}); assert.ok(g.walker.at.z < 3 && g.walker.pace < .05 && Math.abs(g.walker.at.x - 2) < .02);
});

test('a stick is round, still in the middle and full at its edge', () => {
  assert.deepEqual(stick(.1, .09), [0, 0]); assert.ok(Math.abs(Math.hypot(...stick(.75, .75)) - 1) < 1e-9); assert.ok(Math.abs(Math.hypot(...stick(.5, 0)) - Math.hypot(...stick(.3, .4))) < 1e-9); assert.ok(stick(.5, 0, {bend: 2})[0] < stick(.5, 0)[0]);
});

test('two keys for the same thing are one press, and nothing stays down when the window goes', () => {
  const page = new EventTarget(); Object.assign(globalThis, {window: page, document: new EventTarget()}); globalThis.document.hidden = false;
  const input = new Input(new EventTarget()), said = []; input.active = true; input.on('press', n => said.push(n));
  const key = (type, code) => { const e = new Event(type); Object.assign(e, {code}); Object.defineProperty(e, 'target', {value: {closest: () => null}}); page.dispatchEvent(e); };
  key('keydown', 'KeyW'); key('keydown', 'ArrowUp'); key('keyup', 'KeyW'); input.read(.1); assert.equal(input.read(.1).y, 1); key('keyup', 'ArrowUp'); assert.equal(input.read(.1).y, 0); assert.deepEqual(said, ['ahead']);
  key('keydown', 'KeyD'); page.dispatchEvent(new Event('blur')); input.read(.1); assert.equal(input.read(.1).x, 0); key('keydown', 'KeyD'); assert.equal(said.length, 3);
  input.glide = [2, 0]; let turned = 0; for (let i = 0; i < 60; i++) turned += input.read(1 / 60).look[0]; let again = 0; input.glide = [2, 0]; for (let i = 0; i < 20; i++) again += input.read(1 / 20).look[0]; assert.ok(turned > .2 && turned < .3 && Math.abs(turned - again) < .02 && input.glide[0] === 0, `${turned} ${again}`);
  input.dispose(); delete globalThis.window; delete globalThis.document;
});
