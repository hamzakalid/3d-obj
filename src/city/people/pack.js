// Figures in one file, in the app's own .pak container (src/lib/pak.js reads it): all vertices in one row, pictures as WebP.
import {parsePak} from '../../lib/pak.js';
const PARTS = {position: [Uint16Array, 4], normal: [Int8Array, 4], uv: [Uint16Array, 2], look: [Uint8Array, 4], skinIndex: [Uint8Array, 4], skinWeight: [Uint8Array, 4], index: [Uint16Array, 1]};
const TYPE = new Map([[Uint16Array, 'uint16'], [Int8Array, 'int8'], [Uint8Array, 'uint8'], [Float32Array, 'float32'], [Uint32Array, 'uint32']]);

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
export async function pixelsOf(blob, page) {
  const image = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}), g = new OffscreenCanvas(page, page * 2).getContext('2d', {willReadFrequently: true});
  g.drawImage(image, 0, 0); image.close();
  const all = g.getImageData(0, 0, page, page * 2).data, n = page * page * 4, out = new Uint8Array(n);
  out.set(all.subarray(0, n));
  for (let i = 0; i < n; i += 4) out[i + 3] = all[n + i];
  return out;
}

/** figures -> bytes of a .pak */
export async function writePack(figures, meta = {}, quality = .82) {
  const table = {}, parts = [], levels = figures[0].levels.length; let size = 0;
  const put = (name, array, step) => { const pad = (4 - size % 4) % 4; if (pad) { parts.push(new Uint8Array(pad)); size += pad; } table[name] = {dtype: TYPE.get(array.constructor), shape: [array.length], offset: size, ...(step && {step})}; const bytes = step ? differences(array, step) : new Uint8Array(array.buffer, array.byteOffset, array.byteLength); parts.push(bytes); size += bytes.length; };
  for (let l = 0; l < levels; l++) for (const [name, [Type, width]] of Object.entries(PARTS)) {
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

/** bytes of a .pak -> {meta, figures} as bakeFigure() gives them */
export async function readPack(buffer) {
  const {meta, arrays} = await parsePak(buffer), at = meta.figures[0].count.map(() => [0, 0]);
  const figures = [];
  for (const [i, f] of meta.figures.entries()) {
    const levels = f.count.map(([vertices, indices], l) => {
      const [v, n] = at[l], level = Object.fromEntries(Object.entries(PARTS).map(([name, [, width]]) => [name, name === 'index' ? arrays[`index${l}`].subarray(n, n + indices) : arrays[`${name}${l}`].subarray(v * width, (v + vertices) * width)]));
      at[l] = [v + vertices, n + indices];
      return level;
    });
    figures.push({...f, rest: Float32Array.from(f.rest), soles: Float32Array.from(f.soles), levels, pixels: await pixelsOf(new Blob([arrays[`picture${i}`]]), f.page)});
  }
  return {meta, figures};
}
