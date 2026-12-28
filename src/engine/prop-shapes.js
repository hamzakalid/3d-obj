// Things to sit on and hold, built from plain geometry. Each function returns a THREE.Group.
// Hand-held things have their origin where the hand closes; +y runs along the handle out of
// the thumb's side of the fist, +z is where the knuckles point. Furniture stands on y = 0 and
// faces +z. Sizes are metres.
import * as THREE from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {TessellateModifier} from 'three/addons/modifiers/TessellateModifier.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {rise} from './grip.js';

const PAINT = {
  oak: {color: '#c39a6b', roughness: .55}, walnut: {color: '#6d4a34', roughness: .5, clearcoat: .25, clearcoatRoughness: .5},
  steel: {color: '#c3c8cc', roughness: .28, metalness: 1}, iron: {color: '#50565c', roughness: .45, metalness: .85},
  brass: {color: '#c2a05e', roughness: .32, metalness: 1}, black: {color: '#1f2226', roughness: .5},
  glossy: {color: '#14171b', roughness: .16, clearcoat: 1}, screen: {color: '#0c1116', roughness: .1, clearcoat: 1, emissive: '#9fc4d8', emissiveIntensity: .55},
  cream: {color: '#efe9dd', roughness: .6}, card: {color: '#c4a27c', roughness: .85}, tape: {color: '#d9c39a', roughness: .35},
  cloth: {color: '#7d959b', roughness: .92, sheen: .4, sheenRoughness: .7, sheenColor: '#b9c9cc'}, red: {color: '#a8443a', roughness: .42, clearcoat: .5},
  green: {color: '#5f8072', roughness: .42, clearcoat: .4}, leather: {color: '#7b4a30', roughness: .62}, spruce: {color: '#d6a866', roughness: .3, clearcoat: .8, clearcoatRoughness: .2},
  paper: {color: '#f5f2ea', roughness: .9}, print: {color: '#8d8a84', roughness: .9}, apple: {color: '#b23a30', roughness: .3, clearcoat: .6}, glass: {color: '#d5e6e8', roughness: .05, clearcoat: 1, opacity: .16, depthWrite: false}, water: {color: '#5fb0c9', roughness: .08, clearcoat: 1, opacity: .34, depthWrite: false}, rope: {color: '#c9b083', roughness: .95}, sleeve: {color: '#96694a', roughness: .9}
};

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rad = THREE.MathUtils.degToRad;
const at = (geometry, x = 0, y = 0, z = 0) => geometry.translate(x, y, z);

/** A round bar from a to b, optionally tapered. */
function rod(a, b, r0, r1 = r0, sides = 12) {
  a = V(...a);
  const d = V(...b).sub(a), length = d.length();
  return new THREE.CylinderGeometry(r1, r0, length, sides, 1).translate(0, length / 2, 0)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate(a.x, a.y, a.z);
}
const box = (w, h, d, r = .006, steps = 1) => new RoundedBoxGeometry(w, h, d, steps, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
/** Turned on a lathe: [[radius, height], ...] from the bottom up. */
const turned = (profile, sides = 28) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
/** A bent bar through points; `radius` may be a function of 0..1. */
function bent(points, radius, steps = 24, sides = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p)));
  if (typeof radius === 'number') return new THREE.TubeGeometry(curve, steps, radius, sides);
  const tube = new THREE.TubeGeometry(curve, steps, 1, sides), {position} = tube.attributes, c = V(0, 0, 0);
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= sides; j++) {
    const k = i * (sides + 1) + j;
    curve.getPointAt(i / steps, c);
    position.setXYZ(k, ...['x', 'y', 'z'].map(a => c[a] + (position[`get${a.toUpperCase()}`](k) - c[a]) * radius(i / steps)));
  }
  tube.computeVertexNormals();
  return tube;
}
/** Ground thinner and thinner (x) from one place along z to another, down to `share` of what it was. */
function thinner(geometry, from, to, share) {
  const {position} = geometry.attributes;
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - (1 - share) * Math.min(1, Math.max(0, (position.getZ(i) - from) / (to - from)))));
  geometry.computeVertexNormals();
  return geometry;
}
/** A rope of three strands along a curve, twisted once every `lay` metres. */
function twisted(curve, lay, {rings = 7, thick = .0135, turn = 0} = {}) {
  const length = curve.getLength(), steps = Math.ceil(length / lay * rings), tube = new THREE.TubeGeometry(curve, steps, 1, 6), {position} = tube.attributes;
  const frames = curve.computeFrenetFrames(steps, false), c = V(0, 0, 0);
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    const n = frames.normals[i], b = frames.binormals[i];
    for (let j = 0; j <= 6; j++) {
      const a = j * Math.PI / 3 + i / steps * length / lay * 2 * Math.PI + turn, r = j % 2 ? thick * .66 : thick, x = r * Math.cos(a), y = r * Math.sin(a);
      position.setXYZ(i * 7 + j, c.x + x * n.x + y * b.x, c.y + x * n.y + y * b.y, c.z + x * n.z + y * b.z);
    }
  }
  tube.computeVertexNormals();
  return tube;
}
/** A leather band: a strip along a curve, as wide as 2 * `half` along `way`. */
function band(points, way, half = .017, thick = .0035, steps = 26) {
  const curve = new THREE.CatmullRomCurve3(points), side = way.clone().normalize(), out = V(0, 0, 0), tube = new THREE.TubeGeometry(curve, steps, 1, 4), {position} = tube.attributes, c = V(0, 0, 0);
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    out.crossVectors(side, curve.getTangentAt(i / steps)).normalize();
    [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 1]].forEach(([a, b], j) => position.setXYZ(i * 5 + j, ...['x', 'y', 'z'].map(k => c[k] + a * half * side[k] + b * thick / 2 * out[k])));
  }
  tube.computeVertexNormals();
  return tube;
}
/** A flat outline [[x, y], ...] given thickness, with soft edges. */
function cut(outline, thick, bevel = .004, smooth = false) {
  const points = outline.map(p => new THREE.Vector2(...p));
  const shape = new THREE.Shape(smooth ? new THREE.SplineCurve([...points, points[0]]).getPoints(points.length * 5) : points);
  const depth = Math.max(.0005, thick - 2 * bevel);
  return new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8})
    .translate(0, 0, -depth / 2);
}

/** {paint: [geometries]} -> one mesh per paint. */
function assemble(parts) {
  const group = new THREE.Group();
  for (const [paint, list] of Object.entries(parts)) {
    const geometry = mergeGeometries(list.map(g => {
      const plain = g.index ? g.toNonIndexed() : g;
      for (const name of Object.keys(plain.attributes)) if (!['position', 'normal', 'uv'].includes(name)) plain.deleteAttribute(name);
      plain.clearGroups();
      return plain;
    }));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial(PAINT[paint]));
    mesh.name = paint;
    mesh.receiveShadow = true;
    mesh.castShadow = !PAINT[paint].opacity;
    group.add(mesh);
  }
  return group;
}

/** Bends a slab around the vertical axis so that its sides come forward by `by`. */
function curl(geometry, half, by) {
  const fine = new TessellateModifier(half / 3, 8).modify(geometry), {position, normal} = fine.attributes, n = V();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / half;
    position.setZ(i, position.getZ(i) + by * x ** 2);
    n.fromBufferAttribute(normal, i);
    normal.setXYZ(i, ...n.setX(n.x - 2 * by * x / half * n.z).normalize());
  }
  return fine;
}

const blade = (length, wide, thick) => {
  const g = new THREE.CylinderGeometry(1, 1, length, 4, 6).toNonIndexed(), {position} = g.attributes; // a rhombus, drawn to a point
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) + length / 2, tip = Math.min(1, Math.max(0, length - y) / (wide * 1.6)), s = Math.max(.02, tip ** .7) * (1 - .22 * y / length);
    position.setXYZ(i, position.getX(i) * thick / 2 * s, y, position.getZ(i) * wide / 2 * s);
  }
  g.computeVertexNormals();
  return g;
};
const sword = (length, wide, grip, guard) => assemble({
  steel: [at(blade(length, wide, .009), 0, grip * .4 + .012, 0)],
  brass: [at(box(.022, .02, guard, .008), 0, grip * .4, 0), at(new THREE.SphereGeometry(.021, 16, 10), 0, -grip * .6 - .012, 0)],
  leather: [rod([0, -grip * .6, 0], [0, grip * .4, 0], .0125, .0145)]
});
/** Tools with a wooden handle from y = -down to y = up. */
const handle = (down, up, r = .0145) => at(turned([[0, -down], [r * 1.15, -down + .003], [r * 1.2, -down + .02], [r, -down + .08], [r * .95, up - .05], [r * 1.05, up]], 14));

const BACK = {curl: .03, front: .019}, backWidth = width => Math.min(width - .04, .42);
/** How far the front of a chair's back stands before its seat's rear edge, `x` metres from the middle. */
export const backrest = (width, x) => (Math.abs(x) < backWidth(width) / 2 ? BACK.front + BACK.curl * (2 * x / backWidth(width)) ** 2 : -.02);

/** The middle and half the thickness of a guitar's neck with its board. */
export const NECK = {z: .042, deep: .0125};

/** Where the circle of a watering can's handle lies. */
export const CAN = {y: -.085, z: -.025, r: .085, body: {core: [V(0, -.12, 0), V(0, -.18, 0), V(0, -.24, 0), V(0, -.13, .16)], wide: .09, stiff: true}};

/** Notes where somebody can sit on it: height of the middle, width, depth, and how much a metre it falls to the front. */
const seated = (object, height, width, depth, fall = 0) => { object.userData.seat = {height, width, depth, fall}; return object; };

/** `page`: how high the paper lies above the spine, at `u` = 0..1 from there to the edge. */
export const BOOK = {width: .15, height: .21, strips: 4, strip: .036, page: u => .0106 + rise(Math.min(1, u)) + .012 * Math.sin(Math.PI * Math.min(1, u * 1.15))};

/** Where a door knob is grasped: from the edge of the door, from the middle of the leaf, and its radius. */
export const KNOB = {x: .044, z: .07, r: .027};

/** How the loose end of a rope hangs down, `aside` and `off` in front of where it is held, and lies in rings on the floor. */
export function ropeEnd({drop, coil, aside, off}) {
  const rings = Array.from({length: 15}, (_, i) => { const a = i * .72; return V(aside + .16 * Math.sin(a), coil - .15 * Math.cos(a), .012 - drop + .0016 * i); }).reverse();
  return new THREE.CatmullRomCurve3([V(0, .012, 0), V(aside * .1, off * .2 - .01, -.02), V(aside * .3, off * .5 - .012, -.08), V(aside, off + .02, -drop * .5), V(aside + .01, Math.max(off + .02, coil * .45), -drop * .9), ...rings]);
}

export const SHAPES = {
  /** seat: height of its middle, which falls to the front by `fall` a metre; back: height above the seat, lean (radians). */
  chair({seat = .45, width = .46, depth = .44, back = .42, lean = .16, fall = 0}) {
    const w = width / 2, d = depth / 2, wood = [], soft = [], tilt = Math.atan(fall), on = z => seat - fall * z;
    const lay = (g, y) => g.rotateX(tilt).translate(0, seat - y, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) wood.push(rod([x * (w - .01), 0, z * (d - .01) - (z < 0 ? .03 : 0)], [x * (w - .05), on(z * d) - .045, z * (d - .05)], .011, .018));
    wood.push(lay(box(width - .07, .035, depth - .07, .012), .05));
    soft.push(lay(box(width, .045, depth, .021, 3), .0225));
    const top = back + .04, half = backWidth(width) / 2, post = (x, y) => [x * (half - .035), on(-d) - .04 + y, -d - .009 - Math.sin(lean) * y];
    for (const x of [-1, 1]) wood.push(rod(post(x, 0), post(x, top - .02), .013, .0105));
    soft.push(curl(box(2 * half, back * .52, .03, .014, 3), half, BACK.curl).rotateX(-lean).translate(0, on(-d) + top - back * .27, -d + .004 - Math.sin(lean) * (top - back * .27)));
    return seated(assemble({oak: wood, cloth: soft}), seat, width, depth, fall);
  },
  stool({seat = .45, width = .36}) {
    const r = width / 2, legs = [];
    for (let i = 0; i < 4; i++) {
      const a = (i + .5) * Math.PI / 2, x = Math.sin(a), z = Math.cos(a);
      legs.push(rod([x * r * .98, 0, z * r * .98], [x * r * .62, seat - .05, z * r * .62], .012, .017));
    }
    legs.push(new THREE.TorusGeometry(r * .84, .009, 8, 32).rotateX(Math.PI / 2).translate(0, seat * .36, 0));
    return seated(assemble({oak: legs, cloth: [turned([[0, seat - .055], [r * .9, seat - .055], [r, seat - .04], [r, seat - .018], [r * .93, seat - .004], [r * .5, seat], [0, seat]])]}), seat, width * .9, width * .9);
  },
  /** Its near edge is at z = 0, so that it can be pushed up to somebody. */
  table({height = .74, width = 1.1, depth = .6}) {
    const x = width / 2 - .06, legs = [];
    for (const sx of [-1, 1]) for (const z of [.06, depth - .06]) legs.push(rod([sx * (x + .02), 0, z], [sx * x, height - .02, z], .013, .02));
    return assemble({oak: [at(box(width, .026, depth, .012, 3), 0, height - .013, depth / 2), ...legs, at(box(width - .16, .045, .018, .005), 0, height - .048, depth - .07)]});
  },
  /** Pushed from behind: the bar is at z = 0, the load begins `reach` in front of it. */
  trolley({width = .6, height = 1, reach = .1, depth = .72}) {
    const w = width / 2, z = reach + depth / 2, deck = .19, iron = [at(box(width, .035, depth, .012, 2), 0, deck - .0175, z)], tyres = [], load = [], tape = [];
    const side = x => [[x, deck - .02, reach + .03], [x, deck + .25, reach + .02], [x, height - .16, .035], [x * .97, height - .03, .004], [x * .84, height, 0]];
    for (const x of [-1, 1]) {
      iron.push(bent(side(x * (w - .03)), .0135, 28, 10));
      for (const end of [-1, 1]) {
        const wz = z + end * (depth / 2 - .11), wx = x * (w - .06);
        tyres.push(at(new THREE.CylinderGeometry(.065, .065, .034, 24).rotateZ(Math.PI / 2), wx, .065, wz));
        iron.push(at(box(.05, .1, .022, .006), wx, .115, wz), at(new THREE.CylinderGeometry(.022, .022, .046, 14).rotateZ(Math.PI / 2), wx, .065, wz));
      }
    }
    const grip = [rod([-(w - .03) * .85, height, 0], [(w - .03) * .85, height, 0], .0165, .0165, 16)];
    for (const [bw, bh, bd, x, y, bz] of [[.5, .27, .6, 0, 0, 0], [.3, .2, .36, -.07, .27, .04]]) {
      load.push(at(box(bw, bh, bd, .006), x, deck + y + bh / 2, z + bz));
      tape.push(at(box(.05, bh + .002, bd + .002, .006), x, deck + y + bh / 2, z + bz));
    }
    return assemble({iron, black: [...tyres, ...grip], card: load, tape});
  },
  /** A glass door in its frame. The second child is the leaf, which turns about x = width / 2; at its other side is a KNOB, `knob` high. */
  door({width = .84, height = 2.02, knob: high = 1}) {
    const w = width / 2, stile = .085, y = height / 2, frame = [-1, 1].map(x => at(box(.05, height + .06, .1, .006), x * (w + .031), y + .03, 0));
    frame.push(at(box(width + .112, .05, .1, .006), 0, height + .035, 0));
    const slab = (wide, tall, x, h) => at(box(wide, tall, .036, .004), x - width, h, 0), knob = [];
    for (const side of [-1, 1]) {
      const turn = g => at(g.rotateX(side * Math.PI / 2), KNOB.x - width, high, side * .018);
      knob.push(turn(turned([[0, 0], [.026, 0], [.026, .006], [.011, .011], [.0095, .026], [.019, .034], [KNOB.r, .048], [KNOB.r * .97, .058], [.017, .069], [0, .073]], 24)));
    }
    const leaf = assemble({oak: [slab(stile, height - .006, stile / 2 + .003, y), slab(stile, height - .006, width - stile / 2 - .003, y), slab(width - 2 * stile, .1, w, height - .053), slab(width - 2 * stile, .2, w, .103)],
      glass: [at(box(width - 2 * stile, height - .29, .008, .002), -w, y + .05, 0)], brass: knob});
    leaf.position.x = w;
    return assemble({cream: frame}).add(leaf);
  },
  /** A post with a box; the red button at `height` faces -z and stands .012 out of the box, whose front is z = 0. Its last child is the button. */
  button({height = 1.3}) {
    const group = assemble({iron: [rod([0, .01, .03], [0, height - .06, .03], .021, .021, 18), at(turned([[0, 0], [.1, 0], [.1, .012], [.03, .02], [0, .02]], 32), 0, 0, .03)],
      cream: [at(box(.11, .17, .06, .014, 3), 0, height, .03)], steel: [at(turned([[.034, 0], [.034, .004], [.027, .004], [.027, 0]], 32).rotateX(-Math.PI / 2), 0, height, 0)]});
    return group.add(assemble({red: [at(turned([[0, -.012], [.0262, -.012], [.0262, .009], [.022, .012], [0, .0125]], 32).rotateX(-Math.PI / 2), 0, height, 0)]}));
  },
  /** As much water as somebody needs to swim in, with small waves on top. */
  water({depth = 1, radius = 1.2}) {
    const around = 60, top = new THREE.RingGeometry(.001, radius, around, 30).rotateX(-Math.PI / 2), {position: P} = top.attributes;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), calm = 1 - (Math.hypot(x, z) / radius) ** 6; // the rim is level
      P.setY(i, depth + calm * .009 * (Math.sin(9 * x + 5 * z) + Math.sin(13 * z - 6 * x + 2) + .6 * Math.sin(21 * x + 17 * z + 1)));
    }
    top.computeVertexNormals();
    return assemble({water: [top, at(new THREE.CylinderGeometry(radius, radius, depth, around, 1, true), 0, depth / 2, 0)]});
  },
  /** Leans away from the climber by `lean` a metre. The last child holds the rungs, one every `step`, and may be moved up by as much. */
  ladder({step = .33, count = 6, lean = .08, width = .42}) {
    const w = width / 2, top = step * count, on = (x, y, back = 0) => [x, y, y * lean + back], rail = x => at(box(.022, Math.hypot(top + .06, top * lean), .06, .005).rotateX(Math.atan(lean)), x, top / 2 + .03, top / 2 * lean);
    const bar = y => rod(on(-w, y), on(w, y), .0125, .0125, 14);
    return assemble({steel: [rail(-w), rail(w), bar(top)]}).add(assemble({steel: Array.from({length: count}, (_, i) => bar(i * step))}));
  },
  /** A box to carry, resting on y = 0. */
  parcel({width = .34, height = .24, depth = .28}) {
    return assemble({card: [at(box(width, height, depth, .006), 0, height / 2, 0)],
      tape: [at(box(.05, height + .002, depth + .002, .006), 0, height / 2, 0)], paper: [at(box(.09, .0015, .06, .0005), width * .27, height + .0005, depth * .2)]});
  },
  drum({height = .62, radius = .18}) {
    const deep = .135, low = height - deep, stand = [];
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + Math.PI, x = Math.sin(a), z = Math.cos(a); // one leg goes between the feet of the player
      stand.push(rod([x * .22, .008, z * .22], [0, low * .55, 0], .008), rod([0, low * .7, 0], [x * radius * .9, low + .01, z * radius * .9], .007));
    }
    stand.push(rod([0, low * .35, 0], [0, low * .75, 0], .012));
    const hoop = y => new THREE.TorusGeometry(radius + .004, .007, 8, 36).rotateX(Math.PI / 2).translate(0, y, 0);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      stand.push(rod([Math.sin(a) * (radius + .008), low + .015, Math.cos(a) * (radius + .008)], [Math.sin(a) * (radius + .008), height - .01, Math.cos(a) * (radius + .008)], .004, .004, 6));
    }
    return assemble({red: [turned([[radius, low + .008], [radius, height - .008]], 36)], steel: [hoop(low + .008), hoop(height - .006), ...stand],
      cream: [turned([[radius, height - .004], [0, height - .002]], 36), turned([[0, low + .006], [radius, low + .008]], 36)]});
  },
  /** A steering wheel whose hub is the origin and whose rim lies in the x-y plane, on a post to the floor. Its first child turns. */
  wheel({radius = .18, height = .8, tilt = .5}) {
    const rim = [new THREE.TorusGeometry(radius, .0145, 12, 44)], spokes = [], metal = [], group = new THREE.Group();
    for (const a of [-Math.PI / 2, .06, Math.PI - .06]) spokes.push(rod([0, 0, .012], [Math.cos(a) * radius, Math.sin(a) * radius, 0], .013, .009));
    rim.push(new THREE.CylinderGeometry(.045, .055, .04, 24).rotateX(Math.PI / 2));
    // Everything below is drawn upright and turned back by the tilt of the wheel.
    const back = g => g.rotateX(-tilt), foot = -height, z = .42;
    metal.push(rod([0, 0, .02], [0, 0, .2], .018));
    metal.push(back(rod([0, -Math.sin(tilt) * .2, Math.cos(tilt) * .2], [0, foot + .02, z], .02)), back(at(box(.34, .024, .22, .01), 0, foot + .012, z)));
    group.add(assemble({black: rim, iron: spokes}), assemble({iron: metal}));
    return group;
  },

  phone: () => assemble({glossy: [box(.072, .149, .0085, .004, 3), at(box(.024, .026, .003, .0014), -.018, .055, -.005)], screen: [at(box(.066, .142, .001, .0004), 0, 0, .0041)]}),
  /** A cup to go: its lid hides that nothing moves inside. */
  cup: () => assemble({
    cream: [turned([[0, -.062], [.028, -.062], [.03, -.058], [.0405, .05], [.042, .052]])], sleeve: [turned([[.0325, -.035], [.0333, -.036], [.0395, .022], [.0388, .023]])],
    black: [turned([[.042, .049], [.0435, .053], [.0425, .058], [.04, .06], [.0385, .068], [.034, .07], [.03, .066], [0, .066]])]
  }),
  apple: () => assemble({apple: [turned(Array.from({length: 15}, (_, i) => { // a heart turned around
    const a = (i / 14 - .5) * Math.PI, r = .036 * Math.cos(a) * (1 + .1 * Math.sin(a));
    return [Math.max(0, r), .036 * Math.sin(a) - Math.sign(a) * .011 * Math.exp(-((r / .012) ** 2))];
  }), 24)],
    walnut: [bent([[0, .024, 0], [.001, .034, 0], [.005, .045, .001]], .0016, 6, 6)]}),
  microphone: () => assemble({black: [turned([[0, -.115], [.011, -.115], [.012, -.11], [.0135, 0], [.018, .055], [.019, .06], [0, .06]])],
    steel: [at(new THREE.SphereGeometry(.026, 22, 16).scale(1, 1.08, 1), 0, .083, 0)], iron: [new THREE.TorusGeometry(.0245, .0035, 8, 28).rotateX(Math.PI / 2).translate(0, .078, 0)]}),
  pen: () => assemble({green: [rod([0, -.02, 0], [0, .1, 0], .0042, .0042, 10)], black: [rod([0, -.036, 0], [0, -.02, 0], .001, .0042, 10), at(box(.003, .034, .0045, .001), 0, .08, .005)]}),
  /** Sheets lying on y = 0, written on so far that whoever sits at the -z edge has room to go on. */
  paper: () => assemble({paper: [at(box(.21, .004, .297, .0015), 0, .002, 0)],
    print: [.15, .143, .152, .147, .09, 0, .151, .14, .149, .066].map((long, i) => at(new THREE.PlaneGeometry(long, .0016).rotateX(-Math.PI / 2), .078 - long / 2, .0043, .12 - i * .0115)).filter((_, i) => i !== 5)}),
  /** An open book, spine along y, pages facing +z. A loose leaf of four strips, each turning about the edge of the last, waits in its right half. */
  book() {
    const {width, height} = BOOK, leaf = (s, thick, inset, lift) => {
      const g = new THREE.BoxGeometry(width - inset, height - inset, thick, 10, 1, 1).translate(s * width / 2, 0, lift), {position} = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const u = Math.min(1, Math.abs(position.getX(i)) / width);
        position.setZ(i, position.getZ(i) + rise(u) + (lift > .003 ? .012 * Math.sin(Math.PI * Math.min(1, u * 1.15)) : 0));
      }
      g.computeVertexNormals();
      return g;
    };
    const lines = [-1, 1].flatMap(s => Array.from({length: 15}, (_, i) => {
      const short = i % 5 === 4 ? .6 : 1, g = new THREE.PlaneGeometry(.108 * short, .0022, 8, 1).translate(s * .074 - .054 * (1 - short), .078 - i * .0105, 0), {position} = g.attributes;
      for (let k = 0; k < position.count; k++) position.setZ(k, BOOK.page(Math.abs(position.getX(k)) / width) + .0006);
      return g;
    }));
    const group = assemble({green: [leaf(-1, .003, 0, 0), leaf(1, .003, 0, 0), box(.012, height, .005, .002)], paper: [leaf(-1, .009, .008, .0061), leaf(1, .009, .008, .0061)], print: lines});
    let onto = group;
    for (let i = 0; i < BOOK.strips; i++) {
      const strip = assemble({paper: [new THREE.BoxGeometry(BOOK.strip, height - .01, .0007).translate(BOOK.strip / 2, 0, 0)]});
      strip.name = `leaf ${i + 1}`;
      strip.position.x = i ? BOOK.strip : 0;
      if (!i) strip.position.z = .007;
      onto.add(strip);
      onto = strip;
    }
    return group;
  },
  ball() {
    const seam = Array.from({length: 48}, (_, i) => { const a = i * Math.PI / 24; return V(.0337 * Math.cos(a) + .0113 * Math.cos(3 * a), .0337 * Math.sin(a) - .0113 * Math.sin(3 * a), .039 * Math.sin(2 * a)); });
    return assemble({cream: [new THREE.IcosahedronGeometry(.045, 4)], red: [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam, true), 96, .0014, 5, true)]});
  },

  sword: () => sword(.8, .05, .17, .19),
  greatsword: () => sword(1.0, .06, .36, .26),
  /** fist: where the hand closes on its inside, and which way the bar runs there; strap: where a band goes around the forearm, how wide that is, and which way it runs. */
  shield({size = 1, fist = [[.12, 0, -.06], [0, 1, 0]], strap = [[-.06, 0, -.06], .045, [1, 0, 0]]} = {}) {
    const r = .3 * size, dome = (from, to, lift) => turned([0, .2, .4, .6, .8, 1].map(t => from + (to - from) * t).map(s => [s, lift + .06 * (1 - (s / r) ** 2)]).reverse(), 44).rotateX(Math.PI / 2);
    const studs = Array.from({length: 12}, (_, i) => at(new THREE.SphereGeometry(.009, 8, 6), Math.sin(i * Math.PI / 6) * (r - .014), Math.cos(i * Math.PI / 6) * (r - .014), .012));
    const inside = turned([[0, .05], [.16, .036], [r, -.008]].map(([s, y]) => [s, y]), 44).rotateX(Math.PI / 2);
    const inner = p => .05 * (1 - Math.min(1, Math.hypot(p.x, p.y) / r) ** 2) - .012, belts = [];
    const [middle, way] = fist.map(p => V(...p)), ends = [-1, 1].map(s => middle.clone().addScaledVector(way.normalize(), s * .062));
    belts.push(bent([[ends[0].x, ends[0].y, inner(ends[0])], [ends[0].x, ends[0].y, ends[0].z + .008], ends[0].clone().lerp(middle, .12).toArray(), middle.toArray(), ends[1].clone().lerp(middle, .12).toArray(), [ends[1].x, ends[1].y, ends[1].z + .008], [ends[1].x, ends[1].y, inner(ends[1])]], .0105, 30, 10));
    const [place, wide, along] = [V(...strap[0]), strap[1], V(...strap[2]).setZ(0).normalize()], across = V(-along.y, along.x, 0);
    const loop = Array.from({length: 11}, (_, i) => { const a = Math.PI * (i / 10 - .5); return place.clone().addScaledVector(across, wide * Math.sin(a) * 1.02).add(V(0, 0, -wide * Math.cos(a))); });
    for (const s of [0, 10]) loop[s].z = inner(loop[s]);
    belts.push(band(loop, along));
    return assemble({green: [dome(.0001, r, 0)], walnut: [inside], leather: belts, steel: [new THREE.TorusGeometry(r, .011, 8, 56), at(new THREE.SphereGeometry(.07, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, .7), 0, 0, .05), ...studs]});
  },
  spear: () => assemble({walnut: [rod([0, -.85, 0], [0, .85, 0], .0125, .0125)], steel: [at(blade(.22, .06, .012), 0, .86, 0), rod([0, .8, 0], [0, .88, 0], .0155, .011)]}),
  staff: () => assemble({walnut: [turned([[0, -.88], [.014, -.88], [.0155, -.87], [.0165, 0], [.0155, .87], [.014, .88], [0, .88]], 14)],
    brass: [-1, 1].map(s => turned([[.0162, s * .83 - .02], [.0172, s * .83 - .018], [.0172, s * .83 + .018], [.0162, s * .83 + .02]], 16))}),
  axe: () => assemble({oak: [handle(.18, .6)], iron: [thinner(at(cut([[-.03, .035], [-.03, -.035], [.02, -.03], [.075, -.065], [.1, -.075], [.108, 0], [.1, .062], [.075, .055], [.02, .03]], .03, .006).rotateY(-Math.PI / 2), 0, .555, 0), .02, .1, .3)],
    steel: [thinner(at(cut([[.098, -.076], [.121, -.07], [.128, 0], [.121, .058], [.098, .063]], .0095, .0005).rotateY(-Math.PI / 2), 0, .555, 0), .098, .128, .1)]}),
  hammer: () => assemble({oak: [handle(.07, .25, .0125)], iron: [at(box(.028, .032, .05, .006), 0, .245, 0), at(new THREE.CylinderGeometry(.018, .016, .04, 18).rotateX(Math.PI / 2), 0, .245, .044),
    at(cut([[0, -.016], [.05, -.006], [.05, .001], [0, .016]], .024, .003).rotateY(Math.PI / 2), 0, .245, -.022)]}),
  pickaxe: () => assemble({oak: [handle(.2, .56)], iron: [bent([[0, .5, -.3], [0, .545, -.16], [0, .56, 0], [0, .545, .16], [0, .5, .3]], t => .004 + .015 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** .7, 28, 6), at(box(.04, .05, .05, .008), 0, .557, 0)]}),
  shovel() {
    const plate = new THREE.PlaneGeometry(.21, .28, 10, 10), {position} = plate.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) / .105, y = (position.getY(i) + .14) / .28;
      position.setXYZ(i, position.getX(i) * (y > .55 ? Math.sqrt(1 - ((y - .55) / .4501) ** 2) : 1), position.getY(i), .03 * x * x + .02 * y * y);
    }
    plate.computeVertexNormals();
    const under = plate.clone(), {index} = under;
    for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
    at(under, 0, 0, -.003).computeVertexNormals();
    return assemble({oak: [rod([0, -.52, 0], [0, .52, 0], .0145), rod([-.055, -.53, 0], [.055, -.53, 0], .0135)], iron: [at(plate, 0, .68, -.005), at(under, 0, .68, -.005), rod([0, .44, 0], [0, .6, -.004], .018, .012)]});
  },
  /** The end of the shaft is `length` from the hands. The head lies flat on the ground when the shaft leans; it hits towards -x. */
  club({length = .95} = {}) {
    const head = new THREE.SphereGeometry(1, 24, 16), {position} = head.attributes;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      position.setXYZ(i, Math.max(-.034, x * .053), y * (y > 0 ? .012 : .03), z * .06 * (1 - .25 * Math.max(0, x)));
    }
    head.computeVertexNormals();
    return assemble({black: [rod([0, -.12, 0], [0, .1, 0], .013, .0105)], steel: [rod([0, .1, 0], [0, length, 0], .0065, .005)],
      iron: [head.translate(0, 0, .04).rotateX(-.75).translate(0, length, 0), rod([0, length - .035, 0], [0, length + .01, .004], .0065, .009)]});
  },
  rod: () => assemble({leather: [rod([0, -.18, 0], [0, .12, 0], .013, .011)], black: [rod([0, .12, 0], [0, 1.75, 0], .0062, .0016, 8)],
    iron: [new THREE.CylinderGeometry(.026, .026, .03, 22).translate(0, .06, .052), rod([0, .06, .01], [0, .06, .04], .006), rod([.018, .06, .052], [.052, .06, .062], .004), at(new THREE.SphereGeometry(.009, 10, 8), .055, .06, .066),
      ...[.45, .85, 1.25, 1.7].map(y => new THREE.TorusGeometry(.009 - y * .003, .0012, 6, 14).rotateX(Math.PI / 2).translate(0, y, .012 - y * .003))]}),
  /** Hangs from its handle, which the hand holds; the spout points along +z. The handle is part of a circle, so a hand anywhere on it holds the can tipped by that much. */
  can() {
    const body = turned([[0, -.27], [.082, -.27], [.09, -.262], [.082, -.09], [.079, -.084], [.05, -.079], [.047, -.074], [.043, -.076], [.043, -.1]], 30), {y, z, r} = CAN;
    const handle = Array.from({length: 9}, (_, i) => { const a = -.5 * Math.PI + i * .4; return [0, y + r * Math.cos(a), z - r * Math.sin(a)]; });
    const spout = V(0, .19, .16).normalize(), rose = V(0, -.03, .2475), holes = [[0, 0], ...Array.from({length: 6}, (_, i) => [.011, i * Math.PI / 3]), ...Array.from({length: 11}, (_, i) => [.0215, i * Math.PI * 2 / 11])];
    const lean = g => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, spout)).translate(rose.x, rose.y, rose.z);
    return assemble({
      green: [body, rod([0, -.235, .07], [0, -.045, .235], .018, .0095), bent([...handle, [0, -.135, -.098], [0, -.165, -.08]], .0095, 32, 10), rod([0, -.12, .07], [0, -.105, .175], .005)],
      brass: [lean(turned([[.0105, -.014], [.012, .002], [.029, .026], [.0305, .03], [.029, .034], [0, .038]], 26))],
      black: [turned([[.043, -.1], [0, -.1]], 24), ...holes.map(([s, a]) => lean(new THREE.CylinderGeometry(.0017, .0017, .003, 6).translate(s * Math.cos(a), .0375 - .13 * s, s * Math.sin(a))))]
    });
  },
  /** A guitar seen from the front: neck along +y from the bridge, strings facing +z. */
  guitar() {
    const half = [[0, -.235], [.085, -.228], [.16, -.18], [.183, -.105], [.16, -.03], [.122, .03], [.124, .085], [.137, .14], [.122, .2], [.07, .232], [0, .236]];
    const body = cut([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])], .085, .008, true);
    const top = cut([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x * .955, y * .965]), .004, .0012, true);
    const strings = Array.from({length: 6}, (_, i) => { const x = (i - 2.5) * .0078; return rod([x * 1.25, -.1, .057], [x, .61, .055], .0007, .0007, 5); });
    const pegs = [-1, 1].flatMap(s => [0, 1, 2].map(i => rod([s * .03, .65 + i * .042, .03], [s * .056, .65 + i * .042, .03], .0055)));
    return assemble({walnut: [body, at(cut([[-.027, 0], [.027, 0], [.023, .43], [-.023, .43]], .022, .006), 0, .19, .04), at(cut([[-.024, .61], [.024, .61], [.037, .66], [.034, .775], [-.034, .775], [-.037, .66]], .016, .004), 0, 0, .031), at(box(.13, .022, .01, .004), 0, -.1, .05)],
      spruce: [at(top, 0, 0, .0435)], black: [at(cut([[-.0255, .06], [.0255, .06], [.0215, .61], [-.0215, .61]], .005, .001), 0, 0, .0515), new THREE.CylinderGeometry(.044, .044, .003, 36).rotateX(Math.PI / 2).translate(0, .075, .0455)],
      steel: [...strings, ...pegs]});
  },
  stick: () => assemble({oak: [rod([0, -.08, 0], [0, .27, 0], .0075, .005), at(new THREE.SphereGeometry(.0068, 10, 8).scale(1, 1.5, 1), 0, .275, 0)]}),
  /** Only the wood: the string is two bars that follow the drawing hand. The arrow flies along +z. */
  bow() {
    const limbs = bent([[0, -.68, -.17], [0, -.6, -.115], [0, -.35, -.025], [0, -.12, .004], [0, 0, 0], [0, .12, .004], [0, .35, -.025], [0, .6, -.115], [0, .68, -.17]], t => .0062 + .0075 * Math.sin(Math.PI * t) ** 1.5, 48, 8);
    const group = assemble({walnut: [limbs], leather: [rod([0, -.055, 0], [0, .055, 0], .0165)]});
    for (const s of [1, -1]) {
      const string = assemble({cream: [rod([0, 0, 0], [0, 1, 0], .0013, .0013, 5)]});
      string.name = s > 0 ? 'upper string' : 'lower string';
      string.userData.from = V(0, s * .675, -.168);
      group.add(string);
    }
    return group;
  },
  arrow: () => assemble({oak: [rod([0, 0, 0], [0, .74, 0], .0036, .0036, 8)], iron: [rod([0, .74, 0], [0, .785, 0], .0062, .0006, 8)],
    red: [0, 1, 2].map(i => at(cut([[.003, 0], [.018, -.01], [.018, .045], [.003, .075]], .0012, .0003), 0, .03, 0).rotateY(i * Math.PI * 2 / 3))}),
  /** Taut along +y; from there it hangs down to z = -drop, where the rest lies in a coil `coil` ahead. Its first child is the taut part. */
  rope({ahead = 1.5, drop = 1, coil = .4, aside = 0, off = 0, lay = .08} = {}) {
    const group = new THREE.Group(), taut = assemble({rope: [twisted(new THREE.LineCurve3(V(0, 0, 0), V(0, ahead, 0)), lay)]});
    group.add(taut, assemble({rope: [twisted(ropeEnd({drop, coil, aside, off}), lay * 1.35, {rings: 5})]}));
    return group;
  },
  wrench() {
    const arc = (from, to) => Array.from({length: 9}, (_, i) => { const a = rad(from + (to - from) * i / 8); return [.025 * Math.cos(a), .025 * Math.sin(a)]; });
    const jaw = [...arc(-60, 68), [.0085, -.004], [-.0085, -.004], ...arc(112, 240)].map(([x, y]) => [x * Math.cos(.26) - y * Math.sin(.26), .128 + x * Math.sin(.26) + y * Math.cos(.26)]);
    const ring = turned([[.0105, -.0045], [.0165, -.0055], [.019, -.003], [.019, .003], [.0165, .0055], [.0105, .0045], [.0105, -.0045]], 24);
    return assemble({steel: [at(cut([[-.0085, -.07], [.0085, -.07], [.0072, .1], ...jaw, [-.0072, .1]], .008, .002).rotateY(Math.PI / 2)), ring.rotateZ(Math.PI / 2).translate(0, -.084, 0)]});
  }
};
