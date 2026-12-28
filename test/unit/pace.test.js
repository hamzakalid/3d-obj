import assert from 'node:assert/strict';
import test from 'node:test';
import {Pace, breather} from '../../src/engine/pace.js';

/** Feeds `seconds` of frames, each as long as `cost(ratio)`, and says which ratios were used. */
function run(pace, seconds, cost) {
  const used = [];
  for (let t = 0; t < seconds;) {
    const dt = cost(pace.ratio);
    pace.tell(dt);
    used.push(pace.ratio);
    t += dt;
  }
  return used;
}
const screen = perPixel => ratio => Math.max(1 / 60, perPixel * ratio ** 2);

test('a quick machine draws every pixel', () => {
  const pace = new Pace(2);
  assert.deepEqual(new Set(run(pace, 30, screen(.001))), new Set([2]));
});

test('a slower one draws fewer, but never blurs while it can keep up', () => {
  const pace = new Pace(2), used = run(pace, 60, screen(.03));
  assert.equal(pace.ratio, 1);
  assert.ok(Math.min(...used) >= 1);
  assert.equal(run(new Pace(1), 20, () => .06).at(-1), 1);
});

test('only a crawling machine goes below one pixel per point', () => {
  assert.equal(run(new Pace(1), 20, () => .12).at(-1), .75);
});

test('sharpness comes back when the machine is free again, without going to and fro', () => {
  const pace = new Pace(2);
  run(pace, 10, () => .1);
  assert.equal(pace.ratio, .75);
  run(pace, 60, screen(.001));
  assert.equal(pace.ratio, 2);
  const used = run(pace, 300, screen(.0125)); // 2 is too much, 1.5 is fine
  const changes = used.filter((r, i) => i && r !== used[i - 1]).length;
  assert.ok(changes < 12, `${changes} changes`);
});

/** Works in steps of `step` ms on a machine that takes `frame` ms for a picture. Returns how much work was done between the pauses. */
async function stretches(step, frame, work) {
  let clock = 0, since = 0;
  const done = [], breath = breather(() => clock, async () => { done.push(clock - since); clock += frame; since = clock; });
  for (let i = 0; i < work / step; i++) { clock += step; await breath(); }
  return done;
}

test('work leaves room for frames, and does not wait for a hundred slow ones', async () => {
  assert.ok((await stretches(1, 10, 300)).every(ms => ms === 7));
  const slow = await stretches(1, 120, 600);
  assert.equal(slow[0], 7);
  assert.ok(slow.slice(1).every(ms => ms === 60), slow.join());
  assert.deepEqual(await stretches(50, 0, 200), [50, 50, 50, 50]);
});
