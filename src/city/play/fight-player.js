// The player in a fight: turns to whoever is meant, steps into reach, strikes, blocks, rolls out of the way, aims and shoots, takes blows, and goes down when it was too much.
// takes() has the player on foot for as long as one of these goes on; otherwise modes/walk.js walks as always.
import {noise} from '../agent/noises.js';
import {ID as BOSS, WIFE} from '../agent/who.js';
import {keepBetween} from './gestures.js';
import {Bout, Health, meets, meetsLine, pick, Pistol} from './fight.js';
import {brave, Brawl} from './fight-crowd.js';
import {FightHud} from './fight-hud.js';
import {Rag} from './fight-rag.js';
import {InHand, Show} from './fight-show.js';

const HOLY = 34; // metres around the mosque where nobody strikes anybody
const CLIPS = ['fight-stance', 'punch', 'punch-cross', 'kick-front', 'kick-side', 'kick-roundhouse', 'kick-spin', 'hurt', 'roll', 'shield', 'point', 'sleep', 'burpees'];
const FRAME = {far: 3.4, high: 1.55, side: .85, fov: 54, swing: 0}, AIM = {far: 1.7, high: 1.58, side: 0, fov: 46, swing: 0}, LEFT = .64, LOW = {far: 3.6, high: .9, side: 0, fov: 52, swing: 0};
const ROLL = {from: .12, to: 1.4, rate: 1.4, fast: 4.3}, ARM = [1, 1.15], TENSE = 4, LIES = 3.1, GUARD = .18; // seconds that the fists stay up afterwards, that one lies there; share of a blow that gets through
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Fight {
  constructor(play) {
    const {city} = play; Object.assign(this, {play, city, bout: new Bout(), health: new Health(), pistol: new Pistol(), show: new Show(city), gun: new InHand(), hud: globalThis.document ? new FightHud(this) : null, armed: false, right: false, aimFor: 0, tense: 0, shake: 0, target: null, roll: null, out: null, shove: null, arm: null, light: null, sway: 0, thuds: [], pads: [], away: new AbortController()});
    const {canvas} = city, on = (name, fn) => canvas.addEventListener(name, fn, {signal: this.away.signal}), {input} = play; let from = null;
    // The first click takes the mouse; from then on it strikes. Where the page may not hold the mouse, a click that does not drag does.
    on('pointerdown', e => { if (e.pointerType !== 'mouse' || !input.active) return; const held = document.pointerLockElement === canvas; from = held || !input.free ? null : [e.clientX, e.clientY, performance.now()]; if (e.button === 2 && (held || input.free)) this.right = true; else if (e.button === 0 && held) this.press('hit'); });
    on('pointerup', e => { if (e.button === 2) this.right = false; else if (from && e.button === 0 && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5 && performance.now() - from[2] < 300) this.press('hit'); from = null; });
    this.brawl = null;
  }

  get on() { return this.play.state === 'walk'; }
  /** Whether a fight goes on or is just over. */
  get hot() { return this.tense > 0 || Boolean(this.brawl?.list.size) || this.health.matters; }
  holy({x, z}) { const m = this.mosque ??= this.city.plan.places.find(p => p.id === 'mosque'); return Boolean(m) && Math.hypot(m.at[0] - x, m.at[1] - z) < HOLY; }
  noise(kind, at) { noise(this.city.sound, kind, at); }
  /** The movements are fetched as soon as somebody walks about, a little later than those for walking. */
  learn() { if (this.learnt || !this.play.body?.mover) return; this.learnt = true; this.play.body.learn(CLIPS).catch(() => { this.learnt = false; }); }

  /** Keys that belong to it: true when one was used. */
  press(name) {
    if (!['hit', 'kick', 'roll', 'reload', 'pistol', 'guard'].includes(name)) return false; if (!this.on || this.out) return true; this.learn();
    if (name === 'pistol') { this.armed = !this.armed; this.aimFor = 0; this.noise('click', this.play.at); this.hud?.sync(); return true; }
    if (name === 'reload') { if (this.armed && this.pistol.reload()) this.noise('load', this.play.at); return true; }
    if (name === 'roll') { if (!this.roll && this.play.walker.standing && this.play.body?.mover.clip('roll')) this.startRoll(); return true; }
    if (name === 'guard') return true;
    if (this.holy(this.play.at)) { this.hud?.say('holy'); return true; }
    if (name === 'hit' && this.armed) { this.aimFor = Math.max(this.aimFor, 1.5); this.fires = .5; return true; }
    this.bout.press(name); return true;
  }
  get blocks() { return !this.armed && (this.right || this.play.input.held.has('guard') || this.padGuard); }
  get aims() { return this.armed && (this.right || this.play.input.held.has('guard') || this.padGuard || this.aimFor > 0); }

  /** Whom one could strike: {x, y, z, and p: a passer-by, or id and person: somebody who plays, or Saqr}. */
  others(r = 6) {
    const {city: {people, party}, play: {at}} = this, out = [];
    for (const p of people?.passers?.people ?? []) if (Math.abs(p.x - at.x) < r && Math.abs(p.z - at.z) < r && Math.abs(p.y - at.y) < 1.4 && people.passers.open(p)) out.push({x: p.x, y: p.y, z: p.z, p});
    for (const [id, own] of people?.seen ?? []) { const o = own.like?.person; if (!o || o.hidden || own.rides || id === WIFE || o.rag || Math.abs(o.x - at.x) > r || Math.abs(o.z - at.z) > r || Math.abs(o.y - at.y) > 1.4) continue; out.push({x: o.x, y: o.y, z: o.z, id, person: o, name: party?.others.get(id)?.name}); }
    return out;
  }

  // ---- once a frame, for modes/walk.js

  /** Whether the fight moves the player in this frame. */
  takes(dt, keys) {
    const {play, bout} = this, {walker, body} = play, {mover} = body ?? {}; if (!mover) return false;
    if (this.out) return this.lie(dt);
    if (this.wakes > 0) { this.wakes -= dt; if (this.wakes <= 0) mover.stop(); return this.stand(dt); } // gets up again
    if (!walker.standing || !['move', 'act'].includes(mover.state)) { bout.stop(); this.roll = null; this.light = null; return false; }
    this.later ??= setTimeout(() => this.learn(), 4000);
    if (this.roll) return this.rolls(dt);
    if (this.aims) return this.aim(dt, keys);
    const events = bout.update(dt); for (const e of events) this[e](keys);
    if (bout.now && !this.light) return this.strike(dt);
    if (this.blocks) return this.block(dt, keys);
    if (this.guarded) { this.guarded = false; this.stance(); play.doing = null; }
    if (this.shove) { const moves = keys.x || keys.y; if (!moves) { this.stand(dt, {frame: this.hot ? FRAME : null}); return true; } }
    const still = !(Math.hypot(keys.x, keys.y) > .05) && !keys.jump; if (this.brawl?.list.size) { this.tense = Math.max(this.tense, .6); if (still && mover.state === 'move' && walker.pace < .4 && !this.light) this.stance(); }
    // With the fists up, as long as nobody walks on.
    if (this.tense > 0 && !this.light && still && mover.state === 'act') { const foe = pick(this.others(4), walker.at, walker.heading, 4, 3.2); this.stand(dt, {face: foe ? Math.atan2(foe.x - walker.at.x, foe.z - walker.at.z) : null, soft: 5}); return true; }
    return false;
  }

  /** On the spot or a step to somewhere, turned to `face`, with walls, people and the ground as always. vx, vz: metres a second. */
  stand(dt, {face = null, vx = 0, vz = 0, soft = 13, frame = FRAME, legs = 0, aside = 0} = {}) {
    const {play} = this, {walker, body, view} = play, {at} = walker; walker.among = play.around; walker.update(dt, null, 0);
    let by = 0; if (face !== null) { const off = wrap(face - walker.heading); by = clamp(off * (1 - Math.exp(-soft * dt)), -14 * dt, 14 * dt); walker.heading = wrap(walker.heading + by); }
    const s = this.shove; if (s) { vx += s.x; vz += s.z; const k = Math.exp(-5 * dt); s.x *= k; s.z *= k; if (Math.hypot(s.x, s.z) < .1) this.shove = null; }
    if (vx || vz) walker.solids.move(at, vx * dt, vz * dt, walker.shape);
    play.mode.rest = 0; body.mover.go(legs, legs && dt ? by / dt : 0); body.place(at.x, at.y, at.z, walker.heading); play.gazeTo(dt, walker.heading, false);
    if (aside) { const c = Math.cos(view.around), s = -Math.sin(view.around), y = at.y + 1.4, free = this.city.solids.ray({...at, y}, {x: at.x + c * (aside + .3), y, z: at.z + s * (aside + .3)}), by = Math.max(0, free * (aside + .3) - .3); view.follow({x: at.x + c * by, y: at.y, z: at.z + s * by}, walker.heading, {...frame, eyes: play.eyes}, dt); } // over the left shoulder: the pistol is in that hand
    else view.follow(at, walker.heading, {...(frame ?? FRAME), eyes: play.eyes}, dt); return true;
  }

  /** A movement of the whole body, from one second of it on; it goes over into the next one without a stop in between. */
  put(clip, from, rate, fade = .11) { const {mover} = this.play.body; mover.quit(fade * 1.6); mover.state = 'act'; const layer = {id: clip, time: from, rate, fade}; mover.push(layer); return mover.layers.at(-1); }
  stance() { const {mover} = this.play.body; if (mover.layers.at(-1)?.id === 'fight-stance' && mover.layers.at(-1).goal) return; if (mover.clip('fight-stance')) this.put('fight-stance', Math.random(), 1, .26); else mover.stop(); }
  /** For the others: which gesture it is. */
  tells(i, seconds, back = 0) { const {play} = this; play.doing = {i, t: this.city.clock.time - back, until: this.city.clock.time + seconds, whole: false}; }

  // ---- blows

  start(keys) {
    const {play, bout, bout: {move}} = this, {walker, body} = play, at = walker.at, way = Math.hypot(keys.x, keys.y) > .2 ? play.view.around + Math.atan2(-keys.x, keys.y) : this.tense > 0 && this.target ? walker.heading : walker.pace > .4 ? walker.heading : play.view.around;
    if (!body.mover.clip(move.clip)) { bout.stop(); return; }
    this.tense = TENSE; this.target = pick(this.others(3.4), at, way, 3, 2.1) ?? pick(this.others(2), at, walker.heading, 1.7, 3.2); this.face = this.target ? null : way; this.noiseAt = false;
    // Whoever runs strikes with the arms and runs on.
    this.light = null;
    if (keys.run && walker.pace > 3 && move.clip.startsWith('punch') && !(this.target && far(this.target, at) < 1.9)) { const {mover} = body; mover.quiet(); mover.over.push(this.light = {id: move.clip, mask: 'both', time: move.from, weight: 0, goal: 1, fade: .1}); } else this.layer = this.put(move.clip, move.from, move.rate);
    this.tells(move.i, (move.to - move.from) / move.rate, move.clip === 'punch-cross' ? move.from : 0);
  }
  strike(dt) {
    const {bout, target, play: {walker: {at, heading}}} = this, {move, soon} = bout; let face = this.face, vx = 0, vz = 0;
    if (!this.noiseAt && soon < .12) { this.noiseAt = true; this.noise('swing', at); }
    if (target) { this.follow(target); this.turnsTo(target, dt); face = Math.atan2(target.x - at.x, target.z - at.z); if (soon > 0) { const v = clamp((far(target, at) - move.far + .06) / Math.max(.09, soon), -1.2, 5.5); vx = Math.sin(face) * v; vz = Math.cos(face) * v; } }
    else if (soon > 0) { vx = Math.sin(heading) * 1.1; vz = Math.cos(heading) * 1.1; }
    if (this.layer) { this.layer.time = bout.time; this.layer.rate = 0; } // the picture and the rules by the same clock
    return this.stand(dt, {face, vx, vz, soft: 18});
  }
  /** Whoever does not turn the view by hand sees whom they fight. */
  turnsTo({x, z}, dt) { const {play: {view, walker: {at}}} = this, off = wrap(Math.atan2(x - at.x, z - at.z) - view.around); if (view.idle > .6 && Math.abs(off) > .5) view.around += off * (1 - Math.exp(-2.4 * dt)); }
  /** Where somebody is now who was looked for before. */
  follow(one) { const now = one.p ?? one.person; if (now) { one.x = now.x; one.y = now.y; one.z = now.z; } }
  hit() {
    const {bout: {move}, target, play: {walker: {at, heading}}} = this; if (target) this.follow(target);
    const met = target && meets(move, target, at, heading) ? target : pick(this.others(2).filter(o => meets(move, o, at, heading)), at, heading, 2);
    if (met) this.lands(met, move.much, move.push, move.shake, move.clip.startsWith('kick') ? 1.12 : 1.32);
  }
  end() { if (this.light) { this.light.goal = 0; this.light.fade = .25; this.light = null; return; } if (!this.bout.wish) this.stance(); this.layer = null; }

  /** A blow or a shot meets somebody. */
  lands(one, much, push, shake, high, how = 'fists') {
    const {city: {people, boss}, play: {walker: {at}}, show} = this, d = far(one, at) || 1, way = {x: (one.x - at.x) / d, z: (one.z - at.z) / d}; if (this.holy(one)) { this.hud?.say('holy'); return; }
    const spot = {x: one.x - way.x * .2, y: one.y + high, z: one.z - way.z * .2}; this.tense = TENSE;
    if (how === 'fists') { this.city.still = .05 + .03 * shake; this.shake = Math.max(this.shake, shake); this.noise('punch', spot); show.hit(spot, way, shake); } else show.puff(spot, {n: 5, way, size: .2, life: .4});
    if (one.p) {
      const hit = people.passers.strike(one.p, at, much, push); if (!hit) return; if (hit.dead) this.thuds.push({p: one.p, left: .5}); else if (how === 'fists' && one.p.id % 5 > 2) this.angers(one.p);
      this.stir(one.p, how === 'fists' ? 13 : 34);
    } else if (one.id === BOSS && boss?.struck) boss.struck(much, at, push);
    else { one.person.mover.act('hurt', {once: true}); one.person.tilt = -.6; } // somebody who plays: only here, and nothing is taken from them
  }
  /** Those who see it run; a few come and hit back. */
  stir(victim, r) {
    const {city: {people: {passers}, solids}, play: {walker: {at}}} = this, eye = {x: at.x, y: at.y + 1.5, z: at.z};
    for (const p of [...passers.people]) { const d = far(p, at); if (p === victim || d > r || p.doing === 'brawl' || p.brawl || d > 6 && solids.ray(eye, {x: p.x, y: p.y + 1.4, z: p.z}) < .97) continue; if (r < 20 && d < 9 && p.doing !== 'flee' && brave(p) && this.angers(p)) continue; passers.scare(p, at, 7 + p.id % 6); }
  }
  angers(p) {
    const {people: {passers}} = this.city; this.brawl ??= new Brawl(passers, {at: this.play.walker.at, open: () => this.on && !this.out && !this.holy(this.play.at), struck: (from, blow) => this.struck(blow.much, from)});
    if (p.doing !== 'hurt') return this.brawl.join(p, passers.now); return this.brawl.wakes(p, passers.now);
  }

  // ---- blows that come back

  /** Somebody strikes the player. much: of a hundred. */
  struck(much, from) {
    const {play, play: {walker, body}} = this, {at} = walker; if (!this.on || this.out || this.roll) return false;
    const d = far(from, at) || 1, way = {x: (at.x - from.x) / d, z: (at.z - from.z) / d}, ahead = Math.abs(wrap(Math.atan2(-way.x, -way.z) - walker.heading)) < 1.3, held = this.blocks && ahead, spot = {x: at.x - way.x * .25, y: at.y + 1.35, z: at.z - way.z * .25};
    this.tense = TENSE; this.noise(held ? 'block' : 'punch', at); this.show.hit(spot, way, held ? .4 : .8); this.shake = Math.max(this.shake, held ? .4 : 1.1); this.shove = {x: way.x * (held ? 1 : 2.2), z: way.z * (held ? 1 : 2.2)};
    const over = this.health.hurt(much * (held ? GUARD : 1)); this.hud?.hurt(held);
    if (over) { this.fall({x: way.x * 2.4, z: way.z * 2.4}); return true; }
    if (!held && body?.mover && !this.bout.now) { const {mover} = body; body.tilt = -.55; if (mover.clip('hurt')) { this.put('hurt', 0, 1, .07); this.reels = .38; } }
    return true;
  }
  /** It was too much: down, the picture grey, and up again somewhere quiet. */
  fall(blow) {
    const {body, walker} = this.play, {solids} = this.city, {at} = walker; this.bout.stop(); this.roll = this.light = this.shove = null; this.armed = false; this.lower(); this.right = false; this.tense = 0;
    this.out = {time: 0, moved: false}; if (body.mover.clip('sleep')) this.put('sleep', 0, 1, .5); body.rag = new Rag(blow, {floor: (x, z) => solids.floor(x, z, at.y + .5)}); this.tells('lies', LIES); this.hud?.out(true); this.city.tell('knocked');
  }
  lie(dt) {
    const {out, play, play: {walker, body}} = this; out.time += dt; this.stand(dt, {frame: LOW}); if (out.time > .45 && !out.thud) { out.thud = true; this.noise('fall', walker.at); this.show.thud(walker.at); this.shake = 1; }
    if (out.time > LIES && !out.moved) { out.moved = true; play.dip(() => { const spot = this.quiet(); body.rag = null; body.mover.layers = []; body.mover.state = 'move'; walker.put(spot.x, spot.z, spot.heading); play.view.around = spot.heading; this.health.whole(); this.out = null; play.doing = null; this.hud?.out(false); if (body.mover.clip('burpees')) { this.put('burpees', .05, 1, .01); this.wakes = .95; this.tells('rises', .95); } }); }
    return true;
  }
  /** A place on the pavement not far away where nobody waits for them. */
  quiet() {
    const {city: {plan, boss}, play: {walker: {at}}} = this, foe = boss?.alive ? boss.body.at : at, list = plan.walks.nodes.map(n => ({x: n.at[0], z: n.at[1]})).filter(n => far(n, at) > 24 && far(n, at) < 75 && !plan.onRoad(n.x, n.z)), one = list.sort((a, b) => Math.min(far(b, at), far(b, foe)) - Math.min(far(a, at), far(a, foe)))[Math.floor(list.length / 4)] ?? at;
    return {x: one.x, z: one.z, heading: Math.atan2(at.x - one.x, at.z - one.z)};
  }

  // ---- block and roll

  block(dt, keys) {
    const {play: {body: {mover}, walker, view, paces}} = this, way = Math.hypot(keys.x, keys.y) > .05 ? view.around + Math.atan2(-keys.x, keys.y) : null, foe = pick(this.others(4), walker.at, walker.heading, 4, 3.2), face = foe ? Math.atan2(foe.x - walker.at.x, foe.z - walker.at.z) : view.around, fast = way === null ? 0 : paces.walk * .7;
    if (!this.guarded) { this.guarded = true; this.tells('block', 1e9); if (mover.clip('shield')) { mover.quiet(); if (fast) mover.stop(); mover.over.push({id: 'shield', mask: 'both', time: 0, weight: 0, goal: 1, fade: .1}); this.shieldAt = mover.over.at(-1); } }
    if (!fast) { if (mover.layers.at(-1)?.id !== 'fight-stance') this.stance(); } this.tense = Math.max(this.tense, 1.2);
    this.stand(dt, {face, soft: 9, vx: way === null ? 0 : Math.sin(way) * fast, vz: way === null ? 0 : Math.cos(way) * fast, legs: way === null ? 0 : fast * (Math.cos(way - face) < -.2 ? -1 : 1)}); return true;
  }
  startRoll() {
    const {play: {walker, view, keys}} = this; this.bout.stop(); this.light = null; const way = keys && Math.hypot(keys.x, keys.y) > .2 ? view.around + Math.atan2(-keys.x, keys.y) : /* past whoever stands in the way */ walker.heading + (pick(this.others(3), walker.at, walker.heading, 2.6, 1.2) ? 1.6 : 0); this.roll = {time: ROLL.from, way}; this.layer = this.put('roll', ROLL.from, ROLL.rate, .09); this.noise('swing', walker.at); this.tense = Math.max(this.tense, 1.5);
  }
  rolls(dt) {
    const r = this.roll; r.time += dt * ROLL.rate; const v = r.time < 1.12 ? ROLL.fast : ROLL.fast * Math.max(0, 1 - (r.time - 1.12) / .2) * .5; this.layer.time = r.time; this.layer.rate = 0;
    this.stand(dt, {face: r.way, soft: 22, vx: Math.sin(r.way) * v, vz: Math.cos(r.way) * v}); if (r.time > ROLL.to) { this.roll = null; const {keys} = this.play; if (Math.hypot(keys.x, keys.y) > .1) this.play.body.mover.stop(); else this.stance(); } return true;
  }

  // ---- the pistol

  aim(dt, keys) {
    const {play, play: {body, body: {mover}, walker, view, paces}, pistol} = this, way = Math.hypot(keys.x, keys.y) > .05 ? view.around + Math.atan2(-keys.x, keys.y) : null, fast = way === null ? 0 : paces.walk * .85; this.bout.stop(); this.light = null; this.tense = Math.max(this.tense, .5);
    if (mover.state === 'act') mover.stop();
    if (!this.arm) { this.eyes(); view.passing = true; }
    if (!this.arm || !mover.over.includes(this.arm)) { if (!mover.clip('point')) { body.learn(['point']); return false; } mover.quiet(); mover.over.push(this.arm = {id: 'point', mask: 'left', time: .5, weight: 0, goal: 1, fade: .14}); this.tells('aim', 1e9); }
    const {turns} = this; if (turns && (turns.left -= dt) > 0) { const k = 1 - Math.exp(-14 * dt); view.up += (turns.up - view.up) * k; if (turns.to !== null) view.around += wrap(turns.to - view.around) * k; }
    this.sway += dt; keepBetween(this.arm, ARM, this.sway * 1.6 - Math.PI / 2);
    this.stand(dt, {face: view.around, soft: 16, frame: AIM, aside: LEFT, vx: way === null ? 0 : Math.sin(way) * fast, vz: way === null ? 0 : Math.cos(way) * fast, legs: way === null ? 0 : fast * (Math.cos(way - view.around) < -.2 ? -1 : 1)});
    this.sight = this.sights();
    if (this.fires > 0) { this.fires -= dt; if (this.arm.weight > .8 && Math.abs(wrap(view.around - walker.heading)) < .25) { if (this.holy(walker.at)) this.fires = 0; else if (pistol.shoot()) { this.fires = 0; this.shot(); } else if (!pistol.loaded && pistol.busy <= 0) { this.fires = 0; if (!pistol.reload()) this.noise('click', walker.at); else this.noise('load', walker.at); } } }
    return true;
  }
  /** On taking aim one looks straight ahead, and at somebody who is nearly in the middle anyway. */
  eyes() { const {play: {view, walker: {at}}} = this, foe = pick(this.others(30), at, view.around, 30, .5), d = foe ? far(foe, at) : 0; this.turns = foe ? {left: .3, to: Math.atan2(foe.x - at.x, foe.z - at.z) + Math.atan2(LEFT, d + 1.7) * -1, up: Math.atan2(at.y + 1.58 - foe.y - 1.15, d + 1.7)} : {left: .3, to: null, up: .02}; }
  /** What the cross in the middle of the picture is on: {x, y, z, one: somebody or null, wall: which way it looks, or null}. */
  sights() {
    const {city: {camera, solids, plan}, play: {walker: {at}}} = this, a = camera.position, e = camera.matrixWorld.elements, d = {x: -e[8], y: -e[9], z: -e[10]}, skip = Math.max(0, (at.x - a.x) * d.x + (at.y + 1.3 - a.y) * d.y + (at.z - a.z) * d.z + .3), LONG = 90, start = {x: a.x + d.x * skip, y: a.y + d.y * skip, z: a.z + d.z * skip};
    const cast = (p, l) => solids.ray(p, {x: p.x + d.x * l, y: p.y + d.y * l, z: p.z + d.z * l}) * l; let t = cast(start, LONG), one = null, wall = t < LONG;
    if (d.y < -.01) for (let s = .5; s < t; s += .5) if (start.y + d.y * s < plan.ground(start.x + d.x * s, start.z + d.z * s)) { t = s; wall = 'ground'; break; }
    for (const o of this.others(LONG)) { const s = meetsLine(start, d, o, t); if (s < t) { t = s; one = o; } }
    if (wall === true && !one) { // two more looks beside it say how the wall stands
      const c = {x: -d.z, z: d.x}, l = Math.hypot(c.x, c.z) || 1, s = .06, near = k => { const p = {x: start.x + c.x / l * s * k, y: start.y, z: start.z + c.z / l * s * k}, u = cast(p, Math.min(LONG, t + 2)); return [p.x + d.x * u, p.z + d.z * u]; }, [q, r] = [near(-1), near(1)], nx = r[1] - q[1], nz = q[0] - r[0], m = Math.hypot(nx, nz) || 1, k = nx * d.x + nz * d.z > 0 ? -1 : 1; wall = m > .6 ? null : {x: nx / m * k, y: 0, z: nz / m * k};
    } else wall = wall === 'ground' && !one ? {x: 0, y: 1, z: 0} : null;
    return {x: start.x + d.x * t, y: start.y + d.y * t, z: start.z + d.z * t, one, wall, far: t};
  }
  shot() {
    const {play: {walker: {at}, view}, gun, show, sight, city: {solids}} = this, from = gun.mouth(), {x, y, z} = sight, long = Math.hypot(x - from.x, y - from.y, z - from.z) || 1, d = {x: (x - from.x) / long, y: (y - from.y) / long, z: (z - from.z) / long}, start = {x: at.x, y: from.y, z: at.z};
    let to = {x, y, z}, {one, wall} = sight, far = long; if (solids.ray(from, to) < .96) one = wall = null; // a wall between the hand and what the eye sees, or somebody
    else for (const o of this.others(long + 1)) { const s = meetsLine(start, d, o, far - .4); if (s < far) { far = s; one = o; wall = null; to = {x: at.x + d.x * s, y: from.y + d.y * s, z: at.z + d.z * s}; } }
    gun.fire(); this.noise('shot', at); this.shake = Math.max(this.shake, .7); view.up -= .022; view.around += (Math.random() - .5) * .012; this.aimFor = Math.max(this.aimFor, 1.2); show.shot(from, to, wall);
    if (one) { const high = to.y - one.y; this.lands(one, high > 1.45 ? 3 : 2, 2.6, .3, high, 'gun'); this.hud?.met(); }
    this.stir(one?.p ?? null, 34);
  }
  lower() { if (this.arm) { this.arm.goal = 0; this.arm.fade = .25; this.arm = null; this.play.view.passing = true; this.sight = null; if (this.play.doing?.i === 'aim') this.play.doing = null; } }

  // ---- once a frame, whatever the player does

  update(dt) {
    const {play, city, health, pistol, brawl} = this, {body} = play; this.pad(); this.tense -= dt; this.aimFor -= dt; health.update(dt); pistol.update(dt); brawl?.update(dt);
    if (!this.on) { this.right = false; if (play.state !== 'photo') this.armed = false; if (this.bout.now) this.bout.stop(); this.roll = null; }
    if (!this.aims || !this.on) this.lower();
    if (this.shieldAt && !(this.blocks && this.on && this.guarded)) { this.shieldAt.goal = 0; this.shieldAt.fade = .2; this.shieldAt = null; }
    if (this.reels > 0 && (this.reels -= dt) <= 0 && body?.mover?.layers.at(-1)?.id === 'hurt') this.stance();
    if (this.tense <= 0 && this.tense > -1 && this.on && !this.out && body?.mover?.state === 'act' && ['fight-stance'].includes(body.mover.layers.at(-1)?.id)) body.mover.stop();
    if (this.light && !body?.mover?.over.includes(this.light)) this.light = null;
    for (const t of this.thuds) if ((t.left -= dt) <= 0) { const at = t.p.shown?.rag?.lies ?? t.p; this.noise('fall', at); this.show.thud({x: at.x, y: t.p.y, z: at.z}); } if (this.thuds.length) this.thuds = this.thuds.filter(t => t.left > 0);
    this.gun.update(dt, body, this.armed, this.sight && this.arm?.weight > .3 ? this.sight : null); this.show.update(dt);
    if (this.shake > .01) { const {camera} = city, s = this.shake * (play.view.calm ? .006 : .028), t = performance.now() / 1000; this.shake *= Math.exp(-7.5 * dt); camera.position.x += Math.sin(t * 71) * s; camera.position.y += Math.sin(t * 83 + 1) * s; camera.position.z += Math.sin(t * 67 + 2) * s; camera.rotation.z += Math.sin(t * 59) * s * .25; camera.updateMatrixWorld(); }
    this.hud?.update(dt);
  }
  /** On foot the triggers of a gamepad strike and block. */
  pad() {
    const pad = globalThis.navigator?.getGamepads?.().find(p => p?.connected && p.mapping === 'standard'); if (!pad) { this.padGuard = false; return; }
    const {pads, on, play: {input}} = this; [[7, 'hit'], [11, 'kick']].forEach(([i, name]) => { const down = (pad.buttons[i]?.value ?? 0) > .4 || Boolean(pad.buttons[i]?.pressed); if (down && !pads[i] && on && input.active) { input.kind = 'pad'; this.press(name); } pads[i] = down; });
    this.padGuard = on && input.active && (pad.buttons[6]?.value ?? 0) > .4;
  }
  dispose() { clearTimeout(this.later); this.away.abort(); this.hud?.dispose(); this.show.dispose(); this.gun.dispose(); }
}
