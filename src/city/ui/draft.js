// While the town loads: its map on the table, drawn in pencil first and coloured in as the parts of the town arrive, with whoever was picked standing on the square.
import {MapPaper} from './map-paint.js';
import {MapView} from './map-view.js';
import {figureOf, h} from './parts.js';

const SIDE = 1500, SCALE = 4.6; // pixels of the sheet, pixels a metre

export class Draft {
  constructor(city, paper) {
    const [x, z] = city.plan.spawn, side = Math.min(SIDE, 1.5 * Math.max(innerWidth, innerHeight));
    Object.assign(this, {paper: paper ?? new MapPaper(city.plan), upto: 0, side, view: new MapView({w: side, h: side, scale: SCALE}).look(x, z), who: null, high: 500});
    this.canvas = h('canvas'); this.table = h('div.table', this.canvas); this.node = h('div.draft', {'aria-hidden': 'true'}, this.table);
    this.draw();
  }
  /** upto: how much of the town is there, see MapPaper.draw. */
  show(upto) { if (upto > this.upto) { this.upto = upto; this.draw(); } }
  draw() {
    const {canvas, view, side} = this, ratio = Math.min(1.5, devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(side * ratio); canvas.style.width = canvas.style.height = `${side}px`;
    this.paper.draw(canvas.getContext('2d'), view, {ratio, night: document.documentElement.dataset.hour === 'night', upto: this.upto});
  }
  /** Where somebody stands: x, y of the feet in the window, high: pixels. */
  place(x, y, high) { this.node.style.setProperty('--fx', `${x}px`); this.node.style.setProperty('--fy', `${y}px`); if (Math.abs(high - this.high) > 1) { this.high = high; this.stand(this.who); } }
  /** i: number in WHO, or null for somebody without a picture. */
  stand(i) { const fresh = i !== this.who; this.who = i; this.figure?.remove(); this.figure = i === null ? null : figureOf(i, this.high); if (this.figure) { this.figure.classList.toggle('new', fresh); this.node.append(this.figure); } }
  /** Makes way for the town itself. */
  leave() { if (this.gone) return; this.gone = true; this.node.classList.add('gone'); setTimeout(() => { this.node.remove(); this.canvas.width = this.canvas.height = 0; }, 1000); }
}
