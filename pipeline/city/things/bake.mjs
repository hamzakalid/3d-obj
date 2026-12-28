// Takes the pictures of trees that the game shows far away (public/city/things/trees.webp), from the near models and with the game's own code:
// a development server must run (npx vite --config vite.city.config.js). node bake.mjs http://127.0.0.1:5203 FOLDER writes FOLDER/<kind>-<row>-<what>.png,
// python3 -I trees.py FOLDER OUT puts them together.
import {createRequire} from 'node:module';
import {mkdirSync, writeFileSync} from 'node:fs';

const {chromium} = createRequire(import.meta.url)('playwright'), [address, folder] = process.argv.slice(2);
mkdirSync(folder, {recursive: true});
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']}), page = await browser.newPage();
page.on('pageerror', e => console.log(String(e))); page.on('console', m => { if (m.type() === 'error') console.log(m.text()); });
await page.goto(`${address}/city.html?parts=play,world&walk&gl=webgl&level=low`);
await page.waitForFunction(() => document.title === 'ready', null, {timeout: 60000});
await page.evaluate(async () => {
  city.stop();
  const own = name => performance.getEntriesByType('resource').find(r => r.name.includes(name)).name, THREE = await import(own('three_webgpu.js')), T = await import(own('three_tsl.js'));
  const {load} = await import('/src/city/world/things/load.js'), {frameOf, PICTURED, HIGH} = await import('/src/city/world/things/pictures.js'), {models, maps} = await load(name => new URL(name, city.files).href);
  const canvas = document.createElement('canvas'), renderer = new THREE.WebGPURenderer({canvas, alpha: true, antialias: false, forceWebGL: true}); await renderer.init();
  renderer.setPixelRatio(1); renderer.setSize(1024, 1024, false); renderer.setClearColor(0, 0);
  const spot = T.attribute('spot', 'vec3'), tone = T.attribute('tone', 'vec4'), leaf = T.varying(spot.z), texel = T.texture(maps.skins, T.varying(spot.xy)).depth(leaf.add(.5).toInt()), there = leaf.lessThan(5.5).or(texel.a.greaterThan(.42)), middle = T.uniform(0), size = T.uniform(1);
  const made = (node, srgb) => { const m = new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide}); m.maskNode = there; m.colorNode = node; return {m, srgb}; };
  // The inside of a crown lies in its own shade.
  const inside = T.mix(.62, 1, T.smoothstep(.25, .85, T.length(T.positionLocal.sub(T.vec3(0, middle, 0))).div(size))), n = T.normalize(T.normalViewGeometry.mul(.75).add(T.normalize(T.cross(T.dFdx(T.positionView), T.dFdy(T.positionView))).mul(.45)));
  const looks = {color: made(texel.rgb.mul(T.varying(tone.rgb)).mul(leaf.greaterThan(5.5).select(inside, 1)), true), normal: made(n.mul(.5).add(.5), false), there: made(T.vec3(1), false)};
  globalThis.bake = async (name, row, what) => {
    const {half, above, middle: m} = frameOf(models[name].size), high = row > 1, r = high ? above : half, e = high ? HIGH : .06, a = (row % 2) * 1.9, {attributes, solid} = models[name].levels.near, g = new THREE.BufferGeometry();
    for (const k in attributes) g.setAttribute(k, attributes[k]);
    g.setIndex(solid); middle.value = m; size.value = half;
    const look = looks[what], scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-r, r, r, -r, .1, 200);
    scene.add(new THREE.Mesh(g, look.m)); camera.position.set(Math.sin(a) * Math.cos(e) * 60, m + Math.sin(e) * 60, Math.cos(a) * Math.cos(e) * 60); camera.lookAt(0, m, 0);
    renderer.outputColorSpace = look.srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    await renderer.renderAsync?.(scene, camera) ?? renderer.render(scene, camera);
    return canvas.toDataURL('image/png').split(',')[1];
  };
  globalThis.names = PICTURED;
});
for (const name of await page.evaluate(() => globalThis.names)) for (let row = 0; row < 4; row++) for (const what of ['color', 'normal', 'there']) writeFileSync(`${folder}/${name}-${row}-${what}.png`, Buffer.from(await page.evaluate(a => globalThis.bake(...a), [name, row, what]), 'base64'));
await browser.close();
