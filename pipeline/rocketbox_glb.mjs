// Unpacks compressed Rocketbox avatars into plain arrays that pipeline/pak.py can read.
//   node pipeline/rocketbox_glb.mjs <folder with .glb files> <out folder> [name ...]
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const TYPES = {5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array};
const LIMITS = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535};
const SIZES = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

function open(path) {
  const file = readFileSync(path), size = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + size));
  const bin = file.subarray(28 + size);
  const views = json.bufferViews.map(v => {
    const c = v.extensions?.EXT_meshopt_compression;
    if (!c) return new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    const out = new Uint8Array(c.count * c.byteStride), at = c.byteOffset ?? 0;
    MeshoptDecoder.decodeGltfBuffer(out, c.count, c.byteStride, bin.subarray(at, at + c.byteLength), c.mode, c.filter);
    return out;
  });
  const read = (id, raw = false) => {
    const a = json.accessors[id], Type = TYPES[a.componentType], n = SIZES[a.type], w = Type.BYTES_PER_ELEMENT;
    const view = views[a.bufferView], stride = json.bufferViews[a.bufferView].byteStride ?? n * w;
    const data = new DataView(view.buffer, view.byteOffset), out = new (raw ? Uint32Array : Float32Array)(a.count * n);
    const get = {5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32'}[a.componentType];
    const scale = a.normalized ? 1 / LIMITS[a.componentType] : 1;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      out[i * n + k] = data[get]((a.byteOffset ?? 0) + i * stride + k * w, true) * scale;
    }
    return {data: out, shape: n === 1 ? [a.count] : [a.count, n]};
  };
  return {json, views, read};
}

function convert(path, out) {
  const {json, views, read} = open(path);
  const arrays = {}, parts = [];
  const nodes = json.nodes.map(n => ({name: n.name, children: n.children ?? [], t: n.translation ?? [0, 0, 0],
    r: n.rotation ?? [0, 0, 0, 1], s: n.scale ?? [1, 1, 1]}));
  const image = t => t && json.images[json.textures[t.index].extensions?.EXT_texture_webp?.source ?? json.textures[t.index].source];
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    const skin = json.skins[node.skin];
    for (const p of json.meshes[node.mesh].primitives) {
      const i = parts.length, m = json.materials[p.material];
      for (const [name, key] of [['P', 'POSITION'], ['N', 'NORMAL'], ['uv', 'TEXCOORD_0'], ['W', 'WEIGHTS_0']]) arrays[`${name}${i}`] = read(p.attributes[key]);
      arrays[`J${i}`] = read(p.attributes.JOINTS_0, true);
      arrays[`F${i}`] = read(p.indices, true);
      arrays[`B${i}`] = read(skin.inverseBindMatrices);
      parts.push({material: m.name, joints: skin.joints, blend: m.alphaMode === 'BLEND',
        color: image(m.pbrMetallicRoughness.baseColorTexture)?.name, normal: image(m.normalTexture)?.name,
        transform: p.extensions?.KHR_texture_transform ?? m.pbrMetallicRoughness.baseColorTexture?.extensions?.KHR_texture_transform ?? null});
    }
  }
  const images = [];
  for (const im of json.images) {
    if (im.name.endsWith('_roughness')) continue;
    images.push(im.name);
    arrays[`image_${im.name}`] = {data: views[im.bufferView], shape: [views[im.bufferView].length]};
  }
  const table = {}, blobs = [];
  let at = 0;
  for (const [name, {data, shape}] of Object.entries(arrays)) {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = Buffer.alloc((4 - bytes.length % 4) % 4);
    table[name] = {dtype: {Float32Array: 'float32', Uint32Array: 'uint32', Uint8Array: 'uint8'}[data.constructor.name], shape, offset: at};
    blobs.push(bytes, pad);
    at += bytes.length + pad.length;
  }
  let head = JSON.stringify({meta: {nodes, parts, images}, arrays: table});
  head += ' '.repeat((4 - Buffer.byteLength(head) % 4) % 4);
  const start = Buffer.alloc(8);
  start.write('CHR1');
  start.writeUInt32LE(Buffer.byteLength(head), 4);
  writeFileSync(out, gzipSync(Buffer.concat([start, Buffer.from(head), ...blobs]), {level: 1}));
}

const [from, to, ...names] = process.argv.slice(2);
await MeshoptDecoder.ready;
mkdirSync(to, {recursive: true});
for (const file of readdirSync(from).filter(f => f.endsWith('.glb'))) {
  const name = file.split('.')[0];
  if (names.length && !names.includes(name)) continue;
  convert(join(from, file), join(to, `${name}.pak`));
}
