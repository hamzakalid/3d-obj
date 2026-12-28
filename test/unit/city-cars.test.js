import assert from 'node:assert/strict';
import test from 'node:test';
import {checkState, VERSION} from '../../src/city/net/wire.js';
import {parkedAs} from '../../src/city/traffic/kinds.js';
import {Shared} from '../../src/city/traffic/shared.js';

const state = (more, t = 100) => ({v: VERSION, n: 'Layla', c: null, p: [1, 0, 2], h: 1, m: 'drive', s: 3, t, ...more}), drives = (i, t, now = 100) => ({name: '', state: state({a: {k: 'car', i, l: 'suv', f: '#ffffff', r: 0, b: 0, t}}, now)});
const parks = (i, t, p = [9, 0, 9], more = {}) => ({name: '', state: state({w: {i, l: 'suv', f: '#ffffff', p, h: 1, t}, ...more})}), page = () => new Shared(id => /^p\d+$/.test(id));

test('a car that somebody drives cannot be taken, and is free again where they left it', () => {
  const s = page();
  s.hear(new Map([['a', drives('p1', 90)]]), 100);
  assert.equal(s.drivers.get('p1').id, 'a'); assert.equal(s.free('p1'), false); assert.equal(s.free('p2'), true);
  s.hear(new Map([['a', parks('p1', 110)]]), 110);
  assert.equal(s.free('p1'), true); assert.deepEqual(s.left.get('p1').p, [9, 0, 9]);
});

test('two at once: the first one keeps it, on both sides', () => {
  const mine = page(), theirs = page();
  mine.take('p1', 100.2, 'Omar'); theirs.take('p1', 100.1, 'Layla');
  assert.equal(mine.hear(new Map([['b', {...drives('p1', 100.1), name: 'Layla'}]]), 101).lost, true);
  assert.equal(theirs.hear(new Map([['a', {...drives('p1', 100.2), name: 'Omar'}]]), 101).lost, false);
  assert.equal(theirs.drivers.has('p1'), false);
});

test('at the very same moment the names decide, and never both or neither', () => {
  const one = page(), two = page(); one.take('p1', 50, 'Omar'); two.take('p1', 50, 'Layla');
  const lost = [one.hear(new Map([['b', {...drives('p1', 50), name: 'Layla'}]]), 51).lost, two.hear(new Map([['a', {...drives('p1', 50), name: 'Omar'}]]), 51).lost];
  assert.equal(lost.filter(Boolean).length, 1);
});

test('nobody takes a car away by saying that they had it long ago', () => {
  const s = page(), walks = {name: 'Omar', state: state({})};
  s.hear(new Map([['a', walks]]), 100); s.take('p1', 150, 'Me');
  assert.equal(s.hear(new Map([['a', {...drives('p1', 1), name: 'Omar'}]]), 170).lost, false);
  assert.equal(s.drivers.has('p1'), false);
  const late = page(); late.take('p1', 150, 'Me');
  assert.equal(late.hear(new Map([['a', {...drives('p1', 1), name: 'Omar'}]]), 170).lost, false, 'nor by turning up and saying it');
  s.hear(new Map([['a', parks('p2', 9e9)]]), 171); s.hear(new Map([['a', parks('p2', 9e9)], ['b', parks('p2', 200, [1, 0, 1])]]), 200);
  assert.deepEqual(s.left.get('p2').p, [1, 0, 1], 'a time that is still to come does not count for ever');
});

test('a third player sees one driver in it', () => {
  const s = page(), both = [['a', drives('p1', 20.4)], ['b', drives('p1', 20.1)]];
  s.hear(new Map(both), 30); assert.equal(s.drivers.get('p1').id, 'b');
  s.hear(new Map(both.reverse()), 30); assert.equal(s.drivers.get('p1').id, 'b');
});

test('the newest word about a parked car counts, and driving it wins over all of them', () => {
  const s = page();
  s.hear(new Map([['a', parks('p1', 100, [1, 0, 1])], ['b', parks('p1', 120, [2, 0, 2])]]), 130);
  assert.deepEqual(s.left.get('p1').p, [2, 0, 2]);
  s.hear(new Map([['a', drives('p1', 140)], ['b', parks('p1', 120, [2, 0, 2])]]), 141);
  assert.equal(s.left.has('p1'), false); assert.equal(s.free('p1'), false);
});

test('a car of somebody who has gone stays a while and then goes home', () => {
  const s = page(); s.hear(new Map([['a', parks('p4', 100)]]), 100);
  assert.deepEqual(s.hear(new Map(), 150).gone, []); assert.ok(s.left.has('p4'));
  assert.deepEqual(s.hear(new Map(), 300).gone, ['p4']); assert.equal(s.left.has('p4'), false);
});

test('whoever vanishes while driving leaves the car where it was', () => {
  const s = page(); s.hear(new Map([['a', drives('p5', 90)]]), 100); s.hear(new Map(), 101);
  assert.equal(s.free('p5'), true); assert.equal(s.left.get('p5').p, null, 'to be filled in with the last place');
});

test('my own car stays where I left it until somebody else takes it', () => {
  const s = page(); s.take('p1', 10, 'Me'); s.leave('p1', {p: [5, 0, 5], h: 0, t: 40});
  s.hear(new Map([['a', parks('p1', 5, [8, 0, 8])]]), 41); assert.deepEqual(s.left.get('p1').p, [5, 0, 5], 'an older word does not move it');
  s.hear(new Map([['a', drives('p1', 50)]]), 51); assert.equal(s.left.has('p1'), false);
});

test('cars that are not in the plan are nobody\'s business', () => {
  const s = page(); s.hear(new Map([['a', drives('t3', 1)], ['b', parks('__proto__', 1)], ['c', {name: '', state: null}]]), 2);
  assert.equal(s.drivers.size, 0); assert.equal(s.left.size, 0);
});

test('riders are found with their driver, whoever that is', () => {
  const s = page(), ride = (o, q) => ({name: '', state: state({a: {k: 'ride', o, q}})});
  s.hear(new Map([['a', drives('p1', 1)], ['b', ride('a', 2)], ['c', ride('someone-else', 1)]]), 2);
  assert.deepEqual(s.riders.get('b'), {of: 'a', seat: 2}); assert.deepEqual(s.riders.get('c'), {of: 'me', seat: 1});
});

test('our own id decides, where the line knows it: nobody sits in our car by naming somebody who is not there', () => {
  const s = page(), ride = o => ({name: '', state: state({a: {k: 'ride', o, q: 1}})}); s.take('p1', 100, 'k');
  s.hear(new Map([['a', ride('k')], ['b', ride('nobody')], ['c', {...drives('p1', 100), name: 'Zoe'}]]), 101, 'k');
  assert.equal(s.riders.get('a').of, 'me'); assert.equal(s.riders.get('b').of, 'nobody'); assert.equal(s.mine.id, 'p1');
  const two = ['k', 'c'].map((me, i) => { const p = page(); p.take('p1', 100, me); return p.hear(new Map([[['c', 'k'][i], {...drives('p1', 100), name: 'Same name'}]]), 101, me).lost; });
  assert.equal(two.filter(Boolean).length, 1, 'also with the same name');
});

test('what is sent while driving gets through the check of the messages', () => {
  assert.equal(checkState(state({a: {k: 'car', i: 'p12', l: 'suv', f: '#e9e9e6', r: -.4, b: 1, t: 12}})).a.i, 'p12');
  assert.equal(checkState(state({w: {i: 'p12', l: 'suv', f: '#e9e9e6', p: [1, 0, 2], h: 1, t: 12}})).w.i, 'p12');
});

test('everybody sees the same cars at the kerb', () => { for (let seed = 1; seed < 50; seed++) { const a = parkedAs({seed}); assert.deepEqual(a, parkedAs({seed})); assert.match(a.color, /^#[0-9a-f]{6}$/); } });
