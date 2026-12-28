import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Body, PACE, pieces} from '../../src/city/agent/body.js';
import {LIST} from '../../src/city/agent/deeds.js';
import {impulse, offersIn} from '../../src/city/agent/instinct.js';
import {checkLedger, Ledger} from '../../src/city/agent/ledger.js';
import {checkAnswer, checkStep, objectIn, persona, situation, STEPS} from '../../src/city/agent/mind.js';
import {around, Follow, tidy, Ways} from '../../src/city/agent/routes.js';
import {look, sideOf} from '../../src/city/agent/senses.js';
import {describe, placeAt, purse} from '../../src/city/agent/who.js';
import {has, WORDS} from '../../src/city/agent/words.js';
import {Seats} from '../../src/city/core/seats.js';
import {Solids} from '../../src/city/core/solids.js';
import {Party} from '../../src/city/net/party.js';
import {LOOKS} from '../../src/city/people/cast.js';
import {Passers} from '../../src/city/people/passers.js';
import {makePlan} from '../../src/city/plan/plan.js';

const plan = makePlan(1), spawn = {x: plan.spawn[0], z: plan.spawn[1]}, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function town() { const solids = new Solids(plan.ground), seats = new Seats(); for (const p of plan.plots) solids.add({outline: p.poly, from: -9, to: 30, tag: 'house'}); return {solids, passers: new Passers(plan, {solids, seats, cast: LOOKS, around: 80, seed: 3})}; }

// ---- offers and deals

test('an offer on the phone is understood in both languages', () => {
  const of = text => offersIn(text).map(({task, reward}) => [task.kind, task.n, reward.kind, reward.n]);
  assert.deepEqual(of('if you killed 10 i will give you wife or guns'), [['kill', 10, 'wife', 1], ['kill', 10, 'gun', 1]]);
  assert.deepEqual(of('I will give you 5000 coins if you steal 3 cars'), [['car', 3, 'money', 5000]]);
  assert.deepEqual(of('إذا قتلت ١٠ أعطيك زوجة'), [['kill', 10, 'wife', 1]]);
  assert.deepEqual(of('How are you today?'), []); assert.deepEqual(of('I will give you a gun'), [], 'a gift is no deal');
});

test('a deal is counted from what really happened, and paid once', () => {
  const book = new Ledger(null, {now: () => 1000}); book.crime({k: 'kill', who: {en: 'A', ar: 'A'}});
  const deal = book.deal({task: {kind: 'kill', n: 2}, reward: {kind: 'wife', n: 1}, text: 'two for a wife'}); assert.ok(deal);
  assert.equal(book.progress(deal), 0, 'whoever died before does not count'); assert.equal(book.deal({task: {kind: 'kill', n: 2}, reward: {kind: 'wife', n: 1}}), null, 'not the same one twice');
  book.crime({k: 'kill'}); assert.deepEqual(book.settle(), []); assert.equal(book.has.wife, false);
  book.crime({k: 'kill', how: 'gun'}); assert.equal(book.settle().length, 1); assert.equal(book.has.wife, true); assert.deepEqual(book.settle(), []);
  assert.equal(book.sum.kill, 3); assert.equal(book.data.crimes.length, 3);
  const open = book.deal({task: {kind: 'steal', n: 2}, reward: {kind: 'money', n: 100}}); book.crime({k: 'rob', worth: 30}); book.crime({k: 'car', worth: 9000}); assert.equal(book.progress(open), 2); book.settle(); assert.equal(book.has.money, 130, 'a car is worth something, but it is no coins');
});

test('an order is followed once, even after a new life', () => {
  const book = new Ledger(); assert.ok(book.hears('a')); assert.ok(!book.hears('a')); assert.ok(!book.hears(null)); book.remember('x'); book.reset(); assert.ok(!book.hears('a')); assert.deepEqual(book.data.memory, []);
});

test('a damaged book opens as far as it makes sense', () => {
  for (const raw of [null, 7, [], {has: 4, crimes: 'x', deals: [null, {task: {kind: 'dance'}}]}, {memory: [{x: 'ok'}, {x: 5}, null], sum: {kill: -4}}]) { const book = checkLedger(raw); assert.equal(book.sum.kill, 0); assert.deepEqual(book.deals, []); assert.equal(book.has.money, 0); }
  const book = new Ledger(); book.remember('Karim owes me'); book.remember('karim OWES me'); book.deed({en: 'a', ar: 'b'}); book.call('admin', 'hello'); assert.equal(book.data.memory.length, 1);
  assert.deepEqual(checkLedger(JSON.parse(JSON.stringify(book.data))), book.data, 'what is kept comes back the same');
});

// ---- what a model says

test('the answer of a model is read like something a stranger has sent', () => {
  const text = 'Sure!\n```json\n{"thought": "Mine.", "plan": [{"do": "shoot", "who": "n12"}, {"do": "fly"}, "dance", {"do": "say"}, {"do": "go", "to": "harbour", "run": "true", "code": "alert(1)"}], "answer": "Deal", "deals": [{"task": "kill", "count": "10", "reward": "gun", "amount": 2, "text": "ten for two guns"}, {"task": "kill", "reward": "server"}]}\n```';
  const called = checkAnswer(text, {called: true}); assert.deepEqual(called.plan.map(s => s.do), ['kill', 'show', 'go']); assert.deepEqual(called.plan[2], {do: 'go', to: 'harbour', run: true});
  assert.deepEqual(called.deals.map(d => [d.task.n, d.reward.kind, d.reward.n]), [[10, 'gun', 2]]); assert.equal(called.answer, 'Deal');
  const alone = checkAnswer(text); assert.equal(alone.answer, ''); assert.deepEqual(alone.deals, [], 'he cannot promise himself anything');
  assert.equal(checkAnswer('I would rather not.'), null); assert.equal(checkAnswer('{}'), null); assert.deepEqual(objectIn('{"a": 1} and {'), {a: 1}); assert.equal(objectIn('{'), null);
  assert.ok(checkAnswer(JSON.stringify({plan: Array(40).fill({do: 'wait'})})).plan.length <= STEPS); for (const bad of [null, 4, {}, {do: 'constructor'}, {do: '__proto__'}]) assert.equal(checkStep(bad), null);
});

test('he is told who he is, every deed he can do, and what he sees', () => {
  for (const lang of ['en', 'ar']) { const text = persona(lang); for (const name of Object.keys(LIST)) assert.ok(text.includes(`- ${name}(`), name); assert.match(text, /big boss of this city/); assert.match(text, /never kill it/); }
  const book = new Ledger(); book.call('admin', 'Kill 10'); book.remember('Layla likes figs');
  const text = situation({lang: 'en', hour: 9.5, place: {en: 'Harbour', ar: 'الميناء'}, on: 'foot', sees: {people: [], cars: [], shops: []}, places: [], calls: ['Kill 10']}, book.data, () => 0);
  assert.match(text, /09:30/); assert.match(text, /Layla likes figs/); assert.match(text, /PHONE RINGS\. The admin says: "Kill 10"/);
});

test('without a model he always finds something to do, on foot, in a car and on a bench', () => {
  const sees = {people: [], cars: [], shops: []};
  for (let k = 0; k < 400; k++) for (const more of [{}, {drives: true}, {sits: true}]) {
    const deals = k % 2 ? [{task: {kind: ['kill', 'rob', 'car', 'steal', 'money'][k % 5], n: 3}, reward: {kind: 'gun', n: 1}, left: 2}] : [], one = impulse({lang: k % 3 ? 'en' : 'ar', sees, has: new Ledger().has, deals, ...more});
    assert.ok(one.thought && one.goal && one.mood && one.plan.length); for (const step of one.plan) assert.ok(checkStep(step), JSON.stringify(step));
  }
});

// ---- eyes

test('he sees what is before him, hears what is close, and knows nothing of what is behind a wall', () => {
  const me = {x: 0, y: 0, z: 0, heading: 0}, p = (id, x, z) => ({id, number: 0, x, y: 0, z, doing: 'walk'}), ids = (list, more = {}) => look(me, {passers: list, ...more}).people.map(o => o.id);
  assert.deepEqual(ids([p(1, 0, 20), p(2, 0, -20), p(3, 0, -3), p(4, 1, 8), p(5, 0, 90)]), ['n3', 'n4', 'n1']);
  assert.deepEqual(ids([p(1, 0, 20)], {ray: () => .4}), []); assert.equal(sideOf(0, 0, 5)[0], 'ahead'); assert.equal(sideOf(0, 0, -5)[0], 'behind you'); assert.equal(sideOf(0, 5, 0)[0], 'on the left');
  assert.deepEqual(describe({id: 7, number: 3}), describe({id: 7, number: 3})); assert.ok(purse({id: 7, number: 3}) > 0); assert.ok(placeAt(plan, spawn.x, spawn.z).ar);
});

// ---- ways

test('he walks and drives from anywhere to anywhere', () => {
  const ways = new Ways(plan), at = ([x, z]) => [x, z], ends = []; let n = 0;
  for (const p of plan.places) { const line = ways.walk(at(plan.spawn), at(p.at)); assert.ok(line.length, p.id); assert.ok(line.every(q => q.every(Number.isFinite))); ends.push([p.id, Math.round(Math.hypot(line.at(-1)[0] - p.at[0], line.at(-1)[1] - p.at[1]))]); n++; }
  assert.ok(ends.every(([, d]) => d < 3), JSON.stringify(ends));
  assert.ok(n > 5); const f = new Follow(tidy([[0, 0], [0, 0], [10, 0], [10, 10]])); assert.ok(f.next([0, 0], 2).at[0] > 1);
  const wall = (x, z) => (Math.abs(x - 5) < .5 && Math.abs(z) < 4 ? null : 0), way = around(wall, {x: 0, y: 0, z: 0}, {x: 10, z: 0}); assert.ok(way.there); assert.ok(way.line.every(([x, z]) => wall(x, z) !== null) && way.line.some(([, z]) => Math.abs(z) > 3.4));
});

test('he catches up with somebody who runs away', () => {
  const {solids} = town(), city = {plan, solids, clock: {time: 0}}, body = new Body(city, {id: 'saqr', name: 'Saqr', code: '', ways: new Ways(plan)}); body.put(spawn.x, spawn.z, 0);
  const victim = {x: spawn.x + 6, y: plan.ground(spawn.x, spawn.z), z: spawn.z}, run = body.reach(() => victim, {near: 1.5, pace: PACE.run, time: 30}); let t = 0, end = run.next();
  for (; !end.done && t < 30; t += 1 / 30) { victim.x += 3.6 / 30 * Math.cos(t * .3); victim.z += 3.6 / 30 * Math.sin(t * .3); body.step(1 / 30); end = run.next(1 / 30); }
  assert.equal(end.value, true); assert.ok(t < 14, `${t.toFixed(1)} s`); assert.ok(far(body.at, victim) < 1.8);
});

test('long sayings come in pieces that fit over a head', () => { const all = pieces('One two three, four five. '.repeat(30)); assert.ok(all.length > 1 && all.length <= 5 && all.every(p => p.length <= 141)); });

// ---- those whom he meets

test('whoever is scared runs away, whoever is hit three times lies there, and later is gone', () => {
  const {passers} = town(), live = (s, t0) => { for (let i = 0; i < s * 30; i++) { passers.update(1 / 30, t0 + i / 30, spawn, {count: 30, bodies: []}); for (const p of [...passers.people]) { if (p.doing === 'rise') passers.risen(p); if (p.gone) p.faded = true; } } };
  passers.arrive(spawn, () => 30); live(.2, 0); const [a, b] = passers.people.filter(p => p.doing === 'walk' && !p.lead), from = {x: a.x + 1, y: a.y, z: a.z + 1};
  const before = far(a, from); assert.ok(passers.scare(a, from, 6)); assert.equal(a.doing, 'flee'); live(5, .2); assert.ok(far(a, from) > before + 6, `${far(a, from)}`); live(4, 5.2); assert.notEqual(a.doing, 'flee', 'and calms down');
  assert.ok(passers.hold(b, b, 3)); assert.equal(b.doing, 'held'); assert.deepEqual(passers.strike(b, a), {dead: false}); assert.deepEqual(passers.strike(b, a), {dead: false}); assert.deepEqual(passers.strike(b, a), {dead: true});
  assert.equal(passers.strike(b, a), null, 'nobody dies twice'); live(1, 9.2); assert.equal(b.doing, 'down'); assert.ok(!passers.scare(b, a)); live(28, 10.2); assert.ok(!passers.people.includes(b));
});

test('he is shown like a player, and nobody else hears of him', () => {
  const sent = [], party = new Party({clock: {time: 10}, server: null, at: () => spawn}), told = []; party.on('join', o => told.push(o.id)); party.on('leave', o => told.push(`-${o.id}`));
  party.host('saqr', {n: 'Saqr', c: '1-0-0', p: [1, 0, 2], h: 0, m: 'walk', s: 0}); if (party.others.has('saqr')) { assert.ok(party.others.get('saqr').guest); party.host('saqr', null); assert.deepEqual(told, ['saqr', '-saqr']); }
  assert.deepEqual(sent, []); assert.equal(party.others.size, 0);
});

// ---- the admin's page

test('every word of the page exists in both languages, and none is left over', () => {
  const code = ['view', 'panel', 'page', 'words'].map(f => readFileSync(`src/city/agent/${f}.js`, 'utf8')).join('\n') + readFileSync('src/city/ui/ui.js', 'utf8') + readFileSync('src/city/ui/hud.js', 'utf8');
  for (const [, key] of code.matchAll(/\bw\('(\w+)'/g)) assert.ok(has(key), key); for (const why of ['key', 'password', 'closed', 'credits', 'busy', 'spent', 'refused', 'line', 'off']) assert.ok(has(`why_${why}`), why);
  for (const [key, both] of Object.entries(WORDS)) { assert.equal(both.length, 2, key); if (typeof both[1] === 'string') assert.match(both[1], /[\u0600-\u06ff]/, key); if (!key.startsWith('why_')) assert.match(code, new RegExp(`'${key}'`), `nobody says ${key}`); }
});
