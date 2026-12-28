import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parsePak} from '../../src/lib/pak.js';
import {AT, N} from '../../src/city/people/bones.js';
import {LightClip, poseInto} from '../../src/city/people/light.js';
import {Bout, COMBOS, FULL, Health, meets, meetsLine, MOVES, pick, Pistol, ROUNDS, SPARE} from '../../src/city/play/fight.js';
import {Brawl} from '../../src/city/play/fight-crowd.js';
import {Rag} from '../../src/city/play/fight-rag.js';

const DT = 1 / 60, run = (bout, seconds) => { const out = []; for (let t = 0; t < seconds; t += DT) for (const e of bout.update(DT)) out.push([e, Math.round(t * 100) / 100]); return out; };

test('a blow lands at its moment and not when the key is pressed', () => {
  const bout = new Bout(); bout.press('hit'); const seen = run(bout, 1.2), at = name => seen.find(([e]) => e === name)?.[1], {jab} = MOVES;
  assert.deepEqual(seen.map(([e]) => e), ['start', 'hit', 'end']);
  assert.ok(Math.abs(at('hit') - (jab.hit - jab.from) / jab.rate) < .04 && at('hit') > .15, `${at('hit')}`);
  for (const m of Object.values(MOVES)) assert.ok(m.from < m.hit && m.hit < m.to && (m.hit - m.from) / m.rate < .45 && m.far > .7 && m.far < 1.1, m.clip);
});

test('whoever goes on pressing gets a combination, and it begins anew after a pause', () => {
  const bout = new Bout(), names = []; for (let i = 0; i < 4; i++) { bout.press('hit'); for (let k = 0; k < 200; k++) { const e = bout.update(DT); if (e.includes('start')) names.push(bout.now); if (e.includes('hit')) break; } }
  assert.deepEqual(names, COMBOS.hit);
  run(bout, 2.5); bout.press('hit'); bout.update(DT); assert.equal(bout.now, 'jab');
  bout.stop(); bout.press('kick'); bout.press('kick'); run(bout, .05); assert.equal(bout.now, 'front');
});

test('a key pressed much too early is forgotten, one a little too early counts', () => {
const early = new Bout(); early.press('kick'); early.update(DT); early.now = 'spin'; early.time = 0; early.landed = false; early.press('hit'); assert.equal(run(early, 2).filter(([e]) => e === 'start').length, 0);
  const late = new Bout(); late.press('hit'); run(late, .3); late.press('hit'); assert.equal(run(late, 1.5).filter(([e]) => e === 'start').length, 1);
});

test('the nearest in front is meant, and only who is in reach is met', () => {
  const at = {x: 0, z: 0}, a = {x: 0, z: 1.8}, b = {x: .4, z: 1.4}, c = {x: 0, z: -.9}; assert.equal(pick([a, b, c], at, 0), b); assert.equal(pick([c], at, 0), null); assert.equal(pick([c], at, 0, 2, 3.2), c); assert.equal(pick([a], at, 0, 1), null);
  assert.ok(meets(MOVES.jab, {x: 0, z: 1.1}, at, 0) && !meets(MOVES.jab, {x: 0, z: 1.9}, at, 0) && !meets(MOVES.jab, {x: 1.1, z: 0}, at, 0));
});

test('health comes back after a while, and only the last blow is too much', () => {
  const h = new Health(); assert.ok(!h.matters); assert.equal(h.hurt(60), false); for (let t = 0; t < 4; t += DT) h.update(DT); assert.equal(h.value, 40); for (let t = 0; t < 12; t += DT) h.update(DT); assert.equal(h.value, FULL);
  h.hurt(70); assert.equal(h.hurt(40), true); assert.equal(h.hurt(40), false); for (let t = 0; t < 20; t += DT) h.update(DT); assert.equal(h.value, 0); h.whole(); assert.equal(h.value, FULL);
});

test('a pistol has so many rounds, needs a moment between two, and is loaded again', () => {
  const p = new Pistol(); let shots = 0; for (let t = 0; t < 8; t += DT) { p.update(DT); if (p.shoot()) shots++; } assert.equal(shots, ROUNDS); assert.ok(p.reload() && !p.reload() && !p.shoot());
  for (let t = 0; t < 1.5; t += DT) p.update(DT); assert.equal(p.loaded, ROUNDS); assert.equal(p.spare, SPARE - ROUNDS); assert.ok(!p.reload()); p.spare = 0; p.loaded = 0; assert.ok(!p.reload());
});

test('a shot meets whoever stands in its line', () => {
  const a = {x: 0, y: 1.6, z: 0}, d = {x: 0, y: 0, z: 1}; assert.equal(meetsLine(a, d, {x: .1, y: 0, z: 9}, 50), 9); assert.equal(meetsLine(a, d, {x: .6, y: 0, z: 9}, 50), Infinity); assert.equal(meetsLine(a, d, {x: 0, y: 0, z: -4}, 50), Infinity); assert.equal(meetsLine(a, d, {x: 0, y: 0, z: 9}, 5), Infinity); assert.equal(meetsLine({...a, y: 2.4}, d, {x: 0, y: 0, z: 9}, 50), Infinity);
});

test('those who hit back take turns, and leave a foe who is down', () => {
  const people = [0, 1, 2, 3].map(i => ({id: i, x: 3 + i, z: 0, heading: 0, doing: 'walk', speed: 0})), foe = {at: {x: 0, z: 0}, open: () => true, struck: (p, b) => blows.push([p.id, b.much])}, blows = []; let most = 0;
  const passers = {people, open: () => true, alone() {}, run(p) { p.doing = 'flee'; }, steer(p, dt, x, z, want) { const l = Math.hypot(x, z) || 1; p.x += x / l * want * dt; p.z += z / l * want * dt; p.heading = p.face; }};
  const brawl = new Brawl(passers, foe, () => .4); assert.deepEqual(people.map(p => brawl.join(p, 0)), [true, true, true, false]);
  for (let t = 0; t < 20; t += DT) { brawl.update(DT); for (const p of [...brawl.list]) brawl.act(p, DT, t, []); most = Math.max(most, people.filter(p => p.strikes).length); }
  assert.equal(most, 1); assert.ok(blows.length > 3 && new Set(blows.map(b => b[0])).size > 1, JSON.stringify(blows));
  foe.open = () => false; for (const p of [...brawl.list]) brawl.act(p, DT, 20, []); assert.equal(brawl.list.size, 0); assert.ok(people.slice(0, 3).every(p => p.doing === 'flee'));
});

const read = async path => { const {buffer, byteOffset, byteLength} = readFileSync(new URL(`../../public/${path}`, import.meta.url)); return parsePak(buffer.slice(byteOffset, byteOffset + byteLength)); };
test('whoever falls does so the way they were hit, and lies on the ground', async () => {
  const model = await read('data/body.pak'), {meta: {figures}} = await read('city/people/cast.pak'), {meta, arrays} = await read('data/anim/hurt.pak'), clips = new Map([['hurt', new LightClip({meta, ...arrays, duration: meta.frames / meta.fps}, model)]]), out = new Float32Array(N * 12);
  for (const [k, n] of [0, 6, 13, 18].entries()) {
    const f = {...figures[n], rest: Float32Array.from(figures[n].rest), soles: Float32Array.from(figures[n].soles)}, a = k * 1.9, way = {x: Math.sin(a), z: Math.cos(a)}, slope = (x, z) => .5 + x * .08 + z * .03, rag = new Rag({x: way.x * 2.6, z: way.z * 2.6}, {floor: slope}), high = [];
    const joint = b => { const r = b * 3, m = b * 12; return [0, 4, 8].map(i => out[m + i] * f.rest[r] + out[m + i + 1] * f.rest[r + 1] + out[m + i + 2] * f.rest[r + 2] + out[m + i + 3]); };
    for (let i = 0; i < 180; i++) { poseInto(out, 0, f, [{id: 'hurt', time: 0, weight: 1, z: 0}], clips, {x: 10, y: slope(10, -4), z: -4, heading: k * 1.3, rag, dt: 1 / 30}); high.push(joint(AT.head)[1]); for (const v of out) assert.ok(Number.isFinite(v)); }
    const head = joint(AT.head), hips = joint(AT.hips); assert.ok(high[2] > high[60] + .8, `stood ${high[2]}, lies ${high[60]}`); assert.ok(high.findIndex(h => h < high[60] + .2) > 9, 'takes its time');
    assert.ok((head[0] - 10) * way.x + (head[2] + 4) * way.z > .4, 'the head lies on the far side'); assert.ok(rag.done);
    for (const b of ['hips', 'head', 'left_knee', 'right_knee', 'left_hand', 'right_foot']) { const p = joint(AT[b]), over = p[1] - slope(p[0], p[2]); assert.ok(over > -.04 && over < .45, `${b} ${over}`); }
    const lies = rag.lies; assert.ok(Math.hypot(lies.x - hips[0], lies.z - hips[2]) < .25);
    rag.rise(); for (let i = 0; i < 20; i++) poseInto(out, 0, f, [{id: 'hurt', time: 0, weight: 1, z: 0}], clips, {x: 10, y: slope(10, -4), z: -4, heading: k * 1.3, rag, dt: 1 / 30}); assert.ok(rag.over && joint(AT.head)[1] > high[60] + .8);
  }
});
