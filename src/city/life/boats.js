// What goes by far out on the sea: sailing boats and a ferry. Where they are depends only on the clock that all players share. Built here, in metres, the bow at +z.
import * as THREE from 'three/webgpu';
import {attribute, positionWorld, sin, smoothstep, time, uv, varying, vec3, vec4} from 'three/tsl';
import {MIRRORED} from '../world/water.js';

const TAU = Math.PI * 2, hex = (c, k = 1) => { const q = new THREE.Color(c); return [q.r * k, q.g * k, q.b * k]; };

/** Gathers coloured faces, each with its own corners; glow: how much it shines at night. */
class Yard {
  constructor() { Object.assign(this, {p: [], c: [], i: []}); }
  /** Corners going round, seen from outside against the clock. */
  face(corners, color, glow = 0) { const n = this.p.length / 3; for (const q of corners) { this.p.push(...q); this.c.push(...color, glow); } for (let k = 2; k < corners.length; k++) this.i.push(n, n + k - 1, n + k); }
  box(x0, x1, y0, y1, z0, z1, color, {front = 0, back = 0, glow = 0} = {}) { // front, back: how far the top leans in at the bow and the stern
    const a = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], b = [[x0, y1, z0 + back], [x1, y1, z0 + back], [x1, y1, z1 - front], [x0, y1, z1 - front]];
    for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; this.face([a[l], a[k], b[k], b[l]], color, glow); } this.face([b[3], b[2], b[1], b[0]], color, glow);
  }
  tube(a, b, ra, rb, color, n = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), u = new THREE.Vector3(Math.abs(d.y) > .9 ? 1 : 0, Math.abs(d.y) > .9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u), at = (c, r, k) => c.clone().addScaledVector(u, Math.cos(k / n * TAU) * r).addScaledVector(v, Math.sin(k / n * TAU) * r).toArray();
    for (let k = 0; k < n; k++) this.face([at(A, ra, k), at(A, ra, k + 1), at(B, rb, k + 1), at(B, rb, k)], color); this.face(Array.from({length: n}, (_, k) => at(B, rb, k)), color);
  }
  /** A hull from ribs [z, half width at the deck, height of the deck, half width at the water, depth], stern to bow. */
  hull(ribs, colors, deck, bands = [0, .1, .82, 1]) {
    const rib = ([z, w, h, b, under], s) => [[0, -under, z], ...bands.map(t => [s * (b + (w - b) * t ** .7), h * t, z])];
    for (const s of [-1, 1]) for (let k = 1; k < ribs.length; k++) { const a = rib(ribs[k - 1], s), b = rib(ribs[k], s); for (let j = 1; j < a.length; j++) this.face(s > 0 ? [a[j - 1], a[j], b[j], b[j - 1]] : [a[j], a[j - 1], b[j - 1], b[j]], colors[j - 1]); }
    const back = rib(ribs[0], 1), l = rib(ribs[0], -1); for (let j = 1; j < back.length; j++) this.face([l[j - 1], l[j], back[j], back[j - 1]], colors[j - 1]);
    for (let k = 1; k < ribs.length; k++) { const a = ribs[k - 1], b = ribs[k]; this.face([[a[1], a[2] - .02, a[0]], [-a[1], a[2] - .02, a[0]], [-b[1], b[2] - .02, b[0]], [b[1], b[2] - .02, b[0]]], deck); }
  }
  /** A sail between a front edge and a back edge, bellied to one side; both sides of it. */
  sail(front, back, belly, color) {
    const N = 7, M = 4, at = (u, v) => { const a = front(u), b = back(u), k = Math.sin(Math.PI * v ** .75) * belly * Math.sin(Math.PI * Math.min(1, u * .8 + .18)); return [a[0] + (b[0] - a[0]) * v + k, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) this.face([at(i / N, j / M), at((i + 1) / N, j / M), at((i + 1) / N, (j + 1) / M), at(i / N, (j + 1) / M)], color, -1); // glow -1: cloth, light comes through
  }
  done() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 4)); g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}

/** A cruiser of eleven metres under sail. */
export function sailer() {
  const y = new Yard(), white = hex('#eceae4'), teak = hex('#a98960'), line = hex('#23344d'), metal = hex('#b9bec2'), cloth = hex('#f2efe6'), glass = hex('#1d2730');
  y.hull([[-5.3, 1.25, 1.02, .75, .1], [-4, 1.55, 1, 1.15, .4], [-1.5, 1.8, 1, 1.42, .6], [1, 1.72, 1.06, 1.24, .6], [3.2, 1.2, 1.17, .72, .45], [4.8, .5, 1.3, .22, .2], [5.6, .05, 1.4, .02, 0]], [line, line, white, line], teak);
  y.box(-.95, .95, 1, 1.42, -1.6, 2.2, white, {front: .9, back: .1}); y.box(-.97, .97, 1.16, 1.32, -1.2, 1.35, glass); y.box(-.7, .7, .98, 1.2, -4.6, -1.7, hex('#6f5a40'));
  y.tube([0, 1, .75], [0, 14.6, .55], .085, .05, metal); y.tube([.28, 2.15, .6], [1.05, 2.05, -3.9], .06, .05, metal);
  const boom = t => [.28 + .77 * t, 2.15 - .1 * t, .6 - 4.5 * t];
  y.sail(u => [.04, 2.3 + u * 11.9, .62 - u * .06], u => { const [x, h, z] = boom(1); return [x * (1 - u) + .06 * u, h + .1 + u * 11.9, z * (1 - u) ** .82 + (.5 - .5 * (1 - u)) * u]; }, .42, cloth);
  y.sail(u => [0, 1.5 + u * 11.2, 5.35 - u * 4.7], u => [.95 * (1 - u), 1.9 + u * 10.8, -.7 * (1 - u) + .72 * u], .5, hex('#eeeadf'));
  for (const s of [-1, 1]) { y.tube([s * 1.7, 1, .3], [0, 13.4, .57], .012, .012, metal, 3); } y.tube([0, 1.4, 5.5], [0, 13.6, .6], .012, .012, metal, 3); y.tube([0, 1.05, -5.2], [0, 14.5, .55], .012, .012, metal, 3); y.box(-.1, .1, 14.6, 14.85, .45, .65, white, {glow: 1});
  for (const x of [-.45, .5]) { y.tube([x, 1.15, -3.2 - x], [x, 1.85, -3.1 - x], .2, .17, hex(x < 0 ? '#8c2f2a' : '#2b4a70'), 7); y.tube([x, 1.88, -3.1 - x], [x, 2.12, -3.08 - x], .1, .08, hex('#b98667'), 6); }
  return y.done();
}

/** A ferry of 86 metres. */
export function ferry() {
  const y = new Yard(), white = hex('#e9e8e3'), blue = hex('#1f3f66'), red = hex('#7e2f28'), glass = hex('#141c24'), deck = hex('#5d6a63'), grey = hex('#a9adad'), warm = 1;
  y.hull([[-42, 7.4, 8.4, 6.9, 1], [-34, 8, 8.2, 7.8, 2.5], [-10, 8, 8.1, 8, 3], [14, 8, 8.2, 7.8, 3], [27, 6.9, 8.8, 5.2, 2.6], [36, 3.9, 9.8, 2, 1.8], [42.5, .25, 11, .1, .4]], [red, blue, white, white], deck, [0, .07, .42, 1]);
  const row = (h, z0, z1, x, step, high, wide, k) => { for (const s of [-1, 1]) for (let z = z0; z < z1; z += step) y.face(s > 0 ? [[x, h, z + wide], [x, h, z], [x, h + high, z], [x, h + high, z + wide]] : [[-x, h, z], [-x, h, z + wide], [-x, h + high, z + wide], [-x, h + high, z]], glass, (Math.round(z * 7 + k) % 5 ? warm : .15)); };
  row(5.4, -33, 13, 8.03, 2.4, .8, 1.1, 1); y.box(-7.4, 7.4, 8, 11, -34, 23, white, {front: 1.6}); row(9.1, -32, 19, 7.43, 2, 1.15, 1.45, 2);
  y.box(-7, 7, 11, 13.8, -30, 19, white, {front: 2}); row(11.9, -28.5, 15, 7.03, 2, 1.1, 1.45, 3); y.box(-8.1, 8.1, 13.8, 14.05, -31, 18, grey);
  y.box(-7.2, 7.2, 14, 16.9, 5, 16.5, white, {front: 1.4}); y.face([[-6.6, 15.1, 15.98], [6.6, 15.1, 15.98], [6.6, 16.3, 15.4], [-6.6, 16.3, 15.4]], glass, .3); for (const s of [-1, 1]) y.box(s > 0 ? 7 : -9.4, s > 0 ? 9.4 : -7, 14.6, 16.6, 11.6, 14.6, white);
  y.box(-2.6, 2.6, 14, 21.5, -20, -13, blue, {front: 1.6, back: -.8}); y.box(-2.3, 2.3, 21.4, 22.3, -20.4, -15, hex('#20242a')); y.tube([0, 16.8, 9], [0, 25, 8], .35, .12, grey); y.box(-2.4, 2.4, 20.4, 20.7, 8.2, 8.6, grey);
  for (const s of [-1, 1]) for (let z = -26; z < 1; z += 7.2) { y.box(s * 7.6 - .95, s * 7.6 + .95, 14.5, 15.9, z, z + 5.6, hex('#d2602c'), {front: .8, back: .8}); }
  y.box(-6, 6, 8.2, 9.2, 25, 27, grey); y.box(-.5, .5, 25, 25.8, 7.6, 8.4, white, {glow: 1}); y.tube([0, 9.5, 33], [0, 15.5, 32.5], .16, .08, grey);
  return y.done();
}

/** What boats do at a moment of the shared clock: x, z on a long loop, heading, and how they lean. course: {at, wide, deep, speed, phase, turn}; heel: how far wind presses them over. */
export function sail({at, wide, deep, speed, phase, turn}, t, o = {}) {
  const round = Math.PI * (3 * (wide + deep) - Math.sqrt((3 * wide + deep) * (wide + 3 * deep))), a = phase + turn * TAU * ((t * speed / round) % 1);
  o.along = (a / TAU % 1 + 1) % 1; o.x = at[0] + Math.sin(a) * wide; o.z = at[1] + Math.cos(a) * deep; o.heading = Math.atan2(Math.cos(a) * wide * turn, -Math.sin(a) * deep * turn);
  return o;
}
export const COURSES = [
  {at: [60, 640], wide: 330, deep: 90, speed: 2.7, phase: .4, turn: 1}, {at: [-190, 700], wide: 300, deep: 110, speed: 2.4, phase: 3.1, turn: -1}, {at: [330, 780], wide: 380, deep: 120, speed: 3, phase: 5, turn: 1},
  {at: [-760, 60], wide: 90, deep: 260, speed: 2.5, phase: 1.2, turn: 1}, {at: [-880, -80], wide: 110, deep: 340, speed: 2.8, phase: 4.2, turn: -1}, {at: [-60, 560], wide: 210, deep: 50, speed: 2.1, phase: 2.2, turn: 1}
];
export const FERRY = {at: [-100, 960], wide: 1450, deep: 190, speed: 8, phase: 0, turn: 1};

export class Boats {
  constructor(city, night) {
    const paint = varying(attribute('paint', 'vec4')), m = this.material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: .55});
    m.colorNode = vec4(paint.rgb, 1);
    m.emissiveNode = vec3(1, .7, .38).mul(paint.a.max(0).mul(night).mul(2)).add(paint.rgb.mul(paint.a.min(0).negate()).mul(night.oneMinus()).mul(.12)); // lit windows; sails let the light through
    Object.assign(this, {city, at: {}, horn: null, group: new THREE.Group()});
    this.sailers = new THREE.InstancedMesh(sailer(), m, COURSES.length); this.ferry = new THREE.Mesh(ferry(), m); this.ferry.rotation.order = 'YXZ';
    // Foam behind them: a strip that widens and dies away, one unit long and wide, stretched for each boat.
    const w = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, roughness: .9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8}), across = uv().x.sub(.5).abs().mul(2), back = uv().y.oneMinus(), p = positionWorld.xz;
    const lace = sin(p.x.mul(.9).add(sin(p.y.mul(.7)).mul(1.7))).mul(sin(p.y.mul(1.1).add(time.mul(.4)).add(sin(p.x.mul(.5)).mul(2)))).mul(.35).add(.65), edge = smoothstep(.35, .8, across).mul(smoothstep(1, .85, across)).mul(.7), middle = smoothstep(.4, 0, across).mul(smoothstep(.75, .1, back));
    w.colorNode = vec4(.82, .87, .88, edge.add(middle).mul(lace).mul(smoothstep(1, .1, back)).mul(.6));
    const strip = new THREE.BufferGeometry(), cone = [.5, 1.35]; strip.setAttribute('position', new THREE.Float32BufferAttribute([-cone[0], 0, 0, cone[0], 0, 0, -cone[1], 0, -1, cone[1], 0, -1], 3)); strip.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); strip.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); strip.setIndex([0, 1, 2, 2, 1, 3]);
    this.wakes = new THREE.InstancedMesh(strip, w, COURSES.length + 1); this.wakes.renderOrder = 2;
    for (const [mesh, name] of [[this.sailers, 'sailing boats'], [this.ferry, 'ferry'], [this.wakes, 'wakes']]) { Object.assign(mesh, {name, frustumCulled: false}); this.group.add(mesh); }
    for (const mesh of [this.sailers, this.ferry]) mesh.layers.enable(MIRRORED);
  }

  /** eye: where one looks from. They are only there where the sea is in sight. */
  update(eye) {
    const {city: {clock, plan}, sailers, ferry, wakes, at} = this, t = clock.time, sea = plan.sea;
    this.group.visible = eye.y > 14 || eye.z > 190 || eye.x < -330;
    if (!this.group.visible) return;
    COURSES.forEach((course, i) => {
      const o = sail(course, t, at), swell = t * .9 + i * 2.3;
      sailers.setMatrixAt(i, M.compose(P.set(o.x, sea - .05 + Math.sin(swell) * .1, o.z), Q.setFromEuler(E.set(Math.sin(swell * .8) * .025, o.heading, -.17 + Math.sin(swell * .6) * .03, 'YXZ')), S.setScalar(1 + i % 3 * .16)));
      this.wake(i, o, 4, 1.6, 34, sea);
    });
    sailers.instanceMatrix.needsUpdate = true;
    const o = sail(FERRY, t, at); ferry.position.set(o.x, sea + Math.sin(t * .35) * .12, o.z); ferry.rotation.set(Math.sin(t * .31) * .006, o.heading, Math.sin(t * .4) * .012);
    this.wake(COURSES.length, o, -36, 15, 260, sea); wakes.instanceMatrix.needsUpdate = true;
    // Its horn, when it comes past the harbour and past the pier.
    const mark = o.along > .02 && o.along < .5 ? 1 : 0, {hour} = clock; if (this.horn !== null && mark !== this.horn && hour > 7 && hour < 22) this.city.tell('sound', {id: 'ship_horn', at: [o.x, 20, o.z]}); this.horn = mark;
  }
  wake(i, {x, z, heading}, back, wide, long, sea) { const s = Math.sin(heading), c = Math.cos(heading); this.wakes.setMatrixAt(i, M.compose(P.set(x + s * back, sea + .1, z + c * back), Q.setFromEuler(E.set(0, heading, 0)), S.set(wide, 1, long))); }

  dispose() { this.group.removeFromParent(); for (const m of this.group.children) { m.geometry.dispose(); m.material.dispose(); } }
}
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3();
