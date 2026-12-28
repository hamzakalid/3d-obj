// What a living person does on top of any movement: breathes, blinks, looks about, shifts their
// weight, and moves the lips while talking. Nothing here is recorded; it never quite repeats.
import {MathUtils, Quaternion, Vector3} from 'three/webgpu';
import {mulberry32} from './body.js';

const {clamp, damp, degToRad: rad, lerp, smoothstep: soft} = MathUtils;
const CALM = {idle: 1, talk: 1, sit: 1, gesture: .5, emotion: .4}; // how much room other movements leave
const SHUT = .07, OPEN = .16; // seconds for the lids to fall and to rise
/** What the movements being played leave room for: {calm, standing, talks, asleep}. */
export function roomFor(tracks) {
  let sum = 0, calm = 0, standing = 0;
  for (const {weight, clip: {about}} of tracks) {
    const own = CALM[about.category] ?? .15;
    sum += weight;
    calm += weight * own;
    if (about.ground === 'stand' && own === 1) standing += weight;
  }
  return {calm: calm / (sum || 1), standing: standing / (sum || 1), talks: Boolean(tracks.at(-1)?.clip.about.talks), asleep: Boolean(tracks.at(-1)?.clip.about.keywords?.includes('asleep'))};
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const ASIDE = new Vector3(), Q = new Quaternion(), R = new Quaternion(), S = new Quaternion();

// Vowels as the mouth shows them, with how often they come.
const VOWELS = [[{a: .36, e: .14}, 4], [{a: .72, e: .1}, 2], [{e: .5, a: .22}, 2.5], [{e: .62}, 2], [{o: .5, a: .16}, 2], [{o: .66}, 1.5]];

/** Lips in speech: syllables in phrases, with pauses for breath between them. */
export class Speech {
  constructor(rng) {
    this.rng = rng;
    this.at = 0;
    this.left = 0; // syllables until the next pause
    this.now = this.next = this.pause();
    this.lips = {a: 0, o: 0, e: 0};
    this.stress = 0; // of the syllable being said, for the head to nod with
  }

  pause() { return {vowel: {}, closed: true, loud: 0, length: .25 + this.rng() ** 2 * .8}; }

  syllable() {
    const {rng} = this;
    if (this.left-- <= 0) {
      this.left = 4 + rng() * 11 | 0;
      return this.pause();
    }
    let pick = rng() * VOWELS.reduce((sum, [, often]) => sum + often, 0);
    const [vowel] = VOWELS.find(([, often]) => (pick -= often) < 0) ?? VOWELS[0], loud = rng() < .3 ? 1 + rng() * .25 : .55 + rng() * .35;
    return {vowel, loud, closed: rng() < .28, length: (loud > .95 ? .19 : .13) + rng() * .07 + (this.left ? 0 : .09)};
  }

  update(dt) {
    this.at += dt;
    while (this.at >= this.now.length) {
      this.at -= this.now.length;
      this.now = this.next;
      this.next = this.syllable();
    }
    const {now, next, lips} = this, u = this.at / now.length, hump = Math.sin(Math.PI * u) ** 2;
    // Between syllables the mouth only half closes, but for the likes of m, b and p.
    const least = lerp(now.closed ? 0 : .4, next.closed ? 0 : .4, u), open = now.loud * lerp(least, 1, hump);
    for (const k in lips) {
      const own = now.vowel[k] ?? 0, coming = next.vowel[k] ?? 0;
      lips[k] = damp(lips[k], open * lerp(own, coming, .5 * soft(u, .5, 1)), 26, dt);
    }
    this.stress = damp(this.stress, now.loud > .95 ? 1 : 0, 7, dt);
  }
}

export class Life {
  constructor(seed = 7) {
    const rng = this.rng = mulberry32(seed);
    this.phase = Array.from({length: 8}, () => rng() * 9);
    this.time = 0;
    this.blinkIn = 1 + rng() * 3;
    this.lids = 0;
    this.speech = new Speech(rng);
    this.gaze = {x: 0, y: 0, in: 1.5}; // degrees to their left and down, and seconds until it moves on
    this.eyes = {x: 0, y: 0};
    this.head = {x: 0, y: 0, vx: 0, vy: 0};
    this.side = {goal: 0, from: 0, at: 0, in: 4, x: 0}; // metres the hips stand off the middle
  }

  /** calm: 0..1, how still the movement is; standing: 0..1; still: the lids stay as they are; asleep: they stay shut. */
  update(dt, {calm = 1, standing = 1, talking = false, still = false, asleep = false} = {}) {
    if (!dt) return;
    this.time += dt;
    Object.assign(this, {calm: damp(this.calm ?? calm, calm, 5, dt), standing: damp(this.standing ?? standing, standing, 5, dt), talking});
    if (asleep) Object.assign(this, {gaze: {x: 0, y: 0, in: .5}, eyes: {x: 0, y: 0}});
    else this.look(dt);
    this.blink(dt, still, asleep);
    this.shift(dt);
    if (talking) this.speech.update(dt);
  }

  look(dt) {
    const {gaze, eyes, head, rng} = this;
    gaze.in -= dt;
    if (gaze.in < 0) {
      // Mostly back to where the head points, with short glances away.
      const away = Math.hypot(gaze.x, gaze.y) < 4 && rng() < .55, far = away ? 5 + rng() ** 2 * 13 : rng() * 2.5, angle = rng() * Math.PI * 2;
      const x = Math.cos(angle) * far, y = Math.sin(angle) * far * .45;
      if (Math.hypot(x - gaze.x, y - gaze.y) > 9 && rng() < .6) this.blinkIn = Math.min(this.blinkIn, .02); // people blink as they look elsewhere
      Object.assign(gaze, {x, y, in: away ? .5 + rng() * 1.6 : 1 + rng() * 3});
    }
    // The eyes jump, the head follows slowly and not all the way, and the eyes give back what it takes over.
    for (const k of ['x', 'y']) {
      const v = `v${k}`, goal = gaze[k] * .55;
      head[v] += ((goal - head[k]) * 22 - head[v] * 9) * Math.min(dt, .05);
      head[k] += head[v] * Math.min(dt, .05);
      eyes[k] = damp(eyes[k], gaze[k] - head[k], 45, dt);
    }
  }

  blink(dt, still, asleep) {
    this.blinkIn -= dt;
    const t = -this.blinkIn;
    if (t > SHUT + OPEN) this.blinkIn = this.rng() < .12 ? .08 : 1.6 + this.rng() ** 1.5 * 5;
    this.lids = asleep ? damp(this.lids, 1, 9, dt) : still || t <= 0 ? 0 : t < SHUT ? soft(t, 0, SHUT) : 1 - soft(t, SHUT, SHUT + OPEN);
  }

  shift(dt) {
    const {side, rng} = this;
    side.in -= dt;
    if (side.in < 0) Object.assign(side, {from: side.x, goal: (side.goal > 0 ? -1 : 1) * (.006 + rng() * .014), at: 0, in: 5 + rng() * 9});
    side.at += dt;
    side.x = lerp(side.from, side.goal, soft(side.at, 0, 2.2));
  }

  wave(i, seconds) { return Math.sin(this.time * Math.PI * 2 / seconds + this.phase[i]); }

  /**
   * Adds all of it to a pose. rot: 4 numbers per joint, of any length; at: joint name -> index.
   * Returns how far the hips went to the side, in metres.
   */
  pose(rot, at, legLength) {
    const {calm = 1, standing = 1, head, eyes, side, talking} = this;
    const turn = (name, axis, degrees, before = false) => {
      const o = at[name] * 4;
      Q.fromArray(rot, o);
      R.setFromAxisAngle(axis, rad(degrees));
      (before ? Q.premultiply(R) : Q.multiply(R)).toArray(rot, o);
    };
    // Breath: quick in, slow out, a rest at the end.
    const p = (this.time / 4.3 + this.phase[0]) % 1, air = (soft(p, 0, .4) - soft(p, .42, .92)) * (.35 + .65 * calm);
    turn('spine_2', X, -.7 * air);
    turn('spine_3', X, -1.1 * air);
    turn('neck', X, 1.2 * air);
    for (const [s, sign] of [['left', 1], ['right', -1]]) {
      turn(`${s}_shoulder`, Z, sign * 1.7 * air);
      turn(`${s}_arm`, Z, -sign * 1.1 * air);
      turn(`${s}_elbow`, Y, sign * calm * .8 * this.wave(s === 'left' ? 1 : 2, 6.1));
    }
    turn('spine_1', Z, calm * .35 * this.wave(3, 9.7));
    const nod = talking ? this.speech.stress * 1.6 : 0;
    turn('neck', Y, calm * (head.x * .4 + .5 * this.wave(4, 7.3)));
    turn('head', Y, calm * head.x * .6);
    turn('neck', X, calm * (head.y * .4 + .4 * this.wave(5, 5.9)));
    turn('head', X, calm * head.y * .6 + nod);
    turn('head', Z, calm * (.7 * this.wave(6, 12.7) - head.x * .08));
    for (const eye of ['left_eye', 'right_eye']) {
      turn(eye, Y, clamp(eyes.x, -16, 16) * (.4 + .6 * calm));
      turn(eye, X, clamp(eyes.y, -7, 7) * (.4 + .6 * calm));
    }
    // Weight goes from foot to foot: the legs lean, the feet stay flat where they are.
    const over = side.x * calm * standing, lean = MathUtils.radToDeg(over / legLength);
    if (!over) return ASIDE.set(0, 0, 0);
    for (const s of ['left', 'right']) {
      const [leg, knee, foot] = ['leg', 'knee', 'foot'].map(k => at[`${s}_${k}`] * 4);
      const flat = S.fromArray(rot, leg).multiply(R.fromArray(rot, knee)).normalize().clone().multiply(R.fromArray(rot, foot));
      turn(`${s}_leg`, Z, -lean, true);
      S.fromArray(rot, leg).multiply(R.fromArray(rot, knee)).normalize();
      S.conjugate().multiply(flat).toArray(rot, foot);
    }
    turn('spine_1', Z, lean * .8);
    return ASIDE.set(over, 0, 0).applyQuaternion(Q.fromArray(rot, at.hips * 4).normalize());
  }

  /** Lips and lids: {blink, talk_a, talk_o, talk_e}. */
  get face() {
    const {a, o, e} = this.speech.lips, on = this.talking ? 1 : 0;
    return {blink: this.lids, talk_a: a * on, talk_o: o * on, talk_e: e * on};
  }
}
