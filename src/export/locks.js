// Hair for programs that cannot show colours per vertex.

const LEVELS = 6, SAME = .06; // how many tones at most, and what difference nobody sees
const brightness = (c, i) => .2126 * c[i * 3] + .7152 * c[i * 3 + 1] + .0722 * c[i * 3 + 2];

/** The character without `colors`: every triangle gets one of a few tones instead, which are materials that share their pictures. */
export function withTones(character) {
  const materials = [...character.materials], names = new Set(materials.map(m => m.name));
  const meshes = character.meshes.map(mesh => {
    const {colors, indices} = mesh;
    if (!colors) return mesh;
    const order = [], groups = [];
    for (const group of mesh.groups) {
      const mean = (corners, value) => corners.reduce((s, i) => s + value(indices[i]) + value(indices[i + 1]) + value(indices[i + 2]), 0) / corners.length / 3;
      const triangles = Array.from({length: group.count / 3}, (_, t) => group.start + t * 3), tones = triangles.map(i => mean([i], v => brightness(colors, v)));
      const least = tones.reduce((a, b) => Math.min(a, b)), range = tones.reduce((a, b) => Math.max(a, b)) - least, levels = Math.min(LEVELS, Math.ceil(range / SAME)) || 1;
      const base = materials[group.material], sorted = Array.from({length: levels}, () => []);
      triangles.forEach((i, t) => sorted[Math.min(levels - 1, Math.floor((tones[t] - least) / (range || 1) * levels))].push(i));
      for (const [n, own] of sorted.filter(l => l.length).entries()) {
        const tone = {...base, color: base.color.map((v, k) => v * mean(own, c => colors[c * 3 + k])), shade: null};
        let {material} = group;
        if (n) {
          for (let i = n + 1; names.has(tone.name); i++) tone.name = `${base.name}_Tone_${i}`;
          names.add(tone.name);
          material = materials.length;
        }
        materials[material] = tone;
        groups.push({start: order.length, count: own.length * 3, material});
        for (const i of own) order.push(indices[i], indices[i + 1], indices[i + 2]);
      }
    }
    return {...mesh, colors: null, indices: Uint32Array.from(order), groups};
  });
  return {...character, meshes, materials};
}
