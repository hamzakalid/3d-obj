// What moves among the sights: the big wheel with its cabins, the lamp of the lighthouse with its two arms of light, the water of the fountain.
// Everything follows the time that all players share.
import * as THREE from 'three/webgpu';
import {meshOf} from '../surface-material.js';
import {LAMP} from './lighthouse.js';
import {drops} from './materials.js';
import {COUNT, wheelAt, AXLE} from './wheel.js';

const M = new THREE.Matrix4();
const TURN = 9; // seconds in which the lighthouse goes round once

export class Moving {
  constructor(sights) {
    const {root, look, city, world} = this.sights = sights, of = id => sights.list.find(s => s.site.id === id), up = (arrays, material, name) => { const mesh = meshOf(arrays, material); mesh.name = name; Object.assign(mesh, {matrixAutoUpdate: true, castShadow: true, receiveShadow: true}); root.add(mesh); return mesh; };
    const light = of('lighthouse'), fountain = of('fountain'), wheel = of('wheel');
    if (light) {
      const {at, y} = light.site; this.lens = up(light.made.parts.lens, look.paint, 'lens'); this.lens.position.set(at[0], y + LAMP, at[1]);
      this.beam = new THREE.Mesh(arms(), look.beam); Object.assign(this.beam, {name: 'beam', renderOrder: 5}); this.beam.position.copy(this.lens.position); root.add(this.beam);
    }
    if (wheel) {
      const {site: {at, turn, y}, made: {parts}} = wheel; this.wheel = sights.wheel = wheelAt(wheel.site);
      this.rim = up(parts.rim, look.paint, 'rim'); this.rim.position.set(at[0], y + AXLE, at[1]); this.rim.rotation.set(0, turn, 0, 'YXZ');
      this.cabins = new THREE.InstancedMesh(meshOf(parts.cabin, look.coats).geometry, look.coats, COUNT); Object.assign(this.cabins, {name: 'cabins', castShadow: true, receiveShadow: true, frustumCulled: false}); this.cabins.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(this.cabins);
      this.round = 0;
    }
    if (fountain?.made.jets.length) {
      this.fountain = {site: fountain, meshes: [drops(fountain.made.jets, city.level.id === 'low' ? 260 : 620, sights.sun, world.light)]};
      if (fountain.made.parts.jet) { const jet = up(fountain.made.parts.jet, look.jet, 'jets'); jet.renderOrder = 3; jet.castShadow = jet.receiveShadow = false; const {at, y, turn} = fountain.site; jet.position.set(at[0], y, at[1]); jet.rotation.y = turn; this.fountain.meshes.push(jet); }
      root.add(this.fountain.meshes[0]);
    }
  }
  update(time, viewer) {
    if (this.lens) { const a = time % TURN / TURN * 2 * Math.PI; this.lens.rotation.y = this.beam.rotation.y = a; this.beam.visible = this.sights.world.light.night.value > .02; }
    if (this.wheel) {
      const {wheel, rim, cabins} = this; rim.rotation.z = wheel.angle(time);
      for (let i = 0; i < COUNT; i++) { const {at, heading} = wheel.cabin(i, time); cabins.setMatrixAt(i, M.makeRotationY(heading).setPosition(at.x, at.y, at.z)); }
      cabins.instanceMatrix.needsUpdate = true;
      const d = Math.hypot(viewer.x - rim.position.x, viewer.z - rim.position.z);
      if (d < 130 && Math.abs(rim.rotation.z - this.round) > .02) { // its shadow turns with it: only in the rings where it lies
        this.round = rim.rotation.z; this.sights.world.shadows.rings.forEach((r, i, all) => { if (!r.off && r.reach > d - 25 && (!i || all[i - 1].reach < d + 25)) r.dirty = true; });
      }
    }
    if (this.fountain) { const seen = this.sights.away(this.fountain.site, viewer) < 110; for (const m of this.fountain.meshes) m.visible = seen; }
  }
}

/** Two long cones, open at the ends, along +z and -z. */
function arms(long = 150, from = .45, to = 9, sides = 20) {
  const at = [], n = [], uv = [], index = [], slope = (to - from) / long;
  for (const way of [1, -1]) for (let j = 0; j <= 8; j++) for (let i = 0; i <= sides; i++) {
    const k = (j / 8) ** 1.6, a = i / sides * 2 * Math.PI, r = from + (to - from) * k, c = Math.cos(a), s = Math.sin(a), o = at.length / 3;
    at.push(c * r, s * r, way * long * k); n.push(c, s, -way * slope); uv.push(i / sides, k);
    if (j < 8 && i < sides) index.push(o, o + 1, o + sides + 2, o, o + sides + 2, o + sides + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}
