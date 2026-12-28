// Whose work is in here, with the licences.
import {beside, h} from '../parts.js';
import {t} from '../words.js';
import {entries} from './credits-list.js';

const FOLDERS = ['surfaces', 'things', 'cars', 'sounds']; // parts of the city that brought material of others
const LIBRARIES = new Set(['three.js', 'meshoptimizer', 'Anybody', 'Atkinson Hyperlegible Next', 'Alexandria']), STUDIO = new Set(['Tuft', 'fflate', 'SCOWL word lists']); // the page; only in the studio of Anybody
const OPEN = {'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'CC-BY-3.0': 'https://creativecommons.org/licenses/by/3.0/', 'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/', 'OFL-1.1': 'https://openfontlicense.org/'}; // read them there
const OWN = [{id: 'ez-tree-mit', name: 'ez-tree: MIT', at: 'city/things/ez-tree-mit.txt'}]; // texts that the parts of the city bring along

const json = path => fetch(beside(path)).then(r => { if (!r.ok || !/json/.test(r.headers.get('content-type') ?? 'json')) throw new Error(`${path}: ${r.status}`); return r.json(); });

// Inside another page a link may be kept from opening a window: then its address can still be copied.
const line = ({name, author, url, licence}) => h('li', url ? h('a', {href: url, target: '_blank', rel: 'noopener'}, name) : h('span', name), author && ` ${t('by', author)}`, licence && [' ', h('small', OPEN[licence] ? h('a', {href: OPEN[licence], target: '_blank', rel: 'noopener license'}, licence) : licence)]);

export function creditsPage() {
  const box = h('div.credits', {dir: 'auto'}, h('p', t('loading')));
  const fill = async () => {
    const [people, ...parts] = await Promise.all([json('credits/credits.json'), ...FOLDERS.map(f => json(`city/${f}/credits.json`).then(entries, () => []))]);
    const mine = people.works.filter(w => !STUDIO.has(w.name)), used = new Set(mine.map(w => w.license)), texts = people.licences.filter(l => used.has(l.id)), nameOf = id => texts.find(l => l.id === id)?.name ?? id;
    const group = (title, list) => list.length > 0 && h('details', {open: list.length < 12}, h('summary', h('h3', title), ' ', h('small', t('works', list.length))), h('ul', list.map(line)));
    const works = list => list.map(w => ({name: w.name, author: w.author, url: w.url, licence: nameOf(w.license)}));
    box.replaceChildren(...[h('p', t('thanks')), group(t('theCity'), parts.flat()), group(t('thePeople'), works(mine.filter(w => !LIBRARIES.has(w.name)))), group(t('thePage'), works(mine.filter(w => LIBRARIES.has(w.name)))),
      h('h3', t('licences')), ...[...texts.map(l => ({...l, at: `credits/${l.file}`})), ...OWN].map(l => h('details', {ontoggle: async e => {
        const own = e.target; if (!own.open || own.querySelector('pre')) return;
        const pre = h('pre', {tabIndex: 0, dir: 'ltr'}, t('loading')); own.append(pre);
        try { const r = await fetch(beside(l.at)); if (!r.ok) throw new Error(r.status); pre.textContent = await r.text(); } catch { pre.remove(); own.open = false; }
      }}, h('summary', l.name)))].filter(Boolean));
  };
  const attempt = () => fill().catch(error => { console.warn(error); box.replaceChildren(h('p', t('creditsBad')), h('button.button', {type: 'button', onclick: attempt}, t('tryAgain'))); });
  attempt();
  return [box];
}
