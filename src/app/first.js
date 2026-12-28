// The first visit: a line-up of people on a wide roll of paper, and the box for the words.
import {findCode} from './character.js';
import {coarse, h, icon, isArabic, narrow} from './dom.js';
import {LINEUP} from './lineup.js';
import {wordsBox} from './panels/words.js';

/** The roll of paper on its stands, drawn by the page while there is no 3D yet. */
export const paperRoll = () => h('div.set', {'aria-hidden': 'true'}, h('i.ground'), h('i.stand'), h('i.stand.right'), h('i.paper'), h('i.bar'), h('i.roll'));

/** enter({text} or {packed}): somebody was chosen. back: shows the way back to the studio. */
export function firstVisit({enter, people, credits, photo, say, back}) {
  const {input, button, camera, fit} = wordsBox({id: 'first-words', say, photo, go: text => { typed = true; enter({text: text.trim() || input.placeholder}); }, bring: packed => enter({packed})});
  let typed = false;
  const base = import.meta.env.BASE_URL;
  const line = h('ul.line', {'aria-label': 'People to pick from'}, LINEUP.map(({file, small, text, code, width, height, foot: [x, y], metre}, i) => h('li', h('button', {
    type: 'button', onclick: () => enter({packed: findCode(code)}), style: `--w: ${(width / metre).toFixed(4)}; --x: ${(x / metre).toFixed(4)}; --y: ${((height - y) / metre).toFixed(4)}`
  }, h('picture', h('source', {media: narrow.media, srcset: base + small}), h('img', {src: base + file, width, height, alt: '', fetchPriority: i < 4 ? 'high' : 'auto'})), h('span.mark', {dir: 'auto', lang: isArabic(text) ? 'ar' : ''}, text)))));
  const count = h('span.count'), heading = h('h1', {tabIndex: -1}, 'Who are you looking for?');
  const node = h('div.first', paperRoll(),
    h('header.head', h('div.logo', 'Anybody'), back && h('button.button.text', {type: 'button', onclick: back}, h('span', 'Back', h('span.long', ' to the studio'))),
      h('button.button', {type: 'button', onclick: people.open}, icon('people'), h('span.lab', 'My people'), count), h('button.button.text', {type: 'button', onclick: credits}, 'Credits')),
    h('main', heading,
      h('div.box', h('label.sr', {htmlFor: 'first-words'}, 'Describe a person'), input, h('div.foot', camera, button)),
      h('p.help', 'A few words will do, in English or ', h('span', {lang: 'ar'}, 'العربية'), '. Or build somebody from a photo, or pick one from the line-up.'), line));
  const tell = () => { count.textContent = people.kept.list.length; count.hidden = !people.kept.list.length; };
  people.kept.addEventListener('change', tell);
  tell();
  fit();
  const loaded = [...line.querySelectorAll('img')].map(i => i.decode().catch(() => {}));
  return {
    node,
    /** Whether the words were typed, and nobody picked. */
    get typed() { return typed; },
    /** Not into the box where that would bring up a keyboard on the screen. */
    focus: () => (coarse.matches ? heading : input).focus({preventScroll: true}),
    painted: Promise.race([Promise.all(loaded), new Promise(next => setTimeout(next, 4000))])
  };
}
