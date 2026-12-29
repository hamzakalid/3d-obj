// Day 1: type words, get a person. The same seed, more words each time: the same person gains what was typed.
import {read} from '../../lib/people.mjs';

export const SEED = 4;
export const STEPS = ['old man', 'old man, pirate', 'old man, pirate, white beard', 'old man, pirate, white beard, green coat', 'old man, pirate, white beard, green coat, dancing'];
export const people = STEPS.map(text => read(text, SEED));
const view = {yaw: 12, tilt: 3, span: 2.25, look: [0, .95, 0]};
const smooth = t => t * t * (3 - 2 * t);

export default () => [
  ...people.slice(0, 4).map(({spec, chips}, i) => ({id: `step${i}`, size: [810, 1440], frames: 48, spec, view, facts: {text: STEPS[i], chips: chips.map(c => ({text: c.text, label: c.label})), heightCm: spec.heightCm}})),
  // The finished pirate: a second and a half as the others stood, then the camera walks once around him.
  {id: 'dance', size: [1080, 1440], frames: 240, spec: people[4].spec, view: (i) => ({...view, yaw: 12 + 360 * smooth(Math.max(0, i - 45) / 194)}),
    facts: {text: STEPS[4], chips: people[4].chips.map(c => ({text: c.text, label: c.label})), heightCm: people[4].spec.heightCm}}
];
