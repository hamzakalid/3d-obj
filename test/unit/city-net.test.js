import assert from 'node:assert/strict';
import test from 'node:test';
import {WebSocket} from 'ws';
import {serve} from '../../server/city.mjs';
import {Clock, hourAt} from '../../src/city/core/clock.js';
import {room, socket, windows} from '../../src/city/net/lines.js';
import {Party} from '../../src/city/net/party.js';
import {checkState, plainText, SAY, Track, VERSION} from '../../src/city/net/wire.js';

const good = {v: VERSION, n: 'Layla', c: 'abc-0', p: [1, 0, 2], h: 1, m: 'walk-relaxed', s: 1.4, t: 100};
const wait = ms => new Promise(next => setTimeout(next, ms));
const until = async (ok, ms = 3000) => { for (const end = Date.now() + ms; !ok();) { if (Date.now() > end) throw new Error('waited in vain'); await wait(10); } };

test('a state gets through as it was sent, and only what has a rule', () => {
  assert.deepEqual(checkState(good), good);
  const full = {...good, g: {i: 'wave', t: 99}, y: {x: 'Hello!', t: 99}, a: {k: 'car', i: 'c12', l: 'saloon', f: '#aa3322', r: .2, b: 1}, w: {i: 'c3', l: 'van', f: '#ffffff', p: [1, 0, 3], h: 0}};
  assert.deepEqual(checkState(full), full);
  assert.deepEqual(checkState({...good, evil: 1, __proto__: {x: 1}}), good);
});

test('nonsense and tricks are left out', () => {
  for (const raw of [null, 1, 'x', [], {}, {...good, v: 9}, {...good, p: [1, 2]}, {...good, p: [NaN, 0, 0]}, {...good, p: ['1', 0, 0]}, {...good, t: 'now'}, {...good, h: Infinity}]) assert.equal(checkState(raw), null);
  assert.equal(checkState({...good, n: {toString: () => 'x'}}).n, 'Somebody');
  assert.equal(checkState({...good, c: '<img src=x>'}).c, null);
  assert.equal(checkState({...good, m: '../../x'}).m, 'idle');
  assert.deepEqual(checkState({...good, p: [1e9, -1e9, 5]}).p, [900, -50, 5]);
  assert.equal(checkState({...good, a: {k: 'ride', o: 'a b'}}).a, undefined);
  assert.equal(checkState({...good, a: {k: 'car', i: 'c1', l: 'x', f: 'red'}}).a.f, '#8a8f94');
});

test('names and words are one plain line', () => {
  assert.equal(plainText('  a\n\tb\u202Ec\u0000  ', 20), 'a b c');
  assert.equal(plainText('مرحبا بالجميع', 50), 'مرحبا بالجميع');
  assert.equal(plainText('👩‍🚀 up', 20), '👩‍🚀 up');
  assert.equal([...plainText('x'.repeat(999), SAY)].length, SAY);
  assert.ok(plainText(`a${'\u0301'.repeat(60)}`, 20).length < 6);
});

test('a track shows a steady way between what arrived', () => {
  const track = new Track(.2);
  for (let i = 0; i <= 10; i++) track.push({...good, p: [i * .15, 0, 0], h: i % 2 ? 3.1 : -3.1, t: 100 + i * .1}, 500 + i * .1 + (i % 3) * .02);
  let last = -1;
  for (let now = 500.35; now < 501.1; now += .016) { const {p} = track.at(now); assert.ok(p[0] >= last - 1e-3 && p[0] - last < .2 || last === -1, `${last} -> ${p[0]}`); last = p[0]; }
  assert.ok(Math.abs(Math.abs(track.at(500.65).h) - 3.1) < .1, 'turns the short way');
  const still = track.at(520);
  assert.ok(still.s === 0 && Math.abs(still.p[0] - 1.5) < .6);
  track.push({...good, p: [300, 0, 0], t: 120}, 520);
  assert.equal(track.at(520.3).p[0], 300, 'a far jump is not flown');
});

test('everybody has the same hour, and nights are short', () => {
  assert.equal(new Clock(() => 5e12).hour, new Clock(() => 5e12).hour);
  let light = 0;
  for (let t = 0; t < 2400; t += 10) { const h = hourAt(t); assert.ok(h >= 0 && h < 24); light += h >= 5.5 && h < 19.5; }
  assert.equal(light, 164);
});

test('players meet on a server, see each other move and leave', async () => {
  const server = await serve({port: 0, host: '127.0.0.1'}), url = `ws://127.0.0.1:${server.port}/city`, seen = [[], []];
  const lines = await Promise.all(seen.map((_, i) => socket(url, {onPeers: list => { seen[i] = list; }, onDown() {}, Socket: WebSocket})));
  assert.deepEqual(lines.map(l => l.kind), ['socket', 'socket']);
  lines[0].send(good);
  await until(() => seen[1].length === 1);
  assert.deepEqual(seen[1][0].state, good);
  assert.equal(seen[0].length, 0, 'nobody hears themselves');
  lines[0].send({...good, p: [5, 0, 5], t: 101});
  await until(() => seen[1][0].state.p[0] === 5);
  lines[1].send('nonsense');
  lines[1].send({...good, n: 'Omar'});
  await until(() => seen[0].length === 1);
  const late = [];
  const third = await socket(url, {onPeers: list => { late.push(list); }, onDown() {}, Socket: WebSocket});
  await until(() => late.at(-1)?.length === 2);
  lines[0].close();
  await until(() => late.at(-1).length === 1);
  lines[1].close();
  third.close();
  assert.equal((await fetch(`http://127.0.0.1:${server.port}/../package.json`)).status, 404);
  assert.equal((await fetch(`http://127.0.0.1:${server.port}/%2e%2e%2fpackage.json`)).status, 404);
  await server.close();
});

test('no server: the game goes on alone', async () => {
  assert.equal(await socket('ws://127.0.0.1:9/city', {onPeers() {}, onDown() {}, Socket: WebSocket}), null);
  const party = new Party({clock: new Clock(), claude: undefined});
  const real = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = undefined;
  try { assert.equal(await party.open(), 'alone'); } finally { globalThis.BroadcastChannel = real; }
  party.send(good);
  party.close();
});

test('windows of one browser see each other', async () => {
  const seen = [[], []], both = seen.map((_, i) => windows({onPeers: list => { seen[i] = list; }, name: 'test-windows', every: 50}));
  both[0].send(good);
  await until(() => seen[1].length === 1);
  both[1].send({...good, n: 'Omar'});
  await until(() => seen[0].length === 1);
  both[0].close();
  await until(() => seen[1].length === 0);
  both[1].close();
});

/** The room of claude.ai as its description has it: presence merged by field, frozen peers, the first news after a moment. */
function fakeRoom() {
  const pages = [];
  return () => {
    const page = {presence: {}, fns: []}, id = `peer${pages.length}`;
    const list = () => pages.map((p, i) => ({peer: `peer${i}`, by: null, isMe: p === page, sameTab: p === page, kind: 'viewer', guest: false, presence: p.presence, updatedAt: 0}));
    const all = () => pages.forEach(p => p.tell());
    page.tell = () => queueMicrotask(() => page.fns.forEach(fn => fn({peers: list(), joined: [], left: [], updated: []})));
    pages.push(page);
    return {id, use: async name => (name !== 'room' ? null : {
      peers: list, onPeers: fn => { page.fns.push(fn); page.tell(); return () => { page.fns = []; }; },
      presence: async patch => { const next = {...page.presence, ...patch}; for (const k in next) if (next[k] === null) delete next[k]; page.presence = Object.freeze(next); all(); }
    })};
  };
}

test('in a room of claude.ai two parties meet, talk, change their looks and part', async () => {
  const open = fakeRoom(), news = [], clock = new Clock();
  const [a, b] = [0, 1].map(() => new Party({clock, claude: open()}));
  for (const name of ['join', 'look', 'say', 'leave']) b.on(name, d => news.push([name, d.text ?? d.name]));
  assert.deepEqual(await Promise.all([a.open(), b.open()]), ['room', 'room']);
  const me = {n: 'Layla', c: 'abc', p: [0, 0, 0], h: 0, m: 'idle', s: 0};
  a.send(me);
  await until(() => b.others.size === 1);
  await wait(130);
  a.send({...me, y: {x: 'Hello', t: clock.time}});
  await until(() => news.some(n => n[0] === 'say'));
  await wait(130);
  a.send({...me, c: 'xyz', a: {k: 'seat', i: 'bench-1'}});
  await until(() => news.some(n => n[0] === 'look'));
  await wait(130);
  a.send({...me, c: 'xyz'});
  await until(() => [...b.others.values()][0].state.a === undefined);
  a.close();
  await until(() => b.others.size === 0);
  assert.deepEqual(news, [['join', 'Layla'], ['say', 'Hello'], ['look', 'Layla'], ['leave', 'Layla']]);
  b.close();
});

test('what does not change is hardly sent', async () => {
  const sent = [], party = new Party({clock: new Clock()});
  party.line = {send: s => sent.push(s), close() {}};
  for (let i = 0; i < 40; i++) { party.send({...good, p: [i < 20 ? i : 20, 0, 0]}); await wait(10); }
  assert.ok(sent.length >= 2 && sent.length <= 4, `${sent.length} messages`);
});

test('room() takes back what is gone', async () => {
  const patches = [], claude = {use: async () => ({peers: () => [], onPeers: () => () => {}, presence: async p => { patches.push(p); }})};
  const line = await room(claude, {onPeers() {}, onDown() {}});
  await line.send({a: 1, b: 2});
  await line.send({a: 1});
  assert.deepEqual(patches[1], {a: 1, b: null});
});
