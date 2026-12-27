// Backdrops, named like the paper rolls of a photo studio. The backdrop also sets the
// colours of the interface: light paper, dark ink; dark paper, light ink.

export const PAPERS = [
  ['Mist', '#d2dcda'], ['Chalk', '#eceeec'], ['Sky', '#bccfdd'], ['Lilac', '#cfc8de'], ['Blush', '#e3c9c5'],
  ['Moss', '#a9b8a0'], ['Slate', '#4c5d66'], ['Plum', '#4b3548'], ['Pine', '#24403c'], ['Night', '#1c282d']
].map(([name, color]) => ({name, color}));
const DAY = '#d2dcda', DUSK = '#1c282d', KEY = 'paper';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const lit = hex => {
  const [r, g, b] = rgb(hex).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
const mix = (hex, other, k) => `rgb(${rgb(hex).map((v, i) => Math.round(v + (rgb(other)[i] - v) * k)).join(' ')})`;

const dark = matchMedia('(prefers-color-scheme: dark)');

export class Paper extends EventTarget {
  constructor() {
    super();
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* storage can be switched off */ }
    this.chosen = /^#[0-9a-f]{6}$/i.test(saved ?? '') ? saved : null;
    dark.addEventListener('change', () => this.apply());
    this.apply();
  }

  /** The colour in use; follows the system's light or dark setting until one is chosen. */
  get color() { return this.chosen ?? (dark.matches ? DUSK : DAY); }

  choose(color) {
    this.chosen = color;
    try {
      if (color) localStorage.setItem(KEY, color);
      else localStorage.removeItem(KEY);
    } catch { /* storage can be switched off */ }
    this.apply();
  }

  apply() {
    const {color} = this, root = document.documentElement;
    root.dataset.theme = lit(color) > .24 ? 'light' : 'dark';
    root.style.setProperty('--paper', color);
    root.style.setProperty('--paper-lit', this.stops[0]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    this.dispatchEvent(new Event('change'));
  }

  /** The glow behind the person: middle and edge. */
  get stops() { return [mix(this.color, '#ffffff', lit(this.color) > .24 ? .34 : .13), mix(this.color, '#ffffff', 0)]; }

  /** Draws the backdrop into a picture the way the page shows it. */
  paint(context, w, h) {
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, this.stops[0]);
    glow.addColorStop(1, this.stops[1]);
    context.fillStyle = this.stops[1];
    context.fillRect(0, 0, w, h);
    context.save();
    context.translate(w / 2, h * .42);
    context.scale(h * .5, h * .62);
    context.fillStyle = glow;
    context.fillRect(-w / h * 2, -2, w / h * 4, 4);
    context.restore();
  }
}
