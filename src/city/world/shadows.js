// Shadows of the one sun, in rings around the viewer: a sharp small one drawn every frame, and wider ones that are only drawn again
// when the viewer has walked on or the sun has moved. Their pictures move in whole pixels, so edges stand still while one walks.
import * as THREE from 'three/webgpu';
import {Fn, If, abs, dot, float, floor, lightShadowMatrix, max, normalWorldGeometry, positionWorld, property, reference, renderGroup, shadowPositionWorld, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4} from 'three/tsl';

/** 0 on what throws no shadow on itself, as the ground does (see surface-material.js): there nothing has to be lifted off, and shadows begin right at the feet. A material says it with `ownShade`. */
const LIFT = property('float', 'shadowLift');
const FAR_OFF = 5, DEEP = 899; // metres from which on what throws a shadow has soft edges; between the planes of the light's camera

/** One ring: its picture is made by three.js, but it is read in a way of our own, without grain: smooth weights over 3 x 3 pixels, and over many more for the shadows of roofs and crowns, whose edges are as soft as they are far away. */
class RingMap extends THREE.ShadowNode {
  static get type() { return 'RingMap'; }
  constructor(source, s, ring) { super(source, s); this.ring = ring; }

  setupShadowCoord(builder) {
    // Off the surface by what one pixel of the map can be wrong, no more: seen at a flat angle that is much, face to face nothing.
    const N = normalWorldGeometry, slant = sqrt(max(float(1).sub(dot(N, this.ring.toLight).pow(2)), 0)), away = this.ring.texel.mul(slant.mul(1.35).add(.25)).add(.004).mul(LIFT);
    const at = lightShadowMatrix(this.light).mul(vec4(shadowPositionWorld.add(N.mul(away)), 1)).xyz;
    return vec3(at.x, at.y.oneMinus(), at.z.sub(LIFT.mul(this.ring.texel).mul(.5).add(.006).div(DEEP)));
  }

  setupShadowFilter(builder, {depthTexture, shadowCoord: c, shadow: s}) {
    const size = reference('mapSize', 'vec2', s).setGroup(renderGroup), {soft} = this.ring, read = (at, z) => texture(depthTexture, at).compare(z);
    /** 3 x 3 pixels with smooth weights out of four readings. */
    const small = z => {
      const p = c.xy.mul(size), base = floor(p.add(.5)).toVar(), t = p.add(.5).sub(base).toVar(), from = base.sub(.5), a = vec2(3).sub(t.mul(2)).toVar(), b = t.mul(2).add(1).toVar(), u = vec2(2).sub(t).div(a).sub(1).toVar(), v = t.div(b).add(1).toVar();
      const at = (x, y) => read(from.add(vec2(x, y)).div(size), z);
      return a.x.mul(a.y).mul(at(u.x, u.y)).add(b.x.mul(a.y).mul(at(v.x, u.y))).add(a.x.mul(b.y).mul(at(u.x, v.y))).add(b.x.mul(b.y).mul(at(v.x, v.y))).div(16);
    };
    const inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(c.z.lessThan(1));
    return Fn(() => {
      const lit = float(1).toVar();
      If(inside, () => {
        lit.assign(small(c.z));
        if (soft) If(this.ring.blur.greaterThan(0), () => {
          // What is far above is read once more, wide; what is near keeps its firm edge: lit = far things wide - what near things add to them.
          const high = c.z.sub(FAR_OFF / DEEP), wide = this.ring.blur, sum = float(0).toVar();
          for (const [x, y, w] of DISC) sum.addAssign(read(c.xy.add(vec2(x, y).mul(wide)), high).mul(w));
          lit.assign(max(sum.sub(max(small(high).sub(lit), 0)), 0));
        });
      });
      return lit;
    })();
  }
}
/** Twelve places in a disc of radius one with their weights, heavier in the middle. */
const DISC = (() => { const all = [...Array(4)].map((_, i) => [i * Math.PI / 2 + .4, .33, 1.1]).concat([...Array(8)].map((_, i) => [i * Math.PI / 4 + .1, .8, .7])), sum = all.reduce((s, a) => s + a[2], 0); return all.map(([a, r, w]) => [Math.cos(a) * r, Math.sin(a) * r, w / sum]); })();

class Source extends THREE.Object3D { constructor() { super(); this.target = new THREE.Object3D(); this.castShadow = true; } }

export class RingShadows extends THREE.ShadowBaseNode {
  static get type() { return 'RingShadows'; }

  /** rings: [{reach: metres from the viewer, pixels, every: frames between two pictures at most (0: only when needed), blur: metres that edges far above are soft, only for the first}]. */
  constructor(light, viewer, rings) {
    super(light);
    this.viewer = viewer; // an Object3D or anything with .position
    this.across = uniform(new THREE.Vector3(1, 0, 0)).setGroup(renderGroup);
    this.along = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
    this.toLight = new THREE.Vector3(); this.sunward = uniform(this.toLight).setGroup(renderGroup);
    this.frame = 0;
    this.pictures = 0; // how many were drawn, for measuring
    // Always three, so that another level needs no new shaders; one that the level does not have covers nothing.
    this.rings = [0, 1, 2].map(i => {
      const source = new Source(), s = light.shadow.clone();
      Object.assign(s.camera, {near: 1, far: 900}); s.autoUpdate = false; s.bias = s.normalBias = 0;
      source.shadow = s;
      const own = {toLight: this.sunward, texel: uniform(.03).setGroup(renderGroup), blur: uniform(0).setGroup(renderGroup), soft: !i};
      return {source, shadow: s, own, node: new RingMap(source, s, own), wide: uniform(1).setGroup(renderGroup), middle: uniform(new THREE.Vector3()).setGroup(renderGroup)};
    });
    this.tune(rings);
  }

  /** Other rings, for another level. */
  tune(rings) {
    this.rings.forEach((r, i) => {
      const {reach, pixels, every} = rings[i] ?? {reach: .01, pixels: 16, every: 0}, {shadow: s} = r, c = s.camera;
      Object.assign(r, {reach, every, texel: 2 * reach / pixels, off: !rings[i], drawn: null, dirty: true});
      r.wide.value = reach; s.mapSize.set(pixels, pixels); r.own.texel.value = r.texel; r.own.blur.value = (rings[i]?.blur ?? 0) / (2 * reach);
      Object.assign(c, {left: -reach, right: reach, top: reach, bottom: -reach}); c.updateProjectionMatrix();
    });
  }

  /** Something that stands still has changed (a cell was built): draw all rings again. */
  touch() { for (const r of this.rings) r.dirty = true; }

  setup(builder) {
    this.setupShadowPosition(builder);
    return Fn(() => {
      this.setupShadowPosition(builder);
      LIFT.assign(builder.material.ownShade ?? 1);
      const lit = float(1).toVar('ringShadow');
      const from = r => { const d = positionWorld.sub(r.middle); return max(abs(dot(d, this.across)), abs(dot(d, this.along))).div(r.wide); };
      // Each ring fades into the next over its outer quarter, or one would see where the sharp shadows end; beyond the last one all is lit.
      const share = float(1).toVar('ringShare');
      for (const r of this.rings) If(share.greaterThan(.002), () => {
        const t = from(r).toVar();
        If(t.lessThan(.97), () => {
          const part = float(1).sub(smoothstep(.72, .97, t)).mul(share).toVar();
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
