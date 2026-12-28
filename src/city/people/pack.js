// Figures in one file, in the app's own .pak container (src/lib/pak.js reads it): all vertices in one row, pictures as WebP.
import {parsePak} from '../../lib/pak.js';
const PARTS = {position: [Uint16Array, 4], normal: [Int8Array, 4], uv: [Uint16Array, 2], look: [Uint8Array, 4], skinIndex: [Uint8Array, 4], skinWeight: [Uint8Array, 4], index: [Uint16Array, 1]};
const TYPE = new Map([[Uint16Array, 'uint16'], [Int8Array, 'int8'], [Uint8Array, 'uint8'], [Float32Array, 'float32'], [Uint32Array, 'uint32']]);

/** The fourth byte of `look` tells by how many of these steps, in metres, a vertex is drawn nearer to the eye than it is. */
export const LIFT = .0002;

/** A level that draws from the vertices of another one, `whole`, as arrays of its own; from: which vertices these are. */
export function partOfLevel(whole, index) {
  const to = new Int32Array(whole.position.length / 4).fill(-1), from = [], own = {index: Uint16Array.from(index, v => (to[v] < 0 ? (to[v] = from.push(v) - 1) : to[v]))};
  for (const [name, [Type, width]] of Object.entries(PARTS)) if (name !== 'index') { const a = own[name] = new Type(from.length * width); from.forEach((v, i) => { for (let c = 0; c < width; c++) a[i * width + c] = whole[name][v * width + c]; }); }
  return {...own, from: Uint16Array.from(from)};
}

/** Numbers as differences to the one `step` before, all low bytes first: that packs to about half. The other way round stands in src/lib/pak.js. */
function differences(array, step) {
  const size = array.BYTES_PER_ELEMENT, n = array.length, from = new {1: Uint8Array, 2: Uint16Array, 4: Uint32Array}[size](array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength)), out = new Uint8Array(array.byteLength);
  for (let i = 0; i < n; i++) { const d = i < step ? from[i] : from[i] - from[i - step]; for (let k = 0; k < size; k++) out[k * n + i] = d >> 8 * k; }
  return out;
}

/** The picture of a figure as WebP: colours above, below them what is clear (colours of clear pixels would get lost otherwise). */
async function pictureOf({pixels, page}, quality) {
  const canvas = new OffscreenCanvas(page, page * 2), g = canvas.getContext('2d'), both = new ImageData(page, page * 2), n = page * page * 4;
  for (let i = 0; i < n; i += 4) { for (let k = 0; k < 3; k++) { both.data[i + k] = pixels[i + k]; both.data[n + i + k] = pixels[i + 3]; } both.data[i + 3] = both.data[n + i + 3] = 255; }
  g.putImageData(both, 0, 0);
  return new Uint8Array(await (await canvas.convertToBlob({type: 'image/webp', quality})).arrayBuffer());
}
/** page: how many pixels wide it shall be. */
export async function pixelsOf(blob, page) {
  const image = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}), {width: w} = image, g = new OffscreenCanvas(page, page * 2).getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  for (const k of [0, 1]) g.drawImage(image, 0, k * w, w, w, 0, k * page, page, page);
  image.close();
  const all = g.getImageData(0, 0, page, page * 2).data, n = page * page * 4, out = new Uint8Array(n);
  out.set(all.subarray(0, n));
  for (let i = 0; i < n; i += 4) out[i + 3] = all[n + i];
  return out;
}

/** figures -> bytes of a .pak */
export async function writePack(figures, meta = {}, quality = .82) {
  const table = {}, parts = [], levels = figures[0].levels.length; let size = 0;
  const put = (name, array, step) => { const pad = (4 - size % 4) % 4; if (pad) { parts.push(new Uint8Array(pad)); size += pad; } table[name] = {dtype: TYPE.get(array.constructor), shape: [array.length], offset: size, ...(step && {step})}; const bytes = step ? differences(array, step) : new Uint8Array(array.buffer, array.byteOffset, array.byteLength); parts.push(bytes); size += bytes.length; };
  // Of a level that draws from the vertices of the finest one only the triangles are kept, in the numbers of those.
  for (let l = 0; l < levels; l++) for (const [name, [Type, width]] of Object.entries(PARTS)) {
    if (figures[0].levels[l].from) { if (name === 'index') put(`index${l}`, Uint16Array.from(figures.flatMap(({levels: {[l]: {from, index}}}) => Array.from(index, v => from[v]))), width); continue; }
    const all = new Type(figures.reduce((n, f) => n + f.levels[l][name].length, 0)); let at = 0;
    for (const f of figures) { all.set(f.levels[l][name], at); at += f.levels[l][name].length; }
    put(`${name}${l}`, all, width);
  }
  const pictures = await Promise.all(figures.map(f => pictureOf(f, quality)));
  pictures.forEach((p, i) => put(`picture${i}`, p));
  const about = figures.map(({name, sex, height, hip, rest, soles, page, levels, ...f}) => ({name, sex, height, hip, page, rest: [...rest], soles: [...soles], tints: f.tints, walk: f.walk, sport: f.sport, count: levels.map(l => [l.position.length / 4, l.index.length])}));
  const json = new TextEncoder().encode(JSON.stringify({meta: {...meta, figures: about}, arrays: table})), room = json.length + (4 - json.length % 4) % 4, out = new Uint8Array(8 + room + size).fill(32);
  const view = new DataView(out.buffer); view.setUint32(0, 0x43485231, false); view.setUint32(4, room, true); out.set(json, 8);
  let at = 8 + room; for (const p of parts) { out.set(p, at); at += p.length; }
  return new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** bytes of a .pak -> {meta, figures} as bakeFigure() gives them; page: pixels of the pictures, if not as they were baked. */
export async function readPack(buffer, page = null) {
  const {meta, arrays} = await parsePak(buffer), at = meta.figures[0].count.map(() => [0, 0]);
  const figures = [];
  for (const [i, f] of meta.figures.entries()) {
    const levels = f.count.map(([vertices, indices], l) => {
      const [v, n] = at[l];
      if (!arrays[`position${l}`]) { at[l] = [0, n + indices]; return null; }
      const level = Object.fromEntries(Object.entries(PARTS).map(([name, [, width]]) => [name, name === 'index' ? arrays[`index${l}`].subarray(n, n + indices) : arrays[`${name}${l}`].subarray(v * width, (v + vertices) * width)]));
      at[l] = [v + vertices, n + indices];
      return level;
    });
    levels.forEach((level, l) => { if (!level) levels[l] = partOfLevel(levels[0], arrays[`index${l}`].subarray(at[l][1] - f.count[l][1], at[l][1])); });
    figures.push({...f, page: page ?? f.page, rest: Float32Array.from(f.rest), soles: Float32Array.from(f.soles), levels, pixels: await pixelsOf(new Blob([arrays[`picture${i}`]]), page ?? f.page)});
  }
  return {meta, figures};
}
