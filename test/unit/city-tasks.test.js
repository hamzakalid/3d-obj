// The small tasks: that each can be begun, done, lost and left, that the ways are free, and that a picture counts only when it shows the place.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlan} from '../../src/city/plan/plan.js';
import {Solids} from '../../src/city/core/solids.js';
import {Walker} from '../../src/city/play/walker.js';
import {Coffee} from '../../src/city/play/tasks/coffee.js';
import {Postcards} from '../../src/city/play/tasks/postcards.js';
import {MOUTH, course} from '../../src/city/play/tasks/run.js';
import {LANDING} from '../../src/city/world/sights/plans.js';
import {Tasks} from '../../src/city/play/tasks/tasks.js';

const plan = makePlan(1);
/** A player without a picture: what tasks ask of the city and of play. */
function town() {
  const heard = [], ears = new Map(), camera = {position: {x: 0, y: 2, z: 0}, matrixWorld: {elements: Array(16).fill(0)}};
  const city = {plan, camera, clock: {time: 0}, world: null, seats: {all: new Map()}, solids: new Solids(plan.ground), on: (n, f) => { ears.set(n, f); return () => ears.delete(n); }, tell: (n, d) => { heard.push([n, d && structuredClone({...d, step: d.step})]); ears.get(n)?.(d); }};
  const play = {city, state: 'walk', at: {x: plan.spawn[0], y: 0, z: plan.spawn[1]}, body: null, regard() {}};
  return {play, city, heard, ears, tasks: play.tasks = new Tasks(play)};
}

test('every task begins somewhere, has both languages, and rings that lie apart', () => {
  const {tasks} = town();
  assert.deepEqual(tasks.list.map(t => t.id), ['coffee', 'postcards', 'run', 'goals']);
  for (const t of tasks.list) for (const words of [t.title, t.about]) assert.ok(words.en && /[\u0600-\u06ff]/.test(words.ar));
  const {starts} = tasks; for (const a of starts) for (const b of starts) if (a !== b) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 5);
});

test('the run: ring after ring in order, won in time, lost when late, the best time stays', () => {
  const {tasks, play, heard} = town(), rings = course(plan).slice(1);
  assert.ok(MOUTH > LANDING + 2); // the ring before the pier lies before its railing
  const [x0, z0] = course(plan)[0], start = () => { play.at = {x: x0, y: 0, z: z0}; return tasks.start('run'); };
  assert.ok(start()); assert.equal(play.tasks.shown.of, rings.length);
  const walk = seconds => rings.forEach(([x, z], i) => { play.at = {x, y: 0, z}; tasks.update(seconds / rings.length); if (i < rings.length - 1) assert.equal(tasks.shown.done, i + 1); });
  walk(100); let {over} = tasks.shown; assert.ok(over.won && over.record && Math.abs(over.time - 100) < .1);
  tasks.update(3); assert.ok(tasks.shown); tasks.update(4); assert.equal(tasks.shown, null); assert.equal(heard.at(-1)[1], null);
  start(); walk(110); ({over} = tasks.shown); assert.ok(!over.won && over.best === 100); // slower than one's own best
  start(); tasks.update(400); assert.equal(tasks.shown.over.won, false);
  start(); const [x, z] = rings[3]; play.at = {x, y: 0, z}; tasks.update(.1); assert.equal(tasks.shown.done, 0); // no ring is skipped
  tasks.quit(); assert.equal(tasks.shown, null);
});

test('chosen on the map from far away: first to the ring, and only there the time begins', () => {
  const {tasks, play} = town(), [x, z] = course(plan)[0]; assert.ok(tasks.start('run'));
  assert.deepEqual(tasks.shown.at, [x, z]); assert.match(tasks.shown.step.en, /where it begins/); tasks.update(500); assert.equal(tasks.shown.over, null); assert.equal(tasks.shown.left, null);
  play.at = {x, y: 0, z}; play.state = 'drive'; tasks.update(.1); assert.equal(tasks.shown.left, null); // not out of a car
  play.state = 'walk'; tasks.update(.1); assert.ok(tasks.shown.left > 100 && tasks.shown.of > 5);
  play.state = 'drive'; [play.at.x, play.at.z] = tasks.shown.at; tasks.update(.1); assert.equal(tasks.shown.done, 0); // rings are for feet
});

test('a runner gets from ring to ring in the time that is to be beaten', () => {
  const w = new Walker(new Solids(plan.ground), {water: (x, z) => (plan.land.toLake(x, z) > -6 ? plan.land.lakeLevel : plan.sea)}), [from, ...rings] = course(plan);
  w.put(from[0], from[1], 0); let time = 0;
  for (const [x, z] of rings) while (Math.hypot(w.at.x - x, w.at.z - z) > 2.2) { w.update(1 / 60, Math.atan2(x - w.at.x, z - w.at.z), 4.4, false); assert.ok((time += 1 / 60) < 118, `late at ${Math.round(x)}, ${Math.round(z)}`); }
});

test('postcards: a picture counts once, near the place, and towards it', () => {
  const {tasks, play, city} = town(); assert.ok(tasks.start('postcards'));
  const shoot = (place, turn = 0) => { const {at: [x, z], look} = place, a = Math.atan2(look[0] - x, look[1] - z) + turn; play.at = {x, y: 0, z}; Object.assign(city.camera.position, {x: x - Math.sin(a) * 3, z: z - Math.cos(a) * 3}); city.camera.matrixWorld.elements[8] = -Math.sin(a); city.camera.matrixWorld.elements[10] = -Math.cos(a); city.tell('shot', {blob: null}); tasks.update(.1); };
  const [a, b, c, d, e] = plan.places;
  shoot(a, Math.PI); assert.equal(tasks.shown.done, 0); assert.match(tasks.shown.step.en, /Point the camera/);
  shoot(a); shoot(a); assert.equal(tasks.shown.done, 1);
  shoot(b); shoot(c); shoot(d); assert.equal(tasks.shown.done, 4); shoot(e); assert.ok(tasks.shown.over.won);
});

test('coffee: nothing begins without people and benches, and nothing stays behind', () => {
  const {tasks, city} = town(), [x0, z0] = Coffee.starts(plan)[0]; Object.assign(tasks.play.at, {x: x0, z: z0});
  assert.equal(tasks.start('coffee'), false); assert.equal(tasks.shown.over.won, false); assert.match(tasks.shown.step.en, /Nobody waits/); tasks.quit();
  const seat = (id, x, z) => city.seats.all.set(id, {id, at: [x, .6, z], heading: 0, kind: 'bench', by: null}), [x, z] = Coffee.starts(plan)[0];
  seat('a-1', x + 40, z); seat('b-1', x + 80, z); seat('c-1', x + 80, z + 60); seat('d-0', x + 60, z); seat('e-1', x + 5, z);
  const gone = []; city.people = {crowd: {spawn: (n, mover) => ({number: n, mover, figure: {}, look: 0}), leave: p => gone.push(p)}, figures: [{sex: 'female', hip: .85, walk: 'walk', tints: {}}], repertoire: {need: () => ({duration: 2})}};
  const at = tasks.play.at, {spawn} = city.people.crowd; Object.assign(at, {x, z});
  let room = 2; city.people.crowd.spawn = (...who) => (room-- > 0 ? spawn(...who) : null); // nobody else fits into the town
  assert.equal(tasks.start('coffee'), false); assert.equal(gone.splice(0).length, 2); assert.ok([...city.seats.all.values()].every(s => s.by === null)); tasks.update(.1);
  city.people.crowd.spawn = spawn; assert.ok(tasks.start('coffee'));
  const {now} = tasks; assert.deepEqual(new Set(now.guests.map(g => g.seat.id)), new Set(['a-1', 'b-1', 'c-1'])); assert.ok(now.guests.every(g => g.seat.by === 'guest'));
  const long = now.left; tasks.update(1); assert.ok(tasks.shown.left < long);
  tasks.update(999); assert.equal(tasks.shown.over.won, false);
  for (let i = 0; i < 4; i++) tasks.update(2);
  Object.assign(at, {x: x + 999}); tasks.update(.1); assert.equal(gone.length, 3); assert.ok([...city.seats.all.values()].every(s => s.by === null));
});

test('five goals: whoever stands on the pitch has arrived, only one\'s own goals count, and each of them does', () => {
  const {tasks, play, ears} = town(), [x, z] = tasks.starts.find(s => s.kind.id === 'goals').at, home = {x, y: 0, z: z - 6}, b = {id: 'pitch', home, soaked: 0, ball: {at: {...home}, still: false}};
  play.balls = {of: () => b, rest() {}, touch() {}};
  assert.ok(tasks.start('goals')); assert.match(tasks.shown.step.en, /where it begins/); play.at = {x: x + 15, y: 0, z: z - 8}; tasks.update(.1); assert.equal(tasks.shown.of, 5);
  tasks.quit(); assert.ok(tasks.start('goals')); assert.equal(tasks.shown.of, 5); // from the menu, at the other end of the pitch
  ears.get('goal')({mine: false}); assert.equal(tasks.now.done, 0); for (let i = 1; i <= 5; i++) { tasks.update(20); ears.get('goal')({mine: true}); assert.equal(tasks.now.done, i); }
  assert.ok(tasks.now.over.won); tasks.quit(); tasks.start('goals'); tasks.update(200); assert.equal(tasks.now.over.won, false);
});
