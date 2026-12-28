// The water without a screen: the pictures of waves, light and foam, and where the water of the fountain flies and falls.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {float, texture, uniform, vec3} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {COURT} from '../../src/city/world/water.js';
import {basinMaterial, mosaic} from '../../src/city/world/sights/basin.js';
import {CURTAINS, FALLS, JETS, POOL} from '../../src/city/world/sights/fountain.js';
import {curtains, drops, mist, rainOf, rods} from '../../src/city/world/sights/spray.js';
import {BRIGHT, NET, speedOf} from '../../src/city/world/waves.js';
import {REACH, evenly, foam, fourier, makeWaves, netOfLight, seaway} from '../../src/city/world/wave-maker.js';

const mean = (a, f = v => v) => { let s = 0; for (const v of a) s += f(v); return s / a.length; }, near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

test('the transform gives back a single wave', () => {
  const n = 32, re = new Float32Array(n * n), im = new Float32Array(n * n); re[3 * n + 5] = 1; fourier(re, im, n); // five waves along x, three along z
  for (const [i, j] of [[0, 0], [7, 2], [31, 19]]) { const a = 2 * Math.PI * (5 * i + 3 * j) / n; near(re[j * n + i], Math.cos(a), 1e-5, 'real'); near(im[j * n + i], Math.sin(a), 1e-5, 'imaginary'); }
});

test('waves: level on the whole, as steep as promised, with sharp crests and wide troughs, and joined at the edges', () => {
  const n = 128, {height, sx, sz} = seaway(n, {from: 4, to: 24, spread: .3, sharp: .8});
  near(mean(sx), 0, 1e-3, 'slope x'); near(mean(sz), 0, 1e-3, 'slope z'); near(mean(sx, v => v * v) + mean(sz, v => v * v), 2, 1e-3, 'steepness');
  assert.ok(mean(sx, v => v * v) > 2 * mean(sz, v => v * v), 'they run along x');
  const h = mean(height), bent = [...height.keys()].map(o => height[(o + 1) % n + (o - o % n)] === undefined ? 0 : 2 * height[o] - height[o - o % n + (o + 1) % n] - height[o - o % n + (o + n - 1) % n]), top = mean([...height.keys()].filter(o => height[o] > h), o => Math.max(0, bent[o]) ** 2), low = mean([...height.keys()].filter(o => height[o] < h), o => Math.max(0, -bent[o]) ** 2);
  assert.ok(top > low * 1.25, `crests ${top}, troughs ${low}`);
  const step = (a, b) => { let s = 0; for (let j = 0; j < n; j++) s += Math.abs(height[j * n + a] - height[j * n + b]); return s / n; }, inside = mean([10, 40, 70, 100], i => step(i, i + 1)); assert.ok(step(n - 1, 0) < inside * 1.6, 'no seam');
});

test('the net of light keeps all the light, in threads', () => {
  const net = netOfLight(128, seaway(128, {from: 4, to: 11, spread: 1, sharp: .2, seed: 23}), .021); near(mean(net), 1, 1e-3, 'light');
  const sorted = [...net].sort((a, b) => a - b); assert.ok(sorted[sorted.length >> 1] < .75, 'most of the ground is darker than the mean'); assert.ok(sorted.at(-50) > 3, 'threads are bright');
});

test('the pictures as the materials read them', () => {
  const n = 256, {waves, light} = makeWaves(n); assert.equal(waves.length, n * n * 4);
  const at = (k, o) => waves[o * 4 + k] / 255; let sum = 0, square = 0, tilt = 0; for (let o = 0; o < n * n; o++) { const x = (at(0, o) * 2 - 1) * REACH, z = (at(1, o) * 2 - 1) * REACH; tilt += x; sum += x * x + z * z; square += at(2, o) * REACH * REACH / 2; }
  near(tilt / n / n, 0, .03, 'level'); near(square / sum, 1, .08, 'the square of the slopes, from which far water gets its roughness');
  const read = (x, y) => light[(((y % n) + n) % n * n + ((x % n) + n) % n) * 4] / 255; let both = 0, count = 0; // as netAt() lays two of them over each other
  for (let k = 0; k < 40; k++) for (let i = 0; i < 2500; i++) { const x = i * 7 % 256, y = i * 13 % 251; both += Math.min(read(x, y), read(Math.round(y / 1.31) + k * 37, -Math.round(x / 1.31) + k * 91)); count++; }
  near(both / count * BRIGHT * NET, 1, .12, 'brightness of the net');
});

test('foam covers the share that is asked for', () => {
  const {cover} = foam(128); for (const share of [.1, .35, .8]) near(mean(cover, v => (v > 1 - share ? 1 : 0)), share, .01, 'share');
  assert.deepEqual([...evenly(Float32Array.of(5, -1, 9))], [.5, 0, 1]);
});

test('waves run as fast as they do: long ones faster, the finest ones faster again', () => { near(speedOf(1), 1.25, .02, 'a metre'); near(speedOf(.2), .56, .02, 'twenty centimetres'); assert.ok(speedOf(.017) < speedOf(.1) && speedOf(.017) < speedOf(.004)); });

test('the water of the fountain falls where the rings begin', () => {
  for (const {from, v, end} of JETS.slice(0, 8)) { const x = from[0] + v[0] * end, y = from[1] + v[1] * end - 4.905 * end * end, z = from[2] + v[2] * end; near(y, POOL.WATER, 1e-6, 'height'); near(Math.hypot(x, z), FALLS.jets, 1e-6, 'distance'); near(Math.hypot(from[0], from[2]), POOL.NOZZLES, 1e-6, 'pipe'); }
  const [low, high] = CURTAINS; near(low.v + .02 - 4.905 * low.end ** 2, POOL.WATER, 1e-6, 'the lower sheet ends on the pool'); assert.ok(high.r + high.out * high.end < low.r, 'the upper one falls into the lower bowl');
  assert.ok(FALLS.curtain > low.r && FALLS.curtain < FALLS.jets && FALLS.jets < POOL.R);
});

test('drops start and end over the fountain, and nobody sees them before they part from the jet', () => {
  const n = 1500, {a, b, c} = rainOf(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z, when] = a.subarray(i * 4), [vx, vy, vz, end] = b.subarray(i * 4), [first, stray, size] = c.subarray(i * 4), r = Math.hypot(x + vx * end, z + vz * end), at = y + vy * end - 4.905 * end * end;
    assert.ok(when >= 0 && when <= 1 && first >= 0 && first < end, `drop ${i}: ${first} of ${end}`); assert.ok(size > .002 && size < .02, `size ${size}`); assert.ok(r < POOL.R - .3 && stray < .3, `drop ${i} falls beside the pool: ${r}`); assert.ok(at > POOL.WATER - .45 && at < 3, `drop ${i} ends at ${at}`);
  }
});

test('the ground of the pool is laid with small stones', () => { const n = 96, m = mosaic(n); assert.equal(m.length, n * n * 4); const o = (n / 2 * n + n / 2 + Math.round(n * .36)) * 4; assert.ok(m[o + 2] > m[o], 'blue and green'); });

test('jets and sheets stand in the pool as they do in the air, the many drops do not', () => {
  const map = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1)), of = {maps: {noise: new THREE.Texture(), sky: new THREE.Texture()}, light: {night: uniform(0), lamp: uniform(1), street: uniform(new THREE.Color())}, sky: {toSun: vec3(0, 1, 0), fill: uniform(new THREE.Color()), skylight: uniform(1), clear: float(1)}, waves: {waves: map, light: map}, clock: uniform(0), rain: uniform(0), sunny: uniform(new THREE.Color()), at: [3, 1, 2]}, mirror = new THREE.Layers(); mirror.set(COURT);
  const air = [rods(of, {rows: 6, sides: 5}), curtains(of, {rows: 6, sides: 20}), drops(of, 200), mist(of, 4)], eye = new THREE.Layers();
  assert.deepEqual(air.map(o => o.layers.test(mirror)), [true, true, false, false]); for (const o of air) assert.ok(o.layers.test(eye), `${o.name}: seen by everybody`);
  for (const {geometry: {index, attributes: {position}}, name} of air.slice(0, 2)) assert.ok(index.array.every(i => i < position.count), name);
  assert.equal(basinMaterial(of).setupEnvironment(), null, 'the sky is asked once');
});
