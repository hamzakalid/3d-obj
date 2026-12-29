// Clothes: what the person wears, with its colours, and everything there is to put on. Under Yours hang the clothes that
// were made here (src/app/tailor.js); they come and go, so the wardrobe is looked up anew each time.
import {sketchOf} from '../../lib/clothes.js';
import {controls, searchItems} from '../controls.js';
import {drawLoop, h, icon, sideways, unbroken} from '../dom.js';
import {CLOTH} from '../palette.js';
import {lightness} from '../theme.js';
import {colourOf, nameOf, putOn, SLOTS, takeOff} from '../wardrobe.js';

export const panel = {
  id: 'clothes', name: 'Clothes',
  create(app) {
    const {store, viewer, stage, thumb, catalogues: {wear}} = app;
    const ui = controls(store), byId = {get: id => wear.find(i => i.id === id), has: id => wear.some(i => i.id === id)};
    const kinds = [{id: 'own', name: 'Yours', get items() { return wear.filter(i => i.own); }},
      ...SLOTS.map(([id, name, slots]) => ({id, name, items: wear.filter(i => !i.own && slots.includes(i.slot))})).filter(k => k.items.length)];
    const kindOf = item => (item.own ? 0 : kinds.findIndex(k => k.items.includes(item))), order = item => SLOTS.findIndex(([, , slots]) => slots.includes(item.slot));
    const wornIn = spec => spec.wear.filter(w => byId.has(w.id)).sort((a, b) => order(byId.get(a.id)) - order(byId.get(b.id)));
    /** The small picture of something: its own, or for what was made here and not kept a drawing of its cut. */
    const look = id => thumb('wear', id) ?? (byId.get(id)?.design ? `background-image: url("${sketchOf(byId.get(id).design)}"); background-position: center; background-size: contain; background-repeat: no-repeat` : null);
    let spec = store.state.spec, kind = null, text = '', open = null; // open: {id, region} whose colours are on show

    // Wearing now

    const cards = new Map(), wearing = sideways(h('ul.wearing'));
    const isOpen = (id, name) => open?.id === id && open.region === name;

    /** The small picture in the colour it is worn in: the picture itself in grey, with the colour laid over it. */
    function picture(w, item) {
      const style = look(w.id), [region] = item.regions ?? [], colour = region && colourOf(w, region);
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
    const counts = kinds.map(k => h('small', k.items.length));
    const list = ui.choice({
      label: 'Kinds of clothes', hideLabel: true, options: kinds.map((k, i) => [k.id, [k.name, counts[i]]]), get: () => (text.trim() ? '' : kind), choose: id => {
        text = find.input.value = '';
        pick(id);
      }
    });
    /** What is worn comes first, then what is made for this body. */
    function fill() {
      const worn = new Set(spec.wear.map(w => w.id)), sex = spec.gender >= .5 ? 'female' : 'male', rank = i => (worn.has(i.id) ? 0 : i.gender === sex ? 2 : 1);
      const items = (text.trim() ? searchItems(wear, text) : kinds.find(k => k.id === kind).items).sort((a, b) => rank(a) - rank(b));
      grid.fill(items.map(i => ({id: i.id, name: i.name, thumb: look(i.id)})), text.trim() ? 'Nothing matches. Try another word, such as “coat”.' : 'Nothing made yet. A top, a dress, a skirt or trousers of your own will hang here.');
      grid.node.scrollTop = 0;
      counts[0].textContent = kinds[0].items.length;
      list.sync(spec);
      drawMade();
    }
    function pick(id) {
      kind = id;
      fill();
    }

    // Clothes of one's own: the room where they are made takes the place of the wardrobe.
    let room = null;
    const mine = () => { const w = spec.wear.findLast(i => byId.get(i.id)?.own); return w && byId.get(w.id); };
    const making = h('button.button.solid', {type: 'button', onclick: () => make(true)}, icon('plus'), 'Make clothes');
    const altering = h('button.button', {type: 'button', hidden: true, onclick: () => make(true, mine())}, icon('name'), h('span'));
    const dropping = h('button.link', {type: 'button', hidden: true, onclick: async () => {
      const {id, name} = mine();
      await app.dropClothes(id);
      told.textContent = `“${name}” is off this device. They wear it until they change.`;
      making.focus();
    }}, 'Remove it from Yours');
    const told = h('p.small', {role: 'status'}), made = h('div.made', {hidden: true}, h('div.row.wrap', making, altering, dropping), told,
      h('p.soft.small', 'Choose the cut, the cloth and what is on it: pockets, buttons, stripes, words. Loose cloth swings as they move. What you keep stays on this device and goes along in links and files.'));
    grid.node.insertBefore(made, grid.grid);
    function drawMade() {
      const on = mine();
      made.hidden = kind !== 'own' || Boolean(text.trim());
      altering.hidden = !on;
      if (on) altering.querySelector('span').textContent = `Change “${on.name}”`;
      dropping.hidden = !on?.kept;
    }
    async function make(on, from = null) {
      if (on && !room) {
        making.disabled = true;
        try {
          const {tailorRoom} = await import('../tailor.js');
          room = tailorRoom(app, {back: () => make(false)});
          node.append(room.node);
        } finally {
          making.disabled = false;
        }
      }
      if (!room) return;
      for (const part of [top, shop]) part.hidden = on;
      room.node.hidden = !on;
      node.classList.toggle('making', on);
      if (on) room.open(from);
      else {
        room.close();
        told.textContent = '';
        pick('own');
        making.focus({preventScroll: true});
      }
    }
    app.wardrobe.addEventListener('change', () => { if (kind) fill(); grid.sync(spec); drawWorn(); });

    const top = h('div.top', h('p.soft.small', 'Wearing now. Press a dot to change its colour.'), wearing, box, find.node), shop = h('div.store', list.node, grid.node);
    const node = h('div.wardrobe', top, shop);
    return {
      node,
      sync(state) {
        ({spec} = state);
        drawWorn();
        drawColours();
        if (!kind) pick(kinds.find(k => k.items.some(i => spec.wear.some(w => w.id === i.id)))?.id ?? kinds[1].id);
        else if (kind === 'own' && kinds[0].items.length !== grid.grid.querySelectorAll('input').length) fill(); // something was made, or came with somebody
        grid.sync(spec);
        drawMade();
      },
      hidden() { if (room && !room.node.hidden) make(false); },
      /** Opens the room where clothes are made. */
      make: () => make(true),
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
