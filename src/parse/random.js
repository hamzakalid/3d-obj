// Seeded choices. Every question has a random stream of its own, so adding a word to the
// text changes what that word is about and leaves the rest of the person alone.
import {gaussian, mulberry32} from '../engine/body.js';

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export class Draw {
  constructor(seed) { this.seed = seed; }

  stream(key) {
    let h = 0x811c9dc5;
    for (const c of `${this.seed}|${key}`) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
    return mulberry32(h ^ (h >>> 15));
  }

  unit(key) { return this.stream(key)(); }
  between(key, lo, hi) { return lo + (hi - lo) * this.unit(key); }
  normal(key, mean, sd, lo, hi) { return clamp(mean + sd * gaussian(this.stream(key)), lo, hi); }

  /** options: [[value, weight], ...] */
  pick(key, options) {
    let at = this.unit(key) * options.reduce((sum, [, w]) => sum + w, 0);
    for (const [value, w] of options) if ((at -= w) < 0) return value;
    return options.at(-1)?.[0];
  }
}
