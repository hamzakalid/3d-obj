// Has skins, eyes, cloth and hair painted in workers, so that the page keeps moving while
// somebody new is made. Where workers are not to be had, the page paints them itself.
import {photoOf} from '../lib/photos.js';
import {JOBS} from './paint-jobs.js';
import {unpack} from './parcel.js';

const ROOM = {skin: 0, eyes: 0, wear: 1, hair: 1, tailor: 1}; // which of the two workers does what

export class Painter {
  constructor(library) {
    this.library = library;
    this.jobs = new Map();
    this.serial = 0;
    try {
      const base = new URL(library.base, document.baseURI).href;
      this.workers = [0, 1].map(() => {
        const worker = new Worker(new URL('./paint-worker.js', import.meta.url), {type: 'module'}), known = new Map();
        worker.onmessage = ({data}) => this.receive(data, known);
        worker.onerror = event => { event.preventDefault?.(); this.giveUp(); };
        worker.postMessage({base});
        return worker;
      });
      library.tailor = (id, design) => this.paint('tailor', {id, design}); // clothes that somebody designed are cut off the page too
    } catch {
      this.workers = null;
    }
  }

  receive({id, parcel, error}, known) {
    const job = this.jobs.get(id);
    this.jobs.delete(id);
    if (!job) return;
    if (error) this.here(job); // what a worker cannot do, the page may
    else job.done(unpack(parcel, known));
  }

  here({kind, item, done, fail}) { JOBS[kind](this.library, item).then(done, fail); }

  /** The workers do not start here: everything they were asked for is done on the page. */
  giveUp() {
    this.workers?.forEach(w => w.terminate());
    this.workers = null;
    this.library.tailor = null;
    for (const key of [...this.library.cache.keys()]) if (/^wear\/own-/.test(key)) this.library.cache.delete(key); // they came without their pictures
    const waiting = [...this.jobs.values()];
    this.jobs.clear();
    waiting.forEach(job => this.here(job));
  }

  /** kind: a name in paint-jobs.js; item: what to paint, as plain data. */
  async paint(kind, item) {
    if (kind === 'skin') item = {...item, sheet: await photoOf(item)}; // workers do not know of those the browser would not keep
    if (!this.workers) return JOBS[kind](this.library, item);
    return new Promise((done, fail) => {
      const id = ++this.serial;
      this.jobs.set(id, {kind, item, done, fail});
      this.workers[ROOM[kind]].postMessage({id, kind, item});
    });
  }
}
