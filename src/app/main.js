// Where the page begins: somebody new gets the line-up, everybody else the person they left here.
import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './css/base.css';
import './controls.css';
import './css/frame.css';
import './css/words.css';
import './css/film.css';
import './css/first.css';
import './css/people.css';
import {asksForSomebody, findCode, unpackLink} from './character.js';
import {creditsWindow} from './credits.js';
import {messages} from './dialogs.js';
import {drawLoop, h} from './dom.js';
import {firstVisit, paperRoll} from './first.js';
import {Kept} from './kept.js';
import {peopleRoom} from './people.js';
import {lastSeen} from './share.js';
import {Theme} from './theme.js';

const root = document.documentElement, canvas = document.querySelector('#person');
document.querySelector('.blocked').remove(); // that parts of the page did not load
const theme = new Theme(), say = messages(), kept = new Kept();

// The red pencil draws its loop round whatever was just chosen.
document.addEventListener('change', ({target}) => { if (target.checked && target.nextElementSibling?.matches('.mark')) drawLoop(target.nextElementSibling); });

function blocked(title, text, again) {
  if (document.querySelector('.blocked')) return; // the first trouble tells most
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  for (const e of document.body.children) e.inert = true;
  const button = again && h('button.button.solid', {type: 'button', onclick: () => location.reload()}, 'Load again');
  document.body.append(h('div.blocked', {role: 'alert'}, h('h1', title), h('p', text), button));
  if (button) button.focus();
}

const DAMAGED = 'That link or code is damaged or incomplete.';

// The studio is loaded behind the first picture.
let app = null, coming = null, tell = () => {}, share = 0, choose, visit = null, roll = null, asked = 0, desk = null;
const first = new Promise(done => { choose = done; });
const load = () => coming ??= import('./studio.js').then(async m => {
  const lost = spared => blocked('The 3D view has stopped', `The graphics card stopped answering. Loading again brings back the same person${spared ? ', drawn with the usual picture: the fine one may have been too much for this device' : ''}.`, true);
  return app = await m.studio({canvas, first, lost, tell: part => { share = part; tell(part); }, page: {say, theme, kept, people, credits, photo, home: welcome}});
});

const bring = code => enter({packed: findCode(code)});
const people = peopleRoom({kept, say, bring, ship: async code => { if (await bring(code)) app.room('desk'); }, picture: async code => (await load()).portrait(code)});
const credits = creditsWindow();

/** Until there is somebody to show: an empty roll of paper with the name of the app, which widens as things come in. */
function wait() {
  const name = h('div.loading-name', {'aria-hidden': 'true'}, 'Anybody'), words = h('p', {role: 'status'});
  tell = part => {
    name.style.setProperty('--wdth', Math.round(50 + part * 100));
    words.textContent = part < .95 ? 'Getting the studio ready…' : 'Dressing them…';
  };
  tell(share);
  roll = h('div.loading', paperRoll(), h('div.loading-text', name, words));
  document.body.append(roll);
}

/** Shows {packed} or {text, seed}; again: they were here on the last visit. Whoever is asked for last wins. True once they are there. */
async function enter(who) {
  if (who.packed && !await unpackLink(who.packed).then(() => true, () => false)) { // whoever was asked for before still comes
    if (!app?.frame && !visit && !roll) welcome();
    say(who.again ? 'The person from your last visit could not be brought back.' : DAMAGED, {bad: true});
    return false;
  }
  const job = ++asked;
  if (visit) visit.node.inert = true; // one choice is enough
  try {
    choose(who);
    if (!app?.frame && !roll) wait();
    await load();
    if (job === asked) await app.show(who);
    if (job === asked) return leave();
  } catch (error) {
    if (job === asked) failed(error);
  }
  return false;
}
function failed(error) {
  console.error(error);
  if (error.message === 'no 3D') blocked('This browser cannot draw in 3D', 'Anybody needs WebGPU or WebGL 2, and neither is available here. Update the browser, turn on hardware acceleration in its settings, or open this page in a current Chrome, Edge, Firefox or Safari.');
  else blocked('The studio did not load', 'The connection may have dropped on the way. Loading again usually helps.', true);
}

/** The room where somebody is built from a photo. */
async function photo() {
  try {
    desk ??= import('./photo-desk.js').then(m => m.photoDesk({studio: () => load().catch(error => { failed(error); throw error; }), enter, say}), error => { desk = null; throw error; });
    (await desk).open();
  } catch (error) {
    console.error(error);
    say('The room for photos did not load. Check the connection.', {bad: true, retry: photo});
  }
}

/** The line-up: at the start, and later from the name of the app. */
function welcome() {
  if (visit) return;
  visit = firstVisit({enter, people, credits, photo, say, back: app?.frame && leave});
  document.body.append(visit.node);
  root.dataset.app = 'first';
  if (app?.frame) {
    app.frame.node.inert = true;
    app.viewer.rest(true);
    visit.focus();
  } else visit.painted.then(() => load().catch(() => {})); // enter() tells what went wrong
}
/** To the studio. */
function leave() {
  const typed = visit?.typed;
  visit?.node.remove();
  roll?.remove();
  app.viewer.rest(false);
  app.frame.node.inert = false;
  root.dataset.app = 'studio';
  if (visit) app.frame.arrive(typed);
  visit = roll = null;
  return true;
}

const linked = findCode(location.hash), last = lastSeen();
if (linked ?? last) enter({packed: linked ?? last, again: !linked});
else welcome();
if (!linked && asksForSomebody(location.hash)) say(DAMAGED, {bad: true});

addEventListener('hashchange', () => {
  const packed = findCode(location.hash);
  if (packed && `p-${packed}` !== app?.code) enter({packed});
  else if (!packed && asksForSomebody(location.hash)) say(DAMAGED, {bad: true});
});
