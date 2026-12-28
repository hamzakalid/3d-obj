import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Group, Vector3} from 'three/webgpu';
import {BodyModel} from '../../src/engine/body.js';
import {Contact} from '../../src/engine/contact.js';
import {Clip, Player} from '../../src/engine/motion.js';
import {SHAPES} from '../../src/engine/prop-shapes.js';
import {Props} from '../../src/engine/props.js';
import {Rig} from '../../src/engine/rig.js';
import {parsePak} from '../../src/lib/pak.js';

const data = new URL('../../public/data/', import.meta.url);
const pak = path => {
  const {buffer, byteOffset, byteLength} = readFileSync(new URL(path, data));
  return parsePak(buffer.slice(byteOffset, byteOffset + byteLength));
};
const model = new BodyModel(await pak('body.pak')), index = JSON.parse(readFileSync(new URL('anim/index.json', data)));
const needy = index.filter(e => e.props), clips = new Map(await Promise.all(needy.map(async e => [e.id, new Clip(await pak(`anim/${e.id}.pak`), model, e)])));

/** What Human is for Props, without meshes. */
function person(controls) {
  const {V, J} = model.shape({controls}), rig = new Rig(model), player = new Player(rig), group = new Group();
  rig.setJoints(J);
  player.contact = new Contact(rig, model, V);
  group.add(rig.root);
  const human = {player, group, vertices: V, spec: {}};
  human.props = new Props(human);
  human.pose = (id, share, tracks = [{clip: clips.get(id), weight: 1}]) => {
    player.tracks = tracks.map(t => ({goal: 1, fade: 1, time: share * t.clip.duration, ...t}));
    human.props.prepare();
    player.update(0);
    human.props.update();
    group.updateMatrixWorld(true);
    player.contact.solve(rig.root.position);
    return Object.fromEntries((human.props.sets.get(clips.get(id))?.things ?? []).map(t => [t.object.name, t]));
  };
  human.at = name => player.contact.pos[player.contact.at[name]];
  return human;
}
const builds = {average: {}, heavy: {gender: 1, weight: 2.8, tall: 1}, 'short and thin': {gender: -1, weight: -1.5, tall: -2.5}};

test('the catalogue only asks for things that exist, in places that exist', () => {
  assert.ok(needy.length > 35);
  for (const {id, props} of needy) for (const p of props) {
    assert.ok(SHAPES[p.type], `${id}: ${p.type}`);
    assert.ok(['hand_r', 'hand_l', 'both', 'floor'].includes(p.at), `${id}: ${p.at}`);
  }
  for (const e of index.filter(e => e.ground === 'chair')) assert.ok(e.props?.some(p => ['chair', 'stool'].includes(p.type)), `${e.id} sits on air`);
});

test('shapes are light and sound', () => {
  const sizes = {seat: .45, width: .5, depth: .45, back: .4, lean: .15, height: .7, radius: .18, tilt: .4};
  for (const [name, shape] of Object.entries(SHAPES)) {
    let triangles = 0;
    shape(sizes).traverse(({geometry}) => {
      if (!geometry) return;
      triangles += (geometry.index ?? geometry.attributes.position).count / 3;
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), name);
    });
    assert.ok(triangles > 50 && triangles < 4000, `${name}: ${triangles}`);
  }
});

for (const [name, controls] of Object.entries(builds)) test(`things fit somebody ${name}`, () => {
  const human = person(controls), {contact} = human.player, floor = contact.sole, spot = new Vector3();
  for (const {id} of needy) for (const thing of Object.values(human.pose(id, .5))) {
    assert.ok([...thing.object.position, ...thing.object.quaternion].every(Number.isFinite), `${id}: ${thing.object.name}`);
  }
  for (const id of ['sit-female', 'sit-write', 'drive', 'sit-table-male']) {
    const {chair} = human.pose(id, .4), seat = chair.object.position, hips = human.at('hips');
    assert.ok(Math.abs(seat.y - floor) < .001, `${id}: the chair stands on the floor`);
    assert.ok(Math.hypot(hips.x - seat.x, hips.z - seat.z) < .25, `${id}: under the hips`);
  }
  for (const id of ['phone-call-female', 'phone-call-male']) for (const share of [0, .3, .6, .9]) {
    human.pose(id, share);
    const {phone} = human.pose(id, share);
    phone.object.getWorldPosition(spot);
    assert.ok(spot.distanceTo(human.at('head')) < .2, `${id}: at the ear`);
    assert.ok(spot.distanceTo(human.at('right_hand')) < .16, `${id}: and in the hand, ${spot.distanceTo(human.at('right_hand')).toFixed(2)}`);
  }
});

test('things go when nobody needs them, or when told to', () => {
  const human = person({}), shown = () => human.group.getObjectByName('chair');
  human.pose('sit-female', 0);
  assert.ok(shown());
  human.spec.props = false;
  human.pose('sit-female', 0);
  assert.equal(shown(), undefined);
  delete human.spec.props;
  human.pose('sit-female', 0);
  human.pose('drink-female', 0);
  assert.equal(shown(), undefined);
});

test('the same chair stays for the next movement, others fade', () => {
  const human = person({}), sit = clips.get('sit-female'), talk = clips.get('sit-talk'), drink = clips.get('drink-female');
  const solid = clip => human.props.sets.get(clip).things[0].materials[0].opacity;
  human.pose('sit-talk', 0, [{clip: sit, weight: .5}, {clip: talk, weight: .5}]);
  assert.deepEqual([solid(sit), solid(talk)], [0, 1]);
  human.pose('drink-female', 0, [{clip: sit, weight: .8}, {clip: drink, weight: .2}]);
  assert.ok(solid(sit) > .8 && solid(sit) < 1 && solid(drink) > 0 && solid(drink) < .2);
});
