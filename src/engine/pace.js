// Chooses how many pixels to draw, from how long the last frames took.
const SLOW = .037, FAST = .019, CRAWL = .085; // seconds per frame; blurry pictures (below 1) only for the last
const SETTLE = 20; // frames to watch before judging again

export class Pace {
  /** full: pixels per point of this screen. */
  constructor(full = 1) {
    this.at = 0;
    this.patience = 4; // seconds of quick frames before trying more pixels
    this.watch();
    this.full = full;
  }

  set full(full) {
    this.steps = [full, ...[1.5, 1.2, 1].filter(r => r < full), .75];
    this.at = Math.min(this.at, this.steps.length - 1);
  }

  get ratio() { return this.steps[this.at]; }

  watch() {
    this.frames = this.quick = this.sum = 0;
  }

  /** Takes the time of one frame. True if the ratio changed. */
  tell(seconds) {
    this.since = (this.since ?? Infinity) + seconds; // since pixels were added
    this.sum += seconds;
    if (++this.frames < SETTLE) return false;
    const mean = this.sum / this.frames, next = this.steps[this.at + 1];
    this.frames = this.sum = 0;
    if (mean > (next < 1 ? CRAWL : SLOW) && next) {
      if (this.since < 5) this.patience = Math.min(120, this.patience * 3); // that was too much for this machine
      this.at++;
      this.watch();
      return true;
    }
    this.quick = mean < (this.ratio < 1 ? SLOW : FAST) ? this.quick + mean * SETTLE : 0;
    if (!this.at || this.quick < this.patience) return false;
    this.at--;
    this.since = 0;
    this.watch();
    return true;
  }
}
