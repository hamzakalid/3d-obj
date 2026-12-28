import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {backgroundOf, PER_SHEET, placeOf, SHEET} from '../../src/app/thumbs.js';

const data = new URL('../../public/data/', import.meta.url), json = path => JSON.parse(readFileSync(new URL(path, data)));

test('every picture has a place of its own on its sheet', () => {
  const seen = new Set();
  for (let n = 0; n < PER_SHEET; n++) {
    const {x, y} = placeOf(n);
    assert.ok(x + SHEET.width <= SHEET.across * SHEET.stepX && y + SHEET.height <= SHEET.down * SHEET.stepY);
    seen.add(`${x} ${y}`);
  }
  assert.equal(seen.size, PER_SHEET);
});

test('the background shows exactly that place', () => {
  const box = {w: 96, h: 120}, n = 13, {x, y} = placeOf(n), {width, down, stepY} = SHEET;
  const [px, py, sx, sy] = backgroundOf('s.webp', n).match(/[\d.]+%/g).map(v => parseFloat(v) / 100);
  const w = sx * box.w, h = sy * box.h, scale = box.w / width;
  assert.ok(Math.abs((w - box.w) * px - x * scale) < .01);
  assert.ok(Math.abs((h - box.h) * py - y * scale) < .01);
  assert.ok(Math.abs(h - down * stepY * scale) < .01);
});

test('the index names no place twice and no sheet that is not there', () => {
  const index = json('thumbs/index.json');
  for (const folder of ['wear', 'hair', 'anim', 'mood', 'shape', 'light']) {
    const places = Object.values(index[folder]).map(([sheet, n]) => `${sheet} ${n}`);
    assert.equal(new Set(places).size, places.length, `${folder}: two in one place`);
    for (const [sheet, n] of Object.values(index[folder])) {
      assert.ok(n >= 0 && n < PER_SHEET);
      assert.ok(existsSync(new URL(`thumbs/${folder}-${sheet}.webp`, data)), `${folder}-${sheet}`);
    }
  }
});
