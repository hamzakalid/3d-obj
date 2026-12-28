// Things to sit on and hold, built from plain geometry. Each function returns a THREE.Group.
// Hand-held things have their origin where the hand closes; +y runs along the handle out of
// the thumb's side of the fist, +z is where the knuckles point. Furniture stands on y = 0 and
// faces +z. Sizes are metres.
import * as THREE from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const PAINT = {
  oak: {color: '#c39a6b', roughness: .55}, walnut: {color: '#6d4a34', roughness: .5, clearcoat: .25, clearcoatRoughness: .5},
  steel: {color: '#c3c8cc', roughness: .28, metalness: 1}, iron: {color: '#50565c', roughness: .45, metalness: .85},
  brass: {color: '#c2a05e', roughness: .32, metalness: 1}, black: {color: '#1f2226', roughness: .5},
  glossy: {color: '#14171b', roughness: .16, clearcoat: 1}, screen: {color: '#0c1116', roughness: .1, clearcoat: 1, emissive: '#9fc4d8', emissiveIntensity: .55},
  cream: {color: '#efe9dd', roughness: .6}, card: {color: '#c4a27c', roughness: .85}, tape: {color: '#d9c39a', roughness: .35},
  cloth: {color: '#7d959b', roughness: .92, sheen: .4, sheenRoughness: .7, sheenColor: '#b9c9cc'}, red: {color: '#a8443a', roughness: .42, clearcoat: .5},
  green: {color: '#5f8072', roughness: .42, clearcoat: .4}, leather: {color: '#7b4a30', roughness: .62}, spruce: {color: '#d6a866', roughness: .3, clearcoat: .8, clearcoatRoughness: .2},
  paper: {color: '#f5f2ea', roughness: .9}, apple: {color: '#b23a30', roughness: .3, clearcoat: .6}, rope: {color: '#c9b083', roughness: .95}, sleeve: {color: '#96694a', roughness: .9}
};

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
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
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Bends a slab around the vertical axis so that its sides come forward by `by`. */
function curl(geometry, half, by) {
  const {position} = geometry.attributes;
  for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) + by * (position.getX(i) / half) ** 2);
  geometry.computeVertexNormals();
  return geometry;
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

/** Where the circle of a watering can's handle lies. */
export const CAN = {y: -.085, z: -.025, r: .085};

export const SHAPES = {
  /** seat: height of its top; back: {height above the seat, lean (radians)} or null. */
  chair({seat = .45, width = .46, depth = .44, back = .42, lean = .16}) {
    const w = width / 2, d = depth / 2, leg = seat - .045, wood = [], soft = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) wood.push(rod([x * (w - .01), 0, z * (d - .01) - (z < 0 ? .03 : 0)], [x * (w - .05), leg, z * (d - .05)], .011, .018));
    wood.push(at(box(width - .07, .035, depth - .07, .012), 0, leg - .005, 0));
    soft.push(at(box(width, .045, depth, .021, 3), 0, seat - .0225, 0));
    const top = back + .04, post = (x, y) => [x * (w - .055), seat - .04 + y, -d - .004 - Math.sin(lean) * y];
    for (const x of [-1, 1]) wood.push(rod(post(x, 0), post(x, top - .02), .013, .0105));
    soft.push(curl(box(width - .02, back * .52, .03, .014, 4), w, .035).rotateX(-lean).translate(0, seat + top - back * .27, -d + .004 - Math.sin(lean) * (top - back * .27)));
    return assemble({oak: wood, cloth: soft});
  },
  stool({seat = .45, width = .36}) {
    const r = width / 2, legs = [];
    for (let i = 0; i < 4; i++) {
      const a = (i + .5) * Math.PI / 2, x = Math.sin(a), z = Math.cos(a);
      legs.push(rod([x * r * .98, 0, z * r * .98], [x * r * .62, seat - .05, z * r * .62], .012, .017));
    }
    legs.push(new THREE.TorusGeometry(r * .84, .009, 8, 32).rotateX(Math.PI / 2).translate(0, seat * .36, 0));
    return assemble({oak: legs, cloth: [turned([[0, seat - .055], [r * .9, seat - .055], [r, seat - .04], [r, seat - .018], [r * .93, seat - .004], [r * .5, seat], [0, seat]])]});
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
  /** A box to carry, resting on y = 0. */
  parcel({width = .34, height = .24, depth = .28}) {
    return assemble({card: [at(box(width, height, depth, .006), 0, height / 2, 0)],
      tape: [at(box(.05, height + .002, depth + .002, .006), 0, height / 2, 0)], paper: [at(box(.09, .0015, .06, .0005), width * .27, height + .0005, depth * .2)]});
  },
  drum({height = .62, radius = .18}) {
    const deep = Math.min(.17, height * .4), low = height - deep, stand = [];
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + .5, x = Math.sin(a), z = Math.cos(a);
      stand.push(rod([x * .24, .008, z * .24], [0, low * .55, 0], .008), rod([0, low * .7, 0], [x * radius * .9, low + .01, z * radius * .9], .007));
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
  /** A steering wheel whose hub is the origin and whose rim lies in the x-y plane, on a post to the floor. */
  wheel({radius = .18, height = .8, tilt = .5}) {
    const rim = [new THREE.TorusGeometry(radius, .0145, 12, 44)], metal = [];
    for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) metal.push(rod([0, 0, .012], [Math.cos(a + Math.PI) * radius, Math.sin(a + Math.PI) * radius, 0], .013, .009));
    rim.push(new THREE.CylinderGeometry(.045, .055, .04, 24).rotateX(Math.PI / 2));
    // Everything below is drawn upright and turned back by the tilt of the wheel.
    const back = g => g.rotateX(-tilt), foot = -height, z = .42;
    metal.push(rod([0, 0, .02], [0, 0, .2], .018));
    metal.push(back(rod([0, -Math.sin(tilt) * .2, Math.cos(tilt) * .2], [0, foot + .02, z], .02)), back(at(box(.34, .024, .22, .01), 0, foot + .012, z)));
    return assemble({black: rim, iron: metal});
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
  /** Sheets lying on y = 0. */
  paper: () => assemble({paper: [at(box(.21, .004, .297, .0015), 0, .002, 0)]}),
  /** An open book, spine along y, pages facing +z. */
  book({width = .15, height = .21} = {}) {
    const leaf = (s, thick, inset, lift) => {
      const g = new THREE.BoxGeometry(width - inset, height - inset, thick, 10, 1, 1).translate(s * width / 2, 0, lift), {position} = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const u = Math.abs(position.getX(i)) / width;
        position.setZ(i, position.getZ(i) + .05 * u ** 1.4 + (lift > .003 ? .012 * Math.sin(Math.PI * Math.min(1, u * 1.15)) : 0));
      }
      g.computeVertexNormals();
      return g;
    };
    return assemble({green: [leaf(-1, .003, 0, 0), leaf(1, .003, 0, 0), box(.012, height, .005, .002)], paper: [leaf(-1, .009, .008, .0061), leaf(1, .009, .008, .0061)]});
  },
  ball: () => assemble({red: [new THREE.IcosahedronGeometry(.045, 4)]}),

  sword: () => sword(.8, .05, .17, .19),
  greatsword: () => sword(1.0, .06, .36, .26),
  shield({size = 1} = {}) {
    const r = .3 * size, dome = (from, to, lift) => turned([0, .2, .4, .6, .8, 1].map(t => from + (to - from) * t).map(s => [s, lift + .06 * (1 - (s / r) ** 2)]).reverse(), 44).rotateX(Math.PI / 2);
    const studs = Array.from({length: 12}, (_, i) => at(new THREE.SphereGeometry(.009, 8, 6), Math.sin(i * Math.PI / 6) * (r - .014), Math.cos(i * Math.PI / 6) * (r - .014), .012));
    const inside = turned([[0, .05], [.16, .036], [r, -.008]].map(([s, y]) => [s, y]), 44).rotateX(Math.PI / 2);
    return assemble({green: [dome(.0001, r, 0)], walnut: [inside], steel: [new THREE.TorusGeometry(r, .011, 8, 56), at(new THREE.SphereGeometry(.07, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, .7), 0, 0, .05), ...studs]});
  },
  spear: () => assemble({walnut: [rod([0, -.85, 0], [0, .85, 0], .0125, .0125)], steel: [at(blade(.22, .06, .012), 0, .86, 0), rod([0, .8, 0], [0, .88, 0], .0155, .011)]}),
  staff: () => assemble({walnut: [turned([[0, -.88], [.014, -.88], [.0155, -.87], [.0165, 0], [.0155, .87], [.014, .88], [0, .88]], 14)],
    brass: [-1, 1].map(s => turned([[.0162, s * .83 - .02], [.0172, s * .83 - .018], [.0172, s * .83 + .018], [.0162, s * .83 + .02]], 16))}),
  axe: () => assemble({oak: [handle(.18, .6)], iron: [at(cut([[-.03, .035], [-.03, -.035], [.02, -.03], [.075, -.065], [.1, -.075], [.108, 0], [.1, .062], [.075, .055], [.02, .03]], .03, .006).rotateY(-Math.PI / 2), 0, .555, 0)],
    steel: [at(cut([[.1, -.077], [.121, -.07], [.128, 0], [.121, .058], [.1, .064]], .008, .003).rotateY(-Math.PI / 2), 0, .555, 0)]}),
  hammer: () => assemble({oak: [handle(.07, .25, .0125)], iron: [at(box(.028, .032, .05, .006), 0, .245, 0), at(new THREE.CylinderGeometry(.018, .016, .04, 18).rotateX(Math.PI / 2), 0, .245, .044),
    at(cut([[0, -.016], [.05, -.006], [.05, .001], [0, .016]], .024, .003).rotateY(Math.PI / 2), 0, .245, -.022)]}),
  pickaxe: () => assemble({oak: [handle(.2, .56)], iron: [bent([[0, .5, -.3], [0, .545, -.16], [0, .56, 0], [0, .545, .16], [0, .5, .3]], t => .004 + .015 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** .7, 28, 6), at(box(.04, .05, .05, .008), 0, .557, 0)]}),
  shovel() {
    const plate = new THREE.PlaneGeometry(.21, .28, 10, 10), {position} = plate.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) / .105, y = (position.getY(i) + .14) / .28;
      position.setXYZ(i, position.getX(i) * (y > .55 ? Math.sqrt(1 - ((y - .55) / .47) ** 2) : 1), position.getY(i), .03 * x * x + .02 * y * y);
    }
    plate.computeVertexNormals();
    const under = plate.clone(), {index} = under;
    for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
    at(under, 0, 0, -.003).computeVertexNormals();
    return assemble({oak: [rod([0, -.42, 0], [0, .52, 0], .0145), rod([-.05, -.43, 0], [.05, -.43, 0], .013)], iron: [at(plate, 0, .68, -.005), at(under, 0, .68, -.005), rod([0, .44, 0], [0, .6, -.004], .018, .012)]});
  },
  club: () => assemble({black: [rod([0, -.12, 0], [0, .1, 0], .013, .0105)], steel: [rod([0, .1, 0], [0, .83, 0], .0065, .005)],
    iron: [new THREE.SphereGeometry(.05, 22, 14).scale(.85, .5, 1).translate(0, .84, .035)]}),
  rod: () => assemble({leather: [rod([0, -.18, 0], [0, .12, 0], .013, .011)], black: [rod([0, .12, 0], [0, 1.75, 0], .0062, .0016, 8)],
    iron: [new THREE.CylinderGeometry(.026, .026, .03, 22).translate(0, .06, .052), rod([0, .06, .01], [0, .06, .04], .006), rod([.018, .06, .052], [.052, .06, .062], .004), at(new THREE.SphereGeometry(.009, 10, 8), .055, .06, .066),
      ...[.45, .85, 1.25, 1.7].map(y => new THREE.TorusGeometry(.009 - y * .003, .0012, 6, 14).rotateX(Math.PI / 2).translate(0, y, .012 - y * .003))]}),
  /** Hangs from its handle, which the hand holds; the spout points along +z. */
  /** The handle is part of a circle, so a hand anywhere on it holds the can tipped by that much. */
  can() {
    const body = turned([[0, -.27], [.082, -.27], [.09, -.262], [.082, -.09], [.078, -.085], [.03, -.082]], 30), {y, z, r} = CAN;
    const handle = Array.from({length: 10}, (_, i) => { const a = -.5 * Math.PI + i * .4; return [0, y + r * Math.cos(a), z - r * Math.sin(a)]; });
    return assemble({green: [body, rod([0, -.235, .075], [0, -.045, .235], .017, .0105), new THREE.ConeGeometry(.032, .045, 20, 1).rotateX(-2.35).translate(0, -.034, .25), bent(handle, .0095, 30, 10)]});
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
  rope: ({ahead = 1.3, behind = .35}) => assemble({rope: [bent([[0, -behind, -.12], [0, -behind * .5, -.03], [0, 0, 0], [0, ahead * .5, 0], [0, ahead, 0]], .013, 40, 8)]}),
  wrench: () => assemble({steel: [at(cut([[-.009, -.07], [.009, -.07], [.0075, .1], [.021, .118], [.021, .148], [.009, .142], [.009, .126], [-.009, .126], [-.009, .142], [-.021, .148], [-.021, .118], [-.0075, .1]], .008, .002).rotateY(Math.PI / 2)),
    new THREE.TorusGeometry(.0145, .0055, 8, 20).rotateY(Math.PI / 2).translate(0, -.082, 0)]})
};
