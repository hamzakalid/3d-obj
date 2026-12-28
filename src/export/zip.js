// Packs files into one ZIP file.

const TABLE = Uint32Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });

/** The checksum that ZIP and PNG files use. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const pressed = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

/** Little-endian numbers one after the other, [bytes, value]. */
function record(...fields) {
  const out = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) { if (size === 4) out.setUint32(at, value, true); else out.setUint16(at, value, true); at += size; }
  return new Uint8Array(out.buffer);
}

/** files: [{path, bytes: Uint8Array | string}], paths with /. date: what the files say about when they were made. */
export async function zip(files, date = new Date()) {
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1;
  const day = date.getFullYear() - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate(), parts = [], list = [];
  let at = 0;
  const add = (...all) => { for (const p of all) { parts.push(p); at += p.length; } };
  for (const {path, bytes: given} of files) {
    const text = new TextEncoder(), name = text.encode(path), bytes = typeof given === 'string' ? text.encode(given) : given, small = await pressed(bytes);
    const press = small.length < bytes.length * .98, body = press ? small : bytes;
    // Version 2.0, names in UTF-8, how it is packed, when, checksum and sizes; the same in both places.
    const about = [[2, 20], [2, 0x800], [2, press ? 8 : 0], [2, time], [2, day], [4, crc32(bytes)], [4, body.length], [4, bytes.length], [2, name.length], [2, 0]];
    list.push([record([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name]);
    add(record([4, 0x04034b50], ...about), name, body);
  }
  const start = at;
  add(...list.flat());
  add(record([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, at - start], [4, start], [2, 0]));
  return new Blob(parts, {type: 'application/zip'});
}
