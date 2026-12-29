// Day 4: one person, many movements. Every movement is filmed from the moment something happens in it.
import {move, read} from '../../lib/people.mjs';

export const TEXT = 'young man, afro, yellow hoodie, jeans, sneakers';
const mover = read(TEXT, 5).spec;
const view = {yaw: 14, tilt: 4, span: 3, look: [0, 1.2, 0]};
/** [movement, the second it is filmed from] */
export const MOVES = [['dance-disco', .3], ['guitar', 0], ['kick-spin', .15], ['drums', 0], ['sword-combo', .2], ['golf', .6], ['victory-jump', .3]];
const one = (id, clip, more) => ({id, size: [1080, 1440], spec: {...mover, animation: clip}, clip, view, facts: {name: move(clip).name, seconds: move(clip).seconds, heightCm: mover.heightCm}, ...more});

export default () => [
  one('flip', 'backflip', {frames: 88}),
  ...MOVES.map(([clip, start]) => one(clip, clip, {frames: 45, start})),
  one('speed', 'dance-charleston', {frames: 135, fps: 60}) // filmed twice as fine, so that half speed is still smooth
];
