// Before the game: the person stands on the square and is looked at from the front, while somebody is chosen. They have turned their back to the fountain: so the sun, which is in the south,
// lights the face and the houses behind, and to go in they only turn round.
const FRONT = 2.75;

export class Choose {
  constructor(play) { Object.assign(this, {play, turn: 0, time: 0, still: true}); }
  get at() { return this.play.walker.at; }

  enter() {
    const {play} = this, {walker, view} = play, [x, z] = play.city.plan.spawn;
    walker.put(x, z, walker.heading);
    this.heading0 = walker.heading + Math.PI; this.spot = {...walker.at};
    view.cut();
  }
  get heading() { return this.heading0 + this.turn; }

  update(dt) {
    const {play, spot} = this, {body, view, input} = play, {canvas} = input;
    this.time += dt;
    this.turn += (this.wish ?? 0) * dt;
    if (body?.mover) { body.mover.go(0, 0); body.place(spot.x, spot.y, spot.z, this.heading); }
    // On wide screens the person stands beside the panel, on narrow ones above it. `space`: the free part of the picture, set by the interface: {x, y} middle -1..1, high: share of the height. The camera does not sink below the middle of the body.
    const {x: sx = 0, y: sy = 0, high = 1} = play.space ?? {}, wide = canvas.clientWidth / Math.max(1, canvas.clientHeight), fov = 34, tan = Math.tan(fov * Math.PI / 360), tall = (body?.human?.figure?.height ?? 1.72) * 1.16, far = Math.max(FRONT, tall / 2 / tan / high);
    const h = this.heading0, dx = Math.sin(h), dz = Math.cos(h), rx = dz, rz = -dx, off = -sx * tan * far * wide, up = tall / 2 / 1.16 - sy * tan * far, sway = Math.sin(this.time * .13) * .05;
    const from = {x: spot.x + dx * far + rx * (off + sway), y: spot.y + Math.max(up, tall / 2 / 1.16) + .12, z: spot.z + dz * far + rz * (off + sway)}, to = {x: spot.x + rx * off, y: spot.y + up, z: spot.z + rz * off};
    view.set(from, to, fov);
  }
}
