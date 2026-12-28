// Sounds of cars that are worked out here and not recorded: metal that folds, glass that breaks, gravel under tyres. Values between -1 and 1, all equally loud.
const TAU = Math.PI * 2;
function randomOf(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function level(out, loud) { let most = 1e-6; for (const v of out) most = Math.max(most, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= loud / most; return out; }

/** A blow of a heavy thing, sheet metal that rings for a moment, and what still rattles after it. */
export function crash(rate, seed = 1) {
  const rng = randomOf(seed * 7919 + 13), long = Math.floor(rate * 1.25), out = new Float32Array(long), bells = Array.from({length: 13}, () => ({f: 170 + rng() ** 1.7 * 3100, a: .2 + rng() * .5, d: 9 + rng() * 26, p: rng() * TAU, b: .93 + rng() * .05}));
  const after = Array.from({length: 7}, () => ({t: .06 + rng() ** 1.4 * .75, a: .12 + rng() * .3, f: 500 + rng() * 2600})); let low = 0, mid = 0;
  for (let i = 0; i < long; i++) {
    const t = i / rate, n = rng() * 2 - 1; low += (n - low) * .035; mid += (n - mid) * .32;
    let v = Math.sin(TAU * (62 * t + 5.5 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 15) * 1.25 + low * 5.5 * Math.exp(-t * 11) + (mid - low) * 1.7 * Math.exp(-t * 17) * (.55 + .45 * Math.sign(Math.sin(t * 410 + seed)));
    for (const {f, a, d, p, b} of bells) v += Math.sin(TAU * f * (b + (1 - b) * Math.exp(-t * 30)) * t + p) * a * Math.exp(-t * d) * .34;
    for (const {t: at, a, f} of after) if (t > at) { const s = t - at; v += (n * .6 + Math.sin(TAU * f * s)) * a * Math.exp(-s * 75); }
    v = Math.tanh(v * 1.25); out[i] = v * Math.min(1, i / 24) * Math.min(1, (long - i) / 900);
  }
  return level(out, .9);
}
/** A pane that bursts, and its pieces on the road. */
export function glass(rate, seed = 1) {
  const rng = randomOf(seed * 104729 + 7), long = Math.floor(rate * 1.1), out = new Float32Array(long);
  for (let i = 0, high = 0; i < rate * .12; i++) { const n = rng() * 2 - 1; high += (n - high) * .5; out[i] += (n - high) * Math.exp(-i / rate * 42) * .9; }
  for (let k = 0; k < 46; k++) { const at = Math.floor((rng() ** 1.9 * .8 + .004) * rate), f = 2300 + rng() * 5200, a = (.1 + rng() * .32) * (1 - at / long), d = 35 + rng() * 80; for (let i = 0; i < rate * .11 && at + i < long; i++) { const t = i / rate; out[at + i] += (Math.sin(TAU * f * t) + .4 * Math.sin(TAU * f * 1.53 * t)) * a * Math.exp(-t * d); } }
  return level(out, .7);
}
/** Small stones that jump about under the tyres, without an end. */
export function gravel(rate) {
  const rng = randomOf(4242), long = Math.floor(rate * 1.6), out = new Float32Array(long); let low = 0;
  for (let i = 0; i < long * 2; i++) { const n = rng() * 2 - 1; low += (n - low) * .12; if (i >= long) out[i - long] = low * .55; }
  for (let k = 0; k < 420; k++) { const at = Math.floor(rng() * long), a = rng() ** 2.5 * .9, f = 700 + rng() * 2400, d = 160 + rng() * 320; for (let i = 0; i < rate * .02; i++) out[(at + i) % long] += Math.sin(TAU * f * i / rate) * a * Math.exp(-i / rate * d); }
  return level(out, .6);
}

/** Adds them to the sounds of the file (Map id -> {buffer, loop}, see openSounds in desk.js). */
export function addMade(sounds, context) {
  const rate = context.sampleRate, put = (id, data, loop = false) => { const buffer = context.createBuffer(1, data.length, rate); buffer.copyToChannel(data, 0); sounds.set(id, {buffer, loop: loop ? [0, data.length / rate] : null}); };
  for (const n of [1, 2, 3]) put(`crash_${n}`, crash(rate, n)); for (const n of [1, 2]) put(`glass_${n}`, glass(rate, n)); put('gravel', gravel(rate), true);
  return sounds;
}
