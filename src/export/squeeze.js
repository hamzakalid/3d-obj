// The meshopt compression of glTF files (EXT_meshopt_compression). Numbers are first rounded to
// steps that nobody can see, which is what makes them small.
import {MeshoptEncoder} from 'meshoptimizer/encoder';

export const ready = MeshoptEncoder.ready;

/** The size of a step in metres, picture widths or lengths of a normal. */
const STEPS = {place: 3e-5, uv: 1 / 16384, move: 3e-5, lean: 1 / 128, size: 1e-4};
const NORMAL_BITS = 10, TURN_BITS = 14;

const bytesOf = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const encoded = (bytes, count, stride, more) => ({bytes: MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, 'ATTRIBUTES'), stride, mode: 'ATTRIBUTES', ...more});

/** n: numbers per entry. role: see Gltf.store(). */
export function packed(values, n, role) {
  const count = values.length / n, width = values.BYTES_PER_ELEMENT;
  if (role === 'index') return {bytes: MeshoptEncoder.encodeGltfBuffer(bytesOf(values), count, width, 'TRIANGLES'), stride: width, mode: 'TRIANGLES'};
  if (role === 'normal') {
    const four = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) four.set(values.subarray(i * 3, i * 3 + 3), i * 4);
    return encoded(MeshoptEncoder.encodeFilterOct(four, count, 8, NORMAL_BITS), count, 8, {filter: 'OCTAHEDRAL', componentType: 5122, normalized: true});
  }
  if (role === 'turn') return encoded(MeshoptEncoder.encodeFilterQuat(values, count, 8, TURN_BITS), count, 8, {filter: 'QUATERNION', componentType: 5122, normalized: true});
  if (STEPS[role]) {
    const most = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0), bits = Math.min(24, Math.max(2, Math.ceil(Math.log2((most || 1) / STEPS[role])) + 2));
    return encoded(MeshoptEncoder.encodeFilterExp(values, count, n * 4, bits, 'SharedComponent'), count, n * 4, {filter: 'EXPONENTIAL'});
  }
  return encoded(bytesOf(values), count, n * width);
}

/** The same triangles in an order that packs well and draws fast. */
export function ordered(indices) {
  const to = new Map(), from = [], own = indices.map(v => to.get(v) ?? (to.set(v, from.push(v) - 1), from.length - 1)); // the encoder wants numbers without gaps
  const [remap] = MeshoptEncoder.reorderMesh(own, true, true), back = new Uint32Array(remap.length);
  remap.forEach((now, before) => { back[now] = from[before]; });
  return own.map(v => back[v]);
}
