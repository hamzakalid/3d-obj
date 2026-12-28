// How a car drives: engine and gears, brakes, steering, tyres that hold or slide, what it bumps into. Pure numbers, no picture and no player, so that it can be tested alone.
//
// Two axles with weight on them, each with tyres that push sideways the more the further they are turned away from where they really go, up to about nine degrees; beyond that they slide.
// Braking puts the weight on the front, a wheel that is held by its brake only rubs against its way and steers no more. A helping hand keeps whoever only has keys from spinning round.
const USUAL = {gas: 5.4, stop: 9.5, aside: 7.2, lock: .62, quick: 1}; // of a car that says nothing else, see WAYS in kinds.js
const BACK = 5.5, REVERSE = 3.4; // metres a second: fastest backwards; metres a second, a second
const G = 9.81, FIRM = 12.5, SHAPE = 1.45, RUBS = .92, EVEN = 1.06; // the curve of a tyre: how soon it holds and how much it lets go beyond its best; how well one holds that does not turn; brakes as a whole against `stop`
const GEARS = [0, 5, 9.5, 15, 22, 31, 60], SHIFT = .17; // metres a second at which the next gear comes; seconds without pull between two
const BUMP = .12, RUB = .2, SPIN = 2.6, STEP = .3, ROOM = .35; // how much a wall gives back, and how much it slows down who slides along it; radians a second that a bump turns the car at most; heights a wheel climbs; radius of the corners of a car
const DENSE = 112; // kilogrammes for each cubic metre of the box round a car
const ROAD = {grip: 1, drag: 0}, STILL = {x: 0, z: 0};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), rise = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** How much of its best a tyre holds at an angle between where it points and where it goes. */
export const holds = angle => Math.sin(SHAPE * Math.atan(FIRM * angle));

export class Handling {
  /**
   * solids: core/solids.js; size: {long, wide, high, front, base, way} of kinds.js; dry(x, z): whether a wheel may be there.
   * Put it somewhere with put(). speed and side: metres a second ahead and to the left; spin: radians a second that it turns.
   */
  constructor(solids, size, dry = () => true) {
    Object.assign(this, {solids, size, dry, way: {...USUAL, ...size.way}, mass: size.long * size.wide * size.high * DENSE, weak: 0, bias: 0, gear: 1, turns: 850, shifting: 0, press: 0, locked: false, slips: {front: 0, rear: 0, spin: 0}, slope: 0, push: 0, blow: null, x: 0, z: 0, y: 0, heading: 0, speed: 0, side: 0, spin: 0, steer: 0, turning: 0, pull: 0, hit: 0, held: false, stuck: 0, glide: null});
    const {long, wide} = size, hx = wide / 2 - ROOM, hz = long / 2 - ROOM, r = wide / 2, rows = Math.max(1, Math.ceil((long - wide) / (wide * .7)));
    // The car as round pieces: one at each corner, and big ones along its middle. [aside, ahead, radius]
    this.pieces = [[hx, hz, ROOM], [-hx, hz, ROOM], [hx, -hz, ROOM], [-hx, -hz, ROOM], ...Array.from({length: rows + 1}, (_, i) => [0, (long / 2 - r) * (1 - 2 * i / rows), r])];
    this.rear = size.front - size.base; // of the middle of the car; below zero
  }
  put(x, y, z, heading) { Object.assign(this, {x, y, z, heading, speed: 0, side: 0, spin: 0, steer: 0, turning: 0, pull: 0, push: 0, press: 0, locked: false, gear: 1, slope: 0, stuck: 0, glide: null, good: {x, z, heading}}); return this; }

  /** Metres that the car needs to stand. */
  get stops() { return this.speed * this.speed / (2 * this.way.stop); }

  /**
   * hands: {gas: 0..1, brake: 0..1, x: -1..1 (right), hand: bool}; top: metres a second that the ground allows; people: [{x, z, dx, dz, speed}] near by, whom the car never touches;
   * road: {grip: 1 on dry asphalt, drag: metres a second, a second, that soft ground takes}.
   */
  update(seconds, {gas = 0, brake = 0, x = 0, hand = false}, {top = 25, people = [], road = ROAD} = {}) {
    const before = this.speed, from = this.heading, {slips} = this; this.hit = 0; this.held = false; this.blow = null; slips.front = slips.rear = slips.spin = 0;
    if (this.glide) return this.slip(seconds);
    top *= 1 - .3 * this.weak; gas *= 1 - .4 * this.weak; this.hill(seconds);
    for (let left = Math.min(seconds, .25); left > 1e-6;) {
      const s = Math.min(left, 1 / 60, .3 / Math.max(1, Math.abs(this.speed))); left -= s;
      this.hands(s, gas, brake, x, hand, road);
      this.guard(s, people);
      const was = {x: this.x, z: this.z, heading: this.heading}, touched = people.map(p => Math.max(0, this.touches(p)));
      const parts = Math.ceil(s / .006); for (let i = 0; i < parts; i++) this.tyres(s / parts, gas, brake, hand, top, road);
      this.roll(was, touched, people);
    }
    this.engine(seconds, gas);
    this.pull = seconds ? (this.speed - before) / seconds : 0;
    const way = Math.hypot(this.x - (this.was?.x ?? this.x), this.z - (this.was?.z ?? this.z)); this.was = {x: this.x, z: this.z};
    this.stuck = Math.max(gas, brake) > .3 && !this.held && way < .3 * seconds ? this.stuck + seconds : 0;
    if (this.stuck > 1) { this.stuck = 0; this.glide ??= this.loosen(); }
    this.turning = seconds ? wrap(this.heading - from) / seconds : 0; this.push = this.turning * this.speed;
    return this;
  }

  /** How steep it goes up where the car points. */
  hill(seconds) {
    const {solids, x, z} = this, dx = Math.sin(this.heading) * 1.4, dz = Math.cos(this.heading) * 1.4, now = clamp((solids.ground(x + dx, z + dz) - solids.ground(x - dx, z - dz)) / 2.8, -.3, .3);
    this.slope += (now - this.slope) * Math.min(1, seconds * 5);
  }

  /** The gear that fits, and how fast the engine turns in it. Gives way for a moment while the next one goes in. */
  engine(seconds, gas) {
    const v = Math.abs(this.speed), {gear} = this; this.shifting = Math.max(0, this.shifting - seconds);
    if (this.speed > 0 && !this.shifting) { if (v > GEARS[gear] && gear < GEARS.length - 1) { this.gear++; this.shifting = SHIFT; } else if (gear > 1 && v < GEARS[gear - 1] * .82) this.gear = Math.max(1, GEARS.findIndex(t => v < t)); } else if (this.speed <= 0) this.gear = 1;
    const low = GEARS[this.gear - 1], share = clamp((v - low) / (GEARS[this.gear] - low), -.3, 1.05), goal = this.slips.spin > .3 ? 5200 : v < .3 ? 850 + gas * 1700 : 1250 + (this.gear === 1 ? 0 : 500) + share * (this.gear === 1 ? 3000 : 2300) + gas * 450;
    this.turns += (goal - this.turns) * Math.min(1, seconds * (this.shifting ? 14 : 8));
  }

  /** The steering wheel, which turns less far the faster one goes, and the foot on the brake. */
  hands(s, gas, brake, x, hand, {grip}) {
    const {size: {base}, way, speed, side} = this, v = Math.abs(speed), astray = v > 4 ? Math.atan2(side, v) : 0, fast = speed > 4 ? rise(Math.abs(astray), .06, .3) : 0;
    const most = Math.min(way.lock, Math.atan(base * way.aside * (.35 + .65 * grip) / Math.max(1, v * v))), goal = clamp(-x * most + astray * fast * (hand ? .3 : .8) + this.bias * .02, -way.lock, way.lock); // in a slide the wheels turn by themselves to where the car goes, as they do in a real one
    const quick = way.quick * (2.6 - 1.5 * Math.min(1, v / 22)) * (Math.abs(goal) < Math.abs(this.steer) || fast > .3 ? 1.7 : 1);
    this.steer += clamp(goal - this.steer, -quick * s, quick * s);
    const foot = speed > .2 ? brake : speed < -.2 ? gas : 0; this.press += clamp(foot - this.press, -12 * s, 6.5 * s);
    this.locked = v > 2.2 && this.press * EVEN > grip * (this.locked ? .88 : 1);
  }

  /** What engine, brakes and tyres do to the car in a very short time. */
  tyres(s, gas, brake, hand, top, {grip, drag}) {
    const {size: {base, front: a, high, long, wide}, way, rear, slips} = this, b = -rear, bulk = (long * long + wide * wide) / 12, best = way.stop * grip * EVEN, rises = high * .36; let {speed: u, side: w, spin: r} = this;
    const v = Math.abs(u), sign = u < 0 ? -1 : 1, load = clamp((this.pull || 0) * rises / (base * G), -.3, .3), onFront = clamp(b / base - load, .15, .85), onRear = 1 - onFront;
    let ahead = 0, slow = 0;
    // The engine.
    if (gas > .02 && u > -.2) { if (u < top * gas ** .5) ahead = Math.min(way.gas * gas * (1 - (Math.max(0, u) / top) ** 2 * .85) * (this.shifting ? .3 : 1), best * .75); }
    else if (brake > .02 && u <= .2 && !hand && gas < .02) ahead = u > -BACK * brake ? -REVERSE * brake : 0;
    if (gas < .02 && brake < .02) slow += (u > 0 ? [0, 1.35, 1.1, .85, .7, .6, .5][this.gear] : 1.2) + .0016 * v * v; // rolls out against the engine
    slow += drag * Math.min(1, v / 3);
    if (u > top) slow += 4.5; // grass, or a narrow street
    // A tyre: its push to the side, and against the way when it does not turn. share: of the weight; at: metres before the middle; turned: how far the wheel is; held: 0..1 by the brake.
    let sum = 0, turn = 0, along = 0;
    const tyre = (share, at, turned, held, pull) => {
      const c = Math.cos(turned), n = Math.sin(turned), across = w + r * at, f = u * c + across * n, l = across * c - u * n, angle = Math.abs(Math.atan2(l, Math.abs(f) + .4)), whole = best * share, stiff = 1 / (s * (1 + at * at / bulk)) * share;
      const left = Math.sqrt(Math.max(.12, 1 - Math.min(1, pull / (whole || 1)) ** 2)); // what brakes and engine use is missing at the side
      let side = -Math.sign(l) * Math.min(whole * holds(angle) * left, Math.abs(l) * stiff), back = 0;
      if (held) { const way = Math.hypot(f, l) || 1, rub = Math.min(whole * RUBS, way * stiff); side = side * (1 - held) * .8 - l / way * rub * held; back = -f / way * rub * held; }
      const px = back * c - side * n, py = side * c + back * n; along += px; sum += py; turn += py * at / bulk;
      return angle;
    };
    const stop = this.press * best, front = tyre(onFront, a, this.steer, this.locked ? .82 : 0, Math.max(stop * onFront * .9, Math.abs(ahead) * .6)), back = tyre(onRear, rear, 0, hand ? .93 : 0, stop * onRear * .8);
    if (stop > .01) slow += stop * ((this.locked ? .18 : 1) * onFront + (hand ? .07 : 1) * onRear);
    const steep = v < .4 && gas < .02 && brake < .02 ? 0 : -G * this.slope;
    const before = u; u += (along + ahead + steep) * s; const rub = Math.min(Math.abs(u), slow * s); u -= Math.sign(u) * rub;
    if ((this.press > .3 || hand) && before * u < 0) u = 0;
    w += sum * s; r += turn * s;
    // The helping hand: turns no faster than the wheels ask for, a little of it also in a slide.
    const astray = Math.atan2(w, Math.max(1, u)); if (Math.hypot(u, w) > 3 && u > -1) r += (Math.max(0, u) * Math.tan(this.steer) / base - r) * Math.min(1, (hand ? 1.5 + 6 * rise(Math.abs(astray), .5, .95) : 1.6 + 8 * rise(Math.abs(astray), .08, .3)) * s);
    if (gas < .02 && brake < .02 && Math.abs(u) < .06 && Math.abs(w) < .2) u = 0;
    const c = Math.cos(r * s), n = Math.sin(r * s); this.speed = u * c + w * n; this.side = w * c - u * n; this.spin = r; // where it goes does not turn with the car
    this.heading += r * s; const dx = Math.sin(this.heading), dz = Math.cos(this.heading); this.x += (dx * this.speed + dz * this.side) * s; this.z += (dz * this.speed - dx * this.side) * s;
    const fast = Math.hypot(u, w), much = rise(fast, 1.5, 5);
    slips.front = Math.max(slips.front, this.locked ? much : rise(front, .15, .4) * much); slips.rear = Math.max(slips.rear, hand ? rise(fast, 1, 4) : rise(back, .15, .4) * much);
    slips.spin = Math.max(slips.spin, hand && gas > .6 && fast < 3 ? 1 : gas > .9 && v < 2.6 && grip < .85 ? .6 : 0);
  }

  /** Slows down for whoever is where the car is about to be. */
  guard(s, people) {
    if (!people.length || Math.abs(this.speed) < .05) return;
    const {size: {long, wide}, way: {stop}, rear, speed} = this, ahead = speed > 0 ? 1 : -1, dx = Math.sin(this.heading), dz = Math.cos(this.heading), rx = this.x + dx * rear, rz = this.z + dz * rear, bend = Math.tan(this.steer) / this.size.base, nose = ahead > 0 ? long / 2 - rear : long / 2 + rear;
    let most = Infinity;
    for (const p of people) for (const later of [0, .45]) {
      const px = p.x + (p.dx ?? 0) * (p.speed ?? 0) * later - rx, pz = p.z + (p.dz ?? 0) * (p.speed ?? 0) * later - rz, f = (px * dx + pz * dz) * ahead, o = px * dz - pz * dx, d = f - nose;
      if (d < -.6 || d > this.stops + 5 || Math.abs(o - bend * f * f / 2) > wide / 2 + .6) continue;
      most = Math.min(most, Math.sqrt(2 * stop * Math.max(0, d - .9)));
    }
    if (Math.abs(speed) > most) { this.speed = ahead * Math.max(most, Math.abs(speed) - stop * 1.7 * s); this.held = true; }
  }

  /** Out of whatever it ran into, and back if somebody was in the way. */
  roll(was, touched, people) {
    this.bounce();
    this.y = this.solids.floor(this.x, this.z, this.y + STEP);
    if (people.some((p, i) => this.touches(p) > touched[i] + 1e-4)) { Object.assign(this, was); this.speed = this.side = this.spin = 0; this.held = true; }
  }

  /** How deep somebody would stand in the car; below zero: not at all. */
  touches({x, z}) {
    const {size: {long, wide}} = this, px = x - this.x, pz = z - this.z, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    return Math.min(long / 2 + .3 - Math.abs(px * dx + pz * dz), wide / 2 + .24 - Math.abs(px * dz - pz * dx));
  }

  /** Out of walls, trees and other cars, turning along them; not into the sea. What can be moved (a solid with `strike`) is pushed away as its weight allows. */
  bounce() {
    const {pieces, solids, size: {long, high}} = this, P = this.probe ??= {x: 0, y: 0, z: 0}, heavy = long * long / 5;
    let clear = false;
    for (let again = 0; again < 10 && !clear; again++) {
      clear = true;
      const dx = Math.sin(this.heading), dz = Math.cos(this.heading); let deepest = 1e-4, nx = 0, nz = 0, lx = 0, lz = 0, round = 0;
      for (const [aside, ahead, r] of pieces) {
        const ox = dx * ahead + dz * aside, oz = dz * ahead - dx * aside; P.x = this.x + ox; P.z = this.z + oz; P.y = this.y;
        solids.move(P, 0, 0, {r, tall: high, step: STEP});
        let px = P.x - this.x - ox, pz = P.z - this.z - oz, deep = Math.hypot(px, pz);
        if (deep <= 1e-4 && r === ROOM && !this.dry(this.x + ox, this.z + oz)) { const way = this.ashore(this.x + ox, this.z + oz); px = way[0] * .12; pz = way[1] * .12; deep = Math.hypot(px, pz); }
        if (deep > deepest) { deepest = deep; nx = px / deep; nz = pz / deep; lx = ox; lz = oz; round = r; }
      }
      const post = this.pierced(dx, dz); if (post && post.deep > deepest) { ({nx, nz, lx, lz} = post); deepest = post.deep; round = 0; }
      if (!nx && !nz) break;
      clear = false;
      const arm = lz * nx - lx * nz, share = 1 / (1 + arm * arm / heavy); // part of the push turns the car, the rest moves it
      this.x += nx * deepest * share; this.z += nz * deepest * share; this.heading += clamp(deepest * share * arm / heavy, -.05, .05);
      lx -= nx * round; lz -= nz * round; // where they touch
      const other = this.meets(this.x + lx, this.z + lz), theirs = other?.speeds?.() ?? STILL, ratio = other ? this.mass / other.mass : 0;
      const vx = dx * this.speed + dz * this.side, vz = dz * this.speed - dx * this.side, into = -((vx - theirs.x) * nx + (vz - theirs.z) * nz);
      if (into > 0) {
        const firm = .35 + .65 * share, k = into * (1 + BUMP) / (1 / firm + ratio * 1.4), gone = k / (firm * (1 + BUMP)), along = Math.hypot(vx + nx * into, vz + nz * into), rub = 1 - Math.min(1, RUB * gone / (along || 1)), wx = (vx + nx * into) * rub + nx * (k - into), wz = (vz + nz * into) * rub + nz * (k - into);
        if (gone > this.hit) { this.hit = gone; this.blow = {ahead: lx * dx + lz * dz, aside: lx * dz - lz * dx, nx: nx * dz - nz * dx, nz: nx * dx + nz * dz, force: gone, soft: Boolean(other)}; }
        this.speed = wx * dx + wz * dz; this.side = (wx * dz - wz * dx) * .8;
        this.spin = clamp(this.spin * (1 - Math.min(.6, into * .1)) + k * arm / heavy, -SPIN, SPIN);
        other?.strike({x: this.x + lx, z: this.z + lz, nx: -nx, nz: -nz, dv: k * ratio, force: gone, by: this});
      }
    }
    // Wedged in: back to where it last stood free.
    if (!clear && this.inside()) { const {good} = this; Object.assign(this, good); this.speed *= -.2; this.side = this.spin = 0; } else this.good = {x: this.x, z: this.z, heading: this.heading};
  }
  /** What can be moved at a place that was touched. */
  meets(x, z) { let one = null; this.solids.near(x - .3, z - .3, x + .3, z + .3, s => { if (!s.strike || s.to <= this.y + STEP || s.holds > Math.hypot(this.speed, this.side)) return false; one = s; return true; }); return one; }
  /** The deepest thing between the round pieces: posts, trunks and the corners of walls. */
  pierced(dx, dz) {
    const {solids, size: {long, wide, high}, y} = this, reach = Math.hypot(long, wide) / 2; let best = null;
    const see = (x, z, r) => {
      const px = x - this.x, pz = z - this.z, f = px * dx + pz * dz, a = px * dz - pz * dx, inF = long / 2 - Math.abs(f), inA = wide / 2 - Math.abs(a);
      if (inF < -r || inA < -r) return;
      let u = 0, v = 0, deep;
      if (inF >= 0 && inA >= 0) { deep = Math.min(inF, inA) + r; if (inF < inA) u = -Math.sign(f) || 1; else v = -Math.sign(a) || 1; } // it is in the car: out by the nearest side
      else { const df = Math.max(0, -inF), da = Math.max(0, -inA), d = Math.hypot(df, da); deep = r - d; u = -Math.sign(f) * df / d; v = -Math.sign(a) * da / d; }
      if (deep > (best?.deep ?? 1e-4)) best = {deep, nx: dx * u + dz * v, nz: dz * u - dx * v, lx: px, lz: pz};
    };
    solids.near(this.x - reach, this.z - reach, this.x + reach, this.z + reach, s => {
      if (s.to <= y + STEP || s.from >= y + high) return;
      if (s.p) for (let i = 0; i < s.p.length; i += 2) see(s.p[i], s.p[i + 1], .03); else see(s.x, s.z, s.r);
    });
    return best;
  }
  /** Whether anything still sticks in it by more than a hand's width. */
  inside() {
    const {solids, size: {high}} = this, P = this.probe, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    if (this.pierced(dx, dz)?.deep > .06) return true;
    return this.pieces.some(([aside, ahead, r]) => { const x = this.x + dx * ahead + dz * aside, z = this.z + dz * ahead - dx * aside; if (r === ROOM && !this.dry(x, z)) return true; P.x = x; P.z = z; P.y = this.y; solids.move(P, 0, 0, {r, tall: high, step: STEP}); return Math.hypot(P.x - x, P.z - z) > .06; });
  }
  /** Whether it could stand somewhere. */
  fits(x, z, heading) { const {x: a, z: b, heading: h} = this; Object.assign(this, {x, z, heading}); const ok = !this.inside(); Object.assign(this, {x: a, z: b, heading: h}); return ok; }
  /** Whether it could roll on from there, one way or the other. */
  leads(x, z, heading) { const dx = Math.sin(heading), dz = Math.cos(heading); return [1, -1].some(k => [.5, 1, 1.6, 2.4].every(d => this.fits(x + dx * d * k, z + dz * d * k, heading))); }
  /** Wedged in across a gap, neither end free: the nearest place from which it can drive on, or null when it can do so already. */
  loosen() {
    const {x, z, heading} = this; if (this.leads(x, z, heading)) return null;
    for (const far of [0, .4, .8, 1.3, 2, 3]) for (let turn = 0; turn <= 1.6; turn += .2) for (const side of turn ? [1, -1] : [1]) for (let i = 0; i < (far ? 8 : 1); i++) {
      const a = i / 4 * Math.PI, to = {x: x + Math.cos(a) * far, z: z + Math.sin(a) * far, heading: heading + turn * side};
      if (this.fits(to.x, to.z, to.heading) && this.leads(to.x, to.z, to.heading)) return {from: {x, z, heading}, to, t: 0};
    }
    return null;
  }
  /** Slides there softly. */
  slip(seconds) {
    const {glide} = this, {from, to} = glide; glide.t = Math.min(1, glide.t + seconds / .8);
    const k = glide.t * glide.t * (3 - 2 * glide.t); for (const n of ['x', 'z', 'heading']) this[n] = from[n] + (to[n] - from[n]) * k;
    Object.assign(this, {speed: 0, side: 0, spin: 0, pull: 0, turning: 0, y: this.solids.floor(this.x, this.z, this.y + STEP)});
    if (glide.t === 1) { this.glide = null; this.good = {...to}; }
    return this;
  }
  /** The direction in which there is ground to drive on. */
  ashore(x, z) {
    for (const r of [.6, 1.6, 4]) { let sx = 0, sz = 0; for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI, ax = Math.cos(a), az = Math.sin(a); if (this.dry(x + ax * r, z + az * r)) { sx += ax; sz += az; } } const l = Math.hypot(sx, sz); if (l > .1) return [sx / l, sz / l]; }
    return [Math.sign(this.good.x - x), Math.sign(this.good.z - z)];
  }
}

/** Whether a car may be at a place: on land, not in the lake, and on the piers that are wide enough. */
export function dryLand(plan, {inside, onLine}) {
  const {land, coast, piers, sea} = plan, wide = piers.filter(p => p.half >= 3.5);
  return (x, z) => {
    if (wide.some(p => { const n = onLine([x, z], [p.from, p.to]); return n.far < p.half - .3 && Math.hypot(x - p.to[0], z - p.to[1]) > 10; })) return true;
    if (land.toLake(x, z) > -1.2 || land.height(x, z) < sea + .35) return false;
    const middle = x > -330 && x < 330 && z > -290 && z < 290;
    return middle || inside([x, z], coast) && onLine([x, z], coast, true).far > 2.5;
  };
}
