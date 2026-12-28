// Exports a character without the app, for trying out the writers in src/export.
//   node tools/export.mjs spec.json <target> outfolder [--clips a,b] [--detail full|game|light] [--pose rest|t]
//     [--name Anna] [--now clip@seconds] [--truth 0,10,25]
// spec.json is a character spec, or {spec, clips, name}. Targets: see src/export/targets.js, or `all`.
// --truth also writes where every vertex is at these frames of every clip, for comparing with what another program
// makes of the file: <name>.<target>.truth.json {bones, meshes: [{name, vertices, at}], clips: [{name, frames, props}]} with
// <name>.<target>.truth.bin, float32: uvs of all meshes, then for each clip and frame the positions of all meshes (metres,
// y up). `at` counts vertices before this mesh. props: for every frame the objects to be seen, {name, position, turn, size}.
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createServer} from 'vite';

/** Lets targets.js load while one of the writers does not exist: only the targets that need it fail then. */
const missingWriters = {name: 'missing-writers', enforce: 'pre',
  resolveId: (id, from) => (from?.includes('/src/export/') && id.startsWith('./') && !existsSync(join(dirname(from), id)) ? `\0missing ${id}` : null),
  load: id => (id.startsWith('\0missing ') ? `throw new Error('src/export/${id.slice(11)} does not exist')` : null)};

/** Opens an empty page that can import the app's modules. Returns {page, failed(), close()}. */
export async function openPage() {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const cacheDir = join(tmpdir(), `character-export-${process.pid}`), server = await createServer({root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: {port: 0}, plugins: [missingWriters],
    // Its own store, so that it never meets another server's, filled before the page asks for anything.
    cacheDir, optimizeDeps: {entries: ['src/export/*.js', 'src/engine/paint-worker.js']}});
  await server.listen();
  const browser = await chromium.launch(), page = await browser.newPage(), at = `http://localhost:${server.httpServer.address().port}/`;
  let failed = false;
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
  page.on('console', m => { if (m.type() === 'error') { failed = true; console.error('console:', m.text()); } else if (m.type() === 'log') console.log(m.text()); });
  await page.route('**/blank', r => r.fulfill({contentType: 'text/html', body: '<!doctype html><title>blank</title>'}));
  await page.goto(`${at}blank`);
  return {page, failed: () => failed, async close() { await browser.close(); await server.close(); rmSync(cacheDir, {recursive: true, force: true}); }};
}

/** Runs in the page. Sends files over in pieces, since one long text may be too much. */
export async function exportInPage({spec, target, options, truth}) {
  const {exportFor, characterFor} = await import('/src/export/targets.js'), {Library} = await import('/src/engine/library.js');
  const library = window.library ??= new Library('/data/'), files = [];
  const add = async (name, blob) => files.push({name, size: blob.size, blob});
  const started = performance.now();
  if (truth) {
    const {posed, deformed, placed} = await import('/src/export/pose.js'), character = await characterFor(target, library, spec, options);
    let at = 0;
    const meshes = character.meshes.map(m => { const vertices = m.positions.length / 3; at += vertices; return {name: m.name, vertices, at: at - vertices}; }), parts = character.meshes.map(m => m.uvs);
    const clips = (character.clips.length ? character.clips : [null]).map(clip => ({name: clip?.name ?? null, frames: clip ? truth.filter(f => f < clip.times.length) : [0], props: []}));
    clips.forEach(({frames, props}, i) => frames.forEach(f => {
      const clip = character.clips[i], pose = clip ? posed(character, clip, f) : null;
      props.push((clip ? placed(character, pose, clip, f) : character.props).map(({prop, name, position, turn, size}) => ({name: name ?? character.props[prop].name, position, turn, size})));
      for (const m of character.meshes) parts.push(pose ? deformed(m, character, pose).positions : m.positions);
    }));
    const file = `${options.name}.${target}.truth`;
    await add(`${file}.json`, new Blob([JSON.stringify({bones: character.bones.map(b => b.name), meshes, clips})]));
    await add(`${file}.bin`, new Blob(parts));
  } else {
    const {blob, filename, notes} = await exportFor(target, library, spec, options);
    notes.forEach(n => console.log(`note: ${n}`));
    await add(filename, blob);
  }
  window.files = files;
  return {seconds: (performance.now() - started) / 1000, files: files.map(({name, size}) => ({name, size}))};
}

/** Fetches what exportInPage() made. */
export async function collect(page, folder, made) {
  const PIECE = 12e6;
  for (const [i, {name, size}] of made.files.entries()) {
    const parts = [];
    for (let at = 0; at < size; at += PIECE) {
      parts.push(Buffer.from(await page.evaluate(async ([i, from, to]) => {
        const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(window.files[i].blob.slice(from, to)); });
        return url.slice(url.indexOf(',') + 1);
      }, [i, at, at + PIECE]), 'base64'));
    }
    writeFileSync(join(folder, name), Buffer.concat(parts));
    console.log(`${join(folder, name)}  ${(size / 1e6).toFixed(2)} MB  ${made.seconds.toFixed(1)} s`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), flag = name => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
  const [specPath, wanted, folder] = args, given = JSON.parse(readFileSync(specPath, 'utf8')), {spec, clips, name} = given.spec ? given : {spec: given};
  const now = flag('now')?.split('@'), options = {
    clips: flag('clips')?.split(',') ?? clips, detail: flag('detail'), pose: flag('pose'), name: flag('name') ?? name ?? basename(specPath, '.json'),
    now: now && {clip: now[0], time: Number(now[1] ?? 1)}
  };
  mkdirSync(folder, {recursive: true});
  const {page, failed, close} = await openPage();
  try {
    const targets = wanted === 'all' ? await page.evaluate(async () => (await import('/src/export/targets.js')).TARGETS.map(t => t.id)) : [wanted];
    for (const target of targets) {
      if (flag('truth')) await collect(page, folder, await page.evaluate(exportInPage, {spec, target, options, truth: flag('truth').split(',').map(Number)}));
      await collect(page, folder, await page.evaluate(exportInPage, {spec, target, options}));
    }
  } finally {
    await close();
  }
  process.exit(failed() ? 1 : 0);
}
