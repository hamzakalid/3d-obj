// Clothes that are made in the studio: cut from a design, tied to the body, painted, kept on the device, sent in links,
// worn, and moved as loose cloth (src/tailor, src/lib/clothes.js, src/engine/sway.js).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PersonReader} from '../../src/app/reader.js';
import {entryOf, forgetClothes, idOf, isOwnWear, keepClothes, ownClothes, sketchOf} from '../../src/lib/clothes.js';
import {parsePak} from '../../src/lib/pak.js';
import {HEMS, KINDS, LIMITS, START, flowOf, nameOf, regionsOf, tidy} from '../../src/tailor/design.js';
import {cutOut, makeGarment} from '../../src/tailor/make.js';
import {FAR, split, weld} from '../../src/tailor/mesh.js';

globalThis.self ??= globalThis; // three.js expects a browser
const {MeshPhysicalMaterial} = await import('three/webgpu');
const {BodyModel} = await import('../../src/engine/body.js');
const {Build} = await import('../../src/engine/build.js');
const {Rig} = await import('../../src/engine/rig.js');
const {hangs} = await import('../../src/engine/skirt.js');

const data = new URL('../../public/data/', import.meta.url), json = path => JSON.parse(readFileSync(new URL(path, data)));
const model = new BodyModel(await parsePak(new Uint8Array(readFileSync(new URL('body.pak', data))).buffer));
const SIZE = 256, made = new Map();
/** A garment of a design, with a small picture and no letters (there is no canvas here). Each is made once. */
const garment = (design, letters = () => null) => {
  const key = JSON.stringify(tidy(design)) + (letters('x', 4) ? ' lettered' : '');
  if (!made.has(key)) made.set(key, makeGarment(model, design, {id: idOf(design), size: SIZE, letters}));
  return made.get(key);
};
const box = ({arrays: {position: P}}) => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { low[i % 3] = Math.min(low[i % 3], P[i]); high[i % 3] = Math.max(high[i % 3], P[i]); }
  return {low, high};
};

test('a design is tidied: every measure within its limits and to the millimetre, anything unknown as usual', () => {
  const wild = tidy({kind: 'dress', hem: -4, sleeve: 99, ease: .01234567, neck: 'ruff', fabric: 'chainmail', print: 'skulls', pockets: 'scoop', colors: {cloth: 'red', trim: '#ABCDEF'}, words: 'x'.repeat(90), folds: 3.6, belt: 1});
  assert.equal(wild.kind, 'dress');
  assert.equal(wild.hem, HEMS.dress[0]);
  assert.equal(wild.sleeve, LIMITS.sleeve[1]);
  assert.equal(wild.ease, .012);
  assert.deepEqual([wild.neck, wild.fabric, wild.print, wild.pockets], [START.dress.neck, START.dress.fabric, 'none', 'none']);
  assert.equal(wild.colors.cloth, START.dress.colors.cloth);
  assert.equal(wild.colors.trim, '#abcdef');
  assert.ok(wild.words.length === 24 && Number.isInteger(wild.folds) && wild.belt === true);
  assert.equal(tidy({kind: 'cape'}).kind, 'top');
  assert.deepEqual(tidy(tidy(wild)), tidy(wild));
  for (const kind of Object.keys(KINDS)) assert.deepEqual(tidy(START[kind]), tidy({...START[kind]}), kind);
  assert.equal(flowOf(tidy({...START.dress, fabric: 'silk'})) > flowOf(tidy({...START.dress, fabric: 'denim'})), true);
  assert.equal(flowOf(tidy({...START.dress, fabric: 'denim', flow: .9})), .9);
});

test('the same design always has the same name in the wardrobe, and any other design another', () => {
  const a = idOf(START.top), b = idOf({...START.top, hem: START.top.hem + .01}), same = idOf({...START.top, hem: START.top.hem + .0001});
  assert.ok(isOwnWear(a) && isOwnWear(b) && a !== b);
  assert.equal(same, a, 'a tenth of a millimetre is no other design');
  assert.ok(!isOwnWear('tshirt') && !isOwnWear('own-') && !isOwnWear(null));
  const entry = entryOf({...START.skirt, name: 'Sunday skirt'});
  assert.deepEqual([entry.name, entry.slot, entry.own, entry.gender], ['Sunday skirt', 'bottom', true, 'any']);
  assert.deepEqual(entry.regions.map(r => r.name), regionsOf(START.skirt).map(r => r.name));
  assert.equal(entryOf(START.dress).name, nameOf(tidy(START.dress)));
  assert.ok(entryOf({...START.top, tucked: true}).layer < entryOf(START.top).layer, 'a tucked top lies under trousers');
  for (const kind of Object.keys(KINDS)) assert.match(decodeURIComponent(sketchOf(START[kind])), /^data:image\/svg\+xml,<svg .*<\/svg>$/);
});

test('every kind is cut into a garment that the engine can wear', () => {
  for (const kind of Object.keys(KINDS)) {
    const {meta, arrays: a} = garment(START[kind]), n = a.position.length / 3, patch = a.bindIndex.shape[1];
    assert.ok(n > 1500 && n < 20000, `${kind}: ${n} points`);
    assert.ok(a.position.every(Number.isFinite) && a.uv.every(v => v >= 0 && v <= 1), `${kind}: places and picture`);
    assert.ok(a.index.length % 3 === 0 && a.index.every(i => i < n), `${kind}: triangles`);
    assert.deepEqual([a.bindIndex.length, a.bindWeight.length, a.skinIndex.length, a.skinWeight.length, a.loose.length, a.room.length], [n * patch, n * patch, n * 4, n * 4, n, n], kind);
    assert.ok(a.bindIndex.every(i => i < model.count), `${kind}: tied to the skin`);
    assert.ok(a.skinIndex.every(i => i < model.meta.bones.length), `${kind}: bones`);
    for (let v = 0; v < n; v += 37) {
      let tie = 0, bone = 0;
      for (let k = 0; k < patch; k++) tie += a.bindWeight[v * patch + k];
      for (let k = 0; k < 4; k++) bone += a.skinWeight[v * 4 + k];
      assert.ok(Math.abs(tie - 65535) < 40 && Math.abs(bone - 65535) < 8, `${kind}: weights of point ${v} add up (${tie}, ${bone})`);
    }
    assert.ok(a.room.every(mm => mm <= 120), `${kind}: room`);
    assert.equal(a.cover.length, Math.ceil(model.count / 8), `${kind}: what it hides of the skin`);
    assert.deepEqual([a.image0.length, a.image1.length], [SIZE * SIZE * 4, SIZE * SIZE], `${kind}: pictures`);
    assert.deepEqual(meta.images.map(i => i.mime), ['raw', 'raw', 'raw']);
    assert.deepEqual([meta.id, meta.layer, meta.groups.length, meta.groups[0].count], [idOf(START[kind]), KINDS[kind].layer, 1, a.index.length], kind);
    assert.ok(meta.groups[0].repeat > 10 && meta.sheet.metres > .6 && meta.sheet.pieces.length >= 2, `${kind}: laid out on ${meta.sheet.metres} m in ${meta.sheet.pieces}`);
    assert.deepEqual(meta.made, tidy(START[kind]));
    assert.equal(hangs({meta, arrays: a}), kind === 'dress' || kind === 'skirt', `${kind}: hangs`);
  }
});

test('the same design gives the same cloth, point for point', () => {
  const a = garment(START.skirt), b = makeGarment(model, {...START.skirt}, {id: idOf(START.skirt), size: SIZE, letters: () => null});
  assert.deepEqual(a.arrays.position, b.arrays.position);
  assert.deepEqual(a.arrays.index, b.arrays.index);
  assert.deepEqual(a.arrays.image0, b.arrays.image0);
  assert.deepEqual(a.meta, b.meta);
  // Another colour, print or name is painted on the cut that is there, and leaves it as it was.
  const cut = cutOut(model, START.skirt), dotted = {...START.skirt, print: 'dots', name: 'Dots', colors: {...START.skirt.colors, cloth: '#802020'}};
  assert.equal(cutOut(model, dotted), cut, 'one cut for both');
  assert.notEqual(cutOut(model, {...START.skirt, hem: START.skirt.hem + .05}), cut, 'another length is another cut');
  const other = makeGarment(model, dotted, {id: idOf(dotted), size: SIZE, letters: () => null});
  other.arrays.position.fill(0);
  other.arrays.cover.fill(255);
  assert.deepEqual(other.arrays.index, a.arrays.index);
  assert.notDeepEqual(other.arrays.image0, a.arrays.image0);
  const again = makeGarment(model, START.skirt, {id: idOf(START.skirt), size: SIZE, letters: () => null});
  assert.deepEqual(again.arrays.position, a.arrays.position);
  assert.deepEqual(again.arrays.cover, a.arrays.cover);
  assert.deepEqual(again.arrays.image0, a.arrays.image0);
});

test('measures change the cut: hem, sleeves, flare and ease', () => {
  const floor = box(garment({...START.dress, hem: .1})).low[1], knee = box(garment({...START.dress, hem: .5})).low[1];
  assert.ok(Math.abs(floor - .1) < .03 && Math.abs(knee - .5) < .03, `hems at ${floor} and ${knee}`);
  const none = box(garment({...START.top, sleeve: 0})).high[0], long = box(garment({...START.top, sleeve: .52})).high[0];
  assert.ok(long - none > .3, `long sleeves reach ${long - none} m further`);
  const straight = box(garment({...START.skirt, flare: 0, folds: 0})), wide = box(garment({...START.skirt, flare: .4, folds: 0}));
  assert.ok(wide.high[0] - straight.high[0] > .08, 'a flared skirt is wider at the hem');
  const tight = box(garment({...START.trousers, ease: .004})), loose = box(garment({...START.trousers, ease: .04}));
  assert.ok(loose.high[2] - tight.high[2] > .015, 'roomy trousers stand off the legs');
  const crop = garment({...START.top, hem: .96}).arrays, tee = garment(START.top).arrays;
  assert.ok(crop.position.length < tee.position.length, 'a cropped top is less cloth');
});

test('cloth is free where it hangs loose and held where it is sewn or lies on the body', () => {
  const {arrays: {position: P, loose, room}, meta} = garment({...START.dress, hem: .2, flare: .3});
  const at = (from, to) => { let sum = 0, n = 0; for (let v = 0; v < loose.length; v++) if (P[v * 3 + 1] >= from && P[v * 3 + 1] < to) { sum += loose[v] / 255; n++; } return sum / n; };
  assert.ok(at(.2, .3) > .7, `the hem swings (${at(.2, .3)})`);
  assert.ok(at(1.25, 1.6) < .05, `the shoulders hold (${at(1.25, 1.6)})`);
  assert.ok(at(.2, .3) >= at(.6, .7) && at(.6, .7) > at(1.1, 1.2) && at(1.1, 1.2) > at(1.3, 1.4), 'more freely the further down');
  assert.ok(meta.sway.reach > .02 && meta.sway.reach <= .12 && Math.abs(meta.sway.stiff + meta.sway.flow - 1) < 1e-9);
  const tight = garment({...START.top, ease: .004, sleeve: .1}), tightly = tight.arrays.loose.reduce((s, v) => s + v, 0) / tight.arrays.loose.length / 255;
  const roomy = garment({...START.top, ease: .04, sleeve: .5, cuff: .08}), roomily = roomy.arrays.loose.reduce((s, v) => s + v, 0) / roomy.arrays.loose.length / 255;
  assert.ok(roomily > tightly + .05, `a roomy top with wide sleeves moves more than a tight one (${roomily} against ${tightly})`);
  assert.ok(room.some(mm => mm > 60), 'there is air under a flared skirt');
  const air = garment(START.top).arrays.room, mean = air.reduce((s, v) => s + v, 0) / air.length;
  assert.ok(mean > 4 && mean < 30, `and a little under a top (${mean} mm)`);
  assert.ok(garment({...START.dress, fabric: 'silk'}).meta.sway.reach > garment({...START.dress, fabric: 'denim'}).meta.sway.reach);
});

test('details are painted on the cloth: prints, edges, pockets, buttons, words, each in its colour', () => {
  const plain = garment({...START.top, seams: false}), differs = (other, least = 60) => {
    let count = 0;
    for (let i = 0; i < plain.arrays.image0.length; i += 4) if (Math.abs(plain.arrays.image0[i] - other.arrays.image0[i]) + Math.abs(plain.arrays.image0[i + 1] - other.arrays.image0[i + 1]) + Math.abs(plain.arrays.image0[i + 2] - other.arrays.image0[i + 2]) > 24) count++;
    return count >= least ? count : 0;
  };
  const share = ({arrays: {image1}}, channel) => { let n = 0; for (let i = 0; i < image1.length; i += 4) if (image1[i + channel] > 127) n++; return n / (image1.length / 4); };
  assert.ok(share(plain, 0) > .2 && share(plain, 2) === 0, 'plain cloth has no print');
  for (const print of ['stripes', 'bars', 'checks', 'dots', 'flowers', 'stars']) {
    const printed = garment({...START.top, seams: false, print, colors: {...START.top.colors, print: '#ff2020'}});
    assert.ok(differs(printed, 800), print);
    assert.ok(share(printed, 2) > .02, `${print} can be dyed by itself`);
  }
  const edged = garment({...START.top, seams: false, neckEdge: .02, sleeveEdge: .02, hemEdge: .03, colors: {...START.top.colors, trim: '#10e010'}});
  assert.ok(differs(edged, 400) && share(edged, 1) > .02 && share(plain, 1) < share(edged, 1), 'edges');
  for (const [what, design] of Object.entries({seams: {seams: true}, pocket: {seams: false, pockets: 'chest'}, buttons: {seams: false, buttons: 5}, stripe: {seams: false, stripe: .02}}))
    assert.ok(differs(garment({...START.top, ...design, colors: {...START.top.colors, trim: '#10e010'}})), what);
  const letters = (words, height) => ({width: height * 4, height, ink: new Uint8Array(height * 4 * height).fill(255)});
  assert.ok(differs(garment({...START.top, seams: false, words: 'HELLO', colors: {...START.top.colors, print: '#ff2020'}}, letters), 20), 'words');
  assert.notDeepEqual(garment({...START.top, seams: false, fabric: 'denim'}).arrays.image0, plain.arrays.image0, 'another fabric looks different');
  assert.notDeepEqual(garment({...START.top, fabric: 'knit'}).arrays.image2, garment({...START.top, fabric: 'silk'}).arrays.image2, 'and feels different');
  const jeans = garment({...START.trousers, pockets: 'both'}), bare = garment({...START.trousers, pockets: 'none', seams: false});
  let seen = 0;
  for (let i = 0; i < jeans.arrays.image0.length; i += 4) if (Math.abs(jeans.arrays.image0[i] - bare.arrays.image0[i]) > 24) seen++;
  assert.ok(seen > 100, 'jeans have pockets and stitches');
});

test('a mesh is cut along a line, and its halves meet there', () => {
  const mesh = {P: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0), F: Uint32Array.of(0, 1, 2, 1, 3, 2), values: {side: Float32Array.of(-1, 1, -1, 1), far: Float32Array.of(FAR, 0, FAR, 0)}};
  const cut = split(mesh, mesh.values.side), points = cut.P.length / 3, sign = i => Math.sign(Math.round(cut.values.side[i] * 1e6));
  assert.ok(points > 4 && cut.F.length > 6);
  const on = [...Array(points).keys()].filter(i => sign(i) === 0);
  assert.ok(on.length >= 2 && on.every(i => Math.abs(cut.P[i * 3] - .5) < 1e-6), 'the new points lie on the line');
  for (let t = 0; t < cut.F.length; t += 3) { const s = [sign(cut.F[t]), sign(cut.F[t + 1]), sign(cut.F[t + 2])]; assert.ok(!(s.includes(1) && s.includes(-1)), 'no triangle lies across it'); }
  assert.ok(cut.values.far.every(v => v === 0 || v === FAR), 'what does not apply stays so');
  assert.equal(split(mesh, [1, 1, 1, 1]), mesh, 'nothing to cut');
  const doubled = weld({P: Float32Array.of(...mesh.P, 1, 0, 0), F: Uint32Array.of(0, 1, 2, 4, 3, 2), values: {side: Float32Array.of(-1, 1, -1, 1, .5)}});
  assert.equal(doubled.P.length / 3, 4);
  assert.equal(Math.min(...[...doubled.values.side].filter(v => v > 0)), .5, 'the least of each value stays');
});

test('made clothes are kept on the device, also where the browser keeps nothing', async () => {
  const dress = await keepClothes({...START.dress, name: 'Garden dress'}, 'data:image/webp;base64,AAAA'), top = await keepClothes(START.top);
  assert.ok(isOwnWear(dress.id) && dress.id !== top.id);
  const kept = await ownClothes();
  assert.deepEqual(kept.map(i => i.id), [dress.id, top.id]);
  assert.deepEqual([kept[0].name, kept[0].picture, kept[0].own, kept[0].design.kind], ['Garden dress', 'data:image/webp;base64,AAAA', true, 'dress']);
  assert.equal((await keepClothes({...START.dress, name: 'Garden dress'})).id, dress.id, 'keeping it twice keeps it once');
  assert.equal((await ownClothes()).length, 2);
  await forgetClothes(dress.id);
  assert.deepEqual((await ownClothes()).map(i => i.id), [top.id]);
  await forgetClothes(top.id);
});

test('a link carries the designs of what somebody wears, and whoever opens it has the same clothes', async () => {
  const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, json(`${kind}/index.json`)]));
  const design = tidy({...START.dress, print: 'flowers', belt: true, name: 'Garden dress'}), id = idOf(design);
  const sender = new PersonReader(catalogues, ['studio'], [], [entryOf(design)]), state = sender.fresh('a woman', 5);
  state.spec.wear = [{id, design, colors: {cloth: '#204060'}}];
  const packed = await sender.pack(state);
  assert.ok(packed.length < 1200, `the link stays short (${packed.length})`);
  const receiver = new PersonReader(catalogues, ['studio']), {spec} = await receiver.unpack(packed), worn = spec.wear.find(w => w.id === id);
  assert.ok(worn, 'they wear it');
  assert.deepEqual(worn.design, design);
  assert.equal(worn.colors.cloth, '#204060');
  assert.ok(receiver.clothes.some(i => i.id === id && i.own && i.name === 'Garden dress'), 'and it is in their wardrobe');
  assert.ok(!catalogues.wear.some(i => i.own), 'the catalogue itself is left alone');
  // What is not a design is not worn, and a design is put right before anything is cut from it.
  const odd = receiver.check({...spec, wear: [{id: 'own-zzzzzzzzzzzzzz'}, {id: 'x', design: {kind: 'dress', hem: -9, fabric: 'lead'}}]});
  assert.ok(!odd.wear.some(w => w.id === 'own-zzzzzzzzzzzzzz'));
  const put = odd.wear.find(w => w.design);
  assert.deepEqual(put.design, tidy({kind: 'dress', hem: -9, fabric: 'lead'}));
  assert.equal(put.id, idOf(put.design));
  receiver.unpick(id);
  assert.ok(!receiver.clothes.some(i => i.id === id));
});

/** Somebody who wears made clothes: {it, sway, rig}. */
async function wearing(design, spec = {seed: 2, gender: 0}) {
  const it = new Build(model, spec, new Rig(model), {current: null}), pak = garment(design);
  await it.dress({wear: [{id: pak.meta.id, materials: [new MeshPhysicalMaterial()], pak}], hair: [], skin: {material: null, mouth: null, tongue: null}, eyes: {material: null}});
  it.group.updateMatrixWorld(true);
  return {it, pak, rig: it.rig, sway: it.sways[0]};
}

test('loose cloth lags behind when they move, stays within reach, comes to rest and can be laid still', async () => {
  const {it, pak, rig, sway} = await wearing({...START.dress, hem: .2, flare: .3, fabric: 'silk'});
  assert.equal(it.sways.length, 1);
  assert.ok(sway.count > 500 && sway.free.some(f => f > .8) && sway.free.some(f => f === 0), 'some of it moves, some holds it');
  const {position} = sway.mesh.geometry.attributes, rest = position.array.slice(), {reach} = pak.meta.sway;
  const off = () => { let most = 0, sum = 0; for (let i = 0; i < rest.length; i += 3) { const d = Math.hypot(position.array[i] - rest[i], position.array[i + 1] - rest[i + 1], position.array[i + 2] - rest[i + 2]); most = Math.max(most, d); sum += d; } return {most, mean: sum / (rest.length / 3)}; };
  const step = (dx = 0) => { rig.root.position.x += dx; it.group.updateMatrixWorld(true); sway.update(1 / 60); };
  for (let i = 0; i < 30; i++) step();
  const hanging = off();
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(hanging.most <= reach + 1e-4, `hanging, it sags within reach (${hanging.most} of ${reach})`);
  for (let i = 0; i < 12; i++) step(.02); // a quick step to the side: 1.2 m/s
  const moving = off();
  assert.ok(moving.mean > hanging.mean + .002, `the cloth is behind (${moving.mean} against ${hanging.mean})`);
  assert.ok(moving.most <= reach + 1e-4 && position.array.every(Number.isFinite), `and no further than it may be (${moving.most})`);
  // Only loose cloth has moved: what is sewn to the shoulders is where the bones carry it.
  for (let v = 0; v < pak.arrays.loose.length; v++) if (pak.arrays.loose[pak.weld[v]] === 0 && !sway.own.includes(v)) assert.equal(position.array[v * 3], rest[v * 3]);
  for (let i = 0; i < 240; i++) step();
  const settled = off();
  assert.ok(Math.abs(settled.mean - hanging.mean) < .002, `it comes to rest again (${settled.mean} against ${hanging.mean})`);
  let speed = 0;
  const before = position.array.slice();
  step();
  for (let i = 0; i < before.length; i++) speed = Math.max(speed, Math.abs(position.array[i] - before[i]));
  assert.ok(speed < .0015, `and is quiet there (${speed} m a frame)`);
  rig.root.position.x += 5; // somewhere else at once: nothing is flung
  it.group.updateMatrixWorld(true);
  sway.update(1 / 60);
  assert.ok(off().most <= reach + 1e-4);
  sway.still();
  assert.deepEqual(position.array, rest, 'laid still, it is as it was cut');
});

test('stiff cloth moves less than flowing cloth, and a tight top hardly at all', async () => {
  const swing = async design => {
    const {it, rig, sway} = await wearing(design), {position} = sway.mesh.geometry.attributes, rest = position.array.slice();
    for (let i = 0; i < 20; i++) { it.group.updateMatrixWorld(true); sway.update(1 / 60); }
    const hung = position.array.slice();
    for (let i = 0; i < 10; i++) { rig.root.position.x += .02; it.group.updateMatrixWorld(true); sway.update(1 / 60); }
    let sum = 0;
    for (let i = 0; i < rest.length; i++) sum += Math.abs(position.array[i] - hung[i]);
    return sum / (rest.length / 3);
  };
  const silk = await swing({...START.skirt, fabric: 'silk', flare: .3}), denim = await swing({...START.skirt, fabric: 'denim', flare: .3}), tee = await swing({...START.top, ease: .004, sleeve: .1});
  assert.ok(silk > denim * 1.3, `silk ${silk}, denim ${denim}`);
  assert.ok(tee < silk / 4, `a tight top ${tee}`);
});

test('made clothes take on another body, and their cloth is measured anew', async () => {
  const {it, sway} = await wearing({...START.dress, hem: .3}), before = sway.lengths.slice(), was = sway.mesh.geometry.attributes.position.array.slice();
  for (let i = 0; i < 5; i++) { it.rig.root.position.x += .02; it.group.updateMatrixWorld(true); sway.update(1 / 60); }
  it.reshape({seed: 2, gender: 0, weight: 1, height: .8});
  const now = sway.mesh.geometry.attributes.position.array;
  assert.ok(now.every(Number.isFinite));
  let moved = 0, longer = 0;
  for (let i = 0; i < now.length; i++) moved = Math.max(moved, Math.abs(now[i] - was[i]));
  for (let e = 0; e < before.length; e++) longer += sway.lengths[e] - before[e];
  assert.ok(moved > .01, `the dress follows the new body (${moved})`);
  assert.ok(Math.abs(longer) > 1e-3, 'and its cloth was measured again');
  assert.deepEqual(sway.rest.position, now, 'at rest on the new body');
});
