// The pools that effects.js fills: soft puffs, splinters and sparks, marks on the road, glowing lamps and wheels that turn too fast to be seen. Each is one draw, and none while there is nothing in it.
import * as THREE from 'three/webgpu';
import {attribute, cameraPosition, cameraViewMatrix, cameraWorldMatrix, cos, cross, float, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4} from 'three/tsl';

const flat = new THREE.PlaneGeometry(1, 1);
/** One square for each entry of `data`, which has two groups of four numbers for it: `spot` and `look`, and with three groups `way`. */
class Squares {
  constructor(name, most, groups, material, order = 3) {
    const g = new THREE.InstancedBufferGeometry(), data = this.data = new Float32Array(most * groups * 4), buffer = this.buffer = new THREE.InstancedInterleavedBuffer(data, groups * 4, 1).setUsage(THREE.StreamDrawUsage);
    g.setIndex(flat.index); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, flat.attributes[k]);
    ['spot', 'look', 'way'].slice(0, groups).forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    Object.assign(this, {most, wide: groups * 4, mesh: Object.assign(new THREE.Mesh(g, material), {name, frustumCulled: false, visible: false, renderOrder: order})}); g.instanceCount = 0;
  }
  done(n) { const {mesh, buffer, wide} = this; mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (n) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * wide); buffer.needsUpdate = true; } }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const facing = (x, y) => cameraWorldMatrix.mul(vec4(x, y, 0, 0)).xyz;

/** A cloud with rags, as grey values: noise in four sizes, dense in the middle. */
function cloud(side = 96) {
  const data = new Uint8Array(side * side * 4), lattice = Array.from({length: 4096}, (_, i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); });
  const noise = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, u = s * s * (3 - 2 * s), v = t * t * (3 - 2 * t), at = (a, b) => lattice[((a % n) + (b % n) * n + n * 131) & 4095]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    let v = 0, a = .5; for (const n of [4, 8, 16, 32]) { v += noise(x / side * n, y / side * n, n) * a; a *= .55; }
    const r = Math.hypot(x / side - .5, y / side - .5) * 2, k = Math.max(0, Math.min(1, (v / .92 - .2 + (1 - r) * .85 - .42) * 1.9)) * Math.max(0, Math.min(1, (1 - r) * 3.2)), o = (y * side + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = 150 + 105 * v; data[o + 3] = 255 * k;
  }
  const t = new THREE.DataTexture(data, side, side); Object.assign(t, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true});
  return t;
}

/** Smoke, dust, spray and steam. spot: place and size; look: colour and how dense. */
export class Puffs extends Squares {
  constructor(most) {
    const m = new THREE.MeshLambertNodeMaterial({transparent: true, depthWrite: false, name: 'puffs of cars'}), spot = attribute('spot', 'vec4'), look = varying(attribute('look', 'vec4')), turn = varying(attribute('way', 'vec4').x), ground = varying(attribute('way', 'vec4').y), map = cloud();
    m.positionNode = spot.xyz.add(facing(positionGeometry.x, positionGeometry.y).mul(spot.w)); m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
    const p = uv().sub(.5), c = cos(turn), s = sin(turn), rag = texture(map, vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))).add(.5));
    m.colorNode = vec4(look.rgb.mul(mix(.75, 1.1, rag.r)).mul(mix(.82, 1.08, uv().y)), rag.a.mul(look.a).mul(smoothstep(0, .38, positionWorld.y.sub(ground)))); // no hard line where it meets the road
    super('puffs of cars', most, 3, m); this.map = map; this.list = [];
  }
  /** One more: v: metres a second, grows: metres a second, rises: metres a second, a second. */
  add(p) { const {list, most} = this; if (list.length >= most) list.splice(0, 1); p.age = 0; p.turn = Math.random() * 6.3; p.roll = (Math.random() - .5) * 1.6; list.push(p); }
  update(dt, wind) {
    const {list, data} = this; let n = 0, keep = 0;
    for (const p of list) {
      if ((p.age += dt) >= p.life) continue;
      const k = Math.exp(-(p.slows ?? 1.8) * dt); p.vx = p.vx * k + wind[0] * (1 - k); p.vz = p.vz * k + wind[1] * (1 - k); p.vy = p.vy * k + (p.rises ?? 0) * dt;
      p.x += p.vx * dt; p.y = Math.max(p.y + p.vy * dt, (p.floor ?? -99) + p.size * .2); p.z += p.vz * dt; p.size += p.grows * dt; p.grows *= Math.exp(-.7 * dt); p.turn += p.roll * dt;
      const t = p.age / p.life, o = n++ * 12; data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z; data[o + 3] = p.size; data[o + 4] = p.color[0]; data[o + 5] = p.color[1]; data[o + 6] = p.color[2]; data[o + 7] = p.dense * Math.min(1, p.age * 14) * (1 - t) ** 1.4; data[o + 8] = p.turn; data[o + 9] = p.floor ?? -99;
      list[keep++] = p;
    }
    list.length = keep; this.done(n);
  }
  dispose() { super.dispose(); this.map.dispose(); }
}

/** Sparks, splinters of glass and bits of plastic, drawn along the way they fly. look: colour and how much it shines by itself. */
export class Bits extends Squares {
  constructor(most) {
    const m = new THREE.MeshLambertNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, name: 'bits of cars'}), spot = attribute('spot', 'vec4'), look = varying(attribute('look', 'vec4')), way = attribute('way', 'vec4');
    const along = way.xyz, side = normalize(cross(along, cameraPosition.sub(spot.xyz)).add(vec3(0, 1e-4, 0)));
    m.positionNode = spot.xyz.add(along.mul(positionGeometry.y)).add(side.mul(positionGeometry.x).mul(spot.w)); m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
    m.colorNode = vec4(look.rgb, 1); m.emissiveNode = look.rgb.mul(look.a); m.opacityNode = varying(way.w.mul(smoothstep(.7, 1.8, cameraPosition.distance(spot.xyz)))); // none right before the eye
    super('bits of cars', most, 3, m); this.list = [];
  }
  add(p) { const {list, most} = this; if (list.length >= most) list.splice(0, 1); p.age = 0; list.push(p); }
  update(dt) {
    const {list, data} = this; let n = 0, keep = 0;
    for (const p of list) {
      if ((p.age += dt) >= p.life) continue;
      if (!p.lies) { p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.floor + .015) { p.y = p.floor + .015; p.vy *= -.35; p.vx *= .55; p.vz *= .55; if (Math.abs(p.vy) < .5) { p.lies = true; const a = Math.random() * 6.3; p.ax = Math.cos(a) * p.size * 1.6; p.az = Math.sin(a) * p.size * 1.6; if (p.shine > 1) p.life = Math.min(p.life, p.age + .15); } } }
      const t = p.age / p.life, o = n++ * 12, long = p.shine > 1 ? .022 : 0, l = Math.hypot(p.vx, p.vy, p.vz) || 1;
      data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z; data[o + 3] = p.size; data[o + 4] = p.color[0]; data[o + 5] = p.color[1] * (p.shine > 1 ? 1 - t * .6 : 1); data[o + 6] = p.color[2] * (p.shine > 1 ? (1 - t) ** 2 : 1); data[o + 7] = p.shine * (p.shine > 1 ? 1 - t : 1);
      data[o + 8] = p.lies ? p.ax : long ? p.vx * long : p.vx / l * p.size * 1.7; data[o + 9] = p.lies ? 0 : long ? p.vy * long : p.vy / l * p.size * 1.7; data[o + 10] = p.lies ? p.az : long ? p.vz * long : p.vz / l * p.size * 1.7; data[o + 11] = Math.min(1, (1 - t) * 4);
      list[keep++] = p;
    }
    list.length = keep; this.done(n);
  }
}

/** What lamps throw into the eye, brightest when one looks into them. */
export class Glows extends Squares {
  constructor(most) {
    const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, name: 'lamps of cars'}), spot = attribute('spot', 'vec4'), look = varying(attribute('look', 'vec4')), to = normalize(cameraPosition.sub(spot.xyz));
    m.positionNode = spot.xyz.add(to.mul(.22)).add(facing(positionGeometry.x, positionGeometry.y).mul(spot.w));
    const p = uv().sub(.5).mul(2), r = p.dot(p).sqrt(), core = smoothstep(.34, 0, r), halo = max(float(1).sub(r), 0).pow(2.6), flare = max(float(1).sub(p.y.abs().mul(16)), 0).mul(max(float(1).sub(p.x.abs()), 0).pow(2)).mul(.35);
    m.colorNode = look.rgb.mul(halo.mul(.5).add(flare)).add(mix(look.rgb, vec3(1), .35).mul(core).mul(.8)).mul(look.a); m.opacityNode = float(1);
    super('lamps of cars', most, 2, m, 4); this.n = 0;
  }
  add(x, y, z, size, [r, g, b], bright) { if (this.n >= this.most) return; const o = this.n++ * 8, {data} = this; data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = size; data[o + 4] = r; data[o + 5] = g; data[o + 6] = b; data[o + 7] = bright; }
  flush() { this.done(this.n); this.n = 0; }
}

/** Spokes that turn faster than a picture can show: a smeared disc before the rim. way: the axle; look: how dark, how dense. */
export class Whirls extends Squares {
  constructor(most) {
    const m = new THREE.MeshLambertNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, name: 'whirling wheels'}), spot = attribute('spot', 'vec4'), look = varying(attribute('look', 'vec4')), axle = attribute('way', 'vec4').xyz, ahead = normalize(cross(vec3(0, 1, 0), axle)), up = cross(axle, ahead);
    m.positionNode = spot.xyz.add(ahead.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(spot.w.mul(2))); m.normalNode = normalize(cameraViewMatrix.mul(vec4(varying(axle), 0)).xyz);
    const r = uv().sub(.5).mul(2).length(), rings = sin(r.mul(38)).mul(.06).add(sin(r.mul(17).add(1)).mul(.09)).add(1);
    m.colorNode = vec4(look.rgb.mul(rings).mul(mix(1.25, .7, smoothstep(.1, .62, r))), smoothstep(.66, .6, r).mul(look.a));
    super('whirling wheels', most, 3, m, 2); this.n = 0;
  }
  add([x, y, z], radius, [ax, ay, az], tone, dense) { if (this.n >= this.most) return; const o = this.n++ * 12, {data} = this; data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = radius; data[o + 4] = data[o + 5] = data[o + 6] = tone; data[o + 7] = dense; data[o + 8] = ax; data[o + 9] = ay; data[o + 10] = az; }
  flush() { this.done(this.n); this.n = 0; }
}

/** Rubber on the road: strips of squares, the oldest are written over. They fade by themselves in the shader. */
export class Marks {
  constructor(most, stays) {
    const g = new THREE.BufferGeometry(), index = [], at = this.at = new THREE.BufferAttribute(new Float32Array(most * 12), 3).setUsage(THREE.DynamicDrawUsage), ink = this.ink = new THREE.BufferAttribute(new Float32Array(most * 16), 4).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < most; i++) { const o = i * 4; index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
    g.setAttribute('position', at); g.setAttribute('ink', ink); g.setIndex(index); g.setDrawRange(0, 0);
    const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -250, name: 'marks of tyres'}), k = varying(attribute('ink', 'vec4')), across = k.x.abs(); this.now = uniform(0);
    m.colorNode = vec3(.012, .011, .012); m.opacityNode = k.y.mul(smoothstep(1, .72, across)).mul(sin(k.x.mul(13)).mul(.16).add(.84)).mul(smoothstep(stays, stays * .35, this.now.sub(k.z)));
    Object.assign(this, {most, stays, n: 0, total: 0, last: -1e9, dirty: [], mesh: Object.assign(new THREE.Mesh(g, m), {name: 'marks of tyres', frustumCulled: false, visible: false, renderOrder: 1})});
  }
  /** From one place to the next: a, b: {x, y, z, sx, sz: half the width of the tyre as a way to its side, much: 0..1}. */
  add(a, b, time) {
    const {at, ink, most} = this, i = this.n; this.n = (i + 1) % most; this.total = Math.max(this.total, i + 1); this.last = time;
    [[a, 1], [a, -1], [b, 1], [b, -1]].forEach(([p, side], k) => { at.setXYZ(i * 4 + k, p.x + p.sx * side, p.y, p.z + p.sz * side); ink.setXYZW(i * 4 + k, side, p.much, time, 0); });
    at.addUpdateRange(i * 12, 12); ink.addUpdateRange(i * 16, 16); at.needsUpdate = ink.needsUpdate = true; this.mesh.geometry.setDrawRange(0, this.total * 6);
  }
  update(time) { this.now.value = time; this.mesh.visible = time - this.last < this.stays; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
