// The binary container of FBX 7.4: a tree of named nodes with typed values, as bytes.
//
// A node is [name, values, nodes]. A value is a text, true or false, a number (whole, 32 bits), a BigInt (64 bits),
// real(number), a Uint8Array (raw bytes) or another typed array. A node with `nodes`, even an empty list, ends in a
// mark that programs look for; without them it has none.

class Real { constructor(value) { this.value = value; } }
export const real = value => new Real(value);
/** What an object is called in a file: its name, then what it is. */
export const titled = (name, type) => `${name}\0\x01${type}`;

const VERSION = 7400, HEAD = 13; // bytes that come with every node besides its name, and the length of the mark
const ARRAYS = new Map([[Float64Array, 'd'], [Float32Array, 'f'], [Int32Array, 'i'], [BigInt64Array, 'l']]);
const PRESS = 4096; // bytes: shorter arrays stay as they are, the ZIP file around all packs them anyway
const bytesOf = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const deflated = async a => new Uint8Array(await new Response(new Blob([bytesOf(a)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

// Files carry a date and three numbers that belong to it; readers check that they fit. This set is the usual one for files without a date.
const DATE = '1970-01-01 10:00:00:000';
const hex = text => Uint8Array.from(text.match(/../g), b => parseInt(b, 16));
const FILE_ID = hex('28b32aebb624ccc2bfc8b02aa92bfcf1'), FOOT_ID = hex('fabcab09d0c8d466b176fb831cf7267e'), FOOT_END = hex('f85a8c6adef5d97eece90ce3758f290b');

const text = new TextEncoder(), known = new Map();
/** Texts as bytes; most of them come thousands of times. */
const utf8 = s => { let b = known.get(s); if (!b) { b = text.encode(s); if (known.size < 5000) known.set(s, b); } return b; };

function sizeOfValue(v, pressed) {
  if (typeof v === 'string') return 5 + utf8(v).length;
  if (typeof v === 'boolean') return 2;
  if (typeof v === 'number') return 5;
  if (typeof v === 'bigint' || v instanceof Real) return 9;
  return v instanceof Uint8Array ? 5 + v.length : 13 + (pressed.get(v) ?? v).byteLength;
}

/** nodes: the top of the tree, without the parts that say which file this is. Returns a Uint8Array. */
export async function toBytes(nodes, creator) {
  const all = [['FileId', [FILE_ID]], ['CreationTime', [DATE]], ['Creator', [creator]]], [header, ...rest] = nodes, tree = [header, ...all, ...rest];

  const long = new Set();
  (function find(list) { for (const [, values, inner] of list) { for (const v of values) if (ARRAYS.has(v.constructor) && v.byteLength >= PRESS) long.add(v); if (inner) find(inner); } })(tree);
  const pressed = new Map(), waiting = [...long];
  for (let i = 0; i < waiting.length; i += 32) {
    await Promise.all(waiting.slice(i, i + 32).map(async a => { const small = await deflated(a); if (small.length < a.byteLength) pressed.set(a, small); }));
  }

  const sizes = new Map();
  const measure = node => {
    const [name, values, inner] = node;
    let own = 0, within = 0;
    for (const v of values) own += sizeOfValue(v, pressed);
    if (inner) { for (const n of inner) within += measure(n); within += HEAD; }
    const size = HEAD + utf8(name).length + own + within;
    sizes.set(node, [size, own]);
    return size;
  };
  const top = 27 + tree.reduce((sum, n) => sum + measure(n), 0) + HEAD, foot = top + 16, pad = 16 - foot % 16;
  const out = new Uint8Array(foot + pad + 4 + 4 + 120 + 16), view = new DataView(out.buffer);
  let at = 0;
  const put = bytes => { out.set(bytes, at); at += bytes.length; };
  const int = v => { view.setUint32(at, v, true); at += 4; };

  const write = node => {
    const [name, values, inner] = node, [size, own] = sizes.get(node), title = utf8(name);
    int(at + size);
    int(values.length);
    int(own);
    out[at++] = title.length;
    put(title);
    for (const v of values) {
      const mark = c => { out[at++] = c.charCodeAt(0); };
      if (typeof v === 'string') { const b = utf8(v); mark('S'); int(b.length); put(b); }
      else if (typeof v === 'boolean') { mark('C'); out[at++] = v ? 1 : 0; }
      else if (typeof v === 'number') { mark('I'); view.setInt32(at, v, true); at += 4; }
      else if (typeof v === 'bigint') { mark('L'); view.setBigInt64(at, v, true); at += 8; }
      else if (v instanceof Real) { mark('D'); view.setFloat64(at, v.value, true); at += 8; }
      else if (v instanceof Uint8Array) { mark('R'); int(v.length); put(v); }
      else {
        const small = pressed.get(v), body = small ?? bytesOf(v);
        mark(ARRAYS.get(v.constructor));
        int(v.length);
        int(small ? 1 : 0);
        int(body.length);
        put(body);
      }
    }
    if (inner) { inner.forEach(write); at += HEAD; }
  };
  put(utf8('Kaydara FBX Binary  \0\x1a\0'));
  int(VERSION);
  tree.forEach(write);
  at += HEAD;
  put(FOOT_ID);
  at += pad + 4;
  int(VERSION);
  at += 120;
  put(FOOT_END);
  return out;
}
