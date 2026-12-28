// The stick under the left thumb and the buttons under the right one. What the fingers do on the picture itself is read by play/input.js.
import {h, icon} from './parts.js';
import {t} from './words.js';

const FOR = { // which buttons there are, the most used nearest to the thumb
  walk: [['jump', 'jump', 'jump']],
  drive: [['brake', 'handbrake', 'jump', true], ['horn', 'horn', 'horn', true], ['view', 'view', 'view']]
};

export class Touch {
  constructor(ui) {
    Object.assign(this, {ui, city: ui.city, kind: null});
    this.knob = h('i'); this.stick = h('div.stick', {'aria-hidden': 'true'}, this.knob); this.buttons = h('div.thumbs');
    this.node = h('div.touch', {hidden: true}, this.stick, this.buttons);
  }
  /** Other buttons for walking than for driving. */
  sync(again = false) {
    const {play} = this.city, kind = FOR[play?.state] ? play.state : null; if (kind === this.kind && !again) return;
    this.kind = kind;
    this.buttons.replaceChildren(...(FOR[kind] ?? []).map(([shape, words, name, hold]) => {
      const down = e => { e.preventDefault(); node.setPointerCapture?.(e.pointerId); node.classList.add('down'); if (hold) play.input.hold(name, true); play.input.press(name); }, up = () => { node.classList.remove('down'); if (hold) play.input.hold(name, false); };
      const node = h('button.thumb', {type: 'button', 'aria-label': t(words), onpointerdown: down, onpointerup: up, onpointercancel: up, onclick: e => { if (e.detail === 0) play.input.press(name); }, oncontextmenu: e => e.preventDefault()}, icon(shape));
      return node;
    }));
  }
  show(on) { this.node.hidden = !on; if (on) this.sync(true); }
  update() {
    if (this.node.hidden) return;
    const {stick} = this.city.play.input, {style} = this.stick;
    this.stick.classList.toggle('held', Boolean(stick));
    if (stick) { style.left = `${stick.x0}px`; style.top = `${stick.y0}px`; this.knob.style.transform = `translate(${stick.x - stick.x0}px, ${stick.y - stick.y0}px)`; } else if (style.left) { style.left = style.top = ''; this.knob.style.transform = ''; }
  }
  dispose() { this.node.remove(); }
}
