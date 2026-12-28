// Shadows of the one sun, in rings around the viewer: a sharp small one drawn every frame, and wider ones that are only drawn again
// when the viewer has walked on or the sun has moved. Their pictures move in whole pixels, so edges stand still while one walks.
import * as THREE from 'three/webgpu';
import {Fn, If, abs, dot, float, max, positionWorld, renderGroup, shadow, smoothstep, uniform} from 'three/tsl';

class Source extends THREE.Object3D { constructor() { super(); this.target = new THREE.Object3D(); this.castShadow = true; } }

export class RingShadows extends THREE.ShadowBaseNode {
  static get type() { return 'RingShadows'; }

  /** rings: [{reach: metres from the viewer, pixels, every: frames between two pictures at most (0: only when needed)}]. */
  constructor(light, viewer, rings) {
    super(light);
    this.viewer = viewer; // an Object3D or anything with .position
    this.across = uniform(new THREE.Vector3(1, 0, 0)).setGroup(renderGroup);
    this.along = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
    this.toLight = new THREE.Vector3();
    this.frame = 0;
    this.pictures = 0; // how many were drawn, for measuring
    // Always three, so that another level needs no new shaders; one that the level does not have covers nothing.
    this.rings = [0, 1, 2].map(i => {
      const source = new Source(), s = light.shadow.clone();
      Object.assign(s.camera, {near: 1, far: 900}); s.autoUpdate = false; s.bias = -.00004 * (1 + i * 2); s.radius = i ? 1.6 : 2;
      source.shadow = s;
      return {source, shadow: s, node: shadow(source, s), wide: uniform(1).setGroup(renderGroup), middle: uniform(new THREE.Vector3()).setGroup(renderGroup)};
    });
    this.tune(rings);
  }

  /** Other rings, for another level. */
  tune(rings) {
    this.rings.forEach((r, i) => {
      const {reach, pixels, every} = rings[i] ?? {reach: .01, pixels: 16, every: 0}, {shadow: s} = r, c = s.camera;
      Object.assign(r, {reach, every, texel: 2 * reach / pixels, off: !rings[i], drawn: null, dirty: true});
      r.wide.value = reach; s.mapSize.set(pixels, pixels); s.normalBias = .012 + r.texel * 1.1;
      Object.assign(c, {left: -reach, right: reach, top: reach, bottom: -reach}); c.updateProjectionMatrix();
    });
  }

  /** Something that stands still has changed (a cell was built): draw all rings again. */
  touch() { for (const r of this.rings) r.dirty = true; }

  setup(builder) {
    this.setupShadowPosition(builder);
    return Fn(() => {
      this.setupShadowPosition(builder);
      const lit = float(1).toVar('ringShadow');
      const from = r => { const d = positionWorld.sub(r.middle); return max(abs(dot(d, this.across)), abs(dot(d, this.along))).div(r.wide); };
      // Each ring fades into the next over its outer tenth; beyond the last one all is lit.
      const share = float(1).toVar('ringShare');
      for (const r of this.rings) If(share.greaterThan(.002), () => {
        const t = from(r).toVar();
        If(t.lessThan(.97), () => {
          const part = float(1).sub(smoothstep(.86, .97, t)).mul(share).toVar();
          lit.subAssign(part.mul(float(1).sub(r.node)));
          share.subAssign(part);
        });
      });
      return lit;
    })();
  }

  /** Call once a frame, after the viewer has moved and before the picture is drawn. (As updateBefore() of the node it ran after the shadow maps were drawn, and everything lagged one picture behind.) */
  update() {
    this.frame++;
    const {light, toLight} = this, dir = _v.copy(light.position).sub(light.target.position).normalize(), turned = toLight.angleTo(dir);
    if (toLight.lengthSq() === 0 || turned > .0035) { // the sun moves in steps of a fifth of a degree
      toLight.copy(dir);
      _m.lookAt(dir, _zero, Math.abs(dir.y) > .99 ? _x : THREE.Object3D.DEFAULT_UP);
      this.across.value.setFromMatrixColumn(_m, 0); this.along.value.setFromMatrixColumn(_m, 1);
      this.touch();
    }
    const at = this.viewer.position;
    let wide = false; // of the wide rings one a frame at most, the others wait for their turn: each of them costs as much as the picture itself
    for (const [i, r] of this.rings.entries()) {
      if (r.off && r.drawn) { r.shadow.needsUpdate = false; continue; }
      const moved = r.drawn ? r.drawn.distanceTo(at) : Infinity, due = r.every && this.frame % r.every === 0;
      r.shadow.needsUpdate = r.dirty || due || moved > r.reach * .12;
      if (!r.shadow.needsUpdate) continue;
      if (i && wide && moved < r.reach * .5) { r.dirty = true; r.shadow.needsUpdate = false; continue; }
      wide ||= i > 0; r.dirty = false; (r.drawn ??= new THREE.Vector3()).copy(at); this.pictures++;
      // The middle in whole pixels of the map, seen from the light.
      const step = r.texel * 8, a = Math.round(at.dot(this.across.value) / step) * step, b = Math.round(at.dot(this.along.value) / step) * step, c = at.dot(toLight);
      r.middle.value.copy(this.across.value).multiplyScalar(a).addScaledVector(this.along.value, b).addScaledVector(toLight, c);
      r.source.position.copy(r.middle.value).addScaledVector(toLight, 450);
      r.source.target.position.copy(r.middle.value);
      r.source.updateMatrixWorld(); r.source.target.updateMatrixWorld();
    }
  }
}
const _v = new THREE.Vector3(), _zero = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _m = new THREE.Matrix4();

/** Gives the sun these shadows. */
export function ringShadows(light, viewer, rings) {
  const node = new RingShadows(light, viewer, rings);
  light.castShadow = true;
  light.shadow.shadowNode = node;
  return node;
}
