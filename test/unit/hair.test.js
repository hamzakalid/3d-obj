import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {Swing} from '../../src/engine/swing.js';

const HEAD = 0, CHEST = 1;
/** World matrix: turned by yaw, then tilted sideways by roll (radians), standing at `at`. */
const matrix = ({yaw = 0, roll = 0, at = [0, 1.55, 0]} = {}) => {
  const [cy, sy, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
  return [cy * cr, sr, -sy * cr, 0, -cy * sr, cr, sy * sr, 0, sy, 0, cy, 0, ...at, 1];
};
const chest = matrix({at: [0, 1.2, 0]});

/** Seven locks side by side down the back, over a skull and a chest. */
function hair(more = {}, joints = 6) {
  const chains = Array.from({length: 7}, (_, i) => {
    const rest = new Float32Array(joints * 3);
    for (let k = 0; k < joints; k++) rest.set([(i - 3) * .03, .02 - k * .065, -.11], k * 3);
    return {rest, stiffness: .1, drag: 2.5, gravity: 9.8, radius: .012, ...(i < 6 ? {beside: i + 1} : {}), ...more};
  });
  const balls = [{at: [0, .05, 0], radius: .09, bone: HEAD, own: true}];
  for (const x of [-.12, -.04, .04, .12]) for (const y of [-.1, 0, .1]) balls.push({at: [x, y, -.03], radius: .07, bone: CHEST, own: false});
  return new Swing(chains, balls);
}

const lengths = s => {
  let worst = 0;
  for (const c of s.chains) for (let i = c.from + 1; i < c.from + c.count; i++) {
    const o = i * 3, d = Math.hypot(s.x[o] - s.x[o - 3], s.x[o + 1] - s.x[o - 2], s.x[o + 2] - s.x[o - 1]);
    worst = Math.max(worst, Math.abs(d / s.length[i] - 1));
  }
  return worst;
};
const apart = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 3) d = Math.max(d, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2])); return d; };
const move = t => matrix({yaw: Math.sin(t * 5) * .9, roll: Math.sin(t * 3.1) * .4, at: [Math.sin(t * 7) * .05, 1.55 + Math.abs(Math.sin(t * 9)) * .06, 0]});

test('hair at rest keeps its form', () => {
  const s = hair(), head = matrix();
  s.update(0, head, [head, chest]);
  assert.ok(apart(s.x, s.goal) < .012, `moved ${apart(s.x, s.goal)} m`);
  const before = s.x.slice();
  for (let i = 0; i < 120; i++) s.update(1 / 60, head, [head, chest]);
  assert.ok(apart(s.x, before) < .004);
});

test('swings much the same at 20, 60 and 144 frames a second, and stays whole', () => {
  // the tips' paths over three seconds of wild shaking, noted every tenth of a second
  const paths = [20, 60, 144].map(fps => {
    const s = hair(), path = [];
    for (let i = 0; i <= 3 * fps; i++) {
      const head = move(i / fps);
      s.update(i ? 1 / fps : 0, head, [head, chest]);
      assert.ok(lengths(s) < 1e-3);
      assert.ok(s.x.every(v => Math.abs(v) < 3));
      if (Math.floor(i / fps * 10 + 1e-6) > Math.floor((i - 1) / fps * 10 + 1e-6)) path.push(...s.chains.map(c => s.x.slice((c.from + 5) * 3, (c.from + 6) * 3)));
    }
    return path;
  });
  const mean = (a, b) => a.reduce((sum, p, i) => sum + apart(p, b[i]), 0) / a.length;
  assert.ok(mean(paths[0], paths[1]) < .03, `20 and 60 fps differ by ${mean(paths[0], paths[1])} m`);
  assert.ok(mean(paths[1], paths[2]) < .03, `60 and 144 fps differ by ${mean(paths[1], paths[2])} m`);
});

test('hangs down when the head tilts', () => {
  const s = hair(), head = matrix({roll: 1});
  s.update(0, head, [head, chest]);
  for (const c of s.chains) {
    const a = (c.from + 2) * 3, b = (c.from + 5) * 3, down = s.x[a + 1] - s.x[b + 1];
    assert.ok(down > .8 * Math.hypot(s.x[a] - s.x[b], down, s.x[a + 2] - s.x[b + 2]) || s.x[b + 1] < 1.35);
  }
});

test('long hair falls and lies still again after shaking', () => {
  const s = hair({}, 11), head = matrix();
  for (let i = 0; i < 180; i++) { const m = move(i / 60); s.update(1 / 60, m, [m, chest]); }
  for (let i = 0; i < 180; i++) s.update(1 / 60, head, [head, chest]);
  for (const c of s.chains) {
    const drop = s.x[c.from * 3 + 1] - s.x[(c.from + c.count - 1) * 3 + 1];
    assert.ok(drop > .8 * .65, `hangs only ${drop} m down`);
  }
  const before = s.x.slice();
  for (let i = 0; i < 30; i++) s.update(1 / 60, head, [head, chest]);
  assert.ok(apart(s.x, before) < .01, `still moves ${apart(s.x, before)} m in half a second`);
});

test('long hair of somebody who lies on the floor lies still', () => {
  const s = hair({radius: .022}, 7), head = matrix({roll: 1.6, at: [0, .2, 0]}), body = matrix({roll: 1.6, at: [.35, .2, 0]});
  for (let i = 0; i <= 60; i++) s.update(i ? 1 / 60 : 0, head, [head, body]);
  let most = 0;
  for (let i = 0; i < 240; i++) {
    const before = s.x.slice();
    s.update(1 / 60, head, [head, body]);
    most = Math.max(most, apart(s.x, before) * 60);
  }
  assert.ok(most < .02, `still moves at ${most} m/s`);
});

test('stays out of the body', () => {
  const s = hair();
  for (let i = 0; i < 240; i++) {
    const head = move(i / 60);
    s.update(i ? 1 / 60 : 0, head, [head, chest]);
    for (const c of s.chains) for (let k = c.from + 2; k < c.from + c.count; k++) for (let j = 0; j < s.balls.length; j++) {
      const d = Math.hypot(s.x[k * 3] - s.ball[j * 3], s.x[k * 3 + 1] - s.ball[j * 3 + 1], s.x[k * 3 + 2] - s.ball[j * 3 + 2]);
      assert.ok(d > s.balls[j].radius - .02, `${(s.balls[j].radius - d) * 1000} mm inside`);
    }
  }
});

test('starts again from rest after a pause, a jump or a new clip', () => {
  const head = matrix(), far = matrix({at: [2, 1.55, 1], yaw: 2});
  const rest = hair();
  rest.update(0, far, [far, chest]);
  for (const dt of [0, 1 / 60, 5]) {
    const s = hair();
    s.update(0, head, [head, chest]);
    s.update(dt, far, [far, chest]);
    assert.ok(apart(s.x, rest.x) < .001);
  }
});

test('wind blows hair back and it returns', () => {
  const s = hair(), head = matrix(), all = [head, chest];
  s.update(0, head, all);
  const tip = (s.chains[3].from + 5) * 3 + 2, still = s.x[tip];
  for (let i = 0; i < 90; i++) s.update(1 / 60, head, all, [0, -2]);
  assert.ok(s.x[tip] < still - .03);
  for (let i = 0; i < 240; i++) s.update(1 / 60, head, all);
  assert.ok(Math.abs(s.x[tip] - still) < .015);
});
