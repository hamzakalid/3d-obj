// The credits window: everyone whose work is in here, with licences.
import {dialog} from './dialogs.js';
import {h} from './dom.js';

const outside = (href, text) => h('a', {href, target: '_blank', rel: 'noopener'}, text);

export function creditsWindow(library, catalogues) {
  const {body, open} = dialog('Credits and licences', 'credits');
  let filled = false;
  const fill = async () => {
    const base = library.base.replace(/data\/$/, 'credits/');
    const response = await fetch(`${base}credits.json`);
    if (!response.ok) throw new Error(`Could not load the credits (${response.status})`);
    const {works, licences} = await response.json();
    const files = new Map(licences.map(l => [l.id, l]));
    const licence = id => files.has(id) ? outside(base + files.get(id).file, files.get(id).name) : id;
    // One entry per source and licence, with the single items folded away.
    const groups = new Map();
    for (const [folder, list] of Object.entries(catalogues)) for (const item of list) {
      const key = `${item.source}|${item.license}`;
      if (!groups.has(key)) groups.set(key, {source: item.source, license: item.license, items: []});
      groups.get(key).items.push({...item, folder});
    }
    body.replaceChildren(
      h('p', 'Everything here is open source or free to use. Thank you to the people and teams who shared it.'),
      h('ul.works', works.map(w => h('li', h('div', outside(w.url, w.name), ` by ${w.author}`), h('p', w.use), h('p.hint', 'Licence: ', licence(w.license))))),
      h('h3', 'Clothes, hair and movements, one by one'),
      ...[...groups.values()].sort((a, b) => b.items.length - a.items.length).map(({source, license, items}) => {
        const {url, author} = items[0], one = items.every(i => i.url === url), alone = items.every(i => i.author === author);
        return h('details',
          h('summary', h('span', source), h('small', `${items.length} ${items.length === 1 ? 'item' : 'items'}, ${license}`)),
          (one && url || alone && author) && h('p', 'All', alone && author && ` by ${author}`, one && url && [' from ', outside(url, url.replace(/^https?:\/\//, ''))]),
          h('ul', items.map(i => h('li', i.url && !one ? outside(i.url, i.name) : i.name, !alone && i.author && ` by ${i.author}`))));
      }),
      h('h3', 'Licence texts'),
      h('ul', licences.map(l => h('li', outside(base + l.file, l.name)))));
    filled = true;
  };
  return () => {
    open();
    if (!filled) {
      body.replaceChildren(h('p', 'Loading the credits…'));
      const attempt = () => fill().catch(() => body.replaceChildren(h('p', 'The credits could not be loaded.'),
        h('button.button', {type: 'button', onclick: attempt}, 'Try again')));
      attempt();
    }
  };
}
