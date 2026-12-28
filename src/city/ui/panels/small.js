// Gestures, and who else is here.
import {shell} from '../../core/shell.js';
import {GESTURES} from '../../play/gestures.js';
import {h, iconButton} from '../parts.js';
import {said, t} from '../words.js';
import {sheet} from './sheet.js';

export function gesturePanel(ui) {
  const {city: {play}} = ui, {node, body, close} = sheet({title: t('gestures'), kind: 'tray', keys: ['KeyQ']}), show = g => { close(); play.gesture(g.id); };
  const buttons = GESTURES.map((g, i) => h('button.gesture', {type: 'button', onclick: () => show(g)}, i < 9 && h('kbd', {'aria-hidden': 'true'}, i + 1), h('span', said(g))));
  body.append(h('div.gestures', buttons));
  node.addEventListener('keydown', e => {
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1], here = buttons.indexOf(document.activeElement);
    if (n) { e.preventDefault(); show(GESTURES[n - 1]); return; }
    const across = Math.max(1, buttons.filter(b => b.offsetTop === buttons[0].offsetTop).length), flip = document.documentElement.dir === 'rtl' ? -1 : 1, way = {ArrowRight: flip, ArrowLeft: -flip, ArrowDown: across, ArrowUp: -across}[e.key];
    if (way && here >= 0) { e.preventDefault(); buttons[Math.min(buttons.length - 1, Math.max(0, here + way))].focus(); }
  });
  return {node, ready: () => buttons[0].focus({preventScroll: true})};
}

export function whoPanel(ui) {
  const {city} = ui, {party} = city, {node, body, close} = sheet({title: t('whoHere'), kind: 'small'}), list = h('ul.others'), line = h('p.soft');
  const fill = () => {
    const key = document.activeElement?.dataset?.key;
    line.textContent = said(party?.words) || t('lineAlone');
    const button = (id, what, words, shape, job, on = null) => iconButton(words, shape, () => { job(); ui.chat.sync(); fill(); }, {'data-key': `${what}-${id}`, 'aria-pressed': on === null ? null : String(on)});
    list.replaceChildren(...(party?.players ?? []).map(({id, name}) => {
      const quiet = party.muted.has(id);
      return h(`li${quiet ? '.muted' : ''}`, h('span', h('bdi', name)), iconButton(t('goTo', name), 'pin', () => { close(); ui.travel(() => ui.goTo(id)); }, {'data-key': `go-${id}`}),
        button(id, 'mute', t(quiet ? 'unmute' : 'mute', name), quiet ? 'mute' : 'heard', () => party.mute(id, !quiet), quiet), button(id, 'see', t('hide', name), 'view', () => party.hide(id), false));
    }), ...[...party?.hidden ?? []].filter(id => party.known.has(id)).map(id => {
      const {n: name} = party.known.get(id).state;
      return h('li.muted', h('span', h('bdi', name)), button(id, 'see', t('unhide', name), 'unseen', () => party.hide(id, false), true));
    }));
    if (key) list.querySelector(`[data-key='${CSS.escape(key)}']`)?.focus();
  };
  body.append(line, list, shell ? '' : h('button.button.wide', {type: 'button', onclick: () => ui.open('invite')}, t('invite'))); fill();
  const stops = ['join', 'leave', 'line'].map(name => party?.on(name, fill));
  return {node, gone: () => stops.forEach(stop => stop?.())};
}
