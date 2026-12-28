// Small things that all screens are made of.
import {h, newId} from '../../app/dom.js';
import {SHEET, WHO} from './who.js';
import {t} from './words.js';
export {h, newId};

const SHAPES = {
  menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6.5 6.5l11 11M17.5 6.5l-11 11', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M14.5 5.5L8 12l6.5 6.5', next: 'M9.5 5.5L16 12l-6.5 6.5', check: 'M5 12.5l4.5 4.5L19 7.5',
  map: 'M9 4L3.5 6.5v13.5L9 17.5l6 2.5 5.5-2.5V4L15 6.5zM9 4v13.5M15 6.5V20', chat: 'M4 5.5h16v11h-9L6.5 20v-3.5H4z', wave: 'M8 13V6.2a1.5 1.5 0 0 1 3 0V11M11 11V4.6a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8.5c0 3.6-2.2 6-5.4 6-2.6 0-4-1.2-5.2-3.4L4.2 13a1.5 1.5 0 0 1 2.6-1.5L8 13',
  crown: 'M4 17.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1 10zM4 20.5h16', photo: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z', dice: 'M5 5h14v14H5zM9 9v.1M15 9v.1M12 12v.1M9 15v.1M15 15v.1', link: 'M9 15l6-6M10.5 6.5l2-2a4.2 4.2 0 0 1 6 6l-2.2 2.2M13.5 17.5l-2 2a4.2 4.2 0 0 1-6-6l2.2-2.2',
  pin: 'M12 21s6.5-6.2 6.5-11a6.5 6.5 0 0 0-13 0c0 4.8 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z', here: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3', people: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 19.5c0-3.3 2.4-5.5 6-5.5s6 2.2 6 5.5M15.5 11a2.7 2.7 0 1 0-1-5.2M17 14.3c2.5.5 4 2.4 4 5.2',
  jump: 'M12 19V6M6.5 11L12 5.5l5.5 5.5', act: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', horn: 'M4 10v4h3l8 4.5v-13L7 10zM18 9.5c1.3 1.3 1.3 3.7 0 5', brake: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 9v3.5M12 15v.1M4.5 6a9.5 9.5 0 0 0 0 12M19.5 6a9.5 9.5 0 0 1 0 12',
  sliders: 'M4 7h9M17 7h3M15 9.5v-5M4 17h3M11 17h9M9 19.5v-5M4 12h16', keys: 'M3 7h18v10H3zM6.5 10.5v.1M10 10.5v.1M14 10.5v.1M17.5 10.5v.1M8 13.8h8', thanks: 'M12 19.5C7 16 4 13 4 9.5a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 3.5-3 6.5-8 10z', unseen: 'M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6zM4.5 19.5l15-15',
  person: 'M12 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6zM4.8 20.5c.3-3.8 3.1-6 7.2-6s6.9 2.2 7.2 6',
  view: 'M2.5 12S6 6 12 6s9.5 6 9.5 6S18 18 12 18s-9.5-6-9.5-6zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z', heard: 'M4 10v4h3.5L12 18V6L7.5 10zM15.5 9.5c1.3 1.3 1.3 3.7 0 5M18 7c2.7 2.7 2.7 7.3 0 10', mute: 'M4 10v4h3.5L12 18V6L7.5 10zM16 9.5l5 5M21 9.5l-5 5', run: 'M14.5 5.5v.1M7 10l4-2.5 3 2.5 3.5 1M12.5 8.5l-2 5 4 2.5-1 5M10.5 13.5L9 17H5'
};
const TURNS = new Set(['back', 'next', 'link', 'chat']);

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', TURNS.has(name) ? 'icon turns' : 'icon'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', SHAPES[name]); svg.append(path);
  return svg;
}
export const iconButton = (label, shape, onclick, props = {}) => h('button.icon-button', {type: 'button', title: label, 'aria-label': label, onclick, ...props}, icon(shape));

/** A name on blue enamel, in the language of the page first and in the other one after it. big: {en, ar} */
export const plate = ({en, ar}, tag = 'div') => h(`${tag}.plate.enamel`, ...(document.documentElement.lang === 'ar' ? [h('span', {lang: 'ar'}, ar), h('span', {lang: 'en'}, en)] : [h('span', {lang: 'en'}, en), h('span', {lang: 'ar'}, ar)]));

const cut = (node, i, x, y, px) => { node.classList.add('cut'); node.style.cssText += `--sw: ${SHEET.across * SHEET.width}; --x: ${i % SHEET.across * SHEET.width + x}; --y: ${Math.floor(i / SHEET.across) * SHEET.height + y}; --px: ${px}`; return node; };
/** Head and shoulders of number i of WHO; `--w` in the css says how wide. */
export const faceOf = i => { const seen = 132; return cut(h('span.face'), i, SHEET.foot[0] - seen / 2, SHEET.foot[1] - WHO[i].high - 10, `calc(var(--w) / ${seen})`); };
/** The whole figure, as `high` pixels a person of that size would be. */
export function figureOf(i, high) {
  const px = high / WHO[i].high, node = cut(h('span.figure'), i, 0, 0, `${px}px`);
  node.style.width = `${SHEET.width * px}px`; node.style.height = `${SHEET.height * px}px`;
  return node;
}

/** Some choices of which one holds. list: [[id, words]]. */
export function choice(legend, list, value, onchoose) {
  const name = newId('choice');
  return h('fieldset.choice', h('legend.label', legend), h('div.seg', list.map(([id, words]) => h('label', h('input.sr', {type: 'radio', name, checked: id === value, onchange: () => onchoose(id)}), h('span.mark', words)))));
}
export function tick(words, value, onchange) { return h('label.tick', h('input.sr', {type: 'checkbox', checked: value, onchange: e => onchange(e.target.checked)}), h('span.box', icon('check')), h('span', words)); }
export function slider(words, {min, max, step, value, show = String}, oninput) {
  const id = newId('slider'), out = h('output', {htmlFor: id}, show(value)), input = h('input', {id, type: 'range', min, max, step, oninput: () => { out.textContent = show(Number(input.value)); fill(); oninput(Number(input.value)); }});
  const fill = () => input.style.setProperty('--part', (input.value - min) / (max - min));
  input.value = value; fill(); // after its limits are known
  const put = v => { if (Math.abs(input.value - v) < step) return; input.value = v; out.textContent = show(Number(input.value)); fill(); }; // when something else changed it
  return Object.assign(h('div.slider', h('label', {htmlFor: id}, words), out, input), {put});
}
/** The address of a file beside the page. */
export const beside = path => new URL(path, document.baseURI).href;
export const closeButton = onclick => iconButton(t('close'), 'close', onclick);
