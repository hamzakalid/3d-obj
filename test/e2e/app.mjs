// Uses the app in a real browser the way a person would, and checks what comes out.
//   node test/e2e/app.mjs [--out folder] [--url http://...] [--webgpu] [--dark]
// --out keeps pictures and saved files; --url tests an app that is already being served.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {unpackLink} from '../../src/app/character.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
const out = flag('out') ?? mkdtempSync(join(tmpdir(), 'app-')), webgpu = args.includes('--webgpu');
mkdirSync(out, {recursive: true});

const server = await createServer({root: new URL('../..', import.meta.url).pathname, logLevel: 'silent', server: {port: 0}});
await server.listen();
const local = `http://localhost:${server.httpServer.address().port}/`, base = (flag('url') ?? local) + (webgpu ? '' : '?gl=webgl');
const browser = await chromium.launch({args: webgpu
  ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});

const problems = [], results = [];
async function step(name, job) {
  const t = Date.now();
  try {
    await job();
    results.push(true);
    console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (error) {
    results.push(false);
    console.log(`FAIL  ${name}\n      ${String(error.message).split('\n').slice(0, 6).join('\n      ')}`);
  }
}

async function open(width, height, hash = '') {
  const context = await browser.newContext({
    viewport: {width, height}, hasTouch: width < 800, colorScheme: args.includes('--dark') ? 'dark' : 'light', acceptDownloads: true
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000); // drawing without a graphics card is slow
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(base + hash);
  await page.waitForSelector('html[data-app=open]', {state: 'attached', timeout: 90000});
  return page;
}
const ready = page => page.waitForSelector('html[data-state=ready]', {state: 'attached', timeout: 60000});
/** The character on screen, read from the address bar, which is what a copied link holds. */
async function current(page) {
  await ready(page);
  await page.waitForTimeout(900);
  return unpackLink(new URL(page.url()).hash.slice(3));
}
const picture = (page, name) => page.screenshot({path: join(out, `${name}.png`)});
const saved = async (page, button, name) => {
  const [download] = await Promise.all([page.waitForEvent('download', {timeout: 240000}), page.getByRole('button', {name: button}).click()]);
  await download.saveAs(join(out, name));
  return readFileSync(join(out, name));
};

try {
  let page, state;
  await step('opens with somebody dressed on the stage', async () => {
    page = await open(1280, 800);
    state = await current(page);
    assert.ok(state.spec.wear.length > 0);
    assert.match(await page.locator('#person').getAttribute('aria-label'), /3D person.*wearing/);
  });

  await step('understands “Asia, black, ugly”', async () => {
    await page.getByLabel('Describe a person').click();
    await page.keyboard.type('Asia, black, ugly');
    await page.keyboard.press('Enter');
    state = await current(page);
    assert.equal(state.text, 'Asia, black, ugly');
    assert.deepEqual(await page.locator('.gloss .word').allTextContents(), ['Asia', 'black', 'ugly']);
    assert.ok(state.spec.ancestry.asian > .5);
    await picture(page, '1-words');
  });

  await step('switches what “black” means', async () => {
    const chip = page.locator('.gloss li', {hasText: 'black'}).first(), before = state.spec;
    assert.ok(await chip.getByRole('radio').count() > 2);
    await chip.getByRole('radio', {name: /skin/i}).check();
    state = await current(page);
    assert.notEqual(state.spec.skin.color, before.skin.color);
    assert.deepEqual(state.spec.ancestry, before.ancestry);
    await chip.getByRole('radio', {name: /clothes/i}).check();
    state = await current(page);
    assert.equal(state.spec.skin.color, before.skin.color);
    await picture(page, '2-clothes-black');
  });

  await step('ignores a word and takes it back', async () => {
    const before = state.spec;
    await page.getByRole('button', {name: 'Ignore “Asia”'}).click();
    await page.getByRole('button', {name: 'Use “Asia” again'}).click();
    assert.deepEqual((await current(page)).spec, before);
  });

  await step('changes the height with the keyboard, then undoes it', async () => {
    const before = (await current(page)).spec.heightCm;
    await page.getByRole('tab', {name: 'Body'}).click();
    await page.getByRole('slider', {name: 'Height'}).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    assert.equal((await current(page)).spec.heightCm, before + 4);
    for (let i = 0; i < 4; i++) await page.getByRole('button', {name: 'Undo'}).click();
    assert.equal((await current(page)).spec.heightCm, before);
  });

  await step('changes the colour of a garment', async () => {
    await page.getByRole('tab', {name: 'Clothes'}).click();
    await page.locator('.wearing input[type=color]').first().fill('#2244cc');
    state = await current(page);
    assert.ok(JSON.stringify(state.spec.wear).includes('#2244cc'));
    await picture(page, '3-colour');
  });

  await step('finds a movement and plays it', async () => {
    await page.getByRole('tab', {name: 'Motion'}).click();
    await page.getByLabel('Find a movement').fill('wave');
    await page.locator('#panel-motion .gallery').getByRole('radio').first().check({force: true});
    const old = state.spec.animation;
    state = await current(page);
    assert.notEqual(state.spec.animation, old);
    const frames = [];
    for (let i = 0; i < 3; i++) { frames.push((await page.locator('#person').screenshot()).toString('base64')); await page.waitForTimeout(500); }
    assert.equal(new Set(frames).size, 3, 'the person does not move');
    await picture(page, '4-wave');
  });

  await step('saves a picture', async () => {
    await page.getByRole('button', {name: 'Save', exact: true}).click();
    await page.getByRole('switch', {name: 'Transparent background'}).check();
    const png = await saved(page, 'Save picture', 'person.png');
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 1600]);
    await picture(page, '5-save');
  });

  await step('saves a 3D file that opens again', async () => {
    const glb = await saved(page, 'Save 3D file', 'person.glb');
    assert.equal(glb.toString('latin1', 0, 4), 'glTF');
    assert.equal(glb.readUInt32LE(8), glb.length);
    const other = await (await browser.newContext()).newPage();
    await other.route('**/blank.html', r => r.fulfill({contentType: 'text/html', body: '<!doctype html><title>check</title>'}));
    await other.route('**/person.glb', r => r.fulfill({contentType: 'model/gltf-binary', body: glb}));
    await other.goto(`${local}blank.html`);
    const report = await other.evaluate(async () => (await import('/test/e2e/check-glb.js')).checkGlb('/person.glb'));
    report.pictures.forEach((p, i) => writeFileSync(join(out, `glb-${i}.jpg`), Buffer.from(p.split(',')[1], 'base64')));
    assert.ok(report.bones > 60, `${report.bones} bones`);
    assert.equal(report.animations.length, 1);
    assert.ok(report.animations[0].seconds > .5);
    assert.equal(new Set(report.pictures).size, 3, 'the movement in the file does not move the person');
    assert.ok(report.meshes.every(m => m.skinned));
    assert.ok(report.meshes.some(m => m.morphs.includes('blink')));
    assert.ok(report.textures > 3);
    const [low, high] = report.heights[0], tall = state.spec.heightCm / 100;
    assert.ok(Math.abs(low) < .02 && high > tall - .02 && high < tall + .45, `from ${low} to ${high} m for a person of ${tall} m`);
    console.log(`      ${(glb.length / 1e6).toFixed(1)} MB, ${report.meshes.length} meshes, ${report.bones} bones, “${report.animations[0].name}” ${report.animations[0].seconds.toFixed(1)} s`);
  });
  await page.keyboard.press('Escape');

  await step('brings back exactly the same person from the link', async () => {
    const hash = new URL(page.url()).hash, again = await open(768, 1024, hash);
    assert.deepEqual(await current(again), state);
    assert.ok(await again.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await picture(again, '6-link-768');
    await again.context().close();
  });

  await step('works on a phone', async () => {
    const phone = await open(375, 812);
    await phone.getByLabel('Describe a person').fill('old woman, grey hair, walking');
    await phone.getByRole('button', {name: 'Create'}).click();
    assert.ok((await current(phone)).spec.age > 55);
    await picture(phone, '7-phone');
    await phone.getByRole('tab', {name: 'Hair'}).click();
    await phone.waitForTimeout(1200);
    await picture(phone, '8-phone-hair');
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone');
  });

  await step('no errors in the console', async () => { assert.deepEqual(problems, []); });
} finally {
  await browser.close();
  await server.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed; pictures in ${out}`);
process.exit(results.every(Boolean) ? 0 : 1);
