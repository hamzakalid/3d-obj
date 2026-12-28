// A character sheet: somebody from four sides and their face twice, on one picture, as people who design characters hand them on.
// The idea comes from Humanoit's character sheet (credits); the drawing is this studio's own.

/** Of the picture in pixels, at scale 1. */
export const SHEET = {width: 2400, height: 1500};
const SHEET_PAPER = '#f4f1ea', INK = '#211d19', SOFT = '#6d665e', EDGE = 60, GAP = 20, TOP = 190, HIGH = 1110, ROUND = 18;
const DISPLAY = "'Anybody Variable', 'Alexandria', 'Arial Narrow', sans-serif", TEXT = "'Atkinson Hyperlegible Next Variable', 'Alexandria', system-ui, sans-serif";
/** What is on it: name, the side the person is seen from (radians, to their left), which view, and its box. */
export const VIEWS = [
  ...[['Front', 0], ['Three-quarter', Math.PI / 4], ['Side', Math.PI / 2], ['Back', Math.PI]].map(([name, side], i) => ({name, side, frame: 'body', x: EDGE + i * (420 + GAP), y: TOP, w: 420, h: HIGH})),
  ...[['Face', 0], ['Profile', Math.PI / 2]].map(([name, side], i) => ({name, side, frame: 'face', x: 1840, y: TOP + i * (520 + 70), w: 500, h: 520}))
];

/** Words cut where they get too long for `room` pixels. */
function fitted(pen, words, room) {
  if (pen.measureText(words).width <= room) return words;
  let cut = words;
  while (cut.length > 1 && pen.measureText(`${cut}…`).width > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/**
 * stage: the Stage with the person on it, as they stand at this moment. name: what they are called; words: a line about them, or '';
 * heightCm; paper: the colour behind them; scale: 1 for 2400 x 1500 pixels. Returns a 2D canvas.
 */
export function characterSheet(stage, {name, words = '', heightCm, paper, scale = 1}) {
  const px = v => Math.round(v * scale), sheet = Object.assign(document.createElement('canvas'), {width: px(SHEET.width), height: px(SHEET.height)}), pen = sheet.getContext('2d');
  if (!pen) throw new Error('Out of memory');
  pen.fillStyle = SHEET_PAPER;
  pen.fillRect(0, 0, sheet.width, sheet.height);
  for (const {name: title, side, frame, x, y, w, h} of VIEWS) {
    const shot = stage.snapshot({width: px(w), height: px(h), paper, side, frame});
    pen.save();
    pen.beginPath();
    pen.roundRect(px(x), px(y), px(w), px(h), px(ROUND));
    pen.clip();
    pen.drawImage(shot, px(x), px(y));
    pen.restore();
    pen.fillStyle = SOFT;
    pen.font = `500 ${px(30)}px ${TEXT}`;
    pen.textBaseline = 'alphabetic';
    pen.fillText(title, px(x + 4), px(y + h + 44));
  }
  pen.textBaseline = 'alphabetic';
  pen.fillStyle = INK;
  pen.font = `600 ${px(76)}px ${DISPLAY}`;
  const tall = heightCm ? `${Math.round(heightCm)} cm` : '', wide = SHEET.width - 2 * EDGE;
  pen.fillText(fitted(pen, name || 'Somebody', px(wide - 360)), px(EDGE), px(128));
  pen.font = `500 ${px(40)}px ${TEXT}`;
  pen.textAlign = 'right';
  pen.fillText(tall, px(SHEET.width - EDGE), px(124));
  pen.fillStyle = SOFT;
  pen.font = `400 ${px(28)}px ${TEXT}`;
  pen.fillText('Made with Anybody', px(SHEET.width - EDGE), px(SHEET.height - 44));
  pen.textAlign = 'left';
  if (words && words !== name) pen.fillText(fitted(pen, words, px(wide - 420)), px(EDGE), px(SHEET.height - 44));
  return sheet;
}
