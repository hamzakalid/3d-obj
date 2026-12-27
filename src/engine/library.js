// Loads and caches everything under public/data.
import {loadPak, packedImage} from '../lib/pak.js';
import {BodyModel} from './body.js';
import {Clip} from './motion.js';

export class Library {
  constructor(base = `${import.meta.env?.BASE_URL ?? '/'}data/`) {
    this.base = base;
    this.cache = new Map();
  }

  once(key, make) {
    if (!this.cache.has(key)) {
      const job = make().catch(error => { this.cache.delete(key); throw error; });
      this.cache.set(key, job);
    }
    return this.cache.get(key);
  }

  json(path) {
    return this.once(path, async () => {
      const response = await fetch(this.base + path);
      if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
      return response.json();
    });
  }

  pak(path) { return this.once(path, () => loadPak(this.base + path)); }

  image(path) {
    return this.once(path, async () => {
      const response = await fetch(this.base + path);
      if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
      return createImageBitmap(await response.blob());
    });
  }

  /** Image i of a pack's meta.images. */
  async packImage(path, i) {
    const pak = await this.pak(path);
    return this.once(`${path}#${i}`, () => packedImage(pak, pak.meta.images[i]));
  }

  async body() {
    return this.once('body model', async () => new BodyModel(await this.pak('body.pak')));
  }

  async clip(id) {
    const model = await this.body();
    return this.once(`clip ${id}`, async () => new Clip(await this.pak(`anim/${id}.pak`), model));
  }

  /** index('wear') | index('hair') | index('anim'): the catalogue of one folder. */
  index(folder) { return this.json(`${folder}/index.json`); }
}
