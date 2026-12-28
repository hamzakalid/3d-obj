// The controls that the panels and the export desk are made of. Each returns {node, sync(spec)}; the look is in controls.css.
import {h, icon, newId, unbroken} from './dom.js';
import {channels} from './theme.js';

export const radio = (name, value, onchange, props) => h('input', {type: 'radio', name, value, onchange, ...props});

/** Whether two colours look the same as dots. */
const alike = (a, b) => /^#\w{6}$/.test(a) && /^#\w{6}$/.test(b) && channels(a).every((v, i) => Math.abs(v - channels(b)[i]) < .035);

/** Arrow keys for a grid of checkboxes, which has one stop for the Tab key, as radio buttons have by themselves. */
function roving(grid) {
  const boxes = () => [...grid.querySelectorAll('input')], stop = box => { for (const b of boxes()) b.tabIndex = b === box ? 0 : -1; };
  grid.addEventListener('focusin', e => stop(e.target));
  grid.addEventListener('keydown', e => {
    const list = boxes(), i = list.indexOf(e.target), below = list.findIndex(b => b.parentNode.offsetTop > list[0].parentNode.offsetTop), across = below < 0 ? list.length : below;
    const to = {ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + across, ArrowUp: i - across, Home: 0, End: list.length - 1}[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list[to]?.focus();
  });
  return () => stop(boxes().find(b => b.checked) ?? boxes()[0]);
}

/** Builds bound controls. `store` takes the edits. */
export function controls(store) {
  const edit = (change, options) => store.edit(change, options);

  /** ends: words for both ends; say(value, spec): the value in words; wide(value): how wide those words are set, 50 to 150. The line is drawn from 0 where that lies between the ends. */
  function slider({label, min, max, step, ends, get, set, say, wide}) {
    const id = newId('slider'), out = h('output', {htmlFor: id, 'aria-live': 'off'}); // the slider itself says the same
    const input = h('input', {
      id, type: 'range', min, max, step,
      oninput: () => edit(spec => set(spec, Number(input.value)), {live: true}),
      onchange: () => store.commit()
    });
    const node = h(min < 0 ? 'div.range.both' : 'div.range', h('label', {htmlFor: id}, label), out, input, ends && h('div.ends', {'aria-hidden': 'true'}, h('span', ends[0]), h('span', ends[1])));
    const sync = spec => {
      const value = get(spec), words = say?.(value, spec) ?? '';
      input.value = value;
      const at = v => (Math.min(max, Math.max(min, v)) - min) / (max - min), [from, to] = [at(min < 0 ? 0 : min), at(value)].sort((a, b) => a - b);
      node.style.setProperty('--from', from);
      node.style.setProperty('--at', to);
      if (wide) node.style.setProperty('--out-wdth', wide(value));
      out.textContent = words;
      if (words) input.setAttribute('aria-valuetext', words);
    };
    return {node, input, sync};
  }

  function toggle({label, hint, get, set}) {
    const input = h('input', {type: 'checkbox', role: 'switch', onchange: () => set(input.checked)});
    return {node: h('label.switch', h('span', label, hint && h('small', hint)), input), input, sync: spec => { input.checked = get(spec); }};
  }

  /** Colour dots: [{name, color, value = color}], a dot to mix one's own and, on request, one to have none. */
  function swatches({label, colors, get, set, nothing, mix = true, hideLabel = false}) {
    const name = newId('swatch'), radios = [];
    const dot = (title, color, value) => {
      radios.push(radio(name, value, () => edit(spec => set(spec, value || null)), {'aria-label': title}));
      return h('label.sw', {title}, radios.at(-1), h(color ? 'span.mark' : 'span.mark.none', {style: color ? `--c:${color}` : ''}));
    };
    const custom = h('input', {
      type: 'color', 'aria-label': `${label}: mix a colour`,
      oninput: () => edit(spec => set(spec, custom.value), {live: true}), onchange: () => store.commit()
    });
    const mixer = h('label.sw', {title: 'Mix a colour'}, custom, h('span.mark.mix'));
    return {
      node: h('fieldset.field', h(hideLabel ? 'legend.sr' : 'legend', label),
        h('div.swatches', nothing && dot(nothing, null, ''), colors.map(c => dot(c.name, c.color, c.value ?? c.color)), mix && mixer)),
      sync: spec => {
        const value = (get(spec) ?? '').toLowerCase(), on = radios.find(r => r.value.toLowerCase() === value) ?? radios.find(r => alike(r.value, value));
        for (const r of radios) r.checked = r === on;
        const own = Boolean(value) && !on;
        mixer.classList.toggle('own', own);
        if (value.startsWith('#')) custom.value = value;
        mixer.style.setProperty('--c', own ? value : 'none');
      }
    };
  }

  /** A few words to choose one of. options: [[value, name]] */
  function choice({label, options, get, choose, hideLabel = false}) {
    const name = newId('choice'), radios = options.map(([value]) => radio(name, value, () => choose(value)));
    return {
      node: h('fieldset.field', h(hideLabel ? 'legend.sr' : 'legend', label), h('div.seg', radios.map((r, i) => h('label.opt', r, h('span.mark', options[i][1]))))),
      sync: spec => { const value = String(get(spec) ?? ''); for (const r of radios) r.checked = r.value === value; }
    };
  }

  /**
   * Pictures with names to choose one of. items: [{id, name, thumb: a style from thumbs.js or null}]; get(spec) -> the chosen id,
   * null for none, undefined for something that is not in this list; choose(id or null); nothing: the name of having none, or {name, thumb}.
   * many: several can be chosen; then get(spec) -> a Set of ids, and choose(id, on).
   */
  function gallery({label, get, choose, nothing, many = false}) {
    const name = newId('pick'), grid = h('div.items'), empty = h('p.soft.nothing', {hidden: true}), settle = many ? roving(grid) : () => {};
    let chosen = many ? new Set() : null;
    const holds = id => many ? chosen.has(id) : chosen !== undefined && (id || null) === (chosen ?? null);
    const once = e => { if (e.detail > 1) e.preventDefault(); }; // a double click does not take it off again
    const input = id => many ? h('input', {type: 'checkbox', value: id, checked: holds(id), onclick: once, onchange: e => choose(id, e.target.checked)})
      : radio(name, id ?? '', () => choose(id), {checked: holds(id)});
    const tile = ({id, name: title, thumb}) => h('label.item', {title}, input(id),
      h('span.mark', h(thumb ? 'span.thing' : 'span.thing.empty', {style: thumb ?? ''}, !id && !thumb && icon('close')), h('span.lab', unbroken(title))));
    return {
      node: h('fieldset.field', h('legend.sr', label), grid, empty), grid,
      fill(items, message = 'Nothing here yet.') {
        grid.replaceChildren(...(nothing && items.length ? [tile({id: null, name: nothing, ...nothing?.name && nothing})] : []), ...items.map(tile));
        empty.hidden = items.length > 0;
        empty.textContent = message;
        settle();
      },
      sync(spec) {
        chosen = get(spec);
        for (const r of grid.querySelectorAll('input')) r.checked = holds(r.value);
      }
    };
  }

  function search({label, hint, onsearch}) {
    const input = h('input', {type: 'search', placeholder: hint, 'aria-label': label, autocomplete: 'off', spellcheck: false, oninput: () => onsearch(input.value)});
    return {node: h('label.search', icon('search'), input), input};
  }

  /** Parts that fold away under a title. */
  const fold = (title, parts, open = false) => h('details', {open}, h('summary', title, icon('chevron')), h('div.stack', parts));

  const button = (label, onclick, shape) => h('button.button', {type: 'button', onclick}, shape && icon(shape), label);

  return {slider, toggle, swatches, choice, gallery, search, fold, button, edit};
}

/** A number in words: steps are [[below, words]], the last one for everything above. */
export const inWords = (steps, value) => (steps.find(([below]) => value < below) ?? steps.at(-1))[1];

/** Finds items by name and keywords; every typed word has to match somewhere. */
export function searchItems(items, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...items];
  return items.filter(i => {
    const all = [i.name, ...(i.keywords ?? []), ...(i.style ?? []), i.category, i.length, i.texture].join(' ').toLowerCase();
    return words.every(w => all.includes(w));
  });
}
