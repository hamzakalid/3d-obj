// Pigeons and gulls: one mesh each, made here from a few measures in centimetres, and a material that bends it: standing, walking, pecking, flying.
// Every corner knows two places, that of a bird on its feet and that of one in the air; the vertex shader mixes them and beats the wings.
import * as THREE from 'three/webgpu';
import {Fn, attribute, cameraPosition, cos, dot, faceDirection, float, max, mix, normalLocal, normalWorld, normalize, positionWorld, sin, smoothstep, varying, vec2, vec3, vec4} from 'three/tsl';

/**
 * spine, air: rings of the body from tail to beak while standing and flying: [z ahead, y up, half width, half height];
 * wing: half span, chords at the shoulder, wrist and tip; fold: how far back the folded wing reaches; leg: [z, height of the hip, half the distance between the feet, thickness].
 */
const KINDS = {
  pigeon: {
    spine: [[-11, 9.8, .9, .7], [-9, 10, 2.5, 1.7], [-6, 10.4, 4.2, 3.5], [-2, 10.8, 5.4, 5.1], [2, 11.6, 5.8, 5.7], [5.6, 13.5, 5, 5.1], [7.8, 16.2, 3.7, 3.7], [8.6, 19, 2.6, 2.6], [9, 21.4, 2.05, 2.1], [9.9, 23.4, 1.95, 2.05], [11.5, 23.9, 1.55, 1.6], [12.6, 23.7, .72, .7], [13.3, 23.5, .5, .45], [14.9, 22.9, .1, .12]],
    air: [[-11, 0, .9, .7], [-9, 0, 2.5, 1.6], [-6, -.2, 4.1, 3], [-2, -.5, 5.2, 4.5], [2, -.6, 5.6, 5.1], [6, -.3, 4.9, 4.7], [9, .4, 3.8, 3.7], [11.5, 1.2, 2.8, 2.7], [13.6, 1.8, 2.1, 2.1], [15.6, 2.2, 1.95, 2], [17.3, 2.2, 1.55, 1.55], [18.4, 2, .72, .7], [19.1, 1.8, .5, .45], [20.7, 1.3, .1, .12]],
    neck: 5, tail: {long: 9.5, wide: 2.2, end: 2.9, fan: 6.6, drop: 1.6}, wing: {span: 31, root: [5.5, -7], wrist: [.42, 8.5, -6.5], tip: [-3.5, -7.5], thick: .5}, fold: {from: 6.3, to: -16.5, tall: .92}, leg: [-.6, 6.6, 2.3, .3], toes: 2.9
  },
  gull: {
    spine: [[-15, 14.8, 1, .8], [-12.5, 15, 2.9, 2], [-8, 15.4, 5, 4.2], [-2.5, 15.8, 6.5, 6], [3, 16.8, 6.8, 6.6], [7.6, 19.2, 5.7, 5.9], [10, 22.6, 4.2, 4.3], [10.8, 25.8, 3.2, 3.2], [11.3, 28.4, 2.8, 2.9], [12.7, 30.6, 2.65, 2.75], [14.7, 31.1, 2.1, 2.15], [16.3, 30.8, 1.05, 1.15], [18.2, 30.5, .65, .95], [20.6, 29.6, .15, .35]],
    air: [[-15, 0, 1, .8], [-12.5, 0, 2.9, 1.9], [-8, -.2, 5, 3.8], [-2.5, -.5, 6.2, 5.4], [3, -.6, 6.5, 6], [8, -.4, 5.7, 5.6], [11.6, 0, 4.5, 4.6], [14.6, .6, 3.5, 3.6], [17, 1, 2.9, 3], [19.4, 1.2, 2.65, 2.75], [21.5, 1.1, 2.1, 2.15], [23.1, .8, 1.05, 1.15], [25, .5, .65, .95], [27.4, -.4, .15, .35]],
    neck: 5, tail: {long: 11.5, wide: 2.8, end: 3.6, fan: 7.8, drop: 1.4}, wing: {span: 62, root: [7, -8], wrist: [.42, 12, -4.5], tip: [-1.5, -5.5], thick: .55}, fold: {from: 8, to: -25, tall: .9}, leg: [-.5, 10.4, 2.9, .4], toes: 4
  }
};
const RINGS = 17, ROUND = 10, SPANS = 9, CHORDS = 4, PART = {body: 0, wing: 1, tail: 2, leg: 3, eye: 4};
const curve = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3), bow = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** A place on a line of rings; t: 0..1 */
const onSpine = (rows, t) => { const f = Math.min(.99999, Math.max(0, t)) * (rows.length - 1), i = Math.floor(f), at = k => rows[Math.min(rows.length - 1, Math.max(0, k))]; return rows[0].map((_, k) => curve(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], f - i)); };
/** The ring of the standing body at a z, for laying the folded wing on it. */
const ringAt = (rows, z) => { let i = 1; while (i < rows.length - 2 && rows[i][0] < z) i++; const a = rows[i - 1], b = rows[i], t = Math.min(1, (z - a[0]) / (b[0] - a[0])); return a.map((v, k) => v + (b[k] - v) * t); };

/** -> THREE.InstancedBufferGeometry; look.x: PART, look.y, look.z: where on it (along, across); look.w: how much the neck moves it, or -1 | 1 for the left or right leg. */
export function birdGeometry(kind) {
  const {spine, air, neck, tail, wing, fold, leg, toes} = KINDS[kind], stand = [], fly = [], look = [], index = [], corner = (a, b, l) => { stand.push(...a); fly.push(...b); look.push(...l); return stand.length / 3 - 1; };
  const sheet = (rows, cols, at) => { const first = stand.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) corner(...at(i / rows, j / cols)); for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = first + i * (cols + 1) + j, b = a + cols + 1; index.push(a, a + 1, b, b, a + 1, b + 1); } };
  const hipY = leg[1], last = spine.length - 1;
  // Body, neck, head and beak in one skin.
  const ring = (rows, t, w) => { const [z, y, a, b] = onSpine(rows, t), p = onSpine(rows, t - .02), q = onSpine(rows, t + .02), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, uz = (q[1] - p[1]) / l, uy = (q[0] - p[0]) / l; return [Math.sin(w) * Math.max(.05, a), y + Math.cos(w) * Math.max(.05, b) * uy, z - Math.cos(w) * Math.max(.05, b) * uz]; };
  sheet(RINGS, ROUND, (t, s) => { const w = s * 2 * Math.PI, u = t < .78 ? t * .94 : .7332 + (t - .78) * 1.2127; return [ring(spine, u, w), ring(air, u, w), [PART.body, u, Math.cos(w) * .5 + .5, bow((u * last - neck) / 2.6)]]; });
  // The tail, folded like a hand of cards or opened as a fan.
  const [tz, ty] = spine[1];
  sheet(3, 4, (t, s) => { const x = s * 2 - 1, wide = tail.wide + (tail.end - tail.wide) * t, fan = tail.wide + (tail.fan - tail.wide) * t, round = (1 - x * x) * .9 * t; return [[x * wide, ty + .6 - tail.drop * t - x * x * .7, tz - tail.long * t - round], [x * fan, .5 - x * x * .8, air[1][0] - tail.long * t * (1 - x * x * .08) - round], [PART.tail, t, s, 0]]; });
  for (const side of [-1, 1]) {
    // A wing: u from the shoulder to the tip, v from the front edge to the back one. Folded it lies on the flank, the front edge below.
    const {span, root, wrist, tip, thick} = wing, edge = (u, k) => (u < wrist[0] ? root[k] + (wrist[k + 1] - root[k]) * Math.sin(u / wrist[0] * Math.PI / 2) : wrist[k + 1] + (tip[k] - wrist[k + 1]) * ((u - wrist[0]) / (1 - wrist[0])) ** (k ? 1.9 : 1.6));
    sheet(SPANS, CHORDS, (u, v) => {
      const round = u > .82 ? Math.sqrt(1 - ((u - .82) / .18) ** 2 * .93) : 1, a = edge(u, 0), b = edge(u, 1), m = a + (b - a) * .32, z = m + ((a + (b - a) * v) - m) * round, arch = Math.sin(Math.min(1, v * 1.25 + .06) * Math.PI) * thick * (2.2 - 1.6 * u);
      const fz = fold.from + (fold.to - fold.from) * (u * .93 + .07 * u * u) - v * 1.2 * (1 - u), r = ringAt(spine, Math.max(spine[1][0], fz)), past = Math.max(0, (spine[2][0] - fz) / (spine[2][0] - fold.to));
      const low = 1.92 - .3 * u, high = low - fold.tall * 1.62 * Math.max(.08, u < .55 ? .74 + .47 * u : 1 - ((u - .55) / .45) ** 1.7 * .93), w = low + (high - low) * v, out = .42 + .3 * past;
      const x = Math.sin(w) * (r[2] + out) * (1 - past * .55) , y = r[1] + Math.cos(w) * (r[3] + out) - past * 1.3 + past * v * .7;
      return [[side * Math.max(.2, x), y, fz], [side * (3.4 + (span - 3.4) * u), 1.8 + arch + u * .4, z], [PART.wing, u, v, 0]];
    });
    if (side > 0) { const from = index.length - SPANS * CHORDS * 6; for (let i = from; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; }
    // Legs: a thin shin, three toes ahead and one behind. In the air they lie under the tail.
    const [lz, , lx, thin] = leg, bone = (a, b, ra, rb) => { const first = stand.length / 3; for (const [p, r] of [[a, ra], [b, rb]]) for (let k = 0; k < 3; k++) { const w = k / 3 * 2 * Math.PI, flat = Math.abs(a[1] - b[1]) < 1, q = [p[0] + Math.sin(w) * r, p[1] + (flat ? Math.cos(w) * r : 0), p[2] + (flat ? 0 : Math.cos(w) * r)]; corner(q, [q[0] * .5, -3.2 - q[2] * .06, -6 - (hipY - q[1]) * .75], [PART.leg, 0, 0, side]); } for (let k = 0; k < 3; k++) { const l = (k + 1) % 3; index.push(first + k, first + l, first + 3 + k, first + l, first + 3 + l, first + 3 + k); } };
    bone([side * lx, hipY, lz], [side * lx, .35, lz + .6], thin * 2.1, thin); // the thigh is hidden by feathers
    for (const [w, l] of [[-.55, .9], [0, 1], [.55, .9], [Math.PI, .55]]) bone([side * lx, .35, lz + .6], [side * lx + Math.sin(w) * toes * l, .12, lz + .6 + Math.cos(w) * toes * l], thin * .85, thin * .4);
    // An eye.
    const at = onSpine(spine, (last - 3.75) / last), up = onSpine(air, (last - 3.75) / last), first = stand.length / 3, big = kind === 'gull' ? .42 : .36;
    for (let k = 0; k < 6; k++) { const w = k / 6 * 2 * Math.PI, dy = Math.sin(w) * big + .45, dz = Math.cos(w) * big + .5; corner([side * (at[2] * .93), at[1] + dy, at[0] + dz], [side * (up[2] * .93), up[1] + dy, up[0] + dz], [PART.eye, 1, 0, 1]); }
    corner([side * (at[2] + .16), at[1] + .45, at[0] + .5], [side * (up[2] + .16), up[1] + .45, up[0] + .5], [PART.eye, 0, 0, 1]);
    for (let k = 0; k < 6; k++) index.push(first + 6, first + (side > 0 ? k : (k + 1) % 6), first + (side > 0 ? (k + 1) % 6 : k));
  }
  const g = new THREE.InstancedBufferGeometry(), metres = list => Float32Array.from(list, v => v / 100), normals = list => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(metres(list), 3)); h.setIndex(index); h.computeVertexNormals(); const n = h.attributes.normal.array; for (let i = 0; i <= RINGS; i++) { const a = i * (ROUND + 1) * 3, b = a + ROUND * 3, s = [0, 1, 2].map(k => n[a + k] + n[b + k]), l = Math.hypot(...s) || 1; s.forEach((v, k) => { n[a + k] = n[b + k] = v / l; }); } return n; };
  g.setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(metres(stand), 3)); g.setAttribute('normal', new THREE.BufferAttribute(normals(stand), 3));
  g.setAttribute('fly', new THREE.BufferAttribute(metres(fly), 3)); g.setAttribute('flyNormal', new THREE.BufferAttribute(normals(fly), 3)); g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(look), 4));
  return g;
}

/** Numbers of one bird for the graphics card: x, y, z, heading | spread, beat, peck, stride | pitch, roll, size, plumage */
export const PER_BIRD = 12;

/** Only the sharp shadows around the player show birds: further away nobody would see them, and they would be drawn once more for each ring. */
export const SHADE_LAYER = 14;

/** A mesh for up to `most` birds of a kind; write into `mesh.birds` (PER_BIRD numbers each), then call mesh.show(count). mesh.shade: what throws the shadow, for the same scene. */
export function birdMesh(kind, most) {
  const g = birdGeometry(kind), data = new THREE.InstancedInterleavedBuffer(new Float32Array(most * PER_BIRD), PER_BIRD, 1);
  data.setUsage(THREE.DynamicDrawUsage);
  ['place', 'pose', 'tilt'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(data, 4, i * 4)));
  const material = birdMaterial(kind), mesh = new THREE.Mesh(g, material), shade = new THREE.Mesh(g, material);
  Object.assign(shade, {name: `${kind} shade`, frustumCulled: false, castShadow: true}); shade.layers.set(SHADE_LAYER);
  Object.assign(mesh, {name: kind, frustumCulled: false, receiveShadow: true, shade, birds: data.array, show(count) { g.instanceCount = count; mesh.visible = shade.visible = count > 0; if (count) { data.clearUpdateRanges(); data.addUpdateRange(0, count * PER_BIRD); data.needsUpdate = true; } }});
  mesh.show(0);
  return mesh;
}

function birdMaterial(kind) {
  const m = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, metalness: 0}), {spine, neck, leg} = KINDS[kind], cm = v => v / 100, look = varying(attribute('look', 'vec4'), 'vBirdLook'), own = varying(vec2(attribute('pose', 'vec4').x, attribute('tilt', 'vec4').w), 'vBirdOwn');
  m.name = kind;
  /** Turns p about an axis along x through (y0, z0), nose down for positive angles. */
  const nod = (p, y0, z0, angle) => { const c = cos(angle), s = sin(angle), y = p.y.sub(y0), z = p.z.sub(z0); return vec3(p.x, y.mul(c).sub(z.mul(s)).add(y0), y.mul(s).add(z.mul(c)).add(z0)); };
  m.positionNode = Fn(() => {
    const place = attribute('place', 'vec4'), pose = attribute('pose', 'vec4'), tilt = attribute('tilt', 'vec4'), l = attribute('look', 'vec4'), spread = pose.x.toConst(), up = spread.oneMinus().toConst();
    const p = mix(attribute('position', 'vec3'), attribute('fly', 'vec3'), spread).toVar(), n = mix(attribute('normal', 'vec3'), attribute('flyNormal', 'vec3'), spread).toVar(), is = part => float(l.x.sub(part).abs().lessThan(.5));
    const wing = is(PART.wing).toConst(), foot = is(PART.leg).toConst(), body = foot.oneMinus().toConst(), neckly = max(l.w, 0).mul(body).toConst();
    // Wings: the outer half follows the inner one.
    const side = p.x.sign(), out = p.x.abs(), hinge = float(cm(3.4)), inner = sin(pose.y).mul(.62).add(.1), outer = sin(pose.y.sub(.75)).mul(.5).mul(smoothstep(.3, 1, l.y)), angle = inner.add(outer).mul(spread).mul(wing).mul(tilt.w.sub(tilt.w.floor()).mul(2)).toConst();
    const c = cos(angle), s = sin(angle), r = out.sub(hinge); p.assign(mix(p, vec3(side.mul(hinge.add(r.mul(c)).sub(p.y.mul(s).mul(.3))), p.y.add(r.mul(s)), p.z), wing));
    n.assign(mix(n, vec3(n.x.mul(c).sub(side.mul(s).mul(n.y)), n.y.mul(c).add(side.mul(s).mul(n.x)), n.z), wing));
    // Head: stays where it is while the body walks on, then catches up; pecking bends the neck and tips the body.
    const step = pose.w.div(Math.PI).fract(), bob = smoothstep(0, .35, step).sub(step).mul(cm(kind === 'gull' ? 1 : 4.2)).mul(up); p.z.addAssign(bob.mul(neckly).mul(pose.w.notEqual(0).select(1, 0)));
    const bend = pose.z.mul(up).toConst(), down = neckly.mul(bend).mul(1.3), lean = bend.mul(.62).mul(body);
    p.assign(nod(p, cm(spine[neck][1] + .5), cm(spine[neck][0] - 1), down)); n.assign(nod(n, 0, 0, down));
    p.assign(nod(p, cm(leg[1] + 1), cm(leg[0]), lean)); n.assign(nod(n, 0, 0, lean));
    // Feet.
    const swing = sin(pose.w.add(l.w.mul(Math.PI / 2))).mul(foot).mul(up).mul(pose.w.notEqual(0).select(1, 0)), lift = max(cos(pose.w.add(l.w.mul(Math.PI / 2))), 0).mul(foot).mul(up).mul(pose.w.notEqual(0).select(1, 0)), low = float(1).sub(p.y.div(cm(leg[1]))).clamp(0, 1);
    p.z.addAssign(swing.mul(low).mul(cm(kind === 'gull' ? 5 : 3.3))); p.y.addAssign(lift.mul(low).mul(cm(1.3)));
    // The whole bird: nose up or down, over to a side, round, and to its place.
    p.assign(nod(p, 0, 0, tilt.x.negate())); n.assign(nod(n, 0, 0, tilt.x.negate()));
    const cr = cos(tilt.y), sr = sin(tilt.y); p.assign(vec3(p.x.mul(cr).sub(p.y.mul(sr)), p.x.mul(sr).add(p.y.mul(cr)), p.z)); n.assign(vec3(n.x.mul(cr).sub(n.y.mul(sr)), n.x.mul(sr).add(n.y.mul(cr)), n.z));
    const ch = cos(place.w), sh = sin(place.w), turned = v => vec3(v.x.mul(ch).add(v.z.mul(sh)), v.y, v.z.mul(ch).sub(v.x.mul(sh)));
    normalLocal.assign(normalize(turned(n).add(vec3(0, 1e-5, 0))));
    return turned(p).mul(tilt.z).add(place.xyz);
  })();
  const paint = kind === 'gull' ? gullColours : pigeonColours, facing = max(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0);
  const {color, rough} = paint(look, floorOf(own.y), facing, own.x);
  m.colorNode = vec4(color, 1); m.roughnessNode = rough;
  return m;
}
const floorOf = v => v.floor().div(16); // the plumage number 0..15 as 0..1
const isPart = (look, part) => smoothstep(.45, .3, look.x.sub(part).abs());
/** 1 on the lower side of wings, which is pale. */
const under = () => faceDirection.mul(-.5).add(.5);
/** Soft rows of feathers: `u` along, `v` across. */
const rows = (u, v, many, wide) => { const row = u.mul(many), shift = row.floor().mod(2).mul(.5), a = v.mul(wide).add(shift).fract().sub(.5).abs().mul(2), edge = row.fract().add(a.mul(a).mul(.45)); return smoothstep(.72, 1.02, edge).mul(smoothstep(1.35, 1.05, edge)); };

function pigeonColours(look, own, facing, spread) {
  const u = look.y, v = look.z, dark = smoothstep(.55, .62, own).mul(smoothstep(.86, .84, own)), rusty = smoothstep(.86, .87, own).mul(smoothstep(.935, .93, own)), white = smoothstep(.93, .935, own), tint = c => mix(mix(mix(c, c.mul(.5), dark), vec3(c.r.mul(1.5), c.r.mul(.95), c.r.mul(.68)), rusty), mix(c, vec3(.72, .71, .68), .86), white);
  const slate = vec3(.115, .135, .165), pale = vec3(.25, .275, .31), black = vec3(.018, .019, .023);
  // Neck: green above and purple below, moving with the eye.
  const collar = smoothstep(.36, .45, u).mul(smoothstep(.7, .58, u)), sheen = mix(vec3(.11, .03, .10), vec3(.02, .115, .07), smoothstep(.38, .62, u.add(facing.mul(.22)).sub(.1))).mul(float(.6).add(facing.mul(.7)));
  const bill = smoothstep(.862, .872, u), cere = bill.mul(smoothstep(.93, .915, u)), body = mix(mix(mix(mix(pale, slate, smoothstep(.05, .5, u)), sheen, collar.mul(.85)), slate.mul(.72), smoothstep(.62, .7, u)), mix(vec3(.05, .045, .045), vec3(.5, .48, .45), cere), bill);
  const feathers = rows(u, v, 9, 4), stripe = (x, wide) => smoothstep(wide, wide * .55, x.abs()), tips = smoothstep(.62, .78, u);
  // Two dark bars: along the back edge of the open wing, slanting over the folded one.
  const bars = mix(max(stripe(u.sub(v.mul(.2)).sub(.36), .034), stripe(u.sub(v.mul(.2)).sub(.5), .034)).mul(smoothstep(.1, .25, v)), max(stripe(v.sub(.9), .09), stripe(v.sub(.62), .06)).mul(smoothstep(.58, .5, u)), spread);
  const wing = mix(mix(mix(pale.mul(1.12), pale.mul(.8), feathers.mul(.55)), black, max(bars, tips.mul(.9))), mix(vec3(.5, .52, .55), vec3(.16), tips), under());
  const tail = mix(slate.mul(1.1), black, smoothstep(.66, .74, u).mul(smoothstep(1.02, .96, u))), is = part => isPart(look, part);
  const plumage = tint(body.mul(is(PART.body)).add(wing.mul(is(PART.wing))).add(tail.mul(is(PART.tail)))), eye = mix(vec3(.012), vec3(.5, .13, .02), smoothstep(.45, .6, u).mul(smoothstep(1, .92, u)));
  return {color: plumage.add(vec3(.42, .075, .06).mul(is(PART.leg))).add(eye.mul(is(PART.eye))), rough: mix(mix(float(.78), float(.42), collar.mul(is(PART.body))), float(.15), is(PART.eye))};
}

function gullColours(look, own) {
  const u = look.y, v = look.z, white = vec3(.74, .74, .72), mantle = vec3(.31, .345, .385), black = vec3(.02, .021, .024), is = part => isPart(look, part);
  const back = smoothstep(.62, .82, v).mul(smoothstep(.1, .2, u)).mul(smoothstep(.46, .38, u)), bill = smoothstep(.855, .865, u), body = mix(mix(white, mantle, back), mix(vec3(.62, .36, .03), vec3(.55, .05, .02), smoothstep(.925, .935, u).mul(smoothstep(.965, .955, u)).mul(smoothstep(.45, .3, v))), bill);
  const feathers = rows(u, v, 11, 4), hind = smoothstep(.86, .93, v).mul(smoothstep(.72, .6, u)), tips = smoothstep(.76, .84, u.add(v.mul(.08))), spot = smoothstep(.965, .985, u), wing = mix(mix(mix(mantle, mantle.mul(.86), feathers.mul(.5)), white, hind), mix(black, white, spot), tips), below = mix(white, vec3(.3), tips.mul(.7));
  const eye = mix(vec3(.012), vec3(.55, .42, .1), smoothstep(.45, .6, u).mul(smoothstep(1, .9, u)));
  return {color: body.mul(is(PART.body)).add(mix(wing, below, under()).mul(is(PART.wing))).add(white.mul(is(PART.tail))).mul(own.mul(.12).add(.92)).add(vec3(.5, .3, .1).mul(is(PART.leg))).add(eye.mul(is(PART.eye))), rough: mix(float(.7), float(.15), is(PART.eye))};
}
