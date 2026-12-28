import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MeshPhysicalMaterial, Vector3} from 'three/webgpu';
import {BodyModel} from '../../src/engine/body.js';
import {Build} from '../../src/engine/build.js';
import {bodyControls} from '../../src/engine/figure.js';
import {Clip} from '../../src/engine/motion.js';
import {Rig} from '../../src/engine/rig.js';
import {parsePak} from '../../src/lib/pak.js';
import {Seats} from '../../src/city/core/seats.js';
import {Body, Strider} from '../../src/city/people/body.js';
import {Feet} from '../../src/city/people/feet.js';
import {LightClip} from '../../src/city/people/light.js';
import {Mover} from '../../src/city/people/mover.js';
import {Sit} from '../../src/city/play/modes/sit.js';

const pak = async p => { const f = readFileSync(new URL(`../../public/data/${p}`, import.meta.url)); return parsePak(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)); }, HIGH = .465, S = 1 / 30;
const model = new BodyModel(await pak('body.pak')), full = new Map(), light = new Map();
for (const id of ['idle', 'walk', 'sit', 'sit-down', 'stand-up', 'wave'].flatMap(c => [`${c}-male`, `${c}-female`])) { const clip = new Clip(await pak(`anim/${id}.pak`), model, {}); full.set(id, clip); light.set(id, new LightClip(clip, model)); }
const REST = {x: .35, line: [[-.27, .16], [-.1, .2], [.06, .215], [.2, .2], [.235, .19], [.26, .095]]};
const PEOPLE = {
  woman: [{gender: 0, age: 24, heightCm: 160, weight: -.3, muscle: .2, seed: 3}, ['tshirt', 'rb_jeans_rolled', 'sneakers_white']],
  man: [{gender: 1, age: 22, heightCm: 173, weight: 0, muscle: .1, seed: 2}, ['tshirt_ringer', 'rb_jeans_blue', 'rb_running_shoes']],
  'heavy man': [{gender: 1, age: 48, heightCm: 177, weight: 2.05, muscle: .33, seed: 20}, ['rb_polo_striped', 'rb_chinos', 'rb_sneakers_green']],
  'man in a robe': [{gender: 1, age: 40, heightCm: 176, weight: 0, muscle: .1, seed: 7}, ['rb_sandals', 'jalabiya']]
};

/** Somebody in clothes, moved as in the game. */
async function person(who) {
  const [spec, wear] = PEOPLE[who], sex = spec.gender ? 'male' : 'female', rig = new Rig(model), body = {feet: new Feet(), floor: null, look: 0, tilt: 0, bench: null, seat: null, x: 0, y: 0, z: 0, heading: 0, full}, strider = new Strider(body);
  strider.rig = rig;
  const build = new Build(model, spec, rig, strider), materials = Array(4).fill(new MeshPhysicalMaterial());
  await build.dress({wear: await Promise.all(wear.map(async id => ({id, materials, pak: await pak(`wear/${id}.pak`)}))), hair: [], skin: {material: null, mouth: null, tongue: null}, eyes: {material: null}});
  strider.contact = build.contact;
  const mover = body.mover = new Mover(id => light.get(id), {sex, hip: rig.restHips.y}); body.human = {figure: build};
  build.group.position.y = -build.sole; build.group.updateMatrixWorld(true);
  const it = {body, mover, strider, build, contact: build.contact, run(seconds, each = () => {}) { for (let t = 0; t < seconds; t += S) {
    strider.tracks = mover.update(S).map(t => Object.assign(t, {clip: full.get(t.id)})); if (body.bench) strider.sizeUp();
    strider.update(S); build.group.updateMatrixWorld(true); each(); for (const k of build.skirts) k.update(body.bench ? Body.prototype.seatHere.call(body) : null, S);
  } }};
  it.run(.2);
  return it;
}

/** Points of the skin of a hand and triangles of trunk and legs, as shown, above the floor. */
function shown({build, strider: {rig}}, side) {
  const names = rig.bones.map((_, b) => { while (b >= rig.joints) b = rig.parents[b]; return rig.bones[b].name; }), hand = [], cloth = [], p = new Vector3();
  for (const mesh of [build.body, ...build.worn.map(w => w.mesh)]) {
    mesh.skeleton.update();
    const {index: {array: I}, attributes: {position, skinIndex, skinWeight}} = mesh.geometry, at = [], own = i => names[skinIndex.array[i * 4 + [0, 1, 2, 3].reduce((a, b) => (skinWeight.array[i * 4 + b] > skinWeight.array[i * 4 + a] ? b : a))]] ?? 'hips'; // a string of a skirt
    const place = i => at[i] ??= mesh.applyBoneTransform(i, p.fromBufferAttribute(position, i)).clone().applyMatrix4(mesh.matrixWorld);
    if (mesh === build.body) for (const i of new Set(I)) if (own(i).startsWith(`${side}_hand`)) hand.push(place(i));
    for (let i = 0; i < I.length; i += 3) if ([0, 1, 2].every(k => /^(hips|spine|left_(leg|knee)|right_(leg|knee))/.test(own(I[i + k])))) cloth.push([place(I[i]), place(I[i + 1]), place(I[i + 2])]);
  }
  return {hand, cloth};
}
/** How far the lowest of these points is above the cloth straight below it; negative: that deep in it. */
function above(points, cloth) {
  let least = Infinity;
  for (const {x, y, z} of points) {
    let top = -Infinity;
    for (const [a, b, c] of cloth) {
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(area) < 1e-9) continue;
      const u = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / area, v = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / area; if (u < 0 || v < 0 || u + v > 1) continue;
      top = Math.max(top, u * a.y + v * b.y + (1 - u - v) * c.y);
    }
    if (top > -Infinity) least = Math.min(least, y - top);
  }
  return least;
}

test('hands of whoever sits lie on the thighs, neither in them nor above them, whatever the build', async () => {
  for (const who of Object.keys(PEOPLE)) {
    const it = await person(who); it.body.bench = HIGH; it.mover.sit('sit', {atOnce: true}); it.run(3);
    assert.ok(it.strider.laps.sides.every(s => s.there === 1), `${who}: both hands lie`);
    for (const side of ['left', 'right']) { const {hand, cloth} = shown(it, side), gap = above(hand, cloth) * 1000; assert.ok(gap > (it.build.skirts.length ? -14 : -9) && gap < 5, `${who}, ${side}: ${gap.toFixed(1)} mm above the cloth`); }
    if (it.build.skirts.length) continue; // hangs down past the seat
    const {cloth} = shown(it, 'left'), low = Math.min(...cloth.flat().filter(p => p.z > -.2 && p.z < .2).map(p => p.y));
    assert.ok(Math.abs(low - HIGH) < .025, `${who} rests on the seat: ${((low - HIGH) * 1000).toFixed(0)} mm`);
  }
});

test('beside an arm rest the hand lies on it and the arm goes neither through nor under it', async () => {
  const it = await person('man'), {contact: {pos, at}} = it, {sole} = it.contact; it.body.seat = {rests: [REST], back: .22, shift: [0, 0]}; it.body.bench = HIGH; it.mover.sit('sit', {atOnce: true}); it.run(1.5);
  const wrist = pos[at.left_hand], elbow = pos[at.left_elbow], top = HIGH + sole + .2;
  assert.ok(Math.abs(wrist.x - .35) < .05, `wrist over the arm rest: ${wrist.x.toFixed(2)}`); assert.ok(wrist.y > top && wrist.y < top + .1, `wrist ${((wrist.y - top) * 100).toFixed(1)} cm above it`);
  assert.ok(elbow.y > top, 'elbow above it, too'); assert.ok(pos[at.right_hand].x > -.3, 'the other hand on the thigh');
});

test('hands on the two chains of a swing', async () => {
  const it = await person('woman'); it.body.seat = {rests: [-.3, .3].map(x => ({x, thick: .007, line: [[0, 0], [.1, 1.2]]})), back: null, shift: [0, 0]}; it.body.bench = .515; it.mover.sit('sit', {atOnce: true}); it.run(1.5);
  for (const [side, s] of [['left', 1], ['right', -1]]) { const {pos, at} = it.contact, tip = pos[at[`${side}_hand_middle_2`]]; assert.ok(Math.abs(tip.x - .3 * s) < .035, `${side}: fingers around the chain, ${(tip.x * s).toFixed(3)}`); assert.ok(tip.y > .8, 'at the height of the chest'); }
});

test('sitting down, waving and getting up, no hand jumps', async () => {
  const it = await person('man'), {pos, at} = it.contact, tips = ['left', 'right'].map(s => pos[at[`${s}_hand_middle_2`]]); let last = null, before = null, most = 0, off = 0, moved = false;
  it.mover.onShift = far => { off += far; moved = true; it.body.bench = null; };
  const watch = () => { const now = tips.map(p => p.clone().setZ(p.z + off)), v = last && now.map((p, i) => p.clone().sub(last[i]).divideScalar(S)); if (v && before && !moved) most = Math.max(most, ...v.map((a, i) => a.distanceTo(before[i]))); moved = false; before = v; last = now; };
  it.body.bench = HIGH; it.mover.sit('sit'); it.run(4, watch); it.mover.gesture('wave'); it.run(4, watch); it.mover.quiet(); it.run(1, watch); it.mover.stand(); it.run(3, watch);
  assert.ok(most < 4, `speed of a hand changes by ${most.toFixed(1)} m/s from one picture to the next`);
});

test('the seat that carries skirts looks the way the person does', () => {
  const heading = .8, {x, z, sin, cos} = Body.prototype.seatHere.call({heading, bench: HIGH, seat: {shift: [.05, -.03]}}), X = Math.sin(heading) * .3 - x, Z = Math.cos(heading) * .3 - z; // 30 cm ahead of the person, measured as drape.js does
  assert.ok(Math.abs(X * sin + Z * cos - .27) < 1e-6, 'ahead of its middle'); assert.ok(Math.abs(X * cos - Z * sin - .05) < 1e-6, 'and to its left');
});

test('who is wide moves away from an arm rest, who is deep away from the back', () => {
  const seat = new Seats().add({id: 'a', at: [0, HIGH, 0], heading: 0, back: .22, rests: [{...REST, x: .33}]}), sit = new Sit({body: {strider: {room: {wide: .33, behind: .28}}}}, {seat});
  for (let i = 0; i < 90; i++) sit.fit(S);
  assert.ok(sit.shift[0] < -.03 && sit.shift[0] > -.11, `to the right: ${sit.shift[0]}`); assert.ok(sit.shift[1] > .05, `ahead: ${sit.shift[1]}`); assert.deepEqual(sit.play.body.seat?.shift, sit.shift, 'and then the hands know of the arm rest');
});
