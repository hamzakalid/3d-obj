// Hair, beard and eyebrows, with their colours; and hair of single strands where the browser can draw it.
import {nearestHair, STRAND_STYLES, supported} from '../../engine/strand-styles.js';
import {taken} from '../character.js';
import {controls, searchItems} from '../controls.js';
import {h, phone} from '../dom.js';
import {HAIR} from '../palette.js';

/** Reads and changes the parts of spec.hair by kind: hair, brows, lashes, beard, moustache. */
export function grooming(hair) {
  const kindOf = item => hair.find(i => i.id === item.id)?.kind;
  const worn = (s, kind) => s.hair?.find(i => kindOf(i) === kind);
  const mainColour = s => worn(s, 'hair')?.color ?? s.strands?.color ?? worn(s, 'brows')?.color;
  const wear = (s, kind, id) => {
    const color = worn(s, kind)?.color ?? (kind === 'lashes' ? '#17110f' : mainColour(s));
    s.hair = (s.hair ?? []).filter(i => kindOf(i) !== kind);
    if (id) s.hair.push(color ? {id, color} : {id});
  };
  return {kindOf, worn, mainColour, wear};
}

const PARTS = {hair: ['hair'], beard: ['beard', 'moustache'], brows: ['brows']};

export const panel = {
  id: 'hair', name: 'Hair',
  create({store, viewer, stage, thumb, catalogues: {hair}}) {
    const ui = controls(store), {kindOf, worn, mainColour, wear} = grooming(hair);
    const items = list => list.map(i => ({id: i.id, name: i.name, thumb: thumb('hair', i.id)}));
    const picks = (kind, label, nothing) => {
      const g = ui.gallery({
        label, nothing, get: s => (kind === 'hair' && s.strands ? undefined : worn(s, kind)?.id ?? null),
        choose: id => store.edit(s => { wear(s, kind, id); if (kind === 'hair') s.strands = null; })
      });
      g.fill(items(hair.filter(i => i.kind === kind)));
      return g;
    };
    let part = 'hair', length = '', text = '';

    // One set of colours for whichever part is on show. What had the colour of the hair goes along with it.
    const colour = ui.swatches({
      label: 'Colour', colors: HAIR,
      get: s => (part === 'hair' ? mainColour(s) : PARTS[part].map(kind => worn(s, kind)?.color).find(Boolean)),
      set: (s, v) => {
        const old = mainColour(s);
        for (const i of s.hair ?? []) if (PARTS[part].includes(kindOf(i)) || (part === 'hair' && kindOf(i) !== 'lashes' && (!i.color || i.color === old))) i.color = v;
        if (part === 'hair' && s.strands) s.strands.color = v;
      }
    });

    const styles = picks('hair', 'Hair style', 'No hair');
    const fill = () => {
      const fits = i => i.kind === 'hair' && (!length || i.length === length || (length === 'short' && i.length === 'buzz'));
      styles.fill(items(searchItems(hair.filter(fits), text)), 'No style matches. Try another word or length.');
      styles.sync(store.state.spec);
    };
    const lengths = ui.choice({
      label: 'Length', hideLabel: true, options: [['', 'Any'], ['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']], get: () => length, choose: v => { length = v; fill(); }
    });
    const find = ui.search({label: 'Find a style', hint: 'curly, bun, fringe', onsearch: v => { text = v; fill(); }});

    // Strands
    const {ok, why} = supported(stage);
    const set = change => store.edit(s => {
      const next = s.strands = {length: 'medium', color: mainColour(s) ?? '#15110f', ...s.strands, ...change};
      wear(s, 'hair', nearestHair(next.style, next.length, hair)?.id); // for browsers that cannot draw strands, and for files
    });
    /** The strand style nearest to the hair that is on. */
    const nearest = s => {
      const now = hair.find(i => i.id === worn(s, 'hair')?.id), score = style => (nearestHair(style.id, now?.length ?? 'medium', hair)?.id === now?.id ? 2 : 0) + (style.like.texture === now?.texture ? 1 : 0);
      return {style: [...STRAND_STYLES].sort((a, b) => score(b) - score(a))[0].id, length: ['short', 'medium', 'long'].includes(now?.length) ? now.length : 'short'};
    };
    const strands = ui.toggle({
      label: 'Every strand on its own', hint: ok ? 'Finer hair, for fast computers. Files get the nearest usual style.' : why, get: s => ok && Boolean(s.strands),
      set: on => (on ? set(nearest(store.state.spec)) : store.edit(s => { s.strands = null; }))
    });
    strands.input.disabled = !ok;
    const strandStyle = ui.choice({label: 'Strand style', options: STRAND_STYLES.map(s => [s.id, s.name]), get: s => s.strands?.style, choose: style => set({style})});
    const strandLength = ui.choice({label: 'Strand length', options: [['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']], get: s => s.strands?.length, choose: v => set({length: v})});
    const strandParts = h('div.stack', strandStyle.node, strandLength.node);

    const beards = picks('beard', 'Beard', 'No beard'), moustaches = picks('moustache', 'Moustache', 'No moustache'), brows = picks('brows', 'Eyebrows', 'No eyebrows');
    const own = h('p.soft.small', 'The photo gave this person their own eyebrows. To choose others, turn off “Skin from the photo” under Face, Skin.');
    const views = {
      hair: h('div.stack', h('section', h('div.row.between.wrap', h('h3', 'Style'), lengths.node), find.node, styles.node), h('section.stack', strands.node, strandParts)),
      beard: h('div.stack', h('section', h('h3', 'Beard'), beards.node), h('section', h('h3', 'Moustache'), moustaches.node)),
      brows: h('section', h('h3', 'Eyebrows'), own, brows.node)
    };
    const parts = ui.choice({label: 'Which hair', hideLabel: true, options: [['hair', 'Hair'], ['beard', 'Beard, moustache'], ['brows', 'Eyebrows']], get: () => part, choose: show});
    const all = [colour, lengths, styles, strands, strandStyle, strandLength, beards, moustaches, brows, parts];
    const sync = ({spec}) => {
      for (const p of all) p.sync(spec);
      colour.node.disabled = !(part === 'hair' && spec.strands) && !spec.hair?.some(i => part === 'hair' ? kindOf(i) !== 'lashes' : PARTS[part].includes(kindOf(i))); // nothing there to dye
      strandParts.hidden = !ok || !spec.strands;
      own.hidden = !taken(spec) || spec.skin.painted;
    };
    const scroll = h('div.scroll', h('div.stack', colour.node, Object.values(views)));
    function show(next) {
      part = next;
      for (const [id, view] of Object.entries(views)) view.hidden = id !== next;
      scroll.scrollTop = 0;
      sync(store.state);
    }
    show('hair');
    fill();
    return {
      node: h('div.heads', h('div.top', parts.node), scroll), sync,
      shown() {
        if (!stage.zoomed) viewer.look('face');
        if (phone.matches) colour.node.querySelector('.sw:has(input:checked), .own')?.scrollIntoView({block: 'nearest', inline: 'center'}); // one row there
      },
      /** {part}: 'hair', 'beard' or 'brows'. */
      focus({part: touched}) { show(PARTS[touched] ? touched : 'hair'); }
    };
  }
};
