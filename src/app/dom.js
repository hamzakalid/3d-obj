/** h('button.primary', {onclick, 'aria-label': ...}, child, ...) */
export function h(tag, props, ...children) {
  if (props instanceof Node || typeof props !== 'object' || Array.isArray(props) || props === null) {
    children.unshift(props);
    props = {};
  }
  const [name, ...classes] = tag.split('.'), node = document.createElement(name);
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') || (key in node && !key.startsWith('aria') && key !== 'list' && key !== 'form')) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

let serial = 0;
export const newId = prefix => `${prefix}-${++serial}`;

const SHAPES = {
  undo: 'M4 8h8a4 4 0 0 1 0 8H8M4 8l3.5-3.5M4 8l3.5 3.5',
  redo: 'M16 8H8a4 4 0 0 0 0 8h4M16 8l-3.5-3.5M16 8l-3.5 3.5',
  link: 'M8.5 11.5l3-3M9 6.5l1.6-1.6a3.2 3.2 0 0 1 4.5 4.5L13.5 11M11 13.5l-1.6 1.6a3.2 3.2 0 0 1-4.5-4.5L6.5 9',
  save: 'M10 3.5v9M10 12.5L6.5 9M10 12.5L13.5 9M4 13v3.5h12V13',
  body: 'M10 6.2a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8M7 18v-5.5H6V9.4C6 8.4 6.8 7.8 7.8 7.8h4.4c1 0 1.8.6 1.8 1.6v3.1h-1V18M10 13v5',
  face: 'M5.5 8.5a4.5 5 0 0 1 9 0v2.2a4.5 5.3 0 0 1-9 0zM8.3 9.6v.1M11.7 9.6v.1M8.5 12.8c.9.7 2.1.7 3 0',
  plus: 'M10 4.5v11M4.5 10h11',
  minus: 'M4.5 10h11',
  paper: 'M5 3.5h10M6 3.5v9.2c0 2.2-1 3.8-3 3.8h9.5c2 0 2.5-1.6 2.5-3.8V3.5',
  play: 'M7 4.5v11l8.5-5.5z',
  pause: 'M7.5 5v10M12.5 5v10',
  close: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
  down: 'M5.5 8l4.5 4.5L14.5 8',
  up: 'M5.5 12L10 7.5l4.5 4.5',
  dice: 'M4 6.5L10 3.5l6 3v7l-6 3-6-3zM4 6.5l6 3 6-3M10 9.5v7',
  check: 'M4.5 10.5l3.5 3.5 7.5-8'
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}

export const still = matchMedia('(prefers-reduced-motion: reduce)');
