// Clothes that somebody made in the studio (src/tailor). Only their designs are kept, a few numbers and words each: the cloth
// is cut anew from them whenever it is worn, on this device or wherever a link with them is opened. No three.js here.
import {KINDS, nameOf, regionsOf, tidy} from '../tailor/design.js';
import {run as within} from './local.js';

const STORE = 'clothes', MOST = 80;
const near = new Map(); // id -> {design, at, picture}; where the browser keeps nothing, at least until the page is closed
const run = (mode, work) => within(STORE, mode, work);

export const isOwnWear = id => typeof id === 'string' && /^own-[0-9a-z]{6,16}$/.test(id);

/** The name of a design in the wardrobe: the same design always has the same one, and any other design another. */
export function idOf(design) {
  const text = JSON.stringify(tidy(design));
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = Math.imul(b, 33) + text.charCodeAt(i) | 0; }
  return `own-${(a >>> 0).toString(36).padStart(7, '0')}${(b >>> 0).toString(36).padStart(7, '0')}`;
}

/** What the wardrobe lists for a design, like the entries of public/data/wear/index.json. No words ask for it. */
export function entryOf(design, picture = null) {
  const d = tidy(design), kind = KINDS[d.kind];
  return {id: idOf(d), name: nameOf(d), slot: kind.slot, layer: d.tucked ? 1 : kind.layer, keywords: [], gender: 'any', regions: regionsOf(d), style: [], own: true, design: d, ...(picture && {picture})};
}

const CUTS = {
  top: d => (d.sleeve > .3 ? 'M30 20q10 7 20 0l22 14-4 40-9-1 2-30-3-2v41H22V41l-3 2 2 30-9 1-4-40z' : d.sleeve < .03 ? 'M30 20q10 7 20 0l9 6-2 14 1 42H22l1-42-2-14z' : 'M30 20q10 7 20 0l20 12-7 13-8-4v41H25V41l-8 4-7-13z'),
  dress: d => (d.sleeve < .03 ? 'M31 8q9 6 18 0l7 5-3 13-3 10 16 54H14l16-54-3-10-3-13z' : 'M31 8q9 6 18 0l17 10-6 11-7-3-3 10 16 54H14l16-54-3-10-7 3-6-11z'),
  skirt: () => 'M26 24h28l14 56H12z',
  trousers: () => 'M24 8h32l5 84H46l-6-58-6 58H19z'
};
const BANDS = {top: 'M22 78h36v4H22z', dress: 'M27 34h26v4H27z', skirt: 'M26 24h28v5H26z', trousers: 'M24 8h32v6H24z'};

/** A small drawing of a design, for where there is no picture of it yet: an address that holds the drawing itself. */
export function sketchOf(design) {
  const d = tidy(design), {cloth, trim} = d.colors, band = d.kind === 'top' ? d.hemEdge > 0 : d.kind === 'dress' ? d.belt : true;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 100"><path d="${CUTS[d.kind](d)}" fill="${cloth}" stroke="rgba(0,0,0,.35)" stroke-width="1.2" stroke-linejoin="round"/>${band ? `<path d="${BANDS[d.kind]}" fill="${trim}" opacity=".9"/>` : ''}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Keeps a design, with a small picture of it, and resolves with its entry; the oldest go when there are too many. */
export async function keepClothes(design, picture = null) {
  const entry = entryOf(design, picture), kept = {design: entry.design, at: Date.now(), picture};
  near.set(entry.id, kept);
  try {
    await run('readwrite', store => store.put(kept, entry.id));
    const all = await run('readonly', store => store.getAll()), keys = await run('readonly', store => store.getAllKeys());
    const old = keys.map((key, i) => [key, all[i]?.at ?? 0]).sort((x, y) => x[1] - y[1]).slice(0, -MOST);
    for (const [key] of old) { near.delete(key); await run('readwrite', store => store.delete(key)); }
  } catch { /* the page may not keep anything, for example inside another one */ }
  return entry;
}

/** The entries of all designs that are kept on this device, the oldest first. */
export async function ownClothes() {
  try {
    const [all, keys] = await Promise.all([run('readonly', store => store.getAll()), run('readonly', store => store.getAllKeys())]);
    keys.forEach((key, i) => { if (isOwnWear(key) && all[i]?.design && !near.has(key)) near.set(key, all[i]); });
  } catch { /* nothing is kept here */ }
  return [...near.values()].sort((a, b) => a.at - b.at).map(kept => entryOf(kept.design, kept.picture));
}

/** Takes a design off this device. */
export async function forgetClothes(id) {
  near.delete(id);
  await run('readwrite', store => store.delete(id)).catch(() => {});
}
