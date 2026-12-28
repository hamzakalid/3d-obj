// The hour of the day: how fast it passes, and how the first light of a newcomer turns into the hour of everybody.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Clock, hourAt} from '../../src/city/core/clock.js';

const away = (a, b) => Math.abs((a - b + 36) % 24 - 12);

test('a day has no jumps and stays long where it is beautiful', () => {
  const spent = (from, to) => { let n = 0; for (let t = 0; t < 2400; t++) { const h = hourAt(t); n += h >= from && h < to; } return n / 60; };
  for (let t = 0; t < 4800; t++) assert.ok(away(hourAt(t + 1), hourAt(t)) < .05, `second ${t}`);
  assert.ok(spent(17, 20.5) > 10, 'low sun and blue hour');
  assert.ok(spent(23.5, 24) + spent(0, 5.5) < 4, 'the small hours');
  assert.equal(hourAt(-2400 + 30).toFixed(6), hourAt(30).toFixed(6));
});

test('newcomers choose in good light and glide into the hour of everybody', () => {
  let now = 2300; const clock = new Clock(() => now * 1000), shared = () => hourAt(now);
  assert.equal(clock.hour, shared());
  clock.first = 17;
  now += 100; assert.equal(clock.hour, 17, 'waits');
  clock.join();
  let before = clock.hour;
  for (let i = 0; i < 80; i++) { now += .1; const h = clock.hour; assert.ok(away(h, before) < .5, `step ${i}: ${before} -> ${h}`); before = h; }
  assert.equal(clock.hour, shared());
  assert.equal(clock.first, null);
  clock.first = 17; clock.fixed = 3; assert.equal(clock.hour, 3, 'an hour that somebody chose wins');
});
