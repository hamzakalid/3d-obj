// The controls used by the edit panel. Each returns {node, sync(spec)}.
import {h, icon, newId} from './dom.js';

/** Builds bound controls. `store` takes the edits. */
export function controls(store) {
  const edit = (change, options) => store.edit(change, options);

  /** ends: words for both ends; say(value, spec): the value in words. */
  function slider({label, min, max, step, ends, get, set, say}) {
    const id = newId('slider'), out = h('output', {htmlFor: id});
    const input = h('input.range', {
      id, type: 'range', min, max, step,
      oninput: () => edit(spec => set(spec, Number(input.value)), {live: true}),
      onchange: () => store.commit()
    });
    const sync = spec => {
      const value = get(spec);
      input.value = value;
      input.style.setProperty('--at', (Math.min(max, Math.max(min, value)) - min) / (max - min));
      const words = say?.(value, spec);
      out.textContent = words ?? '';
      if (words) input.setAttribute('aria-valuetext', words);
    };
    const node = h('div.field.slider', h('div.field-head', h('label', {htmlFor: id}, label), out), input,
      ends && h('div.ends', {'aria-hidden': 'true'}, h('span', ends[0]), h('span', ends[1])));
    return {node, sync};
  }

  function toggle({label, hint, get, set}) {
    const input = h('input.switch', {type: 'checkbox', role: 'switch', onchange: () => set(input.checked)});
    return {
      node: h('label.toggle', h('span', label, hint && h('small', hint)), input),
      sync: spec => { input.checked = get(spec); }
    };
  }

  /** Colour dots: [{name, color, value = color}], a dot to mix one's own and, on request, a way to have none. */
  function swatches({label, colors, get, set, none, mix = true}) {
    const name = newId('swatch'), row = h('div.swatches');
    const custom = h('input', {
      type: 'color', 'aria-label': `Mix a colour: ${label.toLowerCase()}`,
      oninput: () => edit(spec => set(spec, custom.value), {live: true}), onchange: () => store.commit()
    });
    const mixer = h('span.swatch.mixer', {title: 'Mix a colour'}, custom);
    const dot = (color, title, value = color) => {
      const input = h('input', {type: 'radio', name, value: value ?? '', onchange: () => edit(spec => set(spec, value))});
      return h(color ? 'label.swatch' : 'label.swatch.none', {title}, input, h('span.sr', title), h('i', {style: color ? `--c:${color}` : ''}));
    };
    row.append(...(none ? [dot(null, none)] : []), ...colors.map(c => dot(c.color, c.name, c.value)), ...(mix ? [mixer] : []));
    const radios = [...row.querySelectorAll('[type=radio]')];
    return {
      node: h('fieldset.field', h('legend', label), row),
      sync: spec => {
        const value = (get(spec) ?? '').toLowerCase();
        for (const r of radios) r.checked = r.value.toLowerCase() === value;
        const own = Boolean(value) && !radios.some(r => r.checked);
        mixer.classList.toggle('on', own);
        if (value.startsWith('#')) custom.value = value;
        mixer.style.setProperty('--c', own ? value : 'transparent');
      }
    };
  }

  /**
   * Pictures (or names, where there is no picture) to choose one of.
   * items: [{id, name, thumb}]; get(spec) -> chosen id, null for none, undefined for something
   * that is not in this list; choose(id or null).
   */
  function gallery({label, get, choose, none, wide = false}) {
    const name = newId('pick'), grid = h(wide ? 'div.gallery.wide' : 'div.gallery'), empty = h('p.hint', {hidden: true});
    let chosen = null;
    const tile = ({id, name: title, thumb, note}) => {
      const input = h('input', {type: 'radio', name, value: id ?? '', checked: chosen !== undefined && (id ?? '') === (chosen ?? ''), onchange: () => choose(id)});
      const picture = thumb && h('img', {src: thumb, alt: '', loading: 'lazy', decoding: 'async', width: 160, height: 200});
      return h(thumb ? 'label.tile' : 'label.tile.plain', {title}, input, picture, h('span.tile-name', title), note && h('small', note));
    };
    return {
      node: h('fieldset.field', h('legend', label), grid, empty),
      fill(items, message = 'Nothing here yet.') {
        grid.replaceChildren(...(none && items.length ? [tile({id: null, name: none})] : []), ...items.map(tile));
        empty.hidden = items.length > 0;
        empty.textContent = message;
      },
      sync(spec) {
        chosen = get(spec);
        for (const r of grid.querySelectorAll('input')) r.checked = chosen !== undefined && r.value === (chosen ?? '');
      }
    };
  }

  /** A few words to choose one of. options: [[value, name]] */
  function choice({label, options, get, choose, hideLabel}) {
    const name = newId('choice');
    const radios = options.map(([value, title]) => h('input', {type: 'radio', name, value, onchange: () => choose(value)}));
    return {
      node: h('fieldset.field', h(hideLabel ? 'legend.sr' : 'legend', label),
        h('div.choices', radios.map((r, i) => h('label.choice', r, h('span', options[i][1]))))),
      sync: spec => { const value = String(get(spec)); for (const r of radios) r.checked = r.value === value; }
    };
  }

  function select({label, options, onchange}) {
    const id = newId('select'), node = h('select', {id, onchange: () => onchange(node.value)}, options.map(([value, name]) => h('option', {value}, name)));
    return {node: h('div.field', h('label', {htmlFor: id}, label), h('div.select', node, icon('down'))), input: node};
  }

  function search({label, hint, onsearch}) {
    const id = newId('search'), input = h('input', {id, type: 'search', placeholder: hint, autocomplete: 'off', oninput: () => onsearch(input.value)});
    return {node: h('div.field', h('label', {htmlFor: id}, label), input), input};
  }

  const button = (label, onclick, shape) => h('button.button', {type: 'button', onclick}, shape && icon(shape), label);

  return {slider, toggle, swatches, gallery, choice, select, search, button, edit};
}

/** Finds items by name and keywords; every typed word has to match somewhere. */
export function searchItems(items, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...items];
  return items.filter(i => {
    const all = [i.name, ...(i.keywords ?? []), ...(i.style ?? []), i.category, i.length, i.texture].join(' ').toLowerCase();
    return words.every(w => all.includes(w));
  });
}
