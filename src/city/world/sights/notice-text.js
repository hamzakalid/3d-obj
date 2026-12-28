// What the boards at the places say, painted on one picture: only the nearest board can be read, so only that one is written on.
import * as THREE from 'three/webgpu';
import {texture, uv} from 'three/tsl';
import {PANEL, buildNotices, noticesOf} from './notices.js';

const WIDE = 1024, HIGH = Math.round(WIDE * PANEL.high / PANEL.wide / 4) * 4, SEEN = 45; // metres from which one could make out that something is written there
const FACE = {en: '"City Anybody", sans-serif', ar: '"City Alexandria", sans-serif'}, INK = '#1f3335', TITLE = '#1f5a60', PAPER = '#f3ecdc', LINE = '#c58b45';

/** Words of a text in lines no wider than `most`. */
function lines(g, text, most) {
  const out = ['']; for (const word of text.split(' ')) { const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (out.at(-1) && g.measureText(longer).width > most) out.push(word); else out[out.length - 1] = longer; }
  return out;
}

/** English on the left, Arabic on the right, each read in its own direction. */
export function write(g, {name, text}) {
  const edge = 56, gap = 44, column = (WIDE - 2 * edge - gap) / 2, top = 190, room = HIGH - top - 40;
  g.fillStyle = PAPER; g.fillRect(0, 0, WIDE, HIGH); g.fillStyle = LINE; g.fillRect(edge, 142, WIDE - 2 * edge, 5); g.fillRect(WIDE / 2 - 1.5, top, 3, room);
  g.textBaseline = 'alphabetic';
  for (const [tongue, x, align, direction] of [['en', edge, 'left', 'ltr'], ['ar', WIDE - edge, 'right', 'rtl']]) {
    Object.assign(g, {textAlign: align, direction, fillStyle: TITLE}); let size = 70; do g.font = `650 ${size}px ${FACE[tongue]}`; while (g.measureText(name[tongue]).width > column && (size -= 2) > 20);
    g.fillText(name[tongue], x, 108);
    g.fillStyle = INK; size = 74; let rows; do { g.font = `450 ${size}px ${FACE[tongue]}`; rows = lines(g, text[tongue], column); } while ((rows.length * size * 1.3 > room || rows.some(r => g.measureText(r).width > column)) && (size -= 2) > 20); // as large as there is room for
    rows.forEach((row, i) => g.fillText(row, x, top + size * (.9 + i * 1.3)));
  }
}

export class Notices {
  constructor(sights) {
    const {city, world: {light, materials}} = sights, list = this.list = noticesOf(city.plan, sights.list.map(s => s.site), (x, z) => city.solids.floor(x, z, city.plan.ground(x, z) + .5)), made = buildNotices(list);
    sights.put(made.solid, materials.surface, 'notices'); made.solids.forEach(s => city.solids.add({...s, tag: 'notice'}));
    const canvas = Object.assign(document.createElement('canvas'), {width: WIDE, height: HIGH}), map = this.map = Object.assign(new THREE.CanvasTexture(canvas), {colorSpace: THREE.SRGBColorSpace, anisotropy: 4}), m = new THREE.MeshStandardNodeMaterial({roughness: .55});
    this.g = canvas.getContext('2d'); m.colorNode = texture(map, uv()); m.emissiveNode = texture(map, uv()).rgb.mul(light.night).mul(.5); m.name = 'words on boards'; // a small lamp of their own at night
    this.sheet = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(PANEL.wide, PANEL.high), m), {name: 'notice', visible: false, receiveShadow: true}); sights.root.add(this.sheet);
  }

  update({x, z}) {
    let best = null, near = SEEN; for (const n of this.list) { const d = Math.hypot(n.x - x, n.z - z); if (d < near) { near = d; best = n; } }
    this.sheet.visible = !!best; if (!best || best === this.shown) return;
    const {sheet} = this, off = .021; this.shown = best; write(this.g, best); this.map.needsUpdate = true;
    sheet.position.set(best.x + Math.sin(best.heading) * off, best.y + PANEL.from + PANEL.high / 2, best.z + Math.cos(best.heading) * off); sheet.rotation.y = best.heading;
  }
  dispose() { this.map.dispose(); this.sheet.material.dispose(); }
}
