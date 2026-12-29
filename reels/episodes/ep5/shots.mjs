// Day 5: paper and light. The person alone, to stand on papers the reel lays under her; then the real studio, paper
// and all, under each of the six lights. The camera is the same in all of them, so one can follow the other.
import {LIGHTS, PAPERS, read} from '../../lib/people.mjs';

export const TEXT = 'fashion model, tall woman, long black hair, red evening gown, hand on hip';
const model = read(TEXT, 2).spec, view = {yaw: 10, tilt: 3, span: 3.1, look: [0, 1, 0]}, LOOP = 1.62, EACH = 31;
export default () => [
  {id: 'pose', size: [1080, 1920], frames: 49, spec: model, view, facts: {heightCm: model.heightCm, papers: PAPERS}},
  // each light is filmed from where the pose was when the light before it ended
  ...LIGHTS.map((light, k) => ({id: `light-${light.id}`, size: [1080, 1920], frames: EACH, spec: model, paper: '#e3a7b5', light: light.id, start: k % LOOP, view, facts: {name: light.name ?? light.id}}))
];
