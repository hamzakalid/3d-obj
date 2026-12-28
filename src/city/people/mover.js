// Decides which movements a person plays, how much of each and at which moment, so that feet stay where they are put down.
// Pure numbers, no three.js: player.js (the engine's full person) and light.js (light people) draw what stands in `tracks`.
//
// A clip has a true speed: meta.travel times the height of this person's hips. Steps are taken as often as the ground asks for:
// steps per second = speed / length of the step now being taken. All walks run on one clock that is 0 when the left foot comes down.
import {shareOf} from './bones.js';

/** left: when in the loop the left foot comes down, measured with tools/gaits.mjs on the engine's own bodies. */
const LEFT = {'walk-female': .345, 'walk-male': .759, 'stroll-female': .382, 'stroll-male': .789, 'walk-relaxed': .075, 'walk-happy': .12, 'walk-texting': .05, 'walk-carry': .979, 'walk-catwalk': .545,
  'walk-backwards': .458, jog: .48, run: .036, sprint: .05};
/** from, to: between which shares of its true speed a gait is shown alone; in between two are mixed. The run alone leaps like a deer, 1.7 steps a second: people run by jogging with a longer step. */
const GAITS = [{id: 'walk', from: .85, to: 1.5}, {id: 'jog', from: .9, to: 1.1}, {id: 'run', from: 1.5, to: 1.5}, {id: 'sprint', from: 1.1, to: 9}];
const ASIDE = 1.4, BEHIND = 1.8; // radians the hips turn at most towards where the feet go while the chest looks elsewhere; from which angle on one walks backwards
/** Movements that each sex has of its own. */
const BOTH = new Set(['idle', 'look-around', 'yawn', 'walk', 'stroll', 'sit', 'sit-table', 'sit-down', 'stand-up', 'talk', 'listen', 'wave', 'phone-call', 'phone-text', 'read', 'drink', 'knock', 'work-table']);
/** What can be done while walking. mask: which part of the body; once: seconds of the clip to play, else until quiet(). */
export const GESTURES = {
  wave: {clip: 'wave', mask: 'right', once: true}, phone: {clip: 'phone-call', mask: 'right'}, text: {clip: 'phone-text', mask: 'both'}, clap: {clip: 'clap', mask: 'both', once: true},
  point: {clip: 'point', mask: 'left', once: true}, cheer: {clip: 'cheer-fist', mask: 'right', once: true}, talk: {clip: 'talk', mask: 'both'}, 'rest-left': {clip: 'sit', mask: 'left'}, 'rest-right': {clip: 'sit', mask: 'right'}, drink: {clip: 'drink', mask: 'right', once: true}, thumbs: {clip: 'thumbs-up', mask: 'left', once: true}, reel: {clip: 'hurt', mask: 'both'}
};
/** The jump clip in seconds: bent knees, off the ground, on the ground, up again. */
const JUMP = {bend: 9 / 24, off: 11.5 / 24, land: 32 / 24, up: 41 / 24};
const TURNING = .5, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), frac = v => v - Math.floor(v);

export class Mover {
  /**
   * clips: id -> {duration, loop, travel (hip heights a second), hipZ: [first, last] (hip heights)}, asked for with `need(id)`, may be undefined until loaded.
   * hip: metres from the floor to the hips. walk: which walk is this person's own.
   */
  constructor(need, {sex = 'female', hip = .85, walk = 'walk', idle = 'idle'} = {}) {
    Object.assign(this, {need, sex, hip, walk, still: idle, clock: Math.random(), speed: 0, turn: 0, side: 0, twist: 0, pitch: 0, pull: 0, bent: 0, low: false, backs: false, tracks: [], layers: [], over: [], ahead: 0, lean: 0, time: Math.random() * 9, state: 'move', weights: new Map(), onShift: () => {}});
  }

  name(id) { return BOTH.has(id) ? `${id}-${this.sex}` : id; }
  clip(id) { return this.need(this.name(id)); }

  /** Metres a second at which `id` was walked, for this person. */
  paceOf(id) { return (this.clip(id)?.travel ?? 1.2) * this.hip; }

  // ---- what the game tells

  /** speed: metres a second forwards (below zero: backwards); turn: radians a second to the left; side: metres a second to the left without turning (aiming, fighting). `low`: with bent knees. */
  go(speed, turn = 0, side = 0) { this.wish = {speed, turn, side}; }

  /** Off the ground, with this much upwards speed; call air() every frame and land() at the end. */
  jump(up = 3.6) {
    if (this.state !== 'move' && this.state !== 'act') return false;
    this.quit(.12);
    this.state = 'air';
    this.up = up;
    this.push({id: 'jump', time: JUMP.bend, fade: .07, free: true});
    return true;
  }
  /** vy: upwards speed now. Falling from a ledge: call jump(0) first. */
  air(vy) {
    const top = this.layers.at(-1);
    if (this.state !== 'air' || !top) return;
    const part = this.up > 1 ? clamp((1 - vy / this.up) / 2, 0, 1) : clamp(.5 - vy / 8, .5, 1);
    top.goalTime = JUMP.off + part * (JUMP.land - JUMP.off - .05);
  }
  /** Onto something low, after jump(): on the way over the edge the knees are bent and the hands down. share: how much of the way is done. */
  mount(share) {
    const top = this.layers.at(-1);
    if (this.state !== 'air' || !top || top.id === 'crouch') return;
    if (share > .35 && this.clip('crouch')) this.push({id: 'crouch', time: 0, fade: .13}); else top.goalTime = JUMP.off + .1;
  }
  land() {
    const top = this.layers.at(-1);
    if (this.state !== 'air' || !top) return;
    this.state = 'move';
    if (top.id === 'crouch') { this.quit(.3); return; }
    const running = Math.abs(this.speed) > 1;
    Object.assign(top, {time: Math.max(top.time, JUMP.land), goalTime: null, free: false, rate: running ? 1.6 : 1.25, until: running ? JUMP.land + .12 : JUMP.up, fadeOut: running ? .22 : .25});
  }

  /** How far in front of the seat somebody stands who is about to sit down, in metres. */
  get reach() { const c = this.clip('sit-down'), s = this.clip('sit'); return c && s ? (c.hipZ[0] - c.hipZ[1]) * this.hip : .4; }

  /**
   * Sits down. Put the person on the seat (hips above its middle, back to the backrest) in the same frame: the movement starts `reach` metres in front of it.
   * how: 'sit' on a bench or chair, 'drive' in a car (at once: without sitting down first).
   */
  sit(how = 'sit', {atOnce = how === 'drive'} = {}) {
    const loop = this.clip(how), down = this.clip('sit-down');
    if (!loop || !down || this.state === 'sit') return false;
    this.quit(.2);
    this.state = 'sit';
    if (atOnce) this.push({id: how, time: 0, fade: 0});
    else {
      this.ahead = this.reach; // whoever still stands does so in front of the seat
      this.push({id: 'sit-down', time: 0, fade: .25, z: loop.hipZ[0] - down.hipZ[1], then: how, rate: this.sex === 'female' ? 1.7 : 1.25});
    }
    return true;
  }
  /** Another way of sitting for whoever sits already: 'sit', 'sit-talk', 'sit-table'. */
  settle(how) {
    const {layers} = this, c = this.clip(how), base = this.clip('sit');
    if (this.state !== 'sit' || !c || !base || layers.length !== 1 || layers[0].then || layers[0].id === how) return false;
    this.push({id: how, time: 0, fade: .6, z: base.hipZ[0] - c.hipZ[0]});
    return true;
  }
  /** Stands up; onShift(metres forwards) is called when the person has to be moved off the seat, in the same frame. atOnce: out of a car. */
  stand({atOnce = false} = {}) {
    if (this.state !== 'sit') return false;
    if (atOnce) { this.layers = []; this.ahead = 0; this.state = 'move'; return true; }
    const up = this.clip('stand-up'), loop = this.clip('sit');
    if (!up) return false;
    this.state = 'rising';
    this.ahead = (up.hipZ[1] - up.hipZ[0]) * this.hip;
    this.push({id: 'stand-up', time: 0, fade: .25, z: loop.hipZ[0] - up.hipZ[0], rate: 1.25, risen: true, fadeOut: .3});
    return true;
  }

  /** A movement of the whole body on the spot (a dance), until somebody walks or stop() is called. once: just one time. */
  act(id, {once = false} = {}) {
    if (this.state !== 'move' && this.state !== 'act' || !this.clip(id)) return false;
    this.quit(.35);
    this.state = 'act';
    this.push({id, time: 0, fade: .35, once});
    return true;
  }
  stop() { if (this.state === 'act') { this.quit(.3); this.state = 'move'; } }

  /** Something the arms do on top of everything: a name of GESTURES. */
  gesture(name) {
    const g = GESTURES[name], c = g && this.clip(g.clip);
    if (!c) return false;
    this.quiet();
    const mask = name === 'text' && this.state === 'sit' ? 'right' : g.mask; // the other hand stays on the lap: this was made for standing
    this.over.push({id: g.clip, mask, time: 0, weight: 0, goal: 1, once: g.once, fade: .28});
    return true;
  }
  quiet() { for (const o of this.over) { o.goal = 0; o.fade = .35; } }

  // ---- inside

  push(layer) { this.layers.push({weight: layer.fade ? 0 : 1, goal: 1, rate: 1, z: 0, ...layer}); }
  quit(fade) { for (const l of this.layers) { l.goal = 0; l.fade = Math.min(fade, l.fade || fade); } }

  /** Which gaits at which share, and how long a step cycle is, for a speed in metres a second. */
  gaitsAt(speed) {
    const v = Math.abs(speed), own = this.walk;
    if (this.bent > .5 && this.clip('crouch-walk')) return {list: [['crouch-walk', clamp(v / .5, 0, 1)]]};
    if (speed < -.02) return {list: [['walk-backwards', clamp(v / (this.paceOf('walk-backwards') * -1 * .7), 0, 1)]]};
    const list = GAITS.map(g => ({...g, id: g.id === 'walk' ? own : g.id})).map(g => ({...g, pace: this.paceOf(g.id)}));
    if (v <= list[0].pace * .85) return {list: [[own, clamp(v / (list[0].pace * .85), 0, 1) ** .7]]};
    for (let i = 0; i < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (!b || v <= a.pace * a.to) return {list: [[a.id, 1]]};
      if (v < b.pace * b.from) { const t = (v - a.pace * a.to) / (b.pace * b.from - a.pace * a.to); return {list: [[a.id, 1 - t], [b.id, t]]}; }
    }
  }

  update(dt) {
    const {wish = {speed: 0, turn: 0, side: 0}} = this; let {speed: ahead} = wish, twist = 0;
    if (wish.side && Math.hypot(ahead, wish.side) > .08) { // the hips turn to where the feet go, forwards or backwards, and the chest stays where it looks
      const way = Math.atan2(wish.side, ahead), off = Math.abs(way); this.backs = off > BEHIND + (this.backs ? -.25 : .1);
      ahead = Math.hypot(ahead, wish.side) * (this.backs ? -1 : 1); twist = clamp(this.backs ? way - Math.sign(way) * Math.PI : way, -ASIDE, ASIDE);
    }
    this.twist = damp(this.twist, twist, 11, dt); if (Math.abs(this.twist) < .002 && !twist) this.twist = 0;
    // Whoever speeds up leans forwards, whoever stops leans back.
    this.pull = damp(this.pull, dt ? clamp((ahead - this.speed) / Math.max(dt, .05), -16, 16) : 0, 14, dt); this.pitch = this.state === 'move' ? damp(this.pitch, clamp(this.pull * .011, -.1, .13), 9, dt) : damp(this.pitch, 0, 9, dt);
    this.bent = damp(this.bent, this.low ? 1 : 0, 9, dt);
    this.speed = Math.abs(ahead) < .02 && Math.abs(this.speed) < .05 ? 0 : damp(this.speed, ahead, 24, dt);
    this.turn = damp(this.turn, wish.turn, 12, dt);
    this.time += dt;
    if (this.state === 'act' && Math.hypot(wish.speed, wish.side ?? 0) > .2) this.stop();
    const walks = this.gaitsAt(this.speed).list, onSpot = clamp(Math.abs(this.turn) / 2.2, 0, 1) * TURNING * (1 - clamp(Math.abs(this.speed) / .6, 0, 1));
    if (onSpot > .02) walks[0][1] = Math.max(walks[0][1], onSpot); // small steps while turning
    // How far one cycle goes: every gait by its share. The clock then runs as fast as the ground passes by.
    let cycle = 0, natural = 0, sum = 0;
    for (const [id, w] of walks) { const c = this.clip(id); if (!c) continue; cycle += w * Math.abs(c.travel) * this.hip * c.duration; natural += w / c.duration; sum += w; }
    // Whoever turns on the spot hardly gets on and steps as often as they turn.
    const spins = sum ? natural / sum * clamp(Math.abs(this.turn) / 3, 0, 1.6) * (1 - clamp(Math.abs(this.speed) / 1.1, 0, 1)) : 0, rate = Math.max(spins, Math.abs(this.speed) > .05 && cycle ? Math.min(Math.abs(this.speed) / cycle, 2.4) : 0);
    if (sum) this.clock = frac(this.clock + rate * dt);
    this.lean = damp(this.lean, clamp(this.speed * this.turn / 9.8 * .55, -.2, .2), 8, dt);

    // Movements of the whole body lie over walking and standing, the newest on top.
    for (const l of this.layers) {
      const c = this.clip(l.id);
      if (!c) continue;
      if (l.goalTime != null) l.time += clamp(l.goalTime - l.time, -dt * 2, dt * 2.6); else if (!l.free) l.time += dt * l.rate;
      l.weight = clamp(l.weight + (l.goal ? 1 : -1) * (l.fade ? dt / l.fade : 1), 0, 1);
      const left = (l.until ?? c.duration) - l.time;
      if (l.goal && !l.free && l.until && left <= 0) { l.goal = 0; l.fade = l.fadeOut; }
      if (l.goal && l.once && left <= .35) { l.goal = 0; l.fade = .35; this.state = 'move'; }
      if (l.goal && l.then && left <= .3 * l.rate) { this.push({id: l.then, time: 0, fade: .3}); this.ahead = 0; l.then = null; l.after = true; }
      if (l.risen && l.goal && left <= .3 * l.rate) {
        // On their feet: from here on the person stands where they are, not on the seat.
        const far = this.ahead; l.goal = 0; l.fade = .3; l.z -= far / this.hip; this.ahead = 0; this.state = 'move';
        this.layers = this.layers.filter(o => o === l);
        this.onShift(far);
      }
    }
    // What is wholly covered by something newer can go.
    const cover = this.layers.findLastIndex(l => l.weight === 1 && l.goal);
    this.layers = this.layers.filter((l, i) => (l.goal || l.weight > 0) && i >= cover);

    const out = [];
    let left = 1;
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const l = this.layers[i], w = l.weight * l.weight * (3 - 2 * l.weight);
      if (this.clip(l.id) && left * w > 1e-4) out.push({id: this.name(l.id), time: l.time, weight: left * w, z: l.z * this.hip, layer: l});
      left *= 1 - w;
    }
    if (left > 1e-4) {
      let walking = 0;
      for (const [id, w] of walks) {
        const own = this.name(id), c = this.need(own);
        if (!c || w < 1e-4) continue;
        out.push({id: own, time: frac(this.clock + (LEFT[own] ?? 0)) * c.duration, weight: left * w, z: this.ahead});
        walking += w;
      }
      if (walking < .9999) out.push({id: this.name(this.bent > .5 && this.clip('crouch') ? 'crouch' : this.still), time: this.time, weight: left * (1 - walking), z: this.ahead});
    }
    out.reverse();
    for (const o of this.over) {
      const c = this.clip(o.id);
      o.time += dt;
      o.weight = clamp(o.weight + (o.goal ? 1 : -1) * dt / o.fade, 0, 1);
      if (o.once && o.goal && o.time > c.duration - o.fade) o.goal = 0;
      const w = o.weight * o.weight * (3 - 2 * o.weight);
      if (w) out.push({id: this.name(o.id), time: o.time, weight: w, mask: o.mask, z: 0, layer: o});
    }
    this.over = this.over.filter(o => o.goal || o.weight > 0);
    return this.tracks = out;
  }
}
export const maskFor = (names, mask) => Float32Array.from(names, n => shareOf(n, mask));
