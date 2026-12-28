// Unpacks GLB files (meshopt compression and quantisation included) into plain numbers for Python.
//   node read_glb.mjs out.bin file.glb... [--meshes]
// out.bin: uint32 header bytes | JSON | float32 data. Every array in the JSON is [offset, count, width].
import {readFileSync, writeFileSync} from 'node:fs';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const WIDTH = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
const TYPE = {5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array};
const TOP = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535};

const blobs = [];
let size = 0;
function store(values, width) {
  const at = size;
  blobs.push(values);
  size += values.length;
  return [at, values.length / width, width];
}

function open(path) {
  const file = readFileSync(path), length = file.readUInt32LE(12);
  return {gltf: JSON.parse(file.subarray(20, 20 + length)), bin: file.subarray(28 + length)};
}

function reader({gltf, bin}) {
  const views = new Map();
  const view = i => {
    if (!views.has(i)) {
      const v = gltf.bufferViews[i], packed = v.extensions?.EXT_meshopt_compression;
      if (packed) {
        const out = new Uint8Array(packed.count * packed.byteStride), from = packed.byteOffset ?? 0;
        MeshoptDecoder.decodeGltfBuffer(out, packed.count, packed.byteStride,
          bin.subarray(from, from + packed.byteLength), packed.mode, packed.filter);
        views.set(i, {bytes: out, stride: packed.byteStride});
      } else {
        const from = v.byteOffset ?? 0;
        views.set(i, {bytes: new Uint8Array(bin.subarray(from, from + v.byteLength)), stride: v.byteStride});
      }
    }
    return views.get(i);
  };
  return index => {
    const a = gltf.accessors[index], width = WIDTH[a.type], out = new Float32Array(a.count * width);
    if (a.bufferView === undefined) return store(out, width);
    const T = TYPE[a.componentType], {bytes, stride = width * T.BYTES_PER_ELEMENT} = view(a.bufferView);
    const step = stride / T.BYTES_PER_ELEMENT, from = a.byteOffset ?? 0;
    const src = new T(bytes.slice(from, from + Math.min(bytes.length - from, stride * a.count)).buffer);
    const scale = a.normalized ? 1 / TOP[a.componentType] : 1;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = src[i * step + k] * scale;
    return store(out, width);
  };
}

const args = process.argv.slice(2), meshes = args.includes('--meshes');
const [out, ...paths] = args.filter(a => a !== '--meshes');
await MeshoptDecoder.ready;
const files = paths.map(path => {
  const glb = open(path), {gltf} = glb, read = reader(glb);
  const parents = gltf.nodes.map(() => -1);
  gltf.nodes.forEach((n, i) => n.children?.forEach(c => { parents[c] = i; }));
  return {
    path,
    nodes: gltf.nodes.map((n, i) => ({
      name: n.name, parent: parents[i], mesh: n.mesh, skin: n.skin,
      t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1], s: n.scale ?? [1, 1, 1]
    })),
    skins: (gltf.skins ?? []).map(s => ({joints: s.joints, inverse: read(s.inverseBindMatrices)})),
    clips: (gltf.animations ?? []).map(a => ({
      name: a.name,
      tracks: a.channels.map(({target, sampler}) => {
        const s = a.samplers[sampler];
        return {node: target.node, path: target.path, step: s.interpolation === 'STEP', times: read(s.input), values: read(s.output)};
      })
    })),
    meshes: meshes ? (gltf.meshes ?? []).map(m => ({
      name: m.name,
      parts: m.primitives.map(p => ({
        index: read(p.indices), position: read(p.attributes.POSITION),
        joints: read(p.attributes.JOINTS_0), weights: read(p.attributes.WEIGHTS_0)
      }))
    })) : []
  };
});

let head = Buffer.from(JSON.stringify(files));
head = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, ' ')]);
const lead = Buffer.alloc(4);
lead.writeUInt32LE(head.length);
writeFileSync(out, Buffer.concat([lead, head, ...blobs.map(b => Buffer.from(b.buffer))]));
