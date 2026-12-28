// One clock for everybody: whoever is in the city sees the same hour and the same traffic lights.
const DAY = 40 * 60; // real seconds from one noon to the next
const NIGHT = .32; // share of that which the dark hours take: they pass faster than the light ones
const DAWN = 5.5, DUSK = 19.5; // o'clock

export class Clock {
  constructor(source = () => Date.now()) {
    this.source = source;
    this.fixed = null; // an hour that somebody wants to stay, or null
  }

  /** Seconds that all players share. */
  get time() { return this.source() / 1000; }

  /** 0..24 */
  get hour() { return this.fixed ?? hourAt(this.time); }
}

export function hourAt(time) {
  const t = (time % DAY + DAY) % DAY / DAY, light = 1 - NIGHT;
  return t < light ? DAWN + (DUSK - DAWN) * t / light : (DUSK + (24 - DUSK + DAWN) * (t - light) / NIGHT) % 24;
}
