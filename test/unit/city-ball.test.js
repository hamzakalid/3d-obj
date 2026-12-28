// The football: that it rolls, flies, bounces, comes to rest, goes ahead of the feet, and takes the same way for all players.
import assert from 'node:assert/strict';
import test from 'node:test';
import {Solids} from '../../src/city/core/solids.js';
import {checkState, VERSION} from '../../src/city/net/wire.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {Ball, R, TICK} from '../../src/city/play/ball.js';
import {Balls, homesOf, PITCH} from '../../src/city/play/balls.js';
import {Walker} from '../../src/city/play/walker.js';

const E = Math.PI / 2, flat = (ground = () => 0) => new Solids(ground), box = (x0, z0, x1, z1, to = 3) => ({outline: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], from: -9, to});
const run = (b, seconds, see = () => {}) => { for (let t = 0; t < seconds; t += TICK) { b.tick(); see(b); } return b; };

test('a shot flies, bounces, rolls and lies still', () => {
  const b = new Ball(flat()); b.put({x: 0, y: 0, z: 0}, {x: 11, y: 4, z: 0}); let high = 0, hops = 0;
  run(b, 12, () => { high = Math.max(high, b.at.y); if (b.bounced) hops++; assert.ok(b.at.y >= 0); });
  assert.ok(high > .6 && high < 1 && hops > 2 && hops < 9, `${high} ${hops}`); assert.ok(b.still && b.at.x > 14 && b.at.x < 32 && b.at.z === 0, `${b.at.x}`);
});

test('it bounces off walls and never gets through, not even the thin back of a goal', () => {
  const s = flat(); s.add(box(5, -3, 5.08, 3)); const b = new Ball(s);
  for (const fast of [3, 9, 14.5, 25]) { b.put({x: 0, y: 0, z: 0}, {x: fast, y: 1, z: 0}); run(b, 10, () => assert.ok(b.at.x < 5 - R + .01)); assert.ok(b.still); }
  b.put({x: 0, y: 0, z: 0}, {x: 9, y: 0, z: 0}); run(b, .9); assert.ok(b.v.x < 0);
});

test('it rolls down a hill, lies on a gentle slope, swims in water', () => {
  const hill = new Ball(flat(x => -x * .2)); hill.put({x: 0, y: 0, z: 0}, {x: .3, y: 0, z: 0}); run(hill, 4); assert.ok(hill.at.x > 3 && !hill.still);
  const lawn = new Ball(flat(x => -x * .04)); lawn.put({x: 0, y: 0, z: 0}, {x: 1, y: 0, z: 0}); run(lawn, 6); assert.ok(lawn.still && lawn.at.x < 2);
  const lake = new Ball(flat(() => -2), () => -.5); lake.put({x: 0, y: 1, z: 0}, {x: 3, y: 0, z: 0}); run(lake, 5); assert.ok(lake.wet && Math.abs(lake.at.y + .5 + R * .8) < .02 && lake.speed < .1);
});

test('one runs with the ball at the feet, walking and running', () => {
  for (const fast of [1.5, 3, 4.6]) for (const off of [0, .12, -.2]) {
    const s = flat(), w = new Walker(s), b = new Ball(s); w.put(0, 0, E); b.put({x: 1.5, y: 0, z: off}); let most = 0;
    for (let t = 0; t < 9; t += 1 / 60) { w.update(1 / 60, E, fast); b.tick(); b.dribble(w); if (t > 2) most = Math.max(most, Math.hypot(b.at.x - w.at.x, b.at.z - w.at.z)); }
    assert.ok(most < 2.2 && w.at.x > 9, `at ${fast} m/s, ${off} beside: ${most}`);
  }
});

/** Balls without a town around them. */
function field(others = new Map()) {
  const plan = makePlan(1), heard = [], clock = {time: 1000}, city = {plan, clock, solids: new Solids(plan.ground), world: null, party: {others}, tell: (n, d) => heard.push([n, d])}, at = {x: 0, y: 0, z: 0};
  const play = {city, state: 'walk', at, around: [], walker: new Walker(city.solids), tasks: {}, view: {around: 0, up: .16}, mode: {face: null}, body: null, gesture() {}}, balls = play.balls = new Balls(play);
  const go = seconds => { for (let t = 0; t < seconds - 1e-9; t += .05) { clock.time += .05; balls.update(.05); } };
  go(.05);
  return {plan, city, play, balls, heard, clock, go};
}

test('a kick goes where one looks and scores; the ball lies in the middle again', () => {
  const f = field(), b = f.balls.of('pitch'), {home} = b; assert.equal(homesOf(f.plan).length, 3);
  f.play.walker.put(home.x + PITCH.long - 8, home.z, E); f.play.at = f.play.walker.at; b.ball.put({x: home.x + PITCH.long - 7, y: f.play.at.y, z: home.z}); f.play.view.around = E;
  const [offer] = f.balls.offers(f.play.at); assert.equal(offer.verb.en, 'Kick'); offer.act(); f.go(1.5);
  assert.deepEqual(f.heard.filter(([n]) => n === 'goal').map(([, d]) => d.mine), [true]);
  f.go(3); assert.ok(Math.hypot(b.ball.at.x - home.x, b.ball.at.z - home.z) < .5);
});

test('others see the same ball: what is told passes the rules of the wire and leads to the same place', () => {
  const a = field(), others = new Map(), b = field(others), {home} = a.balls.of('pitch'), one = a.balls.of('pitch');
  a.play.at = b.play.at = {x: home.x, y: 0, z: home.z + 3};
  Object.assign(one.ball.v, {x: 6, y: 3, z: -5}); one.ball.still = false; a.balls.touch(one);
  const told = checkState({v: VERSION, n: 'A', p: [0, 0, 0], h: 0, t: a.clock.time, ...a.balls.tell()}); assert.ok(told.b);
  b.go(.4); a.go(.4); others.set('a', {state: told, track: {offset: 0}}); a.go(6); b.go(6);
  const p = one.ball.at, q = b.balls.of('pitch').ball.at; assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < .3 && Math.hypot(p.x - home.x, p.z - home.z) > 5, `${Math.hypot(p.x - q.x, p.z - q.z)}`);
  for (const bad of [{i: 0, t: 1, p: [1, 2], v: [0, 0, 0]}, {i: 0, t: 1, p: [1, NaN, 2], v: [0, 0, 0]}, {i: 'x', t: 1, p: [1, 1, 2], v: [0, 0, 0]}, 'ball']) assert.equal(checkState({v: VERSION, n: 'A', p: [0, 0, 0], h: 0, t: 5, b: bad}).b, undefined);
});

test('a goal of somebody else is one goal, also when the word of the kick is still told', () => {
  const a = field(), others = new Map(), b = field(others), one = a.balls.of('pitch'), two = b.balls.of('pitch'), {home} = one; a.play.at = b.play.at = {x: home.x, y: 0, z: home.z + 9};
  one.ball.put({x: home.x + 19, y: one.ball.at.y, z: home.z}, {x: 11, y: 2, z: 0}); a.balls.touch(one); others.set('a', {state: a.balls.tell(), track: {offset: 0}}); b.go(8);
  assert.deepEqual(b.heard.filter(([n]) => n === 'goal').map(([, d]) => d.mine), [false]); assert.ok(Math.hypot(two.ball.at.x - home.x, two.ball.at.z - home.z) < .5);
});

test('a ball that nobody touches goes home, a wet one sooner', () => {
  const f = field(), b = f.balls.of('pitch'); f.play.at = {x: b.home.x, y: 0, z: b.home.z + 9};
  b.ball.put({x: b.home.x + 12, y: 5, z: b.home.z}); f.balls.touch(b); f.go(30); assert.ok(Math.hypot(b.ball.at.x - b.home.x, b.ball.at.z - b.home.z) > 5); f.go(60); assert.ok(Math.hypot(b.ball.at.x - b.home.x, b.ball.at.z - b.home.z) < 1.5);
});
