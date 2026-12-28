// Everything that is heard: beds of sound that change with place and hour, sounds with a place, feet, cars, and a few soft notes of the interface.
// The files are sounds/sounds.paks; who recorded them stands in sounds/credits.json. The small life of the town (birds, boats, leaves) comes up from here too.
import {Cars} from './cars.js';
import {Desk, heard, openSounds} from './desk.js';
import {Feet} from './feet.js';
import {addMade} from './made.js';
import {Places, wind} from './places.js';

/** Loudness of each bed at its fullest; all loops in the file are equally loud. */
const BEDS = {city_day: .38, city_night: .36, crickets: .09, sea: .56, wind_leaves: .34, market_murmur: .4, fountain: .7, rain: .7};
const STEPS = {stone: ['step_stone', 5, .4], grass: ['step_grass', 3, .3], sand: ['step_sand', 5, .3], wood: ['step_wood', 5, .5], water: ['step_water', 4, .5]};
/** Single sounds that anybody can ask for with city.tell('sound', {id, at, volume}): loudness, metres at full strength, metres to where it ends. */
const SINGLE = {horn: [.75, 5, 140], car_door_open: [.5, 2, 30], car_door_close: [.6, 2, 40], bus_door_air: [.45, 3, 40], door: [.5, 2, 30], bicycle_bell: [.35, 3, 50], bump: [.8, 3, 60], crash: [.95, 6, 170], glass: [.5, 4, 70], skid: [.4, 4, 90], ship_horn: [.5, 260, 1600], chime_found: [.4, 3, 40], wings: [.5, 2.5, 35], gull: [.45, 9, 170], bird: [.32, 7, 60], ball: [.3, 3, 45]};
const MOST_BEDS = 5, KEY = 'anytown.sound', any = n => Math.floor(Math.random() * n), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sound {
  #volume = .7; #muted = false;
  constructor(city) {
    Object.assign(this, {city, desk: null, sounds: new Map(), beds: new Map(), feet: new WeakMap(), last: {}, wait: 0, slow: 0, bird: 3, gull: 5, echo: .3, off: [], ear: {x: 0, y: 0, z: 0, heading: 0}, cars: new Cars(this)});
    try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept) { this.#volume = clamp(Number(kept.volume) || 0, 0, 1); this.#muted = Boolean(kept.muted); } } catch { /* nothing is remembered here */ }
  }

  get volume() { return this.#volume; }
  set volume(v) { const n = Number(v); if (Number.isFinite(n)) this.#volume = clamp(n, 0, 1); this.heed(); this.awake(true); }
  get muted() { return this.#muted; }
  set muted(v) { this.#muted = Boolean(v); this.heed(); this.awake(true); }

  async init() {
    const {city} = this, listen = (target, name, fn, how) => { target.addEventListener(name, fn, how); this.off.push(() => target.removeEventListener(name, fn, how)); };
    this.places = new Places(city.plan, (x, z) => city.solids.ground(x, z));
    import('../life/life.js').then(async ({Life}) => { const life = new Life(city, this.places); await life.init(); this.life = life; }).catch(error => console.error('city: life', error));
    this.file = fetch(new URL('sounds/sounds.paks', city.files)).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    // Browsers allow sound only after a touch or a key.
    for (const name of ['pointerdown', 'pointerup', 'keydown', 'touchend']) listen(window, name, () => this.awake(), {capture: true, passive: true});
    listen(document, 'visibilitychange', () => this.heed());
    listen(window, 'pagehide', () => this.desk?.context.suspend().catch(() => {}));
    this.off.push(city.on('sound', s => this.single(s)), city.on('took', () => this.tap()), city.on('found', () => this.single({id: 'chime_found'})), city.on('task', t => { if (t?.over?.won) this.single({id: 'chime_found', rate: 1.12}); }));
    city.party?.on?.('say', () => { this.note(740, {gain: .035}); this.note(988, {gain: .03, at: .09, long: .24}); });
    city.party?.on?.('came', one => { if (one?.guest) return; this.note(523, {gain: .025, long: .3}); this.note(784, {gain: .022, at: .12, long: .4}); });
  }

  /** The first touch: opens the way for sound, then reads the files. again: somebody only switched it on or louder, which counts when they have touched the page before. */
  awake(again = false) {
    if (!again) this.touched = true;
    if (this.desk) { if (this.desk.context.state !== 'running') this.heed(); return; }
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context?.prototype.createStereoPanner || this.failed || this.#muted || !this.touched || !this.file) return;
    try { this.desk = new Desk(new Context({latencyHint: 'interactive'}), {hall: this.city.level?.id !== 'low'}); } catch (error) { this.failed = true; console.warn('city: no sound here', error.message); return; }
    this.heed();
    this.file.then(async bytes => {
      if (!bytes) return;
      // Kept at 32000 (phones 24000) values a second: enough for these recordings, and a third less memory.
      let reader; try { reader = new OfflineAudioContext(1, 1, this.city.level?.id === 'low' ? 24000 : 32000); } catch { reader = this.desk.context; }
      this.sounds = addMade(await openSounds(bytes, reader), reader); this.file = null;
    }).catch(error => console.warn('city: sounds', error.message));
  }

  /** Loudness, quiet, and rest while nobody looks. */
  heed() {
    try { localStorage.setItem(KEY, JSON.stringify({volume: this.#volume, muted: this.#muted})); } catch { /* not allowed here */ }
    const {desk} = this; if (!desk) return;
    const {context} = desk, on = !document.hidden && !this.#muted && this.#volume > 0;
    desk.setVolume(on ? this.#volume ** 1.6 * 1.45 : 0);
    clearTimeout(this.rest);
    if (on) context.resume().catch(() => {}); else this.rest = setTimeout(() => context.suspend().catch(() => {}), document.hidden ? 60 : 500);
  }

  /** Starts a sound of the file: options as Voice of desk.js. null while there is none, or too many. */
  play(id, options) { return this.desk?.context.state === 'running' ? this.desk.play(this.sounds.get(id), options) : null; }
  note(frequency, options) { if (this.desk?.context.state === 'running' && !this.#muted) this.desk.note(frequency, options); }
  /** A soft click for buttons. */
  tap() { this.note(620, {gain: .03, long: .05, bend: .72}); }

  /** id of SINGLE; at: [x, y, z], {x, y, z} or nothing for here; volume: 1 as usual. Several of a kind (gull_1, gull_2 ...) take turns. */
  single({id, at = null, volume = 1, rate = 1} = {}) {
    const [gain, near, reach] = SINGLE[id] ?? [], {ear, sounds} = this; if (!gain) return null;
    if (id === 'ball') return this.ball(at, volume);
    let name = id; if (!sounds.has(id)) { let n = 0; while (sounds.has(`${id}_${n + 1}`)) n++; if (!n) return null; let k = any(n); if (k === this.last[id]) k = (k + 1) % n; this.last[id] = k; name = `${id}_${k + 1}`; }
    const p = at ? Array.isArray(at) ? {x: at[0], y: at[1], z: at.at(-1)} : at : {x: ear.x, y: ear.y, z: ear.z}, h = heard(p, ear, {near, reach, wall: at && reach < 200 ? this.behindWall(ear, p) : 0}), loud = gain * h.gain * clamp(Number(volume) || 0, 0, 1.5);
    return loud > .003 ? this.play(name, {gain: loud, pan: h.pan, dull: h.dull, rate, echo: loud * this.echo * .5}) : null;
  }

  /** A football that is kicked or comes down: a dull knock made on the spot, with a little grass. Not more often than one can tell apart. */
  ball(at, volume) {
    const {desk, sounds} = this, [gain, near, reach] = SINGLE.ball, now = desk?.context.currentTime ?? 0, h = heard({x: at[0], y: at[1], z: at[2]}, this.ear, {near, reach}), loud = gain * h.gain * volume;
    if (loud < .008 || now - (this.last.ball ?? -1) < .13) return null;
    this.last.ball = now; this.note(310, {gain: loud, long: .06, bend: .4});
    return sounds.size ? this.play('step_grass_2', {gain: loud, pan: h.pan, dull: 2600, rate: .8}) : null;
  }

  /** 0..1: does a house stand between? */
  behindWall(from, to) { return this.city.solids.ray(from, {x: to.x, y: to.y + .3, z: to.z}) < .97 ? 1 : 0; }

  step({what, hard}, at, own) {
    const {ear} = this, [name, count, loud] = STEPS[this.places.under(at.x, at.y, at.z)], h = heard({x: at.x, y: at.y, z: at.z}, ear, {near: own ? 5 : 2.4, reach: own ? 40 : 16});
    let k = any(count); if (k === this.last[name]) k = (k + 1) % count; this.last[name] = k;
    const both = what === 'land', gain = loud * (what === 'jump' ? .45 : both ? 1.15 : hard) * h.gain * (own ? 1 : .6);
    if (gain < .004) return;
    this.play(`${name}_${k + 1}`, {gain, pan: h.pan * .6 + (what === 'left' ? -.08 : what === 'right' ? .08 : 0), dull: h.dull * (own ? .55 + .45 * hard : .6), rate: (both ? .82 : .94) + Math.random() * .12, echo: gain * this.echo * .45});
  }

  /** Feet of the player, of other players and of whoever walks by. */
  walks() {
    const {city: {people, play}, feet, ear} = this, {me} = people ?? {}, read = mover => { let f = feet.get(mover); if (!f) feet.set(mover, f = new Feet()); return f.read(mover); };
    if (me?.mover && play && play.state !== 'choose' && !this.riding) { const s = read(me.mover); if (s) this.step(s, play.at, true); }
    for (const p of people?.crowd?.people ?? []) {
      if (p.hidden || p.there < .5 || p.level > 2 || Math.abs(p.x - ear.x) > 15 || Math.abs(p.z - ear.z) > 15) continue;
      const s = read(p.mover); if (s) this.step(s, p, false);
    }
  }

  /** The beds and what now and then stands out of them. */
  around(dt) {
    const {city, places, ear, desk, beds} = this, {play, clock, plan, world} = city, at = play?.at ?? ear, t = clock.time, inCar = this.riding ? .5 : 1;
    const gust = wind(t), a = places.around(at.x, at.z);
    const now = places.beds(a, clock.hour, {gust, rain: clamp(Number(world?.weather?.rain) || 0, 0, 1), high: at.y - plan.ground(at.x, at.z)});
    this.echo = a.echo; this.here = {...a, ...now};
    const loudest = Object.keys(BEDS).map(id => ({id, gain: now[id] * BEDS[id] * inCar})).sort((p, q) => q.gain - p.gain);
    loudest.forEach(({id, gain}, i) => {
      let pair = beds.get(id); const on = i < MOST_BEDS && gain > (pair ? .004 : .009);
      if (!on) { if (pair) { pair.forEach(v => v.stop(2.5)); beds.delete(id); } return; }
      if (!pair) { // the same loop twice, from anywhere and never in step: wide, and nobody hears the same bird every ten seconds
        const from = Math.random();
        pair = [-1, 1].map((side, k) => desk.play(this.sounds.get(id), {gain: 0, pan: side * .8, bus: 'beds', from: (from + k * .38) % 1, rate: k ? .93 : 1})).filter(Boolean);
        if (pair.length < 2) { pair.forEach(v => v.stop(.1)); return; }
        beds.set(id, pair);
      }
      // Sea and fountain lie on one side when one is not in the middle of them.
      const from = id === 'sea' ? {x: a.sea[0], z: a.sea[1], wide: clamp(1 - (a.shore - 10) / 90, .3, 1)} : id === 'fountain' ? {x: places.fountain[0], z: places.fountain[1], wide: clamp(1 - (a.fountain - 6) / 30, .2, 1)} : null;
      const side = from ? heard({x: from.x, y: ear.y, z: from.z}, ear).pan * (1 - from.wide * .8) : 0, wide = from ? from.wide * .8 : .8;
      pair.forEach((v, k) => v.set({gain, pan: clamp(side + (k ? wide : -wide), -1, 1), dull: from ? 2500 + 14000 * from.wide : inCar < 1 ? 1800 : 17000}, .7));
    });

    const {bird, gull, life} = this;
    if ((this.bird = bird - dt * now.birds) < 0) {
      this.bird = .7 + Math.random() * 2.6;
      const trees = places.trees.at(at.x + (Math.random() - .5) * 50, at.z + (Math.random() - .5) * 50), tree = trees[any(trees.length)];
      if (tree) this.single({id: 'bird', at: [tree.at[0], at.y + 5, tree.at[1]], volume: .35 + Math.random() * .75, rate: .93 + Math.random() * .16});
    }
    if ((this.gull = gull - dt * now.gulls) < 0) {
      this.gull = 3 + Math.random() * 9;
      const one = life?.gull?.() ?? null; if (one) this.single({id: 'gull', at: one, volume: .5 + Math.random() * .6, rate: .92 + Math.random() * .14});
    }
  }

  update(dt) {
    this.life?.update(dt);
    const {city, desk, ear} = this;
    if (desk?.context.state !== 'running' || !this.sounds.size) return;
    const {position: p, matrixWorld: {elements: m}} = city.camera, {play, traffic} = city;
    ear.x = p.x; ear.y = p.y; ear.z = p.z; ear.heading = Math.atan2(-m[8], -m[10]);
    this.walks(); this.doors();
    if ((this.slow -= dt) <= 0) { this.around(.25 - this.slow); this.slow = .25; }
    if ((this.wait += dt) < .045) return;
    const {mode} = play ?? {}, own = this.riding ? {speed: mode.car?.speed ?? this.pace(play.at, this.wait), gas: mode.car?.gas, slip: mode.car?.slip, turns: mode.car?.turns, soft: mode.car?.soft, hurt: mode.car?.hurt, kind: mode.car?.kind, at: play.at} : null;
    this.cars.update(this.wait, traffic?.moving ?? [], ear, own);
    this.wait = 0;
  }
  /** The door of a car opens before one gets in and out; that it closes is told by modes/drive.js and ride.js. */
  doors() {
    const {state, mode, at} = this.city.play ?? {}, open = state === 'drive' && mode.step === 'walk' ? mode.wait > 0 : (state === 'drive' || state === 'ride') && mode.asked > 0 && Math.abs(mode.car?.speed ?? 0) < 2;
    if (open && !this.open) this.single({id: (mode.vehicle ?? mode.ridden)?.model === 'bus' ? 'bus_door_air' : 'car_door_open', at: {x: at.x, y: at.y + 1, z: at.z}, volume: .8});
    this.open = open;
  }
  /** In a car, and not still on the way to its door. */
  get riding() { const {state, mode} = this.city.play ?? {}; return (state === 'drive' || state === 'ride') && mode?.step !== 'walk'; }
  /** Metres a second of something whose speed nobody tells. */
  pace(at, dt) { const before = this.was; this.was = {x: at.x, z: at.z}; return before && dt ? Math.min(40, Math.hypot(at.x - before.x, at.z - before.z) / dt) : 0; }

  dispose() { this.off.forEach(off => off()); this.life?.dispose(); this.cars.stop(); this.desk?.close(); this.desk?.context.close().catch(() => {}); }
}
