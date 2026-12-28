// Clothes: what the person wears, with its colours, and everything there is to put on.
import {controls, searchItems} from '../controls.js';
import {drawLoop, h, icon, sideways, unbroken} from '../dom.js';
import {CLOTH} from '../palette.js';
import {lightness} from '../theme.js';
import {colourOf, nameOf, putOn, SLOTS, takeOff} from '../wardrobe.js';

export const panel = {
  id: 'clothes', name: 'Clothes',
  create({store, viewer, stage, thumb, catalogues: {wear}}) {
    const ui = controls(store), byId = new Map(wear.map(i => [i.id, i]));
    const kinds = SLOTS.map(([id, name, slots]) => ({id, name, items: wear.filter(i => slots.includes(i.slot))})).filter(k => k.items.length);
    const kindOf = item => kinds.findIndex(k => k.items.includes(item));
    const wornIn = spec => spec.wear.filter(w => byId.has(w.id)).sort((a, b) => kindOf(byId.get(a.id)) - kindOf(byId.get(b.id)));
    let spec = store.state.spec, kind = null, text = '', open = null; // open: {id, region} whose colours are on show

    // Wearing now

    const cards = new Map(), wearing = sideways(h('ul.wearing'));
    const isOpen = (id, name) => open?.id === id && open.region === name;

    /** The small picture in the colour it is worn in: the picture itself in grey, with the colour laid over it. */
    function picture(w, item) {
      const style = thumb('wear', w.id), [region] = item.regions ?? [], colour = region && colourOf(w, region);
      if (!style || item.regions.length !== 1 || colour === region.color) return h('span.thing', {style: style ?? ''});
      const bright = Math.min(5, .82 / Math.sqrt(Math.max(.004, lightness(region.color))));
      return h('span.thing.dyed', {style: `--c: ${colour}; --bright: ${bright.toFixed(2)}`}, h('i', {style}), h('b', {style: style.replaceAll('background-', 'mask-')}));
    }

    function card(id) {
      const item = byId.get(id), name = h('p'), view = h('span.view');
      const dots = (item.regions ?? []).map(({name: region}) => h('button.dot.mark', {
        type: 'button', title: region, 'aria-label': `Colour of the ${region}`, onclick: () => show(isOpen(id, region) ? null : {id, region})
      }, h('i')));
      const off = h('button.icon-button.off', {type: 'button', title: 'Take off', 'aria-label': `Take off ${item.name}`, onclick: () => {
        const at = [...wearing.children].indexOf(off.parentNode);
        change(id, false);
        const next = [...wearing.children].slice(0, at + 1).at(-1)?.querySelectorAll('button:not([hidden])') ?? []; // the keyboard goes on with whatever moves up
        (next[0] ?? wearing.closest('.panel').querySelector('h2')).focus({preventScroll: true});
      }}, icon('close'));
      return {
        node: h('li.worn', {'data-id': id}, view, off, name, h('div.dots', dots)),
        draw(w) {
          view.replaceChildren(picture(w, item));
          name.replaceChildren(...unbroken(nameOf(w, item)));
          // What would come straight back has no button: nobody goes without.
          off.hidden = takeOff(spec.wear, id, wear, spec.gender).some(i => i.id === id);
          dots.forEach((dot, i) => {
            const region = item.regions[i], on = isOpen(id, region.name);
            dot.style.setProperty('--c', colourOf(w, region));
            dot.classList.toggle('on', on);
            dot.setAttribute('aria-expanded', on);
          });
        }
      };
    }
    function drawWorn() {
      const worn = wornIn(spec), nodes = worn.map(w => {
        if (!cards.has(w.id)) cards.set(w.id, card(w.id));
        cards.get(w.id).draw(w);
        return cards.get(w.id).node;
      });
      if (nodes.length !== wearing.children.length || nodes.some((n, i) => n !== wearing.children[i])) wearing.replaceChildren(...nodes);
    }

    // The colours of one part

    const opened = () => open && spec.wear.find(w => w.id === open.id);
    const colours = ui.swatches({
      label: 'Colour', colors: CLOTH, hideLabel: true,
      get: () => { const w = opened(); return w && colourOf(w, byId.get(w.id).regions.find(r => r.name === open.region)); },
      set: (s, color) => { const w = s.wear.find(i => i.id === open.id); if (w) w.colors = {...w.colors, [open.region]: color}; }
    });
    const title = h('h3'), box = h('div.colours', {hidden: true},
      h('div.row.between', title, h('button.link.small', {type: 'button', onclick: () => {
        const back = cards.get(open.id)?.node.querySelector('.dot.on');
        show(null);
        back?.focus();
      }}, 'Close')), colours.node);
    function drawColours() {
      const w = opened(), item = w && byId.get(w.id);
      if (!w) open = null;
      box.hidden = !w;
      if (!w) return;
      title.textContent = item.regions.length > 1 ? `${item.name}: ${open.region}` : nameOf(w, item);
      colours.sync(spec);
    }
    function show(what) {
      open = what;
      drawWorn();
      drawColours();
      const node = what && cards.get(what.id)?.node;
      if (!node) return;
      node.scrollIntoView({block: 'nearest', inline: 'nearest'});
      const dot = node.querySelector('.dot.on');
      if (dot) drawLoop(dot);
    }

    // Everything there is

    const change = (id, on) => store.edit(s => { s.wear = on ? putOn(s.wear, byId.get(id), wear, s.gender) : takeOff(s.wear, id, wear, s.gender); });
    const grid = ui.gallery({label: 'Clothes to put on', many: true, get: s => new Set(s.wear.map(w => w.id)), choose: (id, on) => {
      const [region] = byId.get(id).regions ?? [];
      if (on && open && region) open = {id, region: region.name}; // the colours stay open, for the new piece
      change(id, on);
      grid.sync(spec);
      if (on) cards.get(id)?.node.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }});
    const find = ui.search({label: 'Find clothes', hint: 'coat, hijab', onsearch: value => { text = value; fill(); }});
    const list = ui.choice({
      label: 'Kinds of clothes', hideLabel: true, options: kinds.map(k => [k.id, [k.name, h('small', k.items.length)]]), get: () => (text.trim() ? '' : kind), choose: id => {
        text = find.input.value = '';
        pick(id);
      }
    });
    /** What is worn comes first, then what is made for this body. */
    function fill() {
      const worn = new Set(spec.wear.map(w => w.id)), sex = spec.gender >= .5 ? 'female' : 'male', rank = i => (worn.has(i.id) ? 0 : i.gender === sex ? 2 : 1);
      const items = (text.trim() ? searchItems(wear, text) : kinds.find(k => k.id === kind).items).sort((a, b) => rank(a) - rank(b));
      grid.fill(items.map(i => ({id: i.id, name: i.name, thumb: thumb('wear', i.id)})), 'Nothing matches. Try another word, such as “coat”.');
      grid.node.scrollTop = 0;
      list.sync(spec);
    }
    function pick(id) {
      kind = id;
      fill();
    }

    const node = h('div.wardrobe', h('div.top', h('p.soft.small', 'Wearing now. Press a dot to change its colour.'), wearing, box, find.node), h('div.store', list.node, grid.node));
    return {
      node,
      sync(state) {
        ({spec} = state);
        drawWorn();
        drawColours();
        if (!kind) pick(kinds.find(k => k.items.some(i => spec.wear.some(w => w.id === i.id)))?.id ?? kinds[0].id);
        grid.sync(spec);
      },
      shown() { if (!stage.zoomed) viewer.look('body'); },
      /** {id}: something the person wears. */
      focus({id}) {
        const item = byId.get(id);
        if (!item || !spec.wear.some(w => w.id === id)) return;
        text = find.input.value = '';
        pick(kinds[kindOf(item)].id);
        show(item.regions?.length ? {id, region: item.regions[0].name} : null);
      }
    };
  }
};
