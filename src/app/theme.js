// The colours of the page: light or dark, and the paper that tints the wall behind it.
import {recall, retain} from './storage.js';

const KEY = 'theme', KINDS = ['light', 'dark', 'auto'], DARK = matchMedia('(prefers-color-scheme: dark)');

/** '#rrggbb' -> [red, green, blue], 0 .. 1. */
export const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
/** How much light a colour gives back, 0 .. 1. */
export const lightness = hex => {
  const [r, g, b] = channels(hex).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
/** How well one colour can be read on another, 1 .. 21. */
export const contrast = (a, b) => {
  const [low, high] = [lightness(a), lightness(b)].sort((x, y) => x - y);
  return (high + .05) / (low + .05);
};
const INKS = ['#17191b', '#f4f5f4', '#000000', '#ffffff']; // for words on the paper; colours in between leave no room for softer ones

export class Theme extends EventTarget {
  constructor() {
    super();
    const saved = recall(KEY);
    this.choice = KINDS.includes(saved) ? saved : 'auto';
    this.paper = '#6fb3c4';
    DARK.addEventListener('change', () => this.apply());
    this.apply();
  }

  get dark() { return this.choice === 'dark' || (this.choice === 'auto' && DARK.matches); }

  /** 'light', 'dark' or 'auto': like the device. */
  choose(choice) {
    this.choice = choice;
    retain(KEY, choice);
    this.apply();
  }

  setPaper(color) {
    if (color === this.paper) return;
    this.paper = color;
    this.apply();
  }

  apply() {
    const root = document.documentElement;
    root.dataset.theme = this.dark ? 'dark' : 'light';
    root.style.setProperty('--paper', this.paper);
    root.style.setProperty('--on-paper', INKS.find(ink => contrast(ink, this.paper) >= 4.5));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
    this.dispatchEvent(new Event('change'));
  }
}
