import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {BodyModel} from '../../src/engine/body.js';
import {Contact} from '../../src/engine/contact.js';
import {Clip, Player} from '../../src/engine/motion.js';
import {Rig} from '../../src/engine/rig.js';
import {parsePak} from '../../src/lib/pak.js';

const data = new URL('../../public/data/', import.meta.url);
const pak = path => {
  const {buffer, byteOffset, byteLength} = readFileSync(new URL(path, data));
  return parsePak(buffer.slice(byteOffset, byteOffset + byteLength));
};
const model = new BodyModel(await pak('body.pak'));
const entries = readdirSync(new URL('anim/', data)).filter(name => /^_.*\.json$/.test(name))
  .flatMap(name => JSON.parse(readFileSync(new URL(`anim/${name}`, data))));
const clips = new Map(await Promise.all(entries.map(async e => [e.id, await pak(`anim/${e.id}.pak`)])));

/** Largest turn of any joint between two frames, in degrees; q and -q count as far apart. */
function step({meta, arrays: {rot}}, a, b, sign = x => x) {
  const n = meta.joints.length;
  let most = 0;
  for (let j = 0; j < n; j++) {
    let dot = 0;
    for (let k = 0; k < 4; k++) dot += rot[(a * n + j) * 4 + k] * rot[(b * n + j) * 4 + k] / 32767 ** 2;
    most = Math.max(most, 2 * Math.acos(Math.min(1, sign(dot))) * 180 / Math.PI);
  }
  return most;
}

test('the catalogue is complete and every movement can be found', () => {
  assert.ok(entries.length >= 60);
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  const categories = ['idle', 'walk', 'talk', 'gesture', 'sit', 'dance', 'sport', 'action', 'work', 'emotion'];
  for (const e of entries) {
    assert.ok(categories.includes(e.category), e.id);
    assert.ok(['stand', 'chair', 'floor', 'air'].includes(e.ground), e.id);
    assert.ok(['female', 'male', 'any'].includes(e.gender), e.id);
    assert.ok(e.name && e.keywords.length > 2 && e.source && e.author && e.license && e.url, e.id);
  }
  for (const sex of ['female', 'male']) assert.ok(entries.some(e => e.id === `idle-${sex}` && e.gender === sex));
});

test('every pack has unit rotations for joints of the body', () => {
  const joints = new Set(model.meta.bones.slice(0, 64));
  for (const e of entries) {
    const {meta, arrays: {rot, root, low}} = clips.get(e.id), n = meta.joints.length;
    assert.equal(meta.id, e.id);
    assert.equal(meta.loop, e.loop, e.id);
    assert.ok(meta.joints.every(name => joints.has(name)), e.id);
    assert.equal(rot.length, meta.frames * n * 4, e.id);
    assert.equal(root.length, meta.frames * 3, e.id);
    assert.equal(low.length, meta.frames, e.id);
    assert.ok(Math.abs(e.seconds - (meta.frames - (meta.loop ? 0 : 1)) / meta.fps) < .01, e.id);
    assert.ok([...root, ...low].every(Number.isFinite), e.id);
    for (let i = 0; i < rot.length; i += 4) {
      const length = Math.hypot(rot[i], rot[i + 1], rot[i + 2], rot[i + 3]) / 32767;
      assert.ok(Math.abs(length - 1) < .001, `${e.id}: ${length}`);
    }
  }
});

test('movements are continuous, also where they repeat', () => {
  for (const e of entries) {
    const clip = clips.get(e.id), {frames, loop} = clip.meta;
    let most = 4;
    for (let f = 1; f < frames; f++) {
      const turn = step(clip, f - 1, f);
      assert.ok(turn < 100, `${e.id} turns ${turn.toFixed()} degrees at frame ${f}`);
      most = Math.max(most, turn);
    }
    if (!loop) continue;
    const seam = step(clip, frames - 1, 0, Math.abs); // a somersault ends one full turn on
    // A foot may land right there, which is quick, but nothing may be out of place.
    assert.ok(seam <= 1.1 * most, `${e.id} jumps ${seam.toFixed(1)} degrees where it repeats`);
    const {root} = clip.arrays, end = (frames - 1) * 3;
    assert.ok(Math.hypot(root[0] - root[end], root[1] - root[end + 1], root[2] - root[end + 2]) < .12, `${e.id} hips jump`);
  }
});

test('people of every build stand on the ground', () => {
  const builds = {average: {}, 'tall and heavy': {gender: 1, weight: 2.8, tall: 2}, 'short and thin': {gender: -1, weight: -2, tall: -2}};
  for (const [name, controls] of Object.entries(builds)) {
    const {V, J} = model.shape({controls}), rig = new Rig(model), player = new Player(rig);
    rig.setJoints(J);
    player.contact = new Contact(rig, model, V);
    for (const e of entries.filter(e => e.ground === 'stand')) {
      const clip = new Clip(clips.get(e.id), model);
      player.tracks = [];
      player.play(clip);
      for (const share of [0, .3, .6]) {
        player.current.time = share * clip.duration;
        player.update(0);
        player.contact.solve(rig.root.position);
        const low = player.contact.lowest(), {pos, at} = player.contact;
        assert.ok(low > -.05 && low < .4, `${e.id} on ${name}: ${low}`);
        assert.ok(pos[at.head].y > Math.min(pos[at.left_foot].y, pos[at.right_foot].y) + .4, `${e.id} on ${name} is upside down`);
      }
    }
  }
});
