// Where the camera stands: behind whoever is played, nearer when a wall is between, and never jumping.
const mix = (a, b, t) => a + (b - a) * t, soft = (k, dt) => 1 - Math.exp(-k * dt), turnBetween = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class View {
  /** around: the direction one looks in (a heading), up: how far from above. */
  constructor(city) {
    Object.assign(this, {city, around: 0, up: .16, near: 1, now: 3.6, idle: 0, eye: {x: 0, y: 1.6, z: 0}, at: {x: 0, y: 1.6, z: 5}, settled: false});
    this.frame = {far: 3.4, high: 1.55, side: .38, fov: 55, low: -.55, top: 1.15, lag: 14, swing: 0};
  }
  /** Turned by hand. */
  look([dx, dy], zoom = 0) {
    this.around -= dx; this.up = Math.min(this.frame.top, Math.max(this.frame.low, this.up + dy)); this.idle = dx || dy ? 0 : this.idle;
    if (zoom) this.near = Math.min(2.2, Math.max(.35, this.near * (1 + zoom * .12)));
  }
  /**
   * at: {x, y, z} feet or middle of what is followed; heading: where it goes, `swing` how fast the camera comes round behind it by itself.
   * frame: {far, high, side, fov}: what this way of moving about wants to see.
   */
  follow(at, heading, frame, dt) {
    const {eye, city: {solids, camera}} = this, first = !this.settled, f = this.frame, k = first ? 1 : soft(3.5, dt);
    for (const name of ['far', 'high', 'side', 'fov', 'swing', 'low', 'top']) f[name] = mix(f[name], frame[name] ?? {low: -.55, top: 1.15, swing: 0}[name] ?? f[name], k);
    this.idle += dt;
    if (f.swing > .01 && this.idle > 1.2) this.around = turnBetween(this.around, heading, soft(f.swing * Math.min(1, (this.idle - 1.2) * 1.5), dt));
    this.y = first ? at.y : mix(this.y, at.y, soft(12, dt)); // does not hop on kerbs
    if (Math.abs(this.y - at.y) > 2.5) this.y = at.y;
    const c = Math.cos(this.around), s = Math.sin(this.around), over = {x: at.x, y: this.y + f.high, z: at.z};
    const beside = {x: at.x - c * f.side, y: over.y, z: at.z + s * f.side}, side = f.side > .02 ? Math.max(0, Math.min(1, solids.ray(over, beside) - .2 / f.side)) : 0; // over the shoulder, unless a wall is there
    eye.x = mix(over.x, beside.x, side); eye.y = over.y; eye.z = mix(over.z, beside.z, side);
    const flat = Math.cos(this.up), far = f.far * this.near, to = {x: eye.x - s * flat * far, y: eye.y + Math.sin(this.up) * far, z: eye.z - c * flat * far}, free = Math.max(.25, solids.ray(eye, to, .2) * far - .2);
    this.now = first || free < this.now ? free : mix(this.now, free, soft(4, dt)); // in at once, out slowly
    const t = this.now / far; this.at.x = mix(eye.x, to.x, t); this.at.y = mix(eye.y, to.y, t); this.at.z = mix(eye.z, to.z, t);
    this.settled = true;
    this.set(this.at, eye, f.fov);
    return this.now;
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
