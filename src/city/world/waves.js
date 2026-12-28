// Water in the materials: waves that run at their true speed, the net of light on the ground below them, foam. The pictures are calculated
// once by a worker (wave-maker.js); until they are there the water is smooth.
import * as THREE from 'three/webgpu';
import {clamp, dot, exp, float, floor, fract, fwidth, length, max, min, mix, pow, sin, smoothstep, texture, time, vec2, vec3} from 'three/tsl';
import {BRIGHT, REACH} from './wave-maker.js';

export {BRIGHT};

let shared = null;

/** {waves, light}: two texture nodes, the same for everybody; see makeWaves() for what their colours mean. `there` resolves when they are filled. */
export function waveMaps() {
  if (shared) return shared;
  const blank = bytes => { const t = new THREE.DataTexture(new Uint8Array(bytes), 1, 1); t.needsUpdate = true; return t; }, worker = new Worker(new URL('./wave-worker.js', import.meta.url), {type: 'module', name: 'waves'});
  shared = {waves: texture(blank([128, 128, 0, 128])), light: texture(blank([51, 0, 200, 128]))};
  shared.there = new Promise(done => {
    worker.onmessage = ({data: {n, waves, light}}) => {
      const fill = (node, bytes) => { const t = new THREE.DataTexture(bytes, n, n); Object.assign(t, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true, onUpdate: () => { t.image.data = null; }}); node.value = t; };
      fill(shared.waves, waves); fill(shared.light, light); worker.terminate(); done(shared);
    };
    worker.onerror = event => { console.error('city: waves', event.message); done(shared); };
    worker.postMessage({n: 256});
  });
  return shared;
}

/** How fast waves of this length run over deep water, m/s; the finest ones are pulled by the skin of the water. */
export const speedOf = long => Math.sqrt(9.81 * long / (2 * Math.PI) + 4.6e-4 / long);

/**
 * Waves over level water at p (metres). layers: [[metres, heading, strength], ...]: the picture laid over so many metres (its waves are a quarter to a fortieth of
 * that long), running along [cos, sin] of heading at the speed that waves of an eighth of it have; strength: its usual slope (.05 a breath, .15 lively).
 * Four or five layers, 1.7 to 2.4 times as large as the next, headings apart, look like open water. Returns
 * slope: vec2, how the surface rises along x and z (the normal is normalize(vec3(-slope.x, 1, -slope.y))), and
 * spread: mean square of the slopes that are too small to be seen from here: roughFor() makes the surface rougher by them, so that far water glitters softly and does not flicker.
 */
export function ripples({waves}, p, layers, {clock = time, level = null} = {}) {
  let slope = vec2(0), spread = float(0);
  for (const [metres, heading, strength] of layers) {
    const c = Math.cos(heading), s = Math.sin(heading), at = vec2(p.x.mul(c).add(p.y.mul(s)).sub(float(clock).mul(speedOf(metres / 8))), p.y.mul(c).sub(p.x.mul(s))).div(metres).add(vec2(heading * 1.7, metres * .37));
    const w = waves.sample(at), read = (level === null ? w : w.level(level)).toVar(), l = read.xy.mul(2).sub(1).mul(REACH).toVar(), k = float(strength);
    slope = slope.add(vec2(l.x.mul(c).sub(l.y.mul(s)), l.x.mul(s).add(l.y.mul(c))).mul(k));
    spread = spread.add(max(read.z.mul(REACH * REACH / 2).sub(l.dot(l)), 0).mul(k).mul(k));
  }
  return {slope: slope.toVar(), spread: spread.toVar()};
}

/** Roughness (as in the materials) of water whose own is `base`, with waves on it that cannot be seen one by one. */
export const roughFor = (spread, base = .05) => clamp(pow(float(base ** 4).add(spread), .25), .03, 1);

/** The net of light on the ground at p (metres), 1 on average, up to about 5 on its threads; metres: how wide the picture lies (its meshes are about a sixth of it). */
export function netAt({light}, p, metres = 1.9, clock = time) {
  const t = float(clock), a = light.sample(p.div(metres).add(vec2(.031, .017).mul(t))).r, b = light.sample(vec2(p.y, p.x.negate()).div(metres * 1.31).add(vec2(-.023, .029).mul(t))).r;
  return min(a, b).mul(BRIGHT * NET); // where only one of two nets is bright there is nothing: so it comes and goes instead of sliding
}
export const NET = 2.4; // min() of two of them is darker than each; see city-waves.test.js

/** Foam at p that covers a share 0..1 of the water: {white: how much of it is here, light: how light its bubbles are}. */
export function foamAt({light}, p, share, metres = 1.4) {
  const at = p.div(metres), read = light.sample(at), soft = mix(.1, 1, clamp(length(fwidth(at)).mul(40), 0, 1)); // too far to see threads: a veil that is as white on the whole
  return {white: clamp(read.g.sub(float(1).sub(share)).div(soft).add(share), 0, 1).mul(clamp(share.mul(12), 0, 1)), light: read.b};
}

/** Rain on still water at p (metres): slope of the rings that every drop leaves, each for most of a second. Two layers of squares of a hand and a half, one drop at a time in each. */
export function rainOn(p, clock = time) {
  let slope = vec2(0);
  for (const [wide, last, shift] of [[.24, .85, 0], [.17, .62, 5.3]]) {
    const at = p.div(wide).add(shift), cell = floor(at), own = fract(sin(dot(cell, vec2(12.99, 78.23))).mul(437.5)), round = float(clock).div(last).add(own), turn = floor(round), age = fract(round);
    const h = fract(sin(vec3(dot(cell, vec2(39.35, 11.14)).add(turn.mul(7.13)), dot(cell, vec2(73.16, 52.24)).add(turn.mul(3.71)), dot(cell, vec2(27.17, 91.9)).add(turn.mul(5.37)))).mul(437.5)), from = fract(at).sub(h.xy.mul(.4).add(.3)).mul(wide), far = max(length(from), .001), front = far.sub(age.mul(wide * .5));
    slope = slope.add(from.div(far).mul(sin(front.mul(330)).mul(exp(front.mul(front).mul(-9000)))).mul(age.oneMinus()).mul(smoothstep(wide * .5, wide * .36, far)).mul(h.z.mul(.6).add(.4)));
  }
  return slope;
}
