// What a face tracker sees of a face, made ready for ours. The tracker (MediaPipe's face landmarker, src/capture) tells how much a face
// does of 51 things that such trackers share: ARKit's names. No face is at nought when it rests, though: brows that are high by nature
// count as raised, a small mouth as pursed. So everybody is measured against their own face at rest. No three.js and no DOM here.
import {Steady} from './pose.js';

/** What a face tracker tells, in the order that tracks are stored in. */
export const CHANNELS = ['browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight', 'eyeLookUpLeft', 'eyeLookUpRight',
  'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight',
  'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel', 'mouthLeft', 'mouthLowerDownLeft', 'mouthLowerDownRight', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight',
  'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper', 'mouthSmileLeft', 'mouthSmileRight', 'mouthStretchLeft', 'mouthStretchRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight', 'noseSneerLeft', 'noseSneerRight'];
const N = CHANNELS.length, at = Object.fromEntries(CHANNELS.map((name, i) => [name, i]));
/** The channel of the other side, for a face as a mirror shows it. */
const OTHER = CHANNELS.map(name => at[name.endsWith('Left') ? name.replace(/Left$/, 'Right') : name.endsWith('Right') ? name.replace(/Right$/, 'Left') : name === 'jawLeft' ? 'jawRight' : name === 'jawRight' ? 'jawLeft' : name]);
/** How much of a channel a face at rest may show at most; more than that is meant. */
const AT_REST = CHANNELS.map(name => /^brow|^mouthPucker/.test(name) ? .9 : /^eyeLook|^eyeSquint/.test(name) ? .4 : /^mouthShrug|^eyeBlink/.test(name) ? .3 : .15);
/** How much stronger or weaker ours answer. */
const GAIN = CHANNELS.map(name => /^mouthSmile|^mouthFrown|^cheekPuff/.test(name) ? 1.3 : /^eyeLook|^noseSneer|^mouthPucker|^mouthFunnel/.test(name) ? 1.2 : /^eyeSquint|^cheekSquint/.test(name) ? .7 : /^jawOpen/.test(name) ? 1.1 : 1);
const BLINK = [at.eyeBlinkLeft, at.eyeBlinkRight], LOOKS = ['Left', 'Right'].map(side => ['Down', 'In', 'Out', 'Up'].map(way => at[`eyeLook${way}${side}`])), smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The same face as a mirror shows it. */
export const mirrorFace = values => Float32Array.from(OTHER, i => values[i]);

/** What our face does for what the tracker tells of one whose rest is known: raw, rest and out are 51 numbers each. */
export function shown(raw, rest, out = new Float32Array(N)) {
  const moved = i => raw[i] >= rest[i] ? (raw[i] - rest[i]) / Math.max(.05, 1 - rest[i]) : (raw[i] - rest[i]) / Math.max(.05, rest[i]);
  for (let i = 0; i < N; i++) out[i] = Math.max(0, Math.min(1, moved(i) * GAIN[i]));
  // Brows that sink below their rest are drawn down, which trackers seldom call by its name.
  const inner = Math.max(0, -moved(at.browInnerUp));
  for (const [down, up] of [[at.browDownLeft, at.browOuterUpLeft], [at.browDownRight, at.browOuterUpRight]]) out[down] = Math.min(1, out[down] + .8 * Math.max(0, -moved(up)) + .5 * inner);
  // Lids are open or shut, and little in between. Behind a shut lid nobody sees where the eye looks, and trackers guess: down, with a frown.
  BLINK.forEach((i, side) => {
    const shut = out[i] = smooth(.12, .7, moved(i));
    for (const j of LOOKS[side]) out[j] *= 1 - shut;
    out[side ? at.browDownRight : at.browDownLeft] *= 1 - .8 * shut;
  });
  // Lips that are pursed by nature leave a tracker little room to tell when they are meant to be.
  out[at.mouthPucker] = smooth(.25, 1, out[at.mouthPucker]) * (1 - .7 * Math.max(out[BLINK[0]], out[BLINK[1]]));
  return out;
}

/** A face followed as it moves, for showing at once what a camera sees. Its rest is what it shows at first, and then what it mostly does. */
export class FaceFollowing {
  constructor({mirror = false} = {}) { Object.assign(this, {mirror, rest: null, steady: new Steady(N, 3, 12), out: new Float32Array(N), last: null}); }

  /** raw: 51 numbers 0 .. 1 as the tracker tells them. Returns 51 numbers for ours. */
  step(raw, dt) {
    const values = this.last = this.mirror ? mirrorFace(raw) : raw, rest = this.rest ??= Float32Array.from(values, (v, i) => Math.min(v, AT_REST[i]));
    for (let i = 0; i < N; i++) rest[i] = Math.min(AT_REST[i], rest[i] + (values[i] - rest[i]) * Math.min(1, dt / 12));
    return this.steady.step(shown(values, rest, this.out), dt);
  }

  /** The face as it is now is at rest. */
  calm() { if (this.last) this.rest = Float32Array.from(this.last, (v, i) => Math.min(v, AT_REST[i])); }
}

/**
 * The face of a whole take. samples: [{t: seconds, shapes: 51 numbers or null}], in order; from: the second it begins; frames at `fps`.
 * Returns frames x 51 bytes, 0 .. 255, or null if no face was seen for most of it.
 */
export function faceTrack(samples, from, frames, fps, {mirror = false} = {}) {
  const given = samples.filter(s => s.shapes).map(s => ({t: s.t, shapes: mirror ? mirrorFace(s.shapes) : s.shapes}));
  if (given.length < 4 || given.length < samples.length * .4) return null;
  // Rest is what the face does most of the time: half of the time less, half of the time more.
  const rest = Float32Array.from(AT_REST, (most, i) => Math.min(most, given.map(s => s.shapes[i]).sort((a, b) => a - b)[Math.floor(given.length * .5)]));
  const track = new Float32Array(frames * N), raw = new Float32Array(N);
  for (let f = 0, k = 0; f < frames; f++) {
    const t = from + f / fps;
    while (k < given.length - 2 && given[k + 1].t < t) k++;
    const [a, b] = [given[k], given[Math.min(k + 1, given.length - 1)]], part = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
    for (let i = 0; i < N; i++) raw[i] = a.shapes[i] + (b.shapes[i] - a.shapes[i]) * part;
    shown(raw, rest, track.subarray(f * N, f * N + N));
  }
  // Steadied a little, forwards and backwards; lids less, they are quick.
  const out = new Uint8Array(frames * N);
  for (let i = 0; i < N; i++) {
    const keep = BLINK.includes(i) ? .85 : .6, there = new Float32Array(frames), back = new Float32Array(frames);
    for (let f = 0, v = track[i]; f < frames; f++) there[f] = v += (track[f * N + i] - v) * keep;
    for (let f = frames - 1, v = track[f * N + i]; f >= 0; f--) back[f] = v += (track[f * N + i] - v) * keep;
    for (let f = 0; f < frames; f++) out[f * N + i] = Math.round((there[f] + back[f]) / 2 * 255);
  }
  return out;
}
