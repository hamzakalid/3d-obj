// How one sees the world from a car: from behind with a soft delay, over the bonnet, or from the driver's seat. Works with play/view.js, which keeps the camera out of walls; what is added here on top is small.
import * as THREE from 'three/webgpu';

const FRAME = {far: 5.9, high: 1.62, side: 0, fov: 57, swing: 3}, BACK = {after: .9, fast: 2}; // seconds and metres a second backwards after which one looks round
const soft = (k, dt) => 1 - Math.exp(-k * dt), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), V = new THREE.Vector3();

export class Eye {
  constructor(traffic) { Object.assign(this, {traffic, seat: false, turned: false, back: 0, lag: 0, off: 0, dip: 0, lean: 0, bend: 0, jolt: 0, time: 0, wide: 0, way: null}); }

  /** A crash, by how hard it was. */
  hit(force) { this.jolt = Math.min(1, Math.max(this.jolt, force / 13)); }
  /** From behind, from farther behind, over the bonnet, from the seat, and round again. */
  next(view) {
    if (view.kind !== 'eyes') { this.seat = false; return false; }
    if (!this.seat) { this.seat = true; view.city.tell('view', 'eyes'); return true; }
    this.seat = false; view.show('near'); return true;
  }
  leave(view) { view.idle = 0; if (this.seat) view.show('near'); this.seat = false; }

  /** A point of the car's body, which rocks on its springs. */
  point(car, x, y, z) { const {pitch, roll, up} = car.sway; V.set(x, y + up + x * roll - z * pitch, z).applyMatrix4(car.matrix); return {x: V.x, y: V.y, z: V.z}; }

  follow(view, at, car, h, keys, rode, dt) {
    const {city: {camera}} = view, v = Math.abs(h.speed), fast = Math.min(1, v / 25), eyes = view.kind === 'eyes', ease = (name, to, k) => { this[name] += (to - this[name]) * soft(k, dt); return this[name]; };
    // Backwards for a while: one looks where one goes, and right on the screen stays right. Not while steering, that would turn the world round under one's hands.
    this.back = h.speed < -BACK.fast ? this.back + dt : h.speed > -.4 ? 0 : this.back;
    if (!this.turned && this.back > BACK.after && Math.abs(keys.x) < .15) { this.turned = true; view.idle = Math.max(view.idle, 2); } else if (this.turned && h.speed > -.3 && Math.abs(keys.x) < .15) { this.turned = false; view.idle = Math.max(view.idle, 2); }
    const astray = v > 4 ? Math.atan2(h.side, Math.abs(h.speed)) : 0, bend = ease('bend', clamp(h.turning * .3 + astray * .55, -.42, .42), 3), way = h.heading + (this.turned ? Math.PI : bend);
    if (eyes) { view.around += wrap(h.heading - (this.way ?? h.heading)); if (view.idle > 1) { view.around += wrap(way - view.around) * soft(3.5, dt); view.up += ((this.seat ? .05 : .04) - view.up) * soft(3, dt); } } // one's own eyes turn with the car
    this.way = h.heading;
    const {steering, seats} = this.traffic.loaded.models.get(car.model), driver = seats[0], k = Math.max(0, car.high - 1.45), slow = Math.min(1, .3 + rode * .4);
    const top = Math.min(driver.at[1] + .7, (driver.roof ?? 9) - .13), look = this.turned && this.seat ? -.1 : 0, from = eyes ? this.seat ? this.point(car, driver.at[0] * .94, top, driver.at[2] + .14 + look) : this.point(car, 0, (steering?.at[1] ?? 1) + .26, (steering?.at[2] ?? .4) + .62) : null;
    // It hangs behind a little: pulling away leaves it back, braking brings it near, bends let the car run to the outside.
    const dx = Math.sin(h.heading), dz = Math.cos(h.heading), lag = ease('lag', clamp(h.pull * .075, -.75, .55), 3.2), off = ease('off', clamp(h.push * .045, -.4, .4), 2.6);
    view.follow({x: at.x - dx * lag - dz * off, y: at.y, z: at.z - dz * lag + dx * off}, way, {...FRAME, eyes: from, far: FRAME.far + (car.long - 4.4) * .9 + fast * 1.9 + k + (this.turned ? 1 : 0), high: FRAME.high + k * .9 + (this.turned ? .35 : 0) - fast * .12, fov: FRAME.fov + fast * fast * 15, swing: (FRAME.swing + fast * 2.2) * slow}, dt);
    // What the neck feels.
    this.jolt *= Math.exp(-3.4 * dt); this.time += dt;
    const t = this.time * 31, s = this.jolt ** 1.4, hum = eyes ? fast * .0011 + (car.trail?.ground === 'grass' || car.trail?.ground === 'sand' ? Math.min(1, v / 8) * .006 : 0) : fast ** 3 * .0009, shake = s * .055 + hum;
    const dip = ease('dip', eyes ? 0 : clamp(-h.pull * .0032, -.018, .032), 6), lean = ease('lean', eyes ? 0 : clamp(h.push * .0042, -.032, .032), 3.5);
    const facing = Math.cos(view.around - h.heading), {pitch, roll} = car.sway;
    camera.rotateX(-dip * facing + shake * Math.sin(t * 1.31) - (eyes ? pitch * .75 * facing : 0)); camera.rotateY(shake * .8 * Math.sin(t * .93 + 1)); camera.rotateZ(lean * facing + shake * .7 * Math.sin(t * 1.13 + 2) + (eyes ? -roll * .8 * facing : 0));
    const wide = ease('wide', eyes ? fast * 9 : 0, 4); if (eyes) { const fov = 66 + wide; if (Math.abs(camera.fov - fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix(); } }
    camera.position.y += s * .05 * Math.sin(t * 1.7); camera.updateMatrixWorld();
  }
}
