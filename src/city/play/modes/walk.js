// On foot: walking, running, jumping, and the camera behind.
const FRAME = {far: 3.3, high: 1.5, side: .42, fov: 55, swing: .5}, FAST = {far: 3.9, high: 1.45, side: .3, fov: 62, swing: 1.4}, STILL = {far: 2.75, high: 1.45, side: .52, fov: 50, swing: 0};
const HARD = [.52, .62]; // how far the stick is pushed for jogging: a little less keeps it up

export class Walk {
  /** aside: {x, z} metres beside the walker's place where the body is seen at first, when it comes from a seat. */
  constructor(play, {aside = null} = {}) { Object.assign(this, {play, aside, reaches: true, high: 0, jump: false, gait: 'walk', rest: 0, bored: 15, face: null}); }

  enter(before) {
    const {play} = this, {walker, view, body} = play;
    if (before === 'choose') { view.around = walker.heading; view.up = .14; view.cut(); body?.learn?.().then(() => body.learn(['look-around'].map(i => `${i}-${body.mover.sex}`))); }
  }
  press(name) { if (name === 'jump') { this.jump = true; return true; } return false; }

  /** Metres a second: every gait at the speed at which this person's feet do not slide. */
  fast(keys, far) {
    const {play} = this, {paces} = play;
    if (keys.run) { this.gait = 'run'; return paces.run; }
    if (play.input.kind === 'keys') { this.gait = play.pace; return paces[this.gait]; }
    this.gait = far > HARD[this.gait === 'walk' ? 1 : 0] ? 'jog' : 'walk';
    return this.gait === 'jog' ? paces.jog : paces.walk * Math.min(1, .5 + far);
  }

  update(dt, keys) {
    if (this.play.fight?.takes(dt, keys)) return; // strikes, blocks, aims, rolls or lies there: play/fight-player.js
    const {play} = this, {walker, view, body} = play, {mover} = body ?? {}, busy = mover?.state === 'rising' || mover?.state === 'sit', far = busy ? 0 : Math.min(1, Math.hypot(keys.x, keys.y)), way = far > .05 ? view.around + Math.atan2(-keys.x, keys.y) : null;
    walker.among = play.around;
    walker.update(dt, way, way === null ? 0 : this.fast(keys, far), this.jump && !busy);
    this.jump = false;
    let {turning} = walker;
    if (this.face !== null && way === null && walker.standing) { // turned to the camera for a picture
      const d = Math.atan2(Math.sin(this.face - walker.heading), Math.cos(this.face - walker.heading)), by = Math.max(-3.4 * dt, Math.min(3.4 * dt, d * (1 - Math.exp(-6 * dt))));
      walker.heading += by; turning = dt ? by / dt : 0;
    }
    if (walker.freed) view.cut();
    this.rest = way === null && walker.pace < .2 ? this.rest + dt : 0;
    if (mover) this.show(dt, body, mover, turning);
    const frame = keys.run && walker.pace > 2 ? FAST : this.rest > 3 ? STILL : FRAME, tall = (body?.human?.figure?.height ?? 1.72) / 1.72;
    view.follow(walker.at, walker.heading, {...frame, high: frame.high * tall, eyes: play.eyes}, dt);
  }

  show(dt, body, mover, turning) {
    const {play} = this, {walker, view} = play;
    this.high = walker.standing ? 0 : this.high + dt;
    if (walker.jumped) mover.jump(walker.speed.y); else if (!walker.standing && mover.state !== 'air' && this.high > .16) mover.jump(0);
    if (mover.state === 'air') { if (walker.standing) mover.land(); else mover.air(walker.speed.y); }
    mover.go(Math.max(0, walker.pace), turning);
    const {x, y, z} = walker.at, {aside} = this;
    if (aside) { const far = Math.hypot(aside.x, aside.z), k = Math.max(0, 1 - (.7 + far) * dt / Math.max(far, .001)); aside.x *= k; aside.z *= k; if (!k) this.aside = null; } // a step to the side, not a slide
    body.place(x + (aside?.x ?? 0), y, z + (aside?.z ?? 0), walker.heading);
    // The head follows the camera a little, as far as a neck turns.
    play.gazeTo(dt, walker.heading, walker.pace < 2.5 && mover.state === 'move');
    // Whoever stands for long looks about.
    if (this.rest > this.bored && mover.state === 'move' && !play.doing && this.face === null) { this.bored = 16 + Math.random() * 20; this.rest = 3.1; mover.act('look-around', {once: true}); }
  }

  tell() { const {walker} = this.play; return {m: walker.standing ? 'walk' : 'air', s: Math.max(0, walker.pace)}; }
}
