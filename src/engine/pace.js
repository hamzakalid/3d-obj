// Keeps the page moving: how many pixels to draw, and how much work to do between two frames.
const SLOW = .037, FAST = .019, CRAWL = .085; // seconds per frame; blurry pictures (below 1) only for the last
const SETTLE = 20; // frames to watch before judging again
const AT_ONCE = 7, SHARE = .5; // milliseconds of work between two pauses, or this much of what the last pause took

const USUAL = 2, FINE = 4; // pixels drawn for each point of the screen at most: usually, and for a fine picture
const LONGEST = 4096, IN_ALL = 9e6; // pixels a fine picture may have along its longer side and in all: what small graphics cards still hold

/**
 * Pixels for each point of a canvas of `w` by `h` points when every one is drawn. device: how many the screen has.
 * fine: all that the screen has, and two where it has fewer, so that edges and hair are smoothed from more than is shown.
 */
export function fullRatio(w, h, device = 1, fine = false) {
  const usual = Math.min(USUAL, device);
  if (!fine) return usual;
  const wish = Math.min(FINE, Math.max(USUAL, device));
  return Math.max(usual, Math.min(wish, LONGEST / Math.max(w, h, 1), Math.sqrt(IN_ALL / Math.max(1, w * h))));
}

/** Chooses how many pixels to draw, from how long the last frames took. */
export class Pace {
  /** full: pixels per point of this screen. */
  constructor(full = 1) {
    this.at = 0;
    this.patience = 4; // seconds of quick frames before trying more pixels
    this.watch();
    this.full = full;
  }

  set full(full) {
    this.steps = [full, ...[2, 1.5, 1.2, 1].filter(r => r < full), .75];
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

/**
 * Makes a function to await between steps of work: it lets the page draw a frame as soon as enough of them came together.
 * Where a frame takes long, more has to come together, or somebody new would wait for a hundred of them.
 */
export function breather(now = () => performance.now(), rest = () => new Promise(next => setTimeout(next))) {
  let since = now(), most = AT_ONCE;
  return async () => {
    const start = now();
    if (start - since < most) return;
    await rest();
    since = now();
    most = Math.max(AT_ONCE, (since - start) * SHARE);
  };
}
