// Day 6: a person for every place a file can go. Each turns a little on the spot, as on a turntable.
import {read} from '../../lib/people.mjs';

/** [shot, words, seed] */
export const WHO = [
  ['unity', 'cyberpunk woman, pink hair', 4], ['unreal', 'wizard, long white beard', 6], ['godot', 'astronaut woman', 3], ['blender', 'viking woman, red braids', 8],
  ['web', 'samurai', 5], ['vrm', 'hip hop dancer, young woman, long braids', 3], ['usdz', 'fashion model, tall woman, long black hair, red evening gown, hand on hip', 2],
  ['png', 'old man, pirate, white beard, green coat, dancing', 4]
];
const view = {yaw: [-24, 24, 'linear'], tilt: 3, span: 2.4, look: [0, 1, 0]};

export default () => [
  {id: 'hook', size: [900, 1440], frames: 90, spec: read(WHO[5][1], WHO[5][2]).spec, start: .5, view: {...view, yaw: [-14, 22, 'linear']}, facts: {text: WHO[5][1]}},
  ...WHO.map(([id, text, seed]) => { const {spec} = read(text, seed); return {id, size: [900, 1440], frames: 45, spec, start: .5, view, facts: {text, heightCm: spec.heightCm}}; })
];
