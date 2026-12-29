// Uses the app in a real browser the way a person would, and checks what comes out.
//   node test/e2e/app.mjs [--out folder] [--url http://...] [--webgpu] [--dark] [--only words,phone]
// --out keeps pictures of every screen and the saved files; --url tests an app that is already being served;
// --only runs the steps whose names contain one of the words.
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer as createPage} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {findCode, packLink, unpackLink} from '../../src/app/character.js';
import {understand} from '../../src/parse/index.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
const out = flag('out') ?? mkdtempSync(join(tmpdir(), 'app-')), webgpu = args.includes('--webgpu');
mkdirSync(out, {recursive: true});

const root = fileURLToPath(new URL('../..', import.meta.url));
const catalogues = Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, JSON.parse(readFileSync(join(root, `public/data/${kind}/index.json`)))]));
const server = await createServer({ // with a cache of its own, so that no other server changes it on the way
  root, logLevel: 'silent', server: {port: 0, hmr: false}, cacheDir: join(root, 'node_modules/.vite-e2e'), optimizeDeps: {include: ['three/addons/loaders/GLTFLoader.js']}
});
await server.listen();
const local = `http://localhost:${server.httpServer.address().port}/`, base = (flag('url') ?? local) + (webgpu ? '' : '?gl=webgl');
const face = join(root, 'test/fixtures/photo/face.jpg'), film = join(out, 'camera.mjpeg'); // what the camera sees
writeFileSync(film, Buffer.concat(Array(30).fill(readFileSync(face))));
const browser = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${film}`, ...webgpu
  ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]});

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
/** A page of its own. moving: with animation; without, the page only draws when something changes, which leaves time for the rest. */
async function open(width, height, {hash = '', app = 'studio', moving = false, letters = '100%'} = {}) {
  const context = await browser.newContext({
    viewport: {width, height}, hasTouch: width < 800, colorScheme: args.includes('--dark') ? 'dark' : 'light', acceptDownloads: true, reducedMotion: moving ? 'no-preference' : 'reduce'
  });
  const page = watch(await context.newPage());
  if (letters !== '100%') await page.addInitScript(size => document.addEventListener('readystatechange', () => { document.documentElement.style.fontSize = size; }, {once: true}), letters);
  await page.goto(base + hash);
  await page.waitForSelector(`html[data-app=${app}]`, {state: 'attached', timeout: PATIENCE});
  return page;
}
const ready = page => page.waitForSelector('html[data-app=studio][data-state=ready]', {state: 'attached', timeout: PATIENCE});
/** The character on screen, read from the address bar, which is what a copied link holds. */
async function current(page) {
  await ready(page);
  await page.waitForTimeout(900);
  const {hash} = new URL(page.url());
  assert.match(hash, /^#[A-Za-z0-9-]+$/); // all that gets through to a page inside another one
  return unpackLink(findCode(hash));
}
const picture = (page, name) => page.screenshot({path: join(out, `${name}.png`), timeout: PATIENCE});
const saved = async (page, button, name) => {
  const [download] = await Promise.all([page.waitForEvent('download', {timeout: PATIENCE}), page.getByRole('button', {name: button}).click()]);
  await download.saveAs(join(out, name));
  return readFileSync(join(out, name));
};
/** Opens a panel from the rail. */
async function panel(page, name) {
  const tab = page.locator('.rail').getByRole('button', {name, exact: true});
  if (await tab.getAttribute('aria-expanded') !== 'true') await tab.click();
}
const describe = async (page, text) => {
  await panel(page, 'Words');
  await page.locator('#description').fill(text);
  await page.locator('#description').press('Enter');
};
/** The contact sheet, once so many pictures are on it. */
const sheet = (page, many) => page.waitForFunction(n => document.querySelectorAll('.six canvas').length >= n, many, {timeout: PATIENCE});
/** What sticks out of the page sideways, except for rows that scroll on their own. */
const tooWide = page => page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => {
  const {width, right, left} = e.getBoundingClientRect();
  if (!width || (right <= innerWidth + 1 && left >= -1)) return false;
  for (let p = e; p !== document.body; p = p.parentElement) if (p.matches('.set, .stage, .wires, .sr') || /auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return false;
  return true;
}).map(e => e.outerHTML.slice(0, 120)));

try {
  let page, state;
  /** The page and the person of the steps before, or new ones where those were left out. */
  const start = async () => {
    if (!page) {
      page = await open(1280, 800, {app: 'first'});
      await page.locator('#first-words').fill('Asia, black, ugly');
      await page.keyboard.press('Enter');
    }
    state ??= await current(page);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); // what a failed step left open
  };

  await step('first visit: shows a line-up of people before there is any 3D', async () => {
    page = await open(1280, 800, {app: 'first'});
    if (webgpu) assert.ok(await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter())), 'this browser has no WebGPU');
    const people = page.locator('.line button:visible');
    assert.ok(await people.count() >= 5);
    assert.ok(await page.locator('.line img').evaluateAll(async all => (await Promise.all(all.map(i => i.decode().then(() => i.naturalWidth > 100, () => false)))).every(Boolean)), 'pictures are missing');
    assert.deepEqual(await tooWide(page), []);
    await picture(page, '01-first-visit');
  });

  await step('first visit: brings somebody from the line-up onto the stage', async () => {
    page ??= await open(1280, 800, {app: 'first'});
    const who = page.locator('.line button').first(), words = await who.innerText();
    await who.click();
    await page.waitForTimeout(400);
    await picture(page, '02-loading');
    state = await current(page);
    assert.equal(state.text, words);
    assert.ok(state.spec.wear.length > 0 && state.scene.paper);
    assert.equal(await page.locator('#description').inputValue(), words);
    assert.match(await page.locator('#person').getAttribute('aria-label'), /3D person.*wearing/);
  });

  await step('first visit: letters twice as large cover nobody', async () => {
    for (const [width, height] of [[1280, 800], [1024, 768], [390, 844]]) {
      const other = await open(width, height, {app: 'first', letters: '200%'});
      await other.waitForTimeout(300);
      const [words, heads] = await other.evaluate(() => [document.querySelector('.help').getBoundingClientRect().bottom, Math.min(...[...document.querySelectorAll('.line img')].filter(i => i.checkVisibility()).map(i => i.getBoundingClientRect().top))]);
      assert.ok(words <= heads + 4, `${width} × ${height}: the words end at ${words}, the heads begin at ${heads}`);
      assert.deepEqual(await tooWide(other), []);
      await other.context().close();
    }
  });

  await step('first visit: Enter pressed again and again still makes one person', async () => {
    const other = await open(1280, 800, {app: 'first'}), box = other.locator('#first-words');
    await box.focus();
    await other.keyboard.insertText('old man, '.repeat(60));
    await other.getByText('Only 400 characters fit in here').waitFor();
    await box.fill('old man');
    for (let i = 0; i < 4; i++) await other.keyboard.press('Enter');
    assert.equal(await other.locator('.loading').count(), 1);
    await other.locator('.studio').waitFor({state: 'attached'});
    assert.ok(await other.evaluate(() => !document.querySelector('.loading') || document.querySelector('.studio').inert), 'the keyboard reaches the studio behind the paper');
    await ready(other);
    assert.equal(await other.locator('.loading').count(), 0);
    assert.ok(await other.getByRole('button', {name: 'Undo'}).isDisabled(), 'there is something to undo already');
    assert.equal(await other.evaluate(() => document.activeElement.id), 'description');
    await other.context().close();
  });

  await step('words: understands “Asia, black, ugly”', async () => {
    await start();
    await describe(page, 'Asia, black, ugly');
    state = await current(page);
    assert.equal(state.text, 'Asia, black, ugly');
    assert.deepEqual(await page.locator('.gloss li .big').allTextContents(), ['Asia', 'black', 'ugly']);
    assert.ok(state.spec.ancestry.asian > .5);
  });

  await step('words: develops six people for them, and brings another one onto the stage', async () => {
    await start();
    await sheet(page, 6);
    await picture(page, '03-words');
    const before = state, third = page.locator('.six button').nth(2);
    await page.locator('#description').fill('Asia, black, ugly, hat');
    await third.click();
    state = await current(page);
    assert.equal(await page.locator('#description').inputValue(), 'Asia, black, ugly, hat', 'words that were not sent yet are lost');
    await page.locator('#description').fill(state.text);
    assert.notEqual(state.seed, before.seed);
    assert.equal(state.text, before.text);
    assert.equal(await third.getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', {name: 'Undo'}).click();
    state = await current(page);
    assert.deepEqual(state, before);
    await page.getByRole('button', {name: 'Six more'}).click();
    state = await current(page);
    assert.notEqual(state.seed, before.seed);
  });

  await step('words: everybody on the contact sheet keeps their own picture and remarks', async () => {
    const who = {text: 'scottish man kilt', choices: {}, scene: {paper: '#6fb3c4', light: 'soft'}, seed: 1};
    const other = await open(1280, 800, {hash: `#p-${await packLink({...who, spec: understand(who.text, catalogues, {seed: 1}).spec})}`}), cells = other.locator('.six button');
    const pictures = async () => {
      await sheet(other, 6);
      await other.waitForTimeout(5000);
      return other.locator('.six canvas, .pic canvas').evaluateAll(all => all.map(c => c.toDataURL()));
    };
    const before = await pictures();
    await other.evaluate(() => { // back to the first while the pictures of the second are being taken
      const pic = document.querySelector('.pic.hair'), look = () => pic.firstChild.toDataURL(), first = look();
      new MutationObserver((_, all) => {
        if (look() === first) return;
        all.disconnect();
        document.querySelector('button[aria-label=Undo]').click();
      }).observe(pic, {childList: true});
      document.querySelectorAll('.six button')[1].click();
    });
    await other.waitForFunction(() => document.querySelector('button[aria-label=Undo]').disabled && !document.querySelector('button[aria-label=Redo]').disabled);
    await current(other);
    assert.deepEqual((await pictures()).map((p, i) => p === before[i]), before.map(() => true), 'pictures of somebody else');
    for (const i of [3, 5]) {
      await cells.nth(i).click();
      const {seed} = await current(other);
      assert.deepEqual(await other.locator('.notes p').allTextContents(), understand(who.text, catalogues, {seed}).notes.map(n => n.text), `the remarks for number ${i + 1} are about somebody else`);
    }
    await other.context().close();
  });

  await step('words: switches what “black” means', async () => {
    await start();
    const chip = page.locator('.gloss li', {hasText: 'black'}).first(), before = state.spec;
    assert.ok(await chip.getByRole('radio').count() > 2);
    await chip.getByRole('radio', {name: 'Skin'}).check({force: true});
    state = await current(page);
    assert.notEqual(state.spec.skin.color, before.skin.color);
    assert.deepEqual(state.spec.ancestry, before.ancestry);
    await chip.getByRole('radio', {name: 'Clothes'}).check({force: true});
    state = await current(page);
    assert.equal(state.spec.skin.color, before.skin.color);
  });

  await step('words: leaves a word out and takes it back', async () => {
    await start();
    const before = state.spec;
    await page.getByRole('button', {name: 'Leave out “Asia”'}).click();
    await page.getByRole('button', {name: 'Use “Asia” again'}).click();
    assert.deepEqual((await current(page)).spec, before);
  });

  await step('clothes: gives a garment another colour', async () => {
    await start();
    await panel(page, 'Clothes');
    await page.locator('.worn .dot').first().click();
    await page.locator('.clothes input[type=color]').first().fill('#2244cc');
    state = await current(page);
    assert.ok(JSON.stringify(state.spec.wear).includes('#2244cc'));
    await picture(page, '04-clothes');
  });

  await step('clothes: a dress of one’s own is made, kept, and goes along in links and files', async () => {
    const own = await open(1280, 800, {hash: `#p-${await packLink({text: 'a woman', seed: 7, choices: {}, spec: {seed: 7, gender: 0}})}`});
    inner.push(own.context());
    await ready(own);
    const clothes = own.locator('.panel.clothes'), room = clothes.locator('.tailor'), tiles = clothes.locator('.items .item');
    await panel(own, 'Clothes');
    await clothes.locator('.store .opt', {hasText: 'Yours'}).click();
    await clothes.getByText('Nothing made yet.').waitFor();
    await clothes.getByRole('button', {name: 'Make clothes'}).click();
    await room.getByRole('heading', {name: 'Make clothes'}).waitFor();
    assert.ok(await clothes.getByLabel('Find clothes').isHidden(), 'the room takes the place of the wardrobe');
    // They put on what is being made, with every change: first a top, then a dress in place of it.
    assert.equal((await current(own)).spec.wear.find(w => w.design)?.design.kind, 'top');
    await room.getByText('Dress', {exact: true}).click();
    await room.getByRole('slider', {name: 'Flare'}).fill('0.3');
    await room.getByText('Cloth', {exact: true}).click();
    await room.getByText('Silk', {exact: true}).click();
    await room.getByText('Details', {exact: true}).click();
    await room.getByText('Flowers', {exact: true}).click();
    await room.getByRole('switch', {name: /A belt/}).check();
    await room.getByLabel('Words on it').fill('Hello');
    await room.getByLabel('Its name').fill('Garden dress');
    await own.waitForTimeout(1500);
    const made = await current(own), worn = made.spec.wear.filter(w => w.design), [{design}] = worn;
    assert.equal(worn.length, 1, 'one try takes the place of the one before');
    assert.deepEqual([design.kind, design.flare, design.fabric, design.print, design.belt, design.words, design.name], ['dress', .3, 'silk', 'flowers', true, 'Hello', 'Garden dress']);
    assert.match(worn[0].id, /^own-[0-9a-z]{14}$/);
    assert.ok(!made.spec.wear.some(w => ['top', 'bottom'].includes(catalogues.wear.find(i => i.id === w.id)?.slot)), 'a dress takes the place of top and trousers');
    assert.equal(await room.locator('[role=status]').textContent(), '');
    assert.deepEqual(await tooWide(own), []);
    await picture(own, '28-tailor');
    // Kept: it hangs under Yours with a picture of its own.
    await room.getByRole('button', {name: 'Keep it'}).click();
    await room.getByText('“Garden dress” hangs under Yours in Clothes, on this device.').waitFor();
    assert.ok(await room.getByRole('button', {name: 'Kept'}).isDisabled());
    await room.getByRole('button', {name: '‹ All clothes'}).click();
    await tiles.filter({hasText: 'Garden dress'}).waitFor();
    assert.equal(await tiles.count(), 1, 'what was only tried on is gone');
    assert.ok(await tiles.first().locator('input').isChecked());
    assert.match(await tiles.first().locator('.thing').getAttribute('style'), /data:image\/webp/);
    await own.locator('.worn', {hasText: 'Garden dress'}).waitFor();
    await picture(own, '29-yours');
    // The link holds the design: on another device, where nothing is kept, they wear the same dress.
    const other = await open(1000, 760, {hash: new URL(own.url()).hash});
    inner.push(other.context());
    assert.deepEqual((await current(other)).spec.wear.find(w => w.design)?.design, design);
    await panel(other, 'Clothes');
    await other.locator('.worn', {hasText: 'Garden dress'}).waitFor();
    assert.match(await other.locator('.worn .thing').first().getAttribute('style'), /data:image\/svg/);
    await other.context().close();
    // A file for another program has the dress in it, under its name.
    await own.getByRole('button', {name: 'Export', exact: true}).click();
    await own.getByRole('radio', {name: /Blender/}).check({force: true});
    const glb = await saved(own, 'Save for Blender', 'dress.glb');
    assert.equal(glb.toString('latin1', 0, 4), 'glTF');
    const file = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.ok(file.nodes.some(n => /Garden_dress/.test(n.name ?? '')), 'the dress is in the file');
    assert.ok(file.materials.some(m => /Garden_dress/.test(m.name ?? '') && m.pbrMetallicRoughness?.baseColorTexture && m.normalTexture), 'with its picture and its weave');
    await own.keyboard.press('Escape');
    // It is still there when the page is opened again, can be changed, and goes when it is removed.
    await own.reload();
    await ready(own);
    await panel(own, 'Clothes');
    await tiles.filter({hasText: 'Garden dress'}).waitFor();
    await clothes.getByRole('button', {name: 'Change “Garden dress”'}).click();
    await room.getByRole('heading', {name: 'Make clothes'}).waitFor();
    assert.equal(await room.getByLabel('Its name').inputValue(), 'Garden dress');
    assert.ok(await room.getByRole('button', {name: 'Kept'}).isDisabled());
    await room.getByRole('button', {name: '‹ All clothes'}).click();
    await clothes.getByRole('button', {name: 'Remove it from Yours'}).click();
    await clothes.getByText('“Garden dress” is off this device.').waitFor();
    assert.ok((await current(own)).spec.wear.some(w => w.design?.name === 'Garden dress'), 'they wear it until they change');
    await own.context().close();
  });

  await step('hair and face: every panel opens with this person in it', async () => {
    await start();
    for (const [i, name] of ['Hair', 'Face'].entries()) {
      await panel(page, name);
      await page.waitForTimeout(1500);
      await picture(page, `0${5 + i}-${name.toLowerCase()}`);
      assert.deepEqual(await tooWide(page), []);
    }
  });

  await step('face: ready-made parts, sliders, feelings and Google’s own directions', async () => {
    await start();
    await panel(page, 'Face');
    const face = page.locator('.panel.face'), choose = name => face.getByRole('radio', {name, exact: true}).check({force: true}), slider = name => face.getByRole('slider', {name, exact: true});
    const press = async (name, key, times) => { await slider(name).focus(); for (let i = 0; i < times; i++) await page.keyboard.press(key); };
    const picturesOf = async () => assert.ok(await face.locator('.item:visible').evaluateAll(all => all.length > 5 && all.every(i => /url/.test(i.querySelector('.thing').style.backgroundImage))), 'pictures are missing');
    for (const name of ['Eyes', 'Brows', 'Nose', 'Mouth', 'Cheeks', 'Jaw', 'Ears', 'Face']) { await choose(name); await picturesOf(); assert.deepEqual(await tooWide(page), []); }
    await choose('Nose');
    await choose('Big');
    await press('Tip', 'ArrowRight', 4);
    state = await current(page);
    assert.ok(state.spec.sculpt.nose_long > .3 && Math.abs(state.spec.sculpt.nose_tip_up - .2) < 1e-6, JSON.stringify(state.spec.sculpt));
    await page.waitForTimeout(1500);
    await picture(page, '06-face-nose');
    await face.getByRole('button', {name: 'Back to natural'}).click();
    state = await current(page);
    assert.ok(!Object.keys(state.spec.sculpt ?? {}).some(name => name.startsWith('nose')), JSON.stringify(state.spec.sculpt));
    await page.getByRole('button', {name: 'Undo'}).click();
    await choose('Feeling');
    await picturesOf();
    await choose('Smirking');
    await press('Turn the head', 'ArrowRight', 6);
    state = await current(page);
    assert.ok(state.spec.muscles?.lip_corner_puller_l > .5 && state.spec.look?.head_turn > .2 && state.spec.sculpt?.nose_long > .3, JSON.stringify([state.spec.muscles, state.spec.look, state.spec.sculpt]));
    await page.waitForTimeout(1500);
    await picture(page, '06-face-feeling');
    await face.getByText('Muscles of the face').click();
    await face.getByText('Jaw', {exact: true}).last().click();
    await press('Open', 'ArrowRight', 5);
    assert.ok(Math.abs((await current(page)).spec.muscles.jaw_drop - .25) < 1e-6);
    await choose('Happy');
    state = await current(page);
    assert.ok(state.spec.expression.happy > .3 && !state.spec.muscles && !state.spec.look);
    await choose('Skin');
    await picture(page, '06-face-skin');
    await choose('Google');
    await press('Head 1', 'ArrowRight', 12);
    await face.getByRole('button', {name: 'Next'}).click();
    await slider('Head 11').waitFor();
    state = await current(page);
    assert.ok(Math.abs(state.spec.google.head_000 - 1.2) < 1e-6, JSON.stringify(state.spec.google));
    await page.waitForTimeout(1500);
    await picture(page, '06-face-google');
    assert.deepEqual(await tooWide(page), []);
  });

  await step('face: the main sliders, skin and lips of one’s own, and all of it made to fit again', async () => {
    await start();
    await panel(page, 'Face');
    const face = page.locator('.panel.face'), choose = name => face.getByRole('radio', {name, exact: true}).check({force: true}), slider = name => face.getByRole('slider', {name, exact: true});
    const to = async (name, key) => { await slider(name).focus(); await page.keyboard.press(key); };
    await choose('Shape');
    await choose('Main');
    await to('Width of the nose', 'Home');
    state = await current(page);
    assert.ok(state.spec.sculpt.nose_wide < -.5 && state.spec.sculpt.nostrils < 0, JSON.stringify(state.spec.sculpt));
    await to('Lips', 'End');
    await choose('Skin');
    await to('Lightness', 'Home');
    await to('Redness', 'End');
    await to('Lip shine', 'End');
    await to('Shine', 'Home');
    state = await current(page);
    const {color, ...skin} = state.spec.skin;
    assert.ok(parseInt(color.slice(1, 3), 16) < 90 && skin.redness === 1 && skin.lip_shine === 1 && skin.shine === -1, JSON.stringify(state.spec.skin));
    await page.waitForTimeout(1500);
    await picture(page, '06-face-own-skin');
    await choose('Shape');
    await face.getByRole('button', {name: 'Make it all fit'}).click();
    state = await current(page);
    assert.ok(!state.spec.skin.redness && !state.spec.skin.shine && state.spec.skin.color !== color && state.spec.sculpt.nose_wide > -.8, JSON.stringify(state.spec.skin));
    await page.waitForTimeout(1500);
    await picture(page, '06-face-main');
    assert.deepEqual(await tooWide(page), []);
  });

  await step('body: changes the height with the keyboard, then undoes it', async () => {
    await start();
    const before = (await current(page)).spec.heightCm;
    await panel(page, 'Body');
    await page.locator('.panel.body input[type=range]').first().focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    assert.equal((await current(page)).spec.heightCm, before + 4);
    await picture(page, '07-body');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key: 'ئ', code: 'KeyZ', ctrlKey: true, bubbles: true}))); // the same key on an Arabic keyboard
    assert.equal((await current(page)).spec.heightCm, before);
  });

  await step('moves: finds one, plays it and goes through it on the film', async () => {
    await start();
    await panel(page, 'Moves');
    const sheets = await page.locator('.panel.moves .thing').evaluateAll(all => [...new Set(all.map(p => p.style.backgroundImage.slice(5, -2)).filter(Boolean))]);
    assert.ok(sheets.length > 0 && await page.evaluate(async all => (await Promise.all(all.map(url => fetch(url)))).every(r => r.ok), sheets), 'pictures are missing');
    await page.getByLabel('Find a move').fill('wave');
    await page.locator('.panel.moves .items').getByRole('radio').first().check({force: true});
    const old = state.spec.animation;
    state = await current(page);
    assert.notEqual(state.spec.animation, old);
    await page.waitForFunction(() => document.querySelectorAll('.strip canvas').length === 6);
    const gate = page.getByRole('slider', {name: 'Moment in the movement'}), look = async () => (await page.locator('#person').screenshot()).toString('base64');
    await gate.focus();
    const poses = [await look()];
    for (let i = 0; i < 2; i++) { await page.keyboard.press('PageUp'); await page.waitForTimeout(400); poses.push(await look()); }
    assert.equal(new Set(poses).size, 3, 'the person does not move');
    assert.ok(Number(await gate.getAttribute('aria-valuenow')) > 1);
    await picture(page, '08-moves');
  });

  await step('backdrop: hangs another paper and changes the light', async () => {
    await start();
    await panel(page, 'Backdrop');
    await page.getByRole('radio', {name: 'Marigold'}).check({force: true});
    await page.getByRole('radio', {name: 'Sunset'}).check({force: true});
    state = await current(page);
    assert.deepEqual(state.scene, {paper: '#e8a93a', light: 'sunset'});
    await page.waitForTimeout(1500);
    await picture(page, '09-backdrop');
  });

  await step('backdrop: a fine picture has more pixels, also after a reload, and the panel says what draws it', async () => {
    const own = await open(1280, 800, {hash: `#p-${await packLink({text: 'a man', seed: 3, choices: {}, spec: {seed: 3, gender: 1}})}`});
    inner.push(own.context());
    await ready(own);
    const backdrop = own.locator('.panel.backdrop'), drawn = backdrop.locator('.drawn');
    const fine = drawn.getByRole('radio', {name: 'Fine'}), usual = drawn.getByRole('radio', {name: 'Usual'}), newer = drawn.getByRole('radio', {name: 'WebGPU'}), older = drawn.getByRole('radio', {name: 'WebGL'});
    const wide = times => own.waitForFunction(k => { const c = document.querySelector('#person'); return Math.abs(c.width - Math.floor(c.clientWidth * k)) < 2; }, times, {timeout: PATIENCE});
    await panel(own, 'Backdrop');
    assert.ok(await usual.isChecked());
    await wide(1);
    await drawn.getByText(/^\d+ × \d+ pixels once it stands still\. Fine draws more of them/).waitFor();
    await fine.check({force: true});
    await wide(2);
    const said = await drawn.locator('.note').first().textContent(), [, across] = said.match(/^(\d+) × \d+ pixels/);
    assert.equal(Number(across), await own.evaluate(() => document.querySelector('#person').width), said);
    assert.match(said, /asks more of the device/);
    assert.deepEqual(await tooWide(own), []);
    await picture(own, '09-picture');
    // What draws: the newer way where this browser has it, and the older one for whoever asks; that takes a new start.
    const again = drawn.getByRole('button', {name: 'Load again'});
    assert.ok(await again.isHidden());
    if (webgpu) {
      assert.ok(await newer.isChecked());
      await drawn.getByText(/^WebGPU is drawing/).waitFor();
      await older.check({force: true});
      await drawn.getByText('WebGL draws once the page has loaded again.').waitFor();
      await Promise.all([own.waitForEvent('load', {timeout: PATIENCE}), again.click()]);
      await ready(own);
      await panel(own, 'Backdrop');
      await drawn.getByText('WebGL is drawing, as you chose.').waitFor();
      assert.ok(await older.isChecked());
      await newer.check({force: true});
      await Promise.all([own.waitForEvent('load', {timeout: PATIENCE}), again.click()]);
      await ready(own);
      await panel(own, 'Backdrop');
      await drawn.getByText(/^WebGPU is drawing/).waitFor();
    } else {
      assert.ok(await older.isChecked());
      assert.ok(await newer.isDisabled());
      await drawn.getByText(/^WebGL is drawing/).waitFor();
      await own.reload();
      await ready(own);
      await panel(own, 'Backdrop');
    }
    assert.ok(await fine.isChecked(), 'the choice is kept on this device');
    await wide(2);
    await usual.check({force: true});
    await wide(1);
  });

  if (webgpu) await step('hair: grows it strand by strand, and cuts it off again', async () => {
    await start();
    await panel(page, 'Hair');
    const strands = page.getByRole('switch', {name: /Every strand/});
    await strands.check({force: true});
    assert.ok((await current(page)).spec.strands);
    await picture(page, '05-strands');
    await strands.uncheck({force: true});
    state = await current(page);
    assert.equal(state.spec.strands, null);
  });

  await step('stage: a click on the clothes opens them, keys turn and zoom, Escape closes', async () => {
    await start();
    await page.keyboard.press('Escape');
    if (await page.locator('.panel:visible').count()) await page.locator('.panel:visible').getByRole('button', {name: 'Close', exact: true}).click();
    await page.getByRole('button', {name: 'Show the whole person'}).click(); // the steps before may have been left out
    await page.waitForTimeout(1200);
    await page.waitForFunction(() => document.querySelector('#person').width > innerWidth * .9); // it got the room of the panel
    const {x, y, width, height} = await page.locator('#person').boundingBox(), belly = [x + width / 2, y + height * .52]; // everybody wears something there, higher up it can be a low neckline
    await page.mouse.move(...belly);
    await page.locator('.pointed').waitFor();
    await picture(page, '10-touch');
    await page.mouse.click(...belly);
    await page.locator('.panel.clothes').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.panel.clothes').waitFor({state: 'hidden'});
    await page.locator('#person').focus();
    const look = async () => (await page.locator('#person').screenshot()).toString('base64'), before = await look();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('+');
    await page.waitForTimeout(700);
    assert.notEqual(await look(), before);
    await page.getByRole('button', {name: 'Show the face'}).click();
    await page.waitForTimeout(1200);
    await picture(page, '11-face');
    await page.getByRole('button', {name: 'Show the whole person'}).click();
  });

  await step('stage: a phone laid on its side shows the person beside the panel, and nothing is lost by it', async () => {
    await start();
    await panel(page, 'Backdrop');
    /** The mean colour of the paper beside the head, as [red, green, blue]. */
    const paper = async () => {
      await page.waitForTimeout(900);
      const {x, y, width} = await page.locator('#person').boundingBox();
      const shot = await page.screenshot({clip: {x: x + width / 2 - 190, y: y + 120, width: 40, height: 8}});
      return page.evaluate(async url => {
        const pixel = new OffscreenCanvas(1, 1).getContext('2d');
        pixel.drawImage(await createImageBitmap(await (await fetch(url)).blob()), 0, 0, 1, 1);
        return [...pixel.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }, `data:image/png;base64,${shot.toString('base64')}`);
    };
    const before = await paper();
    for (const [width, height] of [[667, 375], [568, 320]]) {
      await page.setViewportSize({width, height});
      await page.waitForTimeout(500);
      const {width: w, height: h} = await page.locator('#person').boundingBox();
      assert.ok(w > 150 && h > 200, `${w} × ${h} pixels are left for the person on ${width} × ${height}`);
      assert.deepEqual(await tooWide(page), []);
      await picture(page, `11-side-${width}`);
    }
    await page.setViewportSize({width: 1280, height: 60}); // hardly any window at all
    await page.waitForTimeout(500);
    await page.setViewportSize({width: 1280, height: 800});
    const after = await paper();
    assert.ok(before.every((c, i) => Math.abs(c - after[i]) < 12), `the paper was ${before} and is ${after}`);
  });

  await step('stage: is drawn with every pixel once it stands still', async () => {
    await start();
    const play = page.locator('.reel').getByRole('button', {name: /^(Play|Pause)$/});
    if (await play.getAttribute('aria-label') === 'Pause') await play.click();
    await page.waitForFunction(() => { const c = document.querySelector('#person'); return Math.abs(c.width - c.clientWidth * Math.min(2, devicePixelRatio)) < 2; });
  });

  await step('guide: leads through every panel step by step, and follows whoever goes their own way', async () => {
    await start();
    const begin = page.getByRole('button', {name: 'Step by step'}), guide = page.locator('.guide'), opened = () => page.evaluate(() => document.documentElement.dataset.panel);
    const heading = n => guide.getByRole('heading', {name: new RegExp(`^Step ${n} of 7: `)});
    await begin.click();
    const seen = [];
    for (let i = 1; i <= 7; i++) {
      await heading(i).waitFor();
      seen.push(await opened());
      assert.ok(await guide.evaluate(e => e.parentElement.id === `panel-${document.documentElement.dataset.panel}` && e.nextElementSibling === e.parentElement.lastElementChild), 'the guide is not at the top of the open panel');
      assert.ok(await begin.isHidden());
      if (i === 3) await picture(page, '11-guide');
      if (i < 7) await guide.locator('.solid').click();
    }
    assert.deepEqual(seen, ['words', 'body', 'face', 'hair', 'clothes', 'moves', 'backdrop']);
    assert.deepEqual(await tooWide(page), []);
    // Whoever goes their own way is followed, and Back leads back.
    await panel(page, 'Hair');
    await heading(4).waitFor();
    await guide.getByRole('button', {name: 'Back'}).click();
    await heading(3).waitFor();
    assert.equal(await opened(), 'face');
    assert.ok(await guide.getByRole('heading').evaluate(e => e === document.activeElement), 'the keyboard is lost');
    // On a phone it is two rows and leaves room for what it is about.
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForTimeout(400);
    const [high, room, back] = await guide.evaluate(e => [e.offsetHeight, e.nextElementSibling.offsetHeight, e.querySelector('.back').checkVisibility()]);
    assert.ok(high < 120 && room > 180 && !back, `the guide is ${high} high and leaves ${room}`);
    assert.deepEqual(await tooWide(page), []);
    await picture(page, '11-guide-phone');
    await page.setViewportSize({width: 1280, height: 800});
    // With no panel open it waits; the last step ends it.
    await page.keyboard.press('Escape');
    assert.equal(await guide.count(), 0);
    assert.ok(await begin.isHidden());
    await panel(page, 'Backdrop');
    await guide.getByRole('button', {name: 'Done'}).click();
    await page.getByText(/^That is a whole person\./).waitFor();
    assert.equal(await guide.count(), 0);
    assert.ok(await begin.isVisible());
    // It can be stopped on the way, too.
    await begin.click();
    await heading(7).waitFor();
    await guide.getByRole('button', {name: 'Stop the guide'}).click();
    assert.equal(await guide.count(), 0);
  });

  await step('my people: keeps somebody, with a name, over a reload', async () => {
    await start();
    await page.getByRole('button', {name: 'Keep', exact: true}).click();
    await page.getByText('They hang in My people').waitFor();
    const people = page.locator('.studio .head').getByRole('button', {name: /My people/});
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('people'))[0].picture);
    await page.getByRole('button', {name: 'Kept'}).dblclick(); // two clicks are meant as one
    await page.getByText('was taken off your wall').waitFor();
    await page.locator('.toast').getByRole('button', {name: 'Undo'}).click();
    await people.click();
    const name = page.getByRole('textbox', {name: 'Name'});
    await name.fill('Amara, head chef');
    await name.press('Enter');
    await picture(page, '12-my-people');
    await page.reload();
    await ready(page);
    assert.equal(await page.getByRole('button', {name: 'Kept'}).getAttribute('aria-pressed'), 'true');
    await people.click();
    assert.equal(await name.inputValue(), 'Amara, head chef');
    assert.ok(await page.locator('.wires img').first().evaluate(async i => { await i.decode(); return i.naturalWidth > 100; }));
    await page.getByRole('button', {name: 'More for Amara, head chef'}).click();
    await page.getByRole('menuitem', {name: 'Remove'}).click();
    await page.getByText('Nobody hangs here yet').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Find somebody', 'the keyboard is lost');
    await picture(page, '13-nobody');
    await page.locator('.toast').getByRole('button', {name: 'Undo'}).click();
    await page.getByRole('button', {name: 'Open Amara, head chef'}).click();
    await page.locator('dialog.people').waitFor({state: 'hidden'});
    assert.deepEqual(await current(page), state);
  });

  await step('export: a picture without the background', async () => {
    await start();
    await page.getByRole('button', {name: 'Export', exact: true}).evaluate(button => { button.click(); button.click(); });
    await page.getByRole('radio', {name: /Picture/}).check({force: true});
    assert.equal(await page.locator('dialog.export').count(), 1, 'two clicks open two windows');
    await page.getByRole('switch', {name: /See-through/}).check({force: true});
    const png = await saved(page, 'Save picture', 'person.png');
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 1600]);
    await picture(page, '14-export');
  });

  await step('export: a character sheet shows the person from all sides', async () => {
    await start();
    const desk = page.locator('dialog.export');
    if (!await desk.isVisible()) await page.getByRole('button', {name: 'Export', exact: true}).click();
    await page.getByRole('radio', {name: /Picture/}).check({force: true});
    await desk.locator('.choices').getByText('Character sheet', {exact: true}).click();
    assert.deepEqual(await desk.locator('.choices legend').allTextContents(), ['Shape', 'Size'], 'a sheet has its own views and always its paper');
    assert.equal(await page.getByRole('switch', {name: /See-through/}).count(), 0);
    assert.deepEqual(await desk.locator('.pack li').allTextContents(), ['2400 × 1500 pixels', 'Front, three-quarter, side and back', 'The face, twice', 'Name and height']);
    const png = await saved(page, 'Save picture', 'sheet.png');
    assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 2400, 1500]);
    // Six pictures that are not one and the same: the middles of the four sides and of the two faces.
    const middles = await page.evaluate(async bytes => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type: 'image/png'})), pen = Object.assign(document.createElement('canvas'), {width: 2400, height: 1500}).getContext('2d');
      pen.drawImage(image, 0, 0);
      return [[270, 700], [710, 700], [1150, 700], [1590, 700], [2090, 400], [2090, 1000], [30, 700]].map(([x, y]) => [...pen.getImageData(x - 40, y - 40, 80, 80).data].reduce((sum, v, i) => sum + v * (i % 7 + 1), 0));
    }, [...png]);
    assert.equal(new Set(middles).size, 7, 'views are the same or missing');
    await picture(page, '14-export-sheet');
    assert.deepEqual(await tooWide(page), []);
    await desk.locator('.choices').getByText('Portrait', {exact: true}).click();
    assert.deepEqual(await desk.locator('.choices legend').allTextContents(), ['View', 'Shape', 'Size']);
    assert.ok(await page.getByRole('switch', {name: /See-through/}).isVisible());
  });

  await step('export: can be stopped, and then nothing is saved', async () => {
    await start();
    if (!await page.locator('dialog.export').isVisible()) await page.getByRole('button', {name: 'Export', exact: true}).click();
    await page.getByRole('radio', {name: /VRM avatar/}).check({force: true});
    await page.getByRole('radio', {name: 'VRM 1.0'}).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.value), 'vrm0', 'the keyboard is lost');
    await page.getByRole('radio', {name: /Unity/}).check({force: true});
    let files = 0;
    const count = () => files++;
    page.on('download', count);
    await page.getByRole('button', {name: 'Save for Unity'}).click();
    await page.getByRole('button', {name: 'Cancel'}).click();
    await page.getByText('Stopped. Nothing was saved.').waitFor();
    await page.waitForTimeout(1500);
    page.off('download', count);
    assert.equal(files, 0);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Save for Unity');
  });

  await step('export: a 3D file for Blender that opens again', async () => {
    await start();
    if (!await page.locator('dialog.export').isVisible()) await page.getByRole('button', {name: 'Export', exact: true}).click();
    await page.getByRole('radio', {name: /Blender/}).check({force: true});
    const glb = await saved(page, 'Save for Blender', 'person.glb');
    await picture(page, '15-export-blender');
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

  await step('moves: a movement comes in from a file of one’s own, and goes again', async () => {
    await start();
    // A file with a skeleton that moves: the person as this app saves them, with the movement they are doing.
    const file = join(out, 'person.glb');
    if (!existsSync(file)) {
      await page.getByRole('button', {name: 'Export', exact: true}).click();
      await page.getByRole('radio', {name: /Blender/}).check({force: true});
      await saved(page, 'Save for Blender', 'person.glb');
      await page.keyboard.press('Escape');
    }
    const before = state.spec.animation, moves = page.locator('.panel.moves'), told = moves.locator('.bring [role=status]'), tiles = moves.locator('.items .item');
    await panel(page, 'Moves');
    await moves.getByLabel('Find a move', {exact: true}).fill(''); // an earlier step may have looked for one
    await moves.getByText('Yours', {exact: true}).click();
    await moves.getByText('Nothing of your own is here yet.').waitFor();
    assert.ok(await moves.getByRole('button', {name: 'Remove this one'}).isHidden());
    const chooser = moves.locator('.bring input[type=file]');
    await chooser.setInputFiles({name: 'notes.fbx', mimeType: 'application/octet-stream', buffer: Buffer.from('nothing that moves')});
    await moves.getByText('This file could not be opened. It has to be an FBX or a GLB file with a skeleton that moves.').waitFor();
    assert.equal(await tiles.count(), 0);
    await chooser.setInputFiles({name: 'Happy_Wave (2).glb', mimeType: 'model/gltf-binary', buffer: readFileSync(file)});
    await moves.getByText(/^“Happy wave” is here: it (repeats|plays once), [\d.]+ seconds\.$/).waitFor();
    assert.deepEqual(await tiles.locator('.lab').allTextContents(), ['Happy wave']);
    assert.match(await tiles.locator('.thing').getAttribute('style'), /^background-image: url\("data:image\/svg\+xml,/);
    state = await current(page);
    assert.match(state.spec.animation, /^own-[0-9a-z]+$/);
    const gate = page.getByRole('slider', {name: 'Moment in the movement'}), look = async () => (await page.locator('#person').screenshot()).toString('base64');
    await gate.focus();
    const poses = [await look()];
    for (let i = 0; i < 2; i++) { await page.keyboard.press('PageUp'); await page.waitForTimeout(400); poses.push(await look()); }
    assert.equal(new Set(poses).size, 3, 'the person does not move');
    await picture(page, '15-moves-own');
    assert.deepEqual(await tooWide(page), []);
    // It is in the list of all, and a file can be saved with it.
    await moves.getByText('All', {exact: true}).click();
    assert.equal(await tiles.locator('.lab').first().textContent(), 'Happy wave');
    // On a device that does not have it, the person stands.
    const elsewhere = await open(1280, 800, {hash: new URL(page.url()).hash});
    assert.equal((await current(elsewhere)).spec.animation, catalogues.anim[0].id);
    await elsewhere.context().close();
    // After a new start it is still there; then it goes.
    await page.reload();
    await ready(page);
    assert.equal((await current(page)).spec.animation, state.spec.animation);
    await panel(page, 'Moves');
    await moves.getByText('Yours', {exact: true}).click();
    assert.deepEqual(await tiles.locator('.lab').allTextContents(), ['Happy wave']);
    await moves.getByRole('button', {name: 'Remove this one'}).click();
    await moves.getByText('“Happy wave” is off this device.').waitFor();
    assert.equal(await tiles.count(), 0);
    state = await current(page);
    assert.equal(state.spec.animation, catalogues.anim[0].id);
    await page.getByLabel('Find a move').fill('');
    await moves.getByText('All', {exact: true}).click();
    await moves.locator(`.items input[value="${before}"]`).check({force: true});
    state = await current(page);
    assert.equal(state.spec.animation, before);
  });

  await step('moves: a film that somebody chose becomes a movement, cut to a part of it', async () => {
    await start();
    const before = state.spec.animation, moves = page.locator('.panel.moves'), room = moves.locator('.capture'), told = room.locator('[role=status]'), tiles = moves.locator('.items .item');
    await panel(page, 'Moves');
    await moves.getByLabel('Find a move', {exact: true}).fill('');
    await moves.getByText('Yours', {exact: true}).click();
    await moves.getByRole('button', {name: 'From a camera'}).click();
    await room.getByRole('heading', {name: 'A movement from a camera'}).waitFor();
    assert.ok(await moves.getByRole('button', {name: 'Bring a movement'}).isHidden(), 'the room takes the place of the list');
    const chooser = room.locator('input[type=file]').first();
    // What is no film is told in words.
    await chooser.setInputFiles({name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('nothing that moves')});
    await room.getByText('This film could not be opened here. Record a short one with the camera of the phone, or save it as MP4.').waitFor();
    await chooser.setInputFiles(join(root, 'test/fixtures/capture/wave.webm'));
    await room.getByText('Cut it to the part that counts, then make the movement.').waitFor();
    assert.match(await room.locator('.cut output').textContent(), /^0:00\.0 to 0:03\.0: 3\.0 seconds$/);
    // The part: from half a second on, with the keyboard as with a finger.
    await room.getByRole('slider', {name: 'The part begins'}).focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    assert.match(await room.locator('.cut output').textContent(), /^0:00\.5 to 0:03\.0: 2\.5 seconds$/);
    await room.getByText('Body', {exact: true}).click();
    await room.getByText('Fists', {exact: true}).click();
    await room.getByRole('button', {name: 'Make the movement'}).click();
    await room.getByText(/^Looking at the film: \d+ %$/).first().waitFor();
    assert.ok(await room.getByRole('button', {name: 'Stop'}).isVisible());
    await room.getByText(/^“Wave” is here: it (repeats|plays once), 2\.[4-6] seconds\. It is with your moves\.$/).waitFor();
    await picture(page, '15-moves-film');
    assert.deepEqual(await tooWide(page), []);
    state = await current(page);
    assert.match(state.spec.animation, /^own-[0-9a-z]+$/);
    // Back with the moves, it is one of theirs, and the person does it.
    await room.getByRole('button', {name: '‹ All moves'}).click();
    assert.deepEqual(await tiles.locator('.lab').allTextContents(), ['Wave']);
    assert.ok(await room.isHidden());
    const gate = page.getByRole('slider', {name: 'Moment in the movement'}), look = async () => (await page.locator('#person').screenshot()).toString('base64');
    await gate.focus();
    const poses = [await look()];
    for (let i = 0; i < 2; i++) { await page.keyboard.press('PageUp'); await page.waitForTimeout(400); poses.push(await look()); }
    assert.equal(new Set(poses).size, 3, 'the person does not move');
    await moves.getByRole('button', {name: 'Remove this one'}).click();
    await moves.getByText('“Wave” is off this device.').waitFor();
    await moves.getByText('All', {exact: true}).click();
    await moves.locator(`.items input[value="${before}"]`).check({force: true});
    state = await current(page);
    assert.equal(state.spec.animation, before);
  });

  await step('moves: the camera is followed at once, and what it sees is recorded as a movement with the face', async () => {
    await start();
    const before = state.spec.animation, moves = page.locator('.panel.moves'), room = moves.locator('.capture'), tiles = moves.locator('.items .item');
    await panel(page, 'Moves');
    await moves.getByLabel('Find a move', {exact: true}).fill('');
    await moves.getByText('Yours', {exact: true}).click();
    await moves.getByRole('button', {name: 'From a camera'}).click();
    // The camera of the test shows a face and nothing else.
    await room.getByText('Face', {exact: true}).click();
    assert.ok(await room.getByRole('group', {name: 'Hands'}).isHidden(), 'no hands where only a face is followed');
    const calm = (await page.locator('#person').screenshot()).toString('base64');
    await room.getByRole('button', {name: 'Open the camera'}).click();
    await room.getByText('Move your face: they do the same.').waitFor();
    assert.ok(await room.locator('video').evaluate(video => video.srcObject?.active && video.classList.contains('mirror')));
    await page.waitForTimeout(1500);
    assert.notEqual((await page.locator('#person').screenshot()).toString('base64'), calm, 'the person does not follow');
    await room.getByRole('button', {name: 'My face is at rest'}).click();
    await room.getByText('This is the face at rest now.').waitFor();
    await room.getByRole('button', {name: 'Record'}).click();
    await room.getByText('Recording. Stop when it is done.').waitFor();
    await page.waitForTimeout(1500);
    await picture(page, '15-moves-camera');
    await room.getByRole('button', {name: 'Stop'}).click();
    await room.getByText(/^“From the camera 1” is here: it (repeats|plays once), [\d.]+ seconds, with the face\. It is with your moves\.$/).waitFor();
    // Leaving the room lets go of the camera.
    await room.getByRole('button', {name: '‹ All moves'}).click();
    assert.equal(await room.locator('video').evaluate(video => video.srcObject), null);
    assert.deepEqual(await tiles.locator('.lab').allTextContents(), ['From the camera 1']);
    state = await current(page);
    assert.match(state.spec.animation, /^own-[0-9a-z]+$/);
    await moves.getByRole('button', {name: 'Remove this one'}).click();
    await moves.getByText('“From the camera 1” is off this device.').waitFor();
    await moves.getByText('All', {exact: true}).click();
    await moves.locator(`.items input[value="${before}"]`).check({force: true});
    state = await current(page);
    assert.equal(state.spec.animation, before);
  });

  await step('link: brings back exactly the same person', async () => {
    await start();
    const again = await open(768, 1024, {hash: new URL(page.url()).hash});
    assert.deepEqual(await current(again), state);
    assert.deepEqual(await tooWide(again), []);
    await picture(again, '16-link-768');
    await again.context().close();
  });

  await step('link: the last person is back without one, and a broken one says so', async () => {
    await start();
    await page.goto('about:blank');
    await page.goto(base);
    assert.deepEqual(await current(page), state);
    await page.evaluate(() => { location.hash = `p-${'a'.repeat(60)}`; });
    await page.getByText('damaged or incomplete').waitFor();
    const stranger = await open(1280, 800, {hash: '#p-abc', app: 'first'}); // most of it got lost
    await stranger.getByText('damaged or incomplete').waitFor();
    await stranger.context().close();
  });

  await step('words: speaks Arabic with those who write it', async () => {
    await start();
    await describe(page, 'رجل عجوز، أبيض، ثوب');
    const {text, spec} = await current(page);
    assert.match(text, /^\p{Script=Arabic}/u);
    assert.ok(spec.age > 55 && spec.gender === 1);
    assert.equal(await page.locator('.panel.words').evaluate(e => getComputedStyle(e).direction), 'rtl');
    await page.getByText('كيف فهمنا كلماتك').waitFor();
    await sheet(page, 6);
    await picture(page, '17-arabic');
  });

  await step('credits: names everybody whose work is in here, with the licences', async () => {
    await start();
    await page.locator('.rail').getByRole('button', {name: 'Credits'}).click();
    const licences = page.locator('dialog.credits details[id^=licence-]');
    await licences.first().waitFor();
    for (const one of await licences.all()) {
      await one.locator('summary').click();
      await one.locator('pre').filter({hasText: /licen[cs]e|copyright|CC0/i}).waitFor();
    }
    await page.getByText('SCOWL word lists').first().scrollIntoViewIfNeeded();
    await picture(page, '18-credits');
    await page.keyboard.press('Escape');
  });

  await step('logo: leads back to the line-up, and from there to the studio', async () => {
    await start();
    await page.getByRole('button', {name: 'Anybody', exact: true}).click();
    await page.getByRole('heading', {name: 'Who are you looking for?'}).waitFor();
    await page.getByRole('button', {name: 'Back to the studio'}).click();
    await ready(page);
  });

  for (const [width, height] of [[390, 844], [375, 667]]) await step(`phone: every screen on ${width} × ${height}`, async () => {
    await page?.close();
    page = null;
    const phone = await open(width, height, {app: 'first'}), shot = name => picture(phone, `phone-${width}-${name}`);
    const fits = async () => assert.deepEqual(await tooWide(phone), []);
    await shot('01-first-visit');
    await fits();
    await phone.locator('#first-words').fill('old woman, grey hair, walking');
    await phone.getByRole('button', {name: 'Show me six'}).click();
    assert.ok((await current(phone)).spec.age > 55);
    await sheet(phone, 2);
    await shot('02-words');
    await fits();
    for (const [i, name] of ['Clothes', 'Hair', 'Face', 'Body', 'Moves', 'Backdrop'].entries()) {
      await panel(phone, name);
      await phone.waitForTimeout(1500);
      await shot(`0${3 + i}-${name.toLowerCase()}`);
      await fits();
    }
    await phone.locator('.rail').getByRole('button', {name: 'Backdrop', exact: true}).click();
    await phone.waitForTimeout(1200);
    await shot('09-film');
    const small = await phone.evaluate(() => [...document.querySelectorAll('button, input:not([type=color]), textarea')].filter(e => {
      const {width: w, height: h} = (e.closest('label') ?? e).getBoundingClientRect();
      return e.checkVisibility() && w && (h < 40 || w < 24);
    }).map(e => e.outerHTML.slice(0, 100)));
    assert.deepEqual(small, [], 'too small for a finger');
    const {x, y, width: w, height: h} = await phone.locator('#person').boundingBox();
    await phone.touchscreen.tap(x + w / 2, y + h * .42);
    await phone.locator('.panel:visible').waitFor();
    await phone.getByRole('button', {name: 'Keep', exact: true}).click();
    await phone.waitForFunction(() => JSON.parse(localStorage.getItem('people'))[0].picture);
    await phone.locator('.studio .head').getByRole('button', {name: /My people/}).click();
    await shot('10-my-people');
    await fits();
    await phone.getByRole('button', {name: 'Back to the studio'}).click();
    await phone.getByRole('button', {name: 'Export', exact: true}).click();
    await phone.getByRole('radio', {name: /Unity/}).check({force: true});
    await phone.waitForTimeout(800);
    await shot('11-export');
    await fits();
    for (const name of ['VRM avatar', 'Other 3D programs']) {
      await phone.locator('.card').filter({hasText: name}).locator('input').check({force: true});
      assert.equal(await phone.evaluate(() => document.querySelector('.docket').previousElementSibling.querySelector('b').textContent), name, 'the options are under another card');
    }
    await phone.getByRole('button', {name: 'Back to the studio'}).click();
    await phone.getByRole('button', {name: 'Anybody', exact: true}).click();
    await phone.locator('.line button').first().click();
    await phone.locator('.line').waitFor({state: 'detached'});
    assert.ok(await phone.evaluate(() => document.activeElement !== document.body), 'the keyboard is lost');
    await phone.context().close();
  });

  // The published copy lives in a closed frame of another page: no downloads, no windows, no address of its own.
  const around = createPage((_, answer) => {
    answer.setHeader('content-type', 'text/html');
    answer.end(`<!doctype html><title>around</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style>
      <iframe sandbox="allow-scripts allow-same-origin" allow="clipboard-write" src="${base}"></iframe>`);
  });
  await new Promise(done => around.listen(0, done));
  const inside = async (keeper, context) => {
    if (!context) inner.push(context = await browser.newContext({viewport: {width: 1000, height: 760}, acceptDownloads: true, reducedMotion: 'reduce'}));
    const outer = watch(await context.newPage());
    if (keeper) await outer.addInitScript(keeper);
    await outer.goto(`http://127.0.0.1:${around.address().port}/`);
    const frame = outer.frames()[1];
    await frame.waitForSelector('html[data-app]', {state: 'attached', timeout: PATIENCE});
    return {outer, frame, context};
  };
  const meet = async (frame, text) => {
    await frame.locator('#first-words').fill(text);
    await frame.getByRole('button', {name: 'Show me six'}).click();
    await ready(frame);
  };

  /** The room for photos. */
  const photos = async (page, name = 'Use a photo') => {
    await page.getByRole('button', {name}).first().click();
    await page.locator('dialog.photo').waitFor();
    const room = page.locator('dialog.photo'), button = name => room.getByRole('button', {name});
    return {room, button, choose: file => room.locator('input[type=file]').first().setInputFiles(file), read: () => room.getByText(/^The face was read/).waitFor()};
  };

  await step('photo: builds somebody from one, and nothing of it leaves the device', async () => {
    const page = await open(1280, 800, {app: 'first'}), sent = [];
    page.on('request', r => { if (r.method() !== 'GET' || !/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin) sent.push(`${r.method()} ${r.url().slice(0, 80)}`); });
    const {room, button, choose, read} = await photos(page);
    await button('Build in 3D').click();
    await room.getByText('A view of the face from the front comes first.').waitFor();
    await choose({name: 'note.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture')});
    await room.getByText('This picture could not be opened.').waitFor();
    await choose({name: 'paper.png', mimeType: 'image/png', buffer: await page.locator('.first .box').screenshot()});
    await room.getByText('There is no face to be found').waitFor();
    await choose(face);
    await read();
    await picture(page, '30-photo');
    await button('Build in 3D').click();
    await room.getByText('Choose one, so that the body fits the face.').waitFor();
    await room.getByText('A woman', {exact: true}).click();
    await button('Build in 3D').click();
    await room.getByText('Only with a yes from whoever is on the photo.').waitFor();
    await room.getByText('This is me, or an adult who agreed to it').click();
    await button('Build in 3D').click();
    await room.waitFor({state: 'hidden'});
    const {text, spec} = await current(page);
    assert.match(text, /^woman, 30, long .*brown hair, .* eyes/);
    assert.match(spec.skin.photo, /^[0-9a-z]+$/);
    assert.ok(Object.values(spec.google).some(w => Math.abs(w) > .3), 'the face has no shape of its own');
    assert.deepEqual([spec.age, spec.gender], [30, 0]);
    assert.deepEqual(sent, []);
    await page.waitForTimeout(1000);
    await picture(page, '31-photo-person');
    await page.getByRole('heading', {name: 'Same person, six outfits'}).waitFor();
    await sheet(page, 6);

    // Their skin is a picture in the file, which has the brows, so that there are none on top of it.
    await page.getByRole('button', {name: 'Export', exact: true}).click();
    await page.getByRole('radio', {name: /^Web/}).check({force: true});
    const [download] = await Promise.all([page.waitForEvent('download', {timeout: PATIENCE}), page.getByRole('button', {name: /^Save/}).click()]), at = join(out, 'photo-person.glb');
    await download.saveAs(at);
    const glb = readFileSync(at), {nodes, images} = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.ok(images.length > 2 && !nodes.some(o => /brows/i.test(o.name ?? '')), nodes.map(o => o.name).filter(name => /brows/i.test(name)).join());
    await page.keyboard.press('Escape');

    // It is still there after a reload, can be switched off, and can be taken off the device.
    await page.reload();
    assert.deepEqual((await current(page)).spec, spec);
    await panel(page, 'Face');
    await page.locator('.panel').getByRole('radio', {name: 'Skin', exact: true}).check({force: true});
    const own = page.getByRole('switch', {name: 'Skin from the photo'});
    assert.ok(await own.isChecked());
    await own.uncheck({force: true});
    assert.equal((await current(page)).spec.skin.painted, true);
    await own.check({force: true});
    assert.deepEqual((await current(page)).spec, spec);
    await picture(page, '32-photo-skin');
    await panel(page, 'Words');
    const again = await photos(page);
    await again.button('Delete it').click();
    await again.button('Delete').click();
    await page.getByText('The skins from photos were deleted from this device.').waitFor();
    await page.keyboard.press('Escape');
    await page.context().close();
  });

  await step('photo: on a phone the camera follows the head, and stops when nobody needs it', async () => {
    const page = await open(360, 740, {app: 'first'}), {room, button} = await photos(page);
    const running = async () => { await page.waitForFunction(() => document.querySelector('dialog.photo video').videoWidth > 0); return page.evaluateHandle(() => document.querySelector('dialog.photo video').srcObject.getTracks()[0]); };
    const stopped = track => page.waitForFunction(t => t.readyState === 'ended', track, {timeout: 5000});
    await button('Scan the head').click();
    let track = await running();
    assert.deepEqual(await tooWide(page), []);
    await room.locator('.slot.there').first().waitFor(); // what this camera sees does not turn: the view from the front is all it gets
    await room.locator('.prompt').getByText('Turn the head slowly this way.').waitFor();
    await picture(page, '33-photo-camera');
    await button('Use these views').click();
    await room.getByText(/^One view was read\. Not there yet: half left/).waitFor();
    await stopped(track);
    assert.equal(await room.locator('.slot.there').count(), 1);
    assert.deepEqual(await tooWide(page), []);
    await picture(page, '34-photo-phone');
    await button('Scan again').click();
    track = await running();
    await button('Back').click();
    await room.waitFor({state: 'hidden'});
    await stopped(track);
    await page.context().close();
  });

  await step('photo: a head from several sides becomes one skin, and its beard grows hair by hair', async () => {
    // Somebody of the studio stands in for a person: their beard is known, so what is read from the pictures can be checked.
    const beard = {lip: 1, chin: 1, jaw: 1, cheeks: .12, neck: .5, length: 14, lip_length: 8, curl: .3, grey: 0, color: '#2a1d14'};
    const sitter = {seed: 3, gender: 1, age: 38, heightCm: 178, weight: 0, ancestry: {middle_eastern: 1}, features: 1, expression: {}, wear: [{id: 'tshirt'}], eyes: {color: 'brown'},
      skin: {color: '#c99672'}, hair: [{id: 'cropped', color: '#2a1d14'}, {id: 'lashes-natural', color: '#241c17'}, {id: 'brows-natural', color: '#2a1d14'}], beard};
    const studio = watch(await (await browser.newContext({viewport: {width: 540, height: 720}})).newPage()), sides = [[0, 0], [34, 0], [-34, 0], [-62, 0], [0, -21]], files = [];
    await studio.goto(`${local}dev/bench.html`);
    await studio.waitForFunction(() => document.title === 'ready', null, {timeout: PATIENCE});
    await studio.evaluate(spec => window.bench.show(spec, {clip: 'idle-male', time: 1, look: 'head', span: .4}), sitter);
    for (const [yaw, pitch] of sides) {
      const url = await studio.evaluate(async ([yaw, pitch]) => {
        const {stage, human, THREE} = window.bench, {camera, controls} = stage, head = human.rig.byName.get('head');
        await new Promise(requestAnimationFrame);
        head.updateWorldMatrix(true, false);
        const p = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld), a = -yaw * Math.PI / 180, b = pitch * Math.PI / 180, d = .4 / 2 / Math.tan(camera.fov * Math.PI / 360);
        p.y += .045;
        controls.enableDamping = false;
        controls.target.copy(p);
        camera.position.set(p.x + Math.sin(a) * d * Math.cos(b), p.y + Math.sin(b) * d, p.z + Math.cos(a) * d * Math.cos(b));
        for (let i = 0; i < 3; i++) stage.render();
        const copy = Object.assign(document.createElement('canvas'), {width: 810, height: 1080});
        copy.getContext('2d').drawImage(stage.renderer.domElement, 0, 0, copy.width, copy.height);
        return copy.toDataURL('image/png');
      }, [yaw, pitch]);
      files.push({name: `head-${files.length}.png`, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64')});
      writeFileSync(join(out, `35-photo-side-${files.length}.png`), files.at(-1).buffer);
    }
    await studio.context().close();

    const page = await open(1280, 860, {app: 'first'}), {room, button, choose} = await photos(page);
    await choose(files);
    await page.waitForFunction(n => document.querySelectorAll('dialog.photo .slot.there').length === n, sides.length, {timeout: PATIENCE});
    assert.deepEqual(await room.locator('.slot.there span:last-child').allTextContents(), ['Front', 'Half left', 'Half right', 'Right', 'Chin up']);
    await picture(page, '36-photo-views');
    await room.getByText('A man', {exact: true}).click();
    await room.getByText('This is me, or an adult who agreed to it').click();
    await button('Build in 3D').click();
    await room.waitFor({state: 'hidden'});
    await page.getByText(/^Here they are, from 5 views\. Taken over: .*the beard, hair by hair/).waitFor();
    const {text, spec} = await current(page), grown = spec.beard;
    assert.match(text, /^man, 30, .*beard/);
    assert.ok(grown && grown.chin > .7 && grown.jaw > .6 && grown.lip > .6 && grown.length > 5 && grown.length < 30, JSON.stringify(grown));
    assert.ok(!spec.hair.some(h => /beard|moustache|stubble|goatee/.test(h.id)), JSON.stringify(spec.hair));
    await page.waitForTimeout(1500);
    await picture(page, '37-photo-bearded');

    // The beard can be changed like any other, and in a file it is the usual one that looks most like it.
    await panel(page, 'Hair');
    await page.locator('.panel').getByRole('radio', {name: 'Beard, moustache', exact: true}).check({force: true});
    assert.ok(await page.getByRole('switch', {name: 'Every hair on its own'}).isChecked());
    await picture(page, '38-photo-beard-panel');
    await page.getByRole('button', {name: 'Export', exact: true}).click();
    await page.getByRole('radio', {name: /^Web/}).check({force: true});
    const [download] = await Promise.all([page.waitForEvent('download', {timeout: PATIENCE}), page.getByRole('button', {name: /^Save/}).click()]), at = join(out, 'photo-bearded.glb');
    await download.saveAs(at);
    const glb = readFileSync(at), {nodes} = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.ok(nodes.some(o => /beard/i.test(o.name ?? '')), nodes.map(o => o.name).join());
    await page.keyboard.press('Escape');
    await page.context().close();
  });

  await step('inside another page: hands out and takes the code of a person', async () => {
    await start();
    await page.close();
    page = null;
    const {outer, frame, context} = await inside();
    let packed, who = state;
    while (!(packed = await packLink(who)).includes('p-')) who = {...who, seed: who.seed + 1};
    const code = `p-${packed}`;
    await meet(frame, 'old bald man');
    await frame.getByRole('button', {name: 'Copy or paste a code'}).click();
    await frame.getByRole('textbox', {name: 'Paste a code'}).fill('p-nonsense');
    await frame.getByRole('button', {name: 'Bring this person back'}).click();
    await frame.getByText('not a whole code').waitFor();
    await frame.getByRole('textbox', {name: 'Paste a code'}).fill(packed); // its first letters are easily missed, and may be inside of it once more
    await picture(outer, '19-code');
    await frame.getByRole('button', {name: 'Bring this person back'}).click();
    await frame.locator('dialog[open]').waitFor({state: 'detached'}); // the code has to be unpacked first
    await ready(frame);
    assert.equal(await frame.locator('#description').inputValue(), state.text);
    await frame.getByRole('button', {name: 'Copy or paste a code'}).click();
    await frame.waitForFunction(code => document.querySelector('textarea.code').value === code, code);
    await frame.getByRole('button', {name: 'Copy code'}).click();
    await frame.locator('dialog[open] [role=status]').filter({hasText: /Copied|copy it/}).first().waitFor();
    await outer.close();
    const again = await inside(null, context);
    await ready(again.frame);
    assert.equal(await again.frame.locator('#description').inputValue(), state.text, 'the last person is gone after a reload');
    // Nothing can be saved here, so the page has to say what to do instead.
    await again.frame.getByRole('button', {name: 'Export', exact: true}).click();
    await again.frame.getByRole('radio', {name: /Picture/}).check({force: true});
    await again.frame.getByRole('button', {name: 'Save picture'}).click();
    await again.frame.getByText('Press and hold the picture').waitFor();
    assert.ok(await again.frame.locator('.outcome img').evaluate(async i => { await i.decode(); return i.naturalWidth > 1000; }));
    await picture(again.outer, '20-no-saving');
    await context.close();
    // The browser itself reports the download that it stopped, which is what this step is about.
    for (let i = problems.length; i--;) if (/download/i.test(problems[i]) && /sandbox/i.test(problems[i])) problems.splice(i, 1);
  });

  await step('inside another page: works without any storage, and saves through the page around it', async () => {
    const {frame, context} = await inside(() => {
      Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('Not here', 'SecurityError'); }}); // some frames do this
      window.kept = [];
      window.claude = {use: async name => name === 'downloads' ? {save: async ({filename, data}) => {
        if (window.kept.length === 1 && !window.declined) { window.declined = true; throw {code: 'declined', message: 'no'}; }
        window.kept.push([filename, data instanceof Blob, new Uint8Array(await data.slice(0, 4).arrayBuffer()).join()]);
        return {status: 'saved'};
      }} : null};
    });
    await meet(frame, 'old bald man');
    await frame.getByRole('button', {name: 'Keep', exact: true}).click();
    await frame.getByText('may not store anything').waitFor();
    await frame.getByRole('button', {name: 'Export', exact: true}).click();
    await frame.getByRole('radio', {name: /Picture/}).check({force: true});
    await frame.getByRole('button', {name: 'Save picture'}).click();
    await frame.getByText(/^Saved as/).waitFor();
    await frame.getByRole('button', {name: 'Save picture'}).click();
    await frame.getByText('Nothing was saved, as you chose').waitFor();
    await frame.getByRole('radio', {name: /Blender/}).check({force: true});
    await frame.getByRole('button', {name: 'Save for Blender'}).click();
    await frame.getByText(/^Saved as .*-glb\.zip/).waitFor({timeout: PATIENCE});
    const kept = await frame.evaluate(() => window.kept);
    assert.deepEqual(kept.map(([name, blob, head]) => [name.split('.').at(-1), blob, head]), [['png', true, '137,80,78,71'], ['zip', true, '80,75,3,4']]);
    await context.close();
  });
  around.close();

  if (!webgpu) await step('trouble: says so when the graphics card stops, also while things are still coming in', async () => {
    const context = await browser.newContext({viewport: {width: 700, height: 500}, reducedMotion: 'reduce'}), lone = await context.newPage(); // its errors are expected
    let go;
    const held = new Promise(done => { go = done; });
    await lone.route('**/data/hair/*.pak', async route => { await held; await route.continue(); });
    await lone.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) { const own = real.call(this, kind, ...more); if (kind === 'webgl2') window.card = own; return own; };
    });
    await lone.goto(`${base}#p-${await packLink({text: 'someone', seed: 1, choices: {}, spec: {seed: 1, gender: 0, hair: [{id: 'bob'}], wear: [], animation: 'idle-female'}, scene: {paper: '#6fb3c4', light: 'soft'}})}`);
    await lone.waitForFunction(() => window.card, null, {timeout: PATIENCE});
    await lone.waitForRequest(/data\/hair\/.*\.pak/, {timeout: PATIENCE});
    await lone.evaluate(() => { window.card.getExtension('WEBGL_lose_context').loseContext(); });
    await lone.getByRole('heading', {name: 'The 3D view has stopped'}).waitFor({timeout: PATIENCE});
    assert.equal(await lone.locator('.blocked').count(), 1);
    go();
    await context.close();
  });

  await step('no errors in the console', async () => { assert.deepEqual(problems, []); });
} finally {
  await browser.close();
  await server.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed; pictures in ${out}`);
process.exit(results.every(Boolean) ? 0 : 1);
