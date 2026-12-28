// The page of the game: brings the parts up in the order in which somebody needs them.
//   ?level=low|middle|high  ?gl=webgl  ?hour=14  ?server=ws://...  ?parts=play,people,world (only these)  ?walk (straight into the town)  ?who=words  ?at=x,z,heading
import {City} from './city.js';

const ask = new URLSearchParams(location.search), canvas = document.getElementById('city');
const PARTS = {
  play: () => import('./play/play.js').then(m => m.Play), traffic: () => import('./traffic/traffic.js').then(m => m.Traffic), people: () => import('./people/people.js').then(m => m.People),
  party: () => import('./net/meet.js').then(m => m.Meet), world: () => import('./world/world.js').then(m => m.World), sound: () => import('./sound/sound.js').then(m => m.Sound), ui: () => import('./ui/ui.js').then(m => m.Ui)
};
const wanted = ask.get('parts')?.split(',') ?? Object.keys(PARTS), WHO = 'young woman, brown hair, white t-shirt, jeans, sneakers';
const city = globalThis.city = new City(canvas, {gl: ask.get('gl'), level: ask.get('level'), hour: ask.has('hour') ? Number(ask.get('hour')) : null});
city.server = ask.get('server');
const test = ask.has('walk') || ask.has('test'); // slow test computers draw nothing before everything is there
if (test) wanted.splice(wanted.indexOf('ui') >>> 0, ask.has('ui') ? 0 : 1); // tests see the town without the interface unless they ask for it

const failed = (name, error) => { console.error(`city: ${name}`, error); city.tell('broken', {name, error}); };
/** Parts that cannot come up are left out; the rest of the game goes on. */
const wake = name => city.wake(name).catch(error => failed(name, error));

const loaded = await Promise.all(Object.entries(PARTS).filter(([name]) => wanted.includes(name)).map(([name, load]) => load().then(Part => [name, Part], error => { failed(name, error); return null; })));
await city.open();
for (const [name, Part] of loaded.filter(Boolean)) city.place(name, Part);
await wake('ui'); // the choice of a person can be made while the town is built
await wake('play');
await wake('people');
if (city.people?.reader && (test || !city.ui)) await city.people.me.wear(city.people.reader.fresh(ask.get('who') ?? WHO, 3, null));
wake('party');
await wake('world');
if (!test) city.start();
city.tell('loading', 'life');
await Promise.all([city.people?.fill().catch(error => failed('passers', error)), wake('traffic'), wake('sound')]);
city.tell('loading', null);
if (test) city.start();
if (ask.has('walk')) {
  city.play.name = 'Tester'; city.play.go('walk'); city.play.input.set(true);
  if (ask.has('at')) { const [x, z, h = 0] = ask.get('at').split(',').map(Number); await city.play.travel([x, z], h); }
}
document.title = document.title.startsWith('ready') ? document.title : test ? 'ready' : document.title;
globalThis.cityReady = true;
