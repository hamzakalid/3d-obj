// The face shapes that go into files, named as in VRM 1.0 where it has a name for them.
import {moves} from '../engine/face.js';

/** What each shape is made of, in the expressions of body.pak. `lids: true`: shut exactly this person's eyes. */
export const FACES = [
  {name: 'happy', from: {happy: 1}}, {name: 'angry', from: {angry: 1}}, {name: 'sad', from: {sad: 1}},
  {name: 'relaxed', from: {gentle: 1}}, {name: 'surprised', from: {surprise: 1}},
  {name: 'aa', from: {talk_a: 1}}, {name: 'ih', from: {talk_e: .45, talk_a: .25}}, {name: 'ou', from: {pucker: .8, talk_o: .25}},
  {name: 'ee', from: {talk_e: 1}}, {name: 'oh', from: {talk_o: 1}},
  {name: 'blink', from: {blink: 1}, lids: true}, {name: 'blinkLeft', from: {wink_left: 1}, lids: true}, {name: 'blinkRight', from: {wink_right: 1}, lids: true},
  {name: 'scared', from: {scared: 1}}, {name: 'disgusted', from: {disgust: 1}}, {name: 'tired', from: {tired: 1}},
  {name: 'laughing', from: {grin: 1}}, {name: 'mouthOpen', from: {open_wide: 1}}
];

/** How far the lashes turn with the lids: the person's left, and the right. */
export const LASHES = {blink: [1, 1], blinkLeft: [1, 0], blinkRight: [0, 1]};

/** The face shapes that show the face of a spec, {name: weight}, or null where they cannot. Shut eyes are left to the mesh. */
export function moodOf({expression = {}, muscles = {}, google = {}, look = {}}) {
  const moods = Object.entries(expression).filter(([key, w]) => w && key !== 'blink');
  const named = moods.map(([key, w]) => [FACES.find(({from}) => Object.keys(from).length === 1 && from[key] === 1)?.name, w]);
  return Object.values(muscles).some(Boolean) || Object.entries(google).some(([name, w]) => w && moves(name)) || look.eyes_up || named.some(([name]) => !name) ? null : Object.fromEntries(named);
}

/** How every vertex of the body (GNM order) moves in every shape. lids: how much of a blink this person needs. */
export const faceMoves = (model, lids) => FACES.map(({name, from, lids: shuts}) => ({name,
  moves: model.addExpression(new Float32Array(model.count * 3), Object.fromEntries(Object.entries(from).map(([k, w]) => [k, shuts ? w * lids : w])))}));
