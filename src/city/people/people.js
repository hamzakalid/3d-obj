// Everybody in the town: the player, the other players, and passers-by.
import {findCode} from '../../app/character.js';
import {PersonReader} from '../../app/reader.js';
import {CAST} from './cast.js';
import {Crowd, roomFor} from './crowd.js';
import {Repertoire} from './light.js';
import {Others} from './likenesses.js';
import {Me} from './me.js';
import {Mover} from './mover.js';
import {readPack} from './pack.js';
import {Passers} from './passers.js';

const LEARN = ['female', 'male'].flatMap(s => ['idle', 'walk', 'stroll', 'talk', 'listen', 'phone-call', 'phone-text', 'wave', 'sit', 'sit-down', 'stand-up'].map(c => `${c}-${s}`)).concat('walk-happy', 'jog', 'run', 'sprint', 'walk-backwards', 'jump', 'dance', 'drive');
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class People {
  constructor(city) { Object.assign(this, {city, seen: new Map(), quiet: 0}); this.repertoire = new Repertoire(city.library); this.me = new Me(city, this.repertoire); }

  /** What choosing somebody needs: the catalogues, and who words mean. */
  async init() {
    const {library, scene} = this.city, [wear, hair, anim, model] = await Promise.all([library.index('wear'), library.index('hair'), library.index('anim'), library.body()]);
    this.reader = new PersonReader({wear, hair, anim}, ['soft']);
    this.reader.expressions = model.meta.expressions;
    scene.add(this.me.holder);
  }

  /** The passers-by, loaded while somebody chooses. */
  async fill() {
    const {city, repertoire} = this, {level, scene, files, plan} = city;
    const [{figures, meta}] = await Promise.all([fetch(new URL('people/cast.pak', files)).then(r => r.arrayBuffer()).then(readPack), repertoire.all(LEARN)]), more = level.others;
    this.credits = meta.credits;
    this.crowd = new Crowd({most: level.crowd + more + 8, pages: figures.length + more, room: roomFor(figures, more), shadows: level.id === 'low' ? 1 : 2});
    figures.forEach(f => this.crowd.add(f));
    this.figures = figures;
    scene.add(this.crowd.group);
    this.likenesses = new Others(this.crowd, repertoire.need, {base: city.data, stand: [0, 12], skin: Math.min(1024, level.skins)});
    this.passers = new Passers(plan, {around: level.around});
    city.on('arrived', at => { this.passers.arrive(at); });
  }

  /** How many are out at this hour. */
  get wanted() { const {hour} = this.city.clock, h = [[0, .16], [5, .1], [8, .7], [12, 1], [15, .85], [18, 1], [21, .8], [24, .16]], i = Math.max(1, h.findIndex(([t]) => hour <= t)), [a, x] = h[i - 1], [b, y] = h[i]; return Math.round(this.city.level.crowd * (x + (y - x) * (hour - a) / (b - a))); }

  spawn(p) {
    const {figures, crowd, repertoire} = this, taken = new Map();
    for (const o of this.passers.people) if (o.shown) { const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2; taken.set(o.shown.number, Math.min(taken.get(o.shown.number) ?? Infinity, d)); }
    // Nobody looks like whoever walks next to them.
    let number = 0, best = -1; for (let k = 0; k < 5; k++) { const n = Math.floor(this.passers.rng() * figures.length), d = taken.get(n) ?? Infinity; if (d > best) { best = d; number = n; } }
    const f = figures[number], any = list => list && list[Math.floor(this.passers.rng() * list.length)];
    p.shown = crowd.spawn(number, new Mover(repertoire.need, {sex: f.sex, hip: f.hip, walk: f.walk}), {tints: {top: any(f.tints.top), bottom: any(f.tints.bottom)}});
    if (f.walk === 'stroll') p.pace = .72 + this.passers.rng() * .14;
    if (p.shown) Object.assign(p.shown, {passer: p.id, heading: Math.atan2(p.dx, p.dz), there: 0});
  }

  update(dt) {
    const {city, me, crowd, passers, repertoire, seen} = this, {play, party, clock, plan, solids, traffic} = city, at = play?.at ?? {x: plan.spawn[0], z: plan.spawn[1]};
    me.update(dt);
    if (!crowd) return;
    if (!crowd.renderer && this.drawn) crowd.renderer = city.renderer; // pictures of new people go up alone from now on
    this.drawn = true;
    const count = play?.state === 'choose' ? Math.min(14, this.wanted) : this.wanted;
    passers.resize(count, at, p => this.spawn(p), p => p.shown && crowd.leave(p.shown));
    const bodies = play?.state === 'choose' || play?.state === 'walk' ? [at] : [];
    passers.update(dt, clock.time, at, bodies, traffic?.moving ?? []);
    for (const p of passers.people) {
      const {shown} = p; if (!shown) continue;
      const way = Math.atan2(p.dx, p.dz), before = shown.heading;
      shown.heading = p.fresh ? way : turnTo(before, way, 1 - Math.exp(-7 * dt)); if (p.fresh) { shown.there = 0; p.fresh = false; }
      shown.x = p.x; shown.z = p.z; const y = plan.ground(p.x, p.z); shown.y = Math.abs(y - shown.y) > .6 ? y : shown.y + (y - shown.y) * (1 - Math.exp(-14 * dt));
      shown.there = Math.min(1, shown.there + dt * 1.6);
      shown.mover.go(p.speed, dt ? Math.atan2(Math.sin(shown.heading - before), Math.cos(shown.heading - before)) / dt : 0);
    }
    this.others(dt, party, clock.time);
    crowd.update(dt, city.camera, repertoire.clips);
  }

  /** Other players, as their last messages have them. */
  others(dt, party, now) {
    const {seen, reader} = this, list = party?.others ?? new Map();
    for (const [id, one] of list) {
      let own = seen.get(id);
      if (!own) { const spec = reader.fresh('person in jeans', 7).spec; seen.set(id, own = {id, code: null, like: this.likenesses.arrive(spec, {near: () => own?.far ?? 50}), t: 0}); }
      if (one.code !== own.code) { own.code = one.code; const code = one.code && findCode(one.code); if (code) reader.unpack(code).then(({spec}) => { if (seen.get(id) === own) own.like.wear({...spec, animation: null, strands: null}); }, () => {}); }
      const s = one.track.at(now), p = own.like.person; if (!s || !p) continue;
      const {state} = s, before = p.heading;
      p.x = s.p[0]; p.y = s.p[1]; p.z = s.p[2]; p.heading = s.h; own.far = Math.hypot(p.x - this.city.camera.position.x, p.z - this.city.camera.position.z);
      p.hidden = Boolean(state.a && state.a.k !== 'seat' && !this.city.traffic);
      const {mover} = p, air = state.m === 'air';
      if (air && mover.state !== 'air') mover.jump(5); else if (!air && mover.state === 'air') mover.land();
      if (state.a?.k === 'seat' && mover.state === 'move') mover.sit(); else if (!state.a && mover.state === 'sit') mover.stand({atOnce: true});
      mover.go(air ? 0 : s.s, dt ? Math.atan2(Math.sin(s.h - before), Math.cos(s.h - before)) / dt : 0);
      if (state.g && state.g.t > own.t) { own.t = state.g.t; this.city.tell('they', {person: p, gesture: state.g.i}); }
    }
    for (const [id, own] of seen) if (!list.has(id)) { own.like.leave(); seen.delete(id); }
  }

  /** The nearest person to a place: {kind: 'other' | 'passer', id, at: [x, y, z], person}, or null. */
  nearest({x, z}, r = 3) {
    let best = null, least = r;
    const see = (kind, id, person) => { if (!person || person.hidden) return; const d = Math.hypot(person.x - x, person.z - z); if (d < least) { least = d; best = {kind, id, at: [person.x, person.y, person.z], person, far: d}; } };
    for (const p of this.passers?.people ?? []) see('passer', p.id, p.shown);
    for (const [id, own] of this.seen) see('other', id, own.like.person);
    return best;
  }

  dispose() { this.likenesses?.dispose(); this.crowd?.dispose(); this.me.dispose(); }
}
export {CAST};
