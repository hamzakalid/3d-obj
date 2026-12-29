// Pictures and materials of a character as plain data, and pictures as files. Browser only.
//
// A picture is {name, width, height, canvas, pixels}. It stands upright, its top row is where v = 0 (as in glTF;
// for programs that count v from below, write 1 - v). `pixels` (RGBA) is there when the picture has clear parts:
// a canvas forgets the colour of those, which shows as dark rims, so toFile() writes them from `pixels`.
// Normal maps are the OpenGL and glTF kind: green points up in the picture. ORM maps hold occlusion, roughness
// and metalness in red, green and blue; roughness and metalness still want multiplying by the material's numbers.

const LAID = 2048; // dots a side of a weave once it is laid out
const canvasOf = (width, height) => {
  const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', {willReadFrequently: true});
  g.imageSmoothingQuality = 'high';
  return [canvas, g];
};

/** Half as wide and high; clear pixels do not lend their colour to the others. */
function halved(data, w, h) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const from = [0, 1, 2, 3].map(i => (Math.min(h - 1, y * 2 + (i >> 1)) * w + Math.min(w - 1, x * 2 + (i & 1))) * 4);
    const alpha = from.map(o => data[o + 3]), sum = alpha.reduce((a, b) => a + b), o = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) out[o + k] = from.reduce((s, at, i) => s + data[at + k] * (sum ? alpha[i] / sum : .25), 0);
    out[o + 3] = sum / 4;
  }
  return [out, W, H];
}

function seeThrough(data) {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return data;
  return null;
}

/** Reads a three.js texture. clear: it has clear parts that matter; most: its longest side; change(data): alters the pixels. */
function read({image, repeat}, name, {clear = false, most = Infinity, change = null}) {
  let {width, height} = image;
  const times = repeat && (repeat.x > 1 || repeat.y > 1) ? [repeat.x, repeat.y] : null; // a weave: a small picture laid many times, which files have laid out once
  if (clear && image.data) {
    let data = new Uint8ClampedArray(image.data);
    while (Math.max(width, height) > most) [data, width, height] = halved(data, width, height);
    const [canvas, g] = canvasOf(width, height);
    g.putImageData(new ImageData(data, width, height), 0, 0);
    return {name, width, height, canvas, pixels: seeThrough(data)};
  }
  let from = image;
  if (image.data) {
    const [whole, g] = canvasOf(width, height);
    g.putImageData(new ImageData(new Uint8ClampedArray(image.data), width, height), 0, 0);
    from = whole;
  }
  const shrink = Math.min(1, most / Math.max(width, height)), side = Math.min(most, LAID);
  const [canvas, g] = times ? canvasOf(side, side) : canvasOf(Math.round(width * shrink), Math.round(height * shrink));
  if (times) {
    g.scale(side / (width * times[0]), side / (height * times[1]));
    g.fillStyle = g.createPattern(from, 'repeat');
    g.fillRect(0, 0, width * times[0], height * times[1]);
    g.resetTransform();
  } else g.drawImage(from, 0, 0, canvas.width, canvas.height);
  ({width, height} = canvas);
  if (change) {
    const all = g.getImageData(0, 0, width, height);
    change(all.data);
    g.putImageData(all, 0, 0);
  }
  return {name, width, height, canvas, pixels: clear ? seeThrough(g.getImageData(0, 0, width, height).data) : null};
}

const downwards = data => { for (let i = 1; i < data.length; i += 4) data[i] = 255 - data[i]; };
/** What makes a normal map of a material point the right way and stand out as far as it does on the stage; null for nothing to do. */
const standing = ({x, y}) => Math.abs(x - 1) < .02 ? (y > 0 ? downwards : null) : data => {
  if (y > 0) downwards(data);
  for (let i = 0; i < data.length; i += 4) {
    const n = [0, 1, 2].map(k => (data[i + k] / 127.5 - 1) * (k < 2 ? x : 1)), l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) data[i + k] = Math.round((n[k] / l + 1) * 127.5);
  }
};

/** Turns three.js materials into plain ones; pictures that several share stay shared. */
export class Materials {
  /** most: longest side of a picture, per kind of material. */
  constructor(most = {}) {
    this.most = most;
    this.list = [];
    this.pictures = new Map();
  }

  picture(texture, name, options) {
    const key = `${texture.uuid} ${name.split('_').at(-1)} ${options.clear}`;
    if (!this.pictures.has(key)) this.pictures.set(key, read(texture, name, options));
    return this.pictures.get(key);
  }

  /** Returns the number of the new material. `name` must be safe for files. */
  add(m, name, kind) {
    // Objects are all marked see-through on the stage, so that they can come and go softly; glass is so when it is there.
    const {solid = 1} = m.userData, most = this.most[kind] ?? Infinity, blend = m.transparent && (kind !== 'object' || solid < 1), cut = m.alphaTest > 0 && !blend, clear = cut || blend;
    const {aoMap: ao, roughnessMap: rough} = m, metal = m.metalness > 0 ? 255 : 0;
    const orm = (ao || rough) && this.picture(rough ?? ao, `${name}_ORM`, {most, change: data => {
      for (let i = 0; i < data.length; i += 4) { if (!ao) data[i] = 255; if (!rough) data[i + 1] = 255; data[i + 2] = metal; }
    }});
    this.list.push({
      name, kind, color: m.color.toArray(), opacity: !blend ? 1 : kind === 'object' ? solid : m.opacity, roughness: m.roughness, metalness: m.metalness,
      map: m.map && this.picture(m.map, `${name}_Color`, {most, clear}),
      normalMap: m.normalMap && this.picture(m.normalMap, `${name}_Normal`, {most, change: standing(m.normalScale)}),
      ormMap: orm || null,
      emissive: m.emissiveIntensity && m.emissive.getHex() ? m.emissive.toArray().map(v => v * m.emissiveIntensity) : null,
      alpha: cut ? 'mask' : blend ? 'blend' : 'opaque', cutoff: cut ? Math.min(m.alphaTest, kind === 'hair' ? .3 : 1) : 0, // hair has no soft edges here, and thins out from afar
      doubleSided: m.side === 2,
      coat: m.clearcoat ? {amount: m.clearcoat, roughness: m.clearcoatRoughness} : null,
      sheen: m.sheen ? {color: m.sheenColor.toArray().map(v => v * m.sheen), roughness: m.sheenRoughness} : null,
      ior: m.ior, specular: m.specularIntensity * (m.specularColorMap ? .5 : 1) // about what that map takes away
    });
    return this.list.length - 1;
  }
}

/** Linear light 0..1 -> the number as shown on a screen, 0..1. */
export const shown = c => (c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055);

/** A copy of a picture with its pixels altered by change(data), e.g. for programs whose normal maps point down. */
export function altered(picture, change, name = picture.name) {
  const {width, height} = picture, [canvas, g] = canvasOf(width, height), data = picture.pixels?.slice() ?? picture.canvas.getContext('2d').getImageData(0, 0, width, height).data;
  change(data);
  g.putImageData(new ImageData(data, width, height), 0, 0);
  return {...picture, name, canvas, pixels: picture.pixels && data};
}
export const greenDown = picture => altered(picture, downwards);

const crcTable = Uint32Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = bytes => { let c = ~0; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** RGBA pixels as a PNG that keeps the colour of clear pixels. */
export async function png(data, width, height) {
  const row = width * 4, raw = new Uint8Array(height * (row + 1)), line = new Uint8Array(row), best = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    let least = Infinity;
    for (const filter of [1, 2, 4]) { // the difference to the left, to above, or to the better guess of both
      let sum = 0;
      for (let i = 0, o = y * row; i < row; i++, o++) {
        const a = i > 3 ? data[o - 4] : 0, b = y ? data[o - row] : 0, c = i > 3 && y ? data[o - row - 4] : 0;
        const p = Math.abs(b - c), q = Math.abs(a - c), r = Math.abs(a + b - 2 * c);
        const v = line[i] = data[o] - (filter === 1 ? a : filter === 2 ? b : p <= q && p <= r ? a : q <= r ? b : c);
        sum += v < 128 ? line[i] : 256 - line[i];
      }
      if (sum < least) { least = sum; best.set(line); raw[y * (row + 1)] = filter; }
    }
    raw.set(best, y * (row + 1) + 1);
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const chunk = (type, body) => {
    const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
    view.setUint32(0, body.length);
    out.set([...type].map(c => c.charCodeAt(0)), 4);
    out.set(body, 8);
    view.setUint32(body.length + 8, crc(out.subarray(4, body.length + 8)));
    return out;
  };
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 6], 8);
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array())], {type: 'image/png'});
}

/** The parts of a WebP file by name. */
async function webpParts(canvas, quality) {
  const blob = await canvas.convertToBlob({type: 'image/webp', quality}), parts = {};
  if (blob.type !== 'image/webp') return null; // Safari cannot write them
  const bytes = new Uint8Array(await blob.arrayBuffer()), view = new DataView(bytes.buffer);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true) + 8;
    parts[String.fromCharCode(...bytes.subarray(at, at + 4))] = bytes.subarray(at, at + size);
    at += size + (size & 1);
  }
  return parts;
}

/** A WebP, or null. The colours come from a picture without clear parts, or those would lose theirs. */
async function webpFile({width, height, canvas, pixels}, quality) {
  const parts = await webpParts(pixels ? altered({width, height, canvas, pixels}, data => { for (let i = 3; i < data.length; i += 4) data[i] = 255; }).canvas : canvas, quality);
  if (!parts?.['VP8 ']) return null;
  const list = [parts['VP8 ']];
  if (pixels) {
    const {ALPH} = await webpParts(canvas, quality), w = width - 1, h = height - 1;
    if (!ALPH) return null;
    const head = new Uint8Array([86, 80, 56, 88, 10, 0, 0, 0, 16, 0, 0, 0, w, w >> 8, w >> 16, h, h >> 8, h >> 16]); // VP8X: it has clear parts
    list.unshift(head, ALPH);
  }
  const size = list.reduce((sum, p) => sum + p.length + (p.length & 1), 4), out = new Uint8Array(size + 8);
  out.set([82, 73, 70, 70, size, size >> 8, size >> 16, size >> 24, 87, 69, 66, 80]); // RIFF, its size, WEBP
  let at = 12;
  for (const p of list) { out.set(p, at); at += p.length + (p.length & 1); }
  return out;
}

/**
 * A picture as a file: a PNG if it has clear parts, otherwise a JPEG. webp: smaller, for the web, where the browser can write it.
 * Returns {bytes: Uint8Array, mime, extension}.
 */
export async function toFile(picture, {webp = false, quality = .92} = {}) {
  const small = webp && await webpFile(picture, quality);
  if (small) return {bytes: small, mime: 'image/webp', extension: 'webp'};
  const mime = picture.pixels ? 'image/png' : 'image/jpeg';
  const blob = picture.pixels ? await png(picture.pixels, picture.width, picture.height) : await picture.canvas.convertToBlob({type: mime, quality});
  return {bytes: new Uint8Array(await blob.arrayBuffer()), mime, extension: picture.pixels ? 'png' : 'jpg'};
}
