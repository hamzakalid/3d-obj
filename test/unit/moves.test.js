// Movements that somebody brings: kept on the device, listed beside the catalogue's, and never asked for by words.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PersonReader} from '../../src/app/reader.js';
import {thumbs} from '../../src/app/thumbs.js';
import {BodyModel} from '../../src/engine/body.js';
import {Library} from '../../src/engine/library.js';
import {forgetMove, forgetMoves, isOwnMove, keepMove, moveOf, ownMoves} from '../../src/lib/moves.js';
import {parsePak} from '../../src/lib/pak.js';
import {nameOf, sketchOf} from '../../src/motion/import.js';
import {bodyOf, poseOf} from '../../src/motion/retarget.js';

const data = new URL('../../public/data/', import.meta.url), json = path => JSON.parse(readFileSync(new URL(path, data)));
const pak = path => parsePak(new Uint8Array(readFileSync(new URL(path, data))).buffer);
const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, json(`${kind}/index.json`)]));
const wave = await pak('anim/wave-friendly.pak');
const brought = name => ({about: {name, category: 'own', keywords: [], loop: true, seconds: 4.9, gender: 'any', ground: 'stand', picture: 'data:image/svg+xml,x'}, meta: {...wave.meta}, arrays: wave.arrays});

test('a movement that somebody brought is kept under an id of its own, also where the browser keeps nothing', async () => {
  const a = await keepMove(brought('Samba')), b = await keepMove(brought('Shuffle'));
  assert.ok(isOwnMove(a.about.id) && a.about.id !== b.about.id && a.meta.id === a.about.id);
  assert.ok(!isOwnMove('wave-friendly') && !isOwnMove('own-') && !isOwnMove(null));
  assert.equal((await moveOf(a.about.id)).about.name, 'Samba');
  assert.equal(await moveOf('own-000000000'), null);
  assert.deepEqual((await ownMoves()).map(m => m.name), ['Samba', 'Shuffle']);
  await forgetMove(a.about.id);
  assert.deepEqual((await ownMoves()).map(m => m.name), ['Shuffle']);
  await forgetMoves();
  assert.deepEqual(await ownMoves(), []);
});

test('the library plays it like any other, until it is taken off the device', async () => {
  const library = new Library('/'), model = new BodyModel(await pak('body.pak')), {about} = await keepMove(brought('Samba'));
  library.once('body model', async () => model);
  library.once('anim/index.json', async () => catalogues.anim);
  const clip = await library.clip(about.id);
  assert.deepEqual([clip.about.name, clip.meta.frames, clip.duration > 4], ['Samba', wave.meta.frames, true]);
  await forgetMove(about.id);
  library.forget(about.id);
  await assert.rejects(library.clip(about.id), /not on this device/);
});

test('it is listed and may be chosen, but no words ask for it, and elsewhere the person stands', () => {
  const plain = new PersonReader(catalogues, ['studio']), reader = new PersonReader(catalogues, ['studio'], [{...brought('Dancing').about, id: 'own-0abcdefgh11', keywords: ['dancing']}]);
  assert.equal(reader.moves.length, catalogues.anim.length + 1);
  for (const words of ['a woman dancing', 'an old man waving', 'a nurse']) assert.deepEqual(reader.read(words, 7, {}).spec, plain.read(words, 7, {}).spec, words);
  const {spec} = reader.read('a nurse', 7, {});
  assert.equal(reader.check({...spec, animation: 'own-0abcdefgh11'}).animation, 'own-0abcdefgh11');
  assert.equal(plain.check({...spec, animation: 'own-0abcdefgh11'}).animation, catalogues.anim[0].id);
  reader.bring({...brought('Shuffle').about, id: 'own-0abcdefgh22'});
  assert.equal(reader.check({...spec, animation: 'own-0abcdefgh22'}).animation, 'own-0abcdefgh22');
  const {moves} = reader;
  reader.drop('own-0abcdefgh22');
  assert.equal(reader.moves, moves, 'whoever holds the list sees it change');
  assert.equal(reader.check({...spec, animation: 'own-0abcdefgh22'}).animation, catalogues.anim[0].id);
  assert.equal(reader.moves.length, catalogues.anim.length + 1);
});

test('it gets a name from its file and a small picture of its own', async () => {
  assert.deepEqual(['Samba_Dancing (1).fbx', 'C:\\moves\\HipHopDancing.FBX', 'walking@in-place.glb', '.fbx', 'x'.repeat(80) + '.glb'].map(nameOf),
    ['Samba dancing', 'Hip hop dancing', 'Walking in place', 'My movement', 'X' + 'x'.repeat(39)]);
  const body = bodyOf(new BodyModel(await pak('body.pak'))), url = sketchOf(poseOf(body, {meta: {...wave.meta}, arrays: wave.arrays}), body.names);
  const svg = decodeURIComponent(url.replace('data:image/svg+xml,', ''));
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 160 200"/);
  assert.ok(!/NaN|undefined/.test(svg) && !/["()]/.test(url), 'it can stand in a style as it is');
  const ys = [...svg.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map(m => Number(m[1]));
  assert.ok(Math.min(...ys) > 0 && Math.max(...ys) > 180 && Math.max(...ys) <= 200, `from ${Math.min(...ys)} down to ${Math.max(...ys)}`);
  const thumb = await thumbs({base: '/data/', json: async () => ({anim: {wave: ['gesture-0', 3, 'x']}})});
  assert.equal(thumb('anim', 'own-0abcdefgh11'), null);
  thumb.add('anim', 'own-0abcdefgh11', url);
  assert.match(thumb('anim', 'own-0abcdefgh11'), /^background-image: url\("data:image\/svg\+xml,%3Csvg/);
  assert.match(thumb('anim', 'wave'), /thumbs\/anim-gesture-0\.webp/);
});
