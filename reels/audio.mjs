// The sound of a reel, made from nothing but arithmetic: node reels/audio.mjs cues.json sound.wav
// A bed at 120 beats a minute (kick, hat, clap, bass and a plucked chord) and, on top of it, a small sound for every
// thing the picture does: words landing, the pencil, the shutter, typing, paper coming down. The same film always
// gives the same sound. Its loudness is set to about -14 LUFS, as the phone apps want it.
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('usage: node reels/audio.mjs cues.json sound.wav'); process.exit(2); }
const {id = 'ep1', duration, cues} = JSON.parse(readFileSync(from, 'utf8'));

const SR = 48000, BEAT = .5, N = Math.ceil((duration + .05) * SR), L = new Float32Array(N), R = new Float32Array(N), TAU = Math.PI * 2;
const day = Number(String(id).replace(/\D/g, '')) || 1;
let seed = 977 * day;
const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const noise = () => random() * 2 - 1;
const hz = note => 440 * 2 ** ((note - 69) / 12);

/** A filter with three outputs (low, band, high) that can be swept while it runs. */
function filter() {
  let low = 0, band = 0;
  return (x, cutoff, q = .7) => {
    const f = 2 * Math.sin(Math.PI * Math.min(cutoff, SR / 6.5) / SR);
    const high = x - low - band / q;
    band += f * high;
    low += f * band;
    return {low, band, high};
  };
}

/** Writes a sound of `seconds` at second `at`: fn(t) -> sample. pan: -1 left .. 1 right. */
function put(at, seconds, fn, gain = 1, pan = 0) {
  const start = Math.round(at * SR), n = Math.round(seconds * SR), l = gain * Math.cos((pan + 1) * Math.PI / 4), r = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n; i++) {
    const k = start + i;
    if (k < 0 || k >= N) continue;
    const edge = Math.min(1, i / 48, (n - 1 - i) / 96); // no clicks where a sound begins or is cut off
    const s = fn(i / SR) * edge;
    L[k] += s * l;
    R[k] += s * r;
  }
}

// ---- the bed ----
function kick(at, gain = .85) {
  let phase = 0;
  put(at, .34, t => { phase += TAU * (46 + 120 * Math.exp(-t / .032)) / SR; return Math.sin(phase) * Math.exp(-t / .15) + .22 * Math.exp(-t / .003); }, gain);
}
function hat(at, gain = .11, open = false) {
  const f = filter();
  put(at, open ? .16 : .05, t => f(noise(), 8200, .9).high * Math.exp(-t / (open ? .06 : .016)), gain, .22);
}
function clap(at, gain = .2) {
  const f = filter();
  put(at, .2, t => f(noise(), 1500, 1.1).band * (t < .028 ? .5 + .5 * Math.abs(Math.sin(t * 330)) : Math.exp(-(t - .028) / .07)), gain, -.08);
}
function bass(at, note, seconds = .2, gain = .34) {
  const f = filter();
  let p = 0;
  put(at, seconds + .08, t => { p += hz(note) / SR; const saw = 2 * (p % 1) - 1; return (f(saw, 230 + 500 * Math.exp(-t / .06), .9).low * .8 + Math.sin(TAU * p) * .6) * Math.min(1, t / .006) * (t < seconds ? 1 : Math.exp(-(t - seconds) / .03)); }, gain);
}
function pluck(at, note, gain = .075, pan = 0, ring = .2) {
  const f = filter();
  let p = 0, q = 0;
  put(at, ring * 4, t => { p += hz(note) / SR; q += hz(note) * 1.006 / SR; return f((2 * (p % 1) - 1) + (2 * (q % 1) - 1), 500 + 3400 * Math.exp(-t / .07), 1.2).low * Math.min(1, t / .004) * Math.exp(-t / ring); }, gain, pan);
}

// Four bars that go round; every day starts on another note and plays them in another order.
const KEY = [0, 3, -2, 5, 2, -4, 1][(day - 1) % 7];
const BARS = [[33, [45, 48, 52]], [29, [45, 48, 53]], [36, [48, 52, 55]], [31, [47, 50, 55]]]; // bass, chord: Am F C G
const ORDER = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2], [2, 3, 0, 1], [0, 1, 3, 2], [1, 3, 0, 2], [0, 2, 3, 1]][(day - 1) % 7];
const STABS = [[0, .75, 1.5, 2.5, 3.25], [0, .75, 1.5, 2.25, 3, 3.5], [0, 1.5, 2.5, 3.25]][(day - 1) % 3];
const beats = Math.floor(duration / BEAT), last = beats - 1;
for (let beat = 0; beat < beats; beat++) {
  const at = beat * BEAT, [low, chord] = BARS[ORDER[Math.floor(beat / 4) % 4]];
  kick(at);
  if (beat < last) {
    hat(at + BEAT / 2, .12, beat % 4 === 3);
    hat(at + BEAT / 4, .045);
    hat(at + BEAT * 3 / 4, .045);
    bass(at + BEAT / 2, low + KEY + (beat % 4 === 3 ? 12 : 0));
  }
  if (beat % 2 === 1) clap(at);
  if (beat % 4 === 0) for (const when of STABS) if ((beat + when) * BEAT < duration - .6) chord.forEach((note, i) => pluck((beat + when) * BEAT, note + KEY + 12, .07, (i - 1) * .5));
}
// the last beat: the first chord again, left to ring
BARS[ORDER[0]][1].forEach((note, i) => pluck(last * BEAT, note + KEY + 12, .11, (i - 1) * .5, .45));
bass(last * BEAT, BARS[ORDER[0]][0] + KEY, .5, .3);

// ---- what the picture does ----
const SOUNDS = {
  /** Big words land. */
  hit(at) {
    let p = 0;
    const f = filter();
    put(at, .22, t => { p += TAU * (95 + 150 * Math.exp(-t / .025)) / SR; return Math.sin(p) * Math.exp(-t / .07) * .8 + f(noise(), 2600, .8).band * Math.exp(-t / .012) * .5; }, .42);
  },
  /** A row or a mark appears. */
  tick(at) { put(at, .07, t => (Math.sin(TAU * 1760 * t) + .4 * Math.sin(TAU * 3520 * t)) * Math.exp(-t / .014), .13, .15); },
  /** Something small pops up. */
  pop(at, {note = 76} = {}) { let p = 0; put(at, .1, t => { p += TAU * hz(note + KEY) * (1 + .5 * Math.exp(-t / .012)) / SR; return Math.sin(p) * Math.exp(-t / .03); }, .2, -.1); },
  /** Paper comes down, or something slides away. */
  whoosh(at, {dur = .4} = {}) {
    const f = filter();
    put(at - .05, dur + .15, t => { const u = Math.min(1, t / (dur + .15)); return f(noise(), 350 + 3600 * u * u, 1.6).band * Math.sin(Math.PI * u) ** 1.5; }, .3);
  },
  /** A key of the keyboard. */
  key(at) { const tone = 2100 + 900 * random(), f = filter(); put(at, .03, t => (f(noise(), 4200, 1).band * .8 + Math.sin(TAU * tone * t) * .3) * Math.exp(-t / .005), .1, (random() - .5) * .5); },
  /** Letters are taken away. */
  back(at) { let p = 0; put(at, .1, t => { p += TAU * (900 - 5200 * t) / SR; return Math.sin(p) * Math.exp(-t / .035); }, .12); },
  /** The red pencil on paper. */
  pencil(at, {dur = .38} = {}) {
    const f = filter();
    put(at, dur, t => f(noise(), 3000 + 1500 * Math.sin(t * 38), 2.2).band * (.55 + .45 * Math.sin(t * 61)) * Math.sin(Math.PI * Math.min(1, t / dur)) ** .6, .19, .1);
  },
  /** A camera: the person is another one now. */
  shutter(at) {
    const f = filter(), g = filter();
    put(at, .11, t => f(noise(), 5200, .8).high * (Math.exp(-t / .004) + .8 * Math.exp(-Math.max(0, t - .042) / .005) * (t > .042)) + g(noise(), 420, 1.4).band * Math.exp(-t / .02) * .7, .2);
  },
  /** A light is switched. */
  switch(at) { const f = filter(); let p = 0; put(at, .09, t => { p += TAU * 190 / SR; return f(noise(), 3200, 1.3).band * Math.exp(-t / .004) + Math.sin(p) * Math.exp(-t / .02) * .6; }, .3); },
  /** A slider is pushed: a tone that follows it. */
  slide(at, {dur = .4, up = true} = {}) { let p = 0; put(at, dur, t => { const u = t / dur; p += TAU * hz(69 + KEY + (up ? 1 : -1) * (12 * u - 6)) / SR; return Math.sin(p) * Math.sin(Math.PI * u) ** .5; }, .07, up ? .2 : -.2); }
};
for (const {kind, at, ...more} of cues) if (at >= 0 && at < duration) SOUNDS[kind]?.(at, more);

// ---- the whole: held under full scale, faded at the very end, set to -14 LUFS ----
const fade = Math.round(.12 * SR);
let peak = 0;
for (let i = 0; i < N; i++) {
  const out = i > N - fade ? (N - i) / fade : 1;
  L[i] = Math.tanh(L[i] * .9) * out;
  R[i] = Math.tanh(R[i] * .9) * out;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
function write(gain) {
  const data = Buffer.alloc(44 + N * 4);
  data.write('RIFF', 0); data.writeUInt32LE(36 + N * 4, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * gain)) * 32767), 44 + i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * gain)) * 32767), 46 + i * 4);
  }
  writeFileSync(to, data);
}
write(.5 / peak);
const heard = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', to, '-af', 'ebur128', '-f', 'null', '-'], {encoding: 'utf8'}).stderr ?? '';
const loud = Number(/Integrated loudness:\s+I:\s+(-?[\d.]+) LUFS/.exec(heard)?.[1]);
let gain = .5 / peak;
if (Number.isFinite(loud)) gain *= 10 ** ((-14 - loud) / 20);
gain = Math.min(gain, .89 / peak); // never over -1 dB
write(gain);
console.log(`${id}: sound ${duration.toFixed(2)} s, ${cues.length} cues, ${Number.isFinite(loud) ? `${(loud + 20 * Math.log10(gain * peak / .5)).toFixed(1)} LUFS` : 'loudness not measured'}, peak ${(20 * Math.log10(gain * peak)).toFixed(1)} dB`);
