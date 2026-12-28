// Turns a character (see gather.js) into a glTF 2.0 file, the format behind GLB and VRM.
import {compacted} from './simplify.js';
import {toFile} from './textures.js';

const KINDS = new Map([[Int8Array, 5120], [Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Uint32Array, 5125], [Float32Array, 5126]]);
const SIZES = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
const VERTICES = 34962, INDICES = 34963;
const FAINT = 1e-6; // metres: differences below this are left out of face shapes
const ONE = [0, 0, 0, 1];
const text = new TextEncoder();

const alike = (values, n) => values.every((v, i) => Math.abs(v - values[i % n]) < 1e-6);
const tidy = list => Array.from(list, v => Number(v.toFixed(7)) || 0);
const isOne = q => q.every((v, i) => Math.abs(v - ONE[i]) < 1e-7);

/** Weights as whole numbers of `full` that add up to exactly that, and joints that are 0 where there is no weight. */
function wholeWeights({joints, weights}, full, Joints) {
  const W = new (full > 255 ? Uint16Array : Uint8Array)(weights.length), J = new Joints(joints.length);
  for (let v = 0; v < weights.length; v += 4) {
    let left = full, most = v;
    for (let k = v; k < v + 4; k++) {
      left -= W[k] = Math.round(weights[k] * full);
      if (W[k] > W[most]) most = k;
    }
    W[most] += left;
    for (let k = v; k < v + 4; k++) J[k] = W[k] ? joints[k] : 0;
  }
  return [J, W];
}

function unitNormals(normals) {
  const out = new Float32Array(normals.length);
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    out.set(l > 1e-9 ? [normals[i] / l, normals[i + 1] / l, normals[i + 2] / l] : [0, 1, 0], i);
  }
  return out;
}

const colorBytes = (colors, n) => Uint8Array.from({length: n * 4}, (_, i) => (i % 4 === 3 ? 255 : Math.round(Math.min(1, colors[(i >> 2) * 3 + i % 4]) * 255)));

export class Gltf {
  /** squeeze: the module squeeze.js, for a file with meshopt compression and WebP pictures. */
  constructor(squeeze = null) {
    Object.assign(this, {squeeze, parts: [], length: 0, loose: 0, pictures: new Map(), used: new Set(), needed: new Set()});
    this.json = {asset: {version: '2.0', generator: 'Anybody'}, scene: 0, scenes: [], nodes: [], meshes: [], materials: [], textures: [], images: [], samplers: [],
      skins: [], animations: [], accessors: [], bufferViews: []};
  }

  add(list, entry) { return this.json[list].push(entry) - 1; }

  use(name, needed = false) { this.used.add(name); if (needed) this.needed.add(name); }

  /** Puts bytes into the file and returns where they start. */
  bytes(data) {
    const at = this.length, bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), gap = -bytes.length & 3;
    this.parts.push(bytes, new Uint8Array(gap));
    this.length += bytes.length + gap;
    return at;
  }

  view(data, target) { return this.add('bufferViews', {buffer: 0, byteOffset: this.bytes(data), byteLength: data.byteLength, ...(target ? {target} : {})}); }

  /**
   * Stores numbers and returns the start of an accessor: {bufferView, componentType, type, count}. role: what they are,
   * which decides how exact a small file keeps them.
   */
  store(values, type, role, target) {
    const count = values.length / SIZES[type];
    if (!this.squeeze) return {bufferView: this.view(values, target), componentType: KINDS.get(values.constructor), count, type};
    const {bytes, stride, mode, filter, componentType = KINDS.get(values.constructor), normalized} = this.squeeze.packed(values, SIZES[type], role);
    this.use('EXT_meshopt_compression', true);
    if (normalized && role !== 'turn') this.use('KHR_mesh_quantization', true);
    const byteLength = count * stride, own = {buffer: 0, byteOffset: this.bytes(bytes), byteLength: bytes.length, byteStride: stride, count, mode, ...(filter ? {filter} : {})};
    const view = {buffer: 1, byteOffset: this.loose, byteLength, ...(target === VERTICES ? {byteStride: stride} : {}), ...(target ? {target} : {}), extensions: {EXT_meshopt_compression: own}};
    this.loose += byteLength + (-byteLength & 3);
    return {bufferView: this.add('bufferViews', view), componentType, count, type, ...(normalized ? {normalized} : {}), stride};
  }

  accessor({stride, ...entry}, more = {}) { return this.add('accessors', {...entry, ...more}); }

  bounds(values, n) {
    const min = Array(n).fill(Infinity), max = Array(n).fill(-Infinity);
    for (let i = 0; i < values.length; i++) { min[i % n] = Math.min(min[i % n], values[i]); max[i % n] = Math.max(max[i % n], values[i]); }
    return {min, max};
  }

  /** Differences of a face shape. Most of them are zero, so the file lists the others, unless it is packed anyway. */
  difference(values, role, moved) {
    const bounds = role === 'move' ? this.bounds(values, 3) : {}, count = values.length / 3;
    if (!moved.length) return this.add('accessors', {componentType: 5126, count, type: 'VEC3', ...bounds});
    if (this.squeeze) return this.accessor(this.store(values, 'VEC3', role, VERTICES), bounds);
    const own = new Float32Array(moved.length * 3), Kind = count > 65535 ? Uint32Array : Uint16Array;
    moved.forEach((v, i) => own.set(values.subarray(v * 3, v * 3 + 3), i * 3));
    return this.add('accessors', {componentType: 5126, count, type: 'VEC3', ...bounds, sparse: {count: moved.length,
      indices: {bufferView: this.view(Kind.from(moved)), componentType: KINDS.get(Kind)}, values: {bufferView: this.view(own)}}});
  }

  /** The triangles of one material as a primitive with vertices of its own. */
  primitive(mesh, group, names, jointCount) {
    let indices = mesh.indices.slice(group.start, group.start + group.count);
    if (this.squeeze && this.json.materials[group.material].alphaMode !== 'BLEND') indices = this.squeeze.ordered(indices); // what is blended keeps its order
    const m = compacted({...mesh, indices, morphs: names.map(name => mesh.morphs.find(x => x.name === name))}), n = m.positions.length / 3;
    const store = (values, type, role, more) => this.accessor(this.store(values, type, role, VERTICES), more), attributes = {POSITION: store(m.positions, 'VEC3', 'place', this.bounds(m.positions, 3)),
      NORMAL: store(unitNormals(m.normals), 'VEC3', 'normal')};
    if (m.joints || this.json.materials[group.material].pbrMetallicRoughness.baseColorTexture) attributes.TEXCOORD_0 = store(m.uvs, 'VEC2', 'uv'); // objects of one colour do without
    if (m.colors) attributes.COLOR_0 = this.accessor({...this.store(colorBytes(m.colors, n), 'VEC4', 'color', VERTICES), normalized: true});
    if (m.joints) {
      const [J, W] = wholeWeights(m, this.squeeze ? 255 : 65535, jointCount > 256 ? Uint16Array : Uint8Array);
      attributes.JOINTS_0 = store(J, 'VEC4', 'joint');
      attributes.WEIGHTS_0 = this.accessor({...this.store(W, 'VEC4', 'weight', VERTICES), normalized: true});
    }
    const targets = m.morphs.map(({positions, normals}) => {
      const moved = [];
      for (let v = 0; v < n; v++) if ([0, 1, 2].some(k => Math.abs(positions[v * 3 + k]) > FAINT || Math.abs(normals[v * 3 + k]) > 1e-3)) moved.push(v);
      return {POSITION: this.difference(positions, 'move', moved), NORMAL: this.difference(normals, 'lean', moved)};
    });
    return {attributes, indices: this.accessor(this.store(n > 65535 ? m.indices : Uint16Array.from(m.indices), 'SCALAR', 'index', INDICES)), material: group.material, ...(targets.length ? {targets} : {})};
  }

  /** meshes that become one: several only for objects. */
  mesh(name, meshes, jointCount = 0) {
    const names = meshes[0].morphs.map(m => m.name);
    return this.add('meshes', {name, primitives: meshes.flatMap(m => m.groups.map(g => this.primitive(m, g, names, jointCount))),
      ...(names.length ? {extras: {targetNames: names}} : {})});
  }

  image({bytes, mime}, name) { return this.add('images', {name, mimeType: mime, bufferView: this.view(bytes)}); }

  /** Returns the number of the texture of a picture. */
  async texture(picture) {
    if (!this.pictures.has(picture)) {
      const small = Boolean(this.squeeze), file = await toFile(picture, {webp: small, quality: small ? .84 : .92}), source = this.image(file, picture.name), webp = file.mime === 'image/webp';
      if (!this.json.samplers.length) this.add('samplers', {magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497});
      if (webp) this.use('EXT_texture_webp', true);
      this.pictures.set(picture, this.add('textures', {name: picture.name, sampler: 0, ...(webp ? {extensions: {EXT_texture_webp: {source}}} : {source})}));
    }
    return this.pictures.get(picture);
  }

  async material(m) {
    const at = async picture => picture && {index: await this.texture(picture)}, orm = await at(m.ormMap), map = await at(m.map), normal = await at(m.normalMap), extensions = {};
    if (m.coat) extensions.KHR_materials_clearcoat = {clearcoatFactor: m.coat.amount, clearcoatRoughnessFactor: m.coat.roughness};
    if (m.sheen) extensions.KHR_materials_sheen = {sheenColorFactor: m.sheen.color.map(v => Math.min(1, v)), sheenRoughnessFactor: m.sheen.roughness};
    if (Math.abs(m.ior - 1.5) > .005) extensions.KHR_materials_ior = {ior: m.ior};
    if (m.specular < .995) extensions.KHR_materials_specular = {specularFactor: m.specular};
    const glow = m.emissive && Math.max(1, ...m.emissive);
    if (glow > 1) extensions.KHR_materials_emissive_strength = {emissiveStrength: glow};
    Object.keys(extensions).forEach(name => this.use(name));
    return this.add('materials', {name: m.name,
      pbrMetallicRoughness: {baseColorFactor: [...m.color.map(v => Math.min(1, v)), m.opacity], metallicFactor: m.metalness, roughnessFactor: m.roughness,
        ...(map ? {baseColorTexture: map} : {}), ...(orm ? {metallicRoughnessTexture: orm} : {})},
      ...(normal ? {normalTexture: normal} : {}), ...(orm ? {occlusionTexture: orm} : {}), ...(m.emissive ? {emissiveFactor: m.emissive.map(v => v / glow)} : {}),
      ...(m.alpha === 'mask' ? {alphaMode: 'MASK', alphaCutoff: m.cutoff} : m.alpha === 'blend' ? {alphaMode: 'BLEND'} : {}), ...(m.doubleSided ? {doubleSided: true} : {}),
      ...(Object.keys(extensions).length ? {extensions} : {})});
  }

  /**
   * Adds the whole character. root: the name of one node above everything, as people expect in a scene; if null, bones and
   * meshes stand side by side. gone: the size of objects that are not to be seen. Afterwards `bones`, `worn` and `things` hold the numbers of the nodes of its bones, meshes and objects.
   */
  async character(character, {root = character.name, gone = 0, pause = () => {}} = {}) {
    this.gone = gone;
    const {bones, meshes, materials, props, clips, credits, name} = character;
    for (const m of materials) { await this.material(m); await pause(); }
    this.bones = bones.map(({name, position, turn = ONE}) => this.add('nodes', {name, translation: tidy(position), ...(isOne(turn) ? {} : {rotation: tidy(turn)})}));
    const skin = bones.length ? this.add('skins', {name, joints: this.bones, skeleton: this.bones[0],
      inverseBindMatrices: this.accessor(this.store(Float32Array.from(bones.flatMap(b => b.inverseBind)), 'MAT4', 'matrix'))}) : undefined;
    this.worn = [];
    for (const m of meshes) {
      this.worn.push(this.add('nodes', {name: m.name, mesh: this.mesh(m.name, [m], bones.length), ...(m.joints ? {skin} : {})}));
      await pause();
    }
    this.things = props.map(p => this.add('nodes', {name: p.name, mesh: this.mesh(p.name, p.meshes), translation: tidy(p.position), rotation: tidy(p.turn), scale: p.shown ? tidy(p.size) : Array(3).fill(gone)}));
    const {nodes} = this.json, top = [], hang = (node, parent) => (parent === undefined ? top : nodes[parent].children ??= []).push(node);
    bones.forEach((b, i) => hang(this.bones[i], this.bones[b.parent]));
    this.worn.forEach(node => hang(node));
    props.forEach((p, i) => hang(this.things[i], p.within >= 0 ? this.things[p.within] : this.bones[p.bone]));
    this.add('scenes', {name, nodes: root ? [this.add('nodes', {name: root, children: top})] : top});
    const moving = [...new Set(clips.flatMap(c => Object.keys(c.turns).map(Number)))].sort((a, b) => a - b);
    for (const clip of clips) { this.clip(clip, character, moving); await pause(); }
    Object.assign(this.json.asset, {copyright: credits.join('; '), extras: {credits}});
  }

  /** moving: the bones that any clip turns. Each clip says where they are, or one would leave them for the next as they were. */
  clip({name, times, hips, turns, props}, character, moving) {
    const {bones} = character, n = times.length, tracks = {place: [], turn: [], size: []};
    const track = (kind, path, node, values, size) => tracks[kind].push({node, path, values: n > 1 && alike(values, size) ? values.slice(0, size) : values});
    track('place', 'translation', this.bones[bones.findIndex(b => b.role === 'hips')], hips, 3);
    for (const i of moving) track('turn', 'rotation', this.bones[i], turns[i] ?? Float32Array.from(bones[i].turn ?? ONE), 4);
    this.things.forEach((node, i) => {
      const own = props.find(p => p.prop === i);
      if (own) { track('place', 'translation', node, own.positions, 3); track('turn', 'rotation', node, own.turns, 4); }
      track('size', 'scale', node, (own?.sizes ?? new Float32Array(3)).map(v => Math.max(v, this.gone)), 3);
    });
    const input = this.accessor(this.store(times, 'SCALAR', 'time'), this.bounds(times, 1)), start = this.accessor(this.store(times.slice(0, 1), 'SCALAR', 'time'), {min: [0], max: [0]});
    const channels = [], samplers = [];
    for (const [kind, type, list] of [['place', 'VEC3', tracks.place], ['turn', 'VEC4', tracks.turn], ['size', 'VEC3', tracks.size]]) {
      if (!list.length) continue;
      const all = new Float32Array(list.reduce((sum, t) => sum + t.values.length, 0)); // one block for all tracks of a kind
      let at = 0;
      for (const t of list) { all.set(t.values, at); at += t.values.length; }
      const {stride = SIZES[type] * 4, ...stored} = this.store(all, type, kind);
      let byteOffset = 0;
      for (const {node, path, values} of list) {
        const count = values.length / SIZES[type], output = this.accessor({...stored, byteOffset, count});
        samplers.push({input: count > 1 ? input : start, output});
        channels.push({sampler: samplers.length - 1, target: {node, path}});
        byteOffset += count * stride;
      }
    }
    this.add('animations', {name, channels, samplers});
  }

  /** The finished file. */
  file() {
    const {json, used, needed} = this, buffers = [{byteLength: this.length}];
    if (this.loose) buffers.push({byteLength: this.loose, extensions: {EXT_meshopt_compression: {fallback: true}}});
    const whole = {...Object.fromEntries(Object.entries(json).filter(([, v]) => !Array.isArray(v) || v.length)), buffers,
      ...(used.size ? {extensionsUsed: [...used]} : {}), ...(needed.size ? {extensionsRequired: [...needed]} : {})};
    const head = text.encode(JSON.stringify(whole)), gap = -head.length & 3, size = 28 + head.length + gap + this.length;
    const out = new Uint8Array(size), view = new DataView(out.buffer);
    [0x46546c67, 2, size, head.length + gap, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
    out.set(head, 20);
    out.fill(32, 20 + head.length, 20 + head.length + gap);
    let at = 20 + head.length + gap;
    view.setUint32(at, this.length, true);
    view.setUint32(at + 4, 0x4e4942, true);
    at += 8;
    for (const part of this.parts) { out.set(part, at); at += part.length; }
    return out;
  }
}
