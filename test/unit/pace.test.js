import assert from 'node:assert/strict';
import test from 'node:test';
import {Pace, breather, fullRatio} from '../../src/engine/pace.js';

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

test('a fine picture has every pixel of the screen, and no more than a small graphics card holds', () => {
  // as before, where nobody asks for more
  assert.equal(fullRatio(360, 800, 3), 2);
  assert.equal(fullRatio(1280, 800, 1), 1);
  // a phone with three pixels to the point gets all of them, one with four as well
  assert.equal(fullRatio(360, 800, 3, true), 3);
  assert.equal(fullRatio(412, 915, 3.5, true), 3.5);
  assert.equal(fullRatio(320, 700, 5, true), 4);
  // a plain screen is drawn from twice as many, so that edges are smoothed
  assert.equal(fullRatio(1280, 800, 1, true), 2);
  // large ones stay within what the card holds, and never fall below the usual
  const wide = fullRatio(2560, 1440, 1, true);
  assert.ok(wide > 1.5 && wide < 1.6 && 2560 * wide <= 4096 && 2560 * 1440 * wide ** 2 <= 9e6 + 1, `${wide}`);
  assert.equal(fullRatio(3840, 2160, 2, true), 2);
  assert.equal(fullRatio(0, 0, 2, true), 2);
});

test('with more pixels to give up, a slow machine goes down by more steps', () => {
  const pace = new Pace(3);
  assert.deepEqual(pace.steps, [3, 2, 1.5, 1.2, 1, .75]);
  assert.deepEqual(new Pace(2).steps, [2, 1.5, 1.2, 1, .75]);
  assert.deepEqual(new Pace(1).steps, [1, .75]);
  run(pace, 60, screen(.0125)); // 2 is too much, 1.5 is fine
  assert.equal(pace.ratio, 1.5);
});
