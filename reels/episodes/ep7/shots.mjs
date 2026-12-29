// Day 7: the same reader takes Arabic, two languages in one sentence, and words that were spelt wrong.
import {titleOf} from '../../../src/app/arabic.js';
import {read} from '../../lib/people.mjs';

export const PEOPLE = [
  {id: 'a', text: 'امرأة بحجاب أخضر وفستان طويل، تتحدث، سعيدة', seed: 6, frames: 150, start: 1},
  {id: 'b', text: 'شاب بلحية، سترة جلدية، يشرب، سعيد', seed: 14, frames: 75, start: 3.8},
  {id: 'c', text: 'رجل عجوز، لحية بيضاء، ثوب أبيض، يلوح', seed: 3, frames: 75, start: .6},
  {id: 'mix', text: 'old man, لحية بيضاء, نظارات, reading a book', seed: 3, frames: 75, start: .5},
  {id: 'typo', text: 'womn with curley hair and glases, yelow dress', seed: 4, frames: 75, start: .5}
];
const view = {yaw: 10, tilt: 3, span: 2.25, look: [0, .95, 0]};

export default () => PEOPLE.map(({id, text, seed, frames, start}) => {
  const {spec, chips, notes} = read(text, seed);
  return {id, size: [810, 1440], frames, start, spec, view,
    facts: {text, heightCm: spec.heightCm, notes: notes.map(n => n.text), chips: chips.map(c => ({text: c.text, label: c.label, title: titleOf(c.options?.[0] ?? c), span: c.span}))}};
});
