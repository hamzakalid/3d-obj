// The other players as one sees them: who they are, where their last messages have them, on which seat they sit, what they show, and the names over their heads.
import {findCode, unpackLink} from '../../app/character.js';
import {beat} from '../play/company.js';
import {gestureOf, keepBetween} from '../play/gestures.js';
import {wheelSeat} from '../play/modes/wheel.js';
import {AT} from './bones.js';
import {LOOKS} from './cast.js';
import {TEXELS} from './light.js';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), soft = (k, dt) => 1 - Math.exp(-k * dt);
const HEAD = AT.head * 12, OVER = .34; // metres from the joint of the head to the name
const LONGEST = 4, EACH = .06; // seconds that words stay over a head, and for each letter more
const QUIET = 1.5; // seconds without a word after which nobody stays in the air: their window is hidden, or the line is gone
const GLANCES = 3, LOOK = .25; // rays in one frame, seconds between two for the same person

export class Strangers {
  /** people: people.js; seen: Map id -> {like: {person}, far, name ...}. */
  constructor(people) { Object.assign(this, {people, city: people.city, seen: people.seen, leaving: new Set(), codes: new Map(), wait: 0}); }

  update(dt) {
    const {city, seen, leaving, people} = this, others = city.party?.others, now = city.clock.time;
    for (const [id, own] of seen) if (!others?.has(id)) { seen.delete(id); this.letGo(own); leaving.add(own); }
    if (others) for (const [id, one] of others) this.follow(one, seen.get(id) ?? this.meet(one), dt, now);
    for (const own of leaving) { const p = own.like.person; if (p) p.here -= dt * 2; if (!p || p.here <= 0) { people.likenesses.leave(own.like); leaving.delete(own); } }
    if ((this.wait -= dt) < 0) { this.wait = 2; people.likenesses.look(); }
  }

  meet(one) {
    const own = {id: one.id, code: undefined, like: null, far: 50, seat: null, slip: {x: 0, y: 0, z: 0}, last: null, up: 0, did: 0, shows: null, high: null, seen: false, looked: Math.random() * LOOK, label: {id: one.id}};
    let hash = 7; for (const c of one.id) hash = Math.imul(hash, 31) + c.charCodeAt(0) | 0;
    own.like = this.people.likenesses.arrive({number: (hash >>> 0) % this.people.figures.length, near: () => own.far});
    if (own.like.person) own.like.person.here = 0;
    this.seen.set(one.id, own);
    return own;
  }

  /** Who a code stands for, or null. The codes come from strangers: character.js and the reader let nothing through that is not a dressed adult. */
  specOf(code) {
    const {codes, people: {reader}} = this;
    if (!codes.has(code)) {
      if (codes.size > 200) codes.delete(codes.keys().next().value);
      const packed = code && findCode(code);
      codes.set(code, packed ? unpackLink(packed).then(({spec}) => decent({...reader.check(spec), animation: null, strands: null}, reader.catalogues.wear)).catch(() => null) : Promise.resolve(null));
    }
    return codes.get(code);
  }
  /** Nobody in particular without a code; else plain until the looks are there. */
  dress(own, code) {
    own.code = code; own.reading = true;
    this.specOf(code).then(spec => {
      if (own.code !== code || own.like.gone) return;
      own.reading = false;
      if (spec) this.people.likenesses.dress(own.like, spec, this.alike(spec)); else own.like.done = true;
    });
  }
  /** Who of the cast is built and dressed most like that. */
  alike(spec) {
    const sex = spec.gender < .5 ? 'female' : 'male', ids = spec.wear.map(w => w.id).join(' '), {figures} = this.people;
    const has = {robe: /abaya|thobe|kameez|kaftan|robe|jalabiya/, hijab: /hijab|khimar|veil/, dress: /dress|gown/, skirt: /skirt/, shorts: /shorts/, suit: /suit|blazer/};
    let best = 0, most = -1;
    figures.forEach((f, i) => {
      const look = LOOKS[i]; if (!look || look.sex !== sex) return;
      const same = Object.entries(has).reduce((s, [word, about]) => s + (about.test(ids) === look.words.has(word) ? 2 : 0), 10) - Math.abs((spec.heightCm ?? f.height * 100) / 100 - f.height) * 8;
      if (same > most) { most = same; best = i; }
    });
    return best;
  }

  follow(one, own, dt, now) {
    if (own.code !== one.code) this.dress(own, one.code);
    const s = one.track.at(now), p = own.like.person;
    if (!s || !p) return;
    const {state} = s, {mover} = p, {traffic} = this.city, {a} = state, before = p.heading, flies = state.m === 'air', air = flies && !(now - one.heard > QUIET);
    p.plain = Math.min(1, Math.max(0, p.plain + (own.like.done ? -dt * 1.3 : dt * 3)));
    p.here = Math.min(1, p.here + (own.reading ? 0 : dt * 1.8));
    own.far = Math.hypot(p.x - this.city.camera.position.x, p.z - this.city.camera.position.z);
    if (a?.k === 'car' || a?.k === 'ride') {
      this.letGo(own); own.last = null; own.rides = true;
      if (traffic?.seat?.(one.id, state, p)) return; // sits in it as the traffic has it
      p.x = s.p[0]; p.y = s.p[1]; p.z = s.p[2]; p.heading = s.h; p.hidden = true; mover.go(0, 0);
      return;
    }
    if (own.rides) { own.rides = false; own.last = null; p.lift = 0; p.bench = null; if (mover.state === 'sit') mover.stand({atOnce: true}); }
    this.sit(own, p, a?.k === 'seat' && !a.w ? a.i : null, s);
    const moving = own.seat && !own.seat.there && wheelSeat(this.city, own.seat.id); // in a cabin of the big wheel
    if (moving) { p.bench = moving.high; Object.assign(own.seat.spot, moving); }
    const to = own.seat?.spot ?? {x: s.p[0], y: flies && !air ? this.city.solids.floor(s.p[0], s.p[2], s.p[1] + .1) : s.p[1], z: s.p[2], heading: s.h};
    // What jumps by a step or two (a message that was late, the way from a seat) is caught up with softly; what jumps further was moved.
    const {last, slip} = own;
    if (last) {
      const dx = last.x - to.x, dy = last.y - to.y, dz = last.z - to.z, far = Math.hypot(dx, dy, dz);
      if (far > 6) { slip.x = slip.y = slip.z = 0; p.here = Math.min(p.here, .1); } else if (own.moved || !moving && far > (Math.abs(s.s) * 2 + 2) * dt + .04 && !air) { slip.x += dx; slip.y += dy; slip.z += dz; }
    }
    own.moved = false;
    const k = 1 - soft(7, dt); slip.x *= k; slip.y *= k; slip.z *= k;
    const x = to.x + slip.x, y = to.y + slip.y, z = to.z + slip.z;
    if (last && dt) own.up += ((y - p.y) / dt - own.up) * soft(25, dt);
    own.last = {x: to.x, y: to.y, z: to.z};
    p.x = x; p.y = y; p.z = z; p.heading = last ? before + wrap(to.heading - before) * soft(20, dt) : to.heading;
    p.hidden = false;
    if (mover.state === 'sit' || mover.state === 'rising') { mover.go(0, 0); this.show(own, state, mover, now); return; }
    if (air && mover.state !== 'air') mover.jump(own.up > 1 ? 5.2 : 0); else if (!air && mover.state === 'air') mover.land();
    if (air) mover.air(own.up);
    mover.go(air ? 0 : s.s, dt && !air ? wrap(p.heading - before) / dt : 0);
    this.show(own, state, mover, now);
  }

  /** On and off a seat. own.seat stays until they stand before it again. */
  sit(own, p, id, s) {
    const {seats, solids} = this.city, {mover} = p, {seat} = own;
    if (id && !seat && mover.state !== 'rising') {
      const there = seats.get(id), at = there?.at ?? s.p, heading = there?.heading ?? s.h, off = wrap(s.h - heading);
      if (mover.state === 'air') mover.land();
      if (!mover.sit('sit', {atOnce: !own.last})) return; // the movement is still on its way
      const fx = at[0] + Math.sin(heading) * .5, fz = at[2] + Math.cos(heading) * .5, y = there ? solids.floor(fx, fz, at[1] - .1) : s.p[1];
      own.seat = {id, there, spot: {x: at[0], y, z: at[2], heading: heading + (Math.abs(off) < 1.6 ? off : 0)}};
      // The movement begins `reach` in front of the seat: what is left between that and where they stood is caught up with.
      if (own.last) { const k = mover.reach; Object.assign(own.slip, {x: p.x - at[0] - Math.sin(heading) * k, y: p.y - y, z: p.z - at[2] - Math.cos(heading) * k}); own.last = {x: at[0], y, z: at[2]}; }
      p.bench = there ? at[1] - y : null;
      if (there && there.by !== 'me') there.by = own.id;
    } else if (seat && mover.state === 'sit') {
      if (id === seat.id) { const off = wrap(s.h - (seat.there?.heading ?? s.h)); if (Math.abs(off) < 1.6) seat.spot.heading = (seat.there?.heading ?? s.h) + off; return; }
      if (id && !seat.there && wheelSeat(this.city, id)) { seat.id = id; own.moved = true; return; } // moves up in the cabin
      this.free(own);
      const {spot} = seat; // they may be gone from the seat, or from the town, before they stand
      mover.onShift = far => { own.last = {x: spot.x + Math.sin(p.heading) * far, y: spot.y, z: spot.z + Math.cos(p.heading) * far}; own.moved = true; own.seat = null; p.bench = null; p.x = own.last.x; p.z = own.last.z; mover.onShift = () => {}; };
      if (!mover.stand()) { mover.stand({atOnce: true}); mover.onShift(0); }
    } else if (seat && mover.state === 'move') { own.seat = null; p.bench = null; }
  }
  free(own) { const {there} = own.seat ?? {}; if (there?.by === own.id) there.by = null; }
  letGo(own) { this.free(own); own.seat = null; if (own.like.person) own.like.person.bench = null; }

  /** Waving, dancing: from the moment when it was told, and as long as it is told. */
  show(own, {g, t}, mover, now) {
    if (g && g.t !== own.did && now - (own.told ?? 0) > .5) {
      const gesture = gestureOf(g.i); own.did = g.t; own.told = now;
      if (!gesture || !gesture.stay && t - g.t > 4) return;
      own.shows = {gesture, until: now + 6};
      this.city.tell('they', {person: own.like.person, gesture: g.i, id: own.id});
    }
    if (own.shows && !own.shows.done) {
      const {gesture, until} = own.shows;
      if (gesture.over ? mover.gesture(gesture.over) : mover.act(gesture.clip, {once: !gesture.stay})) own.shows.done = true; else if (now > until) own.shows = null; // the movement may still be on its way
    }
    if (g && own.shows?.done) beat(mover, g, now, .3);
    if (own.shows?.done && own.shows.gesture.keep) { const {clip, keep} = own.shows.gesture, layer = mover.layers.findLast(l => l.id === clip); if (layer) keepBetween(layer, keep, now * 2); }
    if (!g && own.shows?.done) { if (own.shows.gesture.stay) { if (own.shows.gesture.over) mover.quiet(); else mover.stop(); } own.shows = null; }
  }

  /** Names and words over heads: [{id, name, text or null, at: [x, y, z], far, seen}], the nearest first. The same objects every time. */
  labels() {
    const {city, seen, people: {crowd}} = this, {party, solids, camera, clock} = city, eye = camera.position, now = clock.time, out = []; let rays = GLANCES;
    for (const [id, own] of seen) {
      const one = party?.others.get(id), p = own.like.person; if (!one || !p || p.here < .2) continue;
      const {label} = own, words = one.words, at = (label.at ??= [0, 0, 0]);
      let high = 1.6;
      if (p.seen && p.level >= 0) { const o = p.row * TEXELS * 4 + HEAD + 4, r = AT.head * 3, {rest} = p.figure; high = crowd.data[o] * rest[r] + crowd.data[o + 1] * rest[r + 1] + crowd.data[o + 2] * rest[r + 2] + crowd.data[o + 3] - p.y; }
      own.high = own.high === null ? high : own.high + (high - own.high) * .12; // does not nod along with every step
      at[0] = p.x; at[1] = p.y + own.high + OVER; at[2] = p.z;
      label.name = one.name; label.far = Math.hypot(at[0] - eye.x, at[1] - eye.y, at[2] - eye.z);
      label.text = words && now - words.t < LONGEST + words.text.length * EACH ? words.text : null;
      if (rays > 0 && now - own.looked > LOOK) { rays--; own.looked = now; own.seen = label.far < 130 && solids.ray(eye, {x: at[0], y: at[1] - .3, z: at[2]}) > .985; }
      label.seen = own.seen;
      out.push(label);
    }
    return out.sort((a, b) => a.far - b.far);
  }
}

const TIGHT = /\b(underwear|leggings|tights|fitted|tight|bodysuit|wetsuit|camisole|tank top)\b/i;
/** Colours that skin can have: something tight in one of them looks like nothing at all. */
function bare(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255), high = Math.max(r, g, b), low = Math.min(r, g, b), span = high - low, hue = !span ? 0 : high === r ? 60 * ((g - b) / span) : 180;
  return hue > 4 && hue < 46 && span / high > .12 && high > .2;
}
/** One coat, one shirt, one pair of shoes: sixteen things one over the other kept the worker busy for twenty seconds. */
function once(wear, items) {
  const had = {}, most = {under: 3, face: 2};
  return wear.filter(w => { const {slot} = items.get(w.id) ?? {}, part = ['full', 'suit', 'dress'].includes(slot) ? 'whole' : slot; had[part] = (had[part] ?? 0) + 1; return had[part] <= (most[part] ?? 1); });
}
/** What strangers are shown in, whatever their code says, for children are about: more than underwear, and nothing that could be taken for bare skin. all: the catalogue of clothes. */
export function decent(spec, all) {
  const {gender = 0} = spec, items = new Map(all.map(i => [i.id, i])), wear = once(spec.wear, items).map(w => {
    const item = items.get(w.id); if (!w.colors || item?.slot !== 'under' && !TIGHT.test([item?.name, ...(item?.keywords ?? [])].join(' '))) return w;
    const colors = Object.fromEntries(Object.entries(w.colors).filter(([, c]) => !bare(c)));
    return Object.keys(colors).length ? {id: w.id, colors} : {id: w.id};
  });
  const below = wear.some(w => ['full', 'suit', 'dress', 'bottom'].includes(items.get(w.id)?.slot) || ['leggings', 'cycling_shorts'].includes(w.id)), above = gender >= .5 || wear.some(w => { const i = items.get(w.id); return ['full', 'suit', 'dress', 'top'].includes(i?.slot) || i?.shirt || ['long_sleeves', 'vest'].includes(w.id); });
  for (const [there, id] of [[below, 'shorts'], [above, 'tshirt']]) if (!there && items.has(id)) wear.push({id});
  return {...spec, wear};
}
