// My people: everybody somebody pressed Keep for, as prints on wires.
import {findCode, taken, unpackLink} from './character.js';
import {room} from './dialogs.js';
import {grow, h, icon, iconButton, isArabic, relabel} from './dom.js';
import {copyText, framed} from './share.js';

const linkTo = code => new URL(`#${code}`, location.href).href;

/** Copies a link to somebody, or the code where links do not work, and says so. */
export async function share(code, say) {
  if (await copyText(framed ? code : linkTo(code))) {
    const {spec} = await unpackLink(findCode(code)), own = framed ? 'Code copied. Paste it into the words box here' : 'Link copied. It brings back this person';
    if (taken(spec)) say(framed ? `${own} and this person comes back. The skin from the photo stays on this device: elsewhere it is painted.` : `${own}. The skin from the photo stays on this device: elsewhere it is painted.`);
    else say(framed ? `${own} and exactly this person comes back.` : 'Link copied. It brings back exactly this person.');
  }
  else say(framed ? 'The browser did not allow copying. Open this person, then press the link button in the top bar to see their code.' : 'The browser did not allow copying. Open this person and copy the address of the page.', {bad: true});
}

/** The room. bring(code): shows somebody on the stage; ship(code): and opens the export; picture(code): makes a missing picture. */
export function peopleRoom({kept, say, bring, ship, picture}) {
  const {node, body, open, close} = room('My people', 'people'), wall = h('div.wall'), wires = h('ul.wires');
  const prints = new Map(), asked = new Map(); // by code; asked: whose picture is being made (true), or could not be (false)
  const note = h('p.soft');
  body.append(note, wall);

  const act = (label, shape, job) => h('button', {type: 'button', role: 'menuitem', onclick: () => { menu.hidePopover(); job(); }}, icon(shape), label);
  const menu = h('div.menu', {popover: 'auto', role: 'menu'});
  menu.addEventListener('keydown', e => {
    const step = {ArrowDown: 1, ArrowUp: -1}[e.key], all = [...menu.children];
    if (step) { e.preventDefault(); all.at((all.indexOf(document.activeElement) + step) % all.length).focus(); }
  });
  node.append(menu);

  /** What hangs there for somebody. It stays the same thing when their name or picture changes, and keeps the focus. */
  const print = ({code, wide}) => {
    let shown = {};
    const field = h('textarea.big', {
      rows: 1, dir: 'auto', maxLength: 80, spellcheck: false, autocomplete: 'off', 'aria-label': 'Name', style: `--wdth: ${wide}`,
      onchange: () => { field.value = field.value.trim() || shown.name; kept.change(code, {name: field.value}); },
      oninput: () => grow(field),
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); more.focus(); } }
    });
    const shot = h('button.shot', {type: 'button', onclick: () => { close(); bring(code); }});
    const more = iconButton('More', 'more', () => {
      menu.replaceChildren(
        act('Open', 'body', () => { close(); bring(code); }), act('Export', 'save', () => { close(); ship(code); }),
        act(framed ? 'Copy code' : 'Copy link', 'link', () => share(code, say)), act('Rename', 'name', () => { field.focus(); field.select(); }),
        act('Remove', 'bin', () => {
          const at = [...wall.querySelectorAll('.print')].indexOf(node);
          say(`${field.value} was removed.`, {undo: kept.remove(code)});
          const left = wall.querySelectorAll('li.print .icon-button');
          (left[Math.min(at, left.length - 1)] ?? wall.querySelector('.button')).focus();
        }));
      menu.showPopover();
      const at = more.getBoundingClientRect(), {offsetWidth: w, offsetHeight: high} = menu;
      menu.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.right - w))}px`;
      menu.style.top = `${at.bottom + high + 8 > innerHeight ? Math.max(8, at.top - high - 4) : at.bottom + 4}px`;
      menu.firstChild.focus();
    }, {'aria-haspopup': 'menu'});
    const node = h('li.print', h('i.clip'), h('div.sheet', shot, h('div.caption', field, more)));
    return {node, fit: () => grow(field), sync(person) {
      const {name, picture: url} = person, was = shown;
      shown = person;
      if (name !== was.name) { // not on every change: somebody may be typing here
        Object.assign(field, {value: name, lang: isArabic(name) ? 'ar' : ''});
        shot.setAttribute('aria-label', `Open ${name}`);
        relabel(more, `More for ${name}`, 'more');
        grow(field);
      }
      if (url && url !== was.picture) shot.replaceChildren(h('img', {src: url, alt: ''}));
      if (!url && !asked.has(code)) {
        asked.set(code, true);
        picture(code).then(made => kept.change(code, {picture: made})).catch(() => asked.set(code, false));
      }
    }};
  };

  function draw() {
    const {list, lasting} = kept;
    note.hidden = !list.length;
    note.textContent = lasting ? `They hang here in this browser. To move somebody to another device, copy their ${framed ? 'code' : 'link'}.`
      : `This page may not store anything, so they stay until you close it. To keep somebody for longer, copy their ${framed ? 'code' : 'link'}.`;
    for (const [code, {node: gone}] of prints) if (!kept.find(code)) { gone.remove(); prints.delete(code); }
    if (list.length) {
      if (!wires.isConnected) wall.replaceChildren(wires);
      for (const [i, person] of list.entries()) {
        if (!prints.has(person.code)) prints.set(person.code, print(person));
        const {node: hung, sync} = prints.get(person.code);
        if (wires.children[i] !== hung) wires.insertBefore(hung, wires.children[i] ?? null);
        sync(person);
      }
    } else {
      wall.replaceChildren(h('div.wires.bare', {'aria-hidden': 'true'}, Array.from({length: 5}, () => h('div.print', h('i.clip')))),
        h('div.nobody', h('h2', 'Nobody hangs here yet'), h('p.soft', 'When you like somebody, press Keep. They wait here until you need them.'),
          h('button.button.solid', {type: 'button', onclick: close}, 'Find somebody')));
    }
  }
  kept.addEventListener('change', () => { if (node.open) draw(); });
  return {kept, open() {
    for (const [code, busy] of asked) if (!busy) asked.delete(code); // another try
    open();
    draw();
    prints.forEach(p => p.fit());
  }};
}

/** Lets a print of the person fly from the stage to the button of My people. */
export function fly(picture, from, to) {
  const card = h('div.print.flying', h('div.sheet', h('span.shot', h('img', {src: picture, alt: ''}))));
  document.body.append(card);
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), {offsetWidth: w, offsetHeight: high} = card;
  const x = a.left + (a.width - w) / 2, y = a.top + (a.height - high) / 2;
  Object.assign(card.style, {left: `${x}px`, top: `${y}px`});
  card.animate([
    {transform: 'scale(.92)', opacity: 0}, {transform: 'none', opacity: 1, offset: .25}, {transform: 'none', opacity: 1, offset: .5},
    {transform: `translate(${b.left + b.width / 2 - x - w / 2}px, ${b.top + b.height / 2 - y - high / 2}px) scale(.12)`, opacity: .3}
  ], {duration: 850, easing: 'ease-in-out'}).onfinish = () => card.remove();
}
