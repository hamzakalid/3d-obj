// One picture for a whole person: finds the pieces of the pictures that a light mesh really shows, scales them by how much each is
// looked at, packs them onto a square page and gives the new texture coordinates. Works in a page and in a worker.
const canvasOf = (w, h = w) => { const g = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; return g; };
const PAD = 4; // pixels around every piece: on a page of half the size, and one step further away, there still has to be one, or hems and necklines get teeth of the next piece's colour
/** The same picture `to` pixels wide instead of `from`, which is a multiple of it. */
export function shrunk(pixels, from, to) {
  const k = from / to, out = new Uint8Array(to * to * 4); if (k === 1) return pixels;
  for (let y = 0; y < to; y++) for (let x = 0; x < to; x++) for (let c = 0; c < 4; c++) { let sum = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += pixels[((y * k + j) * from + x * k + i) * 4 + c]; out[(y * to + x) * 4 + c] = sum / k / k + .5; }
  return out;
}
/** Pixels per metre, compared with plain cloth. */
const LOOK = {face: 3.4, skin: 1, eye: 5, mouth: .5, cloth: 1, hair: 1.15, object: 1};
const shown = v => (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);

/** Charts of one material: vertices that hang together in the picture, as boxes that do not overlap. */
function charts(mesh, {start, count}, whole) {
  const {indices, uvs, positions: P} = mesh, up = new Map(), find = v => { let r = v; while (up.get(r) !== r) r = up.get(r); while (up.get(v) !== r) { const n = up.get(v); up.set(v, r); v = n; } return r; };
  for (let i = start; i < start + count; i++) if (!up.has(indices[i])) up.set(indices[i], indices[i]);
  for (let i = start; i < start + count; i += 3) { const a = find(indices[i]); up.set(find(indices[i + 1]), a); up.set(find(indices[i + 2]), a); }
  const boxes = new Map();
  for (const v of up.keys()) {
    const r = find(v), u = uvs[v * 2], w = uvs[v * 2 + 1], b = boxes.get(r) ?? boxes.set(r, {u0: u, v0: w, u1: u, v1: w, vertices: [], area: 0, flat: 0}).get(r);
    b.u0 = Math.min(b.u0, u); b.u1 = Math.max(b.u1, u); b.v0 = Math.min(b.v0, w); b.v1 = Math.max(b.v1, w); b.vertices.push(v);
  }
  for (let i = start; i < start + count; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]], box = boxes.get(find(a)), e = [b, c].map(o => [0, 1, 2].map(k => P[o * 3 + k] - P[a * 3 + k])), t = [b, c].map(o => [0, 1].map(k => uvs[o * 2 + k] - uvs[a * 2 + k]));
    box.area += Math.hypot(e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]) / 2;
    box.flat += Math.abs(t[0][0] * t[1][1] - t[0][1] * t[1][0]) / 2;
  }
  let list = [...boxes.values()];
  // Pictures repeat: a piece that lies in another tile shows the same.
  for (const b of list) { b.du = Math.floor(b.u0 + 1e-4); b.dv = Math.floor(b.v0 + 1e-4); for (const k of ['u0', 'u1']) b[k] -= b.du; for (const k of ['v0', 'v1']) b[k] -= b.dv; b.members = [{vertices: b.vertices, du: b.du, dv: b.dv}]; }
  const area = b => (b.u1 - b.u0) * (b.v1 - b.v0);
  for (let again = true; again;) {
    again = false;
    outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], u0 = Math.min(a.u0, b.u0), v0 = Math.min(a.v0, b.v0), u1 = Math.max(a.u1, b.u1), v1 = Math.max(a.v1, b.v1), both = (u1 - u0) * (v1 - v0);
      if (!whole && both > (area(a) + area(b)) * 1.02 + 2e-4) continue; // together they would waste room
      list[i] = {u0, v0, u1, v1, area: a.area + b.area, flat: a.flat + b.flat, members: [...a.members, ...b.members]};
      list.splice(j, 1);
      again = true;
      break outer;
    }
  }
  return list;
}

const STREAKS = .34, FINE = .05; // how much darker the darkest strands are; the difference from one column to the next, of all light, at which a picture shows its strands by itself
/** Strands run down the pictures of hair. Made small, those of light and of black hair are one even colour, and hair looks like a cap: then some columns get darker and some lighter. */
function streaks(g, x, y, w, h) {
  const all = g.getImageData(x, y, w, h), d = all.data; let light = 0, step = 0;
  for (let i = 0; i < d.length; i += 4) { light += d[i + 1]; if (i / 4 % w) step += Math.abs(d[i + 1] - d[i - 3]); }
  const much = STREAKS * Math.max(0, 1 - step / (light || 1) / FINE); if (!much) return;
  for (let i = 0; i < d.length; i += 4) { const c = i / 4 % w, n = Math.sin((c >> 1) * 12.9898 + x) * 43758.5453, r = n - Math.floor(n); for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - much * r) + (1 - r) * much * 26; }
  g.putImageData(all, x, y);
}

/** Places boxes [w, h] on rows of a page; null if they do not fit. */
function shelves(sizes, page) {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1]), rows = [], out = [];
  let top = 0;
  for (const i of order) {
    const [w, h] = sizes[i];
    if (w > page) return null;
    let row = rows.find(r => r.x + w <= page && h <= r.h);
    if (!row) { if (top + h > page) return null; rows.push(row = {x: 0, y: top, h}); top += h; }
    out[i] = [row.x, row.y];
    row.x += w;
  }
  return out;
}

/**
 * character: as from src/export/gather.js, thinned out. Gives {uvs: [Float32Array per mesh, 0..1 on the page, down the picture],
 * pixels: RGBA of the page, patch: [u0, v0, u1, v1]}. isHead(mesh, vertex): faces get more of it. strands: a material of hair of which a whole piece without gaps is wanted, for `patch`.
 */
export function atlasOf(character, isHead, page = 512, {strands = null} = {}) {
  const pieces = [], PATCH = Math.round(page * .16);
  if (strands) pieces.push({m: 0, material: strands, patch: true, members: []});
  character.meshes.forEach((mesh, m) => {
    for (const g of mesh.groups) {
      const material = character.materials[g.material], {map, kind} = material;
      if (!map) { const vertices = [...new Set(mesh.indices.subarray(g.start, g.start + g.count))]; pieces.push({m, material, plain: true, members: [{vertices}], w: 4, h: 4}); continue; }
      for (const box of charts(mesh, g, kind === 'hair' && g.count < 3000 && mesh.kind !== 'hair')) {
        const verts = box.members.flatMap(b => b.vertices), face = kind === 'skin' && verts.filter(v => isHead(mesh, v)).length > verts.length / 2;
        const metre = Math.sqrt(box.area / Math.max(1e-9, box.flat)); // metres per width of the picture
        const look = mesh.kind === 'hair' || !['hair'].includes(kind) ? LOOK[face ? 'face' : kind] : 3; // brows, lashes and beards belong to the face
        pieces.push({m, material, box, scale: Math.min(metre, 6) * look, w: box.u1 - box.u0, h: box.v1 - box.v0});
      }
    }
  });
  const sized = g => pieces.map(p => (p.patch ? [PATCH, PATCH] : p.plain ? [4 + 2 * PAD, 4 + 2 * PAD] : ['w', 'h'].map((k, i) => {
    const {width, height} = p.material.map, most = Math.ceil(p[k] * [width, height][i]);
    return Math.max(2, Math.min(most, Math.ceil(p[k] * p.scale * g))) + 2 * PAD;
  })));
  let low = 20, high = 4000, sizes = sized(low), places = shelves(sizes, page);
  if (!places) throw new Error('Too many pieces for one page');
  for (let i = 0; i < 18; i++) { const mid = Math.sqrt(low * high), s = sized(mid), p = shelves(s, page); if (p) { low = mid; sizes = s; places = p; } else high = mid; }

  const colour = canvasOf(page), cover = canvasOf(page), uvs = character.meshes.map(m => new Float32Array(m.uvs.length)), owners = character.meshes.map(m => new Uint16Array(m.uvs.length / 2));
  pieces.forEach((p, i) => { for (const {vertices} of p.box?.members ?? p.members) for (const v of vertices) owners[p.m][v] = i; });
  colour.fillStyle = '#777'; colour.fillRect(0, 0, page, page);
  cover.fillStyle = '#fff'; cover.fillRect(0, 0, page, page);
  const prepared = new Map(); let patch = null;
  /** The picture with light, folds and the material's own colour in it; and its clear parts as a grey picture. */
  const prepare = material => prepared.get(material) ?? prepared.set(material, (() => {
    const {map, normalMap, ormMap, color, alpha, shade} = material, {width, height} = map, g = canvasOf(width, height);
    let solid = null;
    if (map.pixels || alpha !== 'opaque') {
      const data = map.pixels ? new Uint8ClampedArray(map.pixels) : map.canvas.getContext('2d').getImageData(0, 0, width, height).data, grey = new Uint8ClampedArray(data.length);
      const mean = [0, 0, 0]; let sum = 0;
      for (let i = 0; i < data.length; i += 4) { const a = data[i + 3]; sum += a; for (let k = 0; k < 3; k++) mean[k] += data[i + k] * a; grey[i] = grey[i + 1] = grey[i + 2] = a; grey[i + 3] = 255; }
      for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 8) for (let k = 0; k < 3; k++) data[i + k] = mean[k] / (sum || 1); data[i + 3] = 255; }
      g.putImageData(new ImageData(data, width, height), 0, 0);
      solid = canvasOf(width, height); solid.putImageData(new ImageData(grey, width, height), 0, 0);
    } else if (material.kind === 'skin') { // eye sockets and the inside of the lips are painted as raw flesh: from afar, without eyes and teeth, they should look like those
      const all = map.canvas.getContext('2d').getImageData(0, 0, width, height), d = all.data;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 55 && d[i] < 135 && d[i + 1] < d[i] * .5 && d[i + 2] < d[i] * .47) { d[i] *= 1.25; d[i + 1] = d[i] * .74; d[i + 2] = d[i] * .66; }
      g.putImageData(all, 0, 0);
    } else g.drawImage(map.canvas, 0, 0);
    if (normalMap && material.kind === 'cloth') { // folds: what leans away gets darker
      const small = canvasOf(width, height); small.drawImage(normalMap.canvas, 0, 0, width, height);
      const all = small.getImageData(0, 0, width, height), d = all.data;
      for (let i = 0; i < d.length; i += 4) { const x = d[i] / 127.5 - 1, y = d[i + 1] / 127.5 - 1, v = 255 * Math.min(1, Math.max(.35, 1 - .9 * (x * x + y * y) + .16 * y)); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
      small.putImageData(all, 0, 0);
      g.globalCompositeOperation = 'multiply'; g.drawImage(small.canvas, 0, 0);
    }
    if (ormMap) {
      const small = canvasOf(width, height); small.drawImage(ormMap.canvas, 0, 0, width, height);
      const all = small.getImageData(0, 0, width, height), d = all.data;
      for (let i = 0; i < d.length; i += 4) d[i + 1] = d[i + 2] = d[i];
      small.putImageData(all, 0, 0);
      g.globalCompositeOperation = 'multiply'; g.globalAlpha = .7; g.drawImage(small.canvas, 0, 0); g.globalAlpha = 1;
    }
    const tint = color.map((c, k) => Math.round(255 * shown(Math.min(1, c * (shade && !shade.per ? 1 : 1)))));
    if (tint.some(c => c < 254)) { g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${tint.join()})`; g.fillRect(0, 0, width, height); }
    return {colour: g.canvas, solid: solid?.canvas};
  })()).get(material);
  pieces.forEach((p, i) => {
    const [x, y] = places[i], [w, h] = sizes[i], {material} = p;
    if (p.patch) { const {width, height} = material.map, s = Math.min(width, height) / 2; colour.drawImage(prepare(material).colour, (width - s) / 2, (height - s) / 2, s, s, x, y, w, h); patch = [x + PAD, y + PAD, x + w - PAD, y + h - PAD].map(c => c / page); return; }
    if (material.opacity < .5) { cover.fillStyle = '#000'; cover.fillRect(x, y, w, h); } // glasses that are not dark: the frame is enough
    if (p.plain) {
      colour.fillStyle = `rgb(${material.color.map(c => Math.round(255 * shown(Math.min(1, c)))).join()})`;
      colour.fillRect(x, y, w, h);
      for (const v of p.members[0].vertices) { uvs[p.m][v * 2] = (x + w / 2) / page; uvs[p.m][v * 2 + 1] = (y + h / 2) / page; }
      return;
    }
    const {box} = p, {colour: from, solid} = prepare(material), W = from.width, H = from.height, sx = (w - 2 * PAD) / (p.w * W), sy = (h - 2 * PAD) / (p.h * H);
    for (const [g, picture] of [[colour, from], [cover, material.opacity < .5 ? null : solid]]) if (picture) {
      g.save();
      g.beginPath(); g.rect(x, y, w, h); g.clip();
      // Steps of a half on the way down keep small copies free of flicker.
      let small = picture, kx = 1, ky = 1;
      while (sx * kx < .5 || sy * ky < .5) {
        const nx = sx * kx < .5 ? 2 : 1, ny = sy * ky < .5 ? 2 : 1, next = canvasOf(Math.max(1, small.width / nx | 0), Math.max(1, small.height / ny | 0));
        next.drawImage(small, 0, 0, next.canvas.width, next.canvas.height); small = next.canvas; kx *= nx; ky *= ny;
      }
      const left = x + PAD - box.u0 * W * sx, top = y + PAD - box.v0 * H * sy;
      for (let a = Math.floor(box.u0 - .02); a < box.u1 + .02; a++) for (let b = Math.floor(box.v0 - .02); b < box.v1 + .02; b++) g.drawImage(small, left + a * W * sx, top + b * H * sy, W * sx, H * sy);
      g.restore();
    }
    if (character.meshes[p.m].kind === 'hair' && material.kind === 'hair') streaks(colour, x, y, w, h);
    for (const {vertices, du, dv} of box.members) for (const v of vertices) {
      uvs[p.m][v * 2] = (x + PAD + (character.meshes[p.m].uvs[v * 2] - du - box.u0) * W * sx) / page;
      uvs[p.m][v * 2 + 1] = (y + PAD + (character.meshes[p.m].uvs[v * 2 + 1] - dv - box.v0) * H * sy) / page;
    }
  });
  const {data} = colour.getImageData(0, 0, page, page), a = cover.getImageData(0, 0, page, page).data;
  for (let i = 0; i < data.length; i += 4) data[i + 3] = a[i];
  return {uvs, owners, patch, pixels: new Uint8Array(data.buffer), pieces: pieces.length, density: Math.round(low)};
}
