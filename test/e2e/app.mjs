// Uses the app in a real browser the way a person would, and checks what comes out.
//   node test/e2e/app.mjs [--out folder] [--url http://...] [--webgpu] [--dark] [--only words,words]
// --out keeps pictures and saved files; --url tests an app that is already being served;
// --only runs the steps whose names contain one of the words.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer as createPage} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {findCode, packLink, unpackLink} from '../../src/app/character.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
const out = flag('out') ?? mkdtempSync(join(tmpdir(), 'app-')), webgpu = args.includes('--webgpu');
mkdirSync(out, {recursive: true});

const server = await createServer({root: fileURLToPath(new URL('../..', import.meta.url)), logLevel: 'silent', server: {port: 0}});
await server.listen();
const local = `http://localhost:${server.httpServer.address().port}/`, base = (flag('url') ?? local) + (webgpu ? '' : '?gl=webgl');
const browser = await chromium.launch({args: webgpu
  ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});

const PATIENCE = webgpu ? 900000 : 240000; // drawing without a graphics card is slow, more so on a busy machine
const problems = [], results = [], inner = [], only = flag('only')?.split(',');
async function step(name, job) {
  if (only && !only.some(words => name.includes(words))) return;
  const t = Date.now();
  try {
    await job();
    results.push(true);
    console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (error) {
    await Promise.all(inner.splice(0).map(context => context.close()));
    results.push(false);
    console.log(`FAIL  ${name}\n      ${String(error.message).split('\n').slice(0, 6).join('\n      ')}`);
  }
}

function watch(page) {
  page.setDefaultTimeout(PATIENCE);
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  return page;
}
async function open(width, height, hash = '') {
  const context = await browser.newContext({
    viewport: {width, height}, hasTouch: width < 800, colorScheme: args.includes('--dark') ? 'dark' : 'light', acceptDownloads: true
  });
  const page = watch(await context.newPage());
  await page.goto(base + hash);
  await page.waitForSelector('html[data-app=open]', {state: 'attached', timeout: PATIENCE});
  return page;
}
const ready = page => page.waitForSelector('html[data-state=ready]', {state: 'attached', timeout: PATIENCE});
/** The character on screen, read from the address bar, which is what a copied link holds. */
async function current(page) {
  await ready(page);
  await page.waitForTimeout(900);
  const {hash} = new URL(page.url());
  assert.match(hash, /^#[A-Za-z0-9-]+$/); // all that gets through to a page inside another one
  return unpackLink(findCode(hash));
}
const picture = (page, name) => page.screenshot({path: join(out, `${name}.png`)});
const saved = async (page, button, name) => {
  const [download] = await Promise.all([page.waitForEvent('download', {timeout: PATIENCE}), page.getByRole('button', {name: button}).click()]);
  await download.saveAs(join(out, name));
  return readFileSync(join(out, name));
};

try {
  let page, state;
  /** The page and the person of the steps before, or new ones where those were left out. */
  const start = async () => { page ??= await open(1280, 800); state ??= await current(page); };
  await step('opens with an example on the stage and ideas beside it', async () => {
    page = await open(1280, 800);
    if (webgpu) assert.ok(await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter())), 'this browser has no WebGPU');
    state = await current(page);
    assert.ok(state.spec.wear.length > 0);
    assert.equal(await page.getByLabel('Describe a person').inputValue(), state.text);
    assert.ok(state.text && await page.getByRole('button', {name: 'woman in a hijab, waving'}).isVisible());
    await picture(page, '0-first');
    assert.match(await page.locator('#person').getAttribute('aria-label'), /3D person.*wearing/);
  });

  await step('understands “Asia, black, ugly”', async () => {
    await start();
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
    await start();
    const before = (await current(page)).spec.heightCm;
    await page.getByRole('tab', {name: 'Body'}).click();
    await page.getByRole('slider', {name: 'Height'}).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    assert.equal((await current(page)).spec.heightCm, before + 4);
    for (let i = 0; i < 4; i++) await page.getByRole('button', {name: 'Undo'}).click();
    assert.equal((await current(page)).spec.heightCm, before);
  });

  await step('changes the colour of a garment', async () => {
    await start();
    await page.getByRole('tab', {name: 'Clothes'}).click();
    await page.locator('.wearing input[type=color]').first().fill('#2244cc');
    state = await current(page);
    assert.ok(JSON.stringify(state.spec.wear).includes('#2244cc'));
    await picture(page, '3-colour');
  });

  await step('finds a movement and plays it', async () => {
    await start();
    await page.getByRole('tab', {name: 'Motion'}).click();
    const sheets = await page.locator('#panel-motion .picture').evaluateAll(all => [...new Set(all.map(p => p.style.backgroundImage.slice(5, -2)))]);
    assert.ok(sheets.length > 0 && await page.evaluate(async all => (await Promise.all(all.map(url => fetch(url)))).every(r => r.ok), sheets), 'pictures are missing');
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

  if (webgpu) await step('grows hair strand by strand, and cuts it off again', async () => {
    await start();
    await page.getByRole('tab', {name: 'Hair'}).click();
    const strands = page.getByRole('group', {name: 'Strand by strand'});
    await strands.getByRole('radio').nth(1).check({force: true});
    assert.ok((await current(page)).spec.strands);
    await picture(page, '4-strands');
    await strands.getByRole('radio', {name: 'Off'}).check({force: true});
    state = await current(page);
    assert.equal(state.spec.strands, null);
  });

  await step('is drawn with every pixel once it stands still', async () => {
    await start();
    const bench = page.getByRole('group', {name: 'View'});
    await bench.getByRole('button', {name: 'Pause'}).click();
    await page.waitForFunction(() => { const c = document.querySelector('#person'); return Math.abs(c.width - c.clientWidth * Math.min(2, devicePixelRatio)) < 2; });
    await bench.getByRole('button', {name: 'Play'}).click();
  });

  await step('saves a picture', async () => {
    await start();
    await page.getByRole('button', {name: 'Save', exact: true}).click();
    await page.getByRole('switch', {name: 'Transparent background'}).check();
    const png = await saved(page, 'Save picture', 'person.png');
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 1600]);
    await picture(page, '5-save');
  });

  await step('saves a 3D file that opens again', async () => {
    await start();
    if (!await page.locator('dialog.save').isVisible()) await page.getByRole('button', {name: 'Save', exact: true}).click();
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
  await page?.keyboard.press('Escape');

  await step('brings back exactly the same person from the link', async () => {
    await start();
    const hash = new URL(page.url()).hash, again = await open(768, 1024, hash);
    assert.deepEqual(await current(again), state);
    assert.ok(await again.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await picture(again, '6-link-768');
    await again.context().close();
  });

  await step('comes back with the last person after a reload without a link', async () => {
    await start();
    await page.goto(new URL('about:blank').href);
    await page.goto(base);
    await page.waitForSelector('html[data-app=open]', {state: 'attached', timeout: PATIENCE});
    assert.deepEqual(await current(page), state);
  });

  await step('makes somebody from Arabic words with one tap', async () => {
    await start();
    await page.locator('.ideas').evaluate(d => { d.open = true; });
    await page.locator('.ideas button[lang=ar]').click();
    const {text, spec} = await current(page);
    assert.match(text, /^\p{Script=Arabic}/u);
    assert.ok(spec.age > 55 && spec.gender === 1);
    assert.equal(await page.getByLabel('Describe a person').evaluate(e => getComputedStyle(e).direction), 'rtl');
    await picture(page, '7-arabic');
  });

  await step('names everybody whose work is in here, with the licences', async () => {
    await start();
    await page.getByRole('button', {name: 'Show credits and licences'}).click();
    const licences = page.locator('dialog.credits details[id^=licence-]');
    await licences.first().waitFor();
    for (const one of await licences.all()) {
      await one.locator('summary').click();
      await one.locator('pre').filter({hasText: /licen[cs]e|copyright|CC0/i}).waitFor();
    }
    await page.getByText('SCOWL word lists').first().scrollIntoViewIfNeeded();
    await picture(page, '12-credits');
    await page.keyboard.press('Escape');
  });

  await step('works on a phone', async () => {
    const phone = await open(375, 812);
    await phone.getByLabel('Describe a person').fill('old woman, grey hair, walking');
    await phone.getByRole('button', {name: 'Create'}).click();
    assert.ok((await current(phone)).spec.age > 55);
    await picture(phone, '8-phone');
    await phone.getByRole('tab', {name: 'Hair'}).click();
    await phone.waitForTimeout(1200);
    await picture(phone, '9-phone-hair');
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone');
  });

  // The published copy lives in a closed frame of another page: no downloads, no windows, no address of its own.
  const around = createPage((_, answer) => {
    answer.setHeader('content-type', 'text/html');
    answer.end(`<!doctype html><title>around</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style>
      <iframe sandbox="allow-scripts allow-same-origin" allow="clipboard-write" src="${base}"></iframe>`);
  });
  await new Promise(done => around.listen(0, done));
  const inside = async (keeper, context) => {
    if (!context) {
      // Without movement the page only draws when something changes, which leaves time for the rest.
      inner.push(context = await browser.newContext({viewport: {width: 1000, height: 760}, acceptDownloads: true, reducedMotion: 'reduce'}));
    }
    const outer = watch(await context.newPage());
    if (keeper) await outer.addInitScript(keeper);
    await outer.goto(`http://127.0.0.1:${around.address().port}/`);
    const frame = outer.frames()[1];
    await frame.waitForSelector('html[data-app=open]', {state: 'attached', timeout: PATIENCE});
    return {outer, frame, context};
  };

  await step('hands out and takes a character code inside another page', async () => {
    await start();
    await page.close();
    const {outer, frame, context} = await inside();
    const code = `p-${await packLink(state)}`;
    await frame.getByLabel('Describe a person').fill('old bald man');
    await frame.getByRole('button', {name: 'Create'}).click();
    await frame.getByText('Hair: bald').waitFor();
    await ready(frame);
    await frame.getByRole('button', {name: 'Copy or paste a character code'}).click();
    await frame.getByRole('textbox', {name: 'Paste a character code'}).fill('p-nonsense');
    await frame.getByRole('button', {name: 'Bring this person back'}).click();
    await frame.getByText('not a whole character code').waitFor();
    await frame.getByRole('textbox', {name: 'Paste a character code'}).fill(code);
    await picture(outer, '10-code');
    await frame.getByRole('button', {name: 'Bring this person back'}).click();
    await frame.locator('dialog[open]').waitFor({state: 'detached'}); // the code has to be unpacked first
    await ready(frame);
    assert.equal(await frame.getByLabel('Describe a person').inputValue(), state.text);
    await frame.getByRole('button', {name: 'Copy or paste a character code'}).click();
    await frame.waitForFunction(code => document.querySelector('textarea.code').value === code, code);
    await frame.getByRole('button', {name: 'Copy character code'}).click();
    await frame.locator('dialog[open] [role=status]').filter({hasText: /Copied|copy it/}).waitFor();
    await outer.close();
    const again = await inside(null, context);
    await ready(again.frame);
    assert.equal(await again.frame.getByLabel('Describe a person').inputValue(), state.text, 'the last person is gone after a reload');
    // Nothing can be saved here, so the page has to say what to do instead.
    await again.frame.getByRole('button', {name: 'Save', exact: true}).click();
    await again.frame.getByRole('button', {name: 'Save picture'}).click();
    await again.frame.getByText('Press and hold the picture').waitFor();
    assert.ok(await again.frame.locator('.large img').evaluate(async i => { await i.decode(); return i.naturalWidth > 1000; }));
    await picture(again.outer, '11-no-saving');
    await context.close();
    // The browser itself reports the download that it stopped, which is what this step is about.
    for (let i = problems.length; i--;) if (/download/i.test(problems[i]) && /sandbox/i.test(problems[i])) problems.splice(i, 1);
  });

  await step('saves through the page around it, and says so when that refuses', async () => {
    const {frame, context} = await inside(() => {
      Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('Not here', 'SecurityError'); }}); // some frames do this
      window.kept = [];
      window.claude = {use: async name => name === 'downloads' ? {save: async ({filename, data}) => {
        if (window.kept.length === 1 && !window.declined) { window.declined = true; throw {code: 'declined', message: 'no'}; }
        window.kept.push([filename, data instanceof Blob, new Uint8Array(await data.slice(0, 4).arrayBuffer()).join()]);
        return {status: 'saved'};
      }} : null};
    });
    await frame.getByRole('button', {name: 'Save', exact: true}).click();
    await frame.getByRole('button', {name: 'Save picture'}).click();
    await frame.getByText('Picture saved.').waitFor();
    await frame.getByRole('button', {name: 'Save picture'}).click();
    await frame.getByText('Nothing was saved, as you chose').waitFor();
    await frame.getByRole('button', {name: 'Save 3D file'}).click();
    await frame.getByText('Unpack the zip file').waitFor({timeout: PATIENCE});
    const kept = await frame.evaluate(() => window.kept);
    assert.deepEqual(kept.map(([name, blob, head]) => [name.split('.').at(-1), blob, head]), [['png', true, '137,80,78,71'], ['zip', true, '80,75,3,4']]);
    await context.close();
  });
  around.close();

  await step('no errors in the console', async () => { assert.deepEqual(problems, []); });
} finally {
  await browser.close();
  await server.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed; pictures in ${out}`);
process.exit(results.every(Boolean) ? 0 : 1);
