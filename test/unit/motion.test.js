import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {BodyModel} from '../../src/engine/body.js';
import {fitTo} from '../../src/engine/bound.js';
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
    const {meta, arrays: {rot, root, low, feet, hands = []}} = clips.get(e.id), n = meta.joints.length;
    assert.equal(meta.id, e.id);
    assert.equal(meta.loop, e.loop, e.id);
    assert.ok(meta.joints.every(name => joints.has(name)), e.id);
    assert.equal(rot.length, meta.frames * n * 4, e.id);
    assert.equal(root.length, meta.frames * 3, e.id);
    assert.equal(low.length, meta.frames, e.id);
    assert.equal(feet.length, meta.frames * 2, e.id);
    assert.ok(low.every((v, f) => v <= Math.min(feet[2 * f], feet[2 * f + 1]) + .001), `${e.id}: a foot below the lowest point`);
    assert.ok(Math.abs(e.seconds - (meta.frames - (meta.loop ? 0 : 1)) / meta.fps) < .01, e.id);
    assert.ok([0, meta.frames * 2].includes(hands.length), e.id);
    assert.ok([...root, ...low, ...feet, ...hands].every(Number.isFinite), e.id);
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
        const [, ...feet] = player.contact.heights(), {pose} = player;
        pose.feet.forEach((high, i) => assert.ok(high > .003 || Math.abs(feet[i]) < .03, `${e.id} on ${name}: a foot ${(feet[i] * 100).toFixed(1)} cm off the ground`));
      }
    }
  }
});

test('trying other poses for a picture leaves no trace', () => {
  const {V, J} = model.shape({controls: {gender: 1, weight: 2.8}}), rig = new Rig(model), player = new Player(rig), clip = id => new Clip(clips.get(id), model);
  rig.setJoints(J);
  const contact = player.contact = new Contact(rig, model, V), pose = () => rig.bones.flatMap(b => [...b.quaternion.toArray(), ...b.position.toArray()]);
  player.play(clip('walk-male'));
  for (let i = 0; i < 20; i++) player.update(1 / 30);
  const before = pose();
  contact.unchanged(() => player.still(clip('run'), .3));
  assert.notDeepEqual(pose(), before);
  player.again();
  const off = Math.max(...pose().map((v, i) => Math.abs(v - before[i])));
  assert.ok(off < 1e-9, `${off}`);
});

test('hands that carry weight are on the ground, whatever the build', () => {
  const leaning = entries.filter(e => clips.get(e.id).arrays.hands);
  assert.ok(leaning.length > 3);
  for (const controls of [{}, {gender: 1, weight: 2.8, tall: 2}, {gender: -1, weight: -1.8, tall: 2.5}, {gender: -1, weight: -2, tall: -2}]) {
    const {V, J} = model.shape({controls}), rig = new Rig(model), player = new Player(rig);
    rig.setJoints(J);
    player.contact = new Contact(rig, model, V);
    for (const e of leaning) {
      const clip = new Clip(clips.get(e.id), model);
      for (let k = 0; k < 8; k++) {
        player.still(clip, k / 8 * clip.duration);
        const hands = player.contact.heights().slice(5);
        player.pose.hands.forEach((high, i) => assert.ok(high > .012 || Math.abs(hands[i]) < .025, `${e.id}: a hand ${(hands[i] * 100).toFixed(1)} cm off the ground`));
      }
    }
  }
});

test('a wide skirt does not push away the arms of who sits on the ground', async () => {
  const {V, J} = model.shape({controls: {gender: -1}}), gown = await pak('wear/gown.pak');
  const clip = new Clip(clips.get('cry'), model), hands = clothes => {
    const rig = new Rig(model), player = new Player(rig);
    rig.setJoints(J);
    player.contact = new Contact(rig, model, V, clothes);
    player.still(clip, .3 * clip.duration);
    return ['left_hand', 'right_hand'].map(name => player.contact.pos[player.contact.at[name]].clone());
  };
  const [bare, dressed] = [[], [{...gown.arrays, position: fitTo(gown, model, V)}]].map(hands);
  bare.forEach((hand, i) => assert.ok(hand.distanceTo(dressed[i]) < .12, `a hand is ${(hand.distanceTo(dressed[i]) * 100).toFixed()} cm off`));
});

test('who sits, kneels or lies rests on the ground, whatever the build and the shoes', () => {
  const resting = entries.filter(e => clips.get(e.id).arrays.seat);
  assert.ok(resting.length > 8);
  for (const controls of [{}, {gender: 1, weight: 2.6, tall: 1}, {gender: -1, weight: -1, tall: -2}]) for (const sole of [0, -.03]) {
    const {V, J} = model.shape({controls}), rig = new Rig(model), player = new Player(rig);
    rig.setJoints(J);
    player.contact = new Contact(rig, model, V, [], sole);
    for (const e of resting) {
      const clip = new Clip(clips.get(e.id), model);
      for (let k = 0; k < 8; k++) {
        player.still(clip, k / 8 * clip.duration);
        const seat = player.contact.heights()[0] - sole;
        assert.ok(player.pose.seat > .012 || Math.abs(seat) < .025, `${e.id}: ${(seat * 100).toFixed(1)} cm off the ground`);
        if (e.id !== 'sleep') continue;
        rig.root.updateMatrixWorld(true);
        for (const [name, high] of [['head', .2], ['left_elbow', .12], ['right_elbow', .12]]) {
          const y = rig.byName.get(name).matrixWorld.elements[13] - sole;
          assert.ok(y < high, `${name} of a sleeper hangs ${(y * 100).toFixed(1)} cm above the ground`);
        }
      }
    }
  }
});
