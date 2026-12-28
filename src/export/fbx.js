// Writes a character from gather.js as a binary FBX 7.4 file, with its pictures as files beside it.
//
// Vertices, bones and clusters are taken over as they are: a cluster's TransformLink is where its bone was when the
// vertices were made (the inverse of `inverseBind`), the bones themselves stand in their rest pose. Every movement is an
// animation stack with a key on every frame, exactly 1/30 s apart: Unreal refuses clips that end between two frames.
import {angles, bestOrder} from './euler.js';
import {real, titled, toBytes} from './fbx-file.js';
import {unique} from './names.js';
import {matrix, product, restPlaces, still, turned, times} from './pose.js';
import {altered, greenDown, shown, toFile} from './textures.js';

const TICKS = 46186158000 / 30; // FBX counts time in these, here one frame
const BEHIND = 2e-4; // metres from a surface to its own back side; without it traced light would speckle both
const GONE = 1e-4; // the size of an object that is not there; 0 would leave programs without a way back
const ONE = [0, 0, 0, 1], breath = () => new Promise(next => setTimeout(next));

/** What a file measures in: `unit` 'm' or 'cm', `up` 'y' (facing +z) or 'z' (facing -y, as Unreal reads it without turning anything). */
function space(unit, up) {
  const k = unit === 'm' ? 1 : 100, point = up === 'z' ? ([x, y, z]) => [x, -z, y] : ([x, y, z]) => [x, y, z], turn = matrix(up === 'z' ? [Math.SQRT1_2, 0, 0, Math.SQRT1_2] : ONE);
  const back = matrix(up === 'z' ? [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] : ONE);
  return {
    place: p => point(p).map(v => v * k), way: point, turn: q => [...point(q), q[3]], size: ([x, y, z]) => (up === 'z' ? [x, z, y] : [x, y, z]),
    /** A track of n numbers per frame, changed frame by frame. */
    track(values, n, change) {
      const out = new Float32Array(values.length);
      for (let i = 0; i < values.length; i += n) out.set(change(values.subarray(i, i + n)), i);
      return out;
    },
    matrix(m) {
      const out = product(product(turn, m), back);
      for (let i = 12; i < 15; i++) out[i] *= k;
      return out;
    }
  };
}

/** The inverse of a matrix that only turns and moves. */
function undone(m) {
  const t = [m[12], m[13], m[14]], row = i => -(m[i * 4] * t[0] + m[i * 4 + 1] * t[1] + m[i * 4 + 2] * t[2]);
  return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, row(0), row(1), row(2), 1];
}

const doubles = list => Float64Array.from(list), P = (name, type, label, flags, ...values) => ['P', [name, type, label, flags, ...values]];
const list = (...rows) => ['Properties70', [], rows];
const vector = (name, v, flags = '') => P(name, name.startsWith('Lcl') ? name : 'Vector3D', name.startsWith('Lcl') ? '' : 'Vector', flags, ...v.map(real));
const color = (name, v) => P(name, 'Color', '', 'A', ...v.map(real)), amount = (name, v) => P(name, 'Number', '', 'A', real(v));
const double = (name, v) => P(name, 'double', 'Number', '', real(v)), whole = (name, v) => P(name, 'int', 'Integer', '', v), choice = (name, v) => P(name, 'enum', '', '', v);
const yes = (name, v) => P(name, 'bool', '', '', v ? 1 : 0), time = (name, frames) => P(name, 'KTime', 'Time', '', BigInt(frames * TICKS)), words = (name, v) => P(name, 'KString', '', '', v);

/** What programs assume of an object that does not say otherwise. */
const USUAL = {
  Model: ['FbxNode', [choice('RotationOrder', 0), yes('RotationActive', false), choice('InheritType', 1), vector('RotationOffset', [0, 0, 0]), vector('RotationPivot', [0, 0, 0]), vector('ScalingOffset', [0, 0, 0]),
    vector('ScalingPivot', [0, 0, 0]), vector('PreRotation', [0, 0, 0]), vector('PostRotation', [0, 0, 0]), vector('GeometricTranslation', [0, 0, 0]), vector('GeometricRotation', [0, 0, 0]), vector('GeometricScaling', [1, 1, 1]),
    yes('Show', true), yes('NegativePercentShapeSupport', true), whole('DefaultAttributeIndex', -1), vector('Lcl Translation', [0, 0, 0], 'A'), vector('Lcl Rotation', [0, 0, 0], 'A'), vector('Lcl Scaling', [1, 1, 1], 'A'),
    P('Visibility', 'Visibility', '', 'A', real(1)), P('Visibility Inheritance', 'Visibility Inheritance', '', '', 1)]],
  Geometry: ['FbxMesh', [P('Color', 'ColorRGB', 'Color', '', real(.8), real(.8), real(.8)), vector('BBoxMin', [0, 0, 0]), vector('BBoxMax', [0, 0, 0]), yes('Primary Visibility', true), yes('Casts Shadows', true), yes('Receive Shadows', true)]],
  Material: ['FbxSurfacePhong', [words('ShadingModel', 'Phong'), yes('MultiLayer', false), color('EmissiveColor', [0, 0, 0]), amount('EmissiveFactor', 1), color('AmbientColor', [.2, .2, .2]), amount('AmbientFactor', 1), color('DiffuseColor', [.8, .8, .8]),
    amount('DiffuseFactor', 1), color('TransparentColor', [0, 0, 0]), amount('TransparencyFactor', 0), color('SpecularColor', [.2, .2, .2]), amount('SpecularFactor', 1), amount('ShininessExponent', 20), color('ReflectionColor', [0, 0, 0]), amount('ReflectionFactor', 1)]],
  Texture: ['FbxFileTexture', [choice('TextureTypeUse', 0), P('Texture alpha', 'Number', '', 'A', real(1)), choice('CurrentMappingType', 0), choice('WrapModeU', 0), choice('WrapModeV', 0), yes('UVSwap', false), yes('PremultiplyAlpha', true),
    vector('Translation', [0, 0, 0], 'A'), vector('Rotation', [0, 0, 0], 'A'), vector('Scaling', [1, 1, 1], 'A'), choice('CurrentTextureBlendMode', 1), words('UVSet', 'default'), yes('UseMaterial', false), yes('UseMipMap', false)]],
  AnimationStack: ['FbxAnimStack', [words('Description', ''), time('LocalStart', 0), time('LocalStop', 0), time('ReferenceStart', 0), time('ReferenceStop', 0)]],
  AnimationLayer: ['FbxAnimLayer', [amount('Weight', 100), yes('Mute', false), yes('Solo', false), yes('Lock', false), choice('BlendMode', 0), choice('RotationAccumulationMode', 0), choice('ScaleAccumulationMode', 0)]],
  AnimationCurveNode: ['FbxAnimCurveNode', [P('d', 'Compound', '', '')]]
};

/** Collects the objects of the file and what belongs to what. */
class Scene {
  objects = [];
  links = [];
  last = 1000000n;

  /** Returns the new object's number. */
  add(type, name, kind, nodes, what = type) {
    const id = ++this.last;
    this.objects.push([type, [id, titled(name, what), kind], nodes]);
    return id;
  }
  /** `child` belongs to `parent` (0n: the whole scene), or feeds one of its properties. */
  link(child, parent, property) { this.links.push(['C', property ? ['OP', child, parent, property] : ['OO', child, parent]]); }

  definitions() {
    const count = new Map([['GlobalSettings', 1]]);
    for (const [type] of this.objects) count.set(type, (count.get(type) ?? 0) + 1);
    return ['Definitions', [], [['Version', [100]], ['Count', [this.objects.length + 1]], ...[...count].map(([type, n]) =>
      ['ObjectType', [type], [['Count', [n]], ...(USUAL[type] ? [['PropertyTemplate', [USUAL[type][0]], [list(...USUAL[type][1])]]] : [])]])]];
  }
}

/** Gives every triangle whose material shows both sides a second one that faces the other way, for engines that draw one side only. */
function withBacks(mesh, materials) {
  if (!mesh.groups.some(g => materials[g.material].doubleSided)) return mesh;
  const n = mesh.positions.length / 3, twin = new Map(), from = [], indices = [], groups = [];
  for (const {start, count, material} of mesh.groups) {
    const begin = indices.length;
    for (let t = start; t < start + count; t += 3) {
      const corners = [0, 1, 2].map(k => mesh.indices[t + k]);
      if (materials[material].doubleSided) {
        for (const v of corners) if (!twin.has(v)) { twin.set(v, n + from.length); from.push(v); }
        indices.push(...[corners[0], corners[2], corners[1]].map(v => twin.get(v)));
      }
      indices.push(...corners);
    }
    groups.push({start: begin, count: indices.length - begin, material});
  }
  const more = (a, size, sign = 1) => {
    if (!a) return a;
    const out = new a.constructor(a.length + from.length * size);
    out.set(a);
    from.forEach((v, i) => { for (let k = 0; k < size; k++) out[a.length + i * size + k] = sign * a[v * size + k]; });
    return out;
  };
  const positions = more(mesh.positions, 3);
  from.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[(n + i) * 3 + k] -= BEHIND * mesh.normals[v * 3 + k]; });
  return {...mesh, indices: Uint32Array.from(indices), groups, positions, normals: more(mesh.normals, 3, -1), uvs: more(mesh.uvs, 2),
    joints: more(mesh.joints, 4), weights: more(mesh.weights, 4), morphs: mesh.morphs.map(m => ({...m, positions: more(m.positions, 3), normals: more(m.normals, 3, -1)}))};
}

/** Vertices that only differ in their place on the picture count as one: {of: number of each, first: a vertex for each}. */
function welded({positions: P, normals: N, joints, weights, morphs}) {
  const of = new Int32Array(P.length / 3), first = [], seen = new Map(), close = (a, i, j, size, most) => { for (let k = 0; k < size; k++) if (Math.abs(a[i * size + k] - a[j * size + k]) > most) return false; return true; };
  for (let v = 0; v < of.length; v++) {
    const key = `${P[v * 3]} ${P[v * 3 + 1]} ${P[v * 3 + 2]}`, others = seen.get(key) ?? [];
    let same = others.find(i => close(N, first[i], v, 3, 1e-3) && (!joints || (close(joints, first[i], v, 4, 0) && close(weights, first[i], v, 4, 1e-4))) &&
      morphs.every(m => close(m.positions, first[i], v, 3, 1e-6) && close(m.normals, first[i], v, 3, 1e-3)));
    if (same === undefined) {
      same = first.push(v) - 1;
      seen.set(key, [...others, same]);
    }
    of[v] = same;
  }
  return {of, first};
}

/** The numbers of a character for one FBX file. Options as for writeFbx(). */
class Writer {
  constructor(character, {unit, up, objects, backs}) {
    Object.assign(this, {character, objects, backs, to: space(unit, up), scene: new Scene(), pose: [], materials: new Map(), shapes: []});
    this.rest = restPlaces(character.bones);
  }

  /** A node of the scene. order: how its turns follow each other. */
  model(name, kind, parent, {position = [0, 0, 0], turn = ONE, size = [1, 1, 1], order = 0} = {}) {
    const id = this.scene.add('Model', name, kind, [['Version', [232]], list(...(order ? [choice('RotationOrder', order), yes('RotationActive', true)] : []), choice('InheritType', 1), whole('DefaultAttributeIndex', 0),
      vector('Lcl Translation', this.to.place(position), 'A'), vector('Lcl Rotation', [...angles(this.to.turn(turn), order)], 'A'), vector('Lcl Scaling', this.to.size(size), 'A')), ['Shading', [true]], ['Culling', ['CullingOff']]]);
    this.scene.link(id, parent);
    return id;
  }

  limb(name, parent, at) {
    const id = this.model(name, 'LimbNode', parent, at);
    this.scene.link(this.scene.add('NodeAttribute', name, 'LimbNode', [list(double('Size', 1)), ['TypeFlags', ['Skeleton']]]), id);
    return id;
  }

  bones(plan) {
    this.nodes = [];
    this.character.bones.forEach(({name, parent, position, inverseBind}, i) => {
      this.nodes.push(this.limb(name, parent < 0 ? 0n : this.nodes[parent], {position, order: plan.bones[i]}));
      this.pose.push([this.nodes[i], this.to.matrix(undone(inverseBind))]);
    });
  }

  /** The corners, their normals and places on the picture, and which material each triangle has. */
  geometry(mesh, name) {
    const {positions, normals, uvs, indices, groups} = mesh, {of, first} = welded(mesh), {to} = this, n = indices.length, used = [...new Set(groups.map(g => g.material))];
    const corners = new Int32Array(n), N = new Float64Array(n * 3), points = new Float64Array(first.length * 3), at = (a, v, size) => a.subarray(v * size, v * size + size);
    first.forEach((v, i) => points.set(to.place(at(positions, v, 3)).map(Math.fround), i * 3));
    const ways = to.track(normals, 3, to.way);
    for (let i = 0; i < n; i++) {
      const v = of[indices[i]];
      corners[i] = i % 3 === 2 ? ~v : v; // the last corner of a triangle is marked like this
      N.set(at(ways, indices[i], 3), i * 3);
    }
    const which = new Int32Array(n / 3);
    for (const {start, count, material} of groups) which.fill(used.indexOf(material), start / 3, (start + count) / 3);
    const layer = (type, version, mapping, reference, ...data) => [type, [0], [['Version', [version]], ['Name', [type === 'LayerElementUV' ? 'UVMap' : '']], ['MappingInformationType', [mapping]], ['ReferenceInformationType', [reference]], ...data]];
    const layers = [
      layer('LayerElementNormal', 101, 'ByPolygonVertex', 'Direct', ['Normals', [N]]),
      layer('LayerElementSmoothing', 102, 'ByPolygon', 'Direct', ['Smoothing', [new Int32Array(n / 3).fill(1)]]), // Unreal warns without it
      layer('LayerElementUV', 101, 'ByPolygonVertex', 'IndexToDirect', ['UV', [Float64Array.from(uvs, (v, i) => (i % 2 ? 1 - v : v))]], ['UVIndex', [Int32Array.from(indices)]]),
      used.length > 1 ? layer('LayerElementMaterial', 101, 'ByPolygon', 'IndexToDirect', ['Materials', [which]]) : layer('LayerElementMaterial', 101, 'AllSame', 'IndexToDirect', ['Materials', [new Int32Array(1)]])
    ];
    const id = this.scene.add('Geometry', name, 'Mesh', [['Properties70', [], []], ['GeometryVersion', [124]], ['Vertices', [points]], ['PolygonVertexIndex', [corners]], ...layers,
      ['Layer', [0], [['Version', [100]], ...layers.map(([type]) => ['LayerElement', [], [['Type', [type]], ['TypedIndex', [0]]]])]]]);
    return {id, first, used};
  }

  /** Face shapes: what moves how far. Programs show each as a slider with its name. */
  faces(mesh, name, {id, first}) {
    const {scene, to} = this;
    if (!mesh.morphs.length) return;
    const deformer = scene.add('Deformer', `${name}_Shapes`, 'BlendShape', [['Version', [100]]]);
    scene.link(deformer, id);
    for (const morph of mesh.morphs) {
      const moved = [], at = [], turns = [];
      first.forEach((v, i) => {
        const d = morph.positions.subarray(v * 3, v * 3 + 3), t = morph.normals.subarray(v * 3, v * 3 + 3);
        if (Math.hypot(...d) < 1e-6 && Math.hypot(...t) < 1e-3) return;
        moved.push(i);
        at.push(...to.place(d).map(Math.fround));
        turns.push(...to.way(t));
      });
      const channel = scene.add('Deformer', morph.name, 'BlendShapeChannel', [['Version', [100]], list(amount('DeformPercent', 0)), ['DeformPercent', [real(0)]], ['FullWeights', [doubles([100])]]], 'SubDeformer');
      const shape = scene.add('Geometry', morph.name, 'Shape', [['Version', [100]], ['Indexes', [Int32Array.from(moved)]], ['Vertices', [doubles(at)]], ['Normals', [doubles(turns)]]]);
      scene.link(channel, deformer);
      scene.link(shape, channel);
      this.shapes.push({name: morph.name, channel});
    }
  }

  /** Ties a mesh to its bones. links: for every bone in use {node, name, inverse}: `inverse` takes the vertices to it. */
  skin(name, {id, first}, {joints, weights}, links) {
    const {scene} = this, held = new Map(), skin = scene.add('Deformer', name, 'Skin', [['Version', [101]], ['Link_DeformAcuracy', [real(50)]], ['SkinningType', ['Linear']]]);
    scene.link(skin, id);
    first.forEach((v, i) => { for (let k = v * 4; k < v * 4 + 4; k++) if (weights[k]) { const own = held.get(joints[k]) ?? held.set(joints[k], [[], []]).get(joints[k]); own[0].push(i); own[1].push(weights[k]); } });
    for (const [bone, [indexes, shares]] of [...held].sort((a, b) => a[0] - b[0])) {
      const {node, name: called, inverse} = links[bone], cluster = scene.add('Deformer', called, 'Cluster', [['Version', [100]], ['UserData', ['', '']], ['Indexes', [Int32Array.from(indexes)]], ['Weights', [doubles(shares)]],
        ['Transform', [doubles(this.to.matrix(inverse))]], ['TransformLink', [doubles(this.to.matrix(undone(inverse)))]]], 'SubDeformer');
      scene.link(cluster, skin);
      scene.link(node, cluster);
    }
  }

  /** A mesh with all that belongs to it, on a node of its own or on `node`. links as for skin(). */
  mesh(mesh, name, links = null, node = this.model(name, 'Mesh', 0n)) {
    const full = this.backs ? withBacks(mesh, this.character.materials) : mesh, made = this.geometry(full, name);
    this.scene.link(made.id, node);
    for (const m of made.used) this.scene.link(this.materials.get(m), node);
    if (links) this.skin(name, made, full, links);
    this.faces(full, name, made);
    this.pose.push([node, matrix(ONE)]);
  }

  /** The things people sit on and hold: as nodes that can be taken away, or as bones with a mesh on them:
   *  Unreal makes one skinned mesh of all, and Blender leaves out the movements of nodes that hang on a bone. */
  things(plan, meshes) {
    const {character: {props}} = this, world = [];
    this.props = [];
    props.forEach((prop, i) => {
      const {name, bone, within, position, turn, shown: always} = prop, skinned = this.objects === 'bones', size = skinned || prop.size.some(v => v < .01) ? [1, 1, 1] : prop.size;
      const parent = within >= 0 ? this.props[within] : bone >= 0 ? this.nodes[bone] : skinned && this.character.bones[0].kind === 'root' ? this.nodes[0] : 0n, at = {position, turn, size: skinned || always ? size : size.map(() => GONE), order: plan.props[i]};
      const node = skinned ? this.limb(name, parent, at) : this.model(name, meshes ? 'Mesh' : 'Null', parent, at), up = within >= 0 ? world[within] : {turn: ONE, position: this.rest[bone] ?? [0, 0, 0], size: [1, 1, 1]};
      this.props.push(node);
      const moved = turned(up.turn, position.map((v, k) => v * up.size[k])), stands = {turn: times(up.turn, turn), position: moved.map((v, k) => v + up.position[k]), size: size.map((v, k) => v * up.size[k])};
      world.push(stands);
      if (skinned) this.pose.push([node, this.to.matrix(matrix(stands.turn, stands.position))]);
      if (!meshes) return;
      const whole = together(prop.meshes);
      if (!skinned) { this.mesh(whole, name, null, node); this.pose.pop(); return; }
      // Its vertices where they are in the world, held by its own bone alone.
      const {track} = this.to, n = whole.positions.length / 3, set = {...whole, positions: track(whole.positions, 3, p => turned(stands.turn, p).map((v, k) => v + stands.position[k])),
        normals: track(whole.normals, 3, d => turned(stands.turn, d)),
        joints: new Uint16Array(n * 4), weights: Float32Array.from({length: n * 4}, (_, k) => (k % 4 ? 0 : 1))};
      this.mesh(set, `${name}_Mesh`, [{node, name, inverse: undone(matrix(stands.turn, stands.position))}]);
    });
  }

  /** One movement. It says something about every bone and object that any movement moves, or programs would leave those as the last one had them. */
  clip(clip, plan, blinks) {
    const {scene, to, character: {bones, props}} = this, frames = clip.times.length, end = frames - 1, span = [['LocalStart', 0], ['LocalStop', end], ['ReferenceStart', 0], ['ReferenceStop', end]].map(([n, f]) => time(n, f));
    const stack = scene.add('AnimationStack', clip.name, '', [list(...span)], 'AnimStack'), layer = scene.add('AnimationLayer', 'BaseLayer', '', [], 'AnimLayer');
    scene.link(layer, stack);
    const always = BigInt64Array.from({length: frames}, (_, f) => BigInt(f * TICKS)), ends = BigInt64Array.from([0, end], f => BigInt(f * TICKS));
    const curve = values => { // one number over time
      const same = still(values, 1, 1e-6 * Math.max(1, Math.abs(values[0]))), keys = same ? ends : always;
      return scene.add('AnimationCurve', '', '', [['Default', [real(values[0])]], ['KeyVer', [4008]], ['KeyTime', [keys]], ['KeyValueFloat', [same ? new Float32Array(2).fill(values[0]) : values]],
        ['KeyAttrFlags', [Int32Array.of(4)]], ['KeyAttrDataFloat', [new Float32Array(4)]], ['KeyAttrRefCount', [Int32Array.of(keys.length)]]], 'AnimCurve'); // 4: straight from key to key
    };
    const drive = (node, property, short, values, names) => {
      const parts = names.map((_, k) => values.filter((_, i) => i % names.length === k)), id = scene.add('AnimationCurveNode', short, '', [list(...names.map((name, k) => amount(`d|${name}`, parts[k][0])))], 'AnimCurveNode');
      scene.link(id, layer);
      scene.link(id, node, property);
      parts.forEach((v, k) => scene.link(curve(v), id, `d|${names[k]}`));
    }, XYZ = ['X', 'Y', 'Z'];
    const rests = Float32Array.from({length: frames * 4}, (_, i) => (i % 4 === 3 ? 1 : 0));
    drive(this.nodes[bones.findIndex(b => b.role === 'hips')], 'Lcl Translation', 'T', to.track(clip.hips, 3, to.place), XYZ);
    for (const i of plan.moving) drive(this.nodes[i], 'Lcl Rotation', 'R', angles(clip.turns[i] ? to.track(clip.turns[i], 4, to.turn) : rests, plan.bones[i]), XYZ);
    props.forEach((_, i) => {
      const used = clip.props.find(p => p.prop === i), node = this.props[i];
      drive(node, 'Lcl Scaling', 'S', used ? to.track(used.sizes, 3, s => to.size(s).map(v => Math.max(v, GONE))) : new Float32Array(frames * 3).fill(GONE), XYZ);
      if (!used) return;
      drive(node, 'Lcl Translation', 'T', to.track(used.positions, 3, to.place), XYZ);
      drive(node, 'Lcl Rotation', 'R', angles(to.track(used.turns, 4, to.turn), plan.props[i]), XYZ);
    });
    if (blinks) for (const {name, channel} of this.shapes) if (name === 'blink') drive(channel, 'DeformPercent', 'DeformPercent', blinking(frames), ['DeformPercent']);
  }
}

/** How far the lids are shut in each frame, 0..100: now and then for a moment, never where the clip begins or ends. */
function blinking(frames) {
  const out = new Float32Array(frames), SHUT = [30, 90, 100, 70, 35, 10];
  for (let f = 36, i = 0; f < frames - 12; f += [105, 78, 126][i++ % 3]) SHUT.forEach((v, k) => { out[f + k] = v; });
  return out;
}

/** The meshes of one object as one. */
function together(meshes) {
  const sum = (key, Type) => { const out = new Type(meshes.reduce((n, m) => n + m[key].length, 0)); let at = 0; for (const m of meshes) { out.set(m[key], at); at += m[key].length; } return out; };
  const indices = sum('indices', Uint32Array), groups = [];
  let vertices = 0, start = 0;
  for (const m of meshes) {
    for (let i = 0; i < m.indices.length; i++) indices[start + i] += vertices;
    groups.push(...m.groups.map(g => ({...g, start: g.start + start})));
    vertices += m.positions.length / 3;
    start += m.indices.length;
  }
  return {positions: sum('positions', Float32Array), normals: sum('normals', Float32Array), uvs: sum('uvs', Float32Array), indices, groups, joints: null, weights: null, morphs: []};
}

/** Pictures as files, each once. The colour of a material goes into its picture: programs show either one or the other. */
class Pictures {
  constructor(down, smooth) { Object.assign(this, {down, smooth, name: unique(), files: [], masks: {}, known: new Map()}); }

  async file(picture, kind, tint, title) {
    const key = JSON.stringify([kind, ...tint]), own = this.known.get(picture) ?? this.known.set(picture, new Map()).get(picture);
    if (!own.has(key)) own.set(key, (async () => {
      const table = tint.map(t => Uint8ClampedArray.from({length: 256}, (_, i) => { const c = i / 255; return 255 * shown(t * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); }));
      const plain = tint.every(t => t > .999), name = this.name(own.size || kind === 'mask' ? title : picture.name);
      const made = kind === 'normal' && this.down ? greenDown(picture) : kind === 'mask' ? smoothness(picture, tint, name) : plain ? picture : altered(picture, data => { for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] = table[k][data[i + k]]; });
      const {bytes, extension} = await toFile(made), path = `Textures/${name}.${extension}`;
      this.files.push({path, bytes});
      return {name, path};
    })());
    return own.get(key);
  }
}

/** The picture of occlusion, roughness and metalness as Unity reads it: metalness in red, occlusion in green, smoothness in alpha. */
function smoothness(picture, [, roughness, metalness], name) {
  const {width, height} = picture, {data} = picture.canvas.getContext('2d').getImageData(0, 0, width, height);
  for (let i = 0; i < data.length; i += 4) data.set([data[i + 2] * metalness, data[i], 0, 255 - data[i + 1] * roughness], i);
  return {name, width, height, pixels: data};
}

/** How rough and how metallic a material is on the whole, with its picture counted in. */
function average({roughness, metalness, ormMap}) {
  if (!ormMap) return {rough: roughness, metal: metalness};
  const {data} = ormMap.canvas.getContext('2d').getImageData(0, 0, ormMap.width, ormMap.height), step = 4 * Math.max(1, Math.round(data.length / 4 / 4096)), sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += step) { sum[0] += data[i + 1]; sum[1] += data[i + 2]; sum[2] += 255; }
  return {rough: roughness * sum[0] / sum[2], metal: metalness * sum[1] / sum[2]};
}

/** Materials the old way (Phong), which every program understands: colour, normals, shine and see-through parts. */
async function paint(writer, pictures) {
  const {scene, character: {materials}} = writer, textures = new Map();
  const texture = async (picture, kind, tint, title) => {
    const {name, path} = await pictures.file(picture, kind, tint, title);
    if (!textures.has(path)) {
      const id = scene.add('Texture', name, '', [['Type', ['TextureVideoClip']], ['Version', [202]], ['TextureName', [titled(name, 'Texture')]], list(words('UVSet', 'UVMap'), yes('UseMaterial', true)),
        ['Media', [titled(name, 'Video')]], ['FileName', [path]], ['RelativeFilename', [path]], ['ModelUVTranslation', [real(0), real(0)]], ['ModelUVScaling', [real(1), real(1)]], ['Texture_Alpha_Source', ['Alpha_Black']], ['Cropping', [0, 0, 0, 0]]]);
      scene.link(scene.add('Video', name, 'Clip', [['Type', ['Clip']], list(P('Path', 'KString', 'XRefUrl', '', path)), ['UseMipMap', [0]], ['Filename', [path]], ['RelativeFilename', [path]]]), id);
      textures.set(path, id);
    }
    return textures.get(path);
  };
  for (const [i, m] of materials.entries()) {
    const tint = m.color.map((c, k) => c * (m.shade?.[k] ?? 1)), {rough, metal} = average(m), shine = (1 - rough) ** 2 * 100, clear = m.alpha !== 'opaque' && m.map, glass = m.map ? 0 : 1 - m.opacity, body = m.map ? [1, 1, 1] : tint, glow = m.emissive ?? [0, 0, 0];
    const id = scene.add('Material', m.name, '', [['Version', [102]], ['ShadingModel', ['phong']], ['MultiLayer', [0]], list(
      color('EmissiveColor', glow), amount('EmissiveFactor', 1), color('AmbientColor', [0, 0, 0]), amount('AmbientFactor', 0), color('DiffuseColor', body), amount('DiffuseFactor', 1), color('TransparentColor', clear || glass ? [1, 1, 1] : [0, 0, 0]), amount('TransparencyFactor', clear ? 1 : glass),
      color('SpecularColor', [1, 1, 1]), amount('SpecularFactor', .25 * (m.specular ?? 1)), amount('ShininessExponent', shine), color('ReflectionColor', [1, 1, 1]), amount('ReflectionFactor', metal),
      // The same once more under the names that Unity looks for.
      vector('Emissive', glow), vector('Ambient', [0, 0, 0]), vector('Diffuse', body), vector('Specular', [1, 1, 1]), double('Shininess', shine), double('Opacity', 1 - glass), double('Reflectivity', metal))]);
    writer.materials.set(i, id);
    if (m.map) {
      const map = await texture(m.map, 'color', tint, `${m.name}_Color`);
      scene.link(map, id, 'DiffuseColor');
      if (clear) scene.link(map, id, 'TransparentColor');
    }
    if (m.normalMap) scene.link(await texture(m.normalMap, 'normal', [1, 1, 1], `${m.name}_Normal`), id, 'NormalMap');
    // Beside the file, as Phong has no place for it.
    if (m.ormMap) pictures.masks[m.name] = (await (pictures.smooth ? pictures.file(m.ormMap, 'mask', [1, m.roughness, m.metalness], `${m.name}_Mask`) : pictures.file(m.ormMap, 'orm', [1, 1, 1], `${m.name}_ORM`))).path;
  }
}

const plans = new WeakMap(); // a character may go into many files, which have to agree
/** What all movements of a character need: `moving`: the bones they turn; for bones and objects, which order of turns suits them. */
function planOf(character, to) {
  if (!plans.has(character)) {
    const {bones, props, clips} = character, best = tracks => (tracks.length ? bestOrder(tracks.map(t => to.track(t, 4, to.turn))) : 0);
    plans.set(character, {moving: bones.map((_, i) => i).filter(i => clips.some(c => c.turns[i])), bones: bones.map((_, i) => best(clips.map(c => c.turns[i]).filter(Boolean))),
      props: props.map((_, i) => best(clips.flatMap(c => c.props.filter(p => p.prop === i).map(p => p.turns))))});
  }
  return plans.get(character);
}

/**
 * unit: 'm' or 'cm'. up: 'y' or 'z'. meshes: false writes bones and movements only. clips: which of the character's movements.
 * objects: 'nodes' hangs the things people hold on their bones, 'bones' makes them parts of the skinned mesh. backs: gives
 * two-sided cloth and hair real back sides. down: normal maps with green pointing down, as in Unreal and 3ds Max.
 * smooth: writes the pictures of roughness as Unity's masks. blink: lets the person blink in every movement.
 * Returns {file: Uint8Array, textures: [{path, bytes}], masks: {name of a material: path of its picture of roughness}}.
 */
export async function writeFbx(character, {unit = 'cm', up = 'y', meshes = true, clips = character.clips, objects = 'nodes', backs = false, down = false, smooth = false, blink = false, signal = null} = {}) {
  const writer = new Writer(character, {unit, up, objects, backs}), {scene, to} = writer, pictures = new Pictures(down, smooth), plan = planOf(character, to), {bones} = character;
  const next = async () => { signal?.throwIfAborted(); await breath(); };
  if (meshes) await paint(writer, pictures);
  await next();
  writer.bones(plan);
  if (meshes) {
    const links = bones.map((b, i) => ({node: writer.nodes[i], name: b.name, inverse: b.inverseBind}));
    for (const mesh of character.meshes) { writer.mesh(mesh, mesh.name, links); await next(); }
  }
  writer.things(plan, meshes);
  scene.add('Pose', 'BindPose', 'BindPose', [['Type', ['BindPose']], ['Version', [100]], ['NbPoseNodes', [writer.pose.length]], ...writer.pose.map(([node, m]) => ['PoseNode', [], [['Node', [node]], ['Matrix', [doubles(m)]]]])]);
  for (const clip of clips) { writer.clip(clip, plan, blink); await next(); }

  const longest = Math.max(0, ...clips.map(c => c.times.length - 1)), axis = {y: [1, 1, 2, 1, 0, 1], z: [2, 1, 1, -1, 0, 1]}[up], creator = 'Character export', scale = unit === 'm' ? 100 : 1;
  const header = ['FBXHeaderExtension', [], [['FBXHeaderVersion', [1003]], ['FBXVersion', [7400]], ['EncryptionType', [0]],
    ['CreationTimeStamp', [], [['Version', [1000]], ...[['Year', 1970], ['Month', 1], ['Day', 1], ['Hour', 10], ['Minute', 0], ['Second', 0], ['Millisecond', 0]].map(([n, v]) => [n, [v]])]], ['Creator', [creator]],
    ['SceneInfo', [titled('GlobalInfo', 'SceneInfo'), 'UserData'], [['Type', ['UserData']], ['Version', [100]],
      ['MetaData', [], [['Version', [100]], ['Title', [character.name]], ['Subject', ['']], ['Author', ['']], ['Keywords', ['']], ['Revision', ['']], ['Comment', [character.credits.join('\n')]]]],
      list(P('Original', 'Compound', '', ''), words('Original|ApplicationName', creator), P('LastSaved', 'Compound', '', ''), words('LastSaved|ApplicationName', creator))]]]];
  const settings = ['GlobalSettings', [], [['Version', [1000]], list(...['UpAxis', 'UpAxisSign', 'FrontAxis', 'FrontAxisSign', 'CoordAxis', 'CoordAxisSign'].map((n, i) => whole(n, axis[i])), whole('OriginalUpAxis', axis[0]), whole('OriginalUpAxisSign', 1),
    double('UnitScaleFactor', scale), double('OriginalUnitScaleFactor', scale), P('AmbientColor', 'ColorRGB', 'Color', '', real(0), real(0), real(0)), words('DefaultCamera', 'Producer Perspective'), choice('TimeMode', 6), time('TimeSpanStart', 0), time('TimeSpanStop', longest),
    double('CustomFrameRate', -1))]]; // time mode 6: 30 frames a second
  const documents = ['Documents', [], [['Count', [1]], ['Document', [scene.last + 1n, '', 'Scene'], [list(P('SourceObject', 'object', '', ''), words('ActiveAnimStackName', clips[0]?.name ?? '')), ['RootNode', [0n]]]]]];
  const span = c => [0n, BigInt((c.times.length - 1) * TICKS)], takes = ['Takes', [], [['Current', [clips[0]?.name ?? '']], ...clips.map(c => ['Take', [c.name], [['FileName', [`${c.name.replace(/\W+/g, '_')}.tak`]], ['LocalTime', span(c)], ['ReferenceTime', span(c)]]])]];
  const file = await toBytes([header, settings, documents, ['References', [], []], scene.definitions(), ['Objects', [], scene.objects], ['Connections', [], scene.links], takes], creator);
  return {file, textures: pictures.files, masks: pictures.masks};
}
