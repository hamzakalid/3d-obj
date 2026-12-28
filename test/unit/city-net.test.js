import assert from 'node:assert/strict';
import test from 'node:test';
import {WebSocket} from 'ws';
import {mkdtemp, mkdir, rm, symlink, writeFile} from 'node:fs/promises';
import {request as ask} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../../server/city.mjs';
import {Clock, hourAt} from '../../src/city/core/clock.js';
import {address, room, socket, windows} from '../../src/city/net/lines.js';
import {outdone} from '../../src/city/play/modes/sit.js';
import {entrance} from '../../src/city/net/meet.js';
import {MOST, Party} from '../../src/city/net/party.js';
import {checkState, glance, plainName, plainText, SAY, Track, VERSION} from '../../src/city/net/wire.js';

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
  assert.equal([...plainText('xy'.repeat(999), SAY)].length, SAY);
  assert.equal(plainText(`N${'o'.repeat(130)}!`, SAY).length, 22, 'a scream is cut short');
  assert.equal([...plainText('\ufdfd'.repeat(140), SAY)].length, 1, 'signs as long as a line come one at a time');
  assert.equal(plainText('می\u200cخواهم x\u200dy \ud800z', 50), 'می\u200cخواهم xy z');
  assert.ok(plainText(`a${'\u0301'.repeat(60)}`, 20).length < 6);
});

test('names can be read, and those that look alike are known', () => {
  for (const nobody of ['\u200d\u200c', '\u3164', '\u2800', '\ufe0f', '...', ' (2)', 7, null]) assert.equal(plainName(nobody), '', JSON.stringify(nobody));
  assert.equal(plainName('Ｌｉｎａ'), 'Lina');
  assert.equal(plainName('Lina (2)'), 'Lina', 'numbers behind names are ours');
  assert.equal(plainName('👍'), '👍');
  for (const twin of ['LINA', 'L\u0456n\u0430', '1ina', 'L i n a', 'Lína', 'Li\u200cna', '𝐋𝐢𝐧𝐚']) assert.equal(glance(plainName(twin)), glance('Lina'), twin);
  assert.equal(glance('أحمد'), glance('احمد'));
  assert.notEqual(glance('Lina'), glance('Linda'));
});

test('a track waits longer when messages come seldom, and follows a clock that was set right', () => {
  const track = new Track();
  for (let i = 0; i < 40; i++) track.push({...good, p: [i * .3, 0, 0], t: 100 + i * .25}, 500 + i * .25);
  assert.ok(track.late > .28 && track.late < .4, `${track.late}`);
  track.push({...good, p: [1, 0, 0], t: 50}, 511);
  assert.equal(track.at(511.5).p[0], 1);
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
  assert.ok(light > 160 && light < 180, `${light} of 240`);
});

const local = {port: 0, host: '127.0.0.1'}, cityOf = server => `ws://127.0.0.1:${server.port}/city`;
const plug = (url, more = {}) => { const seen = {list: [], open: null}; return {seen, line: socket(url, {onPeers: list => { seen.list = list; }, onOpen: open => { seen.open = open; }, Socket: WebSocket, first: 40, ...more})}; };

test('players meet on a server, see each other move and leave', async () => {
  const server = await serve(local), [a, b] = [0, 1].map(() => plug(cityOf(server)));
  a.line.send(good); // before the line is open: it goes out as soon as it is
  await until(() => b.seen.list.length === 1);
  assert.deepEqual(b.seen.list[0].state, good);
  assert.equal(a.seen.list.length, 0, 'nobody hears themselves');
  a.line.send({...good, p: [5, 0, 5], t: 101});
  await until(() => b.seen.list[0].state.p[0] === 5);
  assert.equal(b.seen.list[0].state.c, good.c, 'looks that did not change are kept');
  a.line.send({...good, c: 'xyz', t: 102});
  await until(() => b.seen.list[0].state.c === 'xyz');
  b.line.send('nonsense');
  b.line.send({...good, n: 'Omar'});
  await until(() => a.seen.list.length === 1);
  const c = plug(cityOf(server));
  await until(() => c.seen.list.length === 2);
  assert.equal(c.seen.list.find(p => p.state.n === 'Layla').state.c, 'xyz', 'newcomers hear of looks at once');
  a.line.close();
  await until(() => c.seen.list.length === 1, 1500);
  [b, c].forEach(o => o.line.close());
  await server.close();
});

test('whoever is far away is told of less often, and never of nothing', async () => {
  const server = await serve(local), [a, near, off] = [0, 1, 2].map(() => plug(cityOf(server)));
  near.line.send({...good, n: 'Near'}); off.line.send({...good, n: 'Far', p: [600, 0, 0]});
  let told = [0, 0];
  for (let i = 0; i < 20; i++) { a.line.send({...good, p: [i, 0, 0], t: 200 + i}); await wait(60); [near, off].forEach(({seen}, k) => { const own = seen.list.find(p => p.state.n === 'Layla'); if (own && seen.last !== own.state.t) { seen.last = own.state.t; told[k]++; } }); }
  assert.ok(told[0] >= 8 && told[1] >= 1 && told[1] <= 4, `${told}`);
  await until(() => off.seen.list.find(p => p.state.n === 'Layla')?.state.p[0] === 19);
  [a, near, off].forEach(o => o.line.close());
  await server.close();
});

test('a lost line comes back by itself, and nobody is seen leaving', async () => {
  let server = await serve(local);
  const {port} = server, gone = [], a = plug(cityOf(server), {keep: 600}), b = plug(cityOf(server), {keep: 600, onPeers: list => { gone.push(list.length); }});
  a.line.send(good); b.line.send({...good, n: 'Omar'});
  await until(() => gone.at(-1) === 1);
  gone.length = 0;
  [...server.players.values()].find(p => p.state.n === 'Layla').line.terminate();
  await wait(400);
  a.line.send({...good, t: 105, p: [9, 0, 9]});
  await wait(300);
  assert.ok(!gone.includes(0), 'the same one for the others');
  assert.equal(server.players.size, 2);
  await server.close();
  await until(() => a.seen.open === false && a.seen.list.length === 0);
  server = await serve({...local, port});
  await until(() => a.seen.open && a.seen.list.length === 1);
  [a, b].forEach(o => o.line.close());
  await server.close();
});

test('after a sleep a silent line is given up at once', async () => {
  const made = [], Quiet = class { constructor() { made.push(this); setTimeout(() => this.onopen(), 1); } send() {} close() { this.onclose?.({code: 1006}); } };
  const line = socket('ws://x/city', {onPeers() {}, Socket: Quiet, quiet: 60, first: 5000});
  await wait(20); line.wake();
  assert.equal(made.length, 1, 'a line that spoke a moment ago is left alone');
  await wait(80); line.wake();
  assert.equal(made.length, 2);
  line.close();
});

test('the server stands floods, strangers and crowds', async () => {
  const server = await serve({...local, most: 4, each: 6}), url = cityOf(server), raw = u => new Promise(done => { const w = new WebSocket(u); w.on('open', () => done(w)); w.on('error', () => done(null)); });
  const calm = plug(url); calm.line.send(good);
  const wild = await raw(url); let end = null;
  wild.on('close', code => { end = code; });
  for (const junk of ['', 'null', '[]', '{"p":[1e999,0,0]}', '{"__proto__":{"v":1}}', '"x"', `{"v":1,"p":[0,0,0],"h":0,"t":1,"n":"${'x'.repeat(5000)}"}`]) wild.send(junk);
  await wait(200);
  assert.ok(calm.seen.list.every(p => p.state.n.length <= 20));
  for (let i = 0; i < 900; i++) wild.send(JSON.stringify({...good, t: i}));
  await until(() => end === 1008);
  const big = await raw(url); big.on('error', () => {}); let shut = null; big.on('close', code => { shut = code; });
  big.send('x'.repeat(9000));
  await until(() => shut !== null);
  const many = await Promise.all(Array.from({length: 7}, () => raw(url)));
  await wait(100);
  assert.ok(server.players.size <= 4);
  assert.ok(many.filter(w => w?.readyState === 1).length <= 3);
  assert.equal(await raw(`ws://127.0.0.1:${server.port}/other`), null);
  const full = plug(url, {first: 5000});
  await until(() => full.line.full || full.seen.open === null);
  assert.equal(calm.seen.open, true, 'the others go on');
  [calm, full].forEach(o => o.line.close());
  await server.close();
});

test('files of the game are served, and nothing beside them', async () => {
  const home = await mkdtemp(join(tmpdir(), 'anytown-')), root = join(home, 'dist-city');
  await mkdir(join(root, 'assets'), {recursive: true});
  await Promise.all([writeFile(join(root, 'index.html'), '<!doctype html><html><head><title>x</title></head></html>'), writeFile(join(root, 'assets', 'a.js'), 'let a = 1;'.repeat(200)), writeFile(join(home, 'secret.txt'), 'no'), writeFile(join(root, '.env'), 'no')]);
  await symlink(join(home, 'secret.txt'), join(root, 'link.txt'));
  const server = await serve({...local, root}), at = path => `http://127.0.0.1:${server.port}${path}`;
  const status = (path, method = 'GET') => new Promise((done, bad) => ask({port: server.port, host: '127.0.0.1', path, method}, r => { r.resume(); done(r.statusCode); }).on('error', bad).end());
  assert.match(await (await fetch(at('/'))).text(), /<head><meta name="anytown-line" content="city"><title>/);
  const script = await fetch(at('/assets/a.js'));
  assert.equal((await script.text()).length, 2000);
  assert.match(script.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(at('/assets/a.js'), {headers: {'if-none-match': script.headers.get('etag')}})).status, 304);
  for (const path of ['/../secret.txt', '/%2e%2e%2fsecret.txt', '/..%5csecret.txt', '/link.txt', '/.env', '/assets', '/%00', '/%', '//etc/passwd', '/nothing.js']) assert.equal(await status(path), 404, path);
  assert.equal(await status('/', 'POST'), 404);
  assert.equal(await status('/', 'HEAD'), 200);
  await server.close();
  await rm(home, {recursive: true});
});

test('addresses of servers as people write them', () => {
  assert.equal(address('example.org:8080', 'http://localhost/'), 'ws://example.org:8080/city');
  assert.equal(address('example.org', 'https://a.b/'), 'wss://example.org/city');
  assert.equal(address('https://example.org/', 'http://a.b/'), 'wss://example.org/city');
  for (const bad of ['javascript:alert(1)', 'ftp://x', '', 'ws://']) assert.equal(address(bad), null, bad);
});

test('a server that is not there: the game goes on, and it is tried again', async () => {
  const party = new Party({clock: new Clock(), claude: undefined, server: 'ws://127.0.0.1:9/city'});
  globalThis.WebSocket ??= WebSocket;
  assert.equal(await party.open(), 'socket');
  assert.equal(party.live, false);
  party.send(good);
  party.close();
  const alone = new Party({clock: new Clock(), claude: undefined}), real = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = undefined;
  try { assert.equal(await alone.open(), 'alone'); } finally { globalThis.BroadcastChannel = real; }
  alone.send(good);
  alone.close();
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

test('a room that is taken away leaves the other windows; one that is only slow is waited for', async () => {
  let fail, answer;
  const it = {peers: () => [], onPeers: (_, error) => { fail = error; return () => {}; }, presence: async () => {}, onConnection: fn => { queueMicrotask(() => fn(true)); return () => {}; }};
  const party = new Party({clock: new Clock(), claude: {use: () => new Promise(done => { answer = done; })}}), lines = [];
  party.on('line', kind => lines.push(kind));
  const open = party.open();
  assert.ok(party.looking);
  party.send(good); // nobody waits
  answer(it);
  assert.equal(await open, 'room');
  await until(() => party.live);
  fail({code: 'revoked'});
  assert.equal(party.kind, 'windows');
  party.close();
  assert.equal(lines.at(-1), 'alone');
});

const partyOf = (more = {}) => { let time = 1000; const party = new Party({clock: {get time() { return time; }}, claude: undefined, ...more}); return {party, later: s => { time += s; }}; };

test('a crowd of sixty: the nearest are shown, everybody once', () => {
  const {party} = partyOf(), all = Array.from({length: 60}, (_, i) => ({id: `p${i}`, state: {...good, p: [i * 5, 0, 0]}})), left = [];
  party.on('leave', one => left.push(one.id));
  party.hear([...all, all[3], {id: 'p3', state: {...good, n: 'Twin'}}]);
  assert.equal(party.others.size, MOST);
  assert.ok(party.others.has('p0') && !party.others.has('p50'));
  assert.equal(party.others.get('p3').state.n, 'Layla', 'an id counts once');
  assert.equal(new Set([...party.others.values()].map(o => o.name)).size, MOST, 'and nobody has the name of another');
  party.hear(all.map((o, i) => ({...o, state: {...o.state, t: 101, p: [i === 59 ? 1 : i * 5, 0, 0]}})));
  assert.ok(party.others.has('p59') && left.length === 1);
});

test('floods of words, changes of clothes and wild messages do no harm', () => {
  const {party, later} = partyOf(), said = [], looks = [];
  party.on('say', d => said.push(d.text)); party.on('look', o => looks.push(o.code));
  party.hear([{id: 'a', state: good}]);
  for (let i = 1; i <= 100; i++) { later(.05); party.hear([{id: 'a', state: {...good, t: 100 + i * .05, c: `code-${i}`, y: {x: `spam ${i}`, t: 100 + i}}}]); }
  assert.ok(said.length >= 4 && said.length <= 9, `${said.length} of 100 were told`);
  assert.ok(looks.length <= 2, `${looks.length} looks`);
  let n = 1; const random = () => { n = n * 16807 % 2147483647; return n / 2147483647; }, odd = [null, undefined, 1e308, -1, NaN, 'x', [], {}, [[]], {p: 1}, true, '‮', {toString: null}, Symbol.iterator, 1e11];
  const some = () => odd[Math.floor(random() * odd.length)];
  for (let i = 0; i < 4000; i++) {
    const state = {...good, t: 200 + i};
    for (const k of ['v', 'n', 'c', 'p', 'h', 'm', 's', 't', 'g', 'a', 'y', 'w']) if (random() < .3) state[k] = random() < .5 ? some() : {i: some(), t: some(), k: ['seat', 'car', 'ride'][i % 3], x: some(), o: some(), l: some(), p: [some(), some(), some()], h: some()};
    party.hear([{id: `w${i % 7}`, state}, {id: some(), state: some()}]);
    later(.02);
    for (const one of party.others.values()) { const s = one.track.at(party.clock.time); if (s) assert.ok([...s.p, s.h, s.s].every(Number.isFinite), JSON.stringify(state)); }
  }
});

test('nobody passes for somebody else, or for us', () => {
  const {party, later} = partyOf(), hear = (...names) => party.hear(names.map((n, i) => ({id: `p${i}`, state: {...good, n, t: party.clock.time}}))), names = () => [...party.others.values()].map(o => o.name);
  party.line = {send() {}, close() {}};
  hear('Omar', 'Lina'); assert.deepEqual(names(), ['Omar', 'Lina']);
  party.send({...good, n: 'Omar'}); assert.deepEqual(names(), ['Omar (2)', 'Lina']);
  later(1); hear('Omar', 'Lina', 'L\u0456NA'); assert.deepEqual(names(), ['Omar (2)', 'Lina', 'LіNA (2)']);
  for (let i = 0; i < 50; i++) { later(.1); hear('Omar', 'Lina', i % 2 ? 'Lina' : 'Mia'); }
  assert.ok(['Mia', 'Lina (2)'].includes(names()[2]), names()[2]);
});

test('comings and goings are told, but not of those who only come nearer, and nobody can fill the page with them', () => {
  const {party, later} = partyOf(), news = [], some = (n, from = 0) => Array.from({length: n}, (_, i) => ({id: `p${i + from}`, state: {...good, n: `P${i + from}`, p: [i, 0, 0]}}));
  party.on('came', o => news.push(`+${o.name}`)); party.on('went', o => news.push(`-${o.name}`));
  party.since = party.clock.time;
  party.hear(some(3)); assert.deepEqual(news, [], 'they were there before');
  later(30); party.hear(some(4)); party.hear(some(3)); assert.deepEqual(news, ['+P3', '-P3']);
  for (let i = 0; i < 100; i++) { later(.1); party.hear(some(i % 2 ? 4 : 3)); }
  assert.ok(news.length < 12, `${news.length}`);
});

test('hiding and muting somebody', () => {
  const {party, later} = partyOf(), news = [], hear = (t, x) => party.hear([{id: 'a', state: {...good, t, ...(x && {y: {x, t}})}}]);
  for (const name of ['join', 'say', 'leave']) party.on(name, () => news.push(name));
  hear(100); party.mute('a'); later(3); hear(103, 'rude');
  party.mute('a', false); later(3); hear(106, 'hello');
  party.hide('a'); later(3); hear(109, 'gone');
  assert.equal(party.others.size, 0);
  party.hide('a', false);
  assert.equal(party.others.size, 1);
  assert.deepEqual(news, ['join', 'say', 'leave', 'join']);
});

test('of two who want the same seat exactly one gets up, and nobody can say later that it was theirs', () => {
  const on = (me, who, t, time = 101) => ({city: {clock: {time}, party: {me, others: new Map([[who, {state: checkState({...good, a: {k: 'seat', i: 't1-0', t, w: 1}})}]])}}});
  for (const [a, b] of [[100, 100.2], [100.2, 100], [100, 100]]) assert.equal([outdone(on('a', 'b', b), 't1-0', a), outdone(on('b', 'a', a), 't1-0', b)].filter(Boolean).length, 1, `${a} ${b}`);
  assert.equal(outdone(on('a', 'b', 1, 120), 't1-0', 100), false); assert.equal(outdone(on('a', 'b', 1), 't2-0', 100), false);
});

test('whoever was muted or hidden stays so after loading the page again', () => {
  const {party, later} = partyOf(), said = [], hear = (id, n, x) => { later(2); const t = party.clock.time; party.hear([{id, state: {...good, n, t}}]); later(2); party.hear([{id, state: {...good, n, t: t + 2, ...(x && {y: {x, t: t + 2}})}}]); };
  party.on('say', d => said.push(d.text));
  hear('a', 'Rude'); party.mute('a'); party.hear([]); hear('b', 'RUDE!', 'here I am'); assert.deepEqual(said, []);
  party.mute('b', false); hear('b', 'Rude', 'thank you'); assert.deepEqual(said, ['thank you']);
  party.hide('b'); party.hear([]); hear('c', 'rude'); assert.equal(party.others.size, 0);
  hear('d', 'Somebody else', 'hello'); assert.equal(party.others.size, 1);
  hear('e', ''); party.hide('e'); party.hear([]); hear('f', ''); hear('d', 'Somebody else'); assert.equal(party.others.size, 1, 'one without a name is not another one without a name'); hear('f', ''); assert.equal(party.others.size, 1);
  party.deaf = true; hear('d', 'Somebody else', 'nobody hears this'); assert.deepEqual(said, ['thank you', 'hello']);
});

test('somebody new gets free ground beside the others', () => {
  const free = (x, z) => Math.hypot(x - 3, z) > 1, at = {spawn: [0, 0], players: [{x: 1, z: 1}], bodies: [{x: 1, z: 1}, {x: 0, z: 0}], free};
  for (let i = 0; i < 50; i++) {
    const e = entrance(at);
    assert.ok(free(e.x, e.z) && at.bodies.every(b => Math.hypot(b.x - e.x, b.z - e.z) >= 1.3) && Math.hypot(e.x - 1, e.z - 1) < 4);
    assert.ok(Math.cos(e.heading - Math.atan2(1 - e.x, 1 - e.z)) > .99, 'looks at them');
  }
  assert.equal(entrance({...at, players: [], bodies: []}).heading, null);
  assert.equal(entrance({...at, free: () => false}), null);
});

test('what does not change is hardly sent', async () => {
  const sent = [], party = new Party({clock: new Clock()});
  party.line = {send: s => sent.push(s), close() {}};
  for (let i = 0; i < 40; i++) { party.send({...good, p: [i < 20 ? i : 20, 0, 0]}); await wait(10); }
  assert.ok(sent.length >= 2 && sent.length <= 4, `${sent.length} messages`);
});

test('room() takes back what is gone', async () => {
  const patches = [], claude = {use: async () => ({peers: () => [], onPeers: () => () => {}, presence: async p => { patches.push(p); }})};
  const line = await room(claude, {onPeers() {}});
  await line.send({a: 1, b: 2});
  await line.send({a: 1});
  assert.deepEqual(patches[1], {a: 1, b: null});
});

test('rooms that fail, come late or are not like ours', async () => {
  const none = {onPeers() {}};
  for (const claude of [undefined, {}, {use: () => { throw new Error('no'); }}, {use: async () => { throw new Error('no'); }}, {use: async () => null}, {use: async () => ({})}, {use: async () => ({presence() {}, onPeers() { throw new Error('no'); }})}]) assert.equal(await room(claude, none), null);
  const party = new Party({clock: new Clock(), claude: {use: () => { throw new Error('no'); }}});
  await party.open();
  assert.equal(party.looking, false, 'nobody is looked for for ever');
  party.close();
  // Only what the description promises: onPeers and presence, which fails now and then. What was taken back is taken back again until it worked.
  let tell, fails = false, mine = {}; const heard = [];
  const it = {onPeers: fn => { tell = fn; }, presence: patch => { if (fails) throw new Error('slower, please'); mine = Object.fromEntries(Object.entries({...mine, ...patch}).filter(([, v]) => v !== null)); }};
  const line = await room({use: async () => it}, {onPeers: (list, me) => heard.push([list.map(p => p.id), me])});
  await line.send({v: 1, a: 1, c: 'x'}); fails = true;
  await line.send({v: 1, c: 'x'}); fails = false;
  await line.send({v: 1, c: 'x'});
  assert.deepEqual(mine, {v: 1, c: 'x'});
  tell([{peer: 'a', isMe: true, presence: {v: 1}}, {peer: 'b', presence: {v: 1}}, {peer: 'c'}, null, {peer: 'd', presence: {cursor: 1}}, {peer: 'e', kind: 'agent', presence: {v: 1}}]); tell(undefined); tell('x');
  line.close(); tell([{peer: 'b', presence: {v: 1}}]);
  assert.deepEqual(heard, [[['b'], 'a']]);
});

test('looks that change all the time are not passed on all the time, and the last ones always', async () => {
  const server = await serve(local), [a, b] = [0, 1].map(() => plug(cityOf(server))), looks = new Set();
  for (let i = 0; i < 25; i++) { a.line.send({...good, c: `look-${i}`, t: 100 + i}); await wait(40); const c = b.seen.list[0]?.state.c; if (c) looks.add(c); }
  assert.ok(looks.size >= 1 && looks.size <= 4, `${looks.size} looks`);
  await until(() => b.seen.list[0].state.c === 'look-24', 5000);
  [a, b].forEach(o => o.line.close());
  await server.close();
});
