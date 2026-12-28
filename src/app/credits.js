// The credits window: everyone whose work is in here, with licences.
import {dialog} from './dialogs.js';
import {h, icon} from './dom.js';
import {framed} from './share.js';

/** Inside another page a link may be blocked from opening a window, so the address can also be read and copied. */
const outside = (href, text) => [h('a', {href, target: '_blank', rel: 'noopener'}, text), framed && h('small.address', ` ${href.replace(/^https?:\/\//, '')}`)];

/** Puts the text of a licence under its name when that is opened. What did not load is tried again the next time. */
async function read(details, url) {
  if (!details.open || details.querySelector('pre')) return;
  details.querySelector('p')?.remove();
  const box = h('pre.licence', {tabIndex: 0}, 'Loading…');
  details.append(box);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.status);
    box.textContent = await response.text();
  } catch {
    box.replaceWith(h('p.soft', {role: 'alert'}, 'This text could not be loaded. Close it and open it again to try once more.'));
  }
}

const get = async path => {
  const response = await fetch(import.meta.env.BASE_URL + path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.json();
};

export function creditsWindow() {
  const {body, open} = dialog('Credits and licences', 'credits');
  let filled = false;
  const fill = async () => {
    const folders = ['wear', 'hair', 'anim'];
    const [{works, licences}, ...lists] = await Promise.all([get('credits/credits.json'), ...folders.map(f => get(`data/${f}/index.json`))]);
    const files = new Map(licences.map(l => [l.id, l]));
    const texts = licences.map(({id, name, file}) => h('details',
      {id: `licence-${id}`, ontoggle: e => read(e.target, `${import.meta.env.BASE_URL}credits/${file}`)}, h('summary', name, icon('chevron'))));
    const licence = id => files.has(id) ? h('button.link.licence-link', {type: 'button', onclick: () => {
      const text = texts[licences.indexOf(files.get(id))];
      text.open = true;
      text.scrollIntoView({block: 'start'});
      text.firstChild.focus({preventScroll: true});
    }}, files.get(id).name) : id;
    // One entry per source and licence, with the single items folded away.
    const groups = new Map();
    for (const item of lists.flat()) {
      const key = `${item.source}|${item.license}`;
      if (!groups.has(key)) groups.set(key, {source: item.source, license: item.license, items: []});
      groups.get(key).items.push(item);
    }
    body.replaceChildren(
      h('p', 'Everything here is open source or free to use. Thank you to the people and teams who shared it.'),
      h('ul.works', works.map(w => h('li', h('div', outside(w.url, w.name), ` by ${w.author}`), h('p', w.use), h('p.soft', 'Licence: ', licence(w.license))))),
      h('h3', 'Clothes, hair and movements, one by one'),
      ...[...groups.values()].sort((a, b) => b.items.length - a.items.length).map(({source, license, items}) => {
        const {url, author} = items[0], one = items.every(i => i.url === url), alone = items.every(i => i.author === author);
        return h('details',
          h('summary', h('span', source, h('small', `${items.length} ${items.length === 1 ? 'item' : 'items'}, ${license}`)), icon('chevron')),
          (one && url || alone && author) && h('p', 'All', alone && author && ` by ${author}`, one && url && [' from ', outside(url, url.replace(/^https?:\/\//, ''))]),
          h('ul', items.map(i => h('li', i.url && !one ? outside(i.url, i.name) : i.name, !alone && i.author && ` by ${i.author}`))));
      }),
      h('h3', 'Licence texts'), ...texts);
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
