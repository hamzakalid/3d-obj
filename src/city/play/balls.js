// The footballs of the town: one on the pitch, one on the beach, one in the park. Whoever runs into a ball takes it along, "Kick" shoots it where one looks.
// Every touch is told to the others as {i: which ball, t: when, p: where, v: how fast}; the latest touch counts, and everybody works out the rest by themselves (ball.js).
import * as THREE from 'three/webgpu';
import {Ball, R, TICK} from './ball.js';

const KICK = {en: 'Kick', ar: 'اركل'}, FOOTBALL = {en: 'the ball', ar: 'الكرة'}, REACH = 1.35, HARD = [11, 14.5]; // metres a second, standing and running
const SEEN = 110, HOME = 75, SOAKED = 7, LOST = 130, TOLD = 40; // metres; seconds after which a ball that nobody touches lies at home again, sooner when it swims; metres from home; seconds that one's own touch is told
const SWING = .26; // seconds until the foot is at the ball
/** The pitch: half its length to the goal line, half a goal's width and its height (world/sights/pitch.js). */
export const PITCH = {long: 23, goal: 2.6, high: 2.1};
const UP = new THREE.Vector3(0, 1, 0), AXIS = new THREE.Vector3(), Q = new THREE.Quaternion();

/** Where the balls lie: [{id, x, z}]. */
export function homesOf(plan) {
  const pitch = plan.things.find(t => t.kind === 'pitch'), at = (id, dx, dz) => { const p = plan.places.find(p => p.id === id); return p && {id, x: p.at[0] + dx, z: p.at[1] + dz}; };
  return [pitch && {id: 'pitch', x: pitch.at[0], z: pitch.at[1]}, at('beach', 5, 4), at('lake', -6, 5)].filter(Boolean);
}

export class Balls {
  constructor(play) { Object.assign(this, {play, list: null, mine: null, swing: null, meshes: null}); }

  /** Once the town stands: before that they would lie on nothing. */
  begin() {
    const {city, walker} = this.play;
    this.list = homesOf(city.plan).map((home, i) => ({i, home, ball: new Ball(city.solids, walker.water), touched: 0, last: 0, time: city.clock.time, at: new THREE.Vector3(), turn: new THREE.Quaternion(), mesh: null}));
    this.list.forEach(b => this.rest(b));
  }
  rest(b) { const {x, z} = b.home, {solids, plan} = this.play.city; b.ball.put({x, y: solids.floor(x, z, plan.ground(x, z) + 3), z}); b.away = false; b.soaked = 0; }
  /** The ball of a place, or null. */
  of(id) { return this.list?.find(b => b.home.id === id) ?? null; }

  offers({x, y, z}) {
    const {list, swing, play} = this; if (!list || swing || play.state !== 'walk') return [];
    return list.filter(({ball: {at}}) => Math.hypot(at.x - x, at.z - z) < REACH && at.y - y < .9 && at.y - y > -.5).map(b => ({id: `ball-${b.i}`, at: [b.ball.at.x, b.ball.at.z], reach: REACH, first: true, verb: KICK, name: FOOTBALL, act: () => this.kick(b)}));
  }

  /** Where one looks, and higher the more one looks up. Standing, the leg swings first. */
  kick(b) {
    const {play, play: {walker, body, view}} = this, runs = walker.pace > 1, d = Math.atan2(b.ball.at.x - walker.at.x, b.ball.at.z - walker.at.z), off = Math.atan2(Math.sin(view.around - d), Math.cos(view.around - d));
    this.swing = {b, left: runs ? 0 : SWING, way: Math.abs(off) < 2.2 ? view.around : d, fast: HARD[runs ? 1 : 0], loft: Math.min(.6, Math.max(.1, .34 - view.up * .75))};
    if (!runs) body?.mover?.act('kick-front', {once: true});
  }
  shoot({b, way, fast, loft}) {
    const {at} = this.play, {ball} = b; if (Math.hypot(ball.at.x - at.x, ball.at.z - at.z) > REACH + .5) return; // it has rolled away meanwhile
    Object.assign(ball.v, {x: Math.sin(way) * fast, y: fast * loft, z: Math.cos(way) * fast}); ball.still = false;
    this.touch(b); this.hear(b, 1);
  }
  /** Tells the others, and that nobody else has it now. */
  touch(b) { const {at, v} = b.ball, t = this.play.city.clock.time; Object.assign(b, {touched: t, last: t, away: true, mine: true}); this.mine = {i: b.i, t, p: [at.x, at.y, at.z], v: [v.x, v.y, v.z]}; }
  hear({ball: {at}}, volume) { this.play.city.tell('sound', {id: 'ball', at: [at.x, at.y, at.z], volume}); }

  update(dt) {
    const {play, play: {city, city: {clock: {time}}}} = this; if (play.state === 'choose' || city.world && !city.world.ready) return;
    if (!this.list) this.begin();
    if (!this.learned && play.body?.mover && this.list.some(({at}) => Math.hypot(at.x - play.at.x, at.z - play.at.z) < 30)) { this.learned = true; play.body.learn(['kick-front'])?.catch(() => {}); }
    this.listen(time);
    const {swing} = this, on = play.state === 'walk';
    if (swing) { swing.left -= dt; if (on) play.mode.face = swing.left > 0 ? swing.way : null; if (swing.left <= 0) { this.swing = null; if (on) this.shoot(swing); } }
    for (const b of this.list) this.move(b, time, dt);
    this.show();
  }

  /** What other players did to a ball after us. Their clocks may be wrong by a little: party.js knows by how much. */
  listen(time) {
    for (const {state, track} of this.play.city.party?.others?.values() ?? []) {
      const own = state?.b, b = own && this.list[own.i]; if (!b) continue;
      const when = own.t + (track?.offset ?? 0); if (when <= b.last + .02 || time - when > TOLD || when > time + 1) continue; // a touch in the year 5000 would be the last one for ever
      const [x, y, z] = own.p, [vx, vy, vz] = own.v;
      b.ball.put({x, y, z}, {x: vx, y: vy, z: vz}); Object.assign(b, {last: when, touched: when, time: Math.max(when, time - 3), away: true, mine: false});
    }
  }

  move(b, time, dt) {
    const {play, play: {walker, around}} = this, {ball, home} = b, near = Math.hypot(ball.at.x - play.at.x, ball.at.z - play.at.z) < SEEN;
    const people = near && !ball.still ? around.filter(p => p.r) : [];
    if (time - b.time > 4) b.time = time - 4; // the window was away for a while
    for (; b.time < time; b.time += TICK) {
      const u = ball.at.x - home.x, low = ball.at.y;
      ball.tick(people);
      if (b.home.id === 'pitch') this.goal(b, u, low);
      if (ball.bounced > 1.5 && near && time - b.time < .2) this.hear(b, Math.min(.7, ball.bounced / 9));
      if (ball.wet) b.soaked += TICK;
    }
    if (near && play.state === 'walk' && this.swing?.b !== b && ball.dribble(walker)) { if (time - b.last > .09 || !b.mine) this.touch(b); else b.touched = time; if (walker.pace > 2 && time - (b.heard ?? 0) > .25) { b.heard = time; this.hear(b, .35); } }
    if (b.away && !this.play.tasks.now?.keeps?.(b) && (time - b.touched > HOME || b.soaked > SOAKED || Math.hypot(ball.at.x - home.x, ball.at.z - home.z) > LOST) || b.scored && (b.scored -= dt) <= 0) { b.scored = 0; this.rest(b); if (b.mine) this.touch(b); b.away = false; }
    // It turns as far as it rolls.
    const dx = ball.at.x - b.at.x, dz = ball.at.z - b.at.z, far = Math.hypot(dx, dz); if (far > 1e-5 && far < 3) b.turn.premultiply(Q.setFromAxisAngle(AXIS.set(dz / far, 0, -dx / far), far / R));
    b.at.set(ball.at.x, ball.at.y, ball.at.z);
  }
  /** Over the line between the posts: whoever touched it last has scored, and it lies in the middle again after a moment. */
  goal(b, u, low) {
    const {ball: {at}, home} = b, now = at.x - home.x; if (b.scored || Math.abs(u) >= PITCH.long || Math.abs(now) < PITCH.long || Math.abs(at.z - home.z) > PITCH.goal || low - this.play.city.solids.floor(home.x, home.z, low + 9) > PITCH.high) return;
    b.scored = 2.4;
    this.play.city.tell('goal', {mine: Boolean(b.mine)});
    if (b.mine) this.play.gesture('cheer');
  }

  show() {
    const {play: {city, at}, list} = this; if (!city.scene || !city.world) return;
    for (const b of list) {
      const near = Math.hypot(b.at.x - at.x, b.at.z - at.z) < SEEN;
      if (near && !b.mesh) { this.look ??= football(); b.mesh = new THREE.Mesh(this.look.geometry, this.look.material); Object.assign(b.mesh, {name: 'ball', castShadow: true, receiveShadow: true}); city.scene.add(b.mesh); }
      if (!b.mesh) continue;
      b.mesh.visible = near; b.mesh.position.copy(b.at).addScaledVector(UP, R); b.mesh.quaternion.copy(b.turn);
    }
  }
  /** For play.report(): our latest touch, while it still matters. */
  tell() { const {mine} = this; return mine && this.play.city.clock.time - mine.t < TOLD ? {b: mine} : null; }
  dispose() { for (const b of this.list ?? []) b.mesh?.removeFromParent(); this.look?.geometry.dispose(); this.look?.material.map.dispose(); this.look?.material.dispose(); }
}

/** Black five-cornered and white six-cornered patches with seams: each point belongs to the face of a truncated icosahedron that lies over it. */
function football() {
  const g = (1 + Math.sqrt(5)) / 2, all = (list) => list.map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }), round = (a, b) => [-1, 1].flatMap(s => [-1, 1].flatMap(t => [[0, s * a, t * b], [s * a, t * b, 0], [t * b, 0, s * a]]));
  const five = all(round(1, g)), six = all([...round(1 / g, g), ...[-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x, y, z])))]), W = 512, H = 256, data = new Uint8Array(W * H * 4), FAR5 = 2.327, FAR6 = 2.267; // how far the faces lie from the middle, for edges of length 1
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lat = (j + .5) / H * Math.PI, lon = (i + .5) / W * 2 * Math.PI, n = [-Math.cos(lon) * Math.sin(lat), Math.cos(lat), Math.sin(lon) * Math.sin(lat)]; let first = 0, next = 0, black = false;
    const see = (list, far, dark) => { for (const f of list) { const d = (n[0] * f[0] + n[1] * f[1] + n[2] * f[2]) / far; if (d > first) { next = first; first = d; black = dark; } else if (d > next) next = d; } };
    see(five, FAR5, true); see(six, FAR6, false);
    const seam = Math.min(1, (first - next) / .0065), v = black ? 26 : 238 * (.72 + .28 * seam), k = ((H - 1 - j) * W + i) * 4; data.set([v, v, v * (black ? 1.06 : .985), 255], k);
  }
  const map = new THREE.DataTexture(data, W, H); Object.assign(map, {colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 4, needsUpdate: true});
  return {geometry: new THREE.SphereGeometry(R, 28, 18), material: new THREE.MeshStandardMaterial({map, roughness: .42})};
}
