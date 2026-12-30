// Movements that somebody brought as a file: {id: {about, meta, arrays}}, the entry for the catalogue and the pack (docs/DATA.md). They stay
// on this device, like skins from photos: a link or a code carries only the id, and whoever opens it elsewhere sees the person stand.
// No three.js here.
import {newId, run as within} from './local.js';

const STORE = 'movements', MOST = 60;
const near = new Map(); // where the browser keeps nothing, at least until the page is closed
const run = (mode, work) => within(STORE, mode, work);

export const isOwnMove = id => typeof id === 'string' && /^own-[0-9a-z]{8,16}$/.test(id);

/** Keeps a movement and resolves with it as it is kept, under its new id; the oldest go when there are too many. */
export async function keepMove({about, meta, arrays}) {
  const id = `own-${newId()}`, move = {about: {...about, id}, meta: {...meta, id}, arrays};
  near.set(id, move);
  try {
    await run('readwrite', store => store.put(move, id));
    const all = await run('readonly', store => store.getAllKeys());
    for (const old of all.sort().slice(0, -MOST)) await run('readwrite', store => store.delete(old));
  } catch { /* the page may not keep anything, for example inside another one */ }
  return move;
}

/** {about, meta, arrays}, or null when it is not on this device. */
export async function moveOf(id) {
  if (!isOwnMove(id)) return null;
  if (!near.has(id)) {
    const move = await run('readonly', store => store.get(id)).catch(() => null);
    if (!move) return null;
    near.set(id, move);
  }
  return near.get(id);
}

/** The catalogue entries of all that are on this device, the oldest first. */
export async function ownMoves() {
  const kept = await run('readonly', store => store.getAll()).catch(() => []);
  for (const move of kept) if (isOwnMove(move?.about?.id) && !near.has(move.about.id)) near.set(move.about.id, move);
  return [...near.values()].map(move => move.about).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Takes one off this device. */
export async function forgetMove(id) {
  near.delete(id);
  await run('readwrite', store => store.delete(id)).catch(() => {});
}

/** Takes all of them off this device. */
export async function forgetMoves() {
  near.clear();
  await run('readwrite', store => store.clear()).catch(() => {});
}
