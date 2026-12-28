// On foot: walking, running, jumping, and the camera behind.
const WALK = 1.62, RUN = 5, FRAME = {far: 3.3, high: 1.5, side: .42, fov: 55, swing: .5}, FAST = {far: 3.9, high: 1.45, side: .3, fov: 62, swing: 1.4};

export class Walk {
  constructor(play, {from = null} = {}) { Object.assign(this, {play, from, reaches: true, high: 0, jump: false}); }

  enter(before) {
    const {play} = this, {walker, view, body} = play;
    if (before === 'choose') { view.around = walker.heading; view.up = .14; view.cut(); body?.learn?.(); }
    if (body?.mover) body.look = 0;
  }
  press(name) { if (name === 'jump') { this.jump = true; return true; } return false; }

  update(dt, keys) {
    const {play} = this, {walker, view, body} = play, far = Math.min(1, Math.hypot(keys.x, keys.y)), way = far > .05 ? view.around + Math.atan2(-keys.x, keys.y) : null, busy = body?.mover?.state === 'rising' || body?.mover?.state === 'sit';
    if (busy) { walker.turning = 0; } else walker.update(dt, way, far * (keys.run ? RUN : WALK), this.jump);
    this.jump = false;
    if (body?.mover) {
      const {mover} = body;
      this.high = walker.standing ? 0 : this.high + dt;
      if (walker.jumped) mover.jump(walker.speed.y); else if (!walker.standing && mover.state !== 'air' && this.high > .16) mover.jump(0);
      if (mover.state === 'air') { if (walker.standing) mover.land(); else mover.air(walker.speed.y); }
      if (walker.pace > .4 && play.doing) play.doing = null;
      mover.go(busy ? 0 : walker.pace, busy ? 0 : walker.turning);
      const {x, y, z} = walker.at; body.place(x, y, z, walker.heading);
      // The head follows the camera a little, as far as a neck turns.
      const d = Math.atan2(Math.sin(view.around - walker.heading), Math.cos(view.around - walker.heading)), goal = Math.abs(d) < 1.9 && walker.pace < 2.5 && mover.state === 'move' ? Math.max(-.9, Math.min(.9, d)) : 0;
      body.look += (goal - body.look) * (1 - Math.exp(-5 * dt));
    }
    const near = view.follow(walker.at, walker.heading, keys.run && far > .5 ? FAST : FRAME, dt);
    if (body?.holder) body.holder.visible = near > .55; // the camera would be inside
  }
  tell() { const {walker} = this.play; return {m: walker.standing ? 'walk' : 'air', s: Math.max(0, walker.pace)}; }
}
