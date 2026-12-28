// The sound of cars: engine and tyres of the few that are nearest, and of the one that the player sits in.
import {heard} from './desk.js';

const NEAR = 6, ENGINES = 3, REACH = 75, GEARS = [0, 5, 9.5, 15, 22, 31, 60]; // metres a second at which the next gear comes
/** Turns a minute at a speed; gas: 0..1 */
export function turns(speed, gas = .3) {
  const v = Math.abs(speed), g = Math.max(1, GEARS.findIndex(top => v < top)), low = GEARS[g - 1], share = (v - low) / (GEARS[g] - low);
  return v < .3 ? 850 + gas * 1500 : 1150 + (g === 1 ? 0 : 350) + share * 1500 + gas * 450;
}

export class Cars {
  constructor(sound) { Object.assign(this, {sound, near: new Map(), own: null, beat: 0}); }

  /** list: city.traffic.moving; ear: {x, y, z, heading}; own: {speed, gas, slip, kind} or null, with `at` where the player's car is. */
  update(dt, list, ear, own) {
    this.drive(own, dt);
    const {near, sound} = this, close = [];
    for (const car of list) { const d = Math.hypot(car.x - ear.x, car.z - ear.z); if (d < REACH && !car.off && !(own?.at && Math.hypot(car.x - own.at.x, car.z - own.at.z) < 1.5)) close.push({car, d: near.has(car) ? d * .85 : d}); } // who is heard stays heard for a while
    close.sort((a, b) => a.d - b.d); close.length = Math.min(close.length, NEAR);
    for (const [car, one] of near) if (!close.some(c => c.car === car)) { one.tyres?.stop(.4); one.engine?.stop(.4); near.delete(car); }
    this.beat++;
    close.forEach(({car, d}, i) => {
      let one = near.get(car); if (!one) near.set(car, one = {wall: 0, far: d, pace: 0});
      const v = car.speed ?? 0, bus = car.kind === 'bus', at = {x: car.x, y: (car.y ?? ear.y - 1.5) + .5, z: car.z};
      if ((this.beat + i) % 6 === 0) one.wall += (sound.behindWall(ear, at) - one.wall) * .6;
      const h = heard(at, ear, {near: bus ? 5 : 3.2, reach: REACH, wall: one.wall}), real = Math.hypot(car.x - ear.x, car.z - ear.z);
      one.pace += ((dt ? (one.far - real) / dt : 0) - one.pace) * .3; one.far = real;
      const nearer = 1 + Math.max(-.12, Math.min(.12, one.pace / 340)); // higher when it comes, lower when it goes
      const roll = Math.min(1, v / 14);
      one.tyres ??= sound.play('tyre_roll', {gain: 0, from: Math.random()});
      one.tyres?.set({gain: h.gain * roll ** 1.3 * .8, pan: h.pan, dull: h.dull * (.35 + .65 * roll), rate: (.75 + v / 34) * nearer, echo: h.gain * roll * sound.echo * .3});
      if (one.tyres?.ended) one.tyres = null;
      if (bus && v > 3) one.rolls = true; else if (one.rolls && v < .4) { one.rolls = false; sound.single({id: 'bus_door_air', at, volume: .8}); } // the brakes of a bus let their air out when it has come to a stand
      // The engine: one voice, standing or running.
      const id = bus ? 'bus_engine' : v < 1.2 ? 'engine_idle' : 'engine_run';
      if (i >= ENGINES || one.id !== id) { one.engine?.stop(.35); one.engine = null; one.id = null; }
      if (i < ENGINES) {
        one.engine ??= sound.play(id, {gain: 0, from: Math.random()}); one.id = id;
        one.engine?.set({gain: h.gain * (bus ? .55 : v < 1.2 ? .22 : .3), pan: h.pan, dull: h.dull * .6, rate: nearer * (bus ? .85 + Math.min(.45, v / 26) : v < 1.2 ? 1 : turns(v) / 2200), echo: h.gain * sound.echo * .12});
      }
    });
  }

  /** The car that the player sits in: standing and running engine mixed by the turns, tyres by the speed. */
  drive(own, dt) {
    const {sound} = this;
    if (!own) { if (this.own) { for (const v of Object.values(this.own.voices)) v?.stop(.5); this.own = null; } return; }
    const o = this.own ??= {voices: {}, turns: 850, gas: 0}, v = Math.abs(own.speed ?? 0), gas = Math.min(1, Math.max(0, own.gas ?? .3)), {voices} = o, soft = 1 - Math.exp(-dt * 7), bus = own.kind === 'bus';
    o.gas += (gas - o.gas) * soft; o.turns += ((own.turns ?? turns(v, o.gas)) - o.turns) * (own.turns ? 1 - Math.exp(-dt * 16) : soft); o.slip = (o.slip ?? 0) + (Math.min(1, Math.max(0, own.slip ?? 0)) - (o.slip ?? 0)) * (1 - Math.exp(-dt * 11)); o.beat = (o.beat ?? 0) + dt;
    const run = Math.min(1, Math.max(0, (o.turns - 900) / 700)), slip = o.slip * (1 - (own.soft ?? 0)), rough = (own.hurt ?? 0) > .45 ? 1 + Math.sin(o.beat * 37) * .07 * own.hurt : 1, want = { // a hurt engine does not run round
      idle: ['engine_idle', (1 - run) * .3, .85 + o.turns / 6000], run: [bus ? 'bus_engine' : 'engine_run', run * (.17 + .25 * o.gas) * rough, bus ? .6 + o.turns / 4200 : Math.min(2.1, Math.max(.45, o.turns / 2100)) * rough],
      tyres: ['tyre_roll', Math.min(1, v / 22) * .42, .7 + v / 34], skid: ['skid', slip > .12 ? slip * .42 : 0, .82 + slip * .16 + v / 90], gravel: ['gravel', (own.soft ?? 0) * .3 + (own.soft ? o.slip * .25 : 0), .7 + v / 30]
    };
    for (const [part, [id, gain, rate]] of Object.entries(want)) {
      if (voices[part]?.ended) voices[part] = null;
      if (gain > .004) voices[part] ??= sound.play(id, {gain: 0});
      voices[part]?.set({gain, rate, dull: part === 'run' ? 1400 + 2600 * o.gas : 5000});
    }
  }

  stop() { for (const one of this.near.values()) { one.tyres?.stop(); one.engine?.stop(); } this.near.clear(); this.drive(null, 0); }
}
