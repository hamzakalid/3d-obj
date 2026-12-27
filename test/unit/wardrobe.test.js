import assert from 'node:assert/strict';
import test from 'node:test';
import {dressed, putOn, takeOff} from '../../src/app/wardrobe.js';

const item = (id, slot, gender = 'any', keywords = []) => ({id, slot, gender, name: id, keywords, style: ['casual']});
const all = [
  item('vest', 'under', 'any', ['undershirt']), item('boxers', 'under', 'any', ['boxer shorts']), item('tshirt', 'top'), item('blouse', 'top', 'female'),
  item('jeans', 'bottom'), item('skirt', 'bottom', 'female'), item('gown', 'dress', 'female'), item('suit', 'suit'), item('coat', 'outer'), item('robot', 'full'), item('boots', 'shoes'), item('cap', 'head')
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
