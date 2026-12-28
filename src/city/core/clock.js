// One clock for everybody: whoever is in the city sees the same hour and the same traffic lights.
const DAY = 40 * 60; // real seconds from one morning to the next
/** Real minutes from the hour before to this one: the low sun, the lamps coming on and the first of the night stay longest, noon and the small hours pass fastest. */
const PACE = [[5.5, 0], [8, 3.5], [11, 6], [14, 4], [17, 7], [19, 6.5], [20.5, 4.5], [23.5, 5], [29.5, 3.5]];
const GLIDE = 7; // seconds in which the first hour becomes the one of everybody

export class Clock {
  constructor(source = () => Date.now()) {
    this.source = source;
    this.fixed = null; // an hour that somebody wants to stay, or null
    this.first = null; // the light in which newcomers choose who they are, or null
    this.joined = null; // when they came in
  }

  /** Seconds that all players share. */
  get time() { return this.source() / 1000; }

  /** 0..24 */
  get hour() {
    const now = hourAt(this.time); if (this.fixed !== null || this.first === null) return this.fixed ?? now;
    const t = this.joined === null ? 0 : Math.min(1, (this.time - this.joined) / GLIDE); if (t === 1) this.first = null;
    return (this.first + ((now - this.first + 36) % 24 - 12) * t * t * (3 - 2 * t) + 24) % 24; // the shorter way round
  }

  /** From now on the hour of everybody, over a few seconds. */
  join() { this.joined ??= this.time; }
}

export function hourAt(time) {
  let t = (time % DAY + DAY) % DAY / 60;
  for (let i = 1; i < PACE.length; i++) { const [to, minutes] = PACE[i], from = PACE[i - 1][0]; if (t < minutes) return (from + (to - from) * t / minutes) % 24; t -= minutes; }
  return PACE[0][0];
}
