import assert from 'node:assert/strict';
import test from 'node:test';
import {Feet, soleOf} from '../../src/city/people/feet.js';
import {steady} from '../../src/city/people/gaits.js';

/** Somebody who walks along x: each foot is down for half of the time and moves back `speed` metres a second under the body, which itself moves with `real`. */
function walk(feet, {seconds = 3, speed = 1.4, real = speed, dt = 1 / 60, floor = null, see = () => {}, from = 0} = {}) {
  let x = from; const T = 1;
  for (let t = 0; t < seconds; t += dt) {
    x += real * dt; const y = floor ? floor(x) : 0, soles = [0, 1].map(i => { const p = (t / T + i / 2) % 1, down = p < .5, u = down ? p * 2 : (p - .5) * 2, along = (down ? .5 - u : u - .5) * speed * T / 2, up = down ? 0 : Math.sin(u * Math.PI) * .12; return Float32Array.of(x + along + .1, up, i, x + along - .1, up, i); });
    feet.update(dt, soles, {y, floor: floor && (px => floor(px) - y)}); see(soles.map((s, i) => ({x: s[0] + feet.feet[i].x, y: s[1] + y + feet.feet[i].y, down: s[1] === 0})), x, y, t);
  }
}
/** Metres a foot moves on the ground while it carries, on average for each step. */
function slides(options) { const feet = new Feet(), last = [], own = []; let sum = 0, steps = 0; walk(feet, {...options, see: (now, x, y, t) => { now.forEach((f, i) => { if (f.down && last[i]?.down && t > .6) sum += Math.abs(f.x - last[i].x); if (f.down && !last[i]?.down) steps++; last[i] = f; }); own.push(feet.drop); }}); return sum / steps; }

test('a foot that carries stays where it is, also when the body is faster or slower than its movement', () => {
  assert.ok(slides({}) < .002); assert.ok(slides({real: 1.6}) < .012, `${slides({real: 1.6})}`); assert.ok(slides({real: 1.2}) < .012, `${slides({real: 1.2})}`);
});

test('feet stand on the kerb and not in it, and the hips climb softly', () => {
  const feet = new Feet(), kerb = x => (x > 2 ? .15 : 0); let deep = 0, jump = 0, last = null;
  walk(feet, {seconds: 4, floor: kerb, see: (now, x, y) => { for (const f of now) if (f.down) deep = Math.max(deep, kerb(f.x) - f.y); const hips = y + feet.drop; if (last !== null) jump = Math.max(jump, Math.abs(hips - last)); last = hips; }});
  assert.ok(deep < .03, `${deep}`); assert.ok(jump < .05, `${jump}`); assert.ok(Math.abs(feet.drop) < .01);
});

test('whoever comes to a stand with a foot far off sets it right with a small step, and journeys leave nothing behind', () => {
  const feet = new Feet(), here = x => [0, 1].map(i => Float32Array.of(x + .1, 0, i, x - .1, 0, i)); feet.update(1 / 60, here(0)); feet.update(1 / 60, here(.1)); let lifted = 0;
  assert.ok(Math.abs(feet.feet[0].x + .1) < .01);
  for (let i = 0; i < 90; i++) { feet.update(1 / 60, here(.1), {stands: true}); lifted = Math.max(lifted, ...feet.feet.map(f => feet.lift(f))); assert.ok(feet.feet.filter(f => f.step).length < 2, 'one after the other'); }
  assert.ok(lifted > .03); assert.ok(feet.feet.every(f => Math.abs(f.x) < .001));
  feet.update(1 / 60, here(.2)); feet.update(1 / 60, here(80)); assert.ok(feet.feet.every(f => f.x === 0)); assert.equal(feet.drop, 0);
});

test('the sole is what lies on the ground', () => {
  const points = [[-.04, 0, -.1], [.04, .002, -.1], [.045, 0, .1], [-.045, .001, .1], [0, .07, 0], [0, 0, 0]].flat(), at = soleOf(points);
  assert.ok(at.length >= 3 && !at.includes(4), `${at}`);
});

test('the jog of the town has two equal steps', () => {
  const joints = ['hips', 'left_leg', 'right_leg'], n = 20, rot = new Float32Array(n * 12), root = new Float32Array(n * 3);
  for (let f = 0; f < n; f++) joints.forEach((j, k) => { const a = k ? .5 * Math.sin(2 * Math.PI * (f / n + (k - 1) / 2)) + (k === 2 && f % 7 === 0 ? .2 : 0) : 0; rot.set([Math.sin(a / 2), 0, 0, Math.cos(a / 2)], (f * 3 + k) * 4); });
  const clip = {meta: {frames: n, joints}, duration: .7, rot, root, low: new Float32Array(n)}, even = steady('jog', clip);
  for (let f = 0; f < n; f++) for (let k = 0; k < 4; k++) assert.ok(Math.abs(even.rot[(f * 3 + 1) * 4 + k] - even.rot[((f + n / 2) % n * 3 + 2) * 4 + k] * (k === 1 || k === 2 ? -1 : 1)) < 1e-5);
  assert.equal(steady('walk-male', clip), clip); assert.equal(steady('jog', even), even); assert.ok(even.hips(0) > .88 && even.hips(0) < .96); assert.equal(steady('jog', clip, {legs: false}).hips, undefined);
});
