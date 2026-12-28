import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePak} from '../../src/lib/pak.js';
import {BodyModel} from '../../src/engine/body.js';
import {blemishes} from '../../src/engine/blemishes.js';
import {blinkFor, bodyControls, closeLips, faceWeights, lidGaps, mouthPokes, seatMouth, strongFeatures} from '../../src/engine/figure.js';

const data = path => new URL(`../../public/data/${path}`, import.meta.url);
const model = new BodyModel(await parsePak(new Uint8Array(readFileSync(data('body.pak'))).buffer));
const {sites} = JSON.parse(readFileSync(data('skin/index.json')));

const somebody = (seed, features, uneven) => ({seed, features, uneven, gender: seed % 2, age: 20 + seed * 2, ancestry: {[model.meta.ancestries[(seed >> 1) % 4]]: 1}});
function parted(spec) {
  const {shapes, expression} = strongFeatures(spec);
  return model.shape({controls: bodyControls(model, spec), face: faceWeights(model, spec), strong: shapes, expression}).V;
}
const shaped = spec => closeLips(model, parted(spec));
const LOOKS = [[1, .3], [1.7, .9], [2.2, 1], [.55, 0]];
const people = LOOKS.flatMap(look => Array.from({length: 8}, (_, i) => somebody(i + 1, ...look)));

test('a blink closes every eye completely', () => {
  for (const spec of people) {
    const V = shaped(spec), open = lidGaps(model, V).flat(), scale = blinkFor(model, V);
    assert.ok(Math.max(...open) > .004, 'eyes are open before');
    assert.ok(scale < 1.6, `blink ${scale}`);
    const shut = lidGaps(model, model.addExpression(V, {blink: scale})).flat();
    assert.ok(Math.max(...shut) < 1e-5, `seed ${spec.seed}, features ${spec.features}: ${Math.max(...shut) * 1000} mm open`);
  }
});

test('strong features come with the dials, differ by seed and leave an ordinary face its open eyes and a woman her softer bones', () => {
  const ordinary = gender => strongFeatures({seed: 5, features: 1, uneven: .3, gender});
  assert.deepEqual([Object.keys(ordinary(1).shapes), ordinary(1).expression], [['eyes_open'], {}]);
  assert.ok(ordinary(0).shapes.jaw_wide < 0 && ordinary(0).shapes.brow_heavy < 0 && Object.values(ordinary(0).shapes).every(w => Math.abs(w) < 1.3));
  const strength = (seed, f, u) => Object.values(strongFeatures({seed, features: f, uneven: u}).shapes).reduce((sum, w) => sum + Math.abs(w), 0);
  for (let seed = 1; seed < 30; seed++) {
    assert.ok(strength(seed, 1.7, .9) > 5, 'ugly is obvious');
    assert.ok(strength(seed, 1.35, .6) < strength(seed, 1.7, .9) * .75 && strength(seed, 1.95, 1) > strength(seed, 1.7, .9) * 1.1, 'a bit, plain, very');
  }
  const faces = new Set(Array.from({length: 30}, (_, seed) => Object.entries(strongFeatures({seed, features: 1.7}).shapes).filter(([, w]) => Math.abs(w) > .5).map(([n]) => n).join()));
  assert.ok(faces.size > 20, `${faces.size} different faces in 30`);
  for (const name of Object.keys(strongFeatures({seed: 1, features: 2, uneven: 1}).shapes)) assert.ok(model.strong.has(name), name);
});

/** The cosine that all but one in a hundred keep between the normals of the face's triangles before and after. */
function worstTurn(before, after) {
  const {start, count} = model.meta.groups[0], T = model.triangles, P = model.a.position;
  const normal = (V, i) => {
    const [a, b, c] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3], [ux, uy, uz, vx, vy, vz] = [0, 1, 2].map(k => V[b + k] - V[a + k]).concat([0, 1, 2].map(k => V[c + k] - V[a + k]));
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
    return n.map(x => x / l);
  };
  const turns = [];
  for (let i = start; i < start + count; i += 3) {
    const [x, y, z] = [0, 1, 2].map(k => P[T[i] * 3 + k]);
    if (y < 1.48 || y > 1.66 || z < .1 || Math.abs(x) > .06) continue;
    const a = normal(before, i), b = normal(after, i);
    turns.push(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  }
  return turns.sort((a, b) => a - b)[Math.floor(turns.length * .01)];
}

test('strong features do not fold lips, lids or nostrils', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const ugly = somebody(seed, 1.95, 1), plain = {...ugly, features: 1, uneven: .3};
    assert.ok(worstTurn(shaped(plain), shaped(ugly)) > .2, `seed ${seed}: ${worstTurn(shaped(plain), shaped(ugly))}`);
  }
});

test('lips meet on every face, all along the mouth', () => {
  const [upper, lower] = model.meta.lips, P = model.a.position, y = (V, v) => V[v * 3 + 1] - P[v * 3 + 1];
  const widest = V => Math.max(...[-15, -8, 0, 8, 15].map(x => {
    const here = upper.flatMap((v, i) => Math.abs(P[v * 3] * 1000 - x) < 5 ? [y(V, v) - y(V, lower[i])] : []);
    return here.reduce((sum, gap) => sum + gap, 0) / here.length * 1000;
  }));
  assert.ok(Math.max(...people.map(spec => widest(parted(spec)))) > 1, 'some are parted by their own shape');
  for (const spec of people) assert.ok(widest(shaped(spec)) < .3, `seed ${spec.seed}, features ${spec.features}: ${widest(shaped(spec))} mm`);
});

test('eyes are open: the upper lid stays off the pupil, on nobody it shows all of the iris', () => {
  for (const spec of people.slice(0, 8)) for (const open of lidGaps(model, shaped(spec)).map(gaps => Math.max(...gaps) * 1000)) {
    assert.ok(open > 7.5 && open < 13, `seed ${spec.seed}: ${open} mm`);
  }
});

test('the rows of teeth touch, the upper one a little over the lower one, and the tongue lies between them', () => {
  const {triangles: T, a: {position: P}, meta: {groups: [, , mouth, tongue]}} = model;
  const points = ({start, count}) => [...new Set(T.subarray(start, start + count))], y = v => P[v * 3 + 1] * 1000;
  const open = model.addExpression(new Float32Array(P), {open_wide: 1}), falls = v => P[v * 3 + 1] - open[v * 3 + 1] > .002;
  const front = points(mouth).filter(v => Math.abs(P[v * 3]) < .014 && P[v * 3 + 2] > .115);
  const edge = Math.min(...front.filter(v => !falls(v)).map(y)), under = Math.max(...front.filter(falls).map(y));
  assert.ok(under - edge > .5 && under - edge < 4, `${under - edge} mm`);
  assert.ok(Math.max(...points(tongue).filter(v => P[v * 3 + 2] > .115).map(y)) < under + 1.5, 'the tip of the tongue');
});

test("a woman's head is narrower than a man's", () => {
  const width = gender => {
    const spec = {seed: 4, gender, age: 30, features: 1, uneven: .3, ancestry: {white: 1}}, V = shaped(spec), {start, count} = model.meta.groups[0], P = model.a.position;
    return Math.max(...[...new Set(model.triangles.subarray(start, start + count))].flatMap(v => Math.abs(P[v * 3 + 1] - 1.665) < .01 ? [V[v * 3]] : [])) * 2000;
  };
  assert.ok(width(0) < width(1) - 2 && width(0) > 130, `${width(0)} and ${width(1)} mm`);
});

test('the belly of a woman of usual weight stays behind her bust; a very heavy one has a belly', () => {
  const {start, count} = model.meta.groups[0], P = model.a.position, skin = [...new Set(model.triangles.subarray(start, start + count))];
  const beyond = weight => {
    const {V} = model.shape({controls: bodyControls(model, {seed: 3, gender: 0, age: 28, weight, muscle: .2, heightCm: 165})});
    const front = (low, high) => Math.max(...skin.flatMap(v => Math.abs(P[v * 3]) < .12 && P[v * 3 + 1] > low && P[v * 3 + 1] < high ? [V[v * 3 + 2]] : [])) * 1000;
    return front(.9, 1.08) - front(1.18, 1.3);
  };
  for (const weight of [-1.4, -1, -.7, -.4]) assert.ok(beyond(weight) < -15, `weight ${weight}: ${beyond(weight)} mm`);
  assert.ok(beyond(1.5) > 5, `${beyond(1.5)} mm`);
});

test('teeth and gums stay inside a closed mouth', () => {
  for (const spec of people) {
    const poke = mouthPokes(model, seatMouth(model, shaped(spec)));
    assert.ok(poke < -.0008, `seed ${spec.seed}, features ${spec.features}: ${poke * 1000} mm`);
  }
});

test('teeth stay behind the skin of a mouth that opens, smiles or is drawn aside', () => {
  for (const spec of people.slice(0, 12)) for (const mood of ['open_wide', 'happy', 'mouth_right', 'mouth_left', 'pucker']) {
    const V = model.addExpression(seatMouth(model, shaped(spec)), {[mood]: 1}), before = mouthPokes(model, V), poke = mouthPokes(model, seatMouth(model, V));
    assert.ok(before < .009, `${mood}, seed ${spec.seed}: ${before * 1000} mm, so the inside of the mouth was taken for its skin`);
    assert.ok(poke < -.0008, `${mood}, seed ${spec.seed}: ${poke * 1000} mm`);
  }
});

test('an even face is the same on both sides', () => {
  const V = shaped({...somebody(3, .55, 0)}), lift = model.meta.lids.map(({upper}) => upper.reduce((sum, v) => sum + V[v * 3 + 1], 0) / upper.length);
  assert.ok(Math.abs(lift[0] - lift[1]) < .0004);
});

test('brows and lids follow the mood', () => {
  const at = {inner: [], outer: []}, P = model.a.position;
  for (let v = 0; v < model.count; v++) {
    const x = Math.abs(P[v * 3]), y = P[v * 3 + 1], z = P[v * 3 + 2];
    if (y > 1.617 && y < 1.628 && z > .09) (x > .01 && x < .018 ? at.inner : x > .048 && x < .058 ? at.outer : []).push(v);
  }
  const lift = mood => {
    const D = model.addExpression(new Float32Array(model.count * 3), {[mood]: 1}), mean = list => list.reduce((sum, v) => sum + D[v * 3 + 1], 0) / list.length * 1000;
    return [mean(at.inner), mean(at.outer)];
  };
  const [angry, sad, surprise, gentle] = ['angry', 'sad', 'surprise', 'gentle'].map(lift);
  assert.ok(angry[0] < -3 && angry[0] < angry[1] - 2, `angry ${angry}`);
  assert.ok(sad[0] > 3 && sad[0] > sad[1] + 3, `sad ${sad}`);
  assert.ok(surprise[0] > 4 && surprise[1] > 3, `surprise ${surprise}`);
  assert.ok(gentle.every(y => y > -.3 && y < 2), `gentle ${gentle}`);
});

test('blemishes: none at 0, more with the amount, the same for the same seed', () => {
  assert.deepEqual(blemishes(sites, 4, 0), []);
  assert.deepEqual(blemishes(sites, 4, .7), blemishes(sites, 4, .7));
  const count = (seed, a, kind) => blemishes(sites, seed, a).filter(b => !kind || b.kind === kind).length;
  for (let seed = 1; seed < 20; seed++) {
    assert.ok(count(seed, .15) < count(seed, .7) && count(seed, .7) <= count(seed, 1));
    assert.equal(count(seed, .15, 'wart'), 0);
    assert.ok(blemishes(sites, seed, 1).every(({u, v, r}) => u > 0 && u < 1 && v > 0 && v < 1 && r > 0 && r < .03));
  }
  assert.notDeepEqual(blemishes(sites, 4, .7), blemishes(sites, 5, .7));
});
