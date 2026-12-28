// The camera behind the player, and what stands between: walls stop it, posts do not pull it about, awnings and ground are never cut.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {Input} from '../../src/city/play/input.js';
import {View} from '../../src/city/play/view.js';
import {Walker} from '../../src/city/play/walker.js';

const flat = (ground = () => 0) => new Solids(ground), box = (x0, z0, x1, z1, to = 3, from = -9) => ({outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], from, to}), E = Math.PI / 2;
const FRAME = {far: 3.4, high: 1.55, side: .38, fov: 55, swing: 0};
/** A camera without a picture. */
function view(solids) {
  const camera = {aspect: 16 / 9, position: {x: 0, y: 0, z: 0}, layers: {enable() {}}, lookAt() {}, updateProjectionMatrix() {}, updateMatrixWorld() {}}; camera.position.set = (x, y, z) => Object.assign(camera.position, {x, y, z}); camera.position.copy = p => Object.assign(camera.position, p);
  const v = new View({solids, plan: {sea: -99, land: {toLake: () => -99, lakeLevel: -99}, things: [], trees: []}, camera, play: {around: [], body: null}, world: null, tell() {}}); v.around = E; return v;
}
const inside = (s, {x, y, z}) => { let hit = false; s.near(x, z, x, z, o => { if (y <= o.from || y >= o.to) return; if (o.p ? x > o.box[0] && x < o.box[2] && z > o.box[1] && z < o.box[3] : Math.hypot(x - o.x, z - o.z) < o.r) hit = true; }); return hit; };

test('one sees as far as a wall, a roof, the underside of an awning and the ground, and what does not count is looked through', () => {
  const s = flat(x => Math.max(0, x - 6) * .5); s.add(box(2, -5, 2.4, 5)); const post = {at: [1, 0], r: .1, from: -9, to: 3}; s.add(post);
  const from = {x: 0, y: 1.5, z: 0}, to = {x: 4, y: 1.5, z: 0};
  assert.ok(Math.abs(s.ray(from, to) - .225) < .01); assert.ok(Math.abs(s.ray(from, to, 0, o => o.box[2] - o.box[0] > .3) - .5) < .01);
  const shade = flat(); shade.add(box(-9, -9, 9, 9, 2.6, 2.4)); // both ends lie inside the outline
  assert.ok(Math.abs(shade.ray({x: 0, y: 1.4, z: 0}, {x: 1, y: 3.4, z: 0}) - .5) < .01); assert.ok(Math.abs(shade.ray({x: 0, y: 4.6, z: 0}, {x: 1, y: .6, z: 0}) - .5) < .01); assert.ok(shade.ray({x: 0, y: 1.4, z: 0}, {x: 1, y: 3.4, z: 0}, .15) < .44);
  const hill = flat(x => x), lengths = Array.from({length: 40}, (_, i) => hill.ray({x: 0, y: 1 + i * .01, z: 0}, {x: 4, y: i * .01, z: 0})); // nearer or farther little by little, not in eighths
  for (let i = 1; i < lengths.length; i++) assert.ok(Math.abs(lengths[i] - lengths[i - 1]) < .02 && lengths[i] < 1);
});

test('walking past posts and trees the camera stays calm and never stands in one', () => {
  const s = flat(); for (let i = 0; i < 9; i++) s.add({at: [i * 4, -.38], r: i % 2 ? .06 : .25, from: -9, to: 5});
  const v = view(s), at = {x: 0, y: 0, z: 0}; let last = null, jump = 0, least = 9;
  for (let i = 0; i < 1500; i++) { at.x = i * .025; v.follow(at, E, FRAME, 1 / 60); assert.ok(!inside(s, v.at), `in a post at ${at.x}`); if (last !== null && i > 60) { jump = Math.max(jump, Math.abs(v.now - last)); least = Math.min(least, v.now); } last = v.now; }
  assert.ok(least > 2.2, `never nearer than ${least}`); assert.ok(jump < .9, `${jump}`);
});

test('with the back to a wall and under an awning it stays outside of them', () => {
  const s = flat(); s.add(box(-3, -5, -.5, 5)); s.add(box(-.5, -5, 2, 5, 2.3, 2.15)); const v = view(s), at = {x: 0, y: 0, z: 0};
  for (let i = 0; i < 900; i++) { v.around += .02; v.up = .16 + .9 * Math.sin(i / 60); v.follow(at, E, FRAME, 1 / 60); assert.ok(!inside(s, v.at), `inside at ${v.around.toFixed(2)}, ${v.up.toFixed(2)}`); }
});

test('who jumps under an awning bumps the head and comes down where they were', () => {
  const s = flat(); s.add(box(-5, -5, 5, 5, 2.4, 2.2)); const w = new Walker(s); w.put(0, 0, E); let high = 0;
  for (let i = 0; i < 90; i++) { w.update(1 / 60, null, 0, i < 3); high = Math.max(high, w.at.y); }
  assert.ok(high < .6 && w.standing && Math.hypot(w.at.x, w.at.z) < .02, `${high} ${w.at.x} ${w.at.z}`);
});

test('a key that is pressed and let go between two pictures still counts, once', () => {
  const page = new EventTarget(); Object.assign(globalThis, {window: page, document: new EventTarget()}); globalThis.document.hidden = false; const canvas = new EventTarget();
  const input = new Input(canvas); input.active = true; const key = (type, code) => { const e = new Event(type); Object.assign(e, {code}); Object.defineProperty(e, 'target', {value: {closest: () => null}}); page.dispatchEvent(e); };
  key('keydown', 'KeyH'); key('keyup', 'KeyH'); assert.equal(input.read(.1).horn, true); assert.equal(input.read(.1).horn, false);
  key('keydown', 'KeyW'); assert.equal(input.read(.1).y, 1); assert.equal(input.read(.1).y, 1); key('keyup', 'KeyW'); assert.equal(input.read(.1).y, 0);
  // A gamepad: its buttons do things in the game, and lead out of a window that lies over it.
  const pad = {connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))}, said = [], push = i => { pad.buttons[i].pressed = true; input.read(.1); input.read(.1); pad.buttons[i].pressed = false; input.read(.1); };
  Object.defineProperty(globalThis.navigator, 'getGamepads', {value: () => [null, pad], configurable: true}); input.on('press', n => said.push(n));
  push(2); push(9); input.set(false); push(2); push(1); assert.deepEqual(said, ['act', 'menu', 'close']); delete globalThis.navigator.getGamepads;
  input.dispose(); delete globalThis.window; delete globalThis.document;
});

test('from the car to the person beside it the camera glides, and to another part of the town it does not', () => {
  const v = view(flat()), step = at => { const {x, z} = v.eye; v.follow(at, E, FRAME, 1 / 60); return Math.hypot(v.eye.x - x, v.eye.z - z); }, car = {x: 0, y: 0, z: 0}, person = {x: 0, y: 0, z: 1.9};
  for (let i = 0; i < 120; i++) step(car);
  v.passing = true; let most = 0; for (let i = 0; i < 90; i++) most = Math.max(most, step(person));
  assert.ok(most < .16, `${most}`); assert.ok(step(person) < .001 && Math.abs(v.eye.z - 1.9 - v.frame.side * Math.sin(E)) < .5);
  v.passing = true; step({x: 90, y: 0, z: 0}); assert.ok(Math.abs(v.eye.x - 90) < 1);
});
