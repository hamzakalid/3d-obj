// The Android app around the game (android/): what it offers the page, or null in a browser. MainActivity.java has the other half.
//   save(name, base64): puts a picture into the phone's gallery and says whether it is there.
export const shell = globalThis.AnytownApp ?? null;

/** The bytes of a blob as text, the only way across to the app. */
export async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer()), parts = [];
  for (let i = 0; i < bytes.length; i += 0x6000) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000)))); // each a multiple of three bytes long, so that they can be put together
  return parts.join('');
}
