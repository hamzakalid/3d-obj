// Draws the small pictures the app shows for clothes, hair, movements, moods, parts of the face and lights, and the line-up of the first visit.
//   node tools/thumbs.mjs [wear hair anim mood shape light lineup] [--all] [--only id,id] [--seconds 600]
// Only draws what is missing or was made from something older, unless told --all: other clothes or hair, another
// movement, or another way of showing it (tools/shots.mjs, tools/pictures.mjs). Changes of the engine itself need --all.
// The small pictures go onto the sheets public/data/thumbs/<folder>-<sheet>.webp; thumbs/index.json says where:
// {folder: {id: [sheet, place on it, mark]}}, the mark telling what a picture was made from. Exits 1 on page errors.
import {existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync} from 'node:fs';
import {PER_SHEET, placeOf, SHEET} from '../src/app/thumbs.js';
import {LIGHTS} from '../src/engine/lights.js';
import {drawLineup} from './lineup.mjs';
import {data, markOf, openPictures, read, write} from './pictures.mjs';
import {FOLDERS, lists, shots} from './shots.mjs';

const QUALITY = {wear: .86, hair: .86, anim: .86, mood: .86, shape: .86, light: .88};
const args = process.argv.slice(2), thumbs = `${data}/thumbs`;
const flag = (name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };
const only = flag('only')?.split(','), end = Date.now() + 1000 * Number(flag('seconds', 14400)), all = args.includes('--all');
const chosen = [...FOLDERS, 'lineup'].filter(f => args.includes(f)), folders = chosen.length ? chosen : [...FOLDERS, 'lineup'];

const list = folder => readdirSync(`${data}/${folder}`).filter(f => /^_.*\.json$/.test(f))
  .flatMap(f => read(`${data}/${folder}/${f}`)).filter(i => existsSync(`${data}/${folder}/${i.id}.pak`));
const catalogue = {...Object.fromEntries(['wear', 'hair', 'anim'].map(f => [f, list(f)])), ...lists(LIGHTS)};
const everything = Object.fromEntries(FOLDERS.map(f => [f, shots(f, catalogue)]));

const readIndex = () => existsSync(`${thumbs}/index.json`) ? read(`${thumbs}/index.json`) : {}, old = readIndex();
const jobs = folders.flatMap(folder => (everything[folder] ?? []).filter(job => only ? only.includes(job.id) : all || old[folder]?.[job.id]?.[2] !== markOf(job.shot)));
// Sheet after sheet; movements person after person, because making somebody new takes longest.
const turn = ({folder, group, shot}) => [folders.indexOf(folder), folder === 'anim' ? JSON.stringify(shot.spec) : group];
const before = ([a, b], [c, d]) => a - c || (b < d ? -1 : b > d ? 1 : 0);
jobs.sort((a, b) => before(turn(a), turn(b)));

let failed = false, opened = null;
const pictures = async () => opened ??= await openPictures();
try {
  const sheetOf = ({folder, group}) => `${folder} ${group}`, left = Map.groupBy(jobs, sheetOf);
  let done = 0, drawn = [];
  for (const job of jobs) {
    if (Date.now() > end) break;
    try {
      drawn.push({...job, mark: markOf(job.shot), picture: await (await pictures()).call('picture', job.shot)});
      done++;
    } catch (error) {
      failed = true;
      console.error(`${job.folder}/${job.id}:`, error.message.split('\n')[0]);
      if (!opened) break;
    }
    const group = sheetOf(job), rest = left.get(group);
    rest.pop();
    if (rest.length && drawn.filter(i => sheetOf(i) === group).length < PER_SHEET) continue;
    await save(drawn.filter(i => sheetOf(i) === group));
    drawn = drawn.filter(i => sheetOf(i) !== group);
    console.log(`${done} of ${jobs.length}: ${group}`);
  }
  await save(drawn);
  if (jobs.length) console.log(`${done} of ${jobs.length} pictures drawn`);
  if (folders.includes('lineup') && Date.now() < end) await drawLineup({open: pictures, all, only});
} finally {
  failed ||= Boolean(opened?.failed);
  await opened?.close();
}

/** The first free place on a sheet of this group. */
function placeFor(places, group) {
  const taken = new Set(Object.values(places).map(([sheet, n]) => `${sheet} ${n}`));
  for (let k = 0; ; k++) for (let n = 0; n < PER_SHEET; n++) if (!taken.has(`${group}-${k} ${n}`)) return [`${group}-${k}`, n];
}

/** Puts pictures on their sheets. Reads everything again first: somebody else may have drawn some meanwhile. */
async function save(drawn) {
  if (!drawn.length) return;
  mkdirSync(thumbs, {recursive: true});
  await locked(async () => {
    const index = readIndex(), changes = new Map();
    for (const {folder, id, group, mark, picture} of drawn) {
      const places = index[folder] ??= {}, now = places[id];
      const [sheet, n] = now && now[0].replace(/-\d+$/, '') === group ? now : placeFor(places, group);
      places[id] = [sheet, n, mark];
      const file = `${thumbs}/${folder}-${sheet}.webp`, on = changes.get(file) ?? {folder, fresh: []};
      on.fresh.push({picture, ...placeOf(n)});
      changes.set(file, on);
    }
    for (const [file, {folder, fresh}] of changes) {
      const before = existsSync(file) ? `data:image/webp;base64,${readFileSync(file, 'base64')}` : null;
      write(file, Buffer.from(await opened.call('compose', before, fresh, SHEET, QUALITY[folder]), 'base64'));
    }
    writeIndex(index);
  });
}

/** Leaves out what is gone from the catalogue; its place on the sheet is free for the next. */
function writeIndex(index) {
  const lines = FOLDERS.map(folder => {
    const ids = new Set(everything[folder].map(i => i.id));
    return `${JSON.stringify(folder)}: ${JSON.stringify(Object.fromEntries(Object.entries(index[folder] ?? {}).filter(([id]) => ids.has(id)).sort(([a], [b]) => a < b ? -1 : 1)))}`;
  });
  write(`${thumbs}/index.json`, `{${lines.join(',\n')}}\n`);
}

/** One at a time, also between several runs of this script. */
async function locked(job) {
  const lock = `${thumbs}/.lock`;
  for (;;) {
    try { mkdirSync(lock); break; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 60000) rmdirSync(lock); } catch { /* just let go */ }
      await new Promise(next => setTimeout(next, 200));
    }
  }
  try { return await job(); } finally { rmdirSync(lock); }
}

await locked(async () => {
  const index = readIndex();
  writeIndex(index);
  const used = new Set(FOLDERS.flatMap(f => Object.values(index[f] ?? {}).map(([sheet]) => `${f}-${sheet}.webp`)));
  for (const file of readdirSync(thumbs)) if (file.endsWith('.webp') && !used.has(file)) rmSync(`${thumbs}/${file}`);
});
console.log(Object.entries(readIndex()).map(([f, places]) => `${f} ${Object.keys(places).length} of ${everything[f].length}`).join(', '));
process.exit(failed ? 1 : 0);
