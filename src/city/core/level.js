// How much is drawn, in three steps, and which step a computer gets. The game goes down by itself when pictures come too slowly.
export const LEVELS = {
  low: {id: 'low', ratio: 1, scale: .75, edges: 'msaa', contact: false, glow: false, mirror: false, textures: 256, skins: 512, near: 40, things: 60, crowd: 40, around: 55, cars: 16, drive: 130, others: 12, sky: 64,
    shadows: [{reach: 28, pixels: 1024, every: 2}, {reach: 160, pixels: 1024, every: 0}]},
  middle: {id: 'middle', ratio: 1.25, scale: 1, edges: 'fxaa', contact: false, glow: true, mirror: true, textures: 512, skins: 1024, near: 64, things: 95, crowd: 90, around: 80, cars: 32, drive: 190, others: 24, sky: 128,
    shadows: [{reach: 16, pixels: 1536, every: 1}, {reach: 64, pixels: 1536, every: 3}, {reach: 240, pixels: 1536, every: 0}]},
  high: {id: 'high', ratio: 1.75, scale: 1, edges: 'smaa', contact: true, glow: true, mirror: true, textures: 512, skins: 2048, near: 90, things: 140, crowd: 150, around: 95, cars: 48, drive: 240, others: 40, sky: 128,
    shadows: [{reach: 16, pixels: 2048, every: 1}, {reach: 64, pixels: 2048, every: 3}, {reach: 260, pixels: 2048, every: 0}]}
};
const ORDER = ['low', 'middle', 'high'];

/** What the graphics card calls itself; some browsers do not tell. */
export function cardName(gl) { const info = gl?.getExtension('WEBGL_debug_renderer_info'); return String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); }

/** A first guess, before anything was drawn. */
export function guessLevel({card = '', touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency ?? 4, memory = navigator.deviceMemory ?? 8} = {}) {
  if (touch || memory <= 4 || cores <= 4 || /swiftshader|llvmpipe|software|basic render|\bU?HD Graphics/i.test(card)) return 'low';
  return cores >= 8 && memory >= 8 && /\bRTX\b|\bRX [5-9]\d{3}|Apple M\d+ (Pro|Max|Ultra)/i.test(card) ? 'high' : 'middle';
}

/** Watches how long pictures take. tell(change): 'finer' | 'coarser', at most every few seconds. */
export class Pace {
  constructor(tell) { Object.assign(this, {tell, sum: 0, count: 0, slow: 0, wait: 6, fps: 60}); }
  add(dt) {
    if (dt > .4) return; // the page was hidden
    this.sum += dt; this.count++;
    if ((this.wait -= dt) > 0 || this.sum < 2) { if (this.wait > 0) this.sum = this.count = 0; return; }
    this.fps = this.count / this.sum; this.sum = this.count = 0;
    this.slow = this.fps < 27 ? this.slow + 1 : 0;
    if (this.slow >= 2) { this.slow = 0; this.wait = 8; this.tell('coarser'); }
  }
}
export const below = id => ORDER[ORDER.indexOf(id) - 1] ?? null;
