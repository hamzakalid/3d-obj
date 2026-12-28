// The page of the game: brings the parts up in the order in which somebody needs them.
//   ?level=low|middle|high  ?gl=webgpu  ?hour=14  ?server=ws://...  ?parts=play,people,world (only these)  ?walk (straight into the town)  ?who=words  ?at=x,z,heading  ?careful (the app starts again after the phone ran out of memory)
import {City} from './city.js';
import {shell} from './core/shell.js';
import {Settings} from './ui/settings.js';

const ask = new URLSearchParams(location.search), canvas = document.getElementById('city');
const PARTS = {
  play: () => import('./play/play.js').then(m => m.Play), traffic: () => import('./traffic/traffic.js').then(m => m.Traffic), people: () => import('./people/people.js').then(m => m.People),
  party: () => import('./net/meet.js').then(m => m.Meet), world: () => import('./world/world.js').then(m => m.World), sound: () => import('./sound/sound.js').then(m => m.Sound), boss: () => import('./agent/boss.js').then(m => m.Boss), ui: () => import('./ui/ui.js').then(m => m.Ui)
};
const wanted = ask.get('parts')?.split(',') ?? Object.keys(PARTS), WHO = 'young woman, brown hair, white t-shirt, jeans, sneakers';
const settings = new Settings(), given = {level: ask.get('level'), hour: ask.has('hour') ? Number(ask.get('hour')) : null}, level = given.level ?? (ask.has('careful') ? 'low' : settings.level === 'auto' ? null : settings.level);
const city = globalThis.city = new City(canvas, {gl: ask.get('gl'), level, hour: given.hour ?? settings.hour, app: Boolean(shell)});
const test = ask.has('walk') || ask.has('test'); // slow test computers draw nothing before everything is there
Object.assign(city, {settings, asked: {...given, who: ask.get('who') ?? (test ? WHO : null)}, server: ask.get('server')});
if (wanted.includes('people')) { const {library} = city; for (const job of [library.body(), ...['wear', 'hair', 'anim'].map(n => library.index(n))]) job.catch(() => {}); } // 7 MB without which nobody stands there: they come while the graphics start; whoever needs them asks again and hears of trouble
if (test) wanted.splice(wanted.indexOf('ui') >>> 0, ask.has('ui') ? 0 : 1); // tests see the town without the interface unless they ask for it

const trouble = []; // what went wrong before anybody could listen
const failed = (name, error) => { console.error(`city: ${name}`, error); trouble.push({name, error}); city.tell('broken', {name, error}); };
/** Parts that cannot come up are left out; the rest of the game goes on. */
const wake = name => city.wake(name).catch(error => failed(name, error));

const coming = Object.fromEntries(Object.entries(PARTS).filter(([name]) => wanted.includes(name)).map(([name, load]) => [name, load().catch(error => { failed(name, error); return null; })]));
// The interface comes first: it shows how far the rest is, and what is wrong when nothing else can.
const Interface = await coming.ui;
if (Interface) { city.place('ui', Interface); const early = trouble.slice(); await wake('ui'); early.forEach(t => city.tell('broken', t)); }
else if (wanted.includes('ui')) { document.querySelector('.waiting .trouble').hidden = false; document.querySelector('.waiting .soon').hidden = true; } else document.querySelector('.waiting').remove();
city.tell('loading', 'graphics');
const drawn = await city.open().then(() => true, error => { console.error('city: graphics', error); city.tell('dead', error); return false; });
if (drawn) await bring();

async function bring() {
  const {renderer} = city, stopped = renderer.onDeviceLost;
  renderer.onDeviceLost = info => { stopped.call(renderer, info); city.stop(); city.tell('lost', info); };
  for (const [name, part] of Object.entries(coming)) { const Part = name !== 'ui' && await part; if (Part) city.place(name, Part); }
  city.parts.sort((a, b) => (a.name === 'ui') - (b.name === 'ui')); // moves last, after everything it shows
  await wake('play');
  city.tell('loading', 'catalogues');
  // Side by side: people wait for the line, the town for the computer.
  const dressed = wake('people').then(() => (city.people?.reader && (test || !city.ui) ? city.people.me.wear(city.people.reader.fresh(city.asked.who ?? WHO, 3, null)) : null)).catch(error => failed('dressing', error));
  wake('party');
  await Promise.all([dressed, wake('world')]);
  if (!test) city.start();
  city.tell('loading', 'life');
  await Promise.all([city.people?.fill().catch(error => failed('passers', error)), wake('traffic'), wake('sound')]);
  wake('boss');
  city.tell('loading', null);
  if (test) city.start();
  if (ask.has('walk')) {
    if (city.ui) await city.ui.enter({name: 'Tester'}); else { city.play.name = 'Tester'; city.play.go('walk'); city.play.input.set(true); }
    if (ask.has('at')) { const [x, z, h = 0] = ask.get('at').split(',').map(Number); await city.play.travel([x, z], h); }
  }
  if (test && !document.title.startsWith('ready')) document.title = 'ready';
  globalThis.cityReady = true;
}
