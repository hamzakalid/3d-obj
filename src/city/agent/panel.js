// The page of the boss as a window over the city.
import {shell} from '../core/shell.js';
import {sheet} from '../ui/panels/sheet.js';
import {h} from '../ui/parts.js';
import {Desk} from './keep.js';
import {deskView} from './view.js';
import {ID} from './who.js';
import {w} from './words.js';

export function bossPanel(ui) {
  const {city, paper} = ui, here = city.boss?.owner, boss = here ? city.boss : new Desk(), {node, body, close} = sheet({title: w('open'), kind: 'boss', keys: ['KeyB']});
  const view = deskView(boss, {paper, night: () => ui.night, find: here ? () => { close(); ui.travel(() => ui.goTo(ID)); } : null}); body.append(view.node);
  if (!globalThis.claude && !shell) view.node.querySelector('.end').prepend(h('a.link.small', {href: '#boss', target: '_blank', rel: 'noopener'}, w('alone')), ' ');
  return {node, update: view.update, ready() { view.ready(); node.querySelector('h2').focus({preventScroll: true}); }, gone() { view.gone(); if (!here) boss.close(); }};
}
