// Riding along in a car that another player drives.
import {SMALL, getUp, seatIn} from './drive.js';

const OUT = {en: 'Get out', ar: 'انزل'}, soft = (k, dt) => 1 - Math.exp(-k * dt);

export class Ride {
  /** car: one of traffic.cars with another player at the wheel. */
  constructor(play, {car}) { Object.assign(this, {play, ridden: car, traffic: play.city.traffic, of: car.driver, spot: {x: car.x, y: car.y, z: car.z}, reaches: false, asked: 0, car: {speed: 0, gas: 0, brake: 0, slip: 0, kind: car.model}}); }
  may() { this.seat = this.traffic.free(this.ridden); return this.seat > 0; }
  get at() { return this.spot; }
  get heading() { return this.ridden.heading; }
  get out() { return {verb: OUT}; }

  enter() {
    const {body, city} = this.play;
    if (body?.mover) { body.learn(['drive', body.mover.name('sit-down')]); body.mover.quiet(); body.mover.stop(); body.look = 0; }
    city.tell('sound', {id: 'car_door_close', at: this.ridden.at, volume: .7});
  }

  update(dt) {
    const {play, ridden: car, traffic, spot} = this, {body, view} = play;
    if (car.driver !== this.of || this.asked && (this.asked += dt) && (Math.abs(car.speed) < 1.2 || this.asked > 5)) { play.go('walk'); return; }
    Object.assign(spot, {x: car.x, y: car.y, z: car.z}); Object.assign(this.car, {speed: car.speed, brake: car.brake});
    if (body?.mover) { seatIn(body, traffic.chair(car, this.seat, {hip: body.mover.hip, ...SMALL}, this.chair ??= {})); const d = Math.atan2(Math.sin(view.around - car.heading), Math.cos(view.around - car.heading)); body.look += (Math.abs(d) < 2 ? Math.max(-.9, Math.min(.9, d)) : 0) * soft(4, dt) - body.look * soft(4, dt); }
    const k = Math.max(0, car.high - 1.45); view.follow(spot, car.heading, {far: 6.6 + (car.long - 4.4) + k, high: 1.35 + k, side: 0, fov: 60, swing: 1.6}, dt);
  }

  press(name) { if (name === 'act') { this.asked ||= 1e-3; return true; } return name === 'jump' || name === 'horn'; }

  leave() {
    const {play, ridden: car, traffic} = this, {body, walker, city} = play, spot = traffic.beside(car, this.seat) ?? car;
    walker.put(spot.x, spot.z, spot.heading, spot.y + .3);
    if (body?.mover) getUp(body);
    city.tell('sound', {id: 'car_door_close', at: car.at, volume: .7});
  }

  tell() { return {m: 'ride', s: Math.abs(this.ridden.speed), a: {k: 'ride', o: this.of, q: this.seat}}; }
}
