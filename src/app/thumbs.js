// The small pictures of clothes, hair and movements. They lie on a few sheets, 64 to each:
// thumbs/<folder>-<n>.webp, with their places in thumbs/index.json (docs/DATA.md).
// tools/thumbs.mjs draws them with the same numbers.

export const SHEET = {across: 8, down: 8, width: 160, height: 200, step: 208}; // step: from row to row, a multiple of 16 for clean edges
export const PER_SHEET = SHEET.across * SHEET.down;

/** Where picture number n lies: which sheet, and its corner there in pixels. */
export function placeOf(n) {
  const at = n % PER_SHEET;
  return {sheet: Math.floor(n / PER_SHEET), x: at % SHEET.across * SHEET.width, y: Math.floor(at / SHEET.across) * SHEET.step};
}

/** The same as a CSS background that fits a box of any size. */
export function backgroundOf(url, n) {
  const {across, down, width, height, step} = SHEET, {x, y} = placeOf(n), whole = down * step;
  const share = v => `${+(100 * v).toFixed(4)}%`;
  return `background-image: url("${url}"); background-position: ${share(x / (across * width - width))} ${share(y / (whole - height))}; background-size: ${across * 100}% ${share(whole / height)}`;
}

/** Loads the index. The result gives thumb(folder, id): the style of a picture, or null where there is none. */
export async function thumbs(library) {
  const index = await library.json('thumbs/index.json').catch(() => ({}));
  return (folder, id) => {
    const n = index[folder]?.[id]?.[0];
    return n === undefined ? null : backgroundOf(`${library.base}thumbs/${folder}-${placeOf(n).sheet}.webp`, n);
  };
}
