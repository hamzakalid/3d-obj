// Passers-by before the player's car: they jump aside when it comes fast, and whoever is hit all the same falls, as in a cartoon. The car stops by itself for everybody else:
// players, whoever stands beside the mosque, and all of them while it is slow.
const FAST = 7, HOLY = 40, LYING = 1.1; // metres a second (25 km/h); metres round the mosque where nobody is hit; seconds that somebody is pushed along

export class Victims {
  constructor(drive) { const {city} = drive.play; Object.assign(this, {drive, city, down: new Map(), mosque: city.plan.places.find(p => p.id === 'mosque')?.at ?? null}); }

  holy({x, z}) { const {mosque} = this; return Boolean(mosque) && Math.hypot(mosque[0] - x, mosque[1] - z) < HOLY; }

  /** near: those on foot close by. Gives those the car has to stop for. */
  meet(near, dt) {
    const {drive: {handling: h, vehicle: car}, city, down} = this, passers = city.people?.passers, v = Math.abs(h.speed), dx = Math.sin(h.heading), dz = Math.cos(h.heading), way = Math.sign(h.speed) || 1;
    for (const [p, one] of down) {
      if (p.gone || Math.hypot(p.x - h.x, p.z - h.z) > 12) { down.delete(p); continue; }
      if ((one.time += dt) < LYING && h.touches(p) > -.15) { p.x += (one.dx * one.speed + one.sx * 2.2) * dt; p.z += (one.dz * one.speed + one.sz * 2.2) * dt; } // carried along and off to the side
    }
    if (!passers?.strike) return near;
    return near.filter(p => {
      if (down.has(p) || p.doing === 'down') return false;
      if (v < FAST || !passers.open(p) || this.holy(p) || this.holy(h)) return true;
      const px = p.x - h.x, pz = p.z - h.z, ahead = (px * dx + pz * dz) * way, aside = px * dz - pz * dx;
      if (h.touches(p) > -.12) {
        const hit = passers.strike(p, {x: h.x, z: h.z}, 3); if (!hit) return true;
        const s = Math.sign(aside) || 1; down.set(p, {time: 0, speed: v * .8, dx: dx * way, dz: dz * way, sx: dz * s, sz: -dx * s});
        h.speed *= .9; this.drive.eye.hit(v * .25); city.tell('sound', {id: 'bump', at: [p.x, h.y + .8, p.z], volume: Math.min(1, v / 14)}); city.tell('struck', {person: p, by: 'car', speed: v});
        return false;
      }
      const awake = .4 + (p.id ?? 0) * 7 % 10 * .08; // seconds before: some look up later than others
      if (ahead > 0 && ahead < v * awake + car.long / 2 && Math.abs(aside) < car.wide / 2 + 1.1) passers.scare(p, {x: h.x - (px - ahead * dx * way) * 2, z: h.z - (pz - ahead * dz * way) * 2}, 3); // off to the side they are on
      return false;
    });
  }
}
