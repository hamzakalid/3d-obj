// Paints the signs of the shops, in English and Arabic, on one picture: two columns of sixteen, each eight times as wide as high.
import {SIGNS} from './looks.js';

/** fonts: {latin, arabic} as in CSS, loaded before. Returns a canvas. */
export function paintSigns({latin = 'sans-serif', arabic = 'sans-serif', size = 2048} = {}) {
  const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), {width: size, height: size}), g = canvas.getContext('2d'), w = size / 2, h = size / 16;
  g.textBaseline = 'middle';
  for (let i = 0; i < 32; i++) {
    const [, name, second, board, ink] = SIGNS[i % SIGNS.length], x = i % 2 * w, y = Math.floor(i / 2) * h, fit = (text, font, most) => { let px = h * .54; do { g.font = font.replace('#', px); px *= .95; } while (g.measureText(text).width > most); };
    g.fillStyle = board; g.fillRect(x, y, w, h); g.fillStyle = ink;
    g.textAlign = 'left'; g.direction = 'ltr'; fit(name, `600 #px ${latin}`, w * .52); g.fillText(name, x + w * .05, y + h * .53);
    g.textAlign = 'right'; g.direction = 'rtl'; fit(second, `600 #px ${arabic}`, w * .34); g.fillText(second, x + w * .95, y + h * .53);
  }
  return canvas;
}
