// What is to be seen of a fight: dust and a short flash where a blow lands, the line of a shot, the marks that shots leave, and the pistol in the player's hand. Drawn in one call each, and only while there is something.
import * as THREE from 'three/webgpu';
import {attribute, cameraViewMatrix, cameraWorldMatrix, float, mix, normalize, positionGeometry, sin, uv, varying, vec2, vec3, vec4} from 'three/tsl';
import {pistolMesh} from '../agent/gun.js';

const MARKS = 40, LINE = .07, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);

export class Show {
  constructor(city) { Object.assign(this, {city, puffs: [], line: 0, marked: 0, most: city.level?.id === 'low' ? 28 : 64}); }

  /** Everything is made when it is wanted for the first time. */
  make() {
    if (this.mesh) return; const {scene} = this.city, {most} = this, flat = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), data = this.data = new Float32Array(most * 8), buffer = this.buffer = new THREE.InstancedInterleavedBuffer(data, 8, 1);
    g.setIndex(flat.index); for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, flat.attributes[n]); buffer.setUsage(THREE.StreamDrawUsage);
    g.setAttribute('spot', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('puff', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    const m = new THREE.MeshLambertNodeMaterial({transparent: true, depthWrite: false}), spot = attribute('spot', 'vec4'), puff = varying(attribute('puff', 'vec4')), side = (x, y) => cameraWorldMatrix.mul(vec4(x, y, 0, 0)).xyz; // puff: how much is there, its own number, how much of it is light
    m.positionNode = spot.xyz.add(side(positionGeometry.x, positionGeometry.y).mul(spot.w)); m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
    const c = uv().sub(.5).mul(2), q = c.add(vec2(sin(c.y.mul(3.1).add(puff.y.mul(9))), sin(c.x.mul(2.7).add(puff.y.mul(17)))).mul(.24)), soft = q.dot(q).oneMinus().clamp(0, 1).pow(1.5), star = float(.09).div(c.x.abs().add(.05).mul(c.y.abs().add(.05)).mul(14).add(.09)).mul(c.dot(c).oneMinus().clamp(0, 1)); // dust, or a flash with four rays
    m.colorNode = vec4(mix(vec3(.66, .61, .53), vec3(1, .95, .8), puff.z), mix(soft, star.add(soft.pow(6).mul(.5)), puff.z).mul(puff.x)); m.emissiveNode = vec3(1, .86, .55).mul(puff.z).mul(1.6);
    this.mesh = Object.assign(new THREE.Mesh(g, m), {name: 'fight', frustumCulled: false, visible: false, renderOrder: 4});
    this.tracer = Object.assign(new THREE.Mesh(new THREE.BoxGeometry(.007, .007, 1), new THREE.MeshBasicMaterial({color: 0xffe3ad, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending})), {visible: false, frustumCulled: false});
    const chip = new THREE.CircleGeometry(.05, 9), at = chip.attributes.position, colors = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) { const r = Math.hypot(at.getX(i), at.getY(i)); if (r > .01) at.setXY(i, at.getX(i) * (.7 + .4 * Math.sin(i * 7.3) ** 2), at.getY(i) * (.7 + .4 * Math.sin(i * 7.3) ** 2)); colors.fill(r > .01 ? .4 : .03, i * 3, i * 3 + 3); }
    chip.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.marks = Object.assign(new THREE.InstancedMesh(chip, new THREE.MeshLambertMaterial({vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide}), MARKS), {count: 0, visible: false, frustumCulled: false});
    scene.add(this.mesh, this.tracer, this.marks);
  }

  /** at: {x, y, z}; way: {x, z} where it flies; light: a flash instead of dust. */
  puff({x, y, z}, {n = 5, way = {x: 0, z: 0}, size = .22, fast = 1, life = .5, light = 0, up = .5} = {}) {
    this.make();
    for (let i = 0; i < n; i++) { if (this.puffs.length >= this.most) this.puffs.shift(); const a = Math.random() * 6.28, v = fast * (.3 + Math.random() * .7); this.puffs.push({x, y, z, vx: way.x + Math.sin(a) * v, vy: up * (.3 + Math.random()), vz: way.z + Math.cos(a) * v, size: size * (.7 + Math.random() * .6), life: life * (.7 + Math.random() * .5), age: 0, seed: Math.random() * 6, light}); }
  }
  /** A blow lands. */
  hit(at, way, much = 1) { this.puff(at, {n: 1, size: .34 + .16 * much, life: .13, light: 1, fast: 0, up: 0}); this.puff(at, {n: 4, way, size: .16 + .06 * much, fast: .7, life: .42, up: .35}); }
  /** Somebody lands on the ground. */
  thud(at) { for (let i = 0; i < 8; i++) { const a = i * .785; this.puff({x: at.x + Math.sin(a) * .45, y: at.y + .06, z: at.z + Math.cos(a) * .45}, {n: 1, way: {x: Math.sin(a), z: Math.cos(a)}, size: .26, fast: .4, life: .6, up: .22}); } }
  /** A shot from a to b; mark: which way the wall there looks, or null. */
  shot(a, b, mark) {
    this.make(); const {tracer, marks} = this; A.set(a.x, a.y, a.z); B.set(b.x, b.y, b.z); const l = A.distanceTo(B); tracer.position.lerpVectors(A, B, .5); tracer.scale.z = Math.max(.1, l); tracer.lookAt(B); tracer.visible = true; this.line = LINE;
    this.puff(a, {n: 1, size: .42, fast: 0, life: .07, light: 1, up: 0}); this.puff(a, {n: 2, size: .12, fast: .3, life: .45, up: .5}); if (!mark) return;
    C.set(mark.x, mark.y, mark.z).normalize(); Q.setFromUnitVectors(A.set(0, 0, 1), C); R.setFromAxisAngle(A, Math.random() * 6.28); Q.multiply(R); marks.setMatrixAt(this.marked % MARKS, M.compose(B.addScaledVector(C, .012), Q, ONE.setScalar(.7 + Math.random() * .5))); this.marked++; marks.count = Math.min(MARKS, this.marked); marks.instanceMatrix.needsUpdate = true; marks.visible = true;
    this.puff(b, {n: 5, way: {x: mark.x * 1.2, z: mark.z * 1.2}, size: .2, fast: .5, life: .6, up: .4});
  }

  update(dt) {
    const {mesh, puffs} = this; if (!mesh) return;
    if (this.tracer.visible && (this.line -= dt) <= 0) this.tracer.visible = false;
    let n = 0;
    if (puffs.length) for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i], k = Math.exp(-4 * dt); p.age += dt; if (p.age >= p.life) { puffs.splice(i, 1); continue; }
      p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = p.age / p.life;
      this.data.set([p.x, p.y, p.z, p.size * (p.light ? .7 + t * .6 : .5 + t * 1.6), (p.light ? 1 - t * t : .55 * Math.min(1, t * 9) * (1 - t)), p.seed, p.light, 0], n++ * 8);
    }
    mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (n) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, n * 8); this.buffer.needsUpdate = true; }
  }
  dispose() { for (const m of [this.mesh, this.tracer, this.marks]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } }
}

/** The pistol in the hand of the player's own person: it hangs on the bone of the hand, and while they aim it looks where they look. */
export class InHand {
  constructor() { Object.assign(this, {...pistolMesh(), turn: null, kick: 0}); this.flash.visible = false; } // its flash is a puff of light, see shot()
  fire() { this.kick = 1; }
  /** body: people/body.js; out: whether it is in the hand; to: the point they aim at, or null. */
  update(dt, body, out, to) {
    const {group} = this, {rig} = body?.human ?? {}, hand = rig?.byName.get('left_hand'), elbow = rig?.byName.get('left_elbow'); group.visible = Boolean(out && hand); this.kick *= Math.exp(-16 * dt); if (!group.visible) return;
    if (group.parent !== hand) { hand.add(group); this.turn = null; }
    A.setFromMatrixPosition(hand.matrixWorld); B.setFromMatrixPosition(elbow.matrixWorld); C.subVectors(A, B).normalize(); Q.setFromRotationMatrix(hand.matrixWorld).invert();
    if (to || !this.turn) { const way = to ? B.set(to.x - A.x, to.y - A.y, to.z - A.z).normalize().lerp(C, .15) : C; M.lookAt(way, ONE.set(0, 0, 0), UP); (this.turn ??= new THREE.Quaternion()).setFromRotationMatrix(M).premultiply(Q); ONE.set(1, 1, 1); }
    group.quaternion.copy(this.turn); group.position.copy(C).multiplyScalar(.085).applyQuaternion(Q);
    if (this.kick > .02) group.rotateX(-.5 * this.kick);
  }
  /** Where a shot leaves it, in the world. */
  mouth(out = {}) { this.group.updateWorldMatrix(true, false); A.set(0, .035, .22).applyMatrix4(this.group.matrixWorld); return Object.assign(out, {x: A.x, y: A.y, z: A.z}); }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
