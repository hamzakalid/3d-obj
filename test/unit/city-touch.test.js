import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';
import {AT, BONES, N} from '../../src/city/people/bones.js';
import {layered} from '../../src/city/people/garments.js';
import {LightClip, poseInto} from '../../src/city/people/light.js';
import {partOfLevel} from '../../src/city/people/pack.js';
import {ARMS, shapeOf} from '../../src/city/people/touch.js';

const read = async path => { const {buffer, byteOffset, byteLength} = readFileSync(new URL(`../../public/${path}`, import.meta.url)); return parsePak(buffer.slice(byteOffset, byteOffset + byteLength)); };
const WIDTH = {position: 4, look: 4, skinIndex: 4, skinWeight: 4, index: 1}, BENCH = .46;
/** Some of the passers-by as they are in the pack, without pictures. */
const cast = await (async () => {
  const {meta, arrays} = await read('city/people/cast.pak'); let v = 0, i = 0;
  return meta.figures.map(f => { const [n, m] = f.count[0], level = Object.fromEntries(Object.entries(WIDTH).map(([k, w]) => [k, k === 'index' ? arrays.index0.subarray(i, i + m) : arrays[`${k}0`].subarray(v * w, (v + n) * w)])); v += n; i += m; return {...f, rest: Float32Array.from(f.rest), soles: Float32Array.from(f.soles), levels: [level]}; });
})();
const model = await read('data/body.pak'), clips = new Map();
for (const id of ['sit-female', 'sit-male', 'walk-female', 'walk-male', 'stand-up-female', 'stand-up-male', 'sit-table-female', 'sit-table-male', 'drive']) { const {meta, arrays} = await read(`data/anim/${id}.pak`); clips.set(id, new LightClip({meta, ...arrays, duration: (meta.frames - (meta.loop ? 0 : 1)) / meta.fps}, model)); }
const some = [6, 13, 15, 18, 28].map(i => cast[i]); for (const f of some) f.shape = shapeOf(f); // a plump woman, a man in a thobe, one in a suit, a heavy man, a woman in a headscarf

const memory = new Float32Array(N * 12), body = {x: 0, y: 0, z: 0, bench: null, touch: 1};
const pose = (f, id, time, more = {}) => { poseInto(memory, 0, f, [{id: clips.has(id) ? id : `${id}-${f.sex}`, time, weight: 1, z: 0}], clips, {...body, bench: /sit|stand|drive/.test(id) ? BENCH : null, ...more}); return memory; };
const joint = (f, name) => { const b = AT[name], r = b * 3, m = b * 12; return [0, 4, 8].map(k => memory[m + k] * f.rest[r] + memory[m + k + 1] * f.rest[r + 1] + memory[m + k + 2] * f.rest[r + 2] + memory[m + k + 3]); };

/** How far the middle of everything is from a triangle. */
function apart(a, b, c) {
  const dot = (q, r) => q[0] * r[0] + q[1] * r[1] + q[2] * r[2], u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = -dot(a, u), wv = -dot(a, v), area = uu * vv - uv * uv || 1e-18, s = (vv * wu - uv * wv) / area, r = (uu * wv - uv * wu) / area;
  const far = (s, r) => Math.hypot(...a.map((x, k) => x + s * u[k] + r * v[k])), cl = n => Math.max(0, Math.min(1, n)), e = cl((wv - wu + uu - uv) / (uu - 2 * uv + vv || 1e-18));
  return s >= 0 && r >= 0 && s + r <= 1 ? far(s, r) : Math.min(far(cl(wu / (uu || 1e-18)), 0), far(0, cl(wv / (vv || 1e-18))), far(1 - e, e));
}
/** How the mesh itself stands: for each hand how deep its deepest point lies in trunk and thighs (metres), or how far the hand is from them (below zero). */
function hands(f) {
  const {position: p, skinIndex: J, skinWeight: W, index: I, look} = f.levels[0], n = p.length / 4, X = new Float32Array(n * 3), core = new Set(['hips', 'spine_1', 'spine_2', 'spine_3', 'left_leg', 'right_leg'].map(b => AT[b])), tri = [];
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) { const w = W[v * 4 + k] / 255, m = J[v * 4 + k] * 12, at = [0, 1, 2].map(c => p[v * 4 + c] / 65535 * 2.4 + [-1.2, -.1, -1.2][c]); if (w) for (let c = 0; c < 3; c++) X[v * 3 + c] += w * (memory[m + c * 4] * at[0] + memory[m + c * 4 + 1] * at[1] + memory[m + c * 4 + 2] * at[2] + memory[m + c * 4 + 3]); }
  for (let i = 0; i < I.length; i += 3) if ([0, 1, 2].every(k => core.has(J[I[i + k] * 4]))) tri.push(I[i] * 3, I[i + 1] * 3, I[i + 2] * 3);
  return ['left_hand', 'right_hand'].map(name => {
    let deep = 0, near = 9;
    for (let v = 0; v < n; v += 3) {
      if (J[v * 4] !== AT[name] || look[v * 4] !== 0) continue; // wide cuffs may lie in the lap
      let angle = 0, least = 9; const [x, y, z] = X.subarray(v * 3, v * 3 + 3);
      for (let i = 0; i < tri.length; i += 3) {
        const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]].map(o => [X[o] - x, X[o + 1] - y, X[o + 2] - z]), [la, lb, lc] = [a, b, c].map(q => Math.hypot(...q)), dot = (q, r) => q[0] * r[0] + q[1] * r[1] + q[2] * r[2], cross = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
        angle += Math.atan2(dot(a, cross), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb); least = Math.min(least, apart(a, b, c));
      }
      if (angle > Math.PI) deep = Math.max(deep, least); else near = Math.min(near, least);
    }
    return deep || -near;
  });
}

test('who sits has the hands on the lap: not in it, not over it', () => {
  for (const f of some) {
    pose(f, 'sit', 1, {touch: 0}); const before = hands(f); pose(f, 'sit', 1); const after = hands(f);
    assert.ok(Math.max(...before) > .02, `${f.name}: as recorded the hands are in the body, ${before}`);
    for (const d of after) { assert.ok(d < .014, `${f.name}: ${d} deep`); assert.ok(d > -.03, `${f.name}: ${-d} above`); }
    for (const side of ['left', 'right']) assert.ok(joint(f, `${side}_hand`)[1] > BENCH + .08, 'above the seat');
  }
});

test('hands do not jump, neither while somebody walks nor while they get up', () => {
  const dt = 1 / 60;
  for (const f of some) for (const id of ['walk', 'stand-up', 'sit-table']) {
    const long = clips.get(`${id}-${f.sex}`).duration, arms = new Float32Array(ARMS); let last = null, speed = null, most = 0;
    for (let t = 0; t < long; t += dt) { pose(f, id, t, {arms, dt}); const now = joint(f, 'right_hand'), v = last && now.map((x, k) => (x - last[k]) / dt); if (speed) most = Math.max(most, Math.hypot(...v.map((x, k) => x - speed[k]))); speed = v; last = now; }
    assert.ok(most < 1.6, `${f.name} ${id}: ${most} m/s from one picture to the next`);
  }
});

test('hands at the wheel stay there, and bones keep their length', () => {
  for (const f of some) {
    pose(f, 'drive', .5, {touch: 0, bench: .2}); const at = joint(f, 'left_hand'); pose(f, 'drive', .5, {bench: .2}); assert.ok(Math.hypot(...joint(f, 'left_hand').map((x, k) => x - at[k])) < .03, f.name);
    pose(f, 'sit', 2); const gap = (a, b) => Math.hypot(...a.map((x, k) => x - b[k])), rest = name => [...f.rest.subarray(AT[name] * 3, AT[name] * 3 + 3)];
    for (const [a, b] of [['right_arm', 'right_elbow'], ['right_elbow', 'right_hand']]) assert.ok(Math.abs(gap(joint(f, a), joint(f, b)) - gap(rest(a), rest(b))) < 1e-3);
  }
});

/** A tube of cloth about the middle: held by `weights(y)` = {bone: share}. */
function tube(name, r, low, high, weights) {
  const rows = Math.round((high - low) / .02) + 1, around = 40, positions = [], normals = [], uvs = [], joints = [], held = [], indices = [];
  for (let i = 0; i < rows; i++) for (let k = 0; k < around; k++) { const a = k / around * 2 * Math.PI, y = low + (high - low) * i / (rows - 1), w = Object.entries(weights(y)); positions.push(Math.sin(a) * r, y, Math.cos(a) * r); normals.push(Math.sin(a), 0, Math.cos(a)); uvs.push(k / around, y); for (let c = 0; c < 4; c++) { joints.push(w[c] ? AT[w[c][0]] : 0); held.push(w[c]?.[1] ?? 0); } }
  for (let i = 0; i + 1 < rows; i++) for (let k = 0; k < around; k++) { const a = i * around + k, b = i * around + (k + 1) % around, c = a + around, d = b + around; indices.push(a, b, d, a, d, c); }
  return {name, kind: 'wear', positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), joints: Uint8Array.from(joints), weights: Float32Array.from(held), indices: Uint32Array.from(indices), groups: [{start: 0, count: indices.length, material: 0}], morphs: []};
}

test('trousers end under the shirt, and its hem bends as they do', () => {
  const legs = y => { const w = Math.min(1, Math.max(0, (1 - y) / .2)); return {left_leg: w, hips: 1 - w}; }, places = Object.fromEntries(['shoulder', 'arm', 'elbow', 'hand'].map((l, i) => [l, [.2 + i * .2, 1.4, 0]]));
  const [trousers, shirt] = layered({materials: [{kind: 'cloth'}], meshes: [tube('trousers', .15, .5, 1.05, legs), tube('shirt', .165, .85, 1.4, () => ({spine_1: 1}))]},
    {hips: .95, arms: new Set(['left_arm', 'left_elbow'].map(b => AT[b])), heads: new Set([AT.head]), loose: new Set(), elbows: [{at: places.elbow, from: places.arm, to: places.hand, arm: AT.left_arm, fore: AT.left_elbow}]});
  const heights = m => Array.from({length: m.positions.length / 3}, (_, v) => m.positions[v * 3 + 1]), share = (m, v, b) => [0, 1, 2, 3].reduce((s, k) => s + (m.joints[v * 4 + k] === AT[b] ? m.weights[v * 4 + k] : 0), 0);
  assert.ok(shirt.rank > trousers.rank); assert.equal(shirt.indices.length, 27 * 40 * 6, 'nothing of the shirt is left out');
  const top = Math.max(...heights(trousers)); assert.ok(top > .87 && top < .93, `trousers go up to ${top}`);
  heights(shirt).forEach((y, v) => { if (y < .9) assert.ok(Math.abs(share(shirt, v, 'left_leg') - legs(y).left_leg) < .12, `at ${y}: ${share(shirt, v, 'left_leg')}`); if (y > 1.2) assert.ok(share(shirt, v, 'spine_1') > .99); });
});

test('a level that shares its vertices comes out as it went in', () => {
  const [{levels: [whole]}] = some, given = {...whole, normal: new Int8Array(whole.position.length), uv: new Uint16Array(whole.position.length / 2)}, index = whole.index.subarray(300, 900), part = partOfLevel(given, index);
  assert.equal(part.index.length, 600); assert.ok(part.position.length < whole.position.length / 4);
  part.index.forEach((v, i) => { assert.equal(part.from[v], index[i]); for (let k = 0; k < 4; k++) assert.equal(part.position[v * 4 + k], whole.position[index[i] * 4 + k]); });
  assert.equal(BONES.length, N);
});
