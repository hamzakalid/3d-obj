// People from words, exactly as the app makes them: the same reader, catalogues and seeds.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {carryOver, isAmendment} from '../../src/app/character.js';
import {movesFor, PersonReader, sixFrom} from '../../src/app/reader.js';
import {LIGHTS, PAPERS} from '../../src/engine/set.js';

const data = fileURLToPath(new URL('../../public/data', import.meta.url));
export const catalogue = Object.fromEntries(['wear', 'hair', 'anim'].map(n => [n, JSON.parse(readFileSync(`${data}/${n}/index.json`, 'utf8'))]));
export const reader = new PersonReader(catalogue, LIGHTS);
export {LIGHTS, PAPERS, sixFrom, movesFor, carryOver, isAmendment};

/** {spec, chips, notes} for these words. */
export const read = (text, seed = 1, choices = {}) => reader.read(text, seed, choices);
/** The six on the contact sheet for these words. */
export const six = (text, seed = 1) => sixFrom(seed).map(({seed: s}) => ({seed: s, ...read(text, s)}));
export const move = id => catalogue.anim.find(i => i.id === id);
