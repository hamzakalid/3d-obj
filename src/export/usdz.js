// USDZ files for Apple's phones and tablets: the character as it stands, with materials that everything reading USD knows.
import {compacted} from './simplify.js';
import {withTones} from './locks.js';
import {unique} from './names.js';
import {toFile} from './textures.js';
import {crc32} from './zip.js';

const ALIGN = 64; // bytes: where the files in the package have to start
const text = new TextEncoder();
const number = v => String(Number(v.toFixed(5)));
const vector = (list, digits = 5) => `(${Array.from(list, v => Number(v.toFixed(digits))).join(', ')})`;
/** Many vectors of n numbers. */
function vectors(values, n, digits) {
  const out = [];
  for (let i = 0; i < values.length; i += n) {
    let one = '(';
    for (let k = 0; k < n; k++) one += (k ? ',' : '') + (Math.round(values[i + k] * 10 ** digits) / 10 ** digits || 0);
    out.push(`${one})`);
  }
  return `[${out.join(',')}]`;
}
const quoted = s => `"${s.replace(/[\\"]/g, '\\$&').replace(/\s+/g, ' ')}"`;
/** A name that USD accepts. */
const plain = name => name.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)|^$/, '_');

/** The triangles once more from behind, since not every viewer draws the back of a surface. */
function bothSides(mesh) {
  const n = mesh.positions.length / 3, twice = a => { const out = new a.constructor(a.length * 2); out.set(a); out.set(a, a.length); return out; };
  const normals = twice(mesh.normals), indices = twice(mesh.indices);
  for (let i = n * 3; i < normals.length; i++) normals[i] *= -1;
  for (let i = mesh.indices.length; i < indices.length; i += 3) [indices[i], indices[i + 1], indices[i + 2]] = [indices[i] + n, indices[i + 2] + n, indices[i + 1] + n];
  return {...mesh, positions: twice(mesh.positions), normals, uvs: twice(mesh.uvs), indices};
}

/** The triangles of one material as a prim. */
function meshPrim(mesh, group, {doubleSided}, name, material) {
  const one = compacted({...mesh, indices: mesh.indices.slice(group.start, group.start + group.count), joints: null, weights: null, morphs: []}), m = doubleSided ? bothSides(one) : one;
  const low = [Infinity, Infinity, Infinity], high = low.map(v => -v);
  m.positions.forEach((v, i) => { low[i % 3] = Math.min(low[i % 3], v); high[i % 3] = Math.max(high[i % 3], v); });
  return `def Mesh "${name}" (
    prepend apiSchemas = ["MaterialBindingAPI"]
)
{
    uniform bool doubleSided = 0
    float3[] extent = [${vector(low)}, ${vector(high)}]
    int[] faceVertexCounts = [${Array(m.indices.length / 3).fill(3).join(',')}]
    int[] faceVertexIndices = [${m.indices.join(',')}]
    rel material:binding = <${material}>
    normal3f[] normals = ${vectors(m.normals, 3, 3)} (
        interpolation = "vertex"
    )
    point3f[] points = ${vectors(m.positions, 3, 5)}
    texCoord2f[] primvars:st = ${vectors(m.uvs.map((v, i) => (i % 2 ? 1 - v : v)), 2, 5)} (
        interpolation = "vertex"
    )
    uniform token subdivisionScheme = "none"
}
`;
}

/** A material. file(picture): where its picture is in the package. */
function materialPrim(m, name, path, file) {
  const inputs = [], parts = [], [r, g, b] = m.color.map(v => Math.min(1, v));
  const from = (part, picture, scale, out, {raw = true, bias = null} = {}) => {
    if (!parts.some(p => p.part === part)) parts.push({part, text: `def Shader "${part}"
{
    uniform token info:id = "UsdUVTexture"
    asset inputs:file = @${file(picture)}@
${scale.some(v => v !== 1) ? `    float4 inputs:scale = ${vector(scale)}\n` : ''}${bias ? `    float4 inputs:bias = ${vector(bias)}\n` : ''}    token inputs:sourceColorSpace = "${raw ? 'raw' : 'sRGB'}"
    float2 inputs:st.connect = <${path}/Place.outputs:result>
    token inputs:wrapS = "repeat"
    token inputs:wrapT = "repeat"
    float outputs:r
    float outputs:g
    float outputs:b
    float outputs:a
    float3 outputs:rgb
}
`});
    return `<${path}/${part}.outputs:${out}>`;
  };
  const add = (type, input, value) => inputs.push(`${type} inputs:${input}${value.startsWith('<') ? '.connect' : ''} = ${value}`), clear = m.alpha !== 'opaque';
  add('color3f', 'diffuseColor', m.map ? from('Color', m.map, [r, g, b, 1], 'rgb', {raw: false}) : vector([r, g, b]));
  if (clear) add('float', 'opacity', m.map ? from('Opacity', m.map, [1, 1, 1, m.opacity], 'a', {raw: false}) : number(m.opacity)); // on its own, as Blender would scale it with the colour
  if (m.alpha === 'mask') add('float', 'opacityThreshold', number(m.cutoff));
  if (m.normalMap) add('normal3f', 'normal', from('Normal', m.normalMap, [2, 2, 2, 1], 'rgb', {bias: [-1, -1, -1, 0]}));
  const orm = [1, m.roughness, m.metalness, 1];
  if (m.ormMap) add('float', 'occlusion', from('Surfaces', m.ormMap, orm, 'r'));
  add('float', 'roughness', m.ormMap ? from('Surfaces', m.ormMap, orm, 'g') : number(m.roughness));
  add('float', 'metallic', m.ormMap && m.metalness ? from('Surfaces', m.ormMap, orm, 'b') : number(m.metalness));
  if (m.emissive) add('color3f', 'emissiveColor', vector(m.emissive));
  if (m.coat) { add('float', 'clearcoat', number(m.coat.amount)); add('float', 'clearcoatRoughness', number(m.coat.roughness)); }
  const shine = Math.abs(m.ior - 1) / (m.ior + 1) * Math.sqrt(m.specular); // there is no number for weaker reflections, but a lower ior does the same
  add('float', 'ior', number((1 + shine) / (1 - shine)));
  return `def Material "${name}"
{
    token outputs:surface.connect = <${path}/Surface.outputs:surface>
    def Shader "Surface"
    {
        uniform token info:id = "UsdPreviewSurface"
        int inputs:useSpecularWorkflow = 0
${inputs.map(i => `        ${i}`).join('\n')}
        token outputs:surface
    }
${parts.length ? `    def Shader "Place"
    {
        uniform token info:id = "UsdPrimvarReader_float2"
        string inputs:varname = "st"
        float2 outputs:result
    }
` : ''}${parts.map(p => p.text).join('')}}
`;
}

/** A ZIP file as USDZ wants it: nothing compressed, every file at a multiple of 64 bytes. files: [{path, bytes}], the scene first. */
export function packed(files) {
  const parts = [], list = [], DAY = 1 << 5 | 1; // the first of January 1980: the same character gives the same file
  let at = 0;
  const add = (...all) => { for (const p of all) { parts.push(p); at += p.length; } };
  const record = fields => { const out = new DataView(new ArrayBuffer(fields.reduce((s, [size]) => s + size, 0))); let o = 0; for (const [size, v] of fields) { if (size === 4) out.setUint32(o, v, true); else out.setUint16(o, v, true); o += size; } return new Uint8Array(out.buffer); };
  for (const {path, bytes} of files) {
    const name = text.encode(path), start = at, gap = 4 + (ALIGN - (start + 30 + name.length + 4) % ALIGN) % ALIGN, pad = new Uint8Array(gap);
    new DataView(pad.buffer).setUint32(0, 0x1986 | gap - 4 << 16, true); // a field that readers skip
    const about = extra => [[2, 10], [2, 0], [2, 0], [2, 0], [2, DAY], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, name.length], [2, extra]];
    add(record([[4, 0x04034b50], ...about(gap)]), name, pad, bytes);
    list.push(record([[4, 0x02014b50], [2, 10], ...about(0), [2, 0], [2, 0], [2, 0], [4, 0], [4, start]]), name);
  }
  const start = at;
  add(...list);
  add(record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, at - start], [4, start], [2, 0]]));
  const out = new Uint8Array(at);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** character: gathered with pose 'now'. Returns a Uint8Array. */
export async function writeUsdz(character, {signal = null} = {}) {
  const pause = async () => { signal?.throwIfAborted(); await new Promise(next => setTimeout(next)); };
  const {name, meshes, materials, props, credits} = withTones(character), root = plain(name), files = new Map(), nodes = unique(new Set(['materials'])), paints = unique();
  const paint = materials.map(m => paints(plain(m.name)));
  for (const picture of new Set(materials.flatMap(m => [m.map, m.normalMap, m.ormMap]).filter(Boolean))) {
    const {bytes, extension} = await toFile(picture);
    files.set(picture, {path: `textures/${plain(picture.name)}.${extension}`, bytes});
    await pause();
  }
  const prims = async (mesh, title) => {
    const out = [];
    for (const g of mesh.groups) { out.push(meshPrim(mesh, g, materials[g.material], nodes(plain(mesh.groups.length > 1 ? `${title}_${materials[g.material].name}` : title)), `/${root}/Materials/${paint[g.material]}`)); await pause(); }
    return out.join('');
  };
  const body = [];
  for (const m of meshes) body.push(await prims(m, m.name));
  const things = async within => {
    const out = [];
    for (const [i, p] of props.entries()) {
      if (p.within !== within || !p.shown) continue;
      const [x, y, z, w] = p.turn, own = nodes(plain(p.name)), inner = [];
      for (const m of p.meshes) inner.push(await prims(m, m.name));
      out.push(`def Xform "${own}"
{
    double3 xformOp:translate = ${vector(p.position)}
    quatf xformOp:orient = ${vector([w, x, y, z], 7)}
    float3 xformOp:scale = ${vector(p.size)}
    uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient", "xformOp:scale"]
${inner.join('')}${await things(i)}}
`);
    }
    return out.join('');
  };
  const scene = `#usda 1.0
(
    customLayerData = {
        string copyright = ${quoted(credits.join('; '))}
        string creator = "Anybody"
    }
    defaultPrim = "${root}"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "${root}" (
    kind = "component"
)
{
${body.join('')}${await things(-1)}def Scope "Materials"
{
${materials.map((m, i) => materialPrim(m, paint[i], `/${root}/Materials/${paint[i]}`, picture => files.get(picture).path)).join('')}}
}
`;
  return packed([{path: `${root}.usda`, bytes: text.encode(scene)}, ...files.values()]);
}
