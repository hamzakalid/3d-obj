// A gamepad on the first screen and in the windows: the cross or the left stick moves the focus, A presses, the right stick scrolls.
// In the city itself play/input.js listens to it, and to B and Start, which close a window.
import {nearest} from './boxes.js';

const FIRST = .4, NEXT = .14, A = 0, CROSS = {12: [0, -1], 13: [0, 1], 14: [-1, 0], 15: [1, 0]}; // seconds between steps while it is held
const CAN = 'button, a[href], input, select, summary';

export class PadKeys {
  constructor(ui) { Object.assign(this, {ui, was: [], way: null, wait: 0}); }

  update(dt) {
    const pad = navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard'); if (!pad) return;
    const {ui, was} = this, press = pad.buttons[A]?.pressed && !was[A], [x, y, , scroll = 0] = pad.axes;
    const way = Object.entries(CROSS).find(([i]) => pad.buttons[i]?.pressed)?.[1] ?? (Math.hypot(x, y) < .55 ? null : Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]);
    this.was = pad.buttons.map(b => b.pressed);
    const box = ui.panel?.node ?? ui.first?.node; if (!box) { this.way = way; this.wait = FIRST; return; } // whoever comes in walking does not move the focus
    if (Math.abs(scroll) > .2) box.querySelector('.sheet-body, .pick')?.scrollBy(0, scroll * dt * 900);
    const on = box.contains(document.activeElement) && document.activeElement.matches(CAN) ? document.activeElement : null;
    if (press) (on ?? box.querySelector('button.enamel'))?.click();
    if (!way) { this.way = null; return; }
    const same = this.way && this.way[0] === way[0] && this.way[1] === way[1]; this.wait -= dt;
    if (same && this.wait > 0) return;
    this.wait = same ? NEXT : FIRST; this.way = way;
    if (!on) { (box.querySelector('button.enamel') ?? box.querySelector(CAN))?.focus({focusVisible: true}); return; }
    if (way[0] && this.change(on, document.documentElement.dir === 'rtl' ? -way[0] : way[0])) return;
    const all = [...box.querySelectorAll(CAN)].filter(n => n !== on && !n.disabled && n.checkVisibility({visibilityProperty: true})), place = n => (n.type === 'radio' || n.type === 'checkbox' ? n.closest('label') ?? n : n).getBoundingClientRect();
    all[nearest(place(on), all.map(place), way)]?.focus({focusVisible: true});
  }

  /** Sliders and lists change to the left and right. */
  change(on, by) {
    if (on.type === 'range') { const {min, max, step} = on; on.value = Number(on.value) + by * Math.max(Number(step) || 0, (max - min) / 24); on.dispatchEvent(new Event('input', {bubbles: true})); return true; }
    if (on.localName !== 'select') return false;
    on.selectedIndex = Math.min(on.length - 1, Math.max(0, on.selectedIndex + by)); on.dispatchEvent(new Event('change', {bubbles: true})); return true;
  }
}
