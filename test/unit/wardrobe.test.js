import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {dressed, putOn, takeOff} from '../../src/app/wardrobe.js';

const item = (id, slot, gender = 'any', keywords = []) => ({id, slot, gender, name: id, keywords, style: ['casual']});
const all = [
  item('vest', 'under', 'any', ['undershirt']), item('boxers', 'under', 'any', ['boxer shorts']), item('tshirt', 'top'), item('blouse', 'top', 'female'),
  item('jeans', 'bottom'), item('skirt', 'bottom', 'female'), item('gown', 'dress', 'female'), item('suit', 'suit'), item('coat', 'outer'), item('robot', 'full'), item('boots', 'shoes'), item('cap', 'head'),
  {...item('hoodie', 'top'), hood: true}, {...item('hijab', 'scarf'), hood: true}
];
const ids = wear => wear.map(w => w.id).sort().join(' ');
const wear = text => text.split(' ').filter(Boolean).map(id => ({id}));

test('nobody goes without clothes', () => {
  assert.equal(ids(dressed([], all, 0)), 'boxers vest');
  assert.equal(ids(dressed([], all, 1)), 'boxers');
  assert.equal(ids(dressed(wear('jeans'), all, 0)), 'jeans vest');
  assert.equal(ids(dressed(wear('gown'), all, 0)), 'gown');
  assert.equal(ids(takeOff(wear('gown boots'), 'gown', all, 0)), 'boots boxers vest');
});

test('clothes that cannot be worn together replace each other', () => {
  assert.equal(ids(putOn(wear('tshirt jeans boots'), all.find(i => i.id === 'gown'), all, 0)), 'boots gown');
  assert.equal(ids(putOn(wear('tshirt jeans boots cap'), all.find(i => i.id === 'robot'), all, 0)), 'cap robot');
  assert.equal(ids(putOn(wear('tshirt jeans'), all.find(i => i.id === 'coat'), all, 0)), 'coat jeans tshirt');
  assert.equal(ids(putOn(wear('suit boots'), all.find(i => i.id === 'jeans'), all, 1)), 'boots jeans tshirt');
});

test('the vest that covers a bare chest goes when something real is put on', () => {
  const on = (text, id, gender = 0) => ids(putOn(wear(text), all.find(i => i.id === id), all, gender));
  assert.equal(on('vest jeans', 'blouse'), 'blouse jeans');
  assert.equal(on('vest boxers', 'gown'), 'gown');
  assert.equal(on('vest boxers', 'jeans'), 'jeans vest');
  assert.equal(on('vest tshirt jeans', 'blouse'), 'blouse jeans vest', 'worn under a shirt on purpose');
  assert.equal(on('vest jeans', 'tshirt', 1), 'jeans tshirt vest', 'men need none, so it was chosen');
  assert.equal(on('vest jeans', 'coat'), 'coat jeans vest');
});

test('no hat goes over a hood that is up or over a headscarf', () => {
  const on = (text, id) => ids(putOn(wear(text), all.find(i => i.id === id), all, 0));
  assert.equal(on('hoodie jeans', 'cap'), 'cap jeans tshirt');
  assert.equal(on('cap jeans tshirt', 'hoodie'), 'hoodie jeans');
  assert.equal(on('hijab gown', 'cap'), 'cap gown');
  assert.equal(on('hoodie jeans', 'hijab'), 'hijab jeans tshirt');
});

test('the catalogue: skirts and dresses hang over boots, and what covers the head says so', () => {
  const catalogue = JSON.parse(readFileSync(new URL('../../public/data/wear/index.json', import.meta.url)));
  const named = words => catalogue.filter(i => words.test(i.name));
  for (const i of [...catalogue.filter(i => i.slot === 'dress'), ...named(/\bskirt\b(?! suit)/i).filter(i => i.slot === 'bottom')]) assert.ok(i.layer > 3, i.id);
  for (const i of named(/hood up|hijab|khimar|ghutra|'s hood/i)) assert.ok(i.hood, i.id);
  assert.ok(!catalogue.some(i => i.hood && i.slot === 'outer'), 'a hood that hangs down leaves room for a hat');
  assert.equal(new Set(catalogue.map(i => i.id)).size, catalogue.length);
});
