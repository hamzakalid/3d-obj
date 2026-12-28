// The engine's library and painters, as thrifty as the city needs them: pictures of the player's own person are no larger than the level wants, and the
// workers that paint them, with 100 MB of their own, go home when nobody has dressed for a while.
import {Library} from '../../engine/library.js';
import {Painter} from '../../engine/painter.js';

const LINGER = 40000; // milliseconds

/** A picture of four bytes a pixel, half as wide and half as high. */
export function halved({data, width, height}) {
  const w = width >> 1, h = height >> 1, out = new Uint8Array(w * h * 4), row = width * 4;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = y * 2 * row; x < w; x++, i += 8) for (let c = 0; c < 4; c++, o++) out[o] = (data[i + c] + data[i + c + 4] + data[i + c + row] + data[i + c + row + 4] + 2) >> 2;
  return {data: out, width: w, height: h};
}

class ThriftyPainter extends Painter {
  fits = new WeakMap(); // texture -> promise: several pieces can share one

  async paint(kind, item) {
    clearTimeout(this.late);
    const made = await super.paint(kind, item);
    // What is the same for everybody (mouth, pores) comes once from every new worker; the first one stays, or each would leave some megabytes behind.
    for (const [part, m] of Object.entries(made ?? {})) if (m?.isMaterial) for (const [use, t] of Object.entries(m)) if (t?.isTexture && t.userData.shared) {
      const key = `${kind} ${part} ${use}`, {common} = this.library;
      if (!common.has(key)) common.set(key, t); else m[use] = common.get(key);
    }
    await Promise.all([...new Set(Object.values(made ?? {}).flatMap(m => (m?.isMaterial ? Object.values(m) : [m])).filter(t => t?.isTexture))].map(t => this.fit(t)));
    clearTimeout(this.late); this.late = setTimeout(() => this.library.dismiss(), LINGER);
    return made;
  }

  fit(t) { if (!this.fits.has(t)) this.fits.set(t, this.shrink(t)); return this.fits.get(t); }

  /** Colours up to `skins` pixels, bumps and the like up to `bumps`. Before the graphics card has seen it. */
  async shrink(t) {
    const {skins, bumps} = this.library.sizes, most = t.colorSpace === 'srgb' ? skins : bumps, {image} = t;
    if (!image || Math.max(image.width, image.height) <= most) return;
    if (image.data) { let small = image; while (Math.max(small.width, small.height) > most) small = halved(small); t.image = small; return; }
    const k = most / Math.max(image.width, image.height);
    t.image = await createImageBitmap(image, {resizeWidth: Math.round(image.width * k), resizeHeight: Math.round(image.height * k), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
    if (this.workers) image.close?.(); // what was painted on the page itself, the library may keep
  }
}

export class Wardrobe extends Library {
  /** sizes: a level of quality: {skins, bumps: pixels, shelf: bytes of clothes to keep}. Another level counts for whoever is dressed from then on. */
  constructor(base) { super(base); Object.assign(this, {sizes: {skins: 2048, bumps: 2048}, hands: null, common: new Map()}); }
  suit(level) { this.sizes = level; this.skinSize = level.skins; this.room = level.shelf; }

  /** The engine asks for it when it paints. */
  get painter() { return this.hands ??= new ThriftyPainter(this); }
  dismiss() { const {hands} = this; if (!hands || hands.jobs.size) return; hands.workers?.forEach(w => w.terminate()); this.hands = null; }
}
