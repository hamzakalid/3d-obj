// What players tell each other. Everything that arrives may come from anybody, so each field has its own rule here and nothing else gets through.
export const VERSION = 1;
export const NAME = 20, SAY = 140, CODE = 2400; // characters
export const NOBODY = 'Somebody'; // whoever sends no name that can be read
const REACH = 900; // metres from the middle of the city

const number = (v, low, high, digits = 2) => (typeof v === 'number' && Number.isFinite(v) ? Number(Math.min(high, Math.max(low, v)).toFixed(digits)) : null);
const id = v => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null);
const color = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);

// Signs that nobody sees: control and formatting signs (the ones that turn what follows round as well), halves of signs, and letters without a picture.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\uffa0]/gu;
const ALONE = /(^|[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\p{P}\s\u200c\u200d])[\u200c\u200d]+|[\u200c\u200d]+$/gu; // joiners say something in Arabic, Persian and between emoji only
const LOUD = /([\p{L}\p{S}\p{P}])\1{20,}/gu, WIDE = /([\ufdfd\u{a9c5}\u{12000}-\u{1254f}])[\ufdfd\u{a9c5}\u{12000}-\u{1254f}]+/gu; // a hundred of the same, and signs as long as a line

/** Text as people may write it: one line, nothing that is not to be seen, nothing that turns the direction of what follows. */
export function plainText(v, most) {
  if (typeof v !== 'string') return '';
  const clean = v.slice(0, most * 4).normalize('NFC').replace(UNSEEN, c => (c === '\u200d' || c === '\u200c' ? c : ' ')).replace(ALONE, '$1').replace(/\p{M}{4,}/gu, m => m.slice(0, 3)).replace(LOUD, (m, c) => c.repeat(20)).replace(WIDE, '$1').replace(/\s+/g, ' ').trim();
  return [...clean].slice(0, most).join('');
}

/** A name in ordinary letters, or '' when nothing in it can be read. */
export function plainName(v) {
  const name = typeof v === 'string' ? plainText(v.slice(0, NAME * 4).normalize('NFKC'), NAME).replace(/[\s(]*\(\d*\)?$/, '') : ''; // party.js puts numbers like (2) behind names
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name) ? name : '';
}

// Letters of other scripts that look like Latin ones, and Arabic ones that people write for each other.
const LIKE = Object.fromEntries(['aаα', 'bвβ', 'cсϲ', 'eеεё', 'hнһ', 'iіι1lɩӏ|', 'jј', 'kкκ', 'mм', 'nпη', 'oоο0ӧ', 'pрρ', 'sѕ5', 'tтτ', 'uυ', 'vν', 'wѡω', 'xхχ', 'yуγ', 'zζ2', 'هة', 'يىی', 'كک'].flatMap(([first, ...rest]) => rest.map(c => [c, first])));
/** What a name looks like at a glance: the same for all names that could be taken for each other. */
export const glance = name => [...name.normalize('NFKD').toLowerCase()].map(c => LIKE[c] ?? c).join('').replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]/gu, '') || name;

/**
 * The state of one player as sent, or null when there is no making sense of it:
 * {v, n: name, c: person code, p: [x, y, z], h: heading, m: movement, s: metres per second, t: when (shared seconds),
 *  g: {i: gesture, t}, a: {k: 'seat' | 'car' | 'ride', ...}, y: {x: words, t}, w: left car, b: touched ball {i: which one, t: when, p: where, v: metres per second}}
 * A seat: i: which one, t: since when it is theirs, w: 1 while they are still on the way to it.
 */
export function checkState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== VERSION || !Array.isArray(raw.p) || raw.p.length !== 3) return null;
  const p = raw.p.map((v, i) => number(v, i === 1 ? -50 : -REACH, i === 1 ? 400 : REACH)), h = number(raw.h, -100, 100, 3), t = number(raw.t, 0, 1e11, 3);
  if (p.includes(null) || h === null || t === null) return null;
  const out = {v: VERSION, n: plainName(raw.n) || NOBODY, c: typeof raw.c === 'string' && raw.c.length <= CODE && /^[\w-]+$/.test(raw.c) ? raw.c : null, p, h, t, m: id(raw.m) ?? 'idle', s: number(raw.s, 0, 60) ?? 0};
  if (raw.g && id(raw.g.i) && number(raw.g.t, 0, 1e11, 3) !== null) out.g = {i: raw.g.i, t: number(raw.g.t, 0, 1e11, 3)};
  if (raw.y && number(raw.y.t, 0, 1e11, 3) !== null && plainText(raw.y.x, SAY)) out.y = {x: plainText(raw.y.x, SAY), t: number(raw.y.t, 0, 1e11, 3)};
  const a = raw.a;
  if (a?.k === 'seat' && id(a.i)) { const since = number(a.t, 0, 1e11, 3); out.a = {k: 'seat', i: a.i, ...(since !== null && {t: since}), ...(a.w && {w: 1})}; }
  if (a?.k === 'car') { const car = checkCar(a); if (car) out.a = {k: 'car', ...car, r: number(a.r, -1, 1) ?? 0, b: a.b ? 1 : 0}; }
  if (a?.k === 'ride' && typeof a.o === 'string' && /^[\w-]{1,64}$/.test(a.o)) out.a = {k: 'ride', o: a.o, q: Math.round(number(a.q, 1, 4) ?? 1)};
  if (raw.w && Array.isArray(raw.w.p) && raw.w.p.length === 3) {
    const car = checkCar(raw.w), at = raw.w.p.map(v => number(v, -REACH, REACH)), turn = number(raw.w.h, -100, 100, 3);
    if (car && !at.includes(null) && turn !== null) out.w = {...car, p: at, h: turn};
  }
  if (raw.b && [raw.b.p, raw.b.v].every(l => Array.isArray(l) && l.length === 3)) {
    const i = number(raw.b.i, 0, 9, 0), since = number(raw.b.t, 0, 1e11, 3), at = raw.b.p.map(v => number(v, -REACH, REACH)), way = raw.b.v.map(v => number(v, -25, 25));
    if (i !== null && since !== null && !at.includes(null) && !way.includes(null)) out.b = {i, t: since, p: at, v: way};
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
