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

export async function parsePak(input) {
  const buffer = await gunzip(input);
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x43485231) throw new Error('Not a CHR1 pack');
  const size = view.getUint32(4, true);
  const {meta, arrays: table} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size)));
  const arrays = {};
  for (const [name, {dtype, shape, offset}] of Object.entries(table)) {
    arrays[name] = new TYPES[dtype](buffer, 8 + size + offset, shape.reduce((a, b) => a * b, 1));
    arrays[name].shape = shape;
  }
  return {meta, arrays};
}

export async function loadPak(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return parsePak(await response.arrayBuffer());
}

/** An image stored as bytes inside a pack: meta {array, mime} -> ImageBitmap. */
export function packedImage(pak, {array, mime}, options) {
  return createImageBitmap(new Blob([pak.arrays[array]], {type: mime}), options);
}
