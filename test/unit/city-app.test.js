// The game inside the app for Android: how sharp it is there, and how a photo gets across.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {guessLevel, LEVELS, ratioFor, sharp} from '../../src/city/core/level.js';
import {toBase64} from '../../src/city/core/shell.js';

const phone = {touch: true, cores: 8, card: 'Adreno (TM) 740'};

test('a phone gets every pixel of its screen in the app', () => {
  for (const id of ['middle', 'high']) for (const [w, h, screen] of [[800, 360, 3], [915, 412, 2.625], [873, 393, 2.75]]) assert.equal(ratioFor(sharp(LEVELS[id]), w, h, screen), screen, `${id} ${w}x${h}`);
  const wide = ratioFor(sharp(LEVELS.middle), 1280, 800, 4); assert.ok(wide * wide * 1280 * 800 <= 4.5e6 + 1, 'but not without end');
  assert.equal(sharp(LEVELS.low), LEVELS.low); assert.equal(LEVELS.middle.ratio, 1.25, 'the page in a browser stays as it is');
});

test('the app starts with the full pictures where the phone has the memory', () => {
  assert.equal(guessLevel({...phone, app: true, memory: 8}), 'middle'); assert.equal(guessLevel({...phone, app: true, memory: 4}), 'low');
  assert.equal(guessLevel({...phone, memory: 8}), 'low', 'a browser on a phone as before');
});

test('a photo arrives as it was, however long', async () => {
  for (const n of [0, 1, 2, 3, 0x6000 - 1, 0x6000, 0x6000 + 1, 200001]) { const bytes = Uint8Array.from({length: n}, (_, i) => i * 31 & 255); assert.deepEqual(new Uint8Array(Buffer.from(await toBase64(new Blob([bytes])), 'base64')), bytes, `${n} bytes`); }
});
