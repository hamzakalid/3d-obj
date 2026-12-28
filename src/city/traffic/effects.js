// What cars leave behind them: smoke and rubber when tyres slide, dust off the road, spray in the rain, thin exhaust on cold mornings, sparks and glass at a crash, and the glow of their lamps.
import {Bits, Glows, Marks, Puffs, Whirls} from './effects-pools.js';

const MOST = {low: {puffs: 46, bits: 40, marks: 260, glows: 28, whirls: 16, reach: 38, much: .5}, middle: {puffs: 130, bits: 110, marks: 800, glows: 70, whirls: 32, reach: 60, much: 1}, high: {puffs: 200, bits: 160, marks: 1400, glows: 110, whirls: 48, reach: 80, much: 1.25}};
const STAYS = 70, PIECE = .28; // seconds that a mark is there; metres of one piece of it
const SMOKE = [.78, .78, .8], SAND = [.72, .6, .43], EARTH = [.42, .36, .26], SPRAY = [.72, .76, .8], STEAM = [.8, .82, .86], SOOT = [.2, .2, .21], GREY = [.5, .5, .52];
const RED = [1, .06, .03], WHITE = [1, .95, .85], AMBER = [1, .48, .05];
const any = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Effects {
  constructor(city, traffic) {
    const most = MOST[city.level.id] ?? MOST.middle;
    Object.assign(this, {city, traffic, most, puffs: new Puffs(most.puffs), bits: new Bits(most.bits), marks: new Marks(most.marks, STAYS), glows: new Glows(most.glows), whirls: new Whirls(most.whirls), lamps: new Map(), wind: [.5, .35], time: 0}); // time: of its own, for that of the players together is too large a number for a shader
    for (const p of this.pools) city.scene.add(p.mesh);
    for (const [id, m] of traffic.loaded.models) this.lamps.set(id, places(m.levels.far));
  }
  get pools() { return [this.puffs, this.bits, this.marks, this.glows, this.whirls]; }

  update(dt) {
    const {city, traffic, most, marks, puffs, bits, glows, whirls} = this, {camera: {position: eye}, clock, world} = city, wet = world?.light?.wet?.value ?? 0, rain = Number(world?.weather?.rain) || 0, night = traffic.night;
    const cold = clock.hour > 4.5 && clock.hour < 9.5 || clock.hour > 21, on = {wet: Math.max(wet, rain), cold, night, time: this.time += dt, eye};
    for (const car of traffic.moving) { const far = Math.hypot(car.x - eye.x, car.z - eye.z); if (far < most.reach) this.follow(car, dt, on, far); else car.trail = null; if (far < most.reach * 1.6 && !(car.here < .9)) this.shine(car, on, far); }
    for (const car of traffic.crashes.loose.keys()) if (!car.driver) this.follow(car, dt, on, 10);
    for (const car of traffic.crashes.hurt) if (car.harm?.all > .5 && Math.hypot(car.x - eye.x, car.z - eye.z) < most.reach) this.fume(car, dt);
    puffs.update(dt, this.wind); bits.update(dt); marks.update(this.time); glows.flush(); whirls.flush();
  }

  /** The wheels of one car. */
  follow(car, dt, {wet, cold, time}, far) {
    if (!dt || car.slim) return;
    const {traffic, most: {much}, marks} = this, model = traffic.loaded.models.get(car.model), t = car.trail ??= {x: car.x, z: car.z, speed: car.speed, wheels: [], ground: 'stone', look: 0, since: time}, vx = (car.x - t.x) / dt, vz = (car.z - t.z) / dt, fast = Math.hypot(vx, vz);
    if (fast > 60) { car.trail = null; return; }
    // Those of others only tell where they are: how much they slide has to be read off that.
    const side = Math.abs(vx * car.dz - vz * car.dx), brakes = (Math.abs(t.speed) - Math.abs(car.speed)) / dt; t.calm = (t.calm ?? 0) + (clamp(brakes, 0, 14) - (t.calm ?? 0)) * Math.min(1, dt * 8);
    const slips = car.slips ?? (car.lane ? {front: t.calm > 7 ? .5 : 0, rear: t.calm > 7 ? .4 : 0, spin: 0} : {front: clamp((side - 1.5) / 4, 0, 1) * .5 + (t.calm > 7.5 ? .8 : 0), rear: clamp((side - 1) / 3, 0, 1), spin: 0});
    t.speed = car.speed; t.x = car.x; t.z = car.z;
    if ((t.look -= dt) <= 0) { t.look = .2; t.ground = traffic.under(car); }
    const soft = t.ground === 'sand' || t.ground === 'grass', m = car.matrix.elements;
    model.wheels?.forEach(({at: [a, , f], radius, side: out}, i) => {
      const slip = f > 0 ? Math.max(slips.front, slips.spin) : slips.rear, x = m[0] * a + m[8] * f + m[12], z = m[2] * a + m[10] * f + m[14], y = m[1] * a + m[9] * f + m[13] + (car.lifts?.[i] ?? 0), was = t.wheels[i];
      // Rubber on the road, turned earth beside it.
      const ink = soft ? (fast > 3 ? .3 : 0) + slip * .3 : slip * (1 - wet * .8) * .85;
      if (ink > .12 && far < 45) {
        const l = Math.hypot(x - (was?.x ?? x), z - (was?.z ?? z)); if (!was) t.wheels[i] = this.edge(x, y, z, vx, vz, ink, radius); else if (l > PIECE) { const next = this.edge(x, y, z, x - was.x, z - was.z, ink, radius); if (l < 3) marks.add(was, next, time); t.wheels[i] = next; }
      } else if (was) t.wheels[i] = null;
      const puff = (rate, make) => { if (Math.random() < rate * much * dt) this.puffs.add({x: x + any(-.12, .12), y: y + .12, z: z + any(-.12, .12), floor: y, ...make}); };
      if (!soft && slip > .3 && wet < .6) puff(slip * (slips.spin ? 30 : 20), {vx: vx * .28 + any(-.7, .7), vy: any(.3, .9), vz: vz * .28 + any(-.7, .7), size: any(.35, .6), grows: any(1.5, 2.6), life: any(1, 2.1), dense: .34 + slip * .34, rises: .35, color: SMOKE});
      if (soft && fast > 2.5) puff(clamp(fast * .9, 0, 13) * (1 + slip), {vx: vx * .3 + any(-.6, .6), vy: any(.5, 1.3), vz: vz * .3 + any(-.6, .6), size: any(.3, .5), grows: any(1.2, 2.3), life: any(.9, 1.9), dense: t.ground === 'sand' ? .42 : .24, rises: -.2, color: t.ground === 'sand' ? SAND : EARTH});
      if (!soft && wet > .25 && fast > 4) puff(clamp(fast * 1.7, 0, 30) * wet, {vx: vx * .45 + any(-.6, .6), vy: any(.8, 1.9) * Math.min(1.3, fast / 11), vz: vz * .45 + any(-.6, .6), size: any(.16, .34), grows: any(1.9, 3.2), life: any(.25, .6), dense: .13, rises: -3, color: SPRAY});
      // Spokes run into each other.
      const turns = fast / (radius || .3); if (car.near && turns > 14 && far < 26 && !(f < 0 && car.slips?.rear > .8)) this.whirls.add([x + m[0] * out * .125, y + radius, z + m[2] * out * .125], radius, [m[0] * out, m[1] * out, m[2] * out], .3, clamp((turns - 14) / 26, 0, .82));
    });
    // Steam from the pipe: in the cold, and for a moment after the engine has started.
    if (!car.lane && time - t.since < 3 || cold && Math.abs(car.speed) < 9) { const a = -car.wide * .3, f = -car.long / 2 - .05; if (Math.random() < (time - t.since < 1 ? 14 : 5) * much * dt) this.puffs.add({x: m[0] * a + m[8] * f + m[12], y: m[13] + .32, z: m[2] * a + m[10] * f + m[14], vx: vx * .5 - car.dx * 1.1, vy: .1, vz: vz * .5 - car.dz * 1.1, size: .14, grows: .55, life: any(.8, 1.5), dense: .2, rises: .35, color: STEAM}); }
  }
  edge(x, y, z, vx, vz, much, radius) { const l = Math.hypot(vx, vz) || 1, w = .075 + radius * .1; return {x, y: y + .05, z, sx: vz / l * w, sz: -vx / l * w, much}; }

  /** Smoke out of a bonnet that has had too much. */
  fume(car, dt) {
    const bad = car.harm.all, m = car.matrix.elements, f = car.long / 2 - .5, a = any(-.4, .4);
    if (Math.random() < (4 + bad * 12) * Math.max(.6, this.most.much) * dt) this.puffs.add({x: m[0] * a + m[8] * f + m[12], y: m[13] + car.high * .62, z: m[2] * a + m[10] * f + m[14], vx: car.dx * car.speed * .5, vy: any(.7, 1.2), vz: car.dz * car.speed * .5, size: any(.3, .5), grows: any(.8, 1.3), life: any(1.6, 2.8), dense: .34 + bad * .28, rises: .5, color: bad > .8 ? SOOT : GREY});
  }

  /** Brake lights, indicators, lamps for reversing and head lights, as they shine into the eye. */
  shine(car, {night, eye}, far) {
    const lamps = this.lamps.get(car.model), {front, back, turn, reverse} = car.lamps, m = car.matrix.elements, ex = eye.x - car.x, ez = eye.z - car.z, l = Math.hypot(ex, ez) || 1, facing = (ex * car.dx + ez * car.dz) / l, dim = 1.2 - .72 * night;
    const put = (list, look, color, size, bright) => { if (look <= .05 || !list) return; for (const [x, y, z] of list) { if (car.harm?.dents.some(d => d.deep > .1 && Math.hypot(d.x - x, d.z - z) < d.r * .75)) continue; this.glows.add(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], size * (1 + far * .012), color, bright * Math.min(1, look * 2)); } };
    if (facing < 0) { if (car.brake) put(lamps.back, 1, RED, .95, dim * 1.5); else if (night > .3) put(lamps.back, back, RED, .3, .35); put(lamps.reverse, reverse, WHITE, .4, dim * .7); }
    else if (night > .25) put(lamps.front, front, WHITE, .75 + facing * .5, night * (.35 + .65 * facing));
    if (turn) put(lamps.turn?.filter(([x]) => turn === 2 || Math.sign(x) === Math.sign(turn)), 1, AMBER, .4, dim);
  }

  /** Where it bangs: blow as handling.js tells it, or null for what is only known by its place. */
  crash(car, {ahead, aside, nx, nz, force}) {
    const {most: {much}, bits, puffs} = this, m = car.matrix.elements, floor = m[13], place = (a, f, y) => ({x: m[0] * a + m[8] * f + m[12], y: floor + y, z: m[2] * a + m[10] * f + m[14]}), ox = car.dz * nx + car.dx * nz, oz = -car.dx * nx + car.dz * nz, hard = clamp(force / 9, .2, 1.3);
    const a = clamp(aside - nx * .5, -car.wide / 2, car.wide / 2), f = clamp(ahead - nz * .5, -car.long / 2, car.long / 2), vx = car.dx * car.speed, vz = car.dz * car.speed;
    for (let n = Math.round(26 * hard * much); n-- > 0;) bits.add({...place(a, f, any(.3, .8)), vx: ox * any(-1, 4) + any(-3, 3) + vx * .5, vy: any(.5, 4), vz: oz * any(-1, 4) + any(-3, 3) + vz * .5, floor, size: .014, life: any(.25, .7), color: [1, .72, .3], shine: 5});
    if (force > 4) for (let n = Math.round(22 * hard * much); n-- > 0;) bits.add({...place(a, f, any(.5, 1.05)), vx: ox * any(0, 2.5) + any(-2, 2) + vx * .4, vy: any(.6, 3), vz: oz * any(0, 2.5) + any(-2, 2) + vz * .4, floor, size: any(.02, .045), life: any(6, 14), color: Math.random() < .7 ? [.75, .85, .88] : [.05, .05, .055], shine: .1});
    for (let n = Math.round(4 * hard * much); n-- > 0;) puffs.add({...place(a, f, .5), floor, vx: ox * any(0, 1.4), vy: any(.2, .8), vz: oz * any(0, 1.4), size: .5, grows: 1.5, life: any(.6, 1.1), dense: .22, color: GREY});
  }

  dispose() { for (const p of this.pools) p.dispose(); }
}

/** Where the lamps of a model sit: the middle of all corners of a kind on each side. See `stuff` in models.js: 1 head, 2 rear, 3 indicators, 4 reversing. */
function places({attributes: {position: p, stuff}}) {
  const kinds = {1: 'front', 2: 'back', 3: 'turn', 4: 'reverse'}, out = {}; if (!stuff) return out;
  for (const [k, name] of Object.entries(kinds)) {
    const sums = new Map();
    for (let i = 0; i < p.count; i++) { if (Math.round(stuff.getW(i) * (stuff.normalized ? 255 : 1)) !== +k) continue; const x = p.getX(i), z = p.getZ(i); if (Math.abs(x) < .15 || name === 'front' && z < 0 || (name === 'back' || name === 'reverse') && z > 0) continue; const key = `${Math.sign(x)} ${Math.sign(z)}`, s = sums.get(key) ?? [0, 0, 0, 0]; s[0] += x; s[1] += p.getY(i); s[2] += z; s[3]++; sums.set(key, s); }
    const list = [...sums.values()].map(([x, y, z, n]) => [x / n, y / n, z / n]); if (list.length) out[name] = list;
  }
  return out;
}
