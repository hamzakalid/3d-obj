// Reads the app's .pak container (written by pipeline/pak.py).
const TYPES = {
  float32: Float32Array, uint32: Uint32Array, uint16: Uint16Array,
  int16: Int16Array, uint8: Uint8Array, int8: Int8Array
};

async function gunzip(buffer) {
  const head = new Uint8Array(buffer, 0, 2);
  // Some hosts already unpack gzip on the way (Content-Encoding), so look first.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** Undoes differences() of pipeline/pak.py in place: n numbers of `size` bytes, each stored as what it is more than the one `step` before; all low bytes first. */
function add(bytes, n, size, step) {
  const out = new {1: Uint8Array, 2: Uint16Array, 4: Uint32Array}[size](n);
  for (let k = 0, o = 0; k < size; k++) for (let i = 0; i < n; i++, o++) out[i] |= bytes[o] << 8 * k;
  for (let i = step; i < n; i++) out[i] += out[i - step];
  bytes.set(new Uint8Array(out.buffer));
}

export async function parsePak(input) {
  const buffer = await gunzip(input);
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x43485231) throw new Error('Not a CHR1 pack');
  const size = view.getUint32(4, true);
  const {meta, arrays: table} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size)));
  const arrays = {};
  for (const [name, {dtype, shape, offset, step}] of Object.entries(table)) {
    const {buffer: all, byteOffset: at, byteLength, length, BYTES_PER_ELEMENT} = arrays[name] = new TYPES[dtype](buffer, 8 + size + offset, shape.reduce((a, b) => a * b, 1));
    if (step) add(new Uint8Array(all, at, byteLength), length, BYTES_PER_ELEMENT, step);
    arrays[name].shape = shape;
  }
  return {meta, arrays};
}

const PASSING = [408, 425, 429, 500, 502, 503, 504]; // a moment later it may work
const wait = ms => new Promise(next => setTimeout(next, ms));

/** Fetches a file and reads it with read(response). What fails in passing is tried twice more, so that one lost request out of fifty does not stop everything. */
export async function load(url, read, {tries = 3, pause = 400} = {}) {
  for (let left = tries - 1; ; left--) {
    let refused = false;
    try {
      const response = await fetch(url);
      refused = !response.ok && !PASSING.includes(response.status);
      if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
      return await read(response);
    } catch (error) {
      if (refused || !left) throw error;
      await wait(pause * (tries - left));
    }
  }
}

export const loadPak = url => load(url, async response => parsePak(await response.arrayBuffer()));

/** Several .pak files in one, as vite.config.js puts the movements together: uint32 header bytes | JSON {name: [offset, bytes]} | the files. Gives {name: its bytes}. */
export function openBundle(buffer) {
  const size = new DataView(buffer).getUint32(0, true), table = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  return Object.fromEntries(Object.entries(table).map(([name, [at, bytes]]) => [name, new Uint8Array(buffer, 4 + size + at, bytes)]));
}

/** An image stored as bytes inside a pack: meta {array, mime} -> ImageBitmap. */
export function packedImage(pak, {array, mime, width, height}, options) {
  if (mime === 'raw') { // dots as they are: red, green, blue and how solid, a byte each
    const dots = pak.arrays[array];
    return createImageBitmap(new ImageData(new Uint8ClampedArray(dots.buffer, dots.byteOffset, dots.byteLength), width, height), options);
  }
  return createImageBitmap(new Blob([pak.arrays[array]], {type: mime}), options);
}
