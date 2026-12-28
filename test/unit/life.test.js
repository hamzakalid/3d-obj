import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {BodyModel} from '../../src/engine/body.js';
import {Contact} from '../../src/engine/contact.js';
import {Life, roomFor} from '../../src/engine/life.js';
import {Clip, Player} from '../../src/engine/motion.js';
import {Rig} from '../../src/engine/rig.js';
import {parsePak} from '../../src/lib/pak.js';

const data = new URL('../../public/data/', import.meta.url), DT = 1 / 30;
const pak = path => {
  const {buffer, byteOffset, byteLength} = readFileSync(new URL(path, data));
  return parsePak(buffer.slice(byteOffset, byteOffset + byteLength));
};
const model = new BodyModel(await pak('body.pak')), index = JSON.parse(readFileSync(new URL('anim/index.json', data)));
const clip = async id => new Clip(await pak(`anim/${id}.pak`), model, index.find(e => e.id === id));

test('people blink now and then, not with closed eyes', () => {
  const life = new Life(5);
  let blinks = 0, before = 0;
  for (let t = 0; t < 120; t += DT) {
    life.update(DT);
    const {blink} = life.face;
    assert.ok(blink >= 0 && blink <= 1);
    if (blink > .5 && before <= .5) blinks++;
    before = blink;
  }
  assert.ok(blinks > 16 && blinks < 60, `${blinks} in two minutes`);
  for (let t = 0; t < 20; t += DT) { life.update(DT, {still: true}); assert.equal(life.face.blink, 0); }
});

test('lips open and close in phrases', () => {
  const life = new Life(5), open = [];
  for (let t = 0; t < 60; t += DT) {
    life.update(DT, {talking: true});
    const {talk_a, talk_o, talk_e} = life.face;
    open.push(talk_a + talk_o + talk_e);
  }
  const shut = open.filter(v => v < .05).length / open.length;
  assert.ok(Math.max(...open) < 1.1 && Math.max(...open) > .4);
  assert.ok(shut > .08 && shut < .5, `shut ${shut.toFixed(2)} of the time`);
  assert.ok(open.every((v, i) => !i || Math.abs(v - open[i - 1]) < .45), 'no jumps');
  life.update(DT, {talking: false});
  assert.equal(life.face.talk_a, 0);
});

test('the feet stay where they are while the body sways', async () => {
  const {J, V} = model.shape({}), rig = new Rig(model), player = new Player(rig), life = player.life = new Life(5);
  rig.setJoints(J);
  player.contact = new Contact(rig, model, V);
  const idle = await clip('arms-crossed'), spread = {}, {contact} = player;
  player.play(idle);
  for (let i = 0; i < 1200; i++) {
    player.current.time = 0;
    life.update(DT, roomFor(player.tracks));
    player.update(0);
    contact.solve(rig.root.position);
    for (const name of ['hips', 'head', 'left_foot', 'right_foot']) (spread[name] ??= []).push(contact.pos[contact.at[name]].x);
  }
  const range = name => Math.max(...spread[name]) - Math.min(...spread[name]);
  assert.ok(range('hips') > .015 && range('hips') < .06, `hips ${range('hips')}`);
  assert.ok(range('head') > .01 && range('head') < .12, `head ${range('head')}`);
  for (const foot of ['left_foot', 'right_foot']) assert.ok(range(foot) < .008, `${foot} ${range(foot)}`);
});

test('changing from one movement to another never throws a limb about', async () => {
  const {J} = model.shape({}), rig = new Rig(model), player = new Player(rig), ids = ['push-ups', 'sleep', 'sit-floor', 'cheer', 'idle-male', 'dance-disco'];
  rig.setJoints(J);
  const clips = await Promise.all(ids.map(clip));
  for (const from of clips) for (const to of clips) {
    if (from === to) continue;
    player.tracks = [];
    player.play(from);
    player.current.time = from.duration * .4;
    player.update(0);
    player.play(to);
    let last = null;
    while (player.tracks.length > 1) {
      player.update(1 / 60);
      const now = rig.bones.slice(0, 64).map(b => b.quaternion.clone());
      const most = last ? Math.max(...now.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(q.dot(last[i])))) * 57.3)) : 0;
      assert.ok(most < 40, `${from.meta.id} to ${to.meta.id}: ${most.toFixed()} degrees in one picture`);
      last = now;
    }
  }
});

test('who sleeps keeps the eyes shut, and opens them on getting up', async () => {
  const life = new Life(3), sleep = roomFor([{weight: 1, clip: await clip('sleep')}]), idle = roomFor([{weight: 1, clip: await clip('idle-male')}]);
  assert.ok(sleep.asleep && !idle.asleep);
  for (let i = 0; i < 60; i++) life.update(DT, sleep);
  for (let i = 0; i < 600; i++) { life.update(DT, sleep); assert.ok(life.face.blink > .97); }
  let open = 0;
  for (let i = 0; i < 600; i++) { life.update(DT, idle); open += life.face.blink < .1; }
  assert.ok(open > 400);
});
