// The small round map in the corner: turned so that ahead is up.
import {BOUNDS, MapView, onRound} from './map-view.js';
import {palette} from './map-paint.js';
import {h} from './parts.js';
import {rtl} from './words.js';

const FINE = 1.5; // pixels a metre of the picture that is turned
export const METRES = {foot: 75, car: 150}; // from the middle to the rim

export class Mini {
  constructor(city, paper) { Object.assign(this, {city, paper, canvas: h('canvas'), night: null, reach: METRES.foot, wait: 0}); }

  /** The town once, north up; painted again only when night falls. */
  sheet(night) {
    const [x0, z0, x1, z1] = BOUNDS, w = Math.round((x1 - x0) * FINE), high = Math.round((z1 - z0) * FINE);
    this.night = night; this.town ??= document.createElement('canvas'); this.town.width = w; this.town.height = high;
    this.paper.draw(this.town.getContext('2d', {alpha: false}), new MapView({x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale: FINE, w, h: high}), {night});
  }

  /** marks: [{x, z, kind: 'mark' | 'task' | 'other' | 'car', turn}] */
  draw(marks, night) {
    if (this.night !== night) this.sheet(night);
    const {canvas, city: {play}} = this, side = canvas.clientWidth; if (!side) return;
    const ratio = Math.min(2, devicePixelRatio || 1), px = Math.round(side * ratio), g = canvas.getContext('2d'), c = palette(night), r = side / 2, {at, view, heading} = play, around = view.around, goal = play.state === 'drive' || play.state === 'ride' ? METRES.car : METRES.foot;
    if (canvas.width !== px) canvas.width = canvas.height = px;
    this.reach += (goal - this.reach) * .12;
    const scale = r / this.reach;
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, side, side);
    g.save(); g.beginPath(); g.arc(r, r, r - 1, 0, 7); g.clip(); g.fillStyle = c.sea; g.fillRect(0, 0, side, side);
    g.translate(r, r); g.rotate(around + Math.PI); g.scale(scale / FINE, scale / FINE); g.drawImage(this.town, (BOUNDS[0] - at.x) * FINE, (BOUNDS[1] - at.z) * FINE); g.restore();
    g.save(); g.translate(r, r);
    for (const m of [...marks].sort((a, b) => (a.kind === 'car' ? 0 : 1) - (b.kind === 'car' ? 0 : 1))) {
      const [x, y, out] = onRound(m, at, around, scale, r - (m.kind === 'other' ? 6 : 9));
      if (m.kind === 'car') { if (out) continue; g.save(); g.translate(x, y); g.rotate(around + Math.PI - m.turn); g.fillStyle = c.line; g.fillRect(-1.6, -3, 3.2, 6); g.restore(); }
      else if (m.kind === 'other') { if (out && Math.hypot(m.x - at.x, m.z - at.z) > 250) continue; g.beginPath(); g.arc(x, y, out ? 3 : 4.2, 0, 7); g.fillStyle = '#1c6ea4'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.stroke(); }
      else if (m.kind === 'task') { g.beginPath(); g.arc(x, y, 6, 0, 7); g.lineWidth = 5; g.strokeStyle = c.halo; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = c.mark; g.stroke(); }
      else { g.beginPath(); for (const s of [1, -1]) { g.moveTo(x - 5, y - 5 * s); g.lineTo(x + 5, y + 5 * s); } g.lineCap = 'round'; g.lineWidth = 5.5; g.strokeStyle = c.halo; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = c.mark; g.stroke(); }
    }
    // North, on the rim
    const [nx, ny] = onRound({x: at.x, z: at.z - 1e4}, at, around, scale, r - 9);
    g.font = '700 11px "Anybody Variable", Alexandria, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = c.halo; g.fillStyle = c.ink; const north = rtl() ? 'ش' : 'N'; g.strokeText(north, nx, ny + .5); g.fillText(north, nx, ny + .5);
    // The player: an arrow that points where they look
    g.rotate(around - heading); g.beginPath(); g.moveTo(0, -8); g.lineTo(5.6, 6.4); g.lineTo(0, 3.4); g.lineTo(-5.6, 6.4); g.closePath(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#c4261a'; g.fill();
    g.restore();
  }
}
