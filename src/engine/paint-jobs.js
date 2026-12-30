// The painting that Human.build asks for, by name. Runs in a worker (paint-worker.js) or,
// where there are none, on the page itself (painter.js).
import {garmentMaterials} from './cloth.js';
import {loadHair} from './hair.js';
import {paintEyes, paintSkin} from './skin.js';

export const JOBS = {
  skin: paintSkin,
  eyes: paintEyes,
  wear: async (library, item) => garmentMaterials(library, {...item, pak: await library.garment(item)}),
  // a garment that somebody designed, cut and tied here; its pictures stay, for `wear` to paint with
  tailor: async (library, item) => { const {about, meta, arrays} = await library.garment(item); return {about, meta, arrays: Object.fromEntries(Object.entries(arrays).filter(([name]) => !/^image\d/.test(name)))}; },
  hair: async (library, item) => (await loadHair(library, item)).maps
};
