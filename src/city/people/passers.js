// Where passers-by are and what they do: walk along plan.walks alone or side by side, jog by the sea, stand together and talk, sit on benches, look at
// their phones, wave back. They go round everybody and everything, and come and go where nobody looks. Only numbers here; people.js shows them.
import {mayWalk} from '../plan/lanes.js';

export const randomOf = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** A line that can be asked for the place after so many metres. */
export class Path {
  constructor(line) { this.line = line; this.sum = [0]; for (let i = 1; i < line.length; i++) this.sum.push(this.sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); this.length = this.sum.at(-1); }
  /** out: {x, z, dx, dz}. */
  at(s, out) {
    const {line, sum} = this; let a = 0, b = sum.length - 1;
    while (b - a > 1) { const m = a + b >> 1; if (sum[m] <= s) a = m; else b = m; }
    const l = sum[b] - sum[a] || 1, t = Math.min(1, Math.max(0, (s - sum[a]) / l)), p = line[a], q = line[b];
    out.x = p[0] + (q[0] - p[0]) * t; out.z = p[1] + (q[1] - p[1]) * t; out.dx = (q[0] - p[0]) / l; out.dz = (q[1] - p[1]) / l;
    return out;
  }
}

/** What a place is like, by the use of the block beside it. */
const BESIDE = 48; // metres around the second place
const PLACE = {square: 'square', centre: 'shops', market: 'old', old: 'old', mosque: 'old', towers: 'office', offices: 'office', museum: 'office', houses: 'home', flats: 'home', terrace: 'home', seafront: 'sea', park: 'park', sports: 'park'};
/** How many people a place draws by day, and which share of them is there at night. */
const BUSY = {square: 6, shops: 4, sea: 3, old: 2.4, park: 1.8, office: 1.5, street: 1.2, home: .7, wild: .2}, NIGHT = {square: 1, shops: 1, sea: .9, old: .6, park: .12, office: .35, street: .5, home: .4, wild: 0};
/** Which clothes fit where; what is not named counts once. Words of cast.js. */
const FIT = {
  sea: {dress: 2, shorts: 2.5, sandals: 2, sport: 1.6, suit: .1, work: 0, coat: .4, hoodie: .6}, park: {sport: 1.8, dress: 1.4, suit: .3, work: .2}, wild: {sport: 3, suit: 0, dress: .5, work: 0},
  office: {suit: 5, shirt: 2.2, shorts: .3, sport: .2, dress: .8, sandals: .5}, old: {robe: 3, hijab: 2, suit: .4, sport: .3, shorts: .5}, shops: {sport: .3, work: .5}, square: {sport: .5, work: .4}, home: {suit: .5, work: .8}, street: {}
};
/** Shares of those who do not walk. */
const SITS = .26, STANDS = .22, JOGS = .06;
const TALK = ['talk', 'talk', 'explain'], WAIT = ['look-around', 'arms-crossed', 'hand-on-hip', null];
const WIDE = .74, TOUCH = .46, REACH = 3.4; // metres that two bodies keep between their middles, and have at least; how far ahead people see each other coming
const GAP = .46; // metres in front of a seat where one turns round
const SHOCK = new Set(['flee', 'held', 'hurt', 'down', 'brawl']), LIES = 26; // what people do when somebody wicked is about; seconds that somebody lies there
const FAR = 34; // metres from which on half the pace of thinking is enough

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), AT = {x: 0, z: 0, dx: 0, dz: 1}, AT2 = {x: 0, z: 0, dx: 0, dz: 1}, BODY = {x: 0, y: 0, z: 0};

export class Passers {
  /**
   * around: metres around the viewer that are filled; solids, seats: core/; cast: [{sex, words: Set}] who there is to choose from;
   * sees(x, z): whether the player can see somebody there now. come(p), go(p): somebody is there, or not any more. reach(p): metres before a seat where they stand to sit down.
   */
  constructor(plan, {around = 90, seed = 9, solids = null, seats = null, cast = [], sees = () => false, come = () => {}, go = () => {}, reach = () => GAP} = {}) {
    Object.assign(this, {plan, around, solids, seats, cast, sees, come, go, reach, rng: randomOf(seed), nodes: plan.walks.nodes, junctions: new Map(plan.junctions.map(j => [j.index, j])), people: [], next: 1, near: [], sum: 0, middle: null, night: 0, now: 0, also: null, pair: null}); // also: {x, z} of a second place where people should be, or null
    const south = plan.walks.coast.promenade[0][1] - 40;
    this.edges = plan.walks.edges.map(e => {
      const path = new Path(e.line), mid = path.at(e.length / 2, {}), use = e.block !== null && e.block !== undefined ? plan.blocks[e.block].use : null, wild = plan.coastPath.some(p => Math.hypot(p[0] - mid.x, p[1] - mid.z) < 30);
      const place = ['promenade', 'pier'].includes(e.kind) ? 'sea' : e.kind === 'path' ? (wild ? 'wild' : 'park') : e.kind === 'square' ? 'square' : e.kind === 'pavement' && !use ? (mid.z > south ? 'sea' : 'wild') : PLACE[use] ?? 'street';
      return {...e, path, place, trouble: 0};
    });
    this.spots = this.edges.filter(e => e.crossing === undefined).flatMap(e => Array.from({length: Math.ceil(e.length / 4)}, (_, i) => ({e, s: Math.min(e.length, i * 4 + 2), ...e.path.at(i * 4 + 2, {})})));
  }

  // ---- who is where

  /** The ways within reach, and how much is going on there. */
  survey(viewer) {
    const also = this.also && Math.hypot(viewer.x - this.also.x, viewer.z - this.also.z) > this.around * .4 ? this.also : null, moved = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) > 8 : a !== b);
    if (this.middle && !moved(viewer, this.middle) && !moved(also, this.pair)) return;
    this.middle = {x: viewer.x, z: viewer.z}; this.pair = also && {x: also.x, z: also.z}; this.near = []; this.sum = 0;
    for (const e of this.edges) e.trouble *= .85; // forgotten with time
    for (const o of this.spots) { if (Math.hypot(o.x - viewer.x, o.z - viewer.z) < this.around || also && Math.hypot(o.x - also.x, o.z - also.z) < BESIDE) { this.sum += this.busy(o.e); this.near.push({...o, sum: this.sum}); } }
  }
  busy({place, trouble}) { return BUSY[place] * (1 + (NIGHT[place] - 1) * this.night) / (1 + trouble); }
  /** How full it is around here, 0..1: a street of houses has fewer people than the square. */
  get full() { return Math.min(1, .12 + this.sum / 330); }
  pick() { const v = this.rng() * this.sum; let a = 0, b = this.near.length; while (a < b) { const m = a + b >> 1; if (this.near[m].sum < v) a = m + 1; else b = m; } return this.near[a] ?? null; }

  /** Whether somebody may appear there without being seen to: behind walls, behind one's back, or far away. */
  secret(x, z, viewer) { const far = Math.hypot(x - viewer.x, z - viewer.z); if (this.pair && Math.hypot(x - this.pair.x, z - this.pair.z) < 12) return false; return this.filling ? far > 3.5 : far > 14 && (far > this.around * .74 || !this.sees(x, z)); }

  /** Everybody anew, at once: the player has just come here. keep: those who are there stay. count(): asked once it is known how lively it is here. */
  arrive(viewer, count, keep = false) {
    if (!keep) while (this.people.length) this.leave(this.people.at(-1));
    this.middle = null; this.survey(viewer);
    this.filling = true;
    for (let k = 0, all = count(); k < 600 && this.people.length < all; k++) this.fill(viewer, all);
    this.filling = false;
  }
  leave(p) {
    const i = this.people.indexOf(p); if (i < 0) return;
    this.people.splice(i, 1); this.part(p); this.release(p); this.go(p);
  }
  /** Out of a company; the next one leads. */
  part(p) {
    const {group} = p; if (!group) return;
    group.members = group.members.filter(o => o !== p); p.group = null;
    if (!group.members.length) return;
    if (group.lead === p) { const [lead] = group.members, {edge, s, back, on, crossing} = p; group.lead = lead; Object.assign(lead, {edge, s, back, on, crossing, slot: 0}); for (const o of group.members) o.lead = o === lead ? null : lead; }
    if (group.members.length > 1) return;
    const [last] = group.members, alone = last.lead; Object.assign(last, {group: null, lead: null, towards: null, act: last.doing === 'sit' ? 'sit' : null, over: null});
    if (alone && last.doing === 'walk') this.join(last);
  }
  release(p) { if (p.seat?.by === 'passer') p.seat.by = null; p.seat = null; }

  /** One more, or a company of them, doing what is missing here. */
  fill(viewer, count) {
    const room = count - this.people.length, has = {stand: 0, sit: 0, jog: 0}, {rng} = this;
    for (const p of this.people) if (p.doing in has) has[p.doing]++;
    const want = (kind, share) => has[kind] < count * share * (1 - this.night * (kind === 'jog' ? 1 : .4));
    if (want('sit', SITS) && this.sitting(viewer, room) || want('stand', STANDS) && this.standing(viewer, room)) return;
    const q = this.pick(); if (!q || ![0, 2, -2].every(o => this.secret(q.x - q.dz * o, q.z + q.dx * o, viewer)) || this.people.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 2.2)) return;
    const jog = want('jog', JOGS) && ['sea', 'park', 'wild'].includes(q.e.place), n = jog || q.e.half < 1 ? 1 : Math.min(room, rng() < .56 ? 1 : rng() < .8 ? 2 : 3), back = rng() < .5, lead = this.make(q, {doing: jog ? 'jog' : 'walk', words: jog ? 'sport' : null});
    if (!lead) return;
    Object.assign(lead, {edge: q.e, s: back ? q.e.length - q.s : q.s, back, ...(jog && {pace: 2.95 + rng() * .4, side: .5 + rng() * .5})});
    const group = n > 1 ? {kind: 'walk', lead, members: [lead], time: 0, speaker: 0} : null;
    if (group) Object.assign(lead, {group, side: .3});
    this.put(lead);
    if (group) {
      for (let k = 1; k < n; k++) { const p = this.make(q, {doing: 'walk'}); if (!p) break; Object.assign(p, {group, lead, slot: k === 1 ? WIDE + .04 : -WIDE - .04, pace: lead.pace}); group.members.push(p); this.put(p); }
      if (group.members.length < 2) this.part(lead);
    }
  }

  make({x, z, e}, {doing, words = null, place = e?.place ?? 'street', at = null}) {
    const number = this.dress(place, x, z, words), {rng} = this; if (number < 0) return null;
    const p = {id: this.next++, number, x: at?.[0] ?? x, z: at?.[1] ?? z, y: 0, dx: 0, dz: 1, heading: 0, vx: 0, vz: 0, speed: 0, turning: 0, pace: this.cast[number]?.walk === 'stroll' ? .74 + rng() * .16 : 1.1 + rng() * .34, side: .15 + rng() * .8, slot: 0, doing,
      edge: null, s: 0, back: false, on: null, crossing: null, group: null, lead: null, towards: null, seat: null, face: null, look: null, reply: null, answer: null, watch: null, act: null, over: null, gone: false, faded: false, calm: rng() * 20, stuck: 0, turn: 0, veer: 0, asideX: 0, asideZ: 0, sides: new Map(), dodge: rng() < .5 ? 1 : -1, saved: 0, time: 0, leaves: 40 + rng() * 120, fresh: true};
    return p;
  }
  /** Into the town, once it is known where and how. */
  put(p) {
    if (p.edge) { this.ahead(p, 0, AT); const off = this.offset(p, AT.half); p.x = AT.x - AT.dz * off; p.z = AT.z + AT.dx * off; p.dx = AT.dx; p.dz = AT.dz; p.heading = Math.atan2(AT.dx, AT.dz); }
    if (p.lead) Object.assign(p, this.beside(p, 0, {}), {heading: p.lead.heading});
    p.y = this.plan.ground(p.x, p.z);
    this.people.push(p); this.come(p);
    return p;
  }
  /** Who fits here and does not look like anybody near. */
  dress(place, x, z, words) {
    const {cast, people, rng} = this; if (!cast.length) return 0;
    const near = new Map(); for (const o of people) { const d = Math.hypot(o.x - x, o.z - z); near.set(o.number, Math.min(near.get(o.number) ?? Infinity, d)); }
    let sum = 0; const weights = cast.map((c, i) => { let w = words && !c.words.has(words) ? 0 : 1; for (const [word, much] of Object.entries(FIT[place] ?? {})) if (c.words.has(word)) w *= words === word ? 1 : much; w *= near.has(i) ? clamp((near.get(i) - 16) / 160, .0005, .4) : 1; return sum += w; }), v = rng() * sum;
    return sum ? weights.findIndex(w => w >= v) : -1;
  }

  /** Two to four who stand together and talk, or one who waits or looks at a phone. */
  standing(viewer, room) {
    const {rng, plan} = this, q = this.pick(); if (!q || q.e.place === 'wild' || !this.secret(q.x, q.z, viewer)) return false;
    const n = Math.min(room, rng() < .34 ? 1 : rng() < .6 ? 2 : rng() < .7 ? 3 : 4), side = rng() < .5 ? 1 : -1, off = side * (q.e.half + (n > 1 ? .75 : .45) + rng() * 1.1), x = q.x - q.dz * off, z = q.z + q.dx * off, r = n < 2 ? 0 : .5 + n * .06, turn = rng() * 7;
    if (plan.onRoad(x, z) || this.people.some(o => Math.hypot(o.x - x, o.z - z) < r + 1.5) || Math.abs(plan.ground(x, z) - plan.ground(q.x, q.z)) > .3) return false;
    const places = Array.from({length: n}, (_, i) => { const a = turn + (i + (rng() - .5) * .3) * 2 * Math.PI / n, far = r * (.94 + rng() * .14); return {at: [x + Math.sin(a) * far, z + Math.cos(a) * far], heading: wrap(a + Math.PI + (rng() - .5) * .35)}; });
    if (places.some(({at}) => plan.onRoad(...at) || !this.clear(...at, .42))) return false;
    if (n === 1) places[0].heading = Math.atan2(-q.dz * -side, q.dx * -side) + (rng() - .5) * .8; // towards those who pass by
    const group = n > 1 ? {kind: 'stand', members: [], time: rng() * 4, speaker: Math.floor(rng() * n)} : null;
    for (const {at, heading} of places) {
      const p = this.make(q, {doing: 'stand', at}); if (!p) break;
      Object.assign(p, {heading, face: heading, group, home: {x: at[0], z: at[1], heading}, leaves: 45 + rng() * 110, over: n === 1 && rng() < .62 ? (rng() < .75 ? 'text' : 'phone') : null, act: n === 1 ? WAIT[Math.floor(rng() * 4)] : null});
      if (p.over) p.act = null;
      group?.members.push(p); this.put(p);
    }
    if (group && group.members.length < 2) this.part(group.members[0]);
    return true;
  }

  sitting(viewer, room) {
    const {rng, seats} = this; if (!seats) return false;
    const list = seats.near(viewer.x, viewer.z, this.around).filter(s => !s.by && !['swing', 'lounger'].includes(s.kind)); if (!list.length) return false;
    const near = rng() < .5 ? list.filter(s => Math.hypot(s.at[0] - viewer.x, s.at[2] - viewer.z) < 26) : [], some = near.length ? near : list, seat = some[Math.floor(rng() * some.length)], [x, , z] = seat.at; if (!this.secret(x, z, viewer)) return false;
    const spot = {x, z}, place = this.near.reduce((b, o) => { const d = Math.hypot(o.x - x, o.z - z); return d < b.d ? {d, place: o.e.place} : b; }, {d: 25, place: 'park'}).place, beside = room > 1 && rng() < .5 ? list.find(s => s !== seat && Math.hypot(s.at[0] - x, s.at[2] - z) < 1.7 && Math.abs(s.at[1] - seat.at[1]) < .2) : null;
    if (rng() > BUSY[place] / 3) return false;
    const group = beside ? {kind: 'sit', members: [], time: rng() * 4, speaker: 0} : null;
    for (const s of beside ? [seat, beside] : [seat]) {
      const p = this.make(spot, {doing: 'sit', place, at: [s.at[0], s.at[2]]}); if (!p) break;
      s.by = 'passer';
      Object.assign(p, {seat: s, heading: s.heading, atOnce: true, group, leaves: 60 + rng() * 200, over: !group && rng() < .4 ? 'text' : null});
      group?.members.push(p); this.put(p); p.y = this.floorAt(s);
    }
    if (group && group.members.length < 2) this.part(group.members[0]);
    return true;
  }
  /** Where the feet of somebody on this seat stand. */
  floorAt({at: [x, y, z], heading}) { const fx = x + Math.sin(heading) * GAP, fz = z + Math.cos(heading) * GAP; return this.solids?.floor(fx, fz, y - .12) ?? this.plan.ground(fx, fz); }

  // ---- how they move

  /** Whether somebody fits there: nothing solid between knee and head. */
  clear(x, z, r = .27) { if (!this.solids) return true; BODY.x = x; BODY.z = z; BODY.y = this.plan.ground(x, z); return !this.solids.move(BODY, 0, 0, {r, tall: 1.7, step: .3}); }

  /** The place `far` metres further on the way, over the next corner too. out: {x, z, dx, dz: the way one goes, half}. */
  ahead(p, far, out) {
    let {edge: e, back} = p, s = p.s + far;
    if (s > e.length && p.on) { s -= e.length; e = p.on.edge; ({back} = p.on); }
    e.path.at(back ? e.length - s : s, out);
    if (back) { out.dx = -out.dx; out.dz = -out.dz; }
    out.half = Math.min(e.half * .85, 2.1);
    return out;
  }
  offset(p, half) { return clamp(p.side, -1, 1) * (p.group ? Math.max(0, half - WIDE) : half); } // one keeps to the right
  /** The place of whoever walks with somebody: beside, or behind where it is narrow. */
  beside(p, far, out) {
    const {lead} = p; this.ahead(lead, far, AT2);
    const narrow = AT2.half < .85, off = this.offset(lead, AT2.half) + (narrow ? p.slot * .25 : p.slot);
    if (narrow) this.ahead(lead, far - 1 - (p.slot < 0 ? .9 : 0), AT2);
    out.x = AT2.x - AT2.dz * off; out.z = AT2.z + AT2.dx * off;
    return out;
  }

  /**
   * count: how many there should be; time: seconds all players share, for the lights; bodies: [{x, z}] players; cars: [{x, z, dx, dz, v, long, wide}].
   */
  update(seconds, time, viewer, {count = this.people.length, bodies = [], cars = [], night = 0} = {}) {
    const dt = Math.min(seconds, .1); this.now = time; this.beat = (this.beat ?? 0) + 1;
    if (Math.abs(night - this.night) > .1) { this.night = night; this.middle = null; }
    this.survey(viewer);
    if (this.people.length < count) for (let k = 0; k < 3; k++) this.fill(viewer, count);
    const groups = new Set();
    for (const p of [...this.people]) {
      const far = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      const out = far > this.around * 1.12 && !(this.pair && Math.hypot(p.x - this.pair.x, p.z - this.pair.z) < BESIDE * 1.2), spare = far > 24 && (p.lost || this.people.length > count + 1);
      if (p.gone ? p.faded : (out || spare) && !this.sees(p.x, p.z)) { this.leave(p); continue; }
      if (out) p.gone = true; // fades away first where one could see it
      if (p.group && !groups.has(p.group)) { groups.add(p.group); this.converse(p.group, dt); }
      p.saved += dt;
      if (far > FAR && (this.beat + p.id) % 2) continue;
      const own = p.saved; p.saved = 0; p.time += own;
      if (p.look && time > p.look.until) p.look = null;
      if (p.reply && time > p.reply.at) { p.answer = p.reply.what; p.reply = null; }
      this[p.doing === 'jog' ? 'walk' : p.doing](p, own, time, bodies, cars);
      this.push(p, own, bodies, cars);
      if (!p.group && !p.look && !p.stop && !SHOCK.has(p.doing) && (p.calm -= own) < 0) this.glance(p, time);
    }
  }

  walk(p, dt, time, bodies, cars) {
    const {lead, edge: e} = p, flees = p.doing === 'flee', run = flees || p.doing === 'jog'; let want = p.stop ? 0 : p.pace, tx, tz;
    if (lead) {
      const to = this.beside(p, 1, AT), dx = to.x - p.x, dz = to.z - p.z, along = dx * lead.dx + dz * lead.dz;
      tx = dx; tz = dz; p.dx = lead.dx; p.dz = lead.dz; p.crossing = lead.crossing;
      want = clamp(lead.speed + (along - 1) * 1.3, 0, lead.pace * 1.5);
      if (p.stuck > 5) { this.part(p); if (!p.gone && p.doing === 'walk') this.join(p); return; } // something is between them: from here on alone
      if (lead.speed < .1 && Math.hypot(dx, dz) < 1.4) { want = 0; p.face = lead.face; } else p.face = null;
    } else {
      const left = e.length - p.s; p.face = null;
      if (left < 3 && !p.on) p.on = this.choose(p);
      if (left < .8 && !flees && p.on?.edge.crossing !== undefined && p.crossing === null && !this.mayCross(p.on.edge, time, cars)) { want = 0; this.ahead(p, left + 1.5, AT); p.face = Math.atan2(AT.x - p.x, AT.z - p.z); }
      if (p.crossing !== null) want = Math.max(want, 1.35);
      if (p.group && want) want = this.together(p) ? want : want * .45;
      if (p.watch && time < p.watch.until) { want = 0; p.face = Math.atan2(p.watch.at.x - p.x, p.watch.at.z - p.z); } else p.watch = null;
      this.ahead(p, run ? 2 : 1.15, AT); const off = this.offset(p, AT.half);
      tx = AT.x - AT.dz * off - p.x; tz = AT.z + AT.dx * off - p.z;
      if (want) p.s += Math.max(0, Math.min(.2, .85 - Math.hypot(tx, tz))); // round the inside of a bend the point ahead would wait for them, and they for it
      this.ahead(p, 0, AT); p.dx = AT.dx; p.dz = AT.dz;
    }
    this.steer(p, dt, tx, tz, want, bodies);
    if (!lead) {
      p.s = Math.max(0, p.s + (p.vx * p.dx + p.vz * p.dz) * dt);
      if (p.s >= e.length && p.on) { p.s -= e.length; p.edge = p.on.edge; p.back = p.on.back; p.on = null; p.crossing = p.edge.crossing ?? null; }
      if (p.time > p.leaves && !p.group && !run && this.beat % 40 === p.id % 40) this.rest(p);
    }
  }
  together({group, x, z}) { return group.members.every(o => Math.hypot(o.x - x, o.z - z) < 2.6); }

  /** Towards (tx, tz), round whoever comes and whatever stands there. */
  steer(p, dt, tx, tz, want, bodies) {
    const l = Math.hypot(tx, tz) || 1, press = Math.max(0, p.stuck - .4 - p.id % 5 * .15); let ux = tx / l, uz = tz / l, brake = 1; // press: seconds of waiting long enough: then one squeezes past, not all at the same moment
    if (want > .05) {
      let ax = 0, az = 0; const vx = ux * want, vz = uz * want;
      const see = (o, ox, oz, room) => {
        const wide = Math.max(.46, room - press * .3);
        const rx = o.x - p.x, rz = o.z - p.z, d2 = rx * rx + rz * rz; if (d2 > REACH * REACH || d2 < 1e-6) { if (p.sides.size) p.sides.delete(o); return; }
        const wx = ox - vx, wz = oz - vz, w2 = wx * wx + wz * wz, t = w2 > 1e-4 ? clamp(-(rx * wx + rz * wz) / w2, 0, 2.4) : 0; let cx = rx + wx * t, cz = rz + wz * t; const c = Math.hypot(cx, cz); if (c >= wide || rx * vx + rz * vz < -.2) return;
        // On which side one passes is settled once, or both would change their minds until they bump into each other; straight at each other, both go to their right.
        const right = uz * cx - ux * cz, was = p.sides.get(o), side = was && was * right > -.3 ? was : Math.abs(right) < .12 ? 1 : Math.sign(right), much = (1 - c / wide) * 2.2 / (.55 + t); p.sides.set(o, side);
        ax -= uz * side * much; az += ux * side * much;
        const d = Math.sqrt(d2); if (!press && d < wide + .25 && (rx * ux + rz * uz) / d > .75 && ox * ux + oz * uz < want * .8) brake = Math.min(brake, clamp((d - .5) / (wide - .25), 0, 1));
      };
      for (const o of this.people) if (o !== p && (!p.group || o.group !== p.group)) see(o, o.vx, o.vz, WIDE + (o.group && !o.lead ? .1 : 0));
      for (const b of bodies) see(b, b.vx ?? 0, b.vz ?? 0, .86);
      // Softly: whoever is in the way now and not a moment later does not make anybody walk in zigzags.
      const k = Math.hypot(ax, az), m = k ? Math.min(1.1, k) / k : 0, soon = 1 - Math.exp(-dt * (k > Math.hypot(p.asideX, p.asideZ) ? 7 : 2.2)); p.asideX += (ax * m - p.asideX) * soon; p.asideZ += (az * m - p.asideZ) * soon;
      { ux += p.asideX; uz += p.asideZ; const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n; }
      // Tables, trees, stalls: a little to one side, and then further. Looked for a few times a second.
      if (this.solids) {
        const way = Math.atan2(ux, uz);
        if ((this.beat >> 1) % 3 === p.id % 3) {
          const look = Math.min(1.1, .45 + want * .5), ok = a => this.clear(p.x + Math.sin(way + a) * look, p.z + Math.cos(way + a) * look) && this.clear(p.x + Math.sin(way + a) * .45, p.z + Math.cos(way + a) * .45);
          p.turn = ok(0) ? 0 : [.45, .85, 1.3].flatMap(a => [a * p.dodge, -a * p.dodge]).find(ok) ?? 0;
          if (p.turn) p.dodge = Math.sign(p.turn);
        }
        p.veer += (p.turn - p.veer) * (1 - Math.exp(-dt * (Math.abs(p.turn) > Math.abs(p.veer) ? 9 : 3)));
        ux = Math.sin(way + p.veer); uz = Math.cos(way + p.veer);
      }
    } else p.asideX = p.asideZ = p.veer = 0;
    // One walks where one looks.
    const way = want * brake > .05 ? Math.atan2(ux, uz) : p.face ?? p.heading, off = wrap(way - p.heading), before = p.heading, go = want * brake * Math.max(.12, Math.cos(clamp(off, -1.5, 1.5))), k = 1 - Math.exp(-dt * (go > p.speed ? 3.2 : 6));
    p.heading = wrap(p.heading + clamp(off * (1 - Math.exp(-dt * 6)), -3.6 * dt, 3.6 * dt));
    p.turning = dt ? wrap(p.heading - before) / dt : 0;
    const hx = Math.sin(p.heading), hz = Math.cos(p.heading), pace = p.speed + (go - p.speed) * k;
    p.vx = hx * pace; p.vz = hz * pace;
    const x = p.x, z = p.z; this.shift(p, p.vx * dt, p.vz * dt);
    if (dt) { p.vx = (p.x - x) / dt; p.vz = (p.z - z) / dt; p.speed = Math.max(0, p.vx * hx + p.vz * hz); if (pace > .3 && p.speed < pace * .3) p.speed = pace * .3; }
    // Somebody who gets no further turns back.
    if (want > .3) { const moved = dt ? Math.hypot(p.x - x, p.z - z) / dt : 1; p.stuck = Math.max(0, p.stuck + (moved < want * .25 ? dt : -dt * 2)); if (p.stuck > 3.5 && !p.lead && p.edge) this.turnBack(p); }
  }
  shift(p, dx, dz) {
    const {solids, plan} = this;
    if (solids) { BODY.x = p.x; BODY.z = p.z; BODY.y = p.y; solids.move(BODY, dx, dz, {r: .25, tall: 1.7, step: .45}); p.x = BODY.x; p.z = BODY.z; } else { p.x += dx; p.z += dz; }
    p.y = plan.ground(p.x, p.z);
  }
  turnBack(p) { p.stuck = 0; p.edge.trouble++; this.middle = null; p.s = p.edge.length - p.s; p.back = !p.back; p.on = null; p.lost = (p.turns = (p.turns ?? 0) + 1) > 2; }

  /** Nobody stands inside a player or a car: they are given way to. */
  push(p, dt, bodies, cars) {
    if (p.doing === 'sit' || p.doing === 'rise' || p.doing === 'down') return;
    let x = 0, z = 0;
    for (const b of bodies) { const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz); if (d < .52) { const k = (.52 - d) / (d || 1); x += (d ? dx : 1) * k; z += dz * k; } }
    for (const o of this.people) { const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz; if (d2 < TOUCH * TOUCH && o !== p && o.doing !== 'sit') { const d = Math.sqrt(d2), k = (TOUCH - d) / 2 / (d || 1); x += (d ? dx : p.id - o.id) * k; z += dz * k; } } // shoulders do not go through each other
    for (const c of cars) {
      const dx = p.x - c.x, dz = p.z - c.z, v = c.v ?? c.speed ?? 0, f = dx * c.dx + dz * c.dz, half = (c.long ?? 4.4) / 2; if (f < -half - .4 || f > half + 1 + v * 1.2) continue;
      const side = dz * c.dx - dx * c.dz, in_ = (c.wide ?? 1.9) / 2 + .45 - Math.abs(side); if (in_ <= 0 || v < .4 && (c.solid || f > half + .3)) continue; // a solid one that stands is gone round like any other thing
      const k = Math.min(in_, dt * 2.4) * (side < 0 ? -1 : 1); x -= c.dz * k; z += c.dx * k;
    }
    if (x || z) { const l = Math.hypot(x, z), most = Math.max(dt * 2.6, .004) / l; this.shift(p, x * Math.min(1, most), z * Math.min(1, most)); }
  }

  stand(p, dt, time, bodies) {
    const {home} = p, dx = home.x - p.x, dz = home.z - p.z, far = Math.hypot(dx, dz);
    if (p.time > p.leaves && !p.look) { this.disperse(p); return; }
    // Back to one's place after making room for somebody.
    if (far > .3 && bodies.every(b => Math.hypot(b.x - home.x, b.z - home.z) > .7)) p.returns = true; else if (far < .08) p.returns = false;
    p.face = home.heading;
    this.steer(p, dt, dx, dz, p.returns ? Math.min(.8, far * 1.5 + .15) : 0, []);
  }
  /** A company that has talked enough walks on together. */
  disperse(p) {
    const list = p.group?.members ?? [p]; for (const o of list) Object.assign(o, {doing: 'walk', act: null, over: null, home: null, time: 0, leaves: 60 + this.rng() * 120});
    const [lead, ...others] = list; this.join(lead);
    if (lead.group) { lead.group.kind = 'walk'; lead.group.lead = lead; lead.lead = null; others.forEach((o, i) => Object.assign(o, {lead, slot: i ? -WIDE * (1 + (i - 1)) : WIDE, pace: lead.pace})); for (const o of others.slice(2)) { this.part(o); this.join(o); } }
  }
  /** Onto the nearest way. */
  join(p) {
    let best = null, least = Infinity;
    for (const o of this.spots) { const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2; if (d < least) { least = d; best = o; } }
    const back = this.rng() < .5; Object.assign(p, {edge: best.e, back, s: back ? best.e.length - best.s : best.s, on: null, crossing: null, stuck: 0, lead: null});
  }

  /** A free bench beside the way: why not. */
  rest(p) {
    const seat = this.seats?.near(p.x, p.z, 3.2).find(s => !s.by && s.kind === 'bench'); if (!seat || this.rng() < .6) return;
    seat.by = 'passer'; Object.assign(p, {doing: 'approach', seat, over: null, time: 0});
  }
  approach(p, dt, time, bodies) {
    const {seat} = p, h = seat.heading, gap = this.reach(p), dx = seat.at[0] + Math.sin(h) * gap - p.x, dz = seat.at[2] + Math.cos(h) * gap - p.z, far = Math.hypot(dx, dz);
    if (seat.by !== 'passer' || p.time > 9) { this.release(p); p.doing = 'walk'; p.time = 0; this.join(p); return; }
    p.face = h; this.steer(p, dt, dx, dz, far > .1 ? Math.min(p.pace, far * 1.6 + .12) : 0, bodies);
    if (far <= .1) { const k = 1 - Math.exp(-dt * 5); p.x += dx * k; p.z += dz * k; } // the last bit while turning round
    if (far < .02 && Math.abs(wrap(h - p.heading)) < .06) Object.assign(p, {doing: 'sit', time: 0, speed: 0, vx: 0, vz: 0, atOnce: false, x: seat.at[0], z: seat.at[2], y: this.floorAt(seat), heading: h, leaves: 50 + this.rng() * 120, over: null});
  }
  sit(p, dt, time, bodies) {
    p.vx = p.vz = p.speed = p.turning = 0;
    // A player takes the seat, or stands before it and would like to.
    const wanted = p.seat.by !== 'passer', waits = bodies.some(b => { const dx = b.x - p.x, dz = b.z - p.z; return dx * dx + dz * dz < 1.1 && !(b.speed > .3) && dx * Math.sin(p.heading) + dz * Math.cos(p.heading) > .3; });
    p.asked = waits ? (p.asked ?? 0) + dt : 0;
    if (wanted || p.asked > 1.6 || p.time > p.leaves) { this.part(p); Object.assign(p, {doing: 'rise', over: null, act: null, time: 0}); }
  }
  rise() { /* people.js tells risen() when they stand */ }
  /** On their feet again, `far` metres before the seat. */
  risen(p, far = GAP) {
    p.x += Math.sin(p.heading) * far; p.z += Math.cos(p.heading) * far;
    const {x, z} = p; this.shift(p, 0, 0); p.off = {x: x - p.x, z: z - p.z}; // clear of the bench: people.js lets the figure follow softly
    this.release(p); if (p.hp <= 0) { this.fall(p); return; } if (p.fear) { if (p.fear.held) this.hold(p, p.fear.at, 5); else this.run(p); return; }
    Object.assign(p, {doing: 'walk', time: 0, act: null, leaves: 60 + this.rng() * 120}); this.join(p);
  }

  mayCross(edge, time, cars) {
    const c = this.plan.crossings[edge.crossing], [x, z] = c.at;
    return mayWalk(c, this.junctions.get(c.junction), time) && !cars.some(k => { const v = k.v ?? k.speed, dx = x - k.x, dz = z - k.z, f = dx * k.dx + dz * k.dz; return v > 1.5 && f > -2 && f < 2 + v * v / 5 && Math.abs(dz * k.dx - dx * k.dz) < c.half; });
  }
  /** The next way: rather straight on, rather where something is going on. */
  choose(p) {
    const {edge: e, doing} = p, node = p.back ? e.a : e.b, end = p.back ? 0 : e.length, out = e.path.at(end, {}), sign = p.back ? -1 : 1, list = this.nodes[node].edges.filter(i => i !== e.id); let sum = 0;
    const ways = (list.length ? list : [e.id]).map(i => {
      const edge = this.edges[i], back = edge.b === node, at = edge.path.at(back ? edge.length : 0, {}), on = (at.dx * out.dx + at.dz * out.dz) * sign * (back ? -1 : 1);
      return {edge, back, sum: sum += (doing === 'flee' ? .03 + Math.max(0, .35 + ((at.dx * (back ? -1 : 1)) * (p.x - p.fear.at.x) + (at.dz * (back ? -1 : 1)) * (p.z - p.fear.at.z)) / (Math.hypot(p.x - p.fear.at.x, p.z - p.fear.at.z) || 1)) ** 2 : doing === 'jog' ? (['sea', 'park', 'wild'].includes(edge.place) ? 3 : .05) : edge.crossing !== undefined ? (e.crossing === undefined ? 1.2 : .02) : .3 + this.busy(edge)) * (1.15 + on) / (1 + edge.trouble * 3)};
    }), v = this.rng() * sum, {edge, back} = ways.find(w => w.sum >= v) ?? ways.at(-1);
    return {edge, back: edge.a === edge.b ? this.rng() < .5 : back};
  }

  // ---- when somebody wicked is about: agent/boss.js. What they do lasts until p.fear.until, in shared seconds.

  /** Whether anything can be done to them: not to somebody who talks with the player, who is on their way out, or who lies there. */
  open(p) { return !p.stop && !p.gone && p.doing !== 'down' && !(p.hp <= 0) && this.people.includes(p); }
  /** Runs away from {x, z}, which may move on. */
  scare(p, from, seconds = 9) {
    if (!this.open(p) || p.doing === 'hurt') return false;
    p.fear = {at: from, until: this.now + seconds}; if (!this.rises(p)) this.run(p);
    return true;
  }
  /** Whoever sits gets up first: risen() goes on from there. */
  rises(p) { if (p.doing === 'sit') { this.part(p); Object.assign(p, {doing: 'rise', over: null, act: null, time: 0}); } return p.doing === 'rise'; }
  /** Out of whatever they were doing, and out of their company. */
  alone(p) { this.part(p); this.release(p); p.quiet ??= p.pace; Object.assign(p, {lead: null, towards: null, act: null, over: null, look: null, watch: null, reply: null, answer: null, home: null, face: null}); }
  run(p) {
    const {at} = p.fear, had = p.edge && !p.lead && ['walk', 'jog', 'flee'].includes(p.doing); this.alone(p);
    if (!had) this.join(p);
    Object.assign(p, {doing: 'flee', pace: 3.2 + p.id % 5 * .13, on: null, time: 0});
    this.ahead(p, 0, AT); if ((at.x - p.x) * AT.dx + (at.z - p.z) * AT.dz > 0) { p.s = p.edge.length - p.s; p.back = !p.back; }
  }
  flee(p, dt, time, bodies, cars) {
    if (time > p.fear.until) Object.assign(p, {doing: 'walk', pace: p.quiet, fear: null, time: 0, leaves: 60 + this.rng() * 120});
    this.walk(p, dt, time, bodies, cars);
  }
  /** Hands up. */
  hold(p, from, seconds = 5) {
    if (!this.open(p) || p.doing === 'hurt') return false;
    p.fear = {at: from, until: this.now + seconds, held: true}; if (this.rises(p)) return true;
    this.alone(p); Object.assign(p, {doing: 'held', act: 'refuse', edge: null, time: 0});
    return true;
  }
  held(p, dt, time) {
    if (time > p.fear.until) { p.fear = {at: p.fear.at, until: time + 9}; this.run(p); return; }
    p.face = Math.atan2(p.fear.at.x - p.x, p.fear.at.z - p.z); this.steer(p, dt, 0, 0, 0, []);
  }
  /** A blow or a shot. Gives null when it meets nobody, else {dead}. Three blows are too much for anybody. */
  strike(p, from, much = 1, push = 1.6 + much * .5) {
    if (!this.open(p)) return null;
    const dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz) || 1; p.hp = (p.hp ?? 3) - much; p.fear = {at: from, until: this.now + 11}; p.strikes = null;
    p.blow = {x: dx / l * push, z: dz / l * push}; // metres a second that they are thrown back
    if (!this.rises(p)) { this.alone(p); Object.assign(p, {doing: 'hurt', act: null, over: 'reel', edge: null, time: 0, speed: 0, vx: 0, vz: 0, turning: 0}); }
    return {dead: p.hp <= 0};
  }
  /** Staggers away from the blow, step by step, with the eyes on whoever it came from. */
  hurt(p, dt) {
    const {blow} = p, k = Math.exp(-3.6 * dt), {at} = p.fear, before = p.heading; if (p.hp <= 0 && p.time > .07) { this.fall(p); return; } // it was too much: from here on by weight, see play/fight-rag.js
    if (blow) { this.shift(p, blow.x * dt, blow.z * dt); p.speed = p.hp <= 0 ? 0 : blow.x * Math.sin(p.heading) + blow.z * Math.cos(p.heading); blow.x *= k; blow.z *= k; } else p.speed = 0;
    if (p.time > .25) p.heading = wrap(p.heading + clamp(wrap(Math.atan2(at.x - p.x, at.z - p.z) - p.heading), -4 * dt, 4 * dt));
    p.vx = p.vz = 0; p.turning = dt ? wrap(p.heading - before) / dt : 0;
    if (p.time > .85) { p.over = null; if (p.brawl) Object.assign(p, {doing: 'brawl', time: 0, moves: 0}); else this.run(p); }
  }
  /** Hits back: play/fight-crowd.js. */
  brawl(p, dt, time, bodies) { p.brawl.act(p, dt, time, bodies); }
  fall(p) { this.alone(p); Object.assign(p, {doing: 'down', act: 'sleep', over: null, edge: null, time: 0, speed: 0, vx: 0, vz: 0, turning: 0}); }
  down(p) { p.speed = p.vx = p.vz = p.turning = 0; if (p.time > LIES) p.gone = true; }
  /** Somebody new who stands there all at once: pulled out of a car. */
  spill(x, z, from) {
    const p = this.make({x, z, e: null}, {doing: 'stand'}); if (!p) return null;
    p.heading = Math.atan2(x - from.x, z - from.z); this.put(p); this.scare(p, from, 14);
    return p;
  }

  // ---- how they live

  /** Who talks, who listens, who looks at whom. */
  converse(group, dt) {
    if ((group.time -= dt) > 0) return;
    const {rng} = this, {members, kind} = group; group.time = 3.5 + rng() * 5.5;
    group.speaker = (group.speaker + 1 + Math.floor(rng() * (members.length - 1))) % members.length;
    const speaker = members[group.speaker]; if (!speaker) return;
    const quiet = kind === 'walk' && rng() < .45;
    members.forEach((p, i) => {
      const own = i === group.speaker, to = own ? members[(i + 1 + Math.floor(rng() * (members.length - 1))) % members.length] : speaker;
      if (kind === 'stand') p.act = own ? TALK[Math.floor(rng() * 3)] : rng() < .6 ? 'listen' : null;
      else if (kind === 'sit') { p.act = own ? 'sit-talk' : 'sit'; p.over = own ? (to.x - p.x) * Math.cos(p.heading) - (to.z - p.z) * Math.sin(p.heading) > 0 ? 'rest-left' : 'rest-right' : null; } // one talks with the hand that has nobody beside it
      else p.over = own && !quiet ? 'talk' : null;
      p.towards = kind === 'walk' && (quiet || rng() < .4) ? null : to;
    });
  }
  /** Somebody alone looks about, or at the phone. */
  glance(p, time) {
    const {rng} = this; p.calm = 5 + rng() * 14;
    if (p.doing === 'walk' && !p.lead && p.crossing === null) p.over = p.over ? null : rng() < .14 ? 'text' : rng() < .1 ? 'phone' : null;
    if (!p.over) { const a = p.heading + (rng() < .5 ? 1 : -1) * (.35 + rng() * .7); p.look = {at: {x: p.x + Math.sin(a) * 9, z: p.z + Math.cos(a) * 9}, until: time + 1 + rng() * 2}; }
  }

  /** A player near by waves or dances: some look, some answer, some stop and watch. who: {x, z}, may move on; sees(p): whether nothing stands between. */
  notice(who, what, time, sees = () => true) {
    const {rng} = this, dance = what !== 'wave'; let left = dance ? 6 : 3;
    for (const {p, far} of this.people.map(p => ({p, far: Math.hypot(p.x - who.x, p.z - who.z)})).sort((a, b) => a.far - b.far)) {
      if (!left || far > (dance ? 13 : 9)) return;
      if (p.stop || p.look?.keen || p.crossing !== null || SHOCK.has(p.doing) || ['approach', 'rise', 'jog'].includes(p.doing)) continue;
      const ahead = Math.cos(wrap(Math.atan2(who.x - p.x, who.z - p.z) - p.heading)); if (ahead < -.35 && rng() < .7 || !sees(p)) continue;
      left--;
      const wait = .3 + rng() * .9, until = time + wait + (dance ? 5 + rng() * 7 : 2.4 + rng());
      p.look = {at: who, from: time + wait, until, keen: true};
      if (dance && p.doing === 'walk' && !p.group && rng() < .7) p.watch = {at: who, until};
      if (rng() < (dance ? .4 : .75)) p.reply = {at: time + wait + (dance ? 1.5 : .2), what: dance ? 'clap' : 'wave'};
    }
  }
}
