import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {backgroundOf, PER_SHEET, placeOf, SHEET} from '../../src/app/thumbs.js';

const data = new URL('../../public/data/', import.meta.url), json = path => JSON.parse(readFileSync(new URL(path, data)));

test('every picture has a place of its own on its sheet', () => {
  const seen = new Set();
  for (let n = 0; n < 3 * PER_SHEET; n++) {
    const {sheet, x, y} = placeOf(n);
    assert.ok(x + SHEET.width <= SHEET.across * SHEET.width && y + SHEET.height <= SHEET.down * SHEET.step);
    seen.add(`${sheet} ${x} ${y}`);
  }
  assert.equal(seen.size, 3 * PER_SHEET);
});

test('the background shows exactly that place', () => {
  const box = {w: 96, h: 120}, n = 64 + 8 * 3 + 5, {x, y} = placeOf(n);
  const [px, py, sx, sy] = backgroundOf('s.webp', n).match(/[\d.]+%/g).map(v => parseFloat(v) / 100);
  const w = sx * box.w, h = sy * box.h, scale = box.w / SHEET.width;
  assert.ok(Math.abs((w - box.w) * px - x * scale) < .01);
  assert.ok(Math.abs((h - box.h) * py - y * scale) < .01);
  assert.ok(Math.abs(h - SHEET.down * SHEET.step * scale) < .01);
});

test('the index names no place twice and no sheet that is not there', () => {
  const index = json('thumbs/index.json');
  for (const folder of ['wear', 'hair', 'anim']) {
    const places = Object.values(index[folder]).map(([n]) => n);
    assert.equal(new Set(places).size, places.length, `${folder}: two in one place`);
    for (const n of places) assert.ok(existsSync(new URL(`thumbs/${folder}-${placeOf(n).sheet}.webp`, data)));
  }
});
