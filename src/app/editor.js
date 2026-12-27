// Tabs with one panel each. Panels are built when first opened.
import {controls} from './controls.js';
import {h, icon} from './dom.js';
import {PANELS} from './panels.js';

const NARROW = matchMedia('(max-width: 767.98px)'), WIDE = matchMedia('(min-width: 1280px)');

export function editor({store, viewer, words, ...rest}) {
  const app = {store, viewer, ui: controls(store), ...rest};
  const pages = new Map(), tabs = h('div.tabs', {role: 'tablist', 'aria-label': 'Edit'});
  const add = (id, label, title, view, make) => {
    const tab = h('button.tab', {type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `panel-${id}`, onclick: () => open(id, true)}, label);
    const panel = h('div.panel', {role: 'tabpanel', id: `panel-${id}`, 'aria-labelledby': `tab-${id}`, tabIndex: -1, hidden: true});
    tabs.append(tab);
    pages.set(id, {tab, panel, title, view, make});
  };
  add('words', 'Words', null, null, null);
  for (const [id, label, title, view, make] of PANELS) add(id, label, title, view, make);
  const hide = h('button.icon-button.fold', {type: 'button', onclick: () => fold(!node.classList.contains('folded'))});
  const panels = h('div.panels', [...pages.values()].map(p => p.panel));
  const node = h('section.editor', {'aria-label': 'Edit the person'}, tabs, hide, panels);
  const aside = h('aside.aside', {'aria-label': 'Describe the person'});
  let current = 'body';

  function fold(on) {
    node.classList.toggle('folded', on);
    hide.replaceChildren(icon(on ? 'up' : 'down'));
    const label = on ? 'Show the panel' : 'Hide the panel';
    hide.title = label;
    hide.setAttribute('aria-label', label);
    hide.setAttribute('aria-expanded', String(!on));
    viewer.dispatchEvent(new Event('layout'));
  }

  function open(id, look = false) {
    if (WIDE.matches && id === 'words') id = 'body';
    current = id;
    for (const [name, p] of pages) {
      const on = name === id;
      p.tab.setAttribute('aria-selected', String(on));
      p.tab.tabIndex = on ? 0 : -1;
      p.panel.hidden = !on;
    }
    const page = pages.get(id);
    if (page.make && !page.sync) {
      const {nodes, sync} = page.make(app);
      page.panel.append(h('h2', page.title), ...nodes);
      page.sync = sync;
    }
    page.sync?.(store.state.spec);
    panels.scrollTop = 0;
    if (look) {
      if (node.classList.contains('folded')) fold(false);
      if (page.view && page.view !== viewer.stage.frameName) viewer.look(page.view);
    }
    if (NARROW.matches) page.tab.scrollIntoView({block: 'nearest', inline: 'center'});
  }

  tabs.addEventListener('keydown', e => {
    const names = [...pages.keys()].filter(id => pages.get(id).tab.offsetParent), at = names.indexOf(current);
    const to = {ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: names.length - 1}[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const id = names[(to + names.length) % names.length];
    open(id, true);
    pages.get(id).tab.focus();
  });

  /** The words stand beside the person on wide screens and are the first tab elsewhere. */
  function place() {
    const wide = WIDE.matches;
    (wide ? aside : pages.get('words').panel).append(words.node);
    pages.get('words').tab.hidden = wide;
    if (wide && current === 'words') current = 'body';
    if (!NARROW.matches) node.classList.remove('folded');
    open(current);
    words.grow();
  }

  return {
    node, aside,
    start() {
      current = WIDE.matches ? 'body' : 'words';
      fold(false);
      place();
      for (const query of [WIDE, NARROW]) query.addEventListener('change', () => { place(); viewer.dispatchEvent(new Event('layout')); });
    },
    sync() { pages.get(current).sync?.(store.state.spec); },
    /** What the panels leave free of the window, in pixels from each edge. */
    insets() {
      const box = node.getBoundingClientRect();
      return NARROW.matches ? {left: 0, right: 0, bottom: innerHeight - box.top}
        : {left: WIDE.matches ? aside.getBoundingClientRect().right : 0, right: innerWidth - box.left, bottom: 0};
    }
  };
}
