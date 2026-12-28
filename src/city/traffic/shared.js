// Which car is with whom: what all players together say about the cars of the plan. Every page works it out for itself from the same messages and comes to the same end.
//
// A player who drives says {a: {k: 'car', i, t}}, one who got out {w: {i, p, h, t}} for the last car they left. t: since when, in shared seconds.
const FORGET = 150; // seconds that a car stays where somebody left it who has gone home
const LATE = 5; // seconds that a message may take: nobody whom one has long heard can claim to have had a car for longer than that without having said so

/** Whether claim a goes before claim b: whoever was first, and if nobody was, the smaller name. */
export const before = (a, b) => (Math.abs(a.t - b.t) > .002 ? a.t < b.t : a.who < b.who);

export class Shared {
  /** known(id): whether there is such a car in the plan. */
  constructor(known) { Object.assign(this, {known, drivers: new Map(), left: new Map(), since: new Map(), mine: null, riders: new Map(), met: new Map()}); }

  /** The player takes a car; null: is out of it. name: what decides when two come at the same moment, the same on both sides. */
  take(id, t, name = '') { this.mine = id && {id, t, who: name}; if (id) { this.left.delete(id); this.drivers.delete(id); } }
  /** Where the player left a car. */
  leave(id, place) { if (this.mine?.id === id) this.mine = null; this.left.set(id, {...place, who: 'me'}); }

  /** Whether somebody could get into a car now. */
  free(id) { return this.mine?.id !== id && !this.drivers.has(id); }

  /**
   * others: party.others, id -> {name, state}; now: shared seconds; me: our own id for the others, if the line knows it. Fills drivers (car -> {id, t}), left (car -> {p, h, t, who}) and riders (player -> {of, seat}).
   * Returns {lost: somebody was quicker than the player, gone: cars that go back to their place}.
   */
  hear(others, now, me = null) {
    const {drivers, left, since, riders, met, mine} = this, had = new Map(drivers); let lost = false;
    drivers.clear(); riders.clear();
    for (const [id, {name = '', state}] of others) {
      const {a} = state ?? {}; if (!met.has(id)) met.set(id, now);
      if (a?.k === 'car' && this.known(a.i)) {
        const key = `${id} ${a.i}`; if (!since.has(key)) since.set(key, Math.max(a.t ?? state.t ?? now, now - met.get(id) > LATE ? now - LATE : 0));
        const claim = {id, who: me ? id : name, t: Math.max(a.t ?? 0, since.get(key))}, other = drivers.get(a.i);
        if (mine?.id === a.i) { if (met.get(id) > mine.t + LATE || before(mine, claim)) continue; lost = true; } // whoever turns up later cannot throw us out, whatever they say
        if (!other || before(claim, other)) drivers.set(a.i, claim);
        left.delete(a.i);
      }
      if (a?.k === 'ride') riders.set(id, {of: (me ? a.o === me : !others.has(a.o)) ? 'me' : a.o, seat: a.q});
    }
    for (const key of since.keys()) { const [id, car] = key.split(' '), a = others.get(id)?.state?.a; if (a?.k !== 'car' || a.i !== car) since.delete(key); }
    for (const id of met.keys()) if (!others.has(id)) met.delete(id);
    // Cars that stand where somebody got out. The newest word counts, and whoever drives a car now has the last one.
    for (const [id, {state}] of others) {
      const w = state?.w; if (!w || !this.known(w.i) || drivers.has(w.i) || mine?.id === w.i) continue;
      const old = left.get(w.i), same = old?.who === id && old.said === w.t, t = same ? old.t : Math.min(w.t ?? now, now + LATE);
      if (!old || old.who === id || t > old.t) left.set(w.i, {p: w.p, h: w.h, t, said: w.t, who: id, seen: now});
    }
    // Somebody who vanished while driving leaves the car where it was last seen.
    for (const [car, d] of had) if (!drivers.has(car) && !left.has(car) && mine?.id !== car && !others.has(d.id)) left.set(car, {p: null, h: 0, t: now, who: d.id, seen: now});
    const gone = [];
    for (const [car, l] of left) if (l.who !== 'me' && !others.has(l.who)) { if (now - l.seen > FORGET) { left.delete(car); gone.push(car); } } else l.seen = now;
    return {lost, gone};
  }
}
