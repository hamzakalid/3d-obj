import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {findCode} from '../../src/app/character.js';
import {makePlan} from '../../src/city/plan/plan.js';
import {BOUNDS, MapView, NEAREST, onRound, streetAt} from '../../src/city/ui/map-view.js';
import {entries} from '../../src/city/ui/panels/credits-list.js';
import {checkSettings, Settings} from '../../src/city/ui/settings.js';
import {SHEET, WHO} from '../../src/city/ui/who.js';
import {ALL, clockText, CONTROLS, guessLang, lang, madeUpName, PAD, said, setLang, spanText, t, TOUCH} from '../../src/city/ui/words.js';

const plan = makePlan(1), ARABIC = /[؀-ۿ]/, near = (a, b, most = 1e-6) => assert.ok(Math.abs(a - b) <= most, `${a} is not ${b}`);

test('every word is there in both languages', () => {
  for (const [key, both] of Object.entries(ALL)) {
    assert.equal(both.length, 2, key);
    const [en, ar] = both.map(w => (typeof w === 'function' ? w(3, 12) : w));
    assert.ok(en && ar && !/undefined|NaN/.test(en + ar), key);
    if (!['switch', 'shift'].includes(key)) assert.match(ar, ARABIC, key);
    if (key !== 'switch') assert.doesNotMatch(en, ARABIC, key);
  }
  for (const [keys, en, ar] of Object.values(CONTROLS).flat()) assert.ok(keys.length && en && ARABIC.test(ar), en);
  for (const [en, ar, does, tut] of TOUCH) assert.ok(en && does && ARABIC.test(ar) && ARABIC.test(tut), en);
  for (const [, en, ar] of PAD) assert.ok(en && ARABIC.test(ar), en);
});

test('every word that the code asks for exists, and none is left over', () => {
  const files = ['chat', 'first', 'hud', 'labels', 'touch', 'ui'].map(f => `src/city/ui/${f}.js`).filter(existsSync).concat(['chat', 'credits', 'map', 'menu', 'photo', 'sheet', 'small'].map(f => `src/city/ui/panels/${f}.js`), 'src/city/ui/parts.js');
  const code = files.map(f => readFileSync(f, 'utf8')).join('\n');
  for (const [, key] of code.matchAll(/\bt\('(\w+)'/g)) assert.ok(ALL[key], key);
  for (const key of Object.keys(ALL).filter(k => !Object.hasOwn(CONTROLS, k))) assert.match(code, new RegExp(`'${key}'|ALL\\.${key}\\b`), `nobody says ${key}`);
});

test('the language comes from the browser', () => {
  assert.equal(guessLang(['ar-JO', 'en']), 'ar');
  assert.equal(guessLang(['fr-FR', 'en-US', 'ar']), 'en');
  assert.equal(guessLang(['fr', 'de']), 'en');
  assert.equal(guessLang([]), 'en');
  assert.equal(guessLang(['constructor', '__proto__', null]), 'en');
});

test('words change with the language', () => {
  setLang('ar'); assert.equal(lang(), 'ar'); assert.match(t('enter'), ARABIC); assert.match(t('others', 2), /شخصان/); assert.equal(said({en: 'Bench', ar: 'مقعد'}), 'مقعد'); assert.equal(said({name: 'Harbour', arabic: 'الميناء'}), 'الميناء');
  setLang('nonsense'); assert.equal(lang(), 'en'); assert.equal(t('others', 1), '1 other here'); assert.equal(said({en: 'Bench'}), 'Bench'); assert.equal(said(null), '');
  assert.throws(() => t('nowhere'), /No words for nowhere/);
});

test('hours, spans and names', () => {
  assert.equal(clockText(14.5), '14:30'); assert.equal(clockText(23.999), '00:00'); assert.equal(clockText(0), '00:00');
  assert.equal(spanText(75), '1:15'); assert.equal(spanText(-3), '0:00');
  for (const id of ['en', 'ar']) for (const r of [0, .5, .999999, 1]) assert.match(madeUpName(id, () => r), /^\S+ \S+$/);
});

test('the map: there and back, zoom keeps the spot under the finger, limits hold', () => {
  const v = new MapView({x: 10, z: -20, scale: 2}).resize(800, 600);
  for (const [x, z] of [[0, 0], [100, -90], [-52, 26]]) { const [a, b] = v.toWorld(...v.toScreen(x, z)); near(a, x, 1e-9); near(b, z, 1e-9); }
  const spot = v.toWorld(200, 150); v.zoom(1.6, 200, 150); const after = v.toWorld(200, 150); near(after[0], spot[0], 1e-6); near(after[1], spot[1], 1e-6);
  v.zoom(1e6); near(v.scale, NEAREST); v.zoom(1e-6); near(v.scale, v.least);
  v.pan(1e7, -1e7); assert.ok(v.x >= BOUNDS[0] && v.x <= BOUNDS[2] && v.z >= BOUNDS[1] && v.z <= BOUNDS[3]);
  for (const bad of [[0, 0], [1, 1]]) { const small = new MapView({x: 0, z: 0, scale: 1}).resize(...bad); assert.ok(Number.isFinite(small.scale) && Number.isFinite(small.x)); }
});

test('the round map: what one looks at is on top, what is far stays on the rim', () => {
  const ahead = onRound({x: 0, z: 10}, {x: 0, z: 0}, 0, 1, 50), right = onRound({x: -10, z: 0}, {x: 0, z: 0}, 0, 1, 50), far = onRound({x: 0, z: 5000}, {x: 0, z: 0}, 0, 1, 50);
  near(ahead[0], 0); near(ahead[1], -10); assert.equal(ahead[2], false);
  near(right[0], 10); near(right[1], 0);
  assert.equal(far[2], true); assert.ok(Math.hypot(far[0], far[1]) <= 50.001);
});

test('streets are known by where one stands', () => {
  for (const s of plan.streets.filter(s => s.name).slice(0, 12)) assert.ok(streetAt(plan.streets, ...s.line[0]), s.name);
  assert.equal(streetAt(plan.streets, 5000, 5000), null);
});

test('settings survive nonsense', () => {
  const plain = checkSettings(null);
  for (const bad of [undefined, 7, 'x', [], {lang: 'xx', name: 5, code: '<script>', level: 'ultra', hour: 'noon', look: NaN, invert: 'yes', calm: 1, hints: 'walk', mark: [1]}, {hints: [{}, 4, 'A B'], mark: [NaN, 3], hour: Infinity}]) assert.deepEqual(checkSettings(bad), plain);
  assert.equal(checkSettings({hour: 99}).hour, 23.75); assert.equal(checkSettings({look: -4}).look, .3);
  assert.equal([...checkSettings({name: 'x'.repeat(500)}).name].length, 20);
  assert.equal(checkSettings({lang: '__proto__'}).lang, null);
});

test('settings are kept, and storage that refuses does not matter', () => {
  let kept = '{"name":"Mira","level":"low"'; // cut off
  const s = new Settings({read: () => kept, keep: text => { kept = text; }}), told = [];
  assert.equal(s.name, ''); s.on('change', p => told.push(p));
  s.set({name: 'Mira', level: 'low', hour: 21});
  assert.deepEqual(told, [{name: 'Mira', level: 'low', hour: 21}]);
  assert.deepEqual(new Settings({read: () => kept, keep() {}}).all, s.all);
  assert.equal(new Settings({read() { throw new Error('forbidden'); }, keep() {}}).level, 'auto');
});

test('the ready people: a code, a name in both languages and a picture each', () => {
  assert.equal(WHO.length, SHEET.count); assert.ok(existsSync(`public/${SHEET.file}`) || existsSync(`public/city/${SHEET.file}`), SHEET.file);
  assert.equal(new Set(WHO.map(w => w.id)).size, WHO.length);
  for (const {id, en, ar, high, code} of WHO) assert.ok(en && ARABIC.test(ar) && high > 400 && high < SHEET.height && findCode(code), id);
});

test('credits of every shape are read, and only safe links stay links', () => {
  assert.deepEqual(entries([{title: 'A', author: 'B', licence: 'CC0-1.0', address: 'https://a.example/x'}, {title: 'A', author: 'B', licence: 'CC0-1.0', address: 'https://a.example/x'}]), [{name: 'A', author: 'B', url: 'https://a.example/x', licence: 'CC0-1.0'}]);
  assert.deepEqual(entries({works: [{name: 'A', url: 'javascript:alert(1)', license: 'MIT'}]}), [{name: 'A', author: '', url: '', licence: 'MIT'}]);
  assert.deepEqual(entries({items: [{what: ['a', 'b'], by: 'C'}, null, 4, {}]}), [{name: 'a, b', author: 'C', url: '', licence: ''}]);
  assert.deepEqual(entries(null), []);
  for (const f of ['cars', 'sounds', 'things']) { const file = `public/city/${f}/credits.json`; if (existsSync(file)) for (const e of entries(JSON.parse(readFileSync(file, 'utf8')))) assert.ok(e.name && e.licence, `${f}: ${e.name}`); }
});
