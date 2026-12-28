// Coffee round: three cups from a kiosk to people who wait on benches near by, before they get cold.
import * as THREE from 'three/webgpu';
import {SHAPES} from '../../../engine/prop-shapes.js';
import {AT} from '../../people/bones.js';
import {TEXELS} from '../../people/light.js';
import {Mover} from '../../people/mover.js';
import {keepBetween} from '../gestures.js';

const OF = 3, NEAR = 28, FAR = 150, APART = 22; // people, metres of their benches from the kiosk and from each other
const PACE = 1.9, SPARE = 26; // metres a second and seconds that the coffee stays warm for
const CARRY = [2.2, 2.5]; // seconds of the drinking movement in which the cup is before the chest
const GIVE = {en: 'Give the coffee', ar: 'قدّم القهوة'};
const DONE = [{en: 'Thank you!', ar: 'شكرًا جزيلًا!'}, {en: 'Just what I needed!', ar: 'هذا ما أحتاجه!'}, {en: 'Still hot! Thank you.', ar: 'ما زالت ساخنة! شكرًا.'}], HERE = {en: 'Over here!', ar: 'هنا!'}; // what they say
const THANKS = [{en: 'Thank you! Two more are waiting.', ar: 'شكرا! اثنان ما زالا ينتظران.'}, {en: 'Just what I needed! One more.', ar: 'هذا ما أحتاجه! بقي واحد.'}];
/** Where a cup lies in the right hand of a light person, from the wrist: measured on the player's own hand. */
const HELD = {p: new THREE.Vector3(-.029, -.094, .04), q: new THREE.Quaternion(.5302, -.3384, -.1334, .7659)};
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);

export class Coffee {
  static id = 'coffee';
  static title = {en: 'Coffee round', ar: 'جولة القهوة'};
  static about = {en: 'Bring three coffees from the kiosk to the benches while they are hot.', ar: 'أوصل ثلاث قهوات من الكشك إلى المقاعد وهي ساخنة.'};
  static none = {en: 'Nobody waits for coffee just now. Try again in a moment.', ar: 'لا أحد ينتظر القهوة الآن. حاول بعد قليل.'};
  static starts(plan) { return plan.things.filter(t => t.kind === 'kiosk').map(({at: [x, z], turn}) => [x + Math.sin(turn) * 2.5, z + Math.cos(turn) * 2.5]); }

  constructor(tasks, from) {
    const {play} = tasks, {city} = play;
    Object.assign(this, {tasks, from, of: OF, done: 0, over: null, time: 0, guests: [], thanks: 0, step: {en: '', ar: ''}});
    const seats = this.choose(city), {people} = city;
    this.ready = seats.length === OF && Boolean(people?.crowd && people.figures) && play.state === 'walk';
    if (!this.ready) return;
    let way = 0, last = from; for (const s of seats) { way += Math.hypot(s.at[0] - last[0], s.at[2] - last[1]); last = [s.at[0], s.at[2]]; }
    this.long = this.left = Math.round(way / PACE + SPARE);
    this.guests = seats.map((seat, i) => this.sit(seat, i));
    if (this.guests.some(g => !g.person)) { this.clear(); this.ready = false; return; } // no room for them now
    this.next();
  }

  /** Any three free benches that lie apart, in a sensible order. */
  choose({seats, solids}) {
    const [x, z] = this.from, open = [...seats.all.values()].filter(s => s.kind === 'bench' && !s.by && /-1$/.test(s.id)).map(s => ({s, far: Math.hypot(s.at[0] - x, s.at[2] - z)})).filter(({s, far}) => far > NEAR && far < FAR && solids.ray({x: s.at[0], y: s.at[1] + .6, z: s.at[2]}, {x: s.at[0] + Math.sin(s.heading) * 2.2, y: s.at[1] + .6, z: s.at[2] + Math.cos(s.heading) * 2.2}) === 1);
    const out = [];
    for (let tries = 0; tries < 400 && out.length < OF && open.length; tries++) { const {s} = open[Math.floor(Math.random() * open.length)]; if (out.every(o => Math.hypot(o.at[0] - s.at[0], o.at[2] - s.at[2]) > APART)) out.push(s); }
    for (let i = 0, last = [x, z]; i < out.length; i++) { const rest = out.splice(i).sort((a, b) => Math.hypot(a.at[0] - last[0], a.at[2] - last[1]) - Math.hypot(b.at[0] - last[0], b.at[2] - last[1])); out.push(...rest); last = [out[i].at[0], out[i].at[2]]; }
    return out;
  }

  sit(seat, i) {
    const {people, solids} = this.tasks.play.city, {figures, crowd, repertoire} = people, number = (Math.floor(Math.random() * 9) + i * 9) % figures.length, f = figures[number], pick = list => list && list[Math.floor(Math.random() * list.length)];
    const mover = new Mover(repertoire.need, {sex: f.sex, hip: f.hip, walk: f.walk}), person = crowd.spawn(number, mover, {tints: {top: pick(f.tints.top), bottom: pick(f.tints.bottom)}}), [x, y, z] = seat.at, h = seat.heading;
    seat.by = 'guest';
    if (person) { const ground = solids.floor(x + Math.sin(h) * .5, z + Math.cos(h) * .5, y - .1); Object.assign(person, {x, y: ground, z, heading: h, bench: y - ground}); mover.sit('sit', {atOnce: true}); }
    return {seat, person, cup: null, had: false, time: 0, mark: {at: [x + Math.sin(h) * .75, z + Math.cos(h) * .75], r: .8, strength: 1}};
  }

  next() {
    const {guests, done} = this, guest = this.guest = guests[done]; this.at = guest.mark.at;
    if (!done) this.step = {en: 'Bring the coffee to the bench', ar: 'أوصل القهوة إلى المقعد'};
    this.carrying = true;
  }
  get marks() { return this.guest ? [this.guest.mark] : []; }

  offers() {
    const {guest} = this, {at} = guest.mark;
    return [{id: `coffee-${this.done}`, at, reach: 1.7, first: true, verb: GIVE, name: {en: '', ar: ''}, act: () => this.give(guest)}];
  }

  give(guest) {
    const {tasks, tasks: {play}} = this;
    guest.had = true; guest.time = 0; play.regard(guest.person, 2.4); play.company?.speak(guest.person, DONE[this.done]);
    this.done++;
    if (this.done === OF) { this.drop(); tasks.finish(true, this.time, {en: 'All three are happy. Thank you!', ar: 'الثلاثة سعداء. شكرا لك!'}); return; }
    this.step = THANKS[this.done - 1];
    this.next(); this.carrying = false; // until one walks on: nobody sees where the next cup comes from
    this.last = guest;
    this.drop();
  }

  update(dt) {
    this.time += dt; this.left = Math.max(0, this.long - this.time);
    if (!this.carrying && Math.hypot(this.tasks.play.at.x - this.last.person.x, this.tasks.play.at.z - this.last.person.z) > 3) this.carrying = true;
    if (this.carrying) this.carry(dt);
    this.wait(dt);
    if (!this.left) { this.drop(); this.tasks.finish(false, this.time, {en: 'The coffee is cold now. The kiosk makes new ones.', ar: 'بردت القهوة. في الكشك قهوة جديدة.'}); }
  }
  after(dt) { this.wait(dt); }

  /** The cup in the player's right hand, held before the chest. */
  carry(dt) {
    const {play} = this.tasks, {body} = play, mover = body?.mover; if (!mover || play.doing || !['walk', 'sit'].includes(play.state)) { if (play.state !== 'photo') this.drop(); this.held = null; return; }
    if (!mover.over.includes(this.held)) this.held = mover.gesture('drink') ? Object.assign(mover.over.at(-1), {time: CARRY[0] - .5, once: false}) : void body.learn([mover.name('drink')]);
    if (this.held) keepBetween(this.held, CARRY, (this.sway = (this.sway ?? 0) + dt * 1.1));
  }
  drop() { const {body} = this.tasks.play; if (this.held && body?.mover.over.includes(this.held)) body.mover.quiet(); this.held = null; }

  /** The people on the benches: they look at who comes, wave from afar, and drink when they have their cup. */
  wait(dt) {
    const {play: {at}} = this.tasks;
    for (const g of this.guests) {
      const {person} = g; if (!person) continue;
      const d = Math.atan2(at.x - person.x, at.z - person.z) - person.heading, to = Math.atan2(Math.sin(d), Math.cos(d)), far = Math.hypot(at.x - person.x, at.z - person.z);
      person.look += ((far < 14 && Math.abs(to) < 1.9 && !(g.had && g.time > 2.5) ? Math.max(-1.1, Math.min(1.1, to)) : 0) - person.look) * (1 - Math.exp(-4 * dt));
      person.mover.go(0, 0);
      if (!g.had) { if (g === this.guest && far < 16 && !g.waved && Math.abs(to) < 1.4 && (g.waved = person.mover.gesture('wave'))) this.tasks.play.company?.speak(person, HERE); continue; }
      g.time += dt;
      if (g.time > .5 && !person.mover.over.some(o => o.id === 'drink') && person.mover.gesture('drink')) g.cup ??= this.cup();
      if (g.cup) this.hold(g);
    }
  }
  cup() { const cup = SHAPES.cup(); cup.matrixAutoUpdate = false; cup.traverse(o => { o.castShadow = true; }); this.tasks.play.city.scene.add(cup); return cup; }
  /** The bones of light people stand in the picture that the crowd draws from. */
  hold({cup, person}) {
    const {data} = this.tasks.play.city.people.crowd, {rest} = person.figure, o = person.row * TEXELS * 4 + AT.right_hand * 12, r = AT.right_hand * 3;
    cup.visible = person.seen && person.level <= 1;
    M.set(data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7], data[o + 8], data[o + 9], data[o + 10], data[o + 11], 0, 0, 0, 1);
    cup.matrix.copy(M).multiply(T.makeTranslation(rest[r], rest[r + 1], rest[r + 2])).multiply(T.compose(HELD.p, HELD.q, ONE));
    cup.matrixWorldNeedsUpdate = true;
  }

  end() { this.drop(); this.guest = null; if (this.ready) this.tasks.lingering.add(this); else this.clear(); }
  /** After the task they sit on with their cups until nobody is near. */
  linger(dt) { const {play: {at}} = this.tasks; this.wait(dt); if (this.guests.every(({person}) => Math.hypot(person.x - at.x, person.z - at.z) > 45)) this.clear(); }
  clear() {
    for (const {seat, person, cup} of this.guests) { if (seat.by === 'guest') seat.by = null; if (person) this.tasks.play.city.people.crowd.leave(person); if (cup) { cup.removeFromParent(); cup.traverse(o => o.geometry?.dispose()); } }
    this.guests = []; this.tasks.lingering.delete(this);
  }
}
