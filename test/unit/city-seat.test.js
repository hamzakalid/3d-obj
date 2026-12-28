import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {bodyControls} from '../../src/engine/figure.js';
import {BodyModel} from '../../src/engine/body.js';
import {Contact} from '../../src/engine/contact.js';
import {Clip} from '../../src/engine/motion.js';
import {Rig} from '../../src/engine/rig.js';
import {parsePak} from '../../src/lib/pak.js';
import {Strider} from '../../src/city/people/body.js';
import {Feet} from '../../src/city/people/feet.js';
import {LightClip} from '../../src/city/people/light.js';
import {Mover} from '../../src/city/people/mover.js';

const pak = async p => { const f = readFileSync(new URL(`../../public/data/${p}`, import.meta.url)); return parsePak(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)); }, S = 1 / 60;

test('the own person sits down and gets up without a jump, though the place moves between the seat and the ground before it', async () => {
  const model = new BodyModel(await pak('body.pak')), full = new Map(), light = new Map();
  for (const id of ['idle-male', 'walk-male', 'sit-male', 'sit-down-male', 'stand-up-male']) { const clip = new Clip(await pak(`anim/${id}.pak`), model, {}); full.set(id, clip); light.set(id, new LightClip(clip, model)); }
  const spec = {gender: 1, height: .8, seed: 1}, {V, J} = model.shape({controls: bodyControls(model, spec)}), rig = new Rig(model); rig.setJoints(J);
  const body = {feet: new Feet(), floor: () => 0, look: 0, tilt: 0, bench: null, human: {figure: null}, x: 0, y: 0, z: 0, heading: 0}, strider = Object.assign(new Strider(body), {rig, contact: new Contact(rig, model, V)});
  const mover = body.mover = new Mover(id => light.get(id), {sex: 'male', hip: rig.restHips.y});
  let last = null, fastest = 0; const hips = () => body.z + strider.contact.pos[0].z;
  const play = seconds => { for (let t = 0; t < seconds; t += S) { mover.go(0, 0); strider.apply(mover.update(S).map(t => Object.assign(t, {clip: full.get(t.id)})), S); if (last !== null) fastest = Math.max(fastest, Math.abs(hips() - last) / S); last = hips(); } };
  body.z = mover.reach; play(.5);
  mover.onShift = far => { body.z = far; body.bench = null; };
  assert.ok(mover.sit()); body.z = 0; body.bench = .45; play(5);
  assert.ok(Math.abs(hips()) < .05, `the hips are over the seat: ${hips().toFixed(2)}`);
  assert.ok(mover.stand()); play(5);
  assert.equal(mover.state, 'move'); assert.ok(hips() > .35, 'stands in front of the seat');
  assert.ok(fastest < 2, `hips never faster than somebody who sits down: ${fastest.toFixed(1)} m/s`);
});
