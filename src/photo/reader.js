// The page's side of reading photos: has the jobs of jobs.js done, and makes a character out of the answers. No DOM in here.
import {shapeOf} from '../engine/build.js';
import {keepSheet} from '../lib/photos.js';
import {matchHair} from './groom.js';

const LIFT = 3; // as far as the settings go
const PLAIN = {seed: 1, muscle: .2, ancestry: {}, features: 0, uneven: 0, expression: {}}; // Google's average head, which the fit starts from
const ALL = {google: {head_000: 1, left_eye_region_000: 1, lower_face_region_000: 1}}; // the packs that the fit moves the face with

export class PhotoReader {
  constructor(library) {
    this.library = library;
    this.jobs = new Map(); // that the worker was asked for
    this.serial = 0;
    this.worker = this.own = this.stood = null; // own: a promise of the jobs, done on the page; stood: see stand()
  }

  get base() { return new URL(this.library.base, document.baseURI).href; }

  /** Asks for a job of jobs.js. heard(part): how far it is. */
  ask(kind, item, heard = () => {}) {
    if (!this.own && !this.worker) this.start();
    if (this.own) return this.here({kind, item, heard});
    return new Promise((done, fail) => {
      const id = ++this.serial;
      this.jobs.set(id, {kind, item, heard, done, fail});
      this.worker.postMessage({id, kind, item});
    });
  }

  async here({kind, item, heard}) {
    const jobs = await this.own;
    await new Promise(next => setTimeout(next, 30)); // so that the page can show what it is waiting for
    return jobs[kind](item, heard);
  }

  start() {
    let answered = false;
    const stop = error => {
      const waiting = [...this.jobs.values()];
      this.jobs.clear();
      this.worker?.terminate();
      this.worker = null;
      this.stood = null;
      if (answered) return waiting.forEach(job => job.fail(error)); // it ran out of something; whoever asks next gets a new one
      this.own ??= import('./jobs.js').then(m => m.photoJobs(this.base), problem => { this.own = null; throw problem; }); // it does not start here
      for (const job of waiting) this.here(job).then(job.done, job.fail);
    };
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), {type: 'module'});
    } catch (error) { return stop(error); }
    this.worker.onmessage = ({data: {id, made, part, error}}) => {
      const job = this.jobs.get(id);
      answered = true;
      if (part !== undefined) return job?.heard(part);
      this.jobs.delete(id);
      if (error) job?.fail(new Error(error));
      else job?.done(made);
    };
    this.worker.onerror = event => { event.preventDefault?.(); stop(new Error(event.message || 'The worker stopped')); };
    this.worker.postMessage({data: this.base});
  }

  /** Lets go of the models, which take up a lot of room, once nobody waits for them. */
  rest() {
    if (this.jobs.size) return;
    this.worker?.terminate();
    this.worker = this.own = this.stood = null;
  }

  /** Tells whoever does the jobs what an average head is like, so that look() and track() can say which way one is turned. */
  stand() {
    return this.stood ??= this.library.body(ALL).then(model => this.ask('stand', {base: shapeOf(model, {...PLAIN, gender: .5, age: 30, heightCm: 170, weight: 0}).V})).catch(error => { this.stood = null; throw error; });
  }

  /** One picture of a film, small: {box, turn, sure, tall} or null. box: what the picture before gave. */
  track(picture, box = null) { return this.ask('track', {picture, box}); }

  /** Loads the models; heard(share): how much has come, 0 .. 1. */
  load(heard) { return this.ask('load', null, heard); }

  /** What there is to see on a picture {data (RGBA), width, height}, or {trouble}. With turn, after stand(). */
  look(picture) { return this.ask('look', {picture}); }

  /**
   * shots: [{picture, looked}], the one from the front first; about: {gender, age, heightCm, weight}; tell('fit' or 'skin'): what is being done.
   * Resolves with what the photos give: {google, sheet: {blob, tone, marks, beard}, skin, eyes, hair: {ids, colour}, beard (as in a spec, or null), marks (how many),
   * covered, glasses, top, turn (radians)}, or {trouble}.
   */
  async build(shots, about, tell = () => {}) {
    const {library} = this, plain = {...PLAIN, ...about};
    tell('fit');
    const [model, {shapes}, styles] = await Promise.all([library.body(ALL), library.json('photo/hair.json'), library.index('hair')]);
    const base = shapeOf(model, plain).V, seen = shots.map(({picture: {width, height}, looked: {points, sigma, scale}}) => ({points, sigma, scale, width, height}));
    const {head, photos} = await this.ask('fit', {base, seen});
    tell('skin');
    const {uv, vmap, index} = model.a, {start, count} = model.meta.groups.find(g => g.name === 'skin');
    const views = shots.map(({picture, looked}, i) => ({picture, looked, photo: photos[i], V: shapeOf(model, {...plain, google: {...head, ...photos[i].face}}).V}));
    const {sheet, size, tone, trouble, hair, marks, beard, seen: _, ...rest} = await this.ask('bake', {views, geometry: {uv, vmap, index: index.slice(start, start + count)}, triangles: model.triangles, gender: about.gender, age: about.age});
    if (trouble) return {trouble};
    const round = w => Math.round(Math.max(-LIFT, Math.min(LIFT, w)) * 1000) / 1000;
    return {
      ...rest, google: Object.fromEntries(Object.entries(head).map(([name, w]) => [name, round(w)]).filter(([, w]) => w)), error: photos[0].error, turn: Math.acos(Math.max(-1, Math.min(1, -photos[0].R[8]))),
      sheet: {blob: await encode(sheet, size), tone, marks, beard: beard?.own ?? null}, beard: beard && {...beard, own: undefined}, marks: marks.length, views: shots.length, sharp: size > 1024,
      hair: {ids: matchHair(hair, shapes, styles.filter(s => s.kind === 'hair'), about.gender).slice(0, 6).map(m => m.id), colour: hair.colour}
    };
  }
}

async function encode(sheet, size) {
  const g = new OffscreenCanvas(size, size).getContext('2d');
  g.putImageData(new ImageData(sheet, size, size), 0, 0);
  return g.canvas.convertToBlob({type: 'image/webp', quality: .95}); // a PNG where the browser cannot write that
}

/**
 * The spec of whoever is on the photo, and keeps their skin on this device. dressed: what the words for them gave (words.js), which has
 * the clothes; got: from build(); about: as there; catalogue: the hair there is.
 */
export async function personOf(dressed, got, about, catalogue) {
  const {google, sheet, skin, eyes, hair, beard, covered} = got, photo = await keepSheet(sheet), kind = id => catalogue.find(h => h.id === id)?.kind;
  const color = hair.colour ?? dressed.hair.find(h => kind(h.id) === 'hair')?.color ?? '#241c17', bald = !hair.ids.length && !covered;
  const own = dressed.hair.filter(h => ['lashes', 'brows'].includes(kind(h.id))).map(h => (kind(h.id) === 'brows' ? {...h, color} : h));
  if (!bald) own.unshift({id: hair.ids[0] ?? dressed.hair.find(h => kind(h.id) === 'hair')?.id ?? 'buzz', color});
  const {sculpt, muscles, look, strands, ...rest} = dressed;
  return {
    ...rest, ...about, ancestry: {}, features: 0, uneven: 0, google, eyes: {color: eyes}, hair: own, beard: beard ? Object.fromEntries(Object.entries(beard).filter(([, v]) => v !== undefined)) : null, strands: null, expression: {},
    skin: {color: skin, photo, ...(bald && {scalp: {amount: 0}})}
  };
}
