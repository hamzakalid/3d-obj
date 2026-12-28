// Where the camera stands: behind whoever is played, nearer when something is between, or where their eyes are. It never jumps.
import {Crowns, entry} from './crowns.js';

const mix = (a, b, t) => a + (b - a) * t, soft = (k, dt) => 1 - Math.exp(-k * dt), turnBetween = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const KINDS = ['near', 'far', 'eyes'], AWAY = {near: 1, far: 1.8, eyes: 1}, EYES = 68; // degrees one sees with one's own eyes
const WHISKERS = [[.2, .7], [-.2, .7], [.45, .35], [-.45, .35]]; // directions beside the camera that already count a little: it comes nearer before a corner is in the way
const BODY = [[.55, .55], [1.5, .7]], CAR = [[.8, 1.5]]; // round things that stand for them: height and radius
const THICK = .17, UNSEEN = 5; // half as wide as what the camera shows right before it; the layer of things that only throw a shadow
const LEAST = .06, WALL = .9, POLE = .36, HIDDEN = .5; // metres: how near it comes with the back to a wall, and across: walls stop the camera at once, trunks when they hide somebody for that many seconds, poles never
const across = s => Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]), walls = s => across(s) >= WALL, trunks = s => across(s) < WALL && across(s) >= POLE, thin = s => across(s) < WALL;

export class View {
  /** around: the direction one looks in (a heading), up: how far from above. */
  constructor(city) {
    Object.assign(this, {city, crowns: new Crowns(city.plan), kind: 'near', around: 0, up: .16, near: 1, now: 3.6, idle: 0, side: 0, hidden: 0, veiled: false, faded: new Set(), eye: {x: 0, y: 1.6, z: 0}, at: {x: 0, y: 1.6, z: 5}, settled: false, passing: false, last: null, off: null});
    this.frame = {far: 3.4, high: 1.55, side: .38, fov: 55, low: -.55, top: 1.15, swing: 0};
  }

  /** near, far, eyes, and round again. */
  cycle() { this.show(KINDS[(KINDS.indexOf(this.kind) + 1) % KINDS.length]); }
  show(kind) { if (kind === this.kind) return; this.kind = kind; this.near = AWAY[kind]; this.city.tell('view', kind); }

  /** Turned by hand. */
  look([dx, dy], zoom = 0) {
    const eyes = this.kind === 'eyes', {low, top} = this.frame;
    this.around -= dx; this.up = Math.min(eyes ? 1.3 : top, Math.max(eyes ? -1.2 : low, this.up + dy)); if (dx || dy) this.idle = 0;
    if (!zoom) return;
    if (eyes) { if (zoom > 0) { this.show('near'); this.near = .5; } return; }
    this.near = Math.min(2.2, this.near * (1 + zoom * .12));
    if (this.near < .42) this.show('eyes');
  }

  /**
   * at: {x, y, z} feet or middle of what is followed; heading: where it goes, `swing` how fast the camera comes round behind it by itself.
   * frame: {far, high, side, fov}: what this way of moving about wants to see; eyes: {x, y, z} where the own eyes are, if one can look out of them.
   */
  follow(place, heading, frame, dt) {
    const at = this.glide(place, dt);
    const {eye, city: {solids, plan, camera}} = this, first = !this.settled, f = this.frame, k = first ? 1 : soft(3.5, dt);
    const narrow = Math.max(0, 1 - camera.aspect), want = {low: -.55, top: 1.15, swing: 0, ...frame, far: frame.far * (1 + narrow * .7), side: frame.side * Math.max(0, 1 - narrow * 1.6)}; // a phone held upright: farther off, and in the middle
    for (const name of ['far', 'high', 'side', 'fov', 'swing', 'low', 'top']) f[name] = mix(f[name], want[name], k);
    this.idle += dt;
    if (f.swing > .01 && this.idle > 1.2) this.around = turnBetween(this.around, heading, soft(f.swing * Math.min(1, (this.idle - 1.2) * 1.5), dt));
    this.y = first ? at.y : mix(this.y, at.y, soft(12, dt)); // does not hop on kerbs
    if (Math.abs(this.y - at.y) > 2.5) this.y = at.y;
    if (this.kind === 'eyes' && frame.eyes) return this.inside(frame.eyes);

    const c = Math.cos(this.around), s = Math.sin(this.around), chest = {x: at.x, y: this.y + .9, z: at.z}, lid = f.high > 1 ? solids.ray(chest, {...chest, y: this.y + f.high + .25}) : 1, over = {x: at.x, y: lid < 1 ? this.y + .65 + (f.high - .65) * lid : this.y + f.high, z: at.z};
    // Over the shoulder, unless a wall is there.
    const beside = {x: at.x - c * f.side, y: over.y, z: at.z + s * f.side}, room = f.side > .02 ? Math.max(0, Math.min(1, solids.ray(over, {x: at.x - c * (f.side + .25), y: over.y, z: at.z + s * (f.side + .25)}, 0, walls) * (f.side + .25) / f.side - .25 / f.side)) : 0;
    this.side = first || room < this.side ? mix(this.side, room, first ? 1 : soft(12, dt)) : mix(this.side, room, soft(2.5, dt));
    eye.x = mix(over.x, beside.x, Math.min(this.side, room)); eye.y = over.y; eye.z = mix(over.z, beside.z, Math.min(this.side, room));

    const far = f.far * this.near, sea = Math.max(plan.sea, plan.land.toLake(at.x, at.z) > -9 ? plan.land.lakeLevel : -Infinity) + .3, sinks = Math.sin(this.up) < 0 ? Math.max(0, (eye.y - sea) / (-Math.sin(this.up) * far)) : 1;
    const wall = Math.min(1, sinks, this.ray(far, 0, 0), this.ray(far, 0, THICK), this.ray(far, 0, -THICK)) * far, hard = Math.max(LEAST, wall - .12);
    let goal = hard; // nearer already for corners beside the way, and for leaves and people in it
    for (const [a, w] of WHISKERS) goal = Math.min(goal, mix(far, this.ray(far, a, 0) * far, w));
    goal = this.posts(Math.max(LEAST, Math.min(goal, this.crowds(far) * far - .15, this.crowns.ray(eye, this.to(far, 0, 0)) * far - .25)), far, dt, .3);
    this.now = first ? goal : this.posts(Math.min(hard, mix(this.now, goal, soft(goal < this.now ? 9 : 2.2, dt))), far, 0, .14);
    Object.assign(this.at, this.to(this.now, 0, 0));
    this.settled = true;
    this.set(this.at, eye, f.fov);
    this.veil(this.now < .5); // the camera would be inside
    return this.now;
  }
  /** Another way of moving follows another point (the car, then the person beside it): the camera goes over to that instead of jumping there. */
  glide({x, y, z}, dt) {
    const {last} = this, off = this.passing && this.settled && last ? {x: last.x - x, z: last.z - z} : this.settled ? this.off : null, k = Math.exp(-4.5 * dt);
    this.passing = false; this.off = off && Math.hypot(off.x, off.z) < 4 && Math.hypot(off.x, off.z) > .01 ? {x: off.x * k, z: off.z * k} : null;
    return this.last = {x: x + (this.off?.x ?? 0), y, z: z + (this.off?.z ?? 0)};
  }
  /** A point behind the eye: so many metres away, turned by `a`, `off` metres to the side. */
  to(far, a, off) {
    const {eye, up, around} = this, h = around + a, flat = Math.cos(up) * far;
    return {x: eye.x - Math.sin(h) * flat - Math.cos(h) * off, y: eye.y + Math.sin(up) * far, z: eye.z - Math.cos(h) * flat + Math.sin(h) * off};
  }
  ray(far, a, off, what = walls) { return this.city.solids.ray(this.eye, this.to(far, a, off), .1, what); }
  /** Lamp posts and trunks pass by without pulling the camera along: it only never stands in one, and comes before a trunk that hides the person for long. */
  posts(goal, far, dt, room) {
    const trunk = this.ray(far, 0, 0, trunks) * far, {x, y, z} = this.to(goal, 0, 0); let post = null;
    this.hidden = trunk < goal ? Math.min(HIDDEN * 1.5, this.hidden + dt) : Math.max(0, this.hidden - dt);
    if (this.hidden > HIDDEN) goal = Math.min(goal, Math.max(LEAST, trunk - room));
    this.city.solids.near(x - room, z - room, x + room, z + room, s => { if (thin(s) && y > s.from && y < s.to) post = s; });
    return post ? Math.min(goal, Math.max(LEAST, this.ray(far, 0, 0, s => s === post) * far - room)) : goal;
  }
  /** How far one sees before a car or somebody who stands still is in the picture. Passers-by do not push the camera about: they fade, see clear() and veil() in people/people.js. */
  crowds(far) {
    const {eye, city: {play}} = this, to = this.to(far, 0, 0), dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, l = dx * dx + dy * dy + dz * dz; let first = 1;
    for (const b of play?.around ?? []) for (const [y, r] of b.r ? b.still && !b.person?.passer ? BODY : [] : CAR) first = Math.min(first, entry(eye.x - b.x, eye.y - (b.y ?? this.y) - y, eye.z - b.z, dx, dy, dz, l, r));
    return first;
  }
  /** Nobody is cut open by the edge of the picture: people right before the camera become see-through. */
  clear() {
    const {city: {play, camera: {position: p}}, faded} = this;
    for (const person of faded) { person.there = 1; faded.delete(person); }
    for (const {person} of play?.around ?? []) {
      if (!person) continue;
      const share = Math.min(1, Math.max(0, (Math.hypot(person.x - p.x, person.z - p.z, Math.max(0, p.y - person.y - 1.7)) - .75) / .5));
      if (share < 1) { person.there = Math.min(person.there ?? 1, share); faded.add(person); }
    }
  }

  /** With one's own eyes: the person throws a shadow and is not seen. */
  inside(eyes) {
    const {eye, up, around} = this, flat = Math.cos(up);
    Object.assign(eye, eyes);
    Object.assign(this, {settled: true, now: .2});
    this.set(eyes, {x: eyes.x + Math.sin(around) * flat, y: eyes.y - Math.sin(up), z: eyes.z + Math.cos(around) * flat}, EYES);
    this.veil(true);
    return 0;
  }
  /** Takes the player's person out of the picture but leaves the shadow. */
  veil(on) {
    const {play, world} = this.city, holder = play?.body?.holder; if (!holder || !on && !this.veiled) return;
    this.veiled = on;
    for (const {shadow} of world?.shadows?.rings ?? []) shadow.camera.layers.enable(UNSEEN);
    holder.traverse(o => { if (o.isMesh) o.layers.set(on ? UNSEEN : 0); });
  }

  /** A fixed place, reached in a soft movement when `ease` is given. */
  set(at, to, fov, ease = 1) {
    const {camera} = this.city, p = camera.position;
    p.set(mix(p.x, at.x, ease), mix(p.y, at.y, ease), mix(p.z, at.z, ease));
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    this.aim = ease === 1 || !this.aim ? {...to} : {x: mix(this.aim.x, to.x, ease), y: mix(this.aim.y, to.y, ease), z: mix(this.aim.z, to.z, ease)};
    camera.lookAt(this.aim.x, this.aim.y, this.aim.z);
    camera.updateMatrixWorld();
  }
  /** After a jump to another place: no gliding across the town. */
  cut() { this.settled = false; this.aim = null; }
}
