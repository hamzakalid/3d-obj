// What drifts through the air: leaves under the trees, butterflies over the grass by day, fireflies at night. All of them are the same small blade, folded along
// its middle: a leaf keeps its fold, a butterfly beats with it, a firefly only shines.
import * as THREE from 'three/webgpu';
import {Fn, attribute, mix, normalLocal, positionGeometry, smoothstep, varying, vec3, vec4} from 'three/tsl';

const HALF = 14, A = 13, TAU = Math.PI * 2; // steps along a blade, numbers for each
const GREENS = [[.16, .2, .035], [.24, .2, .04], [.3, .2, .035], [.27, .13, .03], [.12, .17, .04], [.2, .11, .035]], WINGS = [[.75, .73, .62], [.8, .5, .05], [.22, .33, .62], [.7, .27, .05]];
const CROWN = {tree: [2, 3.1, 5.2], bigtree: [4, 3.6, 7.5]}; // how wide, and from where to where leaves come loose

/** Half widths along the blade: of a leaf, and of a butterfly. */
const leaf = t => .3 * Math.sin(Math.PI * t ** .8) ** .8;
/** Outline of a wing pair, from the tail to the head: [outwards, ahead]. The fore wing reaches out and forward, the hind wing is round. */
const WING = [[.04, -.34], [.2, -.5], [.4, -.52], [.55, -.42], [.6, -.26], [.55, -.1], [.52, 0], [.66, .04], [.8, .16], [.9, .34], [.93, .5], [.84, .56], [.56, .48], [.26, .32], [.04, .2]];
function blade() {
  const p = [], w = [], index = [], g = new THREE.InstancedBufferGeometry();
  for (let i = 0; i <= HALF; i++) for (const s of [-1, 0, 1]) { const t = i / HALF, [x, z] = WING[i]; p.push(s * leaf(t), 0, t - .5); w.push(s * x, s, s ? z : -.34 + .54 * t); }
  for (let i = 0; i < HALF; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k, b = a + 3; index.push(a, b, a + 1, a + 1, b, b + 1); }
  g.setIndex(index); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(w, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return g;
}
function material() {
  const m = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: .7}), spot = attribute('spot', 'vec4'), turn = attribute('turn', 'vec3'), fold = attribute('fold', 'vec2'), wing = attribute('wing', 'vec3'), dye = varying(attribute('dye', 'vec4')), w = varying(wing), kind = varying(fold.y);
  /** Rolls, tips and turns: turn = heading, pitch, roll. */
  const round = v => {
    const a = vec3(v.x.mul(turn.z.cos()).sub(v.y.mul(turn.z.sin())), v.x.mul(turn.z.sin()).add(v.y.mul(turn.z.cos())), v.z), b = vec3(a.x, a.y.mul(turn.y.cos()).add(a.z.mul(turn.y.sin())), a.z.mul(turn.y.cos()).sub(a.y.mul(turn.y.sin())));
    return vec3(b.x.mul(turn.x.cos()).add(b.z.mul(turn.x.sin())), b.y, b.z.mul(turn.x.cos()).sub(b.x.mul(turn.x.sin())));
  };
  m.positionNode = Fn(() => {
    const x = mix(positionGeometry.x, wing.x, fold.y), z = mix(positionGeometry.z, wing.z, fold.y), up = fold.x.sin();
    normalLocal.assign(round(vec3(wing.y.mul(up).negate(), fold.x.cos(), 0)));
    return round(vec3(x.mul(fold.x.cos()), x.abs().mul(up), z)).mul(spot.w).add(spot.xyz);
  })();
  // Dark edges and body of a butterfly, the pale rib of a leaf.
  const veins = w.x.abs().mul(9).add(w.z.mul(14)).sin().abs(), dark = smoothstep(.8, .97, w.y.abs().add(w.x.abs().mul(.06))).max(smoothstep(.12, .05, w.y.abs())).max(smoothstep(.12, .02, veins).mul(.5)).max(smoothstep(.74, .84, w.x.abs()).mul(.8)).mul(kind), rib = smoothstep(.12, .02, w.y.abs()).mul(kind.oneMinus()).mul(.35);
  m.colorNode = vec4(mix(dye.rgb, vec3(.02, .017, .015), dark).mul(rib.add(1)), 1);
  m.emissiveNode = vec3(.75, 1, .2).mul(dye.a.max(0));
  return m;
}

export class Flutter {
  /** places: of sound/places.js; floor(x, z): height of the ground; many: 1 at the middle level. */
  constructor(city, places, floor, many = 1) {
    const g = blade(), leaves = Math.round(30 * many), lights = Math.round(36 * many), most = leaves + lights, data = new Float32Array(most * A), buffer = new THREE.InstancedInterleavedBuffer(data, A, 1), take = (name, size, at) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, at));
    buffer.setUsage(THREE.DynamicDrawUsage); take('spot', 4, 0); take('turn', 3, 4); take('fold', 2, 7); take('dye', 4, 9); // place and size | heading, pitch, roll | fold, is it a butterfly | colour, shine
    this.mesh = Object.assign(new THREE.Mesh(g, material()), {name: 'flutter', frustumCulled: false, visible: false, receiveShadow: true});
    Object.assign(this, {city, places, floor, data, buffer, count: 0, leaves: Array.from({length: leaves}, () => ({life: 0, wait: Math.random() * 9})), flies: Array.from({length: 5}, () => ({})), lights: Array.from({length: lights}, () => ({}))});
  }

  put(x, y, z, size, heading, pitch, roll, fold, butterfly, [r, g, b], shine) { this.data.set([x, y, z, size, heading, pitch, roll, fold, butterfly, r, g, b, shine], this.count++ * A); }

  /** at: the player; eye: the camera; wind, rain: 0..1 */
  update(dt, at, eye, wind, rain = 0) {
    const {city: {clock}, mesh, buffer, floor} = this, {hour, time: t} = clock;
    this.count = 0;
    for (const l of this.leaves) this.fall(l, dt, at, wind, t, floor);
    if (rain > .1) { /* they sit under the leaves */ } else if (hour > 8 && hour < 18.5) for (const f of this.flies) this.flit(f, dt, at, floor); else if (hour > 20 || hour < 2) for (const f of this.lights) this.glow(f, dt, at, t, floor, eye);
    mesh.geometry.instanceCount = this.count; mesh.visible = this.count > 0;
    if (this.count) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, this.count * A); buffer.needsUpdate = true; }
  }

  /** A leaf comes loose from a tree near by, sways down, lies a while and is gone. */
  fall(l, dt, at, wind, t, floor) {
    if ((l.life -= dt) <= 0) {
      if ((l.wait -= dt * (.4 + wind * 1.5)) > 0) return;
      l.wait = 1 + Math.random() * 6;
      const a = Math.random() * TAU, r = 3 + Math.random() * 20, trees = this.places.trees.at(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r).filter(q => CROWN[q.kind]), tree = trees[Math.floor(Math.random() * trees.length)];
      if (!tree) return;
      const [wide, low, high] = CROWN[tree.kind], q = Math.random() * TAU, s = tree.scale ?? 1, far = Math.sqrt(Math.random()) * wide * s;
      Object.assign(l, {x: tree.at[0] + Math.sin(q) * far, z: tree.at[1] + Math.cos(q) * far, y: floor(...tree.at) + (low + (high - low) * Math.random()) * s, life: 26 + Math.random() * 14, size: .055 + Math.random() * .04, dye: GREENS[Math.floor(Math.random() * GREENS.length)], h: q, spin: (Math.random() - .5) * 4, p: Math.random() * TAU, fold: .12 + Math.random() * .45, down: false, sink: .75 + Math.random() * .5});
    }
    const ground = floor(l.x, l.z) + .012;
    if (!l.down) {
      const sway = Math.sin(t * 2.6 + l.p); l.y -= l.sink * (.55 + .45 * Math.abs(Math.cos(t * 2.6 + l.p))) * dt; l.h += l.spin * dt;
      l.x += (wind * 1.5 + sway * .7 * Math.sin(l.h)) * dt; l.z += (wind * 1.05 + sway * .7 * Math.cos(l.h)) * dt; l.tip = sway * .7; l.roll = Math.cos(t * 1.9 + l.p) * .8;
      if (l.y <= ground) { l.y = ground; l.down = true; l.life = 9 + Math.random() * 12; }
    } else {
      l.tip *= Math.max(0, 1 - dt * 8); l.roll *= Math.max(0, 1 - dt * 8); l.y = ground;
      if (wind > .82) { const push = (wind - .82) * 5 * (.6 + .4 * Math.sin(t * 7 + l.p)); l.x += push * .82 * dt; l.z += push * .57 * dt; l.h += push * dt * 3; }
    }
    const size = l.size * Math.min(1, l.life * 1.2); this.put(l.x, l.y, l.z, size, l.h, l.tip, l.roll, l.fold, 0, l.dye, 0);
  }

  /** A butterfly: from flower to flower, up and down, never far from the grass. */
  flit(f, dt, at, floor) {
    if (f.x === undefined || Math.hypot(f.x - at.x, f.z - at.z) > 24) {
      const a = Math.random() * TAU, r = 5 + Math.random() * 14, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r; f.x = undefined;
      if ((f.wait = (f.wait ?? Math.random()) - dt) > 0) return; f.wait = .5;
      if (!this.grass(x, z)) return;
      Object.assign(f, {x, z, y: 1, h: a, beat: Math.random() * TAU, turn: 0, goal: 1, size: .045 + Math.random() * .02, dye: WINGS[Math.floor(Math.random() * WINGS.length)], next: 0});
    }
    if ((f.next -= dt) < 0) { f.next = .25 + Math.random() * .7; f.turn = (Math.random() - .5) * 7; f.goal = .35 + Math.random() * 1.1; if (!this.grass(f.x + Math.sin(f.h) * 2, f.z + Math.cos(f.h) * 2)) f.turn = 5; }
    f.h += f.turn * dt; f.beat += TAU * 9.5 * dt; const up = Math.sin(f.beat), ground = floor(f.x, f.z);
    f.x += Math.sin(f.h) * 1.25 * dt; f.z += Math.cos(f.h) * 1.25 * dt; f.y += ((ground + f.goal - f.y) * 1.6 + up * .8) * dt;
    if (Math.hypot(f.x - at.x, f.z - at.z) < .7) f.h += dt * 9; // round the player
    this.put(f.x, f.y, f.z, f.size, f.h, .25, f.turn * -.05, .35 + up * .95, 1, f.dye, 0);
  }
  grass(x, z) { return this.places.under(x, this.floor(x, z), z) === 'grass' && !this.city.solids.near(x - .5, z - .5, x + .5, z + .5, () => true); }

  /** A firefly: hangs over the grass near the lake and lights up every few seconds. */
  glow(f, dt, at, t, floor, eye) {
    if (f.x === undefined || Math.hypot(f.x - at.x, f.z - at.z) > 26) {
      const a = Math.random() * TAU, r = 4 + Math.random() * 18, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r; f.x = undefined;
      if ((f.wait = (f.wait ?? Math.random()) - dt) > 0) return; f.wait = .6;
      if (this.places.block(x, z)?.use !== 'park' || !this.grass(x, z)) return;
      Object.assign(f, {x, z, h: a, p: Math.random() * 40, every: 3 + Math.random() * 3, high: .4 + Math.random() * 1.3});
    }
    f.h += Math.sin(t * .9 + f.p) * dt * 1.6; f.x += Math.sin(f.h) * .3 * dt; f.z += Math.cos(f.h) * .3 * dt;
    const k = (t + f.p) % f.every, shine = k < 1.1 ? Math.sin(k / 1.1 * Math.PI) ** 1.5 : 0;
    if (shine > .02) this.put(f.x, floor(f.x, f.z) + f.high + Math.sin(t * .7 + f.p) * .2, f.z, Math.max(.022, Math.hypot(f.x - eye.x, f.z - eye.z) * .0045), f.h, 1.2, 0, .5, 0, [.05, .05, .02], 7 * shine); // never smaller than a point
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
