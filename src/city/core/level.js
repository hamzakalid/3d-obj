// How much is drawn, in three steps, and which step a computer gets. The game goes down by itself when pictures come too slowly.
// ratio, pixels: of the finished picture, at most, against one of the page's own size and in all; scale: how much smaller the town is drawn; page: of the picture that a passer-by wears;
// skins, bumps: of the pictures of the player's own person, shelf: bytes of clothes kept for the next time.
export const LEVELS = {
  low: {id: 'low', ratio: 2, pixels: 1.5e6, scale: .75, page: 256, edges: 'msaa', contact: 0, glow: false, mirror: false, textures: 256, skins: 1024, bumps: 512, shelf: 24e6, near: 40, things: 60, crowd: 40, around: 55, cars: 16, drive: 130, others: 12, sky: 64,
    shadows: [{reach: 20, pixels: 1024, every: 2}, {reach: 150, pixels: 1024, every: 0}]},
  middle: {id: 'middle', ratio: 1.25, pixels: 2.4e6, scale: 1, page: 256, edges: 'fxaa', contact: 6, glow: true, mirror: true, textures: 512, skins: 1024, bumps: 1024, shelf: 64e6, near: 64, things: 95, crowd: 90, around: 80, cars: 32, drive: 190, others: 24, sky: 128,
    shadows: [{reach: 16, pixels: 1536, every: 1, blur: .13}, {reach: 64, pixels: 1536, every: 3}, {reach: 240, pixels: 1536, every: 0}]},
  high: {id: 'high', ratio: 1.75, pixels: 4.5e6, scale: 1, page: 512, edges: 'smaa', contact: 9, glow: true, mirror: true, textures: 512, skins: 2048, bumps: 2048, shelf: 128e6, near: 90, things: 140, crowd: 150, around: 95, cars: 48, drive: 240, others: 40, sky: 128,
    shadows: [{reach: 16, pixels: 2048, every: 1, blur: .13}, {reach: 64, pixels: 2048, every: 3}, {reach: 260, pixels: 2048, every: 0}]}
};
const ORDER = ['low', 'middle', 'high'];

/** What the graphics card calls itself; some browsers do not tell. */
export function cardName(gl) { const info = gl?.getExtension('WEBGL_debug_renderer_info'); return String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); }

// Cards by their names. Weak: drawn by the processor, inside old or cheap processors, of phones, small ones of long ago. Strong: what plays games of today at full size.
const WEAK = /swiftshader|llvmpipe|softpipe|software|basic render|\bU?HD Graphics|Iris(\(\w+\))? (Plus|Pro|Graphics)|\bGT \d{3}\b|GeForce (8|9)\d{3}\b|\bG?T?X?9[1-4]0M|\bMX[1-3]\d\d\b|\bR[2-7] Graphics|Radeon HD|Adreno|Mali|PowerVR/i;
const STRONG = /\bRTX (A[2-9]\d{3}|[2-9]0[6-9]0)|\bGTX 10[78]0|\bRX (5[67]|[6-9][6-9]|[6-9]0[6-9])\d{1,2}\b|Apple M\d+ (Pro|Max|Ultra)/i;

/**
 * A first guess, before anything was drawn. Browsers that do not tell the memory have enough.
 * app: inside the app for phones, which brings all files along: phones with enough memory start with the full pictures, and go down by themselves when they are too slow.
 */
export function guessLevel({card = '', app = false, touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency ?? 4, memory = navigator.deviceMemory ?? 8} = {}) {
  const strong = STRONG.test(card);
  if (app) return memory >= 8 ? 'middle' : 'low';
  if (touch || memory <= 4 || cores <= 4 && !strong || WEAK.test(card)) return 'low';
  return strong && cores >= 8 && memory >= 8 ? 'high' : 'middle';
}

/** Pixels of the finished picture for one of the page, on a page of w x h. A phone with three gets nearly all of them, a wall of four thousand does not. */
export const ratioFor = ({ratio, pixels}, w, h, screen = 1) => Math.min(screen, ratio, Math.sqrt(pixels / (w * h)));

/** A level for a small screen with many pixels, looked at from near: it gets them all, up to 4.5 million. The simplest level stays as it is. */
export const sharp = level => (level.id === 'low' ? level : {...level, ratio: 4, pixels: Math.max(level.pixels, 4.5e6)});

const FAIR = 40, LEAST = 27; // pictures a second below which fewer pixels are tried, and below which everything is made simpler

/**
 * Watches how long pictures take. change('coarser' | 'finer', pictures a second) does something about it and says whether it could.
 * A screen that shows no more than 30 is told from a slow computer by trying: when fewer pixels do not help, they come back.
 */
export class Pace {
  constructor(change) { Object.assign(this, {change, fps: 60, goal: FAIR, wait: 0, tries: 2, well: 0, before: 0}); this.rest(6); }

  /** Loading, another place, another level: the next seconds say nothing about the computer. */
  rest(seconds = 4) { this.wait = Math.max(this.wait, seconds); this.sum = this.count = this.slow = this.long = 0; }

  add(dt) {
    // A single long one: the page was hidden. Many of them: it really is as slow as that.
    if (dt > .4) { if (++this.long < 4) return; dt = Math.min(dt, 2); } else this.long = 0;
    if ((this.wait -= dt) > 0) return;
    this.sum += dt; this.count++;
    if (this.sum < 2) return;
    this.judge(this.fps = this.count / this.sum);
    this.sum = this.count = 0;
  }

  judge(fps) {
    const {before} = this;
    if (before) { this.before = 0; if (before >= LEAST && fps < before * 1.12) { this.goal = LEAST; this.go('finer', fps); return; } } // it was the screen
    this.slow = fps < this.goal ? this.slow + 1 : 0;
    this.well = fps > 50 ? this.well + 1 : 0;
    if (this.slow >= 2) { this.slow = 0; if (this.go('coarser', fps)) this.before = fps; }
    else if (this.well >= 12 && this.tries > 0) { this.well = 0; if (this.go('finer', fps)) this.tries--; } // the slowness of the beginning may be over
  }
  go(way, fps) { const done = this.change(way, fps); if (done) this.rest(4); return done; }
}
export {LEAST};
export const below = id => ORDER[ORDER.indexOf(id) - 1] ?? null;
