// Everybody in the town: the player, the other players, and passers-by.
import * as THREE from 'three/webgpu';
import {PersonReader} from '../../app/reader.js';
import {MOST} from '../net/party.js';
import {CAST, LOOKS} from './cast.js';
import {Crowd, roomFor} from './crowd.js';
import {Repertoire} from './light.js';
import {Likenesses} from './likenesses.js';
import {Me} from './me.js';
import {Mover} from './mover.js';
import {readPack} from './pack.js';
import {Passers} from './passers.js';
import {Rag} from '../play/fight-rag.js';
import {Phones} from './phones.js';
import {Strangers} from './strangers.js';

/** Movements everybody needs; the others are fetched when somebody first does them. */
const LEARN = ['female', 'male'].flatMap(s => ['idle', 'walk', 'stroll', 'talk', 'listen', 'phone-call', 'phone-text', 'wave', 'sit', 'sit-down', 'stand-up'].map(c => `${c}-${s}`)).concat('walk-happy', 'jog', 'run', 'sprint', 'walk-backwards', 'jump', 'dance', 'drive', 'sit-talk');
const OUT = [[0, .2], [5, .1], [8, .75], [12, 1], [15, .9], [18, 1], [21, .7], [23, .3], [24, .2]]; // o'clock, and how many are out then
const VEIL = .22, ASIDE = [.32, .68]; // how much is left of whoever walks between the camera and the player; metres from that line: right in it, no longer
const HIDES = 1.15; // metres around the one who is being chosen, and before them, that stay empty
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, m) => Math.min(m, Math.max(-m, v));
const BALL = new THREE.Sphere(new THREE.Vector3(), 1.5), FRUSTUM = new THREE.Frustum(), M = new THREE.Matrix4();

export class People {
  constructor(city) { Object.assign(this, {city, seen: new Map()}); this.repertoire = new Repertoire(city.library); this.me = new Me(city, this.repertoire); }

  /** What choosing somebody needs: the catalogues, and who words mean. */
  async init() {
    const {library, scene} = this.city, [wear, hair, anim, model] = await Promise.all([library.index('wear'), library.index('hair'), library.index('anim'), library.body()]);
    this.reader = new PersonReader({wear, hair, anim}, ['soft']);
    this.reader.expressions = model.meta.expressions;
    scene.add(this.me.holder);
  }

  /** Passers-by and other players, loaded while somebody chooses. */
  async fill() {
    const {city, repertoire} = this, {level, scene, files, plan, solids, seats} = city, {page} = level;
    const [{figures, meta}] = await Promise.all([fetch(new URL('people/cast.pak', files)).then(r => r.arrayBuffer()).then(b => readPack(b, page)), repertoire.all(LEARN)]), more = level.others;
    this.credits = meta.credits;
    this.crowd = new Crowd({most: 150 + MOST + 10, page, pages: figures.length + more, room: roomFor(figures, more), shadows: level.id === 'low' ? 1 : 2, renderer: city.renderer});
    figures.forEach(f => this.crowd.add(f, {fixed: true})); // they stay for good and take only the room they need
    this.figures = figures.map(f => ({...f, pixels: null, levels: null})); // the crowd has them now
    this.phones = new Phones(this.crowd);
    scene.add(this.crowd.group);
    this.likenesses = new Likenesses(this.crowd, repertoire.need, {base: city.data, page, skin: Math.min(1024, level.skins)});
    this.passers = new Passers(plan, {around: level.around, solids, seats, cast: LOOKS, sees: (x, z) => this.sees(x, z), come: p => this.come(p), go: p => this.crowd.leave(p.shown), reach: p => p.shown.mover.reach});
    this.strangers = new Strangers(this);
    const all = (at, keep) => { this.passers.arrive(at, () => this.wanted, keep); for (const p of this.passers.people) p.there = 1; }; // whoever is there on arrival does not fade in
    city.on('arrived', at => all(at));
    city.on('state', ({before}) => before === 'choose' && all(city.play.at, true));
    city.on('level', ({around}) => { this.passers.around = around; this.passers.middle = null; });
    city.on('gesture', ({id}) => this.notice(this.me, id));
    city.on('they', ({person, gesture}) => this.notice(person, gesture));
    all(city.play?.at ?? {x: plan.spawn[0], z: plan.spawn[1]});
  }

  /** How many passers-by there should be: fewer at night, in quiet streets, and while somebody is chosen. */
  get wanted() {
    const {city: {clock: {hour}, level, play}, passers} = this, i = Math.max(1, OUT.findIndex(([t]) => hour <= t)), [a, x] = OUT[i - 1], [b, y] = OUT[i];
    const all = Math.round(level.crowd * (x + (y - x) * (hour - a) / (b - a)) * passers.full);
    return play?.state === 'choose' ? Math.min(14, all) : all;
  }

  /** Whether the player can see somebody at a place now. */
  sees(x, z) {
    const {camera, solids, plan} = this.city, y = plan.ground(x, z) + 1;
    BALL.center.set(x, y, z);
    if (this.looked !== this.beat) { this.looked = this.beat; FRUSTUM.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); }
    return FRUSTUM.intersectsSphere(BALL) && (solids.ray(camera.position, {x, y: y + .6, z}) === 1 || solids.ray(camera.position, {x, y, z}) === 1);
  }

  /** A passer-by gets a figure. */
  come(p) {
    const {figures, crowd, repertoire, passers: {rng}} = this, f = figures[p.number], any = list => list && list[Math.floor(rng() * list.length)];
    p.shown = crowd.spawn(p.number, new Mover(repertoire.need, {sex: f.sex, hip: f.hip, walk: f.walk}), {tints: {top: any(f.tints.top), bottom: any(f.tints.bottom)}});
    Object.assign(p.shown, {passer: p.id, here: 0});
    p.shown.mover.onShift = far => { this.passers.risen(p, far); p.shown.x = p.x + p.off.x; p.shown.z = p.z + p.off.z; }; // in the middle of a frame: the figure goes along at once
  }

  update(dt) {
    const {city, me, crowd, passers, repertoire, strangers} = this, {play, clock, plan, traffic} = city, {time, hour} = clock, at = play?.at ?? {x: plan.spawn[0], y: 0, z: plan.spawn[1]}, choosing = play?.state === 'choose';
    this.beat = (this.beat ?? 0) + 1;
    me.update(dt);
    if (!crowd) return;
    strangers.update(dt);
    passers.update(dt, time, at, {count: this.wanted, bodies: this.bodies(play, at), cars: traffic?.moving ?? [], night: Math.max(0, 1 - Math.abs((hour + 12) % 24 - 13) / 4.5)});
    this.watch(play, at);
    for (const p of passers.people) this.pose(p, dt, time);
    if (choosing) this.clear(at); else if (this.cleared) { this.cleared = false; for (const p of crowd.people) if (p.passer) p.hidden = false; }
    crowd.update(dt, city.camera, repertoire.clips);
    this.phones.update();
  }

  /** Whom passers-by go round: the players on foot. */
  bodies(play, at) {
    const out = [], {ground} = this.city.plan, add = ({x, y, z}, heading, speed) => { if (Math.abs(y - ground(x, z)) < 2) out.push({x, z, speed, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed}); }; // not on roofs
    if (['choose', 'walk', 'sit', 'photo'].includes(play?.state)) add(at, play.heading, play.state === 'walk' ? Math.abs(play.walker.pace) : 0);
    for (const {like: {person: p}, rides} of this.seen.values()) if (p && !rides) add(p, p.heading, p.mover.speed);
    return out;
  }

  /** The way somebody falls who was hit so: over the ground that is there, and not through a wall. */
  falls({x, y, z}, blow = null) {
    const {solids} = this.city, {x: bx, z: bz} = blow && Math.hypot(blow.x, blow.z) > .3 ? blow : {x: 0, z: .8}, l = Math.hypot(bx, bz), wall = solids.ray({x, y: y + .7, z}, {x: x + bx / l * 2.2, y: y + .7, z: z + bz / l * 2.2}) * 2.2;
    return new Rag({x: bx, z: bz}, {floor: (px, pz) => solids.floor(px, pz, y + .5), wall: wall < 2.2 ? wall : Infinity});
  }
  /** What passers.js has decided, as movements of a figure. */
  pose(p, dt, time) {
    const {shown, seat} = p, {mover} = shown;
    if (p.off) { const l = Math.hypot(p.off.x, p.off.z), k = Math.max(0, 1 - dt * .7 / (l || 1)); p.off = k ? {x: p.off.x * k, z: p.off.z * k} : null; }
    shown.x = p.x + (p.off?.x ?? 0); shown.z = p.z + (p.off?.z ?? 0); shown.y = p.fresh || Math.abs(p.y - shown.y) > .6 ? p.y : shown.y + (p.y - shown.y) * (1 - Math.exp(-14 * dt)); // soft over kerbs
    shown.heading = p.fresh ? p.heading : shown.heading + wrap(p.heading - shown.heading) * (1 - Math.exp(-14 * dt));
    p.fresh = false;
    if (p.doing === 'down' && !shown.rag && shown.seen) shown.rag = this.falls(p, p.blow);
    if (p.blow && p.jolt !== p.blow) { p.jolt = p.blow; shown.tilt = p.blow.x * Math.sin(p.heading) + p.blow.z * Math.cos(p.heading) < 0 ? -.75 : .6; } // the head goes with the blow
    p.there = Math.min(1, Math.max(0, (p.there ?? 0) + (p.gone ? -dt : dt) * 1.6)); p.faded = p.gone && p.there === 0;
    p.veil = (p.veil ?? 1) + (this.veil(p) - (p.veil ?? 1)) * (1 - Math.exp(-7 * dt)); if (p.veil > .99) p.veil = 1; shown.here = p.there * p.veil;
    shown.bench = seat && (p.doing === 'sit' || p.doing === 'rise') ? seat.at[1] - p.y : null;
    if (p.doing === 'sit') {
      if (mover.state !== 'sit' && !mover.sit(p.act ?? 'sit', {atOnce: p.atOnce})) shown.here = p.there = 0;
      if (p.act) mover.settle(p.act);
    } else if (p.doing === 'rise') { if (mover.state === 'sit' && !mover.stand()) { mover.stand({atOnce: true}); mover.onShift(); } }
    mover.go(p.speed, p.turning);
    // Arms and the whole body, as they talk, wait, wave.
    if (p.doing !== 'sit') { const act = Math.abs(p.speed) < .15 && !p.stop ? p.act : null; if (act !== p.acts) { if (act) { if (mover.act(act)) p.acts = act; } else { mover.stop(); p.acts = null; } } if (mover.state === 'move') p.acts = null; }
    if (p.over !== p.overs && !mover.over.some(o => o.once && o.goal) && (!p.over || mover.gesture(p.over))) { if (!p.over) mover.quiet(); p.overs = p.over; }
    if (p.stop) { p.answer = null; return; } // play/company.js has them look and wave
    if (p.answer && mover.gesture(p.answer)) { p.answer = null; p.overs = null; }
    const to = p.look && time >= (p.look.from ?? 0) ? p.look.at : p.towards, off = to ? wrap(Math.atan2(to.x - p.x, to.z - p.z) - shown.heading) : 0;
    shown.look += ((Math.abs(off) < 2.2 ? clamp(off, 1.05) : 0) - shown.look) * (1 - Math.exp(-4.5 * dt));
    const tilt = p.overs === 'text' && !p.look ? .3 : 0; shown.tilt += (tilt - shown.tilt) * (1 - Math.exp(-4 * dt));
  }

  /** From where to where the player looks at their own person; not while somebody is chosen (clear() does that) or a picture is taken. */
  watch(play, at) {
    const {camera: {position: eye}} = this.city, dx = at.x - eye.x, dz = at.z - eye.z, l = Math.hypot(dx, dz);
    this.line = play && !['choose', 'photo'].includes(play.state) && l > .9 && l < 14 ? {x: eye.x, y: eye.y, z: eye.z, dx: dx / l, dz: dz / l, l, dy: ((at.y ?? 0) + 1.1 - eye.y) / l} : null;
  }
  /** How much is shown of a passer-by: the player is always to be seen. */
  veil(p) {
    const {line: a} = this; if (!a) return 1;
    const x = p.x - a.x, z = p.z - a.z, along = x * a.dx + z * a.dz; if (along < 0 || along > a.l - .3 || a.y + a.dy * along > p.y + 2.05) return 1;
    const t = Math.min(1, Math.max(0, (Math.abs(x * a.dz - z * a.dx) - ASIDE[0]) / (ASIDE[1] - ASIDE[0]))); return VEIL + (1 - VEIL) * t * t * (3 - 2 * t);
  }

  /** Whoever stands between the camera and the one who is being chosen, or in their place, is not shown. */
  clear(at) {
    const {camera: {position: eye}} = this.city, dx = at.x - eye.x, dz = at.z - eye.z, l = Math.hypot(dx, dz) || 1; this.cleared = true;
    for (const p of this.crowd.people) { const t = Math.min(1, Math.max(0, ((p.x - eye.x) * dx + (p.z - eye.z) * dz) / (l * l))); p.hidden = p.hidden && !p.passer || Math.hypot(p.x - eye.x - dx * t, p.z - eye.z - dz * t) < HIDES; }
  }

  /** A player shows something: who stands near sees it. */
  notice(who, gesture) {
    if (!['wave', 'dance', 'groove', 'charleston', 'disco', 'moonwalk'].includes(gesture)) return;
    const {solids} = this.city, from = {x: who.x, y: who.y + 1.5, z: who.z};
    this.passers.notice(who, gesture, this.city.clock.time, p => solids.ray(from, {x: p.x, y: p.y + 1.5, z: p.z}) === 1);
  }

  /** The nearest person to a place: {kind: 'other' | 'passer', id, at: [x, y, z], person}, or null. */
  nearest({x, z}, r = 3) {
    let best = null, least = r;
    const see = (kind, id, person) => { if (!person || person.hidden) return; const d = Math.hypot(person.x - x, person.z - z); if (d < least) { least = d; best = {kind, id, at: [person.x, person.y, person.z], person, far: d}; } };
    for (const p of this.passers?.people ?? []) see('passer', p.id, p.shown);
    for (const [id, own] of this.seen) see('other', id, own.like.person);
    return best;
  }

  /** Names and words over the heads of other players, see strangers.js. */
  labels() { return this.strangers?.labels() ?? []; }

  dispose() { this.likenesses?.dispose(); this.phones?.dispose(); this.crowd?.dispose(); this.me.dispose(); }
}
export {CAST};
