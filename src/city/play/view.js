// Where the camera stands: behind whoever is played, nearer when something is between, or where their eyes are. It never jumps, and moves in the same way at any number of pictures a second.
import {Crowns, entry} from './crowns.js';
import {Spring, Turn} from './springs.js';
import {span, sweep, touches} from './sweep.js';

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = d => Math.atan2(Math.sin(d), Math.cos(d));
const KINDS = ['near', 'far', 'eyes'], AWAY = {near: 1, far: 1.8, eyes: 1}, EYES = 68; // degrees one sees with one's own eyes
const WHISKERS = [[.2, 0, .7], [-.2, 0, .7], [.45, 0, .35], [-.45, 0, .35], [0, .2, .6], [0, -.2, .45]]; // directions beside, above and below the camera that already count a little: it comes nearer before a corner is in the way
const SOON = .16; // seconds: where the hand will have turned the camera by then counts, too
const BODY = [[.55, .55], [1.5, .7]], CAR = [[.8, 1.5]]; // round things that stand for them: height and radius
const THICK = .19, THIN = .125, UNSEEN = 5; // the camera is a ball of that radius, and at the very least of that one, as wide as what it shows right before it; the layer of things that only throw a shadow
const LEAST = .06, WALL = .9, POLE = .36, HIDDEN = .5; // metres: how near it comes with the back to a wall, and across: walls stop the camera at once, trunks when they hide somebody for that many seconds, poles never
const IN = 16, OUT = 3.2, HOLD = .22; // how quickly it comes nearer and goes back, and for how many seconds the way has to be free before that
const ROPE = .04, TRAIL = 18, LEAD = .2, FALL = 1.2; // metres somebody moves before the camera does; how closely it follows; seconds it sees ahead of whoever walks across the picture; metres it may be above whoever falls
const AIM = {far: .52, side: .2, high: .06, fov: 10}, FRAMED = ['far', 'high', 'side', 'fov', 'swing', 'low', 'top'];
const across = s => Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]), area = s => { const {p} = s; let sum = 0; if (p) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) sum += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(sum) / 2; };
const BOARD = .3, sizes = new WeakMap(), board = s => { let is = sizes.get(s); if (is === undefined) sizes.set(s, is = Boolean(s.p) && across(s) < 3 && area(s) < BOARD); return is; }; // square metres: notice boards and the backs of benches are passed like trunks
const thin = s => across(s) < WALL || board(s), walls = s => !thin(s), trunks = s => thin(s) && across(s) >= POLE;

export class View {
  /** around: the direction one looks in (a heading), up: how far from above. */
  constructor(city) {
    Object.assign(this, {city, crowns: new Crowns(city.plan), kind: 'near', around: 0, up: .16, near: 1, now: 3.6, idle: 0, side: 0, hidden: 0, veiled: false, faded: new Set(), eye: {x: 0, y: 1.6, z: 0}, at: {x: 0, y: 1.6, z: 5}, settled: false, passing: false, last: null, time: 0, free: 0, rate: 0, shaken: 0, right: 1, aiming: false});
    this.frame = {far: 3.4, high: 1.55, side: .38, fov: 55, low: -.55, top: 1.15, swing: 0};
    this.springs = {...Object.fromEntries(FRAMED.map(n => [n, new Spring(6, this.frame[n])])), near: new Spring(11, 1), x: new Spring(TRAIL), y: new Spring(10), z: new Spring(TRAIL), lag: new Spring(5), offX: new Spring(5.5), offZ: new Spring(5.5), aheadX: new Spring(4), aheadZ: new Spring(4), tall: new Spring(10, 1.55), room: new Spring(12, 1), pull: new Spring(IN), hand: new Spring(7, 1), aim: new Spring(9), dip: new Spring(13), turn: new Turn(20)};
    this.rope = {x: 0, z: 0};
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

  /** Less movement on the screen, as somebody has asked for in the settings. */
  get calm() { return Boolean(this.city.settings?.calm); }
  /** The picture trembles: .2 for a blow, .5 for a bump, 1 for a crash. It fades by itself. */
  shake(strength) { this.shaken = Math.min(1, Math.max(this.shaken, strength * (this.calm ? .2 : 1))); }
  /** Closer, over the shoulder, for aiming and fighting. */
  shoulder(on) { this.aiming = Boolean(on); }
  /** Over the other shoulder. */
  swap() { this.right = -this.right; }
  /** Somebody has come down with so many metres a second. */
  land(fell) { if (!this.calm) this.springs.dip.speed -= Math.min(4, Math.max(0, fell - 2.5) * .55); }

  /**
   * at: {x, y, z} feet or middle of what is followed; heading: where it goes, `swing` how fast the camera comes round behind it by itself, `wait` seconds after it was turned by hand, at most `most` radians a second.
   * frame: {far, high, side, fov}: what this way of moving about wants to see; eyes: {x, y, z} where the own eyes are, if one can look out of them.
   * For whoever is on foot also: lag (0..1: the camera follows softly instead of being fixed to them), speed ({x, z} metres a second: it looks ahead), air (off the ground), stride ({phase, much} of the steps).
   */
  follow(place, heading, frame, dt) {
    const {eye, springs: s, city: {solids, plan, camera}} = this, first = !this.settled, f = this.frame, go = (name, goal, quick) => (first ? s[name].set(goal) : s[name].to(goal, dt, quick));
    const at = this.glide(place, dt), aim = go('aim', this.aiming ? 1 : 0), hand = go('hand', this.right);
    const narrow = Math.max(0, 1 - camera.aspect), want = {low: -.55, top: 1.15, swing: 0, ...frame, far: frame.far * (1 + narrow * .7), side: frame.side * Math.max(0, 1 - narrow * 1.6)}; // a phone held upright: farther off, and in the middle
    for (const name of FRAMED) f[name] = go(name, want[name]);
    this.time += dt; this.behind(heading, frame, dt, first);
    this.rate = first || !dt ? 0 : mix(this.rate, wrap(this.around - this.seen) / dt, 1 - Math.exp(-18 * dt)); this.seen = this.around;
    if (first || Math.abs(this.y - at.y) > 2.5) s.y.set(at.y); else s.y.to(at.y, dt, frame.air ? 5.5 : 10); // does not hop on kerbs, and goes only half of the way up with whoever jumps
    if (Math.abs(s.y.value - at.y) > FALL) { s.y.value = at.y + Math.sign(s.y.value - at.y) * FALL; s.y.speed = 0; }
    this.y = s.y.value; const dip = first ? s.dip.set(0) : s.dip.to(0, dt);
    if (this.kind === 'eyes' && frame.eyes) return this.inside({...frame.eyes, y: frame.eyes.y + dip * .5}, frame);

    const c = Math.cos(this.around), n = Math.sin(this.around), mid = this.trail(at, frame, dt, first), chest = {x: at.x, y: this.y + .9, z: at.z}, high = f.high + AIM.high * aim, lid = high > 1 ? solids.ray(chest, {...chest, y: this.y + high + .25}) : 1;
    const under = lid < 1 ? .65 + (high - .65) * lid : high, over = {x: at.x, y: this.y + Math.min(under + .12, go('tall', under)), z: at.z};
    // Over the shoulder, softly behind them and a little ahead of where they go, unless a wall is there.
    const aside = (f.side + AIM.side * aim * (f.side > .02 ? 1 : 0)) * hand, beside = {x: mid.x - c * aside, y: over.y, z: mid.z + n * aside}, out = Math.hypot(beside.x - over.x, beside.z - over.z) > .02, room = out ? sweep(solids, over, beside, THICK + .05, walls) : 1;
    this.side = Math.min(room < 1 ? sweep(solids, over, beside, THIN, walls) : 1, go('room', room, room < s.room.value ? 14 : 4));
    const far = f.far * go('near', this.near) * mix(1, AIM.far, aim), sea = Math.max(plan.sea, plan.land.toLake(at.x, at.z) > -9 ? plan.land.lakeLevel : -Infinity) + .3, sinks = Math.sin(this.up) < 0 ? Math.max(0, (over.y - sea) / (-Math.sin(this.up) * far)) : 1;
    // A board right beside the shoulder would push the camera into the head: then it rather looks straight over them.
    let to, free; const full = this.side; eye.y = over.y;
    for (const share of [1, .5, 0]) {
      const m = full * share; eye.x = mix(over.x, beside.x, m); eye.z = mix(over.z, beside.z, m); to = this.to(far, 0, 0); free = sweep(solids, eye, to, THICK, walls); if (free * far < .4) free = Math.max(free, sweep(solids, eye, to, THIN, walls));
      if (free * far > .9 || !out) { if (share < 1) { this.side = s.room.value = m; s.room.speed = 0; } break; }
      if (!share) { eye.x = mix(over.x, beside.x, full); eye.z = mix(over.z, beside.z, full); to = this.to(far, 0, 0); free = sweep(solids, eye, to, THIN, walls); }
    }
    const hard = Math.max(LEAST, Math.min(1, sinks, free) * far), soon = clamp(this.rate * SOON, -.9, .9);
    let goal = hard; // nearer already for corners beside the way, and for leaves and people in it
    for (const [a, b, w] of WHISKERS) goal = Math.min(goal, mix(far, this.ray(far, a, 0, walls, b) * far, w));
    if (Math.abs(soon) > .05) goal = Math.min(goal, this.ray(far, soon, 0) * far);
    goal = this.posts(Math.max(LEAST, Math.min(goal, this.crowds(far) * far - .15, this.crowns.ray(eye, to) * far - .25)), far, dt, .3);
    this.now = this.beside(clamp(far - this.pull(far - goal, dt, first), LEAST, hard), far, hard);
    if (this.now < far - s.pull.value - 1e-6) { s.pull.value = far - this.now; s.pull.speed = Math.max(0, s.pull.speed); }
    Object.assign(this.at, this.to(this.now, 0, 0));
    this.settled = true;
    this.draw(this.at, eye, f.fov - AIM.fov * aim, frame, dip);
    this.veil(this.now < (this.veiled ? .62 : .5)); // the camera would be inside
    const {clear} = this.city.play?.body ?? {}; if (clear) clear.value = clamp((this.now - .4) / .75, .3, 1);
    return this.now;
  }
  /** By itself round behind whoever goes on, but not while somebody turns it, nor for a while after. */
  behind(heading, {wait = 1.2, most = Infinity}, dt, first) {
    const was = first ? heading : this.was ?? heading; this.was = heading; this.idle += dt;
    const k = this.frame.swing * Math.min(1, (this.idle - wait) * 1.5); if (!(k > .01) || !dt) return;
    const v = wrap(heading - was) / dt, off = (wrap(this.around - was) + v / k) * Math.exp(-k * dt) - v / k, by = wrap(heading + off - this.around);
    this.around += clamp(by, -most * dt, most * dt);
  }
  /** The point the camera goes with: on a short rope, then softly after them, and ahead of them when they cross the picture. Without `lag` it is with them all the time, but a car that hits something does not stop the camera as hard as itself. */
  trail(at, {lag = 0, speed = null}, dt, first) {
    const {springs: s, rope} = this, dx = at.x - rope.x, dz = at.z - rope.z, far = Math.hypot(dx, dz);
    if (first || far > 2.5) { Object.assign(rope, {x: at.x, z: at.z}); for (const n of ['x', 'z']) s[n].set(at[n]); s.aheadX.set(0); s.aheadZ.set(0); return at; }
    if (far > ROPE) { rope.x += dx * (1 - ROPE / far); rope.z += dz * (1 - ROPE / far); }
    const much = s.lag.to(lag, dt), carry = (1 - much) * 2 / TRAIL, x = s.x.to(mix(at.x, rope.x, much), dt) + s.x.speed * carry, z = s.z.to(mix(at.z, rope.z, much), dt) + s.z.speed * carry, c = Math.cos(this.around), n = Math.sin(this.around), side = speed ? clamp((speed.x * -c + speed.z * n) * LEAD, -.8, .8) * lag : 0;
    return {x: x + s.aheadX.to(-c * side, dt), z: z + s.aheadZ.to(n * side, dt)};
  }
  /** How many metres nearer than it would like to be: at once when something comes between, back slowly once the way has been free for a moment. */
  pull(goal, dt, first) {
    const {pull} = this.springs; goal = Math.max(0, goal); if (first) return pull.set(goal);
    if (goal > pull.value - .005) { this.free = 0; return Math.max(0, pull.to(goal, dt, IN)); }
    this.free += dt; return Math.max(0, pull.to(this.free > HOLD ? goal : pull.value, dt, OUT));
  }
  /** What the hand of somebody who films would add: a trace of the steps, and blows. */
  draw(at, eye, fov, {stride = null}, dip = 0) {
    const {shaken, time, around, calm} = this, step = stride && !calm ? stride.much : 0, up = dip + step * -.011 * Math.cos(stride ? stride.phase * 4 * Math.PI : 0), aside = step * .008 * Math.sin(stride ? stride.phase * 2 * Math.PI : 0), c = -Math.cos(around) * aside, n = Math.sin(around) * aside;
    this.shaken = shaken < .01 ? 0 : shaken * Math.exp(-(time - (this.then ?? time)) * 4.5); this.then = time;
    const much = this.shaken * .16, a = much * (Math.sin(time * 47) + .6 * Math.sin(time * 71 + 1)), b = much * (Math.sin(time * 53 + 2) + .6 * Math.sin(time * 83)), far = Math.max(.3, Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z)) * .45;
    this.set({x: at.x + c, y: at.y + up, z: at.z + n}, {x: eye.x + c - Math.cos(around) * a * far, y: eye.y + up + b * far, z: eye.z + n + Math.sin(around) * a * far}, fov);
  }
  /** Another way of moving follows another point (the car, then the person beside it): the camera goes over to that instead of jumping there. */
  glide({x, y, z}, dt) {
    const {last, springs: {offX, offZ}} = this;
    if (this.passing || !this.settled) { offX.set(0); offZ.set(0); if (this.settled && last && Math.hypot(last.x - x, last.z - z) < 4) { offX.value = last.x - x; offZ.value = last.z - z; } }
    this.passing = false;
    return this.last = {x: x + offX.to(0, dt), y, z: z + offZ.to(0, dt)};
  }
  /** A point behind the eye: so many metres away, turned by `a`, `off` metres to the side. */
  to(far, a, off, rise = 0) {
    const {eye, around} = this, up = this.up + rise, h = around + a, flat = Math.cos(up) * far;
    return {x: eye.x - Math.sin(h) * flat - Math.cos(h) * off, y: eye.y + Math.sin(up) * far, z: eye.z - Math.cos(h) * flat + Math.sin(h) * off};
  }
  ray(far, a, off, what = walls, rise = 0) { return this.city.solids.ray(this.eye, this.to(far, a, off, rise), .1, what); }
  /** Lamp posts and trunks pass by without pulling the camera along: it only never stands in one, and comes before a trunk that hides the person for long. */
  posts(goal, far, dt, room) {
    const trunk = this.ray(far, 0, 0, trunks) * far, {x, y, z} = this.to(goal, 0, 0); let post = null;
    this.hidden = trunk < goal ? Math.min(HIDDEN * 1.5, this.hidden + dt) : Math.max(0, this.hidden - dt);
    if (this.hidden > HIDDEN) goal = Math.min(goal, Math.max(LEAST, trunk - room));
    this.city.solids.near(x - room, z - room, x + room, z + room, s => { if (thin(s) && y > s.from && y < s.to && touches(s, x, z, room)) post = s; });
    return post ? Math.min(goal, Math.max(LEAST, this.ray(far, 0, 0, s => s === post) * far - room)) : goal;
  }
  /** Never in a post: right before it or right behind it, whichever is nearer. */
  beside(now, far, hard, room = .14) {
    const {x, y, z} = this.to(now, 0, 0), to = this.to(far, 0, 0); let best = now;
    this.city.solids.near(x - room, z - room, x + room, z + room, s => { if (!thin(s) || y <= s.from || y >= s.to || !touches(s, x, z, room)) return; const [a, b] = span(s, this.eye, to, room + .01).map(t => t * far); best = b < hard && b - now < now - a ? b : Math.max(LEAST, a); });
    return best;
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
  inside({x, y, z}, frame) {
    const {eye, up, around} = this, flat = Math.cos(up), eyes = {x, y, z};
    Object.assign(eye, eyes); Object.assign(this.rope, {x, z}); for (const n of ['x', 'z']) this.springs[n].set(eyes[n]); // coming out of the eyes begins here
    Object.assign(this, {settled: true, now: .2}); this.springs.pull.set(Math.max(0, this.frame.far - .4));
    this.draw(eyes, {x: x + Math.sin(around) * flat, y: y - Math.sin(up), z: z + Math.cos(around) * flat}, EYES - AIM.fov * this.springs.aim.value, frame);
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
