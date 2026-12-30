// Skins taken from photos: {id: {blob, tone}}. They stay on this device: a link or a code carries only the id, and
// whoever opens it elsewhere sees the same person with a painted skin. No three.js here.
import {newId, run as within} from './local.js';

const STORE = 'photo skins', MOST = 40;
const near = new Map(); // where the browser keeps nothing, at least until the page is closed
const run = (mode, work) => within(STORE, mode, work);

/** Ids are the time they were made at, so that the oldest come first. */
export const isPhotoId = id => typeof id === 'string' && /^[0-9a-z]{8,16}$/.test(id);

/** Keeps a sheet and resolves with its id; the oldest go when there are too many. */
export async function keepSheet(sheet) {
  const id = newId();
  near.set(id, sheet);
  try {
    await run('readwrite', store => store.put(sheet, id));
    const all = await run('readonly', store => store.getAllKeys());
    for (const old of all.sort().slice(0, -MOST)) await run('readwrite', store => store.delete(old));
  } catch { /* the page may not keep anything, for example inside another one */ }
  return id;
}

/** {blob, tone}, or null when it is not on this device. */
export async function sheetOf(id) {
  if (!isPhotoId(id)) return null;
  if (!near.has(id)) {
    const sheet = await run('readonly', store => store.get(id)).catch(() => null);
    if (!sheet) return null;
    near.set(id, sheet);
  }
  return near.get(id);
}

/** The sheet that somebody's skin is to be painted from, or null: nobody took a photo, it is switched off, or it is on another device. */
export const photoOf = async ({skin}) => skin?.photo && !skin.painted ? sheetOf(skin.photo) : null;

export async function countSheets() { return run('readonly', store => store.count()).catch(() => near.size); }

/** Takes all of them off this device. Who is on the stage keeps theirs until the page is closed. */
export async function forgetSheets() {
  near.clear();
  await run('readwrite', store => store.clear()).catch(() => {});
}
