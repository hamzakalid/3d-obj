// The roll of paper behind and under the person, with its stands, and the room around it. Real
// shapes in the scene, so that every picture includes them. How the light falls on them is
// worked out here and not by lamps: a colour of paper then looks on the screen as it was chosen.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, cameraPosition, clamp, color, dot, exp, float, fract, fwidth, max, min, mix, normalGeometry, normalize, positionGeometry, positionWorld,
  select, smoothstep, sqrt, step, texture, uniform, uv, vec2, vec3, vec4
} from 'three/tsl';
import {LIGHTS, SETUPS} from './lights.js';

export {LIGHTS};
export const PAPERS = [
  ['chalk', 'Chalk', '#efefeb'], ['storm', 'Storm', '#8c979c'], ['pool', 'Pool', '#6fb3c4'], ['sky', 'Sky', '#a9cde2'], ['mint', 'Mint', '#9ed0b5'],
  ['fern', 'Fern', '#5f8f5a'], ['lemon', 'Lemon', '#f0d15a'], ['marigold', 'Marigold', '#e8a93a'], ['peach', 'Peach', '#f2b89a'], ['coral', 'Coral', '#e77f6c'],
  ['rose', 'Rose', '#e3a7b5'], ['lilac', 'Lilac', '#b9a8dc'], ['plum', 'Plum', '#5a3453'], ['ink', 'Ink', '#22324a'], ['black', 'Black', '#1e1f21']
].map(([id, name, color]) => ({id, name, color}));

export const DEPTH = 1.2; // metres from the person to where the paper hangs
export const ROOM_DEPTH = 2.6; // and to the wall of the room
const CURVE = 1, ROLL = .052, POLE = .012, OUT = .13; // radius of the sweep, of the roll, of the metal; how far beside the paper the stands are
const COVE = 40, SIDES = 16;
const PENCIL = '#c4261a', METAL = {light: '#3b4144', dark: '#0f1112'};
const BRIGHT = .95, GLOW = .2; // light from which on it is held back, and how much more there can be
const SHARP = 256, SOFT = 128; // pixels of the two blurred shadows
const rad = degrees => degrees * Math.PI / 180;

/** Undoes what the renderer's tone mapping (Khronos neutral) will do, for colours that must arrive as they are. */
export const exact = Fn(([c]) => {
  const d = .24, start = .76, peak = max(c.r, max(c.g, c.b)), squeezed = min(peak, .94);
  const open = mix(float(1), float(d * d).div(float(1).sub(squeezed)).sub(d - start).div(max(peak, 1e-4)), step(start, peak));
  const wide = c.mul(open), low = min(wide.r, min(wide.g, wide.b));
  return wide.add(select(low.lessThan(.04), sqrt(low.div(6.25)).sub(low), float(.04)));
});

/** Points from the front edge of the paper to the roll, as [z, y], with the direction the surface faces. */
function profile(front, height, depth) {
  const line = [[front, 0], [CURVE - depth + .001, 0]];
  // Rounder than a circle at its ends, so that light does not show where the curve begins.
  for (let i = 0; i <= COVE; i++) {
    const a = i / COVE * Math.PI / 2, n = 2 / 2.4;
    line.push([CURVE - depth - CURVE * Math.sin(a) ** n, CURVE - CURVE * Math.cos(a) ** n]);
  }
  line.push([-depth, height]);
  return line;
}

class Shape {
  constructor() { Object.assign(this, {place: [], turn: [], at: [], index: []}); }

  add(points, normals, uvs) {
    const n = this.place.length / 3;
    this.place.push(...points.flat());
    this.turn.push(...normals.flat());
    this.at.push(...uvs.flat());
    return n;
  }

  /** A tube from a to b, closed at its ends. */
  tube(a, b, r) {
    const from = new THREE.Vector3(...a), along = new THREE.Vector3(...b).sub(from), dir = along.clone().normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = dir.clone().cross(side), P = [], N = [], U = [];
    for (let i = 0; i <= SIDES; i++) {
      const t = i / SIDES * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(up, Math.sin(t));
      for (const end of [0, 1]) {
        P.push(from.clone().addScaledVector(along, end).addScaledVector(n, r).toArray());
        N.push(n.toArray());
        U.push([i / SIDES, end]);
      }
    }
    let o = this.add(P, N, U);
    for (let i = 0; i < SIDES; i++) this.index.push(o + i * 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 3);
    for (const end of [0, 1]) {
      const n = dir.clone().multiplyScalar(end * 2 - 1).toArray(), ring = P.filter((_, i) => i % 2 === end);
      o = this.add([from.clone().addScaledVector(along, end).toArray(), ...ring], [n, ...ring.map(() => n)], [[0, end], ...ring.map(() => [0, end])]);
      for (let i = 1; i <= SIDES; i++) this.index.push(o, o + i + (end ? 0 : 1), o + i + (end ? 1 : 0));
    }
  }

  /** A strip of `wide` metres along a line of [z, y]. uv: across, and the length along it from its end in metres. */
  strip(line, wide) {
    const P = [], N = [], U = [], n = line.length;
    let length = 0;
    const from = line.map(([z, y], i) => length += i ? Math.hypot(z - line[i - 1][0], y - line[i - 1][1]) : 0);
    line.forEach(([z, y], i) => {
      const [z0, y0] = line[Math.max(0, i - 1)], [z1, y1] = line[Math.min(n - 1, i + 1)], l = Math.hypot(z1 - z0, y1 - y0);
      for (const s of [-1, 1]) {
        P.push([s * wide / 2, y, z]);
        N.push([0, (z0 - z1) / l, (y1 - y0) / l]);
        U.push([(s + 1) / 2, length - from[i]]);
      }
    });
    const o = this.add(P, N, U);
    for (let i = 0; i < n - 1; i++) this.index.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3);
  }

  /** Puts the shape into a geometry that had one with the same parts before. */
  into(geometry) {
    for (const [name, values, size] of [['position', this.place, 3], ['normal', this.turn, 3], ['uv', this.at, 2]]) {
      const old = geometry.getAttribute(name);
      if (old) { old.array.set(values); old.needsUpdate = true; } else geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    }
    if (!geometry.index) geometry.setIndex(this.index);
  }
}

/** The person's shadow, taken from the shadow map of the key lamp and blurred: a little for the floor at their feet, more for the wall. */
class SoftShadow {
  constructor(light) {
    this.light = light;
    this.matrix = uniform(new THREE.Matrix4());
    this.size = uniform(new THREE.Vector2(1, 1)); // metres that the shadow map covers
    const make = size => new THREE.RenderTarget(size, size, {depthBuffer: false, generateMipmaps: false});
    this.targets = {a: make(SHARP), sharp: make(SHARP), b: make(SOFT), soft: make(SOFT)};
    this.passes = null;
  }

  /** `source(uv)` blurred along x or y over `sigma` metres. */
  pass(source, x, y, sigma, taps) {
    const material = new THREE.NodeMaterial(), spread = 2.2 * sigma / taps;
    let sum = float(0), total = 0;
    for (let i = -taps; i <= taps; i++) {
      const w = Math.exp(-.5 * (i * spread / sigma) ** 2);
      sum = sum.add(source(uv().add(vec2(x * i * spread, y * i * spread).div(this.size))).mul(w));
      total += w;
    }
    material.fragmentNode = vec4(sum.div(total), 0, 0, 1);
    return new THREE.QuadMesh(material);
  }

  /** Call once the lamp's own shadow map of this frame has been drawn. */
  update(renderer) {
    const {light: {shadow}, targets: {a, sharp, b, soft}} = this, map = shadow.map;
    if (!map?.depthTexture) return;
    if (this.map !== map) {
      this.map = map;
      this.passes?.forEach(p => p.material.dispose());
      const of = target => at => texture(target.texture, at).r;
      this.passes = [
        this.pass(at => texture(map.depthTexture, at).compare(.9999).oneMinus(), 1, 0, .012, 4), this.pass(of(a), 0, 1, .012, 4),
        this.pass(of(sharp), 1, 0, .05, 6), this.pass(of(b), 0, 1, .05, 6)
      ];
    }
    this.matrix.value.copy(shadow.matrix);
    const {left, right, top, bottom} = shadow.camera, old = renderer.getRenderTarget();
    this.size.value.set(right - left, top - bottom);
    [a, sharp, b, soft].forEach((target, i) => {
      renderer.setRenderTarget(target);
      this.passes[i].render(renderer);
    });
    renderer.setRenderTarget(old);
  }

  /** 0 in the light, 1 in the shadow. soft: 0 near the feet .. 1 far from the person. */
  at(place, soft) {
    const p = this.matrix.mul(vec4(place, 1)).xyz, at = vec2(p.x, p.y.oneMinus()), {targets} = this;
    return mix(texture(targets.sharp.texture, at).r, texture(targets.soft.texture, at).r, soft);
  }
}

export class StudioSet {
  /** `lamp`: the light whose shadow falls on the paper. Everything is in the frame of `group`. */
  constructor(lamp) {
    this.group = new THREE.Group();
    this.group.name = 'studio';
    this.shadow = new SoftShadow(lamp);
    this.size = {width: 0, height: 0, front: 0};
    const c = hex => uniform(new THREE.Color(hex)), v = (...xyz) => uniform(new THREE.Vector3(...xyz));
    this.u = {
      paper: c('#6fb3c4'), before: c('#6fb3c4'), pulled: uniform(99), // metres of the new paper that are out
      width: uniform(2.3), height: uniform(2.4), metal: c(METAL.light), dark: uniform(0),
      left: c('#fff'), right: c('#fff'), key: c('#000'), far: uniform(1), reach: uniform(2),
      lamp: v(0, 1, 1), aim: v(0, 0, -1), cone: uniform(new THREE.Vector2(-2, -3)), panes: uniform(0), tint: uniform(0),
      chart: uniform(0), tall: uniform(1.75), ink: c('#17191b'), eye: v(0, 1.4, 5),
      wall: c('#dfe3e6'), ground: c('#c3c9cb')
    };
    const mesh = (name, material, order) => {
      const it = new THREE.Mesh(new THREE.BufferGeometry(), material);
      Object.assign(it, {name, frustumCulled: false, renderOrder: order});
      this.group.add(it);
      return it;
    };
    // Drawn after the person, who hides much of it, and whose shadow map has to be there first.
    this.paper = mesh('paper', this.paperMaterial(), 1);
    this.stands = mesh('stands', this.metalMaterial(), 2);
    this.room = mesh('room', this.roomMaterial(), 3);
    this.room.visible = false;
    const room = new Shape();
    room.strip([[9, 0], [-ROOM_DEPTH, 0]], 40);
    room.strip([[-ROOM_DEPTH, 0], [-ROOM_DEPTH, 16]], 40);
    room.into(this.room.geometry);
    this.room.position.y = -.004;
    this.paper.onBeforeRender = renderer => {
      this.shadow.update(renderer);
      this.group.worldToLocal(this.u.eye.value.copy(this.camera.position));
    };
    this.resize(2.3, 2.4, 2.4);
  }

  /** How much light falls on a place (in the frame of the group) that faces `n`, before shadows of small things. */
  light(p, n) {
    const {u} = this, side = smoothstep(-1.5, 1.5, p.x);
    const to = u.lamp.sub(p), facing = max(0, dot(n, normalize(to))), beam = dot(normalize(to).negate(), u.aim);
    // The floor behind the person is the nearest the shadow comes to them; the wall the furthest.
    const flat = normalize(u.lamp.mul(vec3(1, 0, 1))), away = dot(p, flat).negate();
    const shade = this.shadow.at(positionWorld, smoothstep(.1, 1.1, away)).mul(smoothstep(-.35, 0, away));
    const key = u.key.mul(mix(float(1), facing.div(.65), .55)).mul(smoothstep(u.cone.y, u.cone.x, beam)).mul(this.window(p)).mul(shade.oneMinus());
    const middle = vec3(p.x, p.y.sub(1.05), p.z.mul(.5)), spread = exp(dot(middle, middle).div(u.reach.mul(u.reach)).negate());
    return mix(u.left, u.right, side).add(key).mul(mix(u.far, float(1), spread)).mul(n.y.mul(.05).add(1));
  }

  /** Sun through four panes, thrown at the wall from the side. */
  window(p) {
    const {panes, lamp} = this.u;
    const back = p.z.add(DEPTH).div(lamp.z.add(DEPTH)), x = p.x.sub(lamp.x.mul(back)).add(.35), y = p.y.sub(lamp.y.mul(back)).sub(p.x.mul(.22)).add(.1);
    const bar = (v, at, half) => smoothstep(half, half + .06, abs(v.sub(at)));
    const inside = (v, a, b) => smoothstep(a, a + .09, v).mul(smoothstep(b - .09, b, v).oneMinus());
    const glass = inside(x, -.75, .75).mul(inside(y, .45, 2.35)).mul(bar(x, 0, .025)).mul(bar(y, 1.05, .02)).mul(bar(y, 1.68, .02));
    return mix(float(1), glass.mul(1.1).add(.3), panes);
  }

  paperMaterial() {
    const {u} = this, material = new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide});
    material.colorNode = Fn(() => {
      const p = positionGeometry, n = normalize(normalGeometry), along = uv().y, half = u.width.mul(.5), edge = half.sub(abs(p.x));
      const rolled = step(u.height.add(.0001), p.y).max(step(p.z, -DEPTH - .001)); // on the roll itself
      // New paper comes down over the old one, with a shadow under its end.
      const ahead = along.sub(u.pulled), under = exp(max(ahead, 0).div(.05).negate()).mul(step(0, ahead)).mul(.4);
      const sheet = mix(u.paper, u.before, step(0, ahead).mul(rolled.oneMinus())).mul(under.oneMinus());
      const light = this.light(p, n).toVar();
      light.mulAssign(exp(along.div(.07).negate()).mul(.3).mul(rolled.oneMinus()).oneMinus()); // under the roll
      light.mulAssign(exp(edge.div(.03).negate()).mul(.07).oneMinus()); // the edges curl a little
      light.mulAssign(mix(float(1), max(0, n.y.mul(.8).add(n.z.mul(.6))).mul(.62).add(.42), rolled));
      // Studio lights off: the light stays in the middle.
      const r = vec2(p.x.div(1.15), p.y.sub(1.1).div(1.3)), dim = exp(dot(r, r).negate()).mul(.85).add(.2);
      light.mulAssign(mix(float(1), dim, u.dark));
      const grey = vec3(dot(sheet, vec3(.2126, .7152, .0722))), peak = max(light.r, max(light.g, light.b)), over = max(peak.sub(BRIGHT), 0);
      light.mulAssign(peak.sub(over).add(exp(over.div(GLOW).negate()).oneMinus().mul(GLOW)).div(max(peak, .001))); // the brightest light does not bleach the paper
      return exact(this.printed(mix(sheet, grey, u.tint), p, edge, rolled).mul(light));
    })();
    return material;
  }

  /** The height chart: lines every 10 cm from 1 m up, where they are for somebody standing at the middle. */
  printed(sheet, p, edge, rolled) {
    const {u} = this, {eye} = u;
    const y = eye.y.add(p.y.sub(eye.y).mul(eye.z.div(eye.z.sub(p.z)))), pixel = fwidth(y).max(1e-5);
    const line = (d, wide) => smoothstep(wide / 2 - .5, wide / 2 + .5, abs(d).div(pixel)).oneMinus();
    const tens = line(fract(y.div(.1).add(.5)).sub(.5).mul(.1), 1.2).mul(step(.95, y)).mul(step(y, 2.15)).mul(.26), mine = line(y.sub(u.tall), 3.2);
    const on = u.chart.mul(step(.06, edge)).mul(rolled.oneMinus());
    return mix(mix(sheet, u.ink, tens.mul(on)), color(PENCIL), mine.mul(on));
  }

  metalMaterial() {
    const {u} = this, material = new THREE.MeshBasicNodeMaterial(), n = normalize(normalGeometry);
    const lit = max(0, dot(n, normalize(vec3(-.45, .55, .7))));
    material.colorNode = exact(u.metal.mul(lit.mul(.75).add(.62)).add(lit.pow(24).mul(.12)));
    return material;
  }

  roomMaterial() {
    const {u} = this, material = new THREE.MeshBasicNodeMaterial(), p = positionGeometry, n = normalGeometry;
    // A soft shadow where the paper lies on the floor.
    const beside = max(abs(p.x).sub(u.width.mul(.5)), p.z.add(DEPTH).negate()), under = exp(max(beside, 0).div(.05).negate()).mul(.3);
    material.colorNode = exact(mix(u.wall, u.ground.mul(under.oneMinus()), step(.5, n.y)));
    return material;
  }

  /** Remembers everything that can be set here. Returns what puts it back. */
  keep() {
    const {u, size, room, unrolling, paper, stands} = this, was = Object.entries(u).map(([name, {value}]) => [name, value.clone?.() ?? value]);
    const shown = [paper, stands, room].map(o => [o, o.visible]), {width, height, front} = size;
    return () => {
      for (const [name, value] of was) if (value.clone) u[name].value.copy(value); else u[name].value = value;
      for (const [o, visible] of shown) o.visible = visible;
      this.unrolling = unrolling;
      this.resize(width, height, front);
    };
  }

  /** Metres: width of the paper, height of the roll above the floor, and how far the paper reaches in front of the person. */
  resize(width, height, front) {
    const {size, u} = this;
    if (Math.abs(size.width - width) + Math.abs(size.height - height) + Math.abs(size.front - front) < 1e-4) return false;
    Object.assign(size, {width, height, front});
    u.width.value = width;
    u.height.value = height;
    const paper = new Shape(), metal = new Shape(), back = -DEPTH - ROLL, half = width / 2;
    paper.strip(profile(front, height, DEPTH), width);
    paper.tube([-half - .025, height, back], [half + .025, height, back], ROLL);
    paper.into(this.paper.geometry);
    metal.tube([-half - OUT - .07, height, back], [half + OUT + .07, height, back], POLE);
    for (const s of [-1, 1]) {
      const x = s * (half + OUT);
      metal.tube([x, .1, back], [x, height + .07, back], POLE);
      metal.tube([x, height - .035, back], [x, height + .035, back], POLE * 1.9);
      metal.tube([x, .4, back], [x, .46, back], POLE * 1.7);
      for (const a of [90, 210, 330]) {
        const dx = Math.cos(rad(a)) * .42, dz = Math.sin(rad(a)) * .42;
        metal.tube([x, .43, back], [x + dx, .012, back + dz], POLE * .75);
        metal.tube([x, .16, back], [x + dx * .52, .225, back + dz * .52], POLE * .5);
      }
    }
    metal.into(this.stands.geometry);
    return true;
  }

  /** Lamps for the paper; those for the person belong to the stage. */
  setLight(id) {
    const {u} = this, {key, paper} = SETUPS[id];
    for (const name of ['left', 'right', 'key']) u[name].value.set(paper[name][0]).multiplyScalar(paper[name][1]);
    u.far.value = paper.far;
    u.reach.value = paper.reach;
    u.panes.value = paper.panes ?? 0;
    u.tint.value = paper.tint ?? 0;
    u.lamp.value.set(...key.place);
    u.aim.value.set(0, 1, -.15).sub(u.lamp.value).normalize();
    if (paper.cone) u.cone.value.set(...paper.cone.map(a => Math.cos(rad(a))));
    else u.cone.value.set(-2, -3);
  }

  setDark(on) {
    this.u.dark.value = on ? 1 : 0;
    this.u.metal.value.set(on ? METAL.dark : METAL.light);
  }

  setRoom(hex) {
    this.room.visible = Boolean(hex);
    if (!hex) return;
    const {wall, ground} = this.u;
    wall.value.set(hex);
    ground.value.copy(wall.value).multiplyScalar(.72);
  }

  /** Another colour. unroll: show it coming down over the old one, see step(). */
  setColor(hex, unroll) {
    const {u} = this;
    u.before.value.copy(u.paper.value);
    u.paper.value.set(hex);
    const {r, g, b} = u.paper.value;
    u.ink.value.set(.2126 * r + .7152 * g + .0722 * b > .2 ? '#17191b' : '#f4f5f4');
    this.unrolling = unroll ? {t: 0, seconds: unroll} : null;
    u.pulled.value = unroll ? 0 : 99;
  }

  /** Moves paper that is unrolling. True while it does. */
  step(dt) {
    const {unrolling: it, size, u} = this;
    if (!it) return false;
    it.t = Math.min(1, it.t + dt / it.seconds);
    const k = 1 - (1 - it.t) ** 2.4;
    u.pulled.value = it.t < 1 ? k * (size.height + DEPTH + size.front) : 99;
    if (it.t === 1) this.unrolling = null;
    return true;
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.paper, this.stands, this.room]) { m.geometry.dispose(); m.material.dispose(); }
  }
}
