// Passers-by who hit back: a few brave ones stay when others run. They stand around whoever began it with their fists up, change their places, and come in one after the other.
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const RING = 2.15, NEAR = 1.05, MOST = 3, LONG = 26; // metres that they keep, and from which they strike; how many at a time; seconds until they have had enough
/** What they strike with: act: the movement; hit, over: seconds until it lands and until they step back; much: of the hundred that the player has. */
const BLOWS = [{act: 'punch', hit: .42, over: .8, much: 9}, {act: 'punch-cross', hit: .3, over: .85, much: 7}, {act: 'kick-front', hit: .42, over: .95, much: 12}];

/** Whether somebody is of the kind that does not run. */
export const brave = p => p.id % 5 === 2 || p.id % 11 === 4;

export class Brawl {
  /** foe: {at: {x, z}, open(): whether one can still fight with them, struck(p, blow)}. */
  constructor(passers, foe, random = Math.random) { Object.assign(this, {passers, foe, random, list: new Set(), turn: null, pause: 1.1}); }

  /** One more, if there is room. */
  join(p, now) {
    if (this.list.has(p)) return true; if (this.list.size >= MOST || !this.passers.open(p) || p.doing === 'sit') return false;
    this.passers.alone(p); Object.assign(p, {doing: 'brawl', brawl: this, edge: null, time: 0, act: null, angry: now + LONG, place: Math.atan2(p.x - this.foe.at.x, p.z - this.foe.at.z), moves: .4, blow: null, fear: {at: this.foe.at, until: now + LONG}});
    this.list.add(p); return true;
  }
  /** Somebody who was struck and staggers: comes back at whoever did it. */
  wakes(p, now) { if (this.list.has(p)) return true; if (this.list.size >= MOST) return false; Object.assign(p, {brawl: this, angry: now + LONG, place: Math.atan2(p.x - this.foe.at.x, p.z - this.foe.at.z), moves: .4}); this.list.add(p); return true; }
  leave(p) { this.list.delete(p); if (this.turn === p) this.turn = null; p.brawl = null; }
  /** Those who were struck come back into it, once they stand again. */
  update(dt) { for (const p of this.list) if (!this.passers.people.includes(p) || p.hp <= 0) this.leave(p); this.pause -= dt; }
  end(p, now) { this.leave(p); p.fear = {at: this.foe.at, until: now + 6}; this.passers.run(p); }

  /** What one of them does, once a frame. */
  act(p, dt, now, bodies) {
    const {foe, passers} = this, d = far(p, foe.at), way = Math.atan2(foe.at.x - p.x, foe.at.z - p.z); p.face = way;
    if (!foe.open() || now > p.angry || d > 14) { this.end(p, now); return; }
    if (p.strikes) { // in the middle of a blow
      const s = p.strikes; s.time += dt; p.act = s.time < s.over ? s.act : 'fight-stance'; passers.steer(p, dt, 0, 0, 0, []);
      if (!s.done && s.time >= s.hit) { s.done = true; if (d < NEAR + .65 && Math.abs(wrap(way - p.heading)) < .9) foe.struck(p, s); }
      if (s.time > s.over + .15) { p.strikes = null; if (this.turn === p) { this.turn = null; this.pause = .5 + this.random() * 1.1; } p.moves = 0; }
      return;
    }
    if (!this.turn && this.pause <= 0 && d < RING + 1.6 && (this.last !== p || this.list.size < 2)) this.turn = this.last = p;
    const comes = this.turn === p, off = wrap(way - p.heading); let x, z, near;
    if (comes) { x = foe.at.x; z = foe.at.z; near = NEAR; } else {
      if ((p.moves -= dt) < 0) { p.moves = 1.6 + this.random() * 2; p.place = Math.atan2(p.x - foe.at.x, p.z - foe.at.z) + (this.random() - .5) * 1.7; for (const o of this.list) if (o !== p) { const by = wrap(p.place - o.place); if (Math.abs(by) < .9) p.place += (by < 0 ? -1 : 1) * (.9 - Math.abs(by)); } }
      x = foe.at.x + Math.sin(p.place) * RING; z = foe.at.z + Math.cos(p.place) * RING; near = .3;
    }
    const dx = x - p.x, dz = z - p.z, left = Math.hypot(dx, dz), goes = left > near + (p.act === 'fight-stance' && !comes ? .45 : 0);
    if (goes) { p.act = null; passers.steer(p, dt, dx, dz, Math.min(d > 5 ? 3.6 : comes ? 2.3 : 1.5, .5 + (left - near) * 2.4), []); return; }
    p.act = 'fight-stance'; passers.steer(p, dt, 0, 0, 0, []);
    if (comes && Math.abs(off) < .5) p.strikes = {...BLOWS[Math.floor(this.random() * BLOWS.length)], time: 0, done: false};
  }
}
