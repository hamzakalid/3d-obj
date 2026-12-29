// Day 2: the same words give six people, and six more as often as one asks. Three sheets of six, as the app deals them.
import {read, six} from '../../lib/people.mjs';

export const TEXT = 'young woman, red curly hair, green jumper, waving';
export const SHEETS = [4, 11, 23], HERO = [2, 4]; // the one that is chosen: sheet, place on it
const START = {'wave-female': .9, 'wave-friendly': .6}; // the second the hand goes up
const cell = {yaw: 8, tilt: 3, span: 2.15, look: [0, .98, 0]};

export default () => {
  const sheets = SHEETS.map(seed => six(TEXT, seed)), hero = sheets[HERO[0]][HERO[1]], chips = read(TEXT, hero.seed).chips.map(c => ({text: c.text, label: c.label}));
  return [
    ...sheets.flatMap((people, s) => people.map((p, i) => ({id: `s${s}c${i}`, size: [336, 448], frames: 46, spec: p.spec, start: START[p.spec.animation] ?? .6, view: cell, facts: {seed: p.seed, heightCm: p.spec.heightCm}}))),
    {id: 'hero', size: [810, 1440], frames: 46, spec: hero.spec, start: START[hero.spec.animation], view: {yaw: 8, tilt: 3, span: 2.25, look: [0, .95, 0]}, facts: {text: TEXT, chips, heightCm: hero.spec.heightCm, seed: hero.seed}}
  ];
};
