import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Group, Raycaster, Vector3} from 'three/webgpu';
import {BodyModel} from '../../src/engine/body.js';
import {Contact} from '../../src/engine/contact.js';
import {Clip, Player} from '../../src/engine/motion.js';
import {backrest, SHAPES} from '../../src/engine/prop-shapes.js';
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

test('the back of a chair is where people are fitted to it', () => {
  const width = .46, depth = .44, lean = .2, chair = SHAPES.chair({width, depth, lean}), ray = new Raycaster();
  chair.updateMatrixWorld(true);
  for (const x of [-.14, -.07, 0, .1]) for (const y of [.27, .4]) {
    ray.set(new Vector3(x, .45 + y, -.1), new Vector3(0, 0, -1));
    const {z} = ray.intersectObject(chair, true)[0].point, front = backrest(width, x) - depth / 2 - Math.sin(lean) * y;
    assert.ok(Math.abs(z - front) < .003, `${x}, ${y}: ${z.toFixed(3)}, not ${front.toFixed(3)}`);
  }
});

for (const [name, controls] of Object.entries(builds)) test(`${name} people lean on their chair, not through it`, () => {
  const human = person(controls), ray = new Raycaster();
  for (const id of ['sit-female', 'sit-male', 'sit-write']) {
    let deepest = -1;
    for (const share of [.05, .3, .55, .8]) {
      const {chair: {object}} = human.pose(id, share), {seat} = object.userData, P = human.player.contact.rear(), p = new Vector3();
      for (let i = 0; i < P.length; i += 3) {
        p.fromArray(P, i);
        if (p.y < object.position.y + seat.height + .22 || Math.abs(p.x - object.position.x) > .15) continue;
        ray.set(p.clone().setZ(p.z + .3), new Vector3(0, 0, -1));
        const hit = ray.intersectObject(object, true)[0];
        if (hit) deepest = Math.max(deepest, hit.point.z - p.z);
      }
    }
    assert.ok(deepest < .02 && deepest > -.05, `${id}: ${(deepest * 1000).toFixed()} mm into the back`);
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

for (const [name, controls] of Object.entries(builds)) test(`hands do what they should on somebody ${name}`, () => {
  const human = person(controls), {contact} = human.player, spot = new Vector3(), times = [.05, .2, .35, .5, .65, .8, .95];
  const along = (object, joint) => object.worldToLocal(spot.copy(human.at(joint)));
  for (const [id, type, sides] of [['hammer', 'hammer', ['right']], ['great-sword', 'greatsword', ['left', 'right']], ['staff', 'staff', ['left', 'right']], ['dig', 'shovel', ['left', 'right']]]) for (const share of times) {
    const {object} = human.pose(id, share)[type];
    for (const side of sides) for (const finger of ['index', 'middle', 'ring']) for (const joint of [2, 3]) {
      const {x, z} = along(object, `${side}_hand_${finger}_${joint}`), off = Math.hypot(x, z);
      assert.ok(off > .014 && off < .05, `${id} at ${share}: ${side} ${finger} ${joint} is ${off.toFixed(3)} from the middle of the handle`);
    }
  }
  for (const [id, type] of [['dig', 'shovel'], ['mine', 'pickaxe'], ['golf', 'club'], ['staff', 'staff']]) for (const share of times) {
    const {object} = human.pose(id, share)[type];
    object.traverse(({geometry, matrixWorld}) => {
      const at = geometry?.attributes.position;
      for (let i = 0; i < (at?.count ?? 0); i += 7) if (Math.abs(spot.fromBufferAttribute(at, i).applyMatrix4(matrixWorld).x - human.at('spine_1').x) < .1) assert.ok(contact.depth(spot, 0) < .03, `${id} at ${share}: the ${type} is in the belly`);
    });
  }
  for (const id of ['work-table-female', 'work-table-male', 'sit-table-female']) for (const share of times) {
    const {table} = human.pose(id, share), top = table.object.children.reduce((y, {geometry}) => { geometry.computeBoundingBox(); return Math.max(y, geometry.boundingBox.max.y); }, 0) + table.object.position.y;
    for (const side of ['left', 'right']) for (const finger of ['thumb', 'index', 'middle', 'pinky']) {
      const {y, z} = human.at(`${side}_hand_${finger}_4`);
      assert.ok(z < table.object.position.z || y > top, `${id} at ${share}: ${side} ${finger} is ${(top - y).toFixed(3)} below the top`);
    }
  }
  for (const [id, type] of [['eat', 'apple'], ['sing', 'microphone']]) {
    const {object} = human.pose(id, .5)[type];
    assert.ok(object.getWorldPosition(spot).distanceTo(human.at('head')) < .24, `${id}: ${type} at the mouth, ${spot.distanceTo(human.at('head')).toFixed(2)}`);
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
