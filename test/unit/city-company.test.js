// Passers-by who say hello: seldom, only when they come towards the player, nobody twice, in both languages and as the hour asks for.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Company} from '../../src/city/play/company.js';

function street(hour = 9) {
  const people = {me: {}, passers: {people: []}}, clock = {time: 0, hour}, city = {people, clock, camera: {position: {x: 0, y: 1.6, z: -3}}, party: null, on() {}}, play = {city, state: 'walk', doing: null, walker: {pace: 1.4}, at: {x: 0, y: 0, z: 0}, heading: 0, body: null}, company = new Company(play);
  let n = 0; const comes = (more = {}) => { const p = {id: ++n, x: .8, y: 0, z: 4, heading: Math.PI, doing: 'walk', over: null, look: null, stop: null, edge: {}, crossing: null, ...more, shown: {x: .8, y: 0, z: 4, here: 1, hidden: false, ...more.shown}}; people.passers.people.push(p); return p; };
  return {company, people, clock, play, comes, go: s => { for (let t = 0; t < s; t += .1) { clock.time += .1; company.greet(.1); } }};
}

test('somebody who comes towards the player says good morning, once, and looks', () => {
  const f = street(), p = f.comes(); f.go(9.5);
  assert.equal(f.company.words.length, 1); assert.match(f.company.words[0].words.en, /morning/i); assert.ok(p.look.keen);
  const [one] = f.company.labels('ar'); assert.match(one.text, /[\u0600-\u06ff]/); assert.equal(one.name, null); assert.ok(one.at[1] > 1.8 && one.seen);
  f.go(5); assert.equal(f.company.labels('en').length, 0); p.look = null; f.go(120); assert.equal(f.company.words.length, 0);
});

test('by the hour, and never in chorus', () => {
  for (const [hour, word] of [[1, /evening/], [15, /Hello|Nice|Hi/], [21, /evening|Hello/]]) { const f = street(hour); f.comes(); f.go(10); assert.match(f.company.words[0].words.en, word); }
  const f = street(); for (let i = 0; i < 30; i++) f.comes(); let said = 0; const {speak} = f.company; f.company.speak = (...a) => { said++; speak.apply(f.company, a); }; f.go(100); assert.ok(said >= 3 && said <= 8, `${said}`);
});

test('nobody greets from behind, on the street, on the phone, or somebody who runs, sits or dances', () => {
  for (const more of [{heading: 0}, {z: -4}, {z: 12}, {crossing: 3}, {edge: {crossing: 1}}, {over: 'phone'}, {doing: 'sit'}, {stop: {}}, {y: 5}, {shown: {here: .4}}]) { const f = street(); f.comes(more); f.go(30); assert.equal(f.company.greeted.size, 0, JSON.stringify(more)); }
  for (const change of [{state: 'sit'}, {doing: {i: 'dance'}}, {walker: {pace: 4.3}}]) { const f = street(); f.comes(); Object.assign(f.play, change); f.go(30); assert.equal(f.company.greeted.size, 0); }
});
