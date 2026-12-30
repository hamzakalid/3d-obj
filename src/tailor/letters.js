// Words for the cloth, drawn with the letters of the device. Where nothing can be drawn (outside a browser), there are none.

/** {width, height, ink}: a byte of ink for each dot of `words`, written `height` dots high; null where that cannot be done. */
export function lettersOf(words, height) {
  if (!globalThis.OffscreenCanvas) return null;
  try {
    const font = `700 ${height}px system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", sans-serif`, canvas = new OffscreenCanvas(8, 8);
    let pen = canvas.getContext('2d');
    pen.font = font;
    canvas.width = Math.min(4096, Math.ceil(pen.measureText(words).width) + 6);
    canvas.height = Math.ceil(height * 1.5);
    pen = canvas.getContext('2d', {willReadFrequently: true});
    Object.assign(pen, {font, textBaseline: 'middle', fillStyle: '#fff'});
    pen.fillText(words, 3, canvas.height / 2);
    const {data} = pen.getImageData(0, 0, canvas.width, canvas.height), ink = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < ink.length; i++) ink[i] = data[i * 4 + 3];
    return {width: canvas.width, height: canvas.height, ink};
  } catch {
    return null;
  }
}
