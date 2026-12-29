// Day 3: one face, filmed close. Each slider is filmed from one end to the other with time standing still, so the
// reel can push it back and forth; the feelings are filmed melting into one another.
import {amountOf, FEELINGS, MAIN, putAmount, putFeeling, shuffle} from '../../../src/app/faces.js';
import {read} from '../../lib/people.mjs';

export const TEXT = 'woman, 30, freckles, short brown hair, grey t-shirt';
export const SLIDERS = ['Size of the nose', 'Jaw', 'Size of the eyes', 'Lips'], FEEL = ['happy', 'laughing', 'surprise', 'angry', 'sad', 'smirk', 'shy', 'proud'];
const face = read(TEXT, 2).spec, copy = o => JSON.parse(JSON.stringify(o)), lerp = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t);
const slider = name => MAIN.flatMap(g => g.sliders).find(s => s[0] === name);
const view = {yaw: 8, tilt: 2, span: .6, look: [0, face.heightCm / 100 - .23, 0]};
const STEPS = 25, EACH = 8, FACES = 10;

/** Two specs mixed, in the named parts of them. */
function mix(a, b, t, parts) {
  const out = copy(a);
  for (const part of parts) {
    const all = {};
    for (const key of new Set([...Object.keys(a[part] ?? {}), ...Object.keys(b[part] ?? {})])) {
      const v = Math.round(lerp(a[part]?.[key] ?? 0, b[part]?.[key] ?? 0, t) * 1000) / 1000;
      if (v) all[key] = v;
    }
    if (part === 'expression' || Object.keys(all).length) out[part] = all; else delete out[part];
  }
  return out;
}
const feeling = id => { const s = copy(face); if (id) putFeeling(s, id); return s; };
const random = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const others = [11, 5, 23, 42].map(seed => { const s = copy(face); shuffle(s, null, random(seed)); return s; }), round = [face, ...others, face];

const shot = more => ({size: [1080, 1440], speed: 0, spec: face, clip: 'idle-female', start: 1, view, track: ['head'], ...more});
export default () => [
  // other faces from the same sliders, one melting into the next, and back to her own
  shot({id: 'morph', frames: (round.length - 1) * FACES, specAt: i => mix(round[Math.floor(i / FACES)], round[Math.floor(i / FACES) + 1], smooth((i % FACES + 1) / FACES), ['sculpt']), facts: {each: FACES, faces: round.length - 1}}),
  ...SLIDERS.map((name, k) => { const [, low, high, weights] = slider(name); return shot({id: `slider${k}`, frames: STEPS, specAt: i => { const s = copy(face); putAmount(s, weights, -1 + 2 * i / (STEPS - 1)); return s; }, facts: {name, low, high, rest: amountOf(face, weights)}}); }),
  shot({id: 'feel', frames: (FEEL.length + 1) * EACH, specAt: i => { const k = Math.floor(i / EACH); return mix(feeling(FEEL[k - 1]), feeling(FEEL[k]), smooth((i % EACH + 1) / EACH), ['expression', 'muscles', 'look']); },
    facts: {each: EACH, names: FEEL.map(id => FEELINGS.find(f => f.id === id).name)}})
];
