import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from 'three/webgpu';
import {parsePak} from '../../src/lib/pak.js';
import {Seats} from '../../src/city/core/seats.js';
import {calmSkirts} from '../../src/city/people/bake.js';
import {AT, N} from '../../src/city/people/bones.js';
import {LOOKS} from '../../src/city/people/cast.js';
import {layered} from '../../src/city/people/garments.js';
import {LightClip, poseInto, TEXELS} from '../../src/city/people/light.js';
import {Mover} from '../../src/city/people/mover.js';
import {Passers} from '../../src/city/people/passers.js';
import {phoneOf, Phones} from '../../src/city/people/phones.js';
import {makePlan} from '../../src/city/plan/plan.js';

const clip = {duration: 2, loop: true, travel: 1.4, hipZ: [0, 0]}, need = () => clip;
const seated = () => { const m = new Mover(need, {sex: 'female'}); m.sit('sit', {atOnce: true}); return m; }, after = (m, s) => { let t; for (let i = 0; i < s * 30; i++) t = m.update(1 / 30); return t; };

test('who sits holds the phone in one hand, the other stays on the lap', () => {
  const sits = seated(), stands = new Mover(need, {sex: 'female'}); sits.gesture('text'); stands.gesture('text');
  assert.equal(after(sits, 1).find(t => t.mask).mask, 'right'); assert.equal(after(stands, 1).find(t => t.mask).mask, 'both');
});

test('a phone comes out with the hand and goes away with it', () => {
  const m = seated(); assert.equal(phoneOf(after(m, .2)), null);
  m.gesture('text'); const much = Array.from({length: 12}, () => phoneOf(m.update(1 / 30))?.much ?? 0); much.forEach((v, i) => assert.ok(!i || v >= much[i - 1])); assert.equal(much[0], 0); assert.equal(much.at(-1), 1);
  m.quiet(); assert.equal(phoneOf(after(m, .6)), null);
  m.gesture('wave'); assert.equal(phoneOf(after(m, .5)), null, 'nobody waves with a phone');
});

test('phones lie in the hands of those who are near, and nowhere else', async () => {
  const file = readFileSync(new URL('../../public/city/people/cast.pak', import.meta.url)), {meta: {figures}} = await parsePak(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)), f = {...figures[0], rest: Float32Array.from(figures[0].rest), soles: Float32Array.from(figures[0].soles)};
  const q = Float32Array.from({length: N * 4}, (_, i) => (i % 4 === 3 ? 1 : 0)), still = {frames: 1, fps: 30, loop: true, duration: 1, q, root: new Float32Array(3), low: new Float32Array(1)}, clips = new Map([['idle', still], ['phone-text-female', still], ['phone-call-female', still]]);
  const data = new Float32Array(TEXELS * 4 * 4), person = (row, level, id) => { const tracks = [{id: 'idle', time: 0, weight: 1, z: 0}, ...(id ? [{id, time: 0, weight: 1, mask: 'right', z: 0}] : [])], p = {row, level, seen: true, here: 1, there: 1, figure: f, mover: {tracks}, x: row * 2, y: 0, z: 0, heading: 1, bench: null}; poseInto(data, row * TEXELS * 4, f, tracks, clips, p); return p; };
  const phones = new Phones({data, group: new THREE.Group(), people: new Set([person(0, 0, 'phone-text-female'), person(1, 1, null), person(2, 3, 'phone-text-female'), person(3, 2, 'phone-call-female')])}); phones.update();
  assert.equal(phones.mesh.count, 2); const m = new THREE.Matrix4(), at = i => { phones.mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };
  const joint = (row, bone) => { const o = row * TEXELS * 4 + bone * 12, r = bone * 3; return new THREE.Vector3(...[0, 4, 8].map(k => data[o + k] * f.rest[r] + data[o + k + 1] * f.rest[r + 1] + data[o + k + 2] * f.rest[r + 2] + data[o + k + 3])); };
  assert.ok(at(0).distanceTo(joint(0, AT.right_hand)) < .12); assert.ok(at(1).distanceTo(joint(3, AT.head)) < .12);
});

test('of two on a bench one talks with the hand that has nobody beside it', () => {
  const plan = makePlan(1), seats = new Seats();
  for (const t of plan.things) if (t.kind === 'bench') for (const k of [-.33, .33]) seats.add({id: `t${t.id}${k}`, at: [t.at[0] + Math.cos(t.turn) * k, plan.ground(...t.at) + .45, t.at[1] - Math.sin(t.turn) * k], heading: t.turn, kind: 'bench'});
  const passers = new Passers(plan, {seats, cast: LOOKS, around: 80, seed: 5}), viewer = {x: plan.spawn[0], z: plan.spawn[1]}; passers.arrive(viewer, () => 80); let seen = 0;
  for (let i = 0; i < 600; i++) {
    passers.update(1 / 30, i / 30, viewer, {count: 80});
    for (const p of passers.people) if (p.doing === 'sit' && p.act === 'sit-talk') { const o = p.group.members.find(o => o !== p), left = (o.x - p.x) * Math.cos(p.heading) - (o.z - p.z) * Math.sin(p.heading) > 0; assert.equal(p.over, left ? 'rest-left' : 'rest-right'); seen++; }
  }
  assert.ok(seen > 100, `${seen}`);
});

/** Rows of rings from `from` to `to`, `r` wide. */
function pipe({from, to, r, bone, kind, rows = 16, around = 24}) {
  const f = to.map((x, k) => x - from[k]), l = Math.hypot(...f), a = f.map(x => x / l), u = [-a[1], a[0], 0], positions = [], normals = [], joints = [], weights = [], indices = [];
  for (let i = 0; i < rows; i++) for (let k = 0; k < around; k++) { const w = k / around * 2 * Math.PI, n = [u[0] * Math.cos(w), u[1] * Math.cos(w), Math.sin(w)]; positions.push(...n.map((x, c) => from[c] + f[c] * i / (rows - 1) + x * r)); normals.push(...n); joints.push(bone, 0, 0, 0); weights.push(1, 0, 0, 0); }
  for (let i = 0; i + 1 < rows; i++) for (let k = 0; k < around; k++) { const p = i * around + k, q = i * around + (k + 1) % around; indices.push(p, q, q + around, p, q + around, p + around); }
  return {name: kind, kind, positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: new Float32Array(rows * around * 2), joints: Uint8Array.from(joints), weights: Float32Array.from(weights), indices: Uint32Array.from(indices), groups: [{start: 0, count: indices.length, material: 0}], morphs: []};
}
const about = {hips: .95, arms: new Set([AT.left_arm, AT.left_elbow]), heads: new Set([AT.head]), loose: new Set(), elbows: [{at: [.4, 1.2, 0], from: [.2, 1.4, 0], to: [.58, 1.02, 0], arm: AT.left_arm, fore: AT.left_elbow}]};

test('a wide sleeve is flat on the side of the palm only', () => {
  const sleeve = pipe({from: [.42, 1.18, 0], to: [.6, 1, 0], r: .07, bone: AT.left_elbow, kind: 'wear'}), [out] = layered({materials: [{kind: 'cloth'}], meshes: [sleeve]}, about), off = (m, v) => ((m.positions[v * 3] - .4) * -1 + (m.positions[v * 3 + 1] - 1.2) * -1) / Math.SQRT2;
  const ends = [...Array(24).keys()].map(k => 15 * 24 + k), below = Math.max(...ends.map(v => off(out, v))), above = Math.min(...ends.map(v => off(out, v)));
  assert.ok(below < .035, `${below} below the arm`); assert.ok(Math.abs(above + .07) < 1e-3, `${above}`);
});

test('the skin of the head gives way below hair and nowhere else', () => {
  const head = {...pipe({from: [0, 1.5, 0], to: [0, 1.8, 0], r: .08, bone: AT.head, kind: 'body'})}, hair = pipe({from: [0, 1.65, 0], to: [0, 1.85, 0], r: .084, bone: AT.head, kind: 'hair'});
  const [skin] = layered({materials: [{kind: 'skin'}], meshes: [head, hair]}, about), r = v => Math.hypot(skin.positions[v * 3], skin.positions[v * 3 + 2]);
  for (let v = 0; v < skin.positions.length / 3; v++) { const y = skin.positions[v * 3 + 1]; if (y < 1.62) assert.ok(Math.abs(r(v) - .08) < 1e-4); if (y > 1.68) assert.ok(.084 * Math.cos(Math.PI / 24) - r(v) > .011, `${.084 - r(v)} below the hair at ${y}`); }
});

test('the front of a wide skirt comes down on the lap, in one piece', () => {
  const skirt = pipe({from: [0, .9, 0], to: [0, .5, 0], r: .24, bone: AT.left_leg, kind: 'wear'}); for (let v = 0; v < skirt.positions.length / 3; v++) skirt.joints[v * 4] = AT[`${skirt.positions[v * 3] > 0 ? 'left' : 'right'}_leg`];
  const out = calmSkirts(skirt, true, [.1, .9, 0]), share = (v, b) => [0, 1, 2, 3].reduce((s, k) => s + (out.joints[v * 4 + k] === b ? out.weights[v * 4 + k] : 0), 0); let front = 0;
  for (let v = 0; v < out.positions.length / 3; v++) {
    const [x, y, z] = out.positions.subarray(v * 3, v * 3 + 3), legs = share(v, AT.left_leg) + share(v, AT.right_leg); assert.ok(Math.abs(legs + share(v, AT.hips) - 1) < 1e-5);
    if (z > .2 && y < .7) { front++; const high = (1 - legs) * (y - .9) + legs * z; assert.ok(Math.abs(high - .095) < .01, `${high} over the joint`); } // the thigh goes up by a right angle: ahead becomes up
    if (z < 0) assert.ok(legs > .999);
    if (Math.abs(x) < .001) assert.ok(Math.abs(share(v, AT.left_leg) - share(v, AT.right_leg)) < .02, 'the middle goes with both legs');
  }
  assert.ok(front > 20);
});
