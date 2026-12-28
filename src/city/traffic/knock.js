// Small things beside the road that give way to a car: bins roll, lamp posts fall over. After a while, when nobody looks, they stand there again.
const THINGS = { // kilogrammes, metres a second that it takes, how thick it lies on the ground, how high
  bin: [45, 1.6, .27, 1], menu_board: [14, 1, .07, .9], cafe_table: [22, 1.2, .34, .76], beach_umbrella: [8, 1, .1, 2.2], beach_umbrella_red: [8, 1, .1, 2.2], planter: [130, 3, 0, 0], planter_lavender: [130, 3, 0, 0],
  lamp_lantern: [170, 6, .13, 3.8], traffic_light: [170, 6, .13, 3.6], traffic_light_right: [170, 6, .13, 3.6], lamp_street: [280, 8.5, .1, 7.4]
};
const WORDS = 12, AWAY = 100, FLAT = Math.PI / 2; // numbers of one thing in things/herd.js; seconds

export class Knocks {
  constructor(traffic) { Object.assign(this, {traffic, down: new Set(), armed: false}); }

  /** Finds the solids of all such things once they are there. */
  arm(herd, solids) {
    this.armed = true; this.herd = herd;
    herd.items.forEach((item, i) => {
      const kind = THINGS[item.model]; if (!kind) return; let solid = null;
      solids.near(item.x - .02, item.z - .02, item.x + .02, item.z + .02, s => { if (s.tag === 'thing' && (s.r ? Math.abs(s.x - item.x) + Math.abs(s.z - item.z) < .01 : item.model === 'menu_board')) { solid = s; return true; } return false; });
      if (solid) Object.assign(solid, {mass: kind[0], holds: kind[1], strike: blow => this.strike(i, solid, blow)});
    });
  }

  strike(i, solid, {nx, nz, by}) {
    const {traffic, herd, down} = this, {city} = traffic, item = herd.items[i], [kg, , thick, high] = THINGS[item.model], o = i * WORDS, light = kg < 100; if (solid.gone) return;
    const vx = Math.sin(by.heading) * by.speed + Math.cos(by.heading) * by.side, vz = Math.cos(by.heading) * by.speed - Math.sin(by.heading) * by.side, v = Math.hypot(vx, vz) || 1, dx = vx / v * .8 + nx * .45, dz = vz / v * .8 + nz * .45, l = Math.hypot(dx, dz) || 1;
    city.solids.remove(solid); solid.gone = true;
    down.add({i, solid, thick, high, home: Array.from(herd.data.subarray(o, o + 8)), x: item.x, y: item.y, z: item.z, dx: dx / l, dz: dz / l, v: light ? v * 1.05 : high ? Math.min(2.2, v * .16) : v * .7, up: light ? 1.2 + v * .13 : 0, lift: 0, tip: high ? .02 : 0, turns: high ? light ? v / high * 1.1 : v / high * .5 : 0, time: 0, rests: false});
    city.tell('sound', {id: 'crash', at: [item.x, item.y + .6, item.z], volume: light ? .3 : .6, rate: light ? 1.55 : 1.2});
  }

  update(dt) {
    const {traffic, down} = this, {city} = traffic, herd = city.world?.things?.herd; if (!this.armed) { if (herd) this.arm(herd, city.solids); return; }
    for (const t of down) {
      const {data} = this.herd, o = t.i * WORDS; t.time += dt;
      if (t.rests) { if (t.time > AWAY && !traffic.seen(t.x, t.z) && !traffic.seen(t.home[0], t.home[2])) { data.set(t.home, o); this.herd.dirty = true; this.back(t); down.delete(t); } continue; }
      const s = Math.min(dt, .05); t.up -= 9.8 * s; t.lift = Math.max(0, t.lift + t.up * s); if (!t.lift) t.up = t.up < -1.5 ? -t.up * .3 : 0;
      const free = city.solids.ray({x: t.x, y: t.y + .3, z: t.z}, {x: t.x + t.dx * t.v * s * 2, y: t.y + .3, z: t.z + t.dz * t.v * s * 2}); if (free < 1) t.v *= -.3;
      t.x += t.dx * t.v * s; t.z += t.dz * t.v * s; t.v *= Math.exp(-(t.lift ? .3 : t.tip >= FLAT ? 2.4 : 3.2) * s); t.y += (city.plan.ground(t.x, t.z) - t.y) * Math.min(1, s * 12);
      if (t.high) { t.turns += 9.8 / t.high * 1.3 * Math.sin(Math.min(FLAT, t.tip)) * s; t.tip = Math.min(FLAT, t.tip + t.turns * s); if (t.tip >= FLAT) t.turns = 0; }
      // Over in the direction in which it was hit, on top of how it stood.
      const [,,, , qx, qy, qz, qw] = t.home, a = Math.sin(t.tip / 2), w = Math.cos(t.tip / 2), ax = t.dz * a, az = -t.dx * a;
      data[o] = t.x; data[o + 1] = t.y + t.lift + Math.sin(t.tip) * t.thick; data[o + 2] = t.z; data[o + 4] = w * qx + ax * qw - az * qy; data[o + 5] = w * qy + az * qx - ax * qz; data[o + 6] = w * qz + az * qw + ax * qy; data[o + 7] = w * qw - ax * qx - az * qz;
      this.herd.dirty = true; if (Math.abs(t.v) < .05 && !t.lift && (t.tip >= FLAT || !t.high)) { t.rests = true; city.world.shadows?.touch?.(); }
    }
  }
  /** Its solid again. */
  back({solid, i}) {
    const {city} = this.traffic, {from, to, tag, mass, holds} = solid, again = city.solids.add({...(solid.p ? {outline: Array.from({length: solid.p.length / 2}, (_, k) => [solid.p[k * 2], solid.p[k * 2 + 1]])} : {at: [solid.x, solid.z], r: solid.r}), from, to, tag});
    Object.assign(again, {mass, holds, strike: blow => this.strike(i, again, blow)}); city.world.shadows?.touch?.();
  }
}
