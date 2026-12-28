// Draws all vehicles: one instanced mesh per model and level of detail. Near ones have wheels that turn and glass to look through, far ones are one simple shape.
// Who drives where is not known here: show(cars) reads {model, paint, at, matrix ...} as traffic.js keeps them.
import * as THREE from 'three/webgpu';
import {abs, attribute, cameraPosition, dot, float, int, interleavedGradientNoise, ivec2, max, mix, normalWorld, normalize, positionGeometry, positionWorld, pow, screenCoordinate, select, smoothstep, step, texture, textureLoad, uniform, uv, varying, vec3, vertexIndex} from 'three/tsl';
import {FULL, SIMPLE} from '../world/town.js';
import {PLAIN} from './models.js';
import {DamageLook} from './damage-look.js';

const NEAR = 25, SLACK = 1.1, EDGE = 22; // metres; the slack keeps a car on the border from flickering; EDGE: over how many it appears at the end of sight
const SLICES = 14, ROUND = 6, INSIDE = .93, INNER = 10; // the plain shape that throws the shadows of cars further off, and of all in the wide rings; the layer that only the inner ring of shadows sees, see things/herd.js
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), W = new THREE.Matrix4(), V = new THREE.Vector3(), BALL = new THREE.Sphere(), FRUSTUM = new THREE.Frustum();

export class Fleet {
  /** most: cars of one model that can be drawn at once; close: how many get the full level; shade: metres up to which cars throw shadows; rings: whether there are world/shadows.js, whose inner ring alone needs every part. */
  constructor({models, looks}, {most = 128, close = 6, shade = 55, reach = 190, rings = false} = {}) {
    Object.assign(this, {models, looks, most, close, shade, reach, group: new THREE.Group(), power: uniform(6), edge: uniform(reach), stats: {near: 0, far: 0}, fresh: 4});
    this.group.name = 'cars';
    const harm = this.harm = new DamageLook(), body = harm.wear(this.paint(true)), bare = this.paint(false), clear = harm.wear(this.glass(), true), instanced = (geometry, material, count, shadow, extra) => {
      const g = new THREE.BufferGeometry(); g.setIndex(geometry.index); for (const [k, a] of Object.entries({...geometry.attributes, ...extra})) g.setAttribute(k, a);
      const mesh = new THREE.InstancedMesh(g, material, count);
      Object.assign(mesh, {frustumCulled: false, castShadow: Boolean(shadow), receiveShadow: true, count: 0, visible: false, matrixAutoUpdate: false}); mesh.instanceMatrix.setUsage(THREE.StreamDrawUsage); mesh.instanceMatrix.array.fill(0);
      if (rings && shadow === 'near') mesh.layers.set(FULL); // seen by the eye and by the inner ring; for the wide ones the plain shape does
      this.group.add(mesh);
      return mesh;
    };
    const about = count => Object.fromEntries(['dress', 'lamps'].map(k => [k, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.StreamDrawUsage)]));
    this.sets = new Map();
    for (const [id, m] of models) {
      const far = about(most), near = about(close), set = {model: m, far: instanced(m.levels.far, body, most, false, far), solid: instanced(m.levels.near.solid, body, close, 'near', near), clear: instanced(m.levels.near.clear, clear, close, false, near)};
      set.clear.instanceMatrix = set.solid.instanceMatrix; set.clear.renderOrder = 3;
      set.wheels = ['wheel', 'wheel2'].filter(k => m.levels[k]).map(k => ({of: m.wheels.filter(w => w.mesh === k), mesh: instanced(m.levels[k], bare, close * m.wheels.filter(w => w.mesh === k).length, false)}));
      this.sets.set(id, set);
    }
    this.steer = instanced(models.get('saloon').levels.steer, bare, close, false);
    // What only throws a shadow. Where it is said to be takes the place of what three.js has worked out from the matrix, so the matrix comes once more, as four columns.
    const caster = ([geometry, material], count, row) => {
      const at = new THREE.InstancedInterleavedBuffer(new Float32Array(count * 16), 16).setUsage(THREE.StreamDrawUsage), columns = [0, 1, 2, 3].map(i => [`m${i}`, new THREE.InterleavedBufferAttribute(at, 4, i * 4)]);
      const mesh = instanced(geometry, material, count, true, {...Object.fromEntries(columns), ...(row && {row: new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.StreamDrawUsage)})});
      mesh.instanceMatrix.array = at.array; mesh.columns = at;
      return mesh;
    }, shape = this.shapes();
    this.shadows = caster(shape, most * 2, true); // of the cars further off
    this.treads = caster(this.tread(), close * 4); // all wheels of the near ones in one
    if (rings) { this.wide = caster(shape, close, true); this.wide.layers.set(SIMPLE); this.treads.layers.set(INNER); this.shadows.layers.set(INNER); this.shadows.layers.enable(SIMPLE); } // the eye does not even look at them; wide: the near ones, for the wide rings
    this.ground = instanced(plate(), this.dark(), most * 3, false); this.ground.renderOrder = 1; this.ground.receiveShadow = false;
    this.beams = instanced(plate(12), this.light(), 64, false, {glow: new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4).setUsage(THREE.StreamDrawUsage)}); this.beams.renderOrder = 1; this.beams.receiveShadow = false;
    this.list = [];
  }

  // ---- materials

  /** Everything solid. dressed: with the paint and the lamps of each car. */
  paint(dressed) {
    const m = new THREE.MeshStandardNodeMaterial(), {rgb, skin, plain, stuff} = this.surface();
    let color = rgb, rough = stuff.x;
    if (dressed) {
      const dress = varying(attribute('dress', 'vec4')), lamps = varying(attribute('lamps', 'vec4')), group = stuff.w.mul(255), on = k => step(abs(group.sub(k)), .5), side = varying(step(0, positionGeometry.x));
      color = mix(rgb, rgb.mul(dress.rgb), stuff.z);
      rough = mix(stuff.x, float(.2), stuff.z); // polished
      const turn = max(step(abs(lamps.z.sub(side.mul(2).sub(1))), .1), step(1.5, lamps.z));
      m.emissiveNode = rgb.mul(on(1).mul(lamps.x).mul(1.6).add(on(2).mul(lamps.y)).add(on(3).mul(turn)).add(on(4).mul(lamps.w)).add(on(5).mul(.35))).mul(this.power);
      const letters = plain.or(skin.a.greaterThan(.5)), far = positionWorld.distance(cameraPosition);
      m.maskShadowNode = letters; m.maskNode = letters.and(interleavedGradientNoise(screenCoordinate.xy).lessThan(dress.w)).and(far.add(interleavedGradientNoise(screenCoordinate.xy).mul(EDGE)).lessThan(this.edge)); // comes out of the haze grain by grain, not all at once, and goes like that when it is taken away
    }
    Object.assign(m, {colorNode: color, roughnessNode: rough, metalnessNode: stuff.y, name: dressed ? 'car' : 'car parts'});
    return m;
  }
  surface() {
    const tone = attribute('tone', 'vec4'), stuff = varying(attribute('stuff', 'vec4')), layer = varying(tone.a.mul(255).add(.5)).setInterpolation(THREE.InterpolationSamplingType.FLAT), plain = layer.greaterThan(PLAIN - .5);
    const skin = texture(this.looks, uv()).depth(int(select(plain, float(0), layer)));
    return {rgb: mix(skin.rgb, vec3(1), step(PLAIN - .5, layer)).mul(varying(tone.rgb)), skin, plain, stuff};
  }
  /** Glass, darker and more like a mirror the flatter one looks at it, and the lettering on doors. */
  glass() {
    const m = new THREE.MeshStandardNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}), {rgb, skin, plain, stuff} = this.surface();
    const slant = pow(float(1).sub(max(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0)), 3);
    Object.assign(m, {colorNode: rgb.mul(select(plain, float(.35), float(1))), roughnessNode: stuff.x, metalnessNode: float(0), opacityNode: select(plain, mix(.4, .92, slant), skin.a), name: 'car glass'});
    return m;
  }
  /** The soft dark under a car. */
  dark() {
    const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -16 /* no factor: far off and at a flat angle it would come out before houses */, name: 'dark under cars'}), p = abs(uv().mul(2).sub(1)), soft = (v, from) => float(1).sub(smoothstep(from, 1, v));
    m.colorNode = vec3(0); m.opacityNode = soft(p.x, .45).mul(soft(p.y, .74)).mul(.78).mul(smoothstep(this.edge, this.edge.sub(EDGE), positionWorld.distance(cameraPosition)));
    return m;
  }
  /** What head lights throw on the road: two lobes that run into one. */
  light() {
    const m = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetUnits: -20, name: 'head lights'}), glow = varying(attribute('glow', 'vec4'));
    const x = uv().x.mul(2).sub(1), y = uv().y, wide = mix(.34, 1, y), lobe = c => pow(max(float(1).sub(abs(x.sub(c)).div(wide)), 0), 2), far = smoothstep(0, .12, y).mul(pow(float(1).sub(y), 2.2));
    m.colorNode = glow.rgb.mul(lobe(-.22).add(lobe(.22))).mul(far); m.opacityNode = float(1);
    return m;
  }

  /** Every model as a tube of a few slices, all in one picture, so that the shadows of all cars are one draw. Stands inside the car, so that it does not darken the car itself. */
  shapes() {
    const {models} = this, count = SLICES * ROUND, data = new Float32Array(count * models.size * 4), index = [];
    [...models.values()].forEach((m, row) => { m.row = row; data.set(slices(m), row * count * 4); });
    const map = new THREE.DataTexture(data, count, models.size, THREE.RGBAFormat, THREE.FloatType); map.needsUpdate = true;
    for (let s = 0; s < SLICES - 1; s++) for (let i = 0; i < ROUND; i++) { const a = s * ROUND + i, b = s * ROUND + (i + 1) % ROUND, c = a + ROUND, d = b + ROUND; index.push(a, c, b, b, c, d); }
    for (const [o, flip] of [[0, false], [(SLICES - 1) * ROUND, true]]) for (let i = 1; i < ROUND - 1; i++) index.push(o, o + (flip ? i + 1 : i), o + (flip ? i : i + 1));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setIndex(index);
    return [g, casts('shadows of cars', textureLoad(map, ivec2(int(vertexIndex), int(attribute('row', 'float').add(.5)))).xyz)];
  }
  /** A plain wheel of one metre's radius and width, turning about x. */
  tread() { const g = new THREE.CylinderGeometry(1, 1, 1, 12, 1).rotateZ(Math.PI / 2); g.deleteAttribute('normal'); g.deleteAttribute('uv'); return [g, casts('shadows of wheels', positionGeometry)]; }

  // ---- every frame

  /**
   * cars: any iterable of {model: id, at: [x, y, z], matrix (stands on the ground), paint: [r, g, b], lamps: {front, back, turn, reverse}, spin, steer, sway: {pitch, roll, up}, wheelsUp: [4], hidden, here: how much of it is there, 0..1}.
   * night: 0..1; first: the car of the player, always with all of its parts.
   */
  show(cars, camera, night, first = null) {
    const {sets, list, stats, reach} = this, eye = V.setFromMatrixPosition(camera.matrixWorld), {x: ex, y: ey, z: ez} = eye;
    this.power.value = 5.5 - 2.9 * night;
    FRUSTUM.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    list.length = 0;
    for (const car of cars) {
      const [x, y, z] = car.at, far = Math.hypot(x - ex, y - ey, z - ez);
      if (car.hidden || far > reach) { car.near = false; continue; }
      BALL.center.set(x, y + .8, z); BALL.radius = car.long / 2 + .6;
      car.far = far; car.seen = FRUSTUM.intersectsSphere(BALL);
      if (car.seen || far < this.shade) list.push(car);
    }
    list.sort((a, b) => (a === first ? -1 : b === first ? 1 : a.far - b.far));
    for (const s of sets.values()) { s.nears = s.fars = 0; }
    let near = 0, shadows = 0, dark = 0, beams = 0, treads = 0;
    const {shadows: {instanceMatrix: shadowAt, geometry: {attributes: {row}}}, wide, ground, beams: light} = this;
    for (const car of list) {
      const set = sets.get(car.model), full = near < this.close && car.far < NEAR * (car.near ? SLACK : 1) && (car.seen || car.far < 14) && !(car.here < 1);
      car.near = full;
      if (full) {
        if (wide) { car.matrix.toArray(wide.instanceMatrix.array, near * 16); this.harm.slim(car, wide.instanceMatrix.array, near * 16); wide.geometry.attributes.row.array[near] = set.model.row; }
        treads = this.whole(set, car, set.nears++, near++, treads);
      }
      else {
        if (car.far < this.shade && shadows < shadowAt.count) { car.matrix.toArray(shadowAt.array, shadows * 16); this.harm.slim(car, shadowAt.array, shadows * 16); row.array[shadows++] = set.model.row; }
        if (car.seen && set.fars < this.most) { const i = set.fars++; car.matrix.toArray(set.far.instanceMatrix.array, i * 16); dress(set.far.geometry.attributes, i, car, this.harm.row(car)); }
      }
      if (!car.seen) continue;
      if (dark < ground.instanceMatrix.count && !set.model.slim) { T.makeScale(set.model.size[0] + .5, 1, set.model.size[2] + .35).setPosition(0, .012, 0); M.multiplyMatrices(car.matrix, T).toArray(ground.instanceMatrix.array, dark++ * 16); }
      if (car.lamps.front > .1 && night > .25 && car.far < 110) for (const front of [true, false]) if (beams < light.instanceMatrix.count) {
        const {size: [wide, , long]} = set.model, mine = car === first && front, deep = front ? mine ? 27 : 15 : 4, own = mine ? 3.6 : 1; // the player drives by them
        T.makeScale(wide * (mine ? 4 : front ? 3.1 : 1.7), 1, front ? deep : -deep).setPosition(0, .03, (front ? 1 : -1) * (long / 2 + deep / 2 - .1));
        M.multiplyMatrices(car.matrix, T).toArray(light.instanceMatrix.array, beams * 16);
        light.geometry.attributes.glow.array.set(front ? [.17 * night * own, .155 * night * own, .12 * night * own, 0] : [(.05 + .1 * Math.min(1, car.lamps.back - .3)) * night, .004 * night, .003 * night, 0], beams++ * 4);
      }
    }
    for (const s of sets.values()) { fill(s.far, s.fars); fill(s.solid, s.nears); fill(s.clear, s.nears); for (const w of s.wheels) fill(w.mesh, s.nears * w.of.length); }
    fill(this.steer, near); fill(this.shadows, shadows); fill(this.treads, treads); if (wide) fill(wide, near); fill(ground, dark); fill(light, beams);
    if (this.fresh) { this.fresh--; for (const o of this.group.children) if (!o.count) { o.count = 1; o.visible = true; } } // at first each kind is drawn once as nothing, so that no shader is missing when a car comes near
    stats.near = near; stats.far = list.length - near;
  }

  /** A near car: its body rocks on the springs, its wheels stay on the ground. */
  whole(set, car, i, all, treads) {
    const {model, solid, wheels} = set, {sway} = car;
    M.copy(car.matrix);
    if (sway) M.multiply(T.makeRotationX(sway.pitch)).multiply(T.makeRotationZ(sway.roll)).multiply(T.makeTranslation(0, sway.up, 0));
    M.toArray(solid.instanceMatrix.array, i * 16); dress(solid.geometry.attributes, i, car, this.harm.row(car));
    if (model.steering) {
      const {at: [x, y, z], tilt} = model.steering, k = model.id === 'bus' ? 1.3 : 1;
      W.copy(M).multiply(T.makeTranslation(x, y, z)).multiply(T.makeRotationX(tilt * Math.PI / 180)).multiply(T.makeRotationZ(-(car.steer ?? 0) * 9)).multiply(T.makeScale(k, k, k)).toArray(this.steer.instanceMatrix.array, all * 16);
    } else this.steer.instanceMatrix.array.fill(0, all * 16, all * 16 + 16);
    for (const {of, mesh} of wheels) of.forEach((w, n) => {
      const [x, y, z] = w.at;
      W.copy(car.matrix).multiply(T.makeTranslation(x, w.radius + (car.lifts?.[model.wheels.indexOf(w)] ?? 0), z)).multiply(T.makeRotationY((w.steer ? car.steer ?? 0 : 0) + (w.side < 0 ? Math.PI : 0))).multiply(T.makeRotationX((car.spin ?? 0) / w.radius * w.side));
      W.toArray(mesh.instanceMatrix.array, (i * of.length + n) * 16);
      W.multiply(T.makeScale(.2, w.radius, w.radius)).toArray(this.treads.instanceMatrix.array, treads++ * 16);
    });
    return treads;
  }

  dispose() { this.group.removeFromParent(); this.group.traverse(o => { if (o.isInstancedMesh) { o.geometry.dispose(); o.material.dispose(); o.dispose(); } }); this.looks.dispose(); }
}

function dress({dress, lamps}, i, {paint, here = 1, lamps: {front, back, turn, reverse}}, harm = 0) {
  const a = dress.array, b = lamps.array, o = i * 4;
  a[o] = paint[0]; a[o + 1] = paint[1]; a[o + 2] = paint[2]; a[o + 3] = here < 1 ? here : 1 + harm; b[o] = front; b[o + 1] = back; b[o + 2] = turn; b[o + 3] = reverse;
}
function fill(mesh, count) {
  mesh.count = count; mesh.visible = count > 0;
  if (!count) return;
  mesh.instanceMatrix.needsUpdate = true; if (mesh.columns) mesh.columns.needsUpdate = true;
  for (const k of ['dress', 'lamps', 'row', 'glow']) if (mesh.geometry.attributes[k]) mesh.geometry.attributes[k].needsUpdate = true;
}

/** Something that nobody sees and that throws a shadow. local: where its corners are in what the instance's matrix places. */
function casts(name, local) {
  const m = new THREE.MeshBasicNodeMaterial({name, side: THREE.DoubleSide, colorWrite: false, depthWrite: false}), [x, y, z, at] = ['m0', 'm1', 'm2', 'm3'].map(k => attribute(k, 'vec4'));
  m.positionNode = vec3(0, -50, 0); m.castShadowPositionNode = x.mul(local.x).add(y.mul(local.y)).add(z.mul(local.z)).add(at).xyz;
  return m;
}

/** A flat square of one metre, looking up. rows: cuts along it. */
function plate(rows = 1) {
  const g = new THREE.PlaneGeometry(1, 1, 1, rows).rotateX(-Math.PI / 2), {uv: at, position} = g.attributes;
  for (let i = 0; i < at.count; i++) at.setXY(i, position.getX(i) + .5, position.getZ(i) + .5);
  return g;
}

/** SLICES times ROUND corners [x, y, z, 1] round a vehicle, read off its far level. */
function slices({levels: {far}, size: [, , long]}) {
  const p = far.attributes.position.array, index = far.index.array, top = new Float32Array(SLICES).fill(.3), belt = new Float32Array(SLICES).fill(.3), wide = new Float32Array(SLICES).fill(.2), high = new Float32Array(SLICES).fill(.1), all = [];
  for (let f = 0; f < index.length; f += 3) for (let u = 0; u <= 8; u++) for (let v = 0; v <= 8 - u; v++) { // points all over every triangle
    const [a, b, c] = [index[f] * 3, index[f + 1] * 3, index[f + 2] * 3], w = 8 - u - v; all.push([0, 1, 2].map(k => (p[a + k] * u + p[b + k] * v + p[c + k] * w) / 8));
  }
  const slice = z => Math.round((z / long + .5) * (SLICES - 1));
  const each = see => { for (const [x, y, z] of all) { const s = slice(z); if (s >= 0 && s < SLICES && y > .25) see(s, Math.abs(x), y); } };
  each((s, x, y) => { if (x < .3) top[s] = Math.max(top[s], y); if (y < .85) wide[s] = Math.max(wide[s], x); });
  each((s, x, y) => { if (x > wide[s] * .88 && x < wide[s] * 1.02) belt[s] = Math.max(belt[s], Math.min(y, top[s])); if (y > top[s] - .16) high[s] = Math.max(high[s], Math.min(x, wide[s])); });
  const out = [];
  for (let s = 0; s < SLICES; s++) {
    const z = (s / (SLICES - 1) - .5) * long * INSIDE, w = wide[s] * INSIDE, h = high[s] * INSIDE, t = top[s] - .05, b = belt[s] - .05;
    for (const [x, y] of [[w, .22], [w, b], [h, t], [-h, t], [-w, b], [-w, .22]]) out.push(x, y, z, 1);
  }
  return out;
}
