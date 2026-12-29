// A small timeline for the reels. Everything on screen is a function of time: seek(t) puts every element where it is
// at second t, so a film can be drawn frame by frame, in any order, and always comes out the same.
export const W = 1080, H = 1920, FPS = 30, BEAT = .5; // 120 beats a minute
/** Beats -> seconds. */
export const b = beats => beats * BEAT;
export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const lerp = (a, z, t) => a + (z - a) * t;

/** Easing as functions of time, 0..1 -> 0..1. Nothing bounces. */
const spring = k => { const end = 1 - (1 + k) * Math.exp(-k); return t => (1 - (1 + k * t) * Math.exp(-k * t)) / end; };
export const E = {
  linear: t => t,
  in2: t => t * t, out2: t => 1 - (1 - t) ** 2,
  in3: t => t ** 3, out3: t => 1 - (1 - t) ** 3, io3: t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
  out4: t => 1 - (1 - t) ** 4, out5: t => 1 - (1 - t) ** 5, in4: t => t ** 4,
  expo: t => t >= 1 ? 1 : 1 - 2 ** (-10 * t),
  expoIn: t => t <= 0 ? 0 : 2 ** (10 * t - 10),
  expoIO: t => t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2,
  spring: spring(9), springSoft: spring(6), springHard: spring(14), // critically damped: arrives without passing its goal
  /** Passes the goal by a hair and comes back, once. */
  settle: t => 1 - Math.exp(-7.5 * t) * Math.cos(2.1 * Math.PI * t) * (1 - t)
};

const UNIT = {x: 0, y: 0, r: 0, s: 1, sx: 1, sy: 1, o: 1, blur: 0, ct: 0, cr: 0, cb: 0, cl: 0, wdth: 100, wght: 700, dash: 0};

/** h('div.a.b', {attr}, ...children): an element. */
export function h(tag, ...rest) {
  const [name, ...classes] = tag.split('.'), svg = ['svg', 'path', 'g', 'rect', 'line', 'circle'].includes(name);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name || 'div');
  if (classes.length) el.setAttribute('class', classes.join(' '));
  for (const part of rest.flat(Infinity)) {
    if (part == null || part === false) continue;
    if (part instanceof Node) el.append(part);
    else if (typeof part === 'object') for (const [k, v] of Object.entries(part)) {
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'css') for (const [p, value] of Object.entries(v)) el.style.setProperty(p, value);
      else if (v != null && v !== false) el.setAttribute(k, v);
    } else el.append(String(part));
  }
  return el;
}

/** Where an element lies inside `inside`, before anything moved: {x, y, w, h}. */
export function boxOf(el, inside) {
  let x = 0, y = 0;
  for (let at = el; at && at !== inside; at = at.offsetParent) { x += at.offsetLeft; y += at.offsetTop; }
  return {x, y, w: el.offsetWidth, h: el.offsetHeight};
}

export class Reel {
  constructor(root) {
    Object.assign(this, {root, tracks: new Map(), windows: new Map(), hooks: [], cues: [], players: [], duration: 0, waiting: []});
  }

  segments(el, prop) {
    let props = this.tracks.get(el);
    if (!props) this.tracks.set(el, props = new Map());
    let segs = props.get(prop);
    if (!segs) props.set(prop, segs = []);
    return segs;
  }

  add(el, prop, seg) {
    const segs = this.segments(el, prop);
    segs.push(seg);
    segs.sort((p, q) => p.t0 - q.t0);
  }

  /** Moves properties to new values, starting from wherever they are at `at`. */
  to(el, props, at, dur = .5, ease = E.expo) {
    for (const one of [el].flat()) for (const [prop, v1] of Object.entries(props)) this.add(one, prop, {t0: at, dur, v1, ease});
    return this;
  }

  /** Comes from these values to where the element rests. Before `at` it is at the values it comes from. */
  from(el, props, at, dur = .5, ease = E.expo) {
    for (const one of [el].flat()) for (const [prop, v0] of Object.entries(props)) this.add(one, prop, {t0: at, dur, v0, ease, rest: true});
    return this;
  }

  fromTo(el, from, to, at, dur = .5, ease = E.expo) {
    for (const one of [el].flat()) for (const [prop, v1] of Object.entries(to)) this.add(one, prop, {t0: at, dur, v0: from[prop], v1, ease});
    return this;
  }

  set(el, props, at = -1e9) { return this.to(el, props, at, 0); }

  /** The element is only there from t0 to t1. */
  show(el, t0 = 0, t1 = Infinity) {
    for (const one of [el].flat()) this.windows.set(one, [...this.windows.get(one) ?? [], [t0, t1]]);
    return this;
  }

  /** The element is gone from second t on, whatever was said before. */
  until(el, t) {
    for (const one of [el].flat()) this.windows.set(one, (this.windows.get(one) ?? [[-Infinity, Infinity]]).map(([a, z]) => [a, Math.min(z, t)]));
    return this;
  }

  /** fn(t) runs at every seek. */
  hook(fn) { this.hooks.push(fn); return this; }
  /** A sound: kind at second `at`. reels/audio.mjs plays them. */
  cue(kind, at, more = {}) { this.cues.push({kind, at: Math.round(at * 1000) / 1000, ...more}); return this; }
  /** A picture that has to be there before the frame counts as drawn. */
  wait(promise) { this.waiting.push(promise); }

  valueOf(segs, prop, t) {
    const rest = UNIT[prop] ?? 0;
    let now = segs[0].v0 !== undefined ? segs[0].v0 : rest;
    for (const seg of segs) {
      if (t < seg.t0) break;
      const v0 = seg.v0 !== undefined ? seg.v0 : now, v1 = seg.rest ? rest : seg.v1;
      if (typeof v1 !== 'number' || typeof v0 !== 'number') { now = v1; continue; }
      const u = seg.dur > 0 ? clamp((t - seg.t0) / seg.dur) : 1;
      now = lerp(v0, v1, u >= 1 ? 1 : seg.ease(u));
    }
    return now;
  }

  async seek(t) {
    this.time = t;
    for (const [el, spans] of this.windows) el.style.visibility = spans.some(([a, z]) => t >= a && t < z) ? '' : 'hidden';
    for (const [el, props] of this.tracks) {
      const v = {};
      for (const [prop, segs] of props) v[prop] = this.valueOf(segs, prop, t);
      const {style} = el;
      if ('x' in v || 'y' in v || 'r' in v || 's' in v || 'sx' in v || 'sy' in v) {
        const s = v.s ?? 1;
        style.transform = `translate3d(${(v.x ?? 0).toFixed(2)}px, ${(v.y ?? 0).toFixed(2)}px, 0) rotate(${(v.r ?? 0).toFixed(3)}deg) scale(${(s * (v.sx ?? 1)).toFixed(4)}, ${(s * (v.sy ?? 1)).toFixed(4)})`;
      }
      if ('o' in v) style.opacity = v.o.toFixed(3);
      if ('blur' in v) style.filter = v.blur > .05 ? `blur(${v.blur.toFixed(2)}px)` : '';
      if ('wdth' in v || 'wght' in v) style.fontVariationSettings = `'wdth' ${(v.wdth ?? 100).toFixed(1)}, 'wght' ${(v.wght ?? 700).toFixed(0)}`;
      if ('ct' in v || 'cr' in v || 'cb' in v || 'cl' in v) style.clipPath = `inset(${(v.ct ?? 0).toFixed(3)}% ${(v.cr ?? 0).toFixed(3)}% ${(v.cb ?? 0).toFixed(3)}% ${(v.cl ?? 0).toFixed(3)}%)`;
      if ('dash' in v) style.strokeDashoffset = v.dash.toFixed(4);
      if ('w' in v) style.width = `${v.w.toFixed(2)}px`;
      if ('hgt' in v) style.height = `${v.hgt.toFixed(2)}px`;
      for (const prop in v) if (prop.startsWith('--')) style.setProperty(prop, typeof v[prop] === 'number' ? v[prop].toFixed(4) : v[prop]);
    }
    for (const fn of this.hooks) fn(t);
    for (const p of this.players) p.at(t);
    if (this.waiting.length) await Promise.all(this.waiting.splice(0));
    for (const p of this.players) p.draw();
  }
}

/** Splits the words of an element into spans that can move on their own. Returns them. */
export function words(el) {
  const text = el.textContent, out = [];
  el.textContent = '';
  for (const [i, word] of text.split(/(\s+)/).entries()) {
    if (i % 2) { el.append(' '); continue; }
    if (!word) continue;
    const span = h('span.w', word);
    el.append(span);
    out.push(span);
  }
  return out;
}

/**
 * Pictures filmed in the engine (reels/capture), played on a canvas. play(at, {from, rate, until, loop}) says which
 * frame shows when; frames are loaded as they are needed and kept for a while.
 */
export class Player {
  constructor(reel, dir, meta) {
    Object.assign(this, {reel, dir, meta, cuts: [], frame: -1, drawn: -1, kept: new Map()});
    this.canvas = h('canvas.seq', {width: meta.width, height: meta.height});
    this.pen = this.canvas.getContext('2d');
    reel.players.push(this);
  }

  /**
   * From second `at` on: frame `from`, then `rate` filmed seconds a second. loop: [first, last] frames to go round in;
   * swing: to the last frame and back again, for ever; hold: stay on `from`; frame: t => the frame, for anything else.
   */
  play(at, {from = 0, rate = 1, loop = null, hold = false, swing = false, frame = null} = {}) {
    this.cuts.push({at, from, rate, loop, hold, swing, frame});
    this.cuts.sort((p, q) => p.at - q.at);
    return this;
  }

  frameAt(t) {
    let cut = this.cuts[0];
    for (const c of this.cuts) if (t >= c.at) cut = c;
    if (!cut) return 0;
    const {frames, fps} = this.meta;
    let f = cut.frame ? cut.frame(t) : cut.hold ? cut.from : cut.from + Math.max(0, t - cut.at) * fps * cut.rate;
    if (cut.swing) { const n = frames - 1; f = ((f % (2 * n)) + 2 * n) % (2 * n); if (f > n) f = 2 * n - f; }
    if (cut.loop) { const [a, z] = cut.loop, n = z - a + 1; f = a + (((f - a) % n) + n) % n; }
    return clamp(Math.round(f), 0, frames - 1);
  }

  load(f) {
    let it = this.kept.get(f);
    if (!it) {
      const img = new Image();
      img.src = `${this.dir}/${String(f + 1).padStart(4, '0')}.${this.meta.ext}`;
      it = {img, ready: img.decode().then(() => { it.done = true; })};
      this.kept.set(f, it);
      if (this.kept.size > 48) this.kept.delete(this.kept.keys().next().value);
    }
    return it;
  }

  at(t) {
    if (this.canvas.style.visibility === 'hidden' || !this.canvas.isConnected) { this.frame = -1; return; }
    let shown = true;
    for (let el = this.canvas.parentElement; el && shown; el = el.parentElement) if (el.style.visibility === 'hidden') shown = false;
    if (!shown) { this.frame = -1; return; }
    this.frame = this.frameAt(t);
    const it = this.load(this.frame);
    if (!it.done) this.reel.wait(it.ready);
  }

  draw() {
    if (this.frame < 0 || this.frame === this.drawn) return;
    const it = this.kept.get(this.frame);
    if (!it?.done) return;
    this.pen.clearRect(0, 0, this.meta.width, this.meta.height);
    this.pen.drawImage(it.img, 0, 0);
    this.drawn = this.frame;
  }

  /** Where a filmed joint is at second t, in the picture's own pixels. */
  spot(name, t) { return this.meta.spots[this.frameAt(t)]?.[name]; }
}
