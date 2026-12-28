// Names and spoken words over the heads of people.
import * as THREE from 'three/webgpu';
import {plainText, SAY} from '../net/wire.js';
import {h} from './parts.js';

const P = new THREE.Vector3(), LAST = 6.5, FAR = 60; // seconds that words stay, metres at which names are still shown

export class Labels {
  constructor(city) {
    Object.assign(this, {city, node: h('div.labels', {'aria-hidden': 'true'}), shown: new Map(), own: null});
    this.stops = [city.on('said', text => { this.own = {text: plainText(text, SAY), until: performance.now() + 1000 * this.span(text)}; })];
  }
  /** Long words stay longer. */
  span(text) { return LAST + [...text].length * .05; }

  list() {
    const {city, own} = this, {people, play} = city, out = people?.labels?.() ?? [];
    if (own && own.until > performance.now() && people?.me) { const {x, y, z} = play.at; out.push({id: 'me', name: null, at: [x, y + (people.me.human?.figure?.height ?? 1.72) * (play.state === 'walk' ? 1 : .8) + .2, z], text: own.text, far: 0, seen: true}); }
    return out;
  }

  update(w, hi) {
    const {camera} = this.city, here = new Set();
    if (this.hidden) { this.node.hidden = true; return; }
    this.node.hidden = false;
    for (const {id, name, at, text, far, seen} of this.list()) {
      if (far > FAR || !seen) continue; // nobody is given away behind a wall
      P.set(...at).project(camera);
      if (P.z > 1 || P.z < -1 || Math.abs(P.x) > 1.15 || Math.abs(P.y) > 1.2) continue;
      here.add(id);
      let one = this.shown.get(id);
      if (!one) { one = {node: h('div.label-over', h('p.words-over', {dir: 'auto', hidden: true}), h('p.name-over', {dir: 'auto'}))}; this.shown.set(id, one); this.node.append(one.node); }
      const words = text ?? null, [bubble, tag] = one.node.children;
      if (one.name !== name) { one.name = name; tag.textContent = name ?? ''; tag.hidden = !name; }
      if (one.text !== words) { one.text = words; bubble.textContent = words ?? ''; bubble.hidden = !words; one.half = words ? bubble.offsetWidth / 2 + 8 : 0; }
      const k = Math.max(.72, Math.min(1, 9 / Math.max(9, far + 1))), fade = Math.min(1, (FAR - far) / 12);
      const x = (P.x + 1) / 2 * w, off = one.half ? Math.max(one.half * k - x, Math.min(0, w - one.half * k - x)) / k : 0; // words stay on the screen when the head is at its edge
      if (one.off !== off) { one.off = off; bubble.style.setProperty('--off', `${off.toFixed(1)}px`); }
      one.node.style.transform = `translate(${x.toFixed(1)}px, ${((1 - P.y) / 2 * hi).toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`;
      one.node.style.opacity = fade.toFixed(2); one.node.style.zIndex = Math.round(1000 - far);
    }
    for (const [id, {node}] of this.shown) if (!here.has(id)) { node.remove(); this.shown.delete(id); }
  }
  dispose() { this.stops.forEach(f => f()); this.node.remove(); }
}
