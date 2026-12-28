// The small pictures of clothes, hair, movements, moods and lights. They lie on sheets, 20 to each and
// things of one sort together: thumbs/<folder>-<sheet>.webp, with their places in thumbs/index.json
// (docs/DATA.md). tools/thumbs.mjs draws them with the same numbers.

/** width, height: of one picture in pixels; step: from one to the next, multiples of 16 for clean edges. */
export const SHEET = {across: 4, down: 5, width: 320, height: 400, stepX: 336, stepY: 416};
export const PER_SHEET = SHEET.across * SHEET.down;

/** Where picture number n of a sheet lies: its corner in pixels. */
export const placeOf = n => ({x: n % SHEET.across * SHEET.stepX, y: Math.floor(n / SHEET.across) * SHEET.stepY});

/** The same as a CSS background that fits a box of any size. */
export function backgroundOf(url, n) {
  const {width, height} = SHEET, wide = SHEET.across * SHEET.stepX, high = SHEET.down * SHEET.stepY, {x, y} = placeOf(n);
  const share = v => `${+(100 * v).toFixed(4)}%`;
  return `background-image: url("${url}"); background-position: ${share(x / (wide - width))} ${share(y / (high - height))}; background-size: ${share(wide / width)} ${share(high / height)}`;
}

/**
 * Loads the index. The result gives thumb(folder, id): the style of a picture, or null where there is none.
 * thumb.add(folder, id, url) gives something that is on no sheet a picture of its own.
 */
export async function thumbs(library) {
  const index = await library.json('thumbs/index.json').catch(() => ({})), own = new Map();
  const thumb = (folder, id) => {
    const place = index[folder]?.[id];
    return place ? backgroundOf(`${library.base}thumbs/${folder}-${place[0]}.webp`, place[1]) : own.get(`${folder}/${id}`) ?? null;
  };
  thumb.add = (folder, id, url) => own.set(`${folder}/${id}`, `background-image: url("${url}"); background-position: center; background-size: contain; background-repeat: no-repeat`);
  return thumb;
}
