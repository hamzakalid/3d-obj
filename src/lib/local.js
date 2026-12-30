// What stays on this device, in the browser's own store: skins taken from photos, movements that somebody brought, and the designs of clothes that somebody made. No three.js here.
const NAME = 'anybody', STORES = ['photo skins', 'movements', 'clothes'];

let opening = null;
const base = () => opening ??= new Promise((done, fail) => {
  const ask = indexedDB.open(NAME, 3);
  ask.onupgradeneeded = () => { for (const name of STORES) if (!ask.result.objectStoreNames.contains(name)) ask.result.createObjectStore(name); };
  ask.onsuccess = () => {
    ask.result.onversionchange = () => { ask.result.close(); opening = null; }; // another tab has a newer app and needs the store
    done(ask.result);
  };
  ask.onerror = ask.onblocked = () => fail(ask.error ?? new Error('blocked'));
});

/** run('photo skins', 'readonly', store => store.get(id)) resolves with what the store answers. */
export async function run(name, mode, work) {
  const store = (await base()).transaction(name, mode).objectStore(name);
  return new Promise((done, fail) => { const ask = work(store); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
}

let last = '';
/** Ids are the time they were made at, so that the oldest come first: also of two that were made in the same moment. */
export function newId() {
  let id;
  do id = Date.now().toString(36).padStart(9, '0') + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0'); while (id <= last);
  return last = id;
}
