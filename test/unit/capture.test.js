// A movement from what a tracker sees: src/motion/pose.js for the body, src/motion/face.js for the face, src/capture/take.js for both.
// What the tracker sees is made here of our own body doing our own movements, so that what comes out can be held against what went in.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {FOLLOW, HANDS as HOLDS, Live, movementFrom} from '../../src/capture/take.js';
import {BodyModel} from '../../src/engine/body.js';
import {Clip} from '../../src/engine/motion.js';
import {parsePak} from '../../src/lib/pak.js';
import {CHANNELS, FaceFollowing, faceTrack, mirrorFace, shown} from '../../src/motion/face.js';
import {AT, Following, FPS, HANDS, mirrored, movementOf, POINTS, slerp, standing, Steady, turnOf} from '../../src/motion/pose.js';
import {add, bodyOf, poseOf, stance, times, turn} from '../../src/motion/retarget.js';

const open = path => new URL(`../../public/data/${path}`, import.meta.url), pak = path => parsePak(new Uint8Array(readFileSync(open(path))).buffer);
const model = new BodyModel(await pak('body.pak')), body = bodyOf(model), N = CHANNELS.length, at = name => CHANNELS.indexOf(name);
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const apart = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))) * 180 / Math.PI;

/** [frame]{W, where} of a pack: how the 64 joints are turned and where they are in the world. */
function worldOf({meta, arrays}) {
  return Array.from({length: meta.frames}, (_, f) => {
    const rot = new Float32Array(256), W = Array(64), where = Array(64);
    body.names.forEach((name, i) => { const j = meta.joints.indexOf(name); if (j < 0) rot[i * 4 + 3] = 1; else for (let c = 0; c < 4; c++) rot[i * 4 + c] = arrays.rot[(f * meta.joints.length + j) * 4 + c] / 32767; });
    stance(body, rot, 0, [arrays.root[f * 3] * body.hip, body.J[0][1] + arrays.root[f * 3 + 1] * body.hip, arrays.root[f * 3 + 2] * body.hip], W, where);
    return {W, where};
  });
}
/** What a tracker tells of that: 33 points about the middle of the hips, in metres, y down and z away from the camera; and where they are in a picture. */
function seenAs({W, where}) {
  const p = n => where[body.at[n]], q = n => W[body.at[n]], out = Array.from({length: POINTS}, () => [0, 0, 0, 1]), set = (name, point) => { out[AT[name]] = [...point, 1]; };
  const high = body.p('left_foot')[1];
  for (const s of ['left', 'right']) {
    const j = n => `${s}_${n}`, x = s === 'left' ? 1 : -1;
    for (const [point, joint] of [['shoulder', 'arm'], ['elbow', 'elbow'], ['wrist', 'hand'], ['hip', 'leg'], ['knee', 'knee'], ['ankle', 'foot'], ['index', 'hand_index_1'], ['pinky', 'hand_pinky_1'], ['thumb', 'hand_thumb_2']]) set(j(point), p(j(joint)));
    set(j('heel'), add(p(j('foot')), turn(q(j('foot')), add(times(body.heading[s], -.06), [0, -.9 * high, 0]))));
    set(j('toe'), add(p(j('foot')), turn(q(j('foot')), add(times(body.heading[s], .16), [0, -.9 * high, 0]))));
    set(j('ear'), add(p('head'), turn(q('head'), [.075 * x, .07, 0])));
    set(j('eye'), add(p('head'), turn(q('head'), [.032 * x, .07, .09])));
    set(j('mouth'), add(p('head'), turn(q('head'), [.025 * x, 0, .06])));
  }
  set('nose', add(p('head'), turn(q('head'), [0, .035, .12])));
  const middle = times(add(p('left_leg'), p('right_leg')), .5);
  return {world: out.map(([x, y, z, sure]) => [x - middle[0], middle[1] - y, middle[2] - z, sure]), image: out.map(([x, y]) => [.5 + x / 3, .95 - y / 2])};
}
/** A take of one of our movements, as a camera in front of it would give it. */
async function takeOf(id, change = seen => seen) {
  const clip = await pak(`anim/${id}.pak`), world = worldOf(clip);
  return {clip, world, take: {aspect: 2 / 3, frames: world.map((w, f) => ({t: f / clip.meta.fps, ...change(seenAs(w), f), head: null}))}};
}
/** Where the joints of a movement of ours are about the hips, picture by picture. */
function placesOf(move) {
  return Array.from({length: move.meta.frames}, (_, f) => { const all = worldAt(move, f), hips = all[body.at.hips]; return all.map(p => p.map((v, i) => v - hips[i])); });
}
/** Where the joints are in the world in one picture of a movement. */
const worldAt = (move, f) => poseOf(body, move, (f + .25) / move.meta.frames);
/** Whether a foot is under its hip, as far below it as a leg is long: how somebody stands of whom no legs were seen. */
const stands = (places, s) => { const foot = places[body.at[`${s}_foot`]], hip = places[body.at[`${s}_leg`]]; return Math.abs(foot[0] - hip[0]) < .04 && Math.abs(foot[2] - hip[2]) < .06 && Math.abs(hip[1] - foot[1] - (body.p(`${s}_leg`)[1] - body.p(`${s}_foot`)[1])) < .03; };
const about = ({where}) => where.map(p => p.map((v, i) => v - where[0][i]));

test('a body that a tracker saw does again what it did', async () => {
  for (const [id, arms, legs] of [['wave-friendly', .02, .02], ['kick-front', .04, .04], ['bow', .02, .02]]) {
    const {clip, world, take} = await takeOf(id), move = movementOf(body, take), places = placesOf(move);
    assert.equal(move.meta.fps, FPS);
    assert.ok(Math.abs(move.meta.seconds - (clip.meta.frames - 1) / clip.meta.fps) < .12, `${id} lasts ${move.meta.seconds} s`);
    assert.equal(move.arrays.rot.length, move.meta.frames * move.meta.joints.length * 4);
    assert.equal(move.arrays.root.length, move.meta.frames * 3);
    const off = {arms: [], legs: []};
    for (let f = 0; f < move.meta.frames; f += 3) {
      const then = about(world[Math.min(world.length - 1, Math.round(f * clip.meta.fps / FPS))]);
      for (const s of ['left', 'right']) {
        for (const j of ['elbow', 'hand']) off.arms.push(far(places[f][body.at[`${s}_${j}`]], then[body.at[`${s}_${j}`]]));
        for (const j of ['knee', 'foot']) off.legs.push(far(places[f][body.at[`${s}_${j}`]], then[body.at[`${s}_${j}`]]));
      }
    }
    // On the whole they are where they were; where it goes fast, steadying rounds it off a little.
    for (const [part, most] of [['arms', arms], ['legs', legs]]) {
      const mean = off[part].reduce((a, b) => a + b) / off[part].length, worst = Math.max(...off[part]);
      assert.ok(mean < most && worst < most * 5, `${id}: the ${part} are ${(mean * 100).toFixed(1)} cm off, at worst ${(worst * 100).toFixed(1)}`);
    }
  }
});

test('feet that stand do not slide, and nobody sinks into the ground', async () => {
  const {take} = await takeOf('wave-friendly'), move = movementOf(body, take), {low, feet} = move.arrays;
  assert.ok(Math.max(...low) < .08 && Math.min(...low) > -.02, 'the lowest foot is on the ground');
  assert.equal(feet.length, move.meta.frames * 2);
  let slid = 0;
  for (let f = 1; f < move.meta.frames; f++) {
    const [a, b] = [worldAt(move, f - 1), worldAt(move, f)];
    for (const s of ['left', 'right']) slid = Math.max(slid, Math.hypot(b[body.at[`${s}_foot`]][0] - a[body.at[`${s}_foot`]][0], b[body.at[`${s}_foot`]][2] - a[body.at[`${s}_foot`]][2]));
  }
  assert.ok(slid < .01, `a standing foot slides ${(slid * 100).toFixed(2)} cm in a picture`);
});

test('a jump is seen in the picture, where the feet leave the ground', async () => {
  const {clip, take} = await takeOf('jumping-jacks'), move = movementOf(body, take), high = f => move.arrays.root[f * 3 + 1];
  const most = Math.max(...Array.from({length: move.meta.frames}, (_, f) => high(f))), given = Math.max(...Array.from({length: clip.meta.frames}, (_, f) => clip.arrays.root[f * 3 + 1]));
  assert.ok(most > given * .4, `the hips rise ${most.toFixed(2)} of ${given.toFixed(2)}`);
});

test('as in a mirror, the left arm does what the right one did', async () => {
  const {take} = await takeOf('wave-friendly'), plain = placesOf(movementOf(body, take)), turned = placesOf(movementOf(body, take, {mirror: true}));
  for (const f of [0, 20, 45]) for (const j of ['elbow', 'hand', 'knee']) {
    const [x, y, z] = plain[f][body.at[`right_${j}`]];
    assert.ok(far(turned[f][body.at[`left_${j}`]], [-x, y, z]) < .04, `the left ${j} in picture ${f}`);
  }
  assert.deepEqual(mirrored([.1, .2, .3, .9]), [.1, -.2, -.3, .9]);
});

test('what cannot be seen stays calm: legs stand, arms hang', async () => {
  const hidden = [...Object.entries(AT)].filter(([name]) => /hip|knee|ankle|heel|toe/.test(name)).map(([, i]) => i);
  const {take} = await takeOf('kick-front', seen => ({world: seen.world.map((p, i) => (hidden.includes(i) && !/hip/.test(Object.keys(AT).find(n => AT[n] === i)) ? [p[0], p[1], p[2], .05] : p)), image: seen.image}));
  const move = movementOf(body, take), places = placesOf(move);
  for (const f of [0, 30, move.meta.frames - 1]) for (const s of ['left', 'right']) assert.ok(stands(places[f], s), `the ${s} foot stands under the hip in picture ${f}: ${places[f][body.at[`${s}_foot`]].map(v => v.toFixed(2))}`);
});

test('too little to make a movement of is told in words', async () => {
  const {take} = await takeOf('wave-friendly');
  assert.throws(() => movementOf(body, {...take, frames: take.frames.map(f => ({...f, world: null, image: null}))}), error => error.told && /Nobody could be seen/.test(error.message));
  assert.throws(() => movementOf(body, {...take, frames: take.frames.slice(0, 6)}), error => error.told && /too short/.test(error.message));
});

test('hands are held as asked, since no tracker of bodies sees fingers', async () => {
  const {take} = await takeOf('wave-friendly'), bent = hands => {
    const move = movementOf(body, take, {hands}), j = move.meta.joints.indexOf('left_hand_index_1');
    return apart([0, 0, 0, 1], [0, 1, 2, 3].map(c => move.arrays.rot[j * 4 + c] / 32767));
  };
  assert.deepEqual(Object.keys(HANDS), HOLDS.map(([id]) => id));
  assert.ok(bent('open') < 1 && bent('fists') > 60 && bent('loose') > 8 && bent('loose') < 30, `${bent('open')}, ${bent('loose')}, ${bent('fists')}`);
});

test('somebody is followed at once, picture by picture', async () => {
  const {world} = await takeOf('wave-friendly'), live = new Following(body), places = [];
  let out;
  for (const w of world) {
    out = live.step(seenAs(w).world, 1 / 30);
    const W = Array(64), where = Array(64);
    stance(body, out.rot, 0, [0, body.J[0][1], 0], W, where);
    places.push(where.map(p => p.map((v, i) => v - where[0][i])));
  }
  assert.equal(out.rot.length, 256);
  assert.ok(out.seen && out.root.every(Number.isFinite) && out.feet.every(Number.isFinite));
  // What is shown at once runs a little behind, and is steadied: the hand is where it was a moment ago.
  const then = about(world.at(-1)), hand = body.at.right_hand;
  assert.ok(far(places.at(-1)[hand], then[hand]) < .12, `the hand is ${(far(places.at(-1)[hand], then[hand]) * 100).toFixed(1)} cm behind`);
  const before = Float32Array.from(out.rot);
  assert.deepEqual(live.step(null, 1 / 30).seen, false);
  assert.deepEqual(live.rot, before, 'nobody in the picture: they stay as they were');
});

test('the points of somebody at rest, as a face alone leaves the body', () => {
  const rest = standing(body), frames = Array.from({length: 40}, (_, f) => ({t: f / 30, world: rest, image: null, head: [0, Math.sin(.15), 0, Math.cos(.15)]}));
  assert.equal(rest.length, POINTS);
  const move = movementOf(body, {aspect: 1, frames}, {calm: true}), places = placesOf(move), still = body.names.map(n => body.p(n).map((v, i) => v - body.p('hips')[i]));
  for (const j of ['left_arm', 'right_arm', 'spine_3']) assert.ok(far(places[20][body.at[j]], still[body.at[j]]) < .03, `${j} is ${(far(places[20][body.at[j]], still[body.at[j]]) * 100).toFixed(1)} cm from rest`);
  for (const s of ['left', 'right']) assert.ok(stands(places[20], s), `the ${s} foot stands under the hip`);
  // Arms that nobody saw hang by the sides.
  for (const s of ['left', 'right']) {
    const hand = places[20][body.at[`${s}_hand`]], shoulder = places[20][body.at[`${s}_arm`]];
    assert.ok(hand[1] < shoulder[1] - .4 && Math.abs(hand[0] - shoulder[0]) < .2 && Math.abs(hand[2] - shoulder[2]) < .2, `the ${s} hand hangs: ${hand.map(v => v.toFixed(2))}`);
  }
  const head = move.meta.joints.indexOf('head'), neck = move.meta.joints.indexOf('neck'), q = j => [0, 1, 2, 3].map(c => move.arrays.rot[(20 * move.meta.joints.length + j) * 4 + c] / 32767);
  assert.ok(apart([0, 0, 0, 1], q(head)) > 3 && apart([0, 0, 0, 1], q(neck)) > 3, 'head and neck turn with the face');
});

test('small tools: steadying, turning between two turns, a turn out of a matrix', () => {
  const steady = new Steady(1), out = [];
  for (let i = 0; i < 60; i++) out.push(steady.step([i < 30 ? 0 : 1], 1 / 30)[0]);
  assert.ok(out[29] === 0 && out[31] > 0 && out[31] < 1 && out[59] > .95, 'a jump is followed soon, and not at once');
  assert.ok(apart(slerp([0, 0, 0, 1], [0, 1, 0, 0], .5), [0, Math.SQRT1_2, 0, Math.SQRT1_2]) < .01);
  const c = Math.cos(.4), s = Math.sin(.4);
  assert.ok(apart(turnOf([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]), [0, Math.sin(.2), 0, Math.cos(.2)]) < .01, 'a quarter of a matrix by columns');
});

// The face.
const face = moved => { const out = new Float32Array(N); for (const [name, v] of Object.entries(moved)) out[at(name)] = v; return out; };

test('a face does what the tracker tells, counted from its own rest', () => {
  assert.equal(N, 51);
  assert.ok(!CHANNELS.includes('_neutral') && CHANNELS.includes('jawOpen') && CHANNELS.includes('mouthSmileLeft'));
  const rest = face({browInnerUp: .6, mouthPucker: .5}), calm = shown(rest, rest);
  assert.ok(calm.every(v => v === 0), 'at rest nothing moves, whatever the tracker calls it');
  const open = shown(face({browInnerUp: .6, mouthPucker: .5, jawOpen: .8, mouthSmileLeft: .5}), rest);
  assert.ok(open[at('jawOpen')] > .6 && open[at('mouthSmileLeft')] > .3 && open[at('mouthSmileRight')] === 0);
  const low = shown(face({browInnerUp: .1, mouthPucker: .5}), rest);
  assert.ok(low[at('browDownLeft')] > .2 && low[at('browDownRight')] > .2, 'brows below their rest are drawn down');
  const shut = shown(face({browInnerUp: .6, mouthPucker: .5, eyeBlinkLeft: .8, eyeBlinkRight: .8, eyeLookDownLeft: .7, eyeLookDownRight: .7}), rest);
  assert.ok(shut[at('eyeBlinkLeft')] > .95 && shut[at('eyeLookDownLeft')] < .05, 'behind a shut lid the eye does not look anywhere');
  assert.ok(shown(face({browInnerUp: .6, mouthPucker: .5, eyeBlinkLeft: .1}), rest)[at('eyeBlinkLeft')] === 0, 'a lid that hardly sinks is open');
});

test('a face as a mirror shows it', () => {
  const turned = mirrorFace(face({mouthSmileLeft: .7, eyeBlinkRight: .4, jawOpen: .3, eyeLookInLeft: .5, jawLeft: .2}));
  assert.ok(Math.abs(turned[at('mouthSmileRight')] - .7) < 1e-6 && turned[at('mouthSmileLeft')] === 0);
  assert.ok(Math.abs(turned[at('eyeBlinkLeft')] - .4) < 1e-6 && Math.abs(turned[at('jawOpen')] - .3) < 1e-6);
  assert.ok(Math.abs(turned[at('eyeLookInRight')] - .5) < 1e-6 && Math.abs(turned[at('jawRight')] - .2) < 1e-6);
  assert.deepEqual([...mirrorFace(turned)].map(v => Math.round(v * 100)), [...face({mouthSmileLeft: .7, eyeBlinkRight: .4, jawOpen: .3, eyeLookInLeft: .5, jawLeft: .2})].map(v => Math.round(v * 100)));
});

/** A face that rests with raised brows, opens its mouth in the middle of two seconds, and blinks once. */
const samples = (count = 60) => Array.from({length: count}, (_, i) => ({t: i / 30, shapes: face({browInnerUp: .7, jawOpen: i >= 20 && i < 40 ? .8 : .02, eyeBlinkLeft: i === 50 || i === 51 ? .9 : .05, eyeBlinkRight: i === 50 || i === 51 ? .9 : .05})}));

test('the face of a whole take: rest is what it mostly does', () => {
  const track = faceTrack(samples(), 0, 60, 30), v = (f, name) => track[f * N + at(name)] / 255;
  assert.ok(track instanceof Uint8Array && track.length === 60 * N);
  assert.ok(v(5, 'browInnerUp') < .05, 'brows that are always raised are this face at rest');
  assert.ok(v(30, 'jawOpen') > .6 && v(5, 'jawOpen') < .05 && v(55, 'jawOpen') < .08);
  assert.ok(v(50, 'eyeBlinkLeft') > .4 && v(45, 'eyeBlinkLeft') < .1, 'a blink of two pictures is still there after steadying');
  assert.equal(faceTrack(samples().map((s, i) => (i % 4 ? {...s, shapes: null} : s)), 0, 60, 30), null, 'a face that is seldom seen gives none');
  const half = faceTrack(samples(), .5, 15, 30);
  assert.ok(half.length === 15 * N && half[10 * N + at('jawOpen')] > 150, 'from another second on, and shorter');
  const turned = faceTrack(samples().map(s => ({...s, shapes: face({mouthSmileLeft: s.t > 1 ? .8 : 0})})), 0, 60, 30, {mirror: true});
  assert.ok(turned[45 * N + at('mouthSmileRight')] > 120 && turned[45 * N + at('mouthSmileLeft')] === 0);
});

test('a face is followed at once, and can be told that it rests', () => {
  const live = new FaceFollowing(), first = face({browInnerUp: .7, mouthPucker: .6});
  let out = live.step(first, 1 / 30);
  assert.ok(out.length === N && out.every(v => v < .01), 'what it shows first is its rest');
  for (let i = 0; i < 10; i++) out = live.step(face({browInnerUp: .7, mouthPucker: .6, jawOpen: .9}), 1 / 30);
  assert.ok(out[at('jawOpen')] > .6, `the mouth opens: ${out[at('jawOpen')]}`);
  live.calm();
  for (let i = 0; i < 20; i++) out = live.step(face({browInnerUp: .7, mouthPucker: .6, jawOpen: .12}), 1 / 30);
  assert.ok(out[at('jawOpen')] < .05, 'an open mouth can be the rest, up to a point');
  const turned = new FaceFollowing({mirror: true});
  turned.step(face({}), 1 / 30);
  for (let i = 0; i < 10; i++) out = turned.step(face({mouthSmileLeft: .8}), 1 / 30);
  assert.ok(out[at('mouthSmileRight')] > .4 && out[at('mouthSmileLeft')] < .01);
});

// Both together.
const headAt = i => [0, Math.sin(.2 * Math.sin(i / 10)), 0, Math.cos(.2 * Math.sin(i / 10))];
const faces = () => samples(90).map((s, i) => ({...s, world: null, image: null, head: headAt(i)}));

test('a take of a face alone: they stand, the head turns, and the movement carries the face', () => {
  const move = movementFrom(model, faces(), {follow: 'face', name: 'A look'}), {meta, arrays, about: entry} = move;
  assert.deepEqual(meta.face, CHANNELS);
  assert.equal(arrays.face.length, meta.frames * N);
  assert.ok(Math.max(...arrays.face.filter((_, i) => i % N === at('jawOpen'))) > 150);
  assert.deepEqual({name: entry.name, category: entry.category, face: entry.face, loop: entry.loop, seconds: entry.seconds}, {name: 'A look', category: 'own', face: true, loop: meta.loop, seconds: meta.seconds});
  assert.match(entry.picture, /^data:image\/svg\+xml,/);
  const head = meta.joints.indexOf('head'), turns = Array.from({length: meta.frames}, (_, f) => arrays.rot[(f * meta.joints.length + head) * 4 + 1] / 32767);
  assert.ok(Math.max(...turns) - Math.min(...turns) > .05, 'the head turns as the face did');
  // The same through a Clip, as the engine reads it.
  const clip = new Clip({meta, arrays}, model), out = clip.faceAt(1, new Float32Array(N));
  assert.deepEqual(clip.channels, CHANNELS);
  assert.ok(out[at('jawOpen')] > .6 && clip.faceAt(.1, new Float32Array(N))[at('jawOpen')] < .05);
  assert.ok(Math.abs(clip.faceAt(1 + 1 / 60, new Float32Array(N))[at('jawOpen')] - (arrays.face[30 * N + at('jawOpen')] + arrays.face[31 * N + at('jawOpen')]) / 510) < 1e-6, 'between two pictures it is in between');
});

test('what repeats ends with the face it began with', () => {
  const still = samples(90).map((s, i) => ({t: s.t, world: null, image: null, head: [0, 0, 0, 1], shapes: face({jawOpen: i / 90})}));
  const {meta, arrays} = movementFrom(model, still, {follow: 'face', loop: true}), last = (meta.frames - 1) * N + at('jawOpen');
  assert.equal(meta.loop, true);
  assert.ok(Math.abs(arrays.face[last] - arrays.face[at('jawOpen')]) <= 2, `${arrays.face[last]} and ${arrays.face[at('jawOpen')]}`);
  assert.ok(arrays.face[(meta.frames >> 1) * N + at('jawOpen')] > 60);
});

test('a take of a body, of both, and of what is not there', async () => {
  const {take} = await takeOf('wave-friendly'), bodies = take.frames.map(f => ({...f, shapes: null}));
  const only = movementFrom(model, bodies, {follow: 'body', aspect: 2 / 3});
  assert.ok(!only.arrays.face && !only.meta.face && only.about.face === false);
  const both = movementFrom(model, bodies.map((f, i) => ({...f, shapes: samples(bodies.length)[i].shapes, head: headAt(i)})), {follow: 'both', hands: 'fists'});
  assert.equal(both.arrays.face.length, both.meta.frames * N);
  assert.equal(both.meta.frames, only.meta.frames);
  // No body in the pictures, but a face: they stand and do with the face what was seen.
  const near = movementFrom(model, faces(), {follow: 'both'});
  assert.ok(near.arrays.face && near.about.face);
  assert.throws(() => movementFrom(model, bodies, {follow: 'face'}), error => error.told && /No face could be seen/.test(error.message));
  assert.throws(() => movementFrom(model, faces(), {follow: 'body'}), error => error.told && /Nobody could be seen/.test(error.message));
  assert.throws(() => movementFrom(model, bodies.slice(0, 3), {}), error => error.told && /too short/.test(error.message));
  assert.deepEqual(FOLLOW.map(([id]) => id), ['both', 'body', 'face']);
});

test('live: a body and a face at once, or a face on somebody who stands', async () => {
  const {take} = await takeOf('wave-friendly'), live = new Live(model, {follow: 'both', mirror: true});
  let out;
  take.frames.forEach((f, i) => { out = live.step({...f, shapes: samples(take.frames.length)[i].shapes, head: headAt(i)}, 1 / 30); });
  assert.ok(out.pose.rot.length === 256 && out.pose.root.length === 3 && out.pose.feet.length === 2);
  assert.deepEqual(out.face.names, CHANNELS);
  assert.equal(out.face.values.length, N);
  assert.equal(live.step({world: null, shapes: null, head: null}, 1 / 30).face, null, 'no face in the picture: the last one is not held');
  const near = new Live(model, {follow: 'face'}), shownAt = near.step({world: null, shapes: face({jawOpen: .5}), head: headAt(3)}, 1 / 30);
  assert.ok(shownAt.pose && shownAt.face, 'they stand, and the face is theirs');
  near.calm();
  assert.equal(new Live(model, {follow: 'body'}).step({world: take.frames[0].world, shapes: face({}), head: null}, 1 / 30).face, null);
});
