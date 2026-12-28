// Moves: everything the person can do, with or without the things they need for it.
import {controls, searchItems} from '../controls.js';
import {h, phone} from '../dom.js';
import {playButtons} from '../film.js';
import {movesFor} from '../reader.js';

const KINDS = [['', 'All'], ['idle', 'Standing'], ['walk', 'Walking'], ['talk', 'Talking'], ['gesture', 'Gestures'], ['emotion', 'Feelings'], ['sit', 'Sitting'],
  ['dance', 'Dancing'], ['sport', 'Sport'], ['action', 'Action'], ['work', 'Work']];

export const panel = {
  id: 'moves', name: 'Moves', film: true,
  create({store, viewer, stage, thumb, catalogues: {anim}}) {
    const ui = controls(store);
    let kind = '', text = '', list = [];
    const grid = ui.gallery({label: 'Movement', get: s => s.animation, choose: id => store.edit(s => { s.animation = id; })});
    /** The move that is on comes first, then one kind after the other. */
    const fill = () => {
      const now = store.state.spec.animation, place = i => (i.id === now ? -1 : KINDS.findIndex(([id]) => id === i.category));
      const found = searchItems(list.filter(i => !kind || i.category === kind), text).sort((a, b) => place(a) - place(b));
      grid.fill(found.map(i => ({id: i.id, name: i.name, thumb: thumb('anim', i.id)})), 'No move matches. Try “wave” or “run”.');
      grid.sync(store.state.spec);
      scroll.scrollTop = 0;
    };
    const find = ui.search({label: 'Find a move', hint: 'wave, run, sit', onsearch: value => { text = value; fill(); }});
    const kinds = ui.choice({
      label: 'Kind of move', hideLabel: true, options: KINDS.filter(([id]) => !id || anim.some(i => i.category === id)), get: () => kind, choose: id => { kind = id; fill(); }
    });
    const objects = ui.toggle({
      label: 'Objects', hint: 'A chair, phone or guitar', get: s => s.props !== false,
      set: on => store.edit(s => { if (on) delete s.props; else s.props = false; })
    });
    const talk = ui.toggle({label: 'Move lips', hint: 'As if talking, without sound', get: () => viewer.human.talking, set: on => { viewer.human.talking = on; }});

    const scroll = h('div.scroll', grid.node);
    const node = h('div.moving', h('div.top', find.node, kinds.node), scroll, h('div.foot', h('div.deck', playButtons(viewer)), objects.node, talk.node));
    /** Starts at the top, with the move that is on. */
    const reveal = () => {
      if (!grid.grid.querySelector('input:checked')) {
        kind = text = find.input.value = '';
        kinds.sync();
      }
      fill();
    };
    kinds.sync();
    return {
      node,
      sync({spec}) {
        const now = movesFor(anim, spec);
        if (now.some((i, k) => i !== list[k])) {
          list = now;
          fill();
        } else grid.sync(spec);
        objects.sync(spec);
        talk.sync(spec);
      },
      shown() {
        if (!stage.zoomed) viewer.look('body');
        reveal();
        if (phone.matches) kinds.node.querySelector('input:checked')?.parentNode.scrollIntoView({block: 'nearest', inline: 'nearest'});
      },
      focus: reveal
    };
  }
};
