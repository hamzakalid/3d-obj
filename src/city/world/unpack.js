// Reads surfaces.pak: four bytes with the length of the head, the head as JSON, then for every surface its pictures: colours, relief (three grey
// pictures one below the other: normal to the right, normal upwards, roughness) and height at half size. Needs nothing of three.js, so that a worker can do it.

async function pixels(blob, w, h, g) {
  const bitmap = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  g.canvas.width = w; g.canvas.height = h; g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, 0, 0, w, h); bitmap.close();
  return g.getImageData(0, 0, w, h).data;
}

/** All layers, four bytes a pixel: albedo (size x size) with the height in the fourth, and relief (bumps x bumps). */
export async function unpack(buffer, size, bumps = size) {
  const long = new DataView(buffer).getUint32(0, true), {materials} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, long))), n = size * size, m = bumps * bumps, layers = materials.length;
  const albedo = new Uint8Array(n * 4 * layers), relief = new Uint8Array(m * 4 * layers), g = new OffscreenCanvas(size, size).getContext('2d', {willReadFrequently: true});
  for (let k = 0; k < layers; k++) {
    const [skin, bump, high] = materials[k].blobs.map(([at, bytes]) => new Blob([new Uint8Array(buffer, 4 + long + at, bytes)], {type: 'image/webp'}));
    const c = await pixels(skin, size, size, g), r = await pixels(bump, bumps, bumps * 3, g), h = await pixels(high, size, size, g);
    for (let i = 0, j = 0, o = k * n * 4; i < n; i++, j += 4, o += 4) { albedo[o] = c[j]; albedo[o + 1] = c[j + 1]; albedo[o + 2] = c[j + 2]; albedo[o + 3] = h[j]; }
    for (let i = 0, j = 0, o = k * m * 4; i < m; i++, j += 4, o += 4) { relief[o] = r[j]; relief[o + 1] = r[j + m * 4]; relief[o + 2] = r[j + m * 8]; relief[o + 3] = 255; }
  }
  return {albedo, relief, layers};
}
