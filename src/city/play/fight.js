// The rules of a fight, without any picture: which blow follows which, when it lands, whom it can reach, what one can take, and the rounds of a pistol.

/**
 * clip, from, hit, to: seconds of the movement in which the blow begins, lands and is over; rate: how fast it is played; far: metres at which it lands best; much: how much it does (a passer-by takes three);
 * push: metres a second that it throws somebody back; shake: how much the picture feels it; i: its name in gestures.js, for other players.
 */
export const MOVES = {
  jab: {i: 'punch', clip: 'punch', from: .1, hit: .4, to: .7, rate: 1.4, far: 1.02, much: .8, push: 1.5, shake: .5}, cross: {i: 'punch', clip: 'punch', from: .8, hit: 1.03, to: 1.42, rate: 1.4, far: 1.12, much: 1, push: 2, shake: .7},
  hook: {i: 'cross', clip: 'punch-cross', from: 1.02, hit: 1.22, to: 1.72, rate: 1.2, far: 1.02, much: 1.1, push: 2.3, shake: .8}, front: {i: 'kick', clip: 'kick-front', from: .1, hit: .39, to: .84, rate: 1.15, far: 1.1, much: 1.2, push: 2.9, shake: .9},
  side: {i: 'side', clip: 'kick-side', from: .1, hit: .4, to: .84, rate: 1.15, far: 1.12, much: 1.2, push: 3, shake: .9}, round: {i: 'round', clip: 'kick-roundhouse', from: .1, hit: .41, to: .88, rate: 1.12, far: 1.2, much: 1.4, push: 3.2, shake: 1},
  spin: {i: 'spin', clip: 'kick-spin', from: .06, hit: .53, to: 1.16, rate: 1.25, far: 1.18, much: 1.8, push: 3.9, shake: 1.3}
};
/** What comes after what, for whoever goes on pressing. */
export const COMBOS = {hit: ['jab', 'cross', 'hook', 'round'], kick: ['front', 'side', 'round', 'spin']};
const LINK = .1, FORGET = .75, KEEPS = .45; // seconds of the movement after a hit from which the next blow may follow; after which a combination begins anew; that a key pressed too early still counts

/** One blow after the other. update() gives back what happens: 'start', 'hit', 'end'. */
export class Bout {
  now = null; time = 0; count = 0; wish = null; old = 0; idle = 9;
  /** kind: 'hit' or 'kick'. */
  press(kind) { this.wish = kind; this.old = 0; }
  stop() { this.now = null; this.wish = null; this.count = 0; }
  get move() { return MOVES[this.now] ?? null; }
  /** Seconds, as one sees them, until it lands. */
  get soon() { const m = this.move; return m && !this.landed ? (m.hit - this.time) / m.rate : 0; }
  update(dt) {
    const out = [], m = this.move;
    if (m) {
      this.time += dt * m.rate;
      if (!this.landed && this.time >= m.hit) { this.landed = true; out.push('hit'); }
      if (this.time >= m.to) { this.now = null; this.idle = 0; out.push('end'); }
    } else this.idle += dt;
    if (this.wish) { this.old += dt; if ((!this.now || this.landed && this.time > m.hit + LINK) && this.idle > 0) this.begin(out); else if (this.old > KEEPS) this.wish = null; }
    return out;
  }
  begin(out) {
    if (!this.now && this.idle > FORGET) this.count = 0;
    const list = COMBOS[this.wish]; this.now = list[this.count++ % list.length]; this.time = this.move.from; this.landed = false; this.wish = null; this.idle = 1e-9;
    out.push('start');
  }
}

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Whom a blow is meant for: the nearest in front, as [{x, z}]; those one looks at first. reach: metres. */
export function pick(list, at, heading, reach = 2.6, wide = 1.9) {
  let best = null, least = Infinity;
  for (const o of list) { const dx = o.x - at.x, dz = o.z - at.z, d = Math.hypot(dx, dz); if (d > reach) continue; const off = d < .3 ? 0 : Math.abs(wrap(Math.atan2(dx, dz) - heading)); if (off > wide) continue; const cost = d + off * 1.1; if (cost < least) { least = cost; best = o; } }
  return best;
}
/** Who is met by a blow that lands now. */
export const meets = (move, one, at, heading) => { const dx = one.x - at.x, dz = one.z - at.z, d = Math.hypot(dx, dz); return d < move.far + .42 && (d < .45 || Math.abs(wrap(Math.atan2(dx, dz) - heading)) < .85); };

export const FULL = 100;
const QUIET = 5, HEALS = 9; // seconds without a blow until it gets better; how much a second
/** How much the player can take. */
export class Health {
  value = FULL; since = 99;
  /** Says whether that was too much. */
  hurt(much) { if (this.value <= 0) return false; this.value = Math.max(0, this.value - much); this.since = 0; return this.value === 0; }
  whole() { this.value = FULL; this.since = 99; }
  update(dt) { this.since += dt; if (this.value > 0 && this.since > QUIET) this.value = Math.min(FULL, this.value + HEALS * dt); }
  get matters() { return this.value < FULL; }
}

export const ROUNDS = 12, SPARE = 48;
const BETWEEN = .26, RELOAD = 1.35;
/** A pistol, as numbers. */
export class Pistol {
  loaded = ROUNDS; spare = SPARE; wait = 0; busy = 0;
  /** Whether a shot goes off. */
  shoot() { if (this.wait > 0 || this.busy > 0 || !this.loaded) return false; this.loaded--; this.wait = BETWEEN; return true; }
  /** Whether that begins now. */
  reload() { if (this.busy > 0 || !this.spare || this.loaded === ROUNDS) return false; this.busy = RELOAD; return true; }
  update(dt) { this.wait -= dt; if (this.busy > 0 && (this.busy -= dt) <= 0) { const n = Math.min(ROUNDS - this.loaded, this.spare); this.loaded += n; this.spare -= n; } }
}

/** How far along a -> a + d * far (d: a direction of length 1) somebody who stands at p is met, or Infinity. */
export function meetsLine(a, d, p, far, wide = .3, tall = 1.78) {
  const dx = p.x - a.x, dz = p.z - a.z, flat = d.x * d.x + d.z * d.z; if (flat < 1e-4) return Infinity;
  const t = (dx * d.x + dz * d.z) / flat; if (t < 0 || t > far) return Infinity;
  const y = a.y + d.y * t - p.y; return y > -.05 && y < tall && Math.hypot(a.x + d.x * t - p.x, a.z + d.z * t - p.z) < wide ? t : Infinity;
}
