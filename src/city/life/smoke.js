// Thin smoke from some of the chimneys, blown along by the same wind that is heard in the leaves.
import * as THREE from 'three/webgpu';
import {attribute, cameraViewMatrix, cameraWorldMatrix, normalize, positionGeometry, sin, uv, varying, vec2, vec4} from 'three/tsl';
import {buildHouse, designOf} from '../world/house.js';
import {Shape} from '../world/shape.js';

const PUFFS = 14, LIFE = 8, FAR = 170;

/** The mouth of the chimney of a house with a hip roof: [x, y, z]. Nothing on such a house is higher, so its simple version is built and the highest corners are taken. */
export function chimney(plot, ground) {
  const out = {solid: new Shape(8000), cut: new Shape(4), glows: [], solids: []}; buildHouse(plot, ground, out, false);
  const {positions: p} = out.solid.done(); let top = -Infinity, n = 0; const at = [0, 0];
  for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]);
  for (let i = 0; i < p.length; i += 3) if (p[i + 1] > top - .01) { at[0] += p[i]; at[1] += p[i + 2]; n++; }
  return [at[0] / n, top, at[1] / n];
}

/** Which plots have a fire: some of them, and more in the evening and the morning. */
export const burns = (plot, hour) => { const luck = plot.seed % 97 / 97; return luck < (hour > 17 || hour < 9 ? .42 : .14); };

export class Smoke {
  constructor(city, most = 5) {
    const {plan} = city, g = new THREE.InstancedBufferGeometry(), flat = new THREE.PlaneGeometry(1, 1), data = new Float32Array(most * PUFFS * 8), buffer = new THREE.InstancedInterleavedBuffer(data, 8, 1);
    g.setIndex(flat.index); g.setAttribute('position', flat.attributes.position); g.setAttribute('normal', flat.attributes.normal); g.setAttribute('uv', flat.attributes.uv); buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('puff', new THREE.InterleavedBufferAttribute(buffer, 2, 4));
    const m = new THREE.MeshLambertNodeMaterial({transparent: true, depthWrite: false}), spot = attribute('spot', 'vec4'), puff = varying(attribute('puff', 'vec2')), side = (x, y) => cameraWorldMatrix.mul(vec4(x, y, 0, 0)).xyz;
    m.positionNode = spot.xyz.add(side(positionGeometry.x, positionGeometry.y).mul(spot.w)); // always turned to the viewer
    m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz); // as bright as what lies open to the sky
    const c = uv().sub(.5).mul(2), q = c.add(vec2(sin(c.y.mul(3.1).add(puff.y.mul(9))), sin(c.x.mul(2.7).add(puff.y.mul(17)))).mul(.22)), rag = sin(q.x.mul(5).add(puff.y.mul(31))).mul(sin(q.y.mul(4.3).add(puff.y.mul(13)))).mul(.3).add(.7);
    m.colorNode = vec4(.62, .63, .65, q.dot(q).oneMinus().clamp(0, 1).pow(1.6).mul(rag).mul(puff.x));
    Object.assign(this, {city, most, data, buffer, ground: (x, z) => plan.land.height(x, z) + .14, houses: null, near: [], look: 0, mouths: new Map(), mesh: Object.assign(new THREE.Mesh(g, m), {name: 'smoke', frustumCulled: false, visible: false, renderOrder: 3})});
  }

  /** The nearest fires; at most one chimney is worked out at a time. */
  choose(eye) {
    const {plan, clock} = this.city;
    this.houses ??= plan.plots.filter(p => designOf(p).style?.roof === 'hip').map(p => ({plot: p, x: p.poly.reduce((s, q) => s + q[0], 0) / p.poly.length, z: p.poly.reduce((s, q) => s + q[1], 0) / p.poly.length}));
    const list = this.houses.filter(h => burns(h.plot, clock.hour) && Math.hypot(h.x - eye.x, h.z - eye.z) < FAR).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)).slice(0, this.most);
    const news = list.find(h => !this.mouths.has(h.plot)); if (news) this.mouths.set(news.plot, chimney(news.plot, this.ground));
    this.near = list.filter(h => this.mouths.has(h.plot));
  }

  /** wind: 0..1 */
  update(dt, eye, wind) {
    if ((this.look -= dt) < 0) { this.look = .6; this.choose(eye); }
    const {near, mesh, data, buffer} = this, t = this.city.clock.time, g = mesh.geometry; let n = 0;
    for (const {plot} of near) {
      const [x, y, z] = this.mouths.get(plot);
      for (let k = 0; k < PUFFS; k++) {
        const own = t / LIFE + k / PUFFS + plot.seed % 13, age = own % 1, turn = Math.floor(own) * 7.3 + k * 3.1 + plot.seed % 31, blown = age * age * (5 + 5 * wind);
        data.set([x + blown * .82 + Math.sin(turn) * age * .45, y + .1 + age * 5.2 - age * age * 1.4, z + blown * .57 + Math.cos(turn * 1.7) * age * .45, .55 + age * 3.2, .68 * Math.min(1, age * 12) * (1 - age) ** 1.5, turn % 6.28, 0, 0], n++ * 8);
      }
    }
    g.instanceCount = n; mesh.visible = n > 0; if (n) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * 8); buffer.needsUpdate = true; }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
