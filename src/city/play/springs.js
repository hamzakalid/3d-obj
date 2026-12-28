// Springs without overshoot that are worked out exactly for any length of time: the same movement at 15 pictures a second as at 144.

export class Spring {
  /** quick: how soon it is there, about 5 / quick seconds. */
  constructor(quick, value = 0) { Object.assign(this, {quick, value, speed: 0, goal: value}); }
  /** At rest at a value. */
  set(value) { this.value = this.goal = value; this.speed = 0; return value; }
  /** After dt seconds in which the goal went evenly from where it was to `goal`. */
  to(goal, dt, quick = this.quick) {
    if (!(dt > 0)) return this.value;
    const v = (goal - this.goal) / dt, back = 2 * v / quick, z = this.value - this.goal + back, push = this.speed - v + quick * z, k = Math.exp(-quick * dt); // seen from the goal, behind which it stays while that moves
    this.goal = goal; this.value = goal + (z + push * dt) * k - back; this.speed = v + (push - quick * (z + push * dt)) * k;
    return this.value;
  }
}

/** The same for a direction: the shorter way round. */
export class Turn extends Spring {
  to(goal, dt, quick) { return super.to(this.goal + Math.atan2(Math.sin(goal - this.goal), Math.cos(goal - this.goal)), dt, quick); }
}
