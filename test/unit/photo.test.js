// Somebody from a photo: what is read from it, the head that is fitted to it, the skin that is taken from it, and the person made of all that.
// The models themselves run in the browser only, see test/e2e/app.mjs; here their answers are made up.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {checkSpec, findCode, packLink, taken, unpackLink} from '../../src/app/character.js';
import {PersonReader, sixFrom} from '../../src/app/reader.js';
import {BodyModel} from '../../src/engine/body.js';
import {shapeOf} from '../../src/engine/build.js';
import {learn} from '../../src/engine/face.js';
import {readTone, skinTone, toDisplay} from '../../src/lib/hueman.js';
import {parsePak} from '../../src/lib/pak.js';
import {isPhotoId, keepSheet, photoOf, sheetOf} from '../../src/lib/photos.js';
import {understand} from '../../src/parse/index.js';
import {fromByte, toByte} from '../../src/photo/bake.js';
import {bake} from '../../src/photo/build.js';
import {basisOf, fitHead, poseOf, project} from '../../src/photo/fit.js';
import {BEARD, BEARDS, densityOf, FIELD as BEARD_FIELD, grows, nearestBeard, partsAt} from '../../src/lib/beard-map.js';
import {beardOf, FIELD, matchHair, nameEyes} from '../../src/photo/groom.js';
import {AREAS, areaAt, follow, gapsOf, KINDS, look} from '../../src/photo/look.js';
import {personOf} from '../../src/photo/reader.js';
import {nearestView, viewAt, VIEWS} from '../../src/photo/views.js';
import {clothName, hairName, photoWords} from '../../src/photo/words.js';

const open = path => new URL(`../../public/data/${path}`, import.meta.url), json = path => JSON.parse(readFileSync(open(path)));
const pak = path => parsePak(new Uint8Array(readFileSync(open(`${path}.pak`))).buffer);
const model = new BodyModel(await pak('body'));
for (const file of ['google_head', 'google_eyes', 'google_mouth']) learn(model, await pak(`face/${file}`));
const basis = basisOf(await pak('photo/points')), {n, verts, eye, slot} = basis;
const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, json(`${kind}/index.json`)])), styles = catalogues.hair.filter(h => h.kind === 'hair'), {shapes} = json('photo/hair.json');

const PLAIN = {seed: 1, gender: 0, age: 30, heightCm: 165, weight: 0, muscle: .2, ancestry: {}, features: 0, uneven: 0, expression: {}};
const pick = V => Float64Array.from({length: n * 3}, (_, i) => V[verts[i / 3 | 0] * 3 + i % 3]);
const middle = V => [0, 1, 2].map(k => { let s = 0; for (let i = 0; i < n; i++) s += V[i * 3 + k]; return s / n; });
/** A camera in front of a head, which is turned by `yaw` radians. */
const camera = (V, yaw, focal, far) => ({R: [Math.cos(yaw), 0, -Math.sin(yaw), 0, -1, 0, -Math.sin(yaw), 0, -Math.cos(yaw)], at: [.02, -.01, Math.log(far), Math.log(focal)], middle: middle(V)});
/** What a photo of size x size shows of the points of a head, as look() would say it. */
function shown(V, photo, size) {
  const points = new Float32Array(729 * 2), sigma = new Float32Array(729).fill(1);
  for (let i = 0; i < n; i++) {
    const [x, y] = project(photo, V, i);
    points[slot[i] * 2] = x + size / 2;
    points[slot[i] * 2 + 1] = y + size / 2;
  }
  return {points, sigma, scale: size / 448 * .8, width: size, height: size};
}
/** How far apart points of a head are from each other, in shares of its size: turning, moving and scaling do not matter. */
function spans(V) {
  const own = [...Array(n).keys()].filter(i => !eye[i]), all = [];
  for (let a = 0; a < own.length; a += 7) for (let b = a + 7; b < own.length; b += 7) all.push(Math.hypot(...[0, 1, 2].map(k => V[own[a] * 3 + k] - V[own[b] * 3 + k])));
  const mean = all.reduce((s, x) => s + x, 0) / all.length;
  return all.map(x => x / mean);
}
const unlike = (A, B) => { const a = spans(A), b = spans(B); return Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length); };

test('the head that is fitted to a photo comes close to the one on it, and the face it makes stays out of its shape', async () => {
  const own = {head_000: 1.2, head_001: -1.5, head_002: 1, lower_face_region_000: 1.4, lower_face_region_002: -1.2, left_eye_region_001: 1};
  for (const [yaw, face] of [[.1, {}], [-.3, {lower_face_region_001: .8}]]) {
    const base = pick(shapeOf(model, PLAIN).V), truth = pick(shapeOf(model, {...PLAIN, google: own}).V), now = pick(shapeOf(model, {...PLAIN, google: {...own, ...face}}).V);
    const {head, photos: [photo]} = await fitHead(basis, base, [shown(now, camera(now, yaw, 1100, .8), 1000)]);
    const fitted = pick(shapeOf(model, {...PLAIN, google: head}).V), before = unlike(base, truth), after = unlike(fitted, truth);
    assert.ok(after < .7 * before, `${before.toFixed(4)} -> ${after.toFixed(4)}`);
    assert.ok(photo.error < 1.5, `${photo.error} pixels`);
    assert.ok(Math.abs(Math.acos(-photo.R[8]) - Math.abs(yaw)) < .08, `turned by ${Math.acos(-photo.R[8])}`);
  }
});

test('two photos tell more about a head than one', async () => {
  const own = {head_000: -1, head_003: 1.8, head_005: -1.6, lower_face_region_001: 1}, base = pick(shapeOf(model, PLAIN).V), truth = pick(shapeOf(model, {...PLAIN, google: own}).V);
  const seen = [0, .7].map(yaw => shown(truth, camera(truth, yaw, 900, .7), 900)), of = async list => unlike(pick(shapeOf(model, {...PLAIN, google: (await fitHead(basis, base, list)).head}).V), truth);
  const [one, both] = [await of(seen.slice(0, 1)), await of(seen)];
  assert.ok(both < one, `${one.toFixed(4)} -> ${both.toFixed(4)}`);
});

test('differences of skin survive as bytes, the small ones best', () => {
  for (let x = -3; x <= 3; x += .01) assert.ok(Math.abs(fromByte(Math.round(toByte(x))) - x) < .006 + .02 * Math.abs(x), x);
  assert.equal(toByte(9), 255);
});

const SIZE = 512, linear = hex => [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
/** A picture where everything has the colour of a skin, lit from one side, and all of it is taken for a face. */
function flat(hex, slope, kind = 'face') {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255), rgb = linear(hex), share = new Uint8Array(AREAS * AREAS * KINDS.length);
  for (let i = 0; i < SIZE * SIZE; i++) for (let k = 0; k < 3; k++) data[i * 4 + k] = 255 * toDisplay(rgb[k] * Math.exp(slope * (i % SIZE / SIZE - .5)));
  for (let i = 0; i < AREAS * AREAS; i++) share[i * KINDS.length + KINDS.indexOf(kind)] = 255;
  return {picture: {data, width: SIZE, height: SIZE}, areas: {box: [0, 0, SIZE, SIZE], share}};
}
const {uv, vmap, index} = model.a, {start, count} = model.meta.groups.find(g => g.name === 'skin'), geometry = {uv, vmap, index: index.slice(start, start + count)};
const V = shapeOf(model, PLAIN).V, photo = camera(pick(V), 0, 900, .7), marks = shown(pick(V), photo, SIZE);
const taking = (hex, slope, kind) => { const {picture, areas} = flat(hex, slope, kind); return bake(basis, {views: [{picture, looked: {...marks, areas, box: [90, 40, 422, 440]}, photo, V}], geometry, triangles: model.triangles, gender: 0, age: 30}); };

test('the light of a photo is taken out of the skin, and what is left is even', () => {
  for (const hex of ['#e6bfa2', '#a9744f', '#5a3826']) {
    const {sheet, size, tone, skin, beard} = taking(hex, .6), away = [];
    for (let i = 0; i < size * size; i++) if (sheet[i * 4 + 3] > 200) away.push(Math.abs(fromByte(sheet[i * 4 + 1])));
    assert.ok(away.length > size * size * .12, `${away.length} texels`);
    assert.ok(away.sort((a, b) => a - b)[away.length * .9 | 0] < .08, `${hex}: ${away[away.length * .9 | 0]}`);
    linear(hex).forEach((c, k) => assert.ok(Math.abs(Math.log(tone[k] / c)) < .35, `${hex} became ${skin}`));
    assert.equal(beard, null);
  }
});

test('a photo without skin says so', () => assert.deepEqual(taking('#a9744f', 0, 'clothes'), {trouble: 'skin'}));

/** Models that see one face in the middle of a picture. */
function seeing({sigma = 1, points = marks.points, sure = 3, kind = 'face'} = {}) {
  return async (name, input) => {
    if (name === 'faces') return {classificators: new Float32Array(896).fill(-9).fill(sure, 300, 301), regressors: Float32Array.from({length: 896 * 16}, (_, i) => (i % 16 === 2 || i % 16 === 3 ? 50 : 0))};
    if (name === 'areas') return {Identity: Float32Array.from({length: AREAS * AREAS * KINDS.length}, (_, i) => (i % KINDS.length === KINDS.indexOf(kind) ? 6 : 0))};
    assert.equal(input.length, 448 * 448 * 3);
    return {landmarks_pixel: Float32Array.from(points, v => v / SIZE * 448), landmarks_variances: new Float32Array(729).fill(sigma ** 2)};
  };
}

test('a photo is read, or says what is wrong with it', async () => {
  const {picture} = flat('#a9744f', 0), good = await look(seeing(), picture);
  assert.equal(good.trouble, undefined);
  assert.deepEqual([good.points.length, good.sigma.length, good.width, good.others], [729 * 2, 729, SIZE, 0]);
  assert.ok(areaAt(good.areas, 'face')(256, 256) > .95 && areaAt(good.areas, 'hair')(256, 256) < .05);
  assert.deepEqual(await look(seeing({sigma: 9}), picture), {trouble: 'none'});
  assert.deepEqual(await look(seeing({sigma: 9, sure: -9}), picture), {trouble: 'none'});
  assert.deepEqual(await look(seeing({kind: 'nothing'}), picture), {trouble: 'none'});
  assert.deepEqual(await look(seeing(), flat('#0d0906', 0).picture), {trouble: 'dark'});
  assert.deepEqual(await look(seeing({points: marks.points.map(v => 256 + (v - 256) * .08)}), picture), {trouble: 'small'});
});

test('a head is followed from one picture to the next, and says when it is gone', async () => {
  const {picture} = flat('#a9744f', 0), first = await follow(seeing(), picture), next = await follow(seeing(), picture, first.box);
  for (const found of [first, next]) {
    assert.deepEqual([found.points.length, found.sigma.length], [729 * 2, 729]);
    assert.ok(found.sure < 1.5 && found.tall > 150 && found.tall < SIZE, `${found.sure}, ${found.tall}`);
    found.points.forEach((v, i) => assert.ok(v > found.box[i & 1] && v < found.box[2 + (i & 1)], 'the box for the next look holds all of the head'));
  }
  assert.equal(await follow(seeing({sure: -9}), picture), null);
  assert.equal(await follow(seeing({sigma: 9}), picture, first.box), null);
});

test('which way a head is turned is told at a glance, and each view of a scan is found by it', () => {
  const base = pick(V), turned = (yaw, pitch = 0) => {
    // The camera of the tests turns about the upright axis; lifting the chin is a turn of the head about the one through the ears.
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)], m = middle(base), up = Float64Array.from(base, (v, i) => (i % 3 === 1 ? m[1] + (v - m[1]) * c + (base[i + 1] - m[2]) * s : i % 3 === 2 ? m[2] - (base[i - 1] - m[1]) * s + (v - m[2]) * c : v));
    return poseOf(basis, base, shown(up, camera(up, yaw, 2400, 1.6), 1000).points);
  };
  const [ahead, right, left] = [turned(0), turned(.5), turned(-.5)];
  assert.ok(Math.hypot(...ahead) < 3, `${ahead}`);
  assert.ok(Math.abs(Math.abs(right[0]) - 28.6) < 4 && Math.abs(right[0] + left[0]) < 4 && Math.sign(right[0]) !== Math.sign(left[0]), `${right} ${left}`);
  const [lifted, lowered] = [turned(0, .35), turned(0, -.35)];
  assert.ok(Math.abs(Math.abs(lifted[1]) - 20) < 4 && Math.sign(lifted[1]) !== Math.sign(lowered[1]) && Math.abs(lifted[0]) < 3, `${lifted} ${lowered}`);
  assert.deepEqual(VIEWS.map(v => viewAt([v.yaw, v.pitch])), VIEWS.map(v => v.id));
  assert.deepEqual([[4, -6], [30, 5], [-38, -4], [70, 0], [-58, 8], [3, 22]].map(viewAt), ['front', 'left', 'right', 'far-left', 'far-right', 'up']);
  assert.deepEqual([[16, 0], [48, 0], [0, 45], [30, 30], [95, 0]].map(viewAt), [null, null, null, null, null], 'between the views nothing is kept');
  assert.deepEqual([[18, 0], [48, 0], [-90, 0], [2, 40]].map(t => nearestView(t).id), ['left', 'far-left', 'far-right', 'up']);
});

test('closed eyes and an open mouth are noticed', () => {
  assert.deepEqual(gapsOf(marks.points), {shut: false, wide: false});
  const P = marks.points.slice(), put = (a, b, share) => { for (const k of [0, 1]) P[a * 2 + k] = P[b * 2 + k] + share * (k ? P[179 * 2] - P[550 * 2] : 0); };
  put(170, 179, -.02);
  assert.equal(gapsOf(P).shut, false, 'one eye winks');
  put(541, 550, -.02);
  put(320, 311, .4);
  put(233, 226, .4);
  assert.deepEqual(gapsOf(P), {shut: true, wide: true});
});

test('there is an outline of every hairstyle, and it finds the ones like it again', () => {
  assert.deepEqual(Object.keys(shapes).sort(), styles.map(s => s.id).sort());
  const {format, ...field} = json('photo/hair.json');
  for (const [name, v] of Object.entries(FIELD)) assert.equal(field[name], v, name);
  for (const s of styles) {
    assert.match(shapes[s.id], new RegExp(`^[0-9]{${FIELD.cols * FIELD.rows}}$`), s.id);
    const cover = Float32Array.from(shapes[s.id], c => c / 9), found = matchHair({cover, straight: null}, shapes, styles, .5);
    if (cover.reduce((a, b) => a + b, 0) < 6) continue;
    assert.ok(found.slice(0, 4).some(m => m.id === s.id), `${s.id} is taken for ${found[0].id}`);
    assert.equal(styles.find(h => h.id === found[0].id).length === 'long', s.length === 'long' || styles.find(h => h.id === found[0].id).length === 'long', s.id);
  }
  assert.deepEqual(matchHair({cover: new Float32Array(FIELD.cols * FIELD.rows), straight: null}, shapes, styles, 1), []);
});

test('curls are told from straight hair, and the hair of men from that of women', () => {
  const cover = Float32Array.from(shapes.afro, c => c / 9), texture = straight => styles.find(s => s.id === matchHair({cover, straight}, shapes, styles, .5)[0].id).texture;
  assert.ok(['coily', 'curly'].includes(texture(.25)));
  for (const gender of [0, 1]) for (const {id} of matchHair({cover, straight: .5}, shapes, styles, gender)) assert.notEqual(styles.find(s => s.id === id).gender, ['male', 'female'][gender]);
});

const hexOf = rgb => `#${rgb.map(c => Math.round(255 * toDisplay(c)).toString(16).padStart(2, '0')).join('')}`;
const SEEN = {lip: 0, chin: 0, jaw: 0, cheeks: 0, neck: 0, thick: [0, 0], colour: null, grey: 0};

test('a beard is grown for what a photo shows of one, and none for hair that hangs over a jaw', () => {
  const grown = (seen, {reach = 0, gender = 1, straight = null} = {}) => beardOf({...SEEN, ...seen}, reach, gender, hexOf, '#3a2a1c', straight);
  assert.equal(grown({}), null);
  assert.equal(grown({lip: .1, chin: .12, jaw: .1, thick: [.3, .3]}), null, 'a shadow is no beard');
  assert.equal(grown({jaw: .7, chin: .2, thick: [.1, .8]}, {gender: 0}), null, 'long hair in front of the jaw');
  const stubble = grown({lip: .5, chin: .8, jaw: .6, neck: .3, thick: [.25, .3]}), full = grown({lip: .9, chin: 1, jaw: .95, cheeks: .2, neck: .6, thick: [.8, 1], colour: linear('#6b4a2f')}, {straight: .6});
  assert.deepEqual([stubble.lip, stubble.chin, stubble.jaw, stubble.neck, stubble.color, stubble.grey], [.5, .8, .6, .3, '#3a2a1c', 0]);
  assert.ok(stubble.length < 3 && full.length > 6 && full.length < 12, `${stubble.length} and ${full.length} mm`);
  assert.notEqual(full.color, '#3a2a1c');
  assert.ok(full.curl > .5 && full.curl < 1 && grown({lip: .9, chin: 1, jaw: 1, thick: [.8, 1]}, {straight: .25}).curl > full.curl);
  // A beard that hangs below the chin is as long as it hangs.
  const long = grown({lip: .9, chin: 1, jaw: .95, thick: [.8, 1]}, {reach: .05});
  assert.ok(long.length > 40 && long.length <= 90 && long.lip_length <= 14, `${long.length} mm`);
  assert.equal(grown({lip: .9, thick: [.7, 0]}, {reach: .05}).length < 3, true, 'a moustache does not hang from the chin');
  for (const beard of [stubble, full, long]) assert.deepEqual(checkSpec({beard}, {wear: [], hair: [], anim: [], expressions: [], strandStyles: []}).beard, beard);
});

test('the beards to start from are told apart, and each has a mesh that looks like it', () => {
  for (const b of BEARDS) {
    assert.equal(nearestBeard({...BEARD, ...b}).id, b.id);
    for (const id of b.like) assert.ok(catalogues.hair.some(h => h.id === id && /beard|moustache/.test(h.kind)), id);
  }
  assert.equal(nearestBeard(BEARD), null);
  assert.ok(!grows(BEARD) && !grows(null) && grows({chin: .3}));
  assert.deepEqual([nearestBeard({lip: .9, chin: .05, lip_length: 8}).id, nearestBeard({lip: .8, chin: .9, jaw: .8, length: 1.5, lip_length: 1.5}).id, nearestBeard({lip: 1, chin: 1, jaw: 1, length: 70}).id], ['moustache', 'stubble', 'long']);
});

test('hair grows on the lip, the chin, the jaw, the cheeks and the neck, and nowhere else', () => {
  const most = (u, v) => { const parts = partsAt(u, v), top = Math.max(...parts); return top < .05 ? 'none' : ['lip', 'chin', 'jaw', 'cheeks', 'neck'][parts.indexOf(top)]; };
  assert.deepEqual([most(.5, .5), most(.5, .62), most(.3, .6), most(.33, .47), most(.5, .76), most(.5, .53), most(.5, .3), most(.5, .42), most(.05, .5)], ['lip', 'chin', 'jaw', 'cheeks', 'neck', 'none', 'none', 'none', 'none']);
  for (let v = .2; v < .9; v += .02) for (let u = .1; u < .5; u += .02) partsAt(u, v).forEach((p, k) => { assert.ok(p >= 0 && p <= 1); assert.ok(Math.abs(p - partsAt(1 - u, v)[k]) < 1e-9, 'both sides alike'); });
  // Somebody's own beard grows where their photo showed it; less of it thins it out, more of it fills in the rest.
  const {left, top, wide, high, cols, rows} = BEARD_FIELD, map = new Uint8Array(cols * rows), own = {map, lip: 0, chin: 1, jaw: .5, cheeks: 0, neck: 0};
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const u = left + (i + .5) / cols * wide, v = top + (j + .5) / rows * high; map[j * cols + i] = 255 * partsAt(u, v)[1] + 128 * (u < .5) * partsAt(u, v)[2]; }
  const at = (beard, u, v) => densityOf({...BEARD, ...beard}, own)(u, v), same = {chin: 1, jaw: .5};
  assert.ok(at(same, .5, .62) > .9 && at(same, .5, .5) < .05);
  assert.ok(at(same, .3, .6) > .4 && at(same, .7, .6) < .05, 'only the side that had it');
  assert.ok(at({chin: .5, jaw: .5}, .5, .62) < .6 && at({chin: 0, jaw: .5}, .5, .62) < .05);
  assert.ok(at({...same, lip: 1}, .5, .5) > .8 && at({chin: 1, jaw: 1}, .7, .6) > .9);
  assert.equal(densityOf({...BEARD, lip: 1})(.5, .5) > .8, true);
});

test('eyes get their names', () => {
  const eyes = hex => nameEyes(linear(hex), linear('#d8d2cc'));
  assert.deepEqual(['#3f2a1e', '#5b86b0', '#6f8556', '#8d8f88'].map(eyes), ['brown', 'blue', 'green', 'grey']);
  assert.equal(nameEyes(undefined, undefined), 'brown');
  // A lamp makes everything yellow, the white of the eyes too.
  const lamp = c => [c[0] * 1.25, c[1], c[2] * .75];
  assert.equal(nameEyes(lamp(linear('#4f7fb5')), lamp(linear('#d8d2cc'))), 'blue');
});

test('the words for a photo are understood as they were meant', () => {
  const got = more => ({hair: {ids: ['long'], colour: '#2b2218'}, beard: null, eyes: 'brown', covered: null, glasses: null, top: '#8a8b8e', ...more}), kinds = spec => spec.wear.map(w => catalogues.wear.find(i => i.id === w.id));
  const read = (more, gender = 0) => {
    const text = photoWords(got(more), {gender, age: 34}, catalogues.hair), {spec, notes, chips} = understand(text, catalogues, {seed: 5});
    assert.deepEqual(notes.filter(m => m.level === 'warn'), [], text);
    assert.equal(chips.filter(c => c.unknown).length, 0, text);
    assert.equal(spec.age, 34);
    assert.equal(Math.round(spec.gender), gender);
    return {text, spec, kinds: kinds(spec)};
  };
  for (const s of styles) for (const gender of [0, 1]) {
    if (s.gender === ['male', 'female'][gender]) continue;
    const {text, spec} = read({hair: {ids: [s.id], colour: '#2b2218'}}, gender);
    assert.ok(spec.hair.some(h => catalogues.hair.find(c => c.id === h.id)?.kind === 'hair') || spec.strands, `${text}: no hair`);
  }
  for (const b of BEARDS) { // a beard of single hairs is in the words as the usual one that is most like it
    const {text, spec} = read({beard: {...BEARD, ...b}}, 1), [id] = b.like;
    assert.ok(spec.hair.some(h => h.id === (id === 'circle-beard' ? 'goatee' : id)), `${b.id}: ${text}`); // that one has a moustache besides
  }
  assert.ok(read({glasses: {dark: false}}).kinds.some(k => /glasses/.test(k.id)));
  assert.ok(read({glasses: {dark: true}}).kinds.some(k => /sunglasses|shades/.test(k.id)));
  assert.match(read({covered: {scarf: true, colour: '#33754a'}}).text, /green hijab/);
  assert.match(read({covered: {scarf: true, colour: '#f0eeea'}}, 1).text, /white shemagh/);
  assert.ok(read({covered: {scarf: false, thing: true, colour: '#232c46'}}, 1).kinds.some(k => k.slot === 'head' || /cap|hat/.test(k.id)));
  read({hair: {ids: [], colour: null}}, 1);
  for (const eyes of ['brown', 'blue', 'green', 'grey', 'hazel', 'amber']) assert.equal(read({eyes}).spec.eyes.color, eyes);
  assert.deepEqual([hairName('#c9a873'), hairName('#101010'), clothName('#fafafa'), clothName('#c1272d')], ['blond', 'black', 'white', 'red']);
});

const reader = new PersonReader(catalogues, ['soft']);
const found = {google: {head_000: 1.25}, sheet: {blob: 'skin', tone: [.4, .25, .16], marks: [[.4, .5, .004, .6]], beard: null}, skin: '#c69a7b', eyes: 'green', hair: {ids: ['long', 'bob'], colour: '#2b2218'}, beard: null, covered: null, glasses: null, top: '#8a8b8e', turn: 0};
const about = {gender: 0, age: 34, heightCm: 168, weight: 0, muscle: .2};
const somebody = async (more = {}, who = about) => {
  const got = {...found, ...more}, text = photoWords(got, who, catalogues.hair);
  return {text, seed: 7, choices: {}, spec: await personOf(reader.read(text, 7, {}).spec, got, who, catalogues.hair)};
};

test('the person of a photo has what is on it, passes the checks, and travels in a link', async () => {
  const state = await somebody(), checked = reader.check(state.spec), kind = id => catalogues.hair.find(h => h.id === id).kind;
  assert.deepEqual(checked, JSON.parse(JSON.stringify(state.spec)));
  assert.ok(taken(checked) && isPhotoId(checked.skin.photo));
  assert.deepEqual([checked.google, checked.eyes.color, checked.heightCm, checked.features, checked.uneven], [{head_000: 1.25}, 'green', 168, 0, 0]);
  assert.deepEqual(checked.hair.filter(h => kind(h.id) === 'hair'), [{id: 'long', color: '#2b2218'}]);
  assert.equal(checked.hair.find(h => kind(h.id) === 'brows').color, '#2b2218');
  const packed = await packLink(state);
  assert.deepEqual(reader.check((await unpackLink(findCode(`p-${packed}`))).spec), checked);
  assert.equal(checked.beard, null);
  assert.deepEqual(await photoOf(checked), found.sheet);
  // A beard on the photo is grown hair by hair, where the photo had it, and there is no mesh of one besides.
  const beard = {lip: .9, chin: 1, jaw: .95, cheeks: .2, neck: .6, length: 17, lip_length: 6, curl: .35, grey: 0, color: '#2c1c0e'}, own = {map: new Uint8Array(BEARD_FIELD.cols * BEARD_FIELD.rows).fill(200), lip: .9, chin: 1, jaw: .95, cheeks: .2, neck: .6};
  const bearded = (await somebody({hair: {ids: [], colour: null}, beard, sheet: {...found.sheet, beard: own}}, {...about, gender: 1})).spec;
  assert.ok(!bearded.hair.some(h => /hair|beard|moustache/.test(kind(h.id))));
  assert.deepEqual([bearded.beard, reader.check(bearded).beard, (await photoOf(bearded)).beard], [beard, beard, own]);
  assert.equal(bearded.skin.scalp.amount, 0);
  assert.deepEqual(reader.check((await unpackLink(findCode(`p-${await packLink({text: 'man', seed: 7, choices: {}, spec: bearded})}`))).spec).beard, beard);
});

test('the contact sheet shows whoever is from a photo in six outfits, and others for the same words otherwise', async () => {
  const state = await somebody(), six = reader.six(state);
  assert.equal(six.length, 6);
  assert.deepEqual(six[0], {seed: 7});
  for (const {seed, spec} of six.slice(1)) {
    const {wear, ...same} = spec, {wear: _, ...own} = state.spec;
    assert.deepEqual(same, {...own, seed});
  }
  assert.ok(new Set(six.slice(1).map(p => JSON.stringify(p.spec.wear))).size > 2);
  assert.deepEqual(reader.six({text: 'woman', seed: 7, choices: {}, spec: reader.read('woman', 7, {}).spec}), sixFrom(7));
});

test('the skin of a photo stays on the device: elsewhere, and when it is switched off, there is none', async () => {
  const id = await keepSheet({blob: 'a', tone: [1, 1, 1]}), known = {wear: [], hair: [], anim: [], expressions: [], strandStyles: []};
  assert.ok(isPhotoId(id));
  assert.deepEqual(await sheetOf(id), {blob: 'a', tone: [1, 1, 1]});
  assert.equal(isPhotoId(await keepSheet({blob: 'b', tone: [1, 1, 1], marks: [], beard: null})), true);
  assert.deepEqual(await photoOf({skin: {photo: id}}), {blob: 'a', tone: [1, 1, 1]});
  assert.equal(await photoOf({skin: {photo: id, painted: true}}), null);
  assert.equal(await photoOf({skin: {photo: '0000000000z'}}), null);
  assert.equal(await photoOf({skin: {color: '#ffffff'}}), null);
  assert.deepEqual(checkSpec({skin: {color: '#d8a582', photo: id, painted: true}}, known).skin, {color: '#d8a582', photo: id, painted: true});
  for (const wild of ['../x', 'A', 7, {}, 'x'.repeat(40), '<img>']) assert.equal(checkSpec({skin: {photo: wild, painted: true}}, known).skin?.photo, undefined);
});

test('the tone of a skin is found again among the tones that skins can have', () => {
  for (const [m, t, b] of [[.05, .5, .03], [.2, .5, .05], [.5, .4, .03]]) {
    const colour = skinTone(m, t, b), again = readTone(colour);
    colour.forEach((c, k) => assert.ok(Math.abs(Math.log(skinTone(again.m, again.t, again.b)[k] / c)) < .06));
  }
});
