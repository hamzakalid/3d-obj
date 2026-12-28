// One painter: takes a job at a time off the page's hands. See painter.js.
import {Library} from './library.js';
import {JOBS} from './paint-jobs.js';
import {pack} from './parcel.js';

const sent = new Set();
let library, packing = Promise.resolve();

self.onmessage = async ({data: {id, kind, item, base}}) => {
  if (base) {
    library = new Library(base, 64e6);
    return;
  }
  try {
    const made = await JOBS[kind](library, item);
    // One after the other: a shared texture goes only once, with the first parcel that needs it.
    await (packing = packing.catch(() => {}).then(async () => self.postMessage({id, parcel: await pack(made, sent)})));
  } catch (error) {
    self.postMessage({id, error: String(error?.message ?? error)});
  }
};
