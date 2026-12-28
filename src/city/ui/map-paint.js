// Draws the plan of the town like a printed map, by day and by night. Everything of one colour is one path, so that a whole town is drawn in a few strokes.
import {rtl, said} from './words.js';

const DAY = {
  sea: '#a5c6cc', land: '#e3dac8', sand: '#efdfb1', road: '#fffdf8', pave: '#ece5d8', edge: '#b9ae9b', path: '#f6efdf', wood: '#b08c63', water: '#8fbcc6', tree: '#93ad79', house: '#cdbda3', line: '#8d8069', tower: '#9fb0bb', mark: '#c4261a', ink: '#2b2a27', halo: '#fffdf8',
  ground: {park: '#c6d4a9', sports: '#c6d4a9', old: '#e8d3aa', market: '#f0dfb6', mosque: '#dbe3da', square: '#f4ecdb', museum: '#e2dfd8', towers: '#dde1e2', offices: '#dde1e2', centre: '#ecd9c1'}, other: '#e6dfcf',
  roof: {old: '#cfae78', centre: '#d0a582', towers: '#8fa3b1', offices: '#a6b2b8', houses: '#c79b84', museum: '#b9b5ab'}
};
const NIGHT = {
  sea: '#16252d', land: '#2b2e2f', sand: '#4a4433', road: '#5b5f60', pave: '#35393a', edge: '#1c1f20', path: '#5a584f', wood: '#6e5a44', water: '#1d3a46', tree: '#3a4a35', house: '#4c4a45', line: '#22242a', tower: '#55646f', mark: '#ff7a66', ink: '#f1f3f2', halo: '#1b1e20',
  ground: {park: '#2d3a2a', sports: '#2d3a2a', old: '#3d372a', market: '#48402e', mosque: '#33403f', square: '#434038', museum: '#383a3b', towers: '#30363a', offices: '#30363a', centre: '#3b352f'}, other: '#34373a',
  roof: {old: '#6b5a3d', centre: '#6a5545', towers: '#5b6d7a', offices: '#56626a', houses: '#66504a', museum: '#5c5b57'}
};
export const palette = night => (night ? NIGHT : DAY);
const TREES = {tree: 2.4, bigtree: 3.8, palm: 1.6, pine: 2.4, olive: 1.9, bush: 1};

const ring = (path, line, close = true) => { line.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z))); if (close) path.closePath(); };
const pathOf = (lines, close = true) => { const path = new Path2D(); for (const l of lines) ring(path, l, close); return path; };
const dots = (list, r) => { const path = new Path2D(); for (const t of list) { const k = typeof r === 'function' ? r(t) : r; path.moveTo(t.at[0] + k, t.at[1]); path.arc(t.at[0], t.at[1], k, 0, 7); } return path; };
const groups = (list, by) => { const out = new Map(); for (const i of list) { const k = by(i); if (!out.has(k)) out.set(k, []); out.get(k).push(i); } return [...out]; };

export class MapPaper {
  constructor(plan) {
    this.plan = plan;
    const of = (...kinds) => plan.things.filter(t => kinds.includes(t.kind));
    this.coast = pathOf([plan.coast]); this.kerbs = pathOf(plan.islands.map(i => i.kerb)); this.ring = pathOf([plan.coastRing]);
    this.beach = pathOf([[...plan.beach, ...[...plan.beach].reverse().map(([x, z]) => [x, z + 90])]]);
    this.grounds = groups(plan.blocks, b => b.use).map(([use, list]) => [use, pathOf(list.map(b => b.poly))]);
    this.houses = groups(plan.plots, p => p.use).map(([use, list]) => [use, pathOf(list.map(p => p.poly))]);
    this.towers = pathOf(plan.plots.filter(p => p.tower).map(p => p.tower));
    this.lake = pathOf([plan.lake]);
    this.paths = groups([...plan.paths, {line: plan.coastPath, half: 1.4}], p => p.half).map(([half, list]) => [half, pathOf(list.map(p => p.line), false)]);
    this.piers = groups(plan.piers, p => p.half).map(([half, list]) => [half, pathOf(list.map(p => [p.from, p.to]), false)]);
    this.trees = dots(plan.things.filter(t => TREES[t.kind]), t => TREES[t.kind] * (t.scale ?? 1));
    this.stalls = dots(of('stall', 'kiosk', 'parasol'), 1.5);
    this.fountain = dots(of('fountain'), 6); this.mosque = dots(of('mosque'), 9); this.museum = dots(of('museum'), 19); this.round = dots(of('wheel', 'lighthouse', 'pavilion'), t => ({wheel: 11, lighthouse: 5, pavilion: 5})[t.kind]);
    this.pitch = of('pitch').map(t => t.at);
  }

  /**
   * g: a 2D context; view: MapView; ratio: device pixels per pixel; night: true for the dark map.
   * upto: how much of it is there while the town loads: 0 lines only, 1 land and sea, 2 streets, 3 houses, 4 everything.
   */
  draw(g, view, {ratio = 1, night = false, upto = 4, clear = true} = {}) {
    const c = palette(night), s = view.scale * ratio, thin = Math.max(.12, 1 / s), fill = (path, color) => { g.fillStyle = color; g.fill(path); }, line = (path, color, wide = thin) => { g.strokeStyle = color; g.lineWidth = wide; g.stroke(path); };
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (clear) { g.fillStyle = upto ? c.sea : c.halo; g.fillRect(0, 0, g.canvas.width, g.canvas.height); }
    g.setTransform(s, 0, 0, s, (view.w / 2 - view.x * view.scale) * ratio, (view.h / 2 - view.z * view.scale) * ratio);
    g.lineJoin = 'round'; g.lineCap = 'butt';
    if (upto > 0) { fill(this.coast, c.land); g.save(); g.clip(this.coast); fill(this.beach, c.sand); g.restore(); }
    line(this.coast, c.edge, Math.max(thin, .5));
    if (upto > 1) { fill(this.ring, c.road); fill(this.kerbs, c.pave); for (const [use, path] of this.grounds) fill(path, c.ground[use] ?? c.other); } else for (const [, path] of this.grounds) line(path, c.edge);
    if (view.scale > .7) line(this.kerbs, c.edge); else if (upto < 2) line(this.kerbs, c.edge);
    if (upto > 1) { for (const [half, path] of this.paths) line(path, c.path, Math.max(thin, half * 2)); for (const [half, path] of this.piers) line(path, c.wood, Math.max(1.4 * thin, half * 2)); fill(this.lake, c.water); }
    line(this.lake, c.edge);
    if (upto > 2) {
      for (const [use, path] of this.houses) fill(path, c.roof[use] ?? c.house);
      if (view.scale > .9) for (const [, path] of this.houses) line(path, c.line, Math.max(.16, .8 / s));
      fill(this.towers, c.tower); line(this.towers, c.line);
    } else for (const [, path] of this.houses) line(path, c.edge);
    if (upto > 3) {
      if (view.scale > .5) { g.globalAlpha = .75; fill(this.trees, c.tree); g.globalAlpha = 1; }
      if (view.scale > 1.4) fill(this.stalls, c.wood);
      for (const p of [this.fountain, this.round]) { fill(p, c.water); line(p, c.line); }
      for (const p of [this.mosque, this.museum]) { fill(p, c.tower); line(p, c.line); }
      for (const [x, z] of this.pitch) { g.strokeStyle = c.halo; g.lineWidth = Math.max(thin, .4); g.strokeRect(x - 26, z - 17, 52, 34); g.beginPath(); g.arc(x, z, 6, 0, 7); g.moveTo(x, z - 17); g.lineTo(x, z + 17); g.stroke(); }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The names of the streets, along them, wherever there is room. */
  names(g, view, {ratio = 1, night = false, font}) {
    const c = palette(night), px = Math.min(15, 9 + view.scale * 1.6), arabic = rtl(), drawn = new Map();
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.font = `${arabic ? 500 : 600} ${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = arabic ? 'rtl' : 'ltr'; g.lineJoin = 'round'; g.lineWidth = 3.4; g.strokeStyle = c.halo; g.fillStyle = c.ink;
    for (const s of this.plan.streets) {
      const text = said(s), wide = g.measureText(text).width, long = s.length * view.scale; if (long < wide + 16 || s.half * 2 * view.scale < px * .5 && view.scale < 1.3) continue;
      const [ax, az] = s.line[0], [bx, bz] = s.line.at(-1), mid = s.line[Math.floor(s.line.length / 2)], [x, y] = view.toScreen(mid[0], mid[1]);
      if (x < -40 || y < -40 || x > view.w + 40 || y > view.h + 40) continue;
      const near = drawn.get(text) ?? []; if (near.some(([u, v]) => Math.hypot(u - x, v - y) < Math.max(360, wide * 3))) continue;
      drawn.set(text, [...near, [x, y]]);
      let turn = Math.atan2(bz - az, bx - ax); if (turn > Math.PI / 2 + .01) turn -= Math.PI; if (turn < -Math.PI / 2 + .01) turn += Math.PI;
      g.save(); g.translate(x, y); g.rotate(turn); g.strokeText(text, 0, 1); g.fillText(text, 0, 1); g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
