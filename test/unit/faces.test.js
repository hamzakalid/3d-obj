// The face library, its sliders, and what they do to the model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {carryOver, checkSpec} from '../../src/app/character.js';
import {amountOf, FACE_RULES, feelingIn, FEELINGS, GOOGLE_NAMES, LOOK_NAMES, MAIN, MOODS, MUSCLE_NAMES, put, putAmount, putFeeling, putShape, REGIONS, shapeIn, SHAPES, shuffle, smooth, TRAITS} from '../../src/app/faces.js';
import {fit} from '../../src/app/reader.js';
import {BodyModel} from '../../src/engine/body.js';
import {shapeOf} from '../../src/engine/build.js';
import {atRest, filesOf, gazeOf, learn, lidsOf, poseOf} from '../../src/engine/face.js';
import {lidGaps, mouthPokes} from '../../src/engine/figure.js';
import {SKIN_TONES} from '../../src/engine/tones.js';
import {parsePak} from '../../src/lib/pak.js';
import {skinColor, toneOf} from '../../src/parse/colors.js';
import {LEAST} from '../../src/parse/features.js';
import {proportions} from '../../src/parse/proportions.js';
import {Draw} from '../../src/parse/random.js';

const pak = path => parsePak(new Uint8Array(readFileSync(new URL(`../../public/data/${path}.pak`, import.meta.url))).buffer);
const model = new BodyModel(await pak('body')), packs = Object.fromEntries(await Promise.all(['sculpt', 'google_head', 'google_eyes', 'google_mouth', 'google_inside'].map(async f => [f, await pak(`face/${f}`)])));
for (const p of Object.values(packs)) learn(model, p);
const namesOf = (file, set) => packs[file].meta.sets[set].names, sorted = list => [...list].sort();
const ORIGINS = ['middle_eastern', 'asian', 'white', 'black'];
const somebody = (seed, more) => ({seed, gender: seed % 2, age: 20 + seed * 2, heightCm: 170, weight: 0, muscle: .2, features: 1, uneven: .2, ancestry: {[ORIGINS[(seed >> 1) % 4]]: 1}, expression: {}, ...more});
const AL = [22706, 29342], MOUTH = [24594, 31155], ROOT = 23223, BASE = 26053; // wings of the nose, corners of the mouth, root and base of the nose
const mm = (V, a, b) => Math.hypot(...[0, 1, 2].map(k => V[a * 3 + k] - V[b * 3 + k])) * 1000;
const spread = list => { const mean = list.reduce((a, b) => a + b, 0) / list.length; return [mean, Math.sqrt(list.reduce((sum, x) => sum + (x - mean) ** 2, 0) / list.length)]; };

test('the panel has a name for everything in the packs, and for nothing else', () => {
  assert.deepEqual(sorted(namesOf('sculpt', 'sculpt')), sorted(Object.keys(TRAITS)));
  assert.deepEqual(sorted(namesOf('sculpt', 'muscles')), sorted(MUSCLE_NAMES));
  const google = Object.entries(packs).filter(([file]) => file.startsWith('google')).flatMap(([, {meta}]) => Object.values(meta.sets).flatMap(s => s.names));
  assert.deepEqual(sorted(google), sorted(GOOGLE_NAMES));
  assert.equal(new Set(MUSCLE_NAMES).size, 68);
  for (const [name] of MOODS) assert.ok(model.expressions.has(name), name);
});

test('the words of a description know the same limits as the sliders', () => {
  assert.deepEqual(LEAST, Object.fromEntries(Object.entries(TRAITS).filter(([, [least]]) => least > -1).map(([name, [least]]) => [name, least])));
});

test('every ready-made part is within the limits, sets nothing else, and is found again', () => {
  for (const {id: region, traits} of REGIONS) for (const [id, , set] of SHAPES[region]) {
    for (const [name, v] of Object.entries(set)) assert.ok(v && v >= TRAITS[name][0] && v <= TRAITS[name][1], `${region} ${id}: ${name} ${v}`);
    const spec = {sculpt: {ear_pointed: .3}};
    putShape(spec, region, id);
    assert.equal(shapeIn(spec, region), id, `${region} ${id}`);
    assert.ok(region === 'ears' || spec.sculpt.ear_pointed === .3);
    const [name] = traits.find(([t]) => set[t] === undefined && !SHAPES[region].some(s => s[2][t] !== undefined)) ?? [];
    if (name) { put(spec, 'sculpt', name, .2); assert.equal(shapeIn(spec, region), id, 'a trait beside it does not matter'); }
    putShape(spec, region, null);
    assert.equal(shapeIn(spec, region), null);
  }
});

test('every feeling is found again, strong or weak, and Neutral leaves nothing', () => {
  for (const {id, name, ...feeling} of FEELINGS) {
    for (const part of Object.keys(feeling)) for (const [key, w] of Object.entries(feeling[part])) {
      if (part === 'expression') assert.ok(model.expressions.has(key), key);
      else assert.ok(FACE_RULES[part][key] && w >= FACE_RULES[part][key][0] && w <= 1, `${id}: ${key}`);
    }
    for (const by of [.2, .5, 1, 1.2]) {
      const spec = {expression: {gentle: .4}, muscles: {jaw_drop: 1}, look: {head_turn: 1}};
      putFeeling(spec, id, by);
      const now = feelingIn(spec);
      assert.equal(now?.id, id, `${name} at ${by}`);
      assert.ok(Math.abs(now.by - by) < .06, `${name}: ${now.by} for ${by}`);
    }
  }
  const spec = {expression: {happy: 1}, muscles: {jaw_drop: 1}};
  putFeeling(spec, null);
  assert.deepEqual([spec, feelingIn(spec)], [{expression: {}}, {id: null}]);
});

test('the main sliders stop where they are put, stay within the limits and keep what is special about a face', () => {
  for (const [label, , , mix] of MAIN.flatMap(m => m.sliders)) {
    for (const name of Object.keys(mix)) assert.ok(TRAITS[name], name);
    for (let seed = 1; seed < 6; seed++) for (const value of [-.8, -.3, 0, .45, .8]) {
      const spec = somebody(seed, {sculpt: proportions(somebody(seed), new Draw(seed))}), before = {...spec.sculpt};
      putAmount(spec, mix, value);
      assert.ok(Math.abs(amountOf(spec, mix) - value) < .03, `${label}: ${amountOf(spec, mix)} for ${value}`);
      for (const [name, v] of Object.entries(spec.sculpt)) assert.ok(v >= TRAITS[name][0] && v <= TRAITS[name][1] && (mix[name] || v === before[name]), name);
    }
  }
});

test('shuffling keeps to the limits, and smoothing takes it all back', () => {
  let n = 0;
  const random = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647, spec = {};
  for (let i = 0; i < 40; i++) { shuffle(spec, null, random); for (const [name, v] of Object.entries(spec.sculpt)) assert.ok(v >= TRAITS[name][0] && v <= TRAITS[name][1], name); }
  smooth(spec, 'nose');
  assert.ok(spec.sculpt && !Object.keys(spec.sculpt).some(name => name.startsWith('nose')));
  smooth(spec, null);
  assert.equal(spec.sculpt, undefined);
});

test('a link brings face, skin and eyes, each within its limits, and nothing unknown', () => {
  const known = {wear: [], hair: [], anim: [{id: 'idle'}], expressions: ['happy']}, check = raw => checkSpec(raw, known);
  const good = {sculpt: {nose_wide: -.3, ear_pointed: .5}, muscles: {jaw_drop: .4}, look: {head_turn: -.5}, google: {head_012: -2.5, tongue_mean: 1}};
  for (const [part, set] of Object.entries(good)) assert.deepEqual(check(good)[part], set);
  const wild = check({sculpt: {nose_wide: -9, ear_pointed: -1, constructor: 1, foo: 1, eye_size: 'x'}, muscles: {jaw_drop: -3, tongue_out: 7}, look: [], google: {head_999: 1, head_000: 99}, skin: {shine: -7, redness: 5, circles: -1, lip_tone: 2, texture: NaN, foo: 1}, eyes: {color: 'blue', white: 9}});
  assert.deepEqual([wild.sculpt, wild.muscles, wild.look, wild.google], [{nose_wide: -.8}, {tongue_out: 1}, undefined, {head_000: 3}]);
  assert.deepEqual([wild.skin, wild.eyes], [{shine: -1, redness: 1, circles: 0, lip_tone: 1}, {color: 'blue', white: 1}]);
});

test('new words change the traits they are about and leave the others as they were set by hand', () => {
  const before = {sculpt: {nose_wide: .1, eye_size: .2}, skin: {color: '#aaaaaa'}}, after = {sculpt: {nose_wide: .7, eye_size: .2}, skin: {color: '#aaaaaa', circles: .8}};
  const now = carryOver(before, after, {sculpt: {nose_wide: .1, eye_size: -.9, chin_long: .4}, skin: {color: '#bbbbbb', shine: .5}}, []);
  assert.deepEqual(now, {sculpt: {nose_wide: .7, eye_size: -.9, chin_long: .4}, skin: {color: '#bbbbbb', shine: .5, circles: .8}});
  assert.equal(carryOver({sculpt: {nose_wide: .1}}, {}, {sculpt: {nose_wide: .1}}, []).sculpt, undefined);
});

test('the sliders of the nose and the mouth do what they say, and nothing below the neck', () => {
  const plain = somebody(6), at = sculpt => shapeOf(model, {...plain, sculpt}).V, V = at({}), P = model.a.position;
  const change = (sculpt, [a, b]) => mm(at(sculpt), a, b) - mm(V, a, b);
  assert.ok(change({nose_wide: 1}, AL) > 8 && change({nose_wide: -.8}, AL) < -6, 'width of the nose');
  assert.ok(change({nose_long: 1}, [ROOT, BASE]) > 5 && change({nose_long: -1}, [ROOT, BASE]) < -5, 'length of the nose');
  assert.ok(change({mouth_wide: 1}, MOUTH) > 4 && change({mouth_wide: -1}, MOUTH) < -4, 'width of the mouth');
  const {start, count} = model.meta.groups[0];
  for (const [name, [least]] of Object.entries(TRAITS)) for (const w of least < 0 ? [least, 1] : [1]) {
    const W = at({[name]: w});
    let most = 0, low = 0;
    for (let i = start; i < start + count; i++) { const v = model.triangles[i] * 3, d = mm([...W.subarray(v, v + 3), ...V.subarray(v, v + 3)], 0, 1); most = Math.max(most, d); if (P[v + 1] < 1.38) low = Math.max(low, d); }
    assert.ok(most < 40 && low < .5, `${name} ${w}: ${most} mm on the head, ${low} mm on the body`);
    if (!['iris_size', 'pupil_size', 'teeth_long', 'teeth_gap', 'teeth_crooked'].includes(name)) assert.ok(most > 1, `${name} ${w}: only ${most} mm`);
  }
});

test('the noses of new people are as wide and as different as measured ones', () => {
  const noses = (origin, gender) => spread(Array.from({length: 24}, (_, i) => {
    const spec = somebody(i * 7 + 7, {ancestry: {[origin]: 1}, gender, age: 28});
    return mm(shapeOf(model, {...spec, sculpt: proportions(spec, new Draw(spec.seed))}).V, ...AL);
  }));
  const [men, menDiffer] = noses('white', 1), [women, womenDiffer] = noses('white', 0), [black] = noses('black', 1), [asian] = noses('asian', 1);
  assert.ok(Math.abs(men - 36.6) < 2 && Math.abs(women - 31.2) < 2, `${men} and ${women} mm`); // PMC6714104
  assert.ok(menDiffer > 2.2 && menDiffer < 4.4 && womenDiffer > 1.8 && womenDiffer < 4.4, `${menDiffer} and ${womenDiffer} mm`);
  assert.ok(black > men + 4 && asian > men + 1.5, `${black} and ${asian} mm`);
});

test('proportions: the same for the same draw, calmer on a plain face, within what the sliders can do', () => {
  const size = set => Object.values(set).reduce((sum, v) => sum + Math.abs(v), 0);
  for (let seed = 1; seed < 40; seed++) {
    const spec = somebody(seed), own = proportions(spec, new Draw(seed));
    assert.deepEqual(own, proportions(spec, new Draw(seed)));
    assert.deepEqual(own, proportions({...spec, features: 1.7}, new Draw(seed)), 'ugly comes from elsewhere');
    assert.ok(size(proportions({...spec, features: .55}, new Draw(seed))) < size(own));
    for (const [name, v] of Object.entries(own)) assert.ok(v >= TRAITS[name][0] && v <= TRAITS[name][1], `${name} ${v}`);
  }
});

test('eyes stay open and teeth inside the mouth on faces with proportions of their own', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const spec = somebody(seed), {V} = shapeOf(model, {...spec, sculpt: proportions(spec, new Draw(seed))});
    for (const gaps of lidGaps(model, V)) assert.ok(Math.max(...gaps) > .0065 && Math.max(...gaps) < .0145, `seed ${seed}: ${Math.max(...gaps) * 1000} mm`);
    assert.ok(mouthPokes(model, V) < -.0005, `seed ${seed}: ${mouthPokes(model, V) * 1000} mm`);
  }
});

test('a muscle moves its own side, and at rest nothing of it is left but the bones', () => {
  const plain = somebody(3, {sculpt: {nose_long: .5}}), {V} = shapeOf(model, plain), {V: W} = shapeOf(model, {...plain, muscles: {lip_corner_puller_l: 1}});
  assert.ok(mm([...W.subarray(MOUTH[0] * 3, MOUTH[0] * 3 + 3), ...V.subarray(MOUTH[0] * 3, MOUTH[0] * 3 + 3)], 0, 1) > 3 !== mm([...W.subarray(MOUTH[1] * 3, MOUTH[1] * 3 + 3), ...V.subarray(MOUTH[1] * 3, MOUTH[1] * 3 + 3)], 0, 1) > 3);
  const full = {...plain, muscles: {jaw_drop: 1}, google: {head_003: 1, lower_face_region_002: 1}, look: {eyes_side: 1, head_turn: .5}, expression: {happy: 1, blink: .4}};
  assert.deepEqual(atRest(full), {...plain, google: {head_003: 1}, look: {head_turn: .5}, expression: {blink: .4}});
  assert.deepEqual(filesOf(full).sort(), ['google_head', 'google_mouth', 'sculpt']);
  assert.deepEqual(filesOf({}), []);
});

test('eyes, lids and head follow the look', () => {
  assert.deepEqual(gazeOf({look: {eyes_side: .5}, muscles: {eyes_look_left_l: 1, eyes_look_down_r: .4}}).map(({x, y}) => [x, y]), [[1, 0], [.5, -.4]]);
  assert.deepEqual(lidsOf({muscles: {eyes_closed_l: 1, eyes_closed_r: .3}}), {blink: .3, wink_left: .7, wink_right: 0});
  assert.equal(poseOf({look: {}}), null);
  assert.deepEqual(poseOf({look: {head_turn: 1, eyes_up: 1}}).map(([joint]) => joint), ['neck', 'head', 'left_eye', 'right_eye']);
  for (const name of LOOK_NAMES) assert.ok(poseOf({look: {[name]: -1}}).length);
});

/** Chroma and hue of a colour in CIELAB. */
function chroma(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)), f = t => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [(.4124 * r + .3576 * g + .1805 * b) / .9505, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.089].map(f), A = 500 * (x - y), B = 200 * (y - z);
  return [Math.hypot(A, B), Math.atan2(B, A) * 180 / Math.PI];
}

test('skin is as colourful as real skin, neither orange nor grey, and its sliders find their way back', () => {
  for (let tone = 0; tone <= 9; tone += .5) for (const undertone of [-.5, 0, .65]) {
    const color = skinColor(tone, undertone), [c, h] = chroma(color), back = toneOf(color);
    assert.ok(undertone ? c > 9 && c < 33 && h > 35 && h < 72 : c > 11 && c < 29.5 && h > 50 && h < 64, `${color}: ${c}, ${h}°`);
    assert.ok(Math.abs(back.tone - tone) < .12 && Math.abs(back.undertone - undertone) < .5, `${color}: ${back.tone} ${back.undertone} for ${tone} ${undertone}`);
  }
  for (const {color} of SKIN_TONES) { const {tone} = toneOf(color); assert.ok(tone >= 0 && tone <= 9, color); }
  assert.ok(toneOf('#000000').tone === 9 && toneOf('#ffffff').tone === 0);
});

test('“Make it all fit” gives colours and proportions of the origin and keeps age, freckles and make-up', () => {
  const lights = {}, light = hex => parseInt(hex.slice(1, 3), 16);
  for (const origin of ['white', 'black']) lights[origin] = Array.from({length: 20}, (_, i) => {
    const spec = somebody(i + 1, {ancestry: {[origin]: 1}, skin: {color: '#00ff00', lip_tone: 1, redness: 1, freckles: .4, lips: '#b3202a', wrinkles: null}, eyes: {color: 'grey', white: -1}, sculpt: {nose_bent: 1}});
    fit(spec, i + 1);
    assert.deepEqual([spec.skin.freckles, spec.skin.lips, spec.skin.wrinkles, spec.skin.lip_tone, spec.skin.redness, spec.sculpt.nose_bent, spec.eyes.white], [.4, '#b3202a', null, undefined, undefined, undefined, undefined]);
    if (origin === 'black') assert.ok(['brown', 'hazel', 'amber'].includes(spec.eyes.color));
    return light(spec.skin.color);
  });
  assert.ok(Math.min(...lights.white) > Math.max(...lights.black));
});
