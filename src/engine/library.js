// Loads and caches everything under public/data.
import {isOwnMove, moveOf} from '../lib/moves.js';
import {load, loadPak, openBundle, packedImage, parsePak} from '../lib/pak.js';
import {BodyModel} from './body.js';
import {filesOf, learn} from './face.js';
import {Clip} from './motion.js';

const PASSING = /^(wear|hair|anim|skin)\//; // what one person needs and the next may not

/** Bytes that a loaded pack or an unpacked picture takes up. */
function weigh(value) {
  if (globalThis.ImageBitmap && value instanceof ImageBitmap) return value.width * value.height * 4;
  const arrays = Object.values(value?.arrays ?? value ?? {}).filter(ArrayBuffer.isView);
  return [...new Set(arrays.map(a => a.buffer))].reduce((sum, b) => sum + b.byteLength, 0);
}

export class Library {
  /** `room`: bytes of clothes, hair and movements to keep for the next time; the longest unused go first. */
  constructor(base = `${import.meta.env?.BASE_URL ?? '/'}data/`, room = 128e6) {
    this.base = base;
    this.room = room;
    this.cache = new Map(); // key -> promise, the last used at the end
    this.weights = new Map();
    this.weight = 0;
  }

  once(key, make) {
    let job = this.cache.get(key);
    if (job) this.cache.delete(key);
    else {
      job = make().catch(error => { this.cache.delete(key); throw error; });
      if (PASSING.test(key)) job.then(value => this.keep(key, job, weigh(value)), () => {});
    }
    this.cache.set(key, job);
    return job;
  }

  keep(key, job, weight) {
    if (this.cache.get(key) !== job) return;
    this.weights.set(key, weight);
    this.weight += weight;
    for (const old of this.cache.keys()) {
      if (this.weight <= this.room || old === key) break;
      if (!this.weights.get(old)) continue;
      this.weight -= this.weights.get(old);
      this.weights.delete(old);
      this.cache.delete(old);
    }
  }

  /**
   * The pack of a garment: one of the wardrobe's, or, with its `design`, one that is made here (src/tailor). `tailor`, where
   * there is one, has it made elsewhere: (id, design) -> the pack.
   */
  garment({id, design}) {
    if (!design) return this.pak(`wear/${id}.pak`);
    return this.once(`wear/${id}.pak`, async () => {
      const made = this.tailor ? await this.tailor(id, design) : await Promise.all([import('../tailor/make.js'), this.body()]).then(([{makeGarment}, model]) => makeGarment(model, design, {id}));
      const {arrays: a} = made, n = a.position.length / 3; // what was sent from elsewhere has lost the shapes of its lists
      for (const [name, each] of [['position', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4], ['bindIndex', a.bindIndex.length / n], ['bindWeight', a.bindWeight.length / n]]) a[name].shape = [n, each];
      return made;
    });
  }

  json(path) { return this.once(path, () => load(this.base + path, response => response.json())); }

  pak(path) { return this.once(path, () => loadPak(this.base + path)); }

  image(path) { return this.once(path, () => load(this.base + path, async response => createImageBitmap(await response.blob()))); }

  /**
   * The pack of a movement: a file of its own, or in the finished app one of several in a bundle, which the catalogue names. One that
   * somebody brought is on their device.
   */
  async movement(id) {
    if (isOwnMove(id)) return this.once(`anim/${id}.pak`, async () => await moveOf(id) ?? Promise.reject(new Error(`The movement ${id} is not on this device.`)));
    const {bundle} = (await this.index('anim')).find(item => item.id === id) ?? {};
    if (!bundle) return this.pak(`anim/${id}.pak`);
    const all = await this.once(`anim/${bundle}`, () => load(`${this.base}anim/${bundle}`, async response => openBundle(await response.arrayBuffer())));
    return this.once(`anim/${id}.pak`, () => parsePak(all[id].slice().buffer));
  }

  /** Image i of a pack's meta.images. */
  async packImage(path, i) {
    const pak = await this.pak(path);
    return this.once(`${path}#${i}`, () => packedImage(pak, pak.meta.images[i]));
  }

  /** The model of all bodies, once it knows the face shapes that `spec` needs. */
  async body(spec = {}) {
    const [model] = await Promise.all([this.once('body model', async () => new BodyModel(await this.pak('body.pak'))), ...filesOf(spec).map(file => this.face(file))]);
    return model;
  }

  /** Teaches the model one pack of face shapes. */
  face(file) {
    return this.once(`face ${file}`, async () => {
      const [model, pak] = await Promise.all([this.body(), loadPak(`${this.base}face/${file}.pak`)]);
      learn(model, pak);
      return pak.meta;
    });
  }

  async clip(id) {
    const model = await this.body();
    return this.once(`clip ${id}`, async () => {
      const [pak, index] = await Promise.all([this.movement(id), this.index('anim')]);
      return new Clip(pak, model, pak.about ?? index.find(item => item.id === id));
    });
  }

  /** After a movement that somebody brought was taken off the device. */
  forget(id) { for (const key of [`anim/${id}.pak`, `clip ${id}`]) this.cache.delete(key); }

  /** index('wear') | index('hair') | index('anim'): the catalogue of one folder. */
  index(folder) { return this.json(`${folder}/index.json`); }
}
