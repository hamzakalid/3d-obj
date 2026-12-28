// Skins taken from photos: {id: {blob, tone}}. They stay on this device: a link or a code carries only the id, and
// whoever opens it elsewhere sees the same person with a painted skin. No three.js here.
const NAME = 'anybody', STORE = 'photo skins', MOST = 40;
const near = new Map(); // where the browser keeps nothing, at least until the page is closed

let opening = null;
const base = () => opening ??= new Promise((done, fail) => {
  const ask = indexedDB.open(NAME, 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore(STORE);
  ask.onsuccess = () => done(ask.result);
  ask.onerror = ask.onblocked = () => fail(ask.error ?? new Error('blocked'));
});
const run = async (mode, work) => {
  const store = (await base()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((done, fail) => { const ask = work(store); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
};

/** Ids are the time they were made at, so that the oldest come first. */
export const isPhotoId = id => typeof id === 'string' && /^[0-9a-z]{8,16}$/.test(id);
const newId = () => Date.now().toString(36).padStart(9, '0') + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');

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
