// How much is drawn: which level a computer gets, how many pixels, and how the game notices that pictures come too slowly.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {guessLevel, LEAST, LEVELS, Pace, ratioFor} from '../../src/city/core/level.js';
import {City} from '../../src/city/city.js';

/** A computer: every picture takes `cost(fine, level)` milliseconds, and the screen shows one every 1000 / hertz at best. Plays `seconds`, gives back what was changed. */
function play(cost, {hertz = 60, seconds = 60, level = 'middle', odd = () => 0} = {}) {
  const city = Object.assign(Object.create(City.prototype), {level: LEVELS[level], fine: 1, steps: [], library: {suit() {}}, fit() {}, tell() {}}), told = [];
  const pace = new Pace((way, fps) => { const done = city[way](fps); if (done) told.push(`${way} ${city.level.id} ${city.fine}`); return done; }), beat = 1000 / hertz;
  for (let t = 0, i = 0; t < seconds * 1000; i++) { const dt = Math.max(1, Math.ceil((cost(city.fine, city.level.id, t / 1000) + odd(i)) / beat - 1e-6)) * beat; t += dt; pace.add(dt / 1000); }
  return {told, city, pace};
}

test('a computer that keeps up is left alone, whatever its screen', () => {
  for (const hertz of [45, 60, 75, 120, 144]) assert.deepEqual(play(() => 6, {hertz}).told, [], `${hertz} Hz`);
  assert.deepEqual(play(() => 6, {odd: i => (i % 97 ? 0 : 180)}).told, [], 'one hitch now and then is not slowness');
  assert.deepEqual(play(() => 20, {hertz: 144}).told, [], '48 pictures a second are enough');
});

test('a screen that shows 30 pictures a second gets its pixels back', () => {
  const {told, city} = play(() => 6, {hertz: 30, seconds: 300});
  assert.deepEqual(told, ['coarser middle 0.75', 'finer middle 1']);
  assert.deepEqual([city.level.id, city.fine, city.steps.length], ['middle', 1, 0]);
});

test('fewer pixels first, a simpler picture only when it is really slow', () => {
  const pixels = play((fine, id) => 28 * fine * fine * (id === 'low' ? .4 : 1), {seconds: 20}); // 30 a second, then 60
  assert.deepEqual(pixels.told, ['coarser middle 0.75']);
  const slow = play((fine, id) => (id === 'low' ? 14 : 70), {seconds: 20}); // the pixels are not what makes it slow
  assert.deepEqual(slow.told, ['coarser middle 0.75', 'coarser low 1']);
  const worst = play(() => 450, {seconds: 120}); // two pictures a second
  assert.deepEqual([worst.city.level.id, worst.city.fine], ['low', .6]);
});

test('a slow start does not lower it for good, and trying again comes to an end', () => {
  const start = play((fine, id, t) => (t < 25 ? 60 : 8), {seconds: 180});
  assert.deepEqual([start.city.level.id, start.city.fine], ['middle', 1], start.told.join());
  const edge = play(fine => (fine > .8 ? 30 : 12), {seconds: 900}); // fast enough only with fewer pixels
  assert.equal(edge.city.fine, .75); assert.ok(edge.told.length <= 5, edge.told.join());
});

test('a page that was hidden, and loading, say nothing', () => {
  const told = [], pace = new Pace(way => { told.push(way); return true; });
  for (let i = 0; i < 900; i++) pace.add(i % 300 ? 1 / 60 : 40);
  assert.deepEqual(told, []);
  for (let k = 0; k < 40; k++) { pace.rest(4); for (let i = 0; i < 30; i++) pace.add(.1); }
  assert.deepEqual(told, []);
  assert.ok(LEAST < 30);
});

test('the first guess goes by the graphics card', () => {
  const is = (card, more = {}) => guessLevel({card, touch: false, cores: 8, memory: 8, ...more});
  const low = ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics 520 (0x1916) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) HD Graphics, or similar', 'Mesa Intel(R) UHD Graphics 630 (CFL GT2)',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce GT 710 (0x0000128B) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce MX110 (0x0000174E) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce 940MX (0x0000134D) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon(TM) R5 Graphics (0x00009874) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics 640, OpenGL 4.1)', 'Adreno (TM) 740', 'Mali-G78', 'PowerVR Rogue GE8320', 'ANGLE (Qualcomm, Adreno (TM) 690, D3D11)'];
  const middle = ['', 'Apple GPU', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) Arc(TM) Graphics (0x00007D55) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F91) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce GTX 980, or similar', 'Radeon R9 200 Series, or similar',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 2050 (0x000025AD) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon RX 550 (0x0000699F) Direct3D11 vs_5_0 ps_5_0, D3D11)'];
  const high = ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU (0x00002820) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon RX 6700 XT (0x000073DF) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1080 Ti (0x00001B06) Direct3D11 vs_5_0 ps_5_0, D3D11)'];
  for (const c of low) assert.equal(is(c), 'low', c);
  for (const c of middle) assert.equal(is(c), 'middle', c);
  for (const c of high) assert.equal(is(c), 'high', c);
  assert.equal(is(high[0], {touch: true}), 'low'); assert.equal(is(high[0], {memory: 4}), 'low'); assert.equal(is(high[0], {cores: 4}), 'middle'); assert.equal(is('Apple GPU', {cores: 4}), 'low'); assert.equal(is('Apple GPU', {memory: undefined}), 'middle');
});

test('pixels: a phone gets a sharp picture, a large screen no more than the level bears', () => {
  const made = (id, w, h, screen) => { const l = LEVELS[id], r = ratioFor(l, w, h, screen) * l.scale; return w * h * r * r; };
  assert.ok(ratioFor(LEVELS.low, 390, 844, 3) * LEVELS.low.scale > 1.4);
  for (const [id, most] of [['low', .85e6], ['middle', 2.4e6], ['high', 4.5e6]]) for (const [w, h, s] of [[390, 844, 3], [1366, 768, 1], [1920, 1080, 1], [1920, 1080, 2], [3840, 2160, 1], [1024, 1366, 2]]) assert.ok(made(id, w, h, s) <= most * 1.001, `${id} ${w}x${h}@${s}: ${made(id, w, h, s)}`);
  assert.equal(ratioFor(LEVELS.middle, 1366, 768, 1), 1);
});
