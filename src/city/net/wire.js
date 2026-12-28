// What players tell each other. Everything that arrives may come from anybody, so each field has its own rule here and nothing else gets through.
export const VERSION = 1;
export const NAME = 20, SAY = 140, CODE = 2400; // characters
const REACH = 900; // metres from the middle of the city

const number = (v, low, high, digits = 2) => (typeof v === 'number' && Number.isFinite(v) ? Number(Math.min(high, Math.max(low, v)).toFixed(digits)) : null);
const id = v => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null);
const color = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);

/** Text as people may write it: no control signs, nothing that turns the direction of what follows, one line. */
export function plainText(v, most) {
  if (typeof v !== 'string') return '';
  const clean = v.slice(0, most * 4).normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, c => (c === '\u200d' || c === '\u200c' ? c : ' ')).replace(/\p{M}{4,}/gu, m => m.slice(0, 3)).replace(/\s+/g, ' ').trim();
  return [...clean].slice(0, most).join('');
}

/**
 * The state of one player as sent, or null when there is no making sense of it:
 * {v, n: name, c: person code, p: [x, y, z], h: heading, m: movement, s: metres per second, t: when (shared seconds),
 *  g: {i: gesture, t}, a: {k: 'seat' | 'car' | 'ride', ...}, y: {x: words, t}, w: left car}
 */
export function checkState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== VERSION || !Array.isArray(raw.p) || raw.p.length !== 3) return null;
  const p = raw.p.map((v, i) => number(v, i === 1 ? -50 : -REACH, i === 1 ? 400 : REACH)), h = number(raw.h, -100, 100, 3), t = number(raw.t, 0, 1e11, 3);
  if (p.includes(null) || h === null || t === null) return null;
  const out = {v: VERSION, n: plainText(raw.n, NAME) || 'Somebody', c: typeof raw.c === 'string' && raw.c.length <= CODE && /^[\w-]+$/.test(raw.c) ? raw.c : null, p, h, t, m: id(raw.m) ?? 'idle', s: number(raw.s, 0, 60) ?? 0};
  if (raw.g && id(raw.g.i) && number(raw.g.t, 0, 1e11, 3) !== null) out.g = {i: raw.g.i, t: number(raw.g.t, 0, 1e11, 3)};
  if (raw.y && number(raw.y.t, 0, 1e11, 3) !== null && plainText(raw.y.x, SAY)) out.y = {x: plainText(raw.y.x, SAY), t: number(raw.y.t, 0, 1e11, 3)};
  const a = raw.a;
  if (a?.k === 'seat' && id(a.i)) out.a = {k: 'seat', i: a.i};
  if (a?.k === 'car') { const car = checkCar(a); if (car) out.a = {k: 'car', ...car, r: number(a.r, -1, 1) ?? 0, b: a.b ? 1 : 0}; }
  if (a?.k === 'ride' && typeof a.o === 'string' && /^[\w-]{1,64}$/.test(a.o)) out.a = {k: 'ride', o: a.o, q: Math.round(number(a.q, 1, 4) ?? 1)};
  if (raw.w && Array.isArray(raw.w.p) && raw.w.p.length === 3) {
    const car = checkCar(raw.w), at = raw.w.p.map(v => number(v, -REACH, REACH)), turn = number(raw.w.h, -100, 100, 3);
    if (car && !at.includes(null) && turn !== null) out.w = {...car, p: at, h: turn};
  }
  return out;
}

/** i: which car it was in the plan of the city, l: its model, f: its colour, t: since when they have it or left it. */
function checkCar({i, l, f, t}) {
  const since = number(t, 0, 1e11, 3);
  return id(i) && id(l) ? {i, l, f: color(f) ?? '#8a8f94', ...(since !== null && {t: since})} : null;
}

const turnBetween = (a, b, t) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * t; };

const LATE = [.16, .6]; // seconds

/** Smooths what arrives a few times a second into a steady way: everybody is shown a moment late, where they really were. */
export class Track {
  /** late: seconds; by default as much as the pauses between messages ask for. */
  constructor(late = null) {
    this.late = late ?? LATE[0];
    this.fixed = late !== null;
    this.list = [];
    this.offset = null; // their clock against ours
  }

  push(state, now) {
    const last = this.list.at(-1);
    if (last && state.t < last.t - 2) { this.list = []; this.offset = null; this.push(state, now); return; } // their clock was set right
    // Clocks of players differ; the quickest message seen so far shows by how much, slowly forgotten.
    const offset = now - state.t;
    this.offset = this.offset === null || offset < this.offset ? offset : this.offset + Math.min(.02, (offset - this.offset) * .05);
    if (last && state.t <= last.t) { if (state.t === last.t) this.list[this.list.length - 1] = state; return; }
    if (last && !this.fixed) { // a message has to be here before the one ahead of it was reached
      const pause = Math.min(.5, state.t - last.t) + Math.min(.4, offset - this.offset), want = Math.min(LATE[1], Math.max(LATE[0], pause * 1.25));
      if (last.s > .05) this.late += Math.max(-.004, Math.min(.03, (want - this.late) * .3));
    }
    if (last && Math.hypot(state.p[0] - last.p[0], state.p[1] - last.p[1], state.p[2] - last.p[2]) > Math.max(12, (state.t - last.t) * 70)) this.list = []; // was moved: not flown
    this.list.push(state);
    if (this.list.length > 12) this.list.shift();
  }

  /** {p, h, s, state} as to be shown at `now`, or null. */
  at(now) {
    const {list} = this;
    if (!list.length) return null;
    const t = now - this.offset - this.late, next = list.findIndex(s => s.t > t);
    if (next === 0) return {p: [...list[0].p], h: list[0].h, s: list[0].s, state: list[0]};
    const a = list[next < 0 ? list.length - 1 : next - 1];
    if (next < 0) {
      // Nothing newer: go on for a moment, then stand.
      const before = list.at(-2), ahead = Math.min(.35, t - a.t), span = before ? a.t - before.t : 0;
      if (!before || a.s < .05 || span <= 0 || span > 1) return {p: [...a.p], h: a.h, s: t - a.t > .6 ? 0 : a.s, state: a};
      return {p: a.p.map((v, i) => v + (v - before.p[i]) / span * ahead), h: a.h, s: t - a.t > .6 ? 0 : a.s, state: a};
    }
    const b = list[next], u = (t - a.t) / (b.t - a.t);
    return {p: a.p.map((v, i) => v + (b.p[i] - v) * u), h: turnBetween(a.h, b.h, u), s: a.s + (b.s - a.s) * u, state: u > .5 ? b : a};
  }
}
