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
  undo: 'M4 9h10a6 6 0 0 1 0 12h-4M4 9l5-5M4 9l5 5',
  redo: 'M20 9H10a6 6 0 0 0 0 12h4M20 9l-5-5M20 9l-5 5',
  link: 'M9 15l6-6M10.5 6.5l2-2a4.2 4.2 0 0 1 6 6l-2.2 2.2M13.5 17.5l-2 2a4.2 4.2 0 0 1-6-6l2.2-2.2',
  save: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  people: 'M3 5h18M7 5v3M17 5v3M4.5 8h5v8h-5zM14.5 8h5v11h-5z',
  keep: 'M7 4h10v16l-5-4-5 4z',
  body: 'M12 6.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 21.5V15l-1.5-1V9.8C6.5 8.8 7.3 8 8.3 8h7.4c1 0 1.8.8 1.8 1.8V14L16 15v6.5M12 16v5.5',
  face: 'M12 21c4 0 6.5-3.5 6.5-8.5S16 3 12 3 5.5 7.5 5.5 12.5 8 21 12 21zM9.5 11.5v.1M14.5 11.5v.1M9.5 16c1.5 1 3.5 1 5 0',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 5.5v13M15 5.5v13',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  chevron: 'M6 9.5l6 6 6-6',
  more: 'M12 5.5v.1M12 12v.1M12 18.5v.1',
  name: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  grid: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  camera: 'M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.6a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
  picture: 'M4 5h16v14H4zM4 16.5l5-5 4 4 2.5-2.5 4.5 4.5M15.5 9v.1',
  turn: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3.5v4h-4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  record: 'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11z',
  stop: 'M7.5 7.5h9v9h-9z'
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}

/** A square button with a picture only; its label shows as a tooltip and is read aloud. */
export function iconButton(label, shape, onclick, {keys, ...props} = {}) {
  return h('button.icon-button', {type: 'button', title: keys ? `${label} (${keys})` : label, 'aria-label': label, onclick, ...props}, icon(shape));
}

/** Gives an icon button another meaning. */
export function relabel(button, label, shape) {
  button.title = label;
  button.setAttribute('aria-label', label);
  if (shape) button.querySelector('.icon').replaceWith(icon(shape));
}

/** A name in which “T-shirt” is not torn apart at the end of a line. */
export const unbroken = name => name.split(/( )/).map(word => (/^\w{1,6}-\w{1,6}$/.test(word) ? h('span.unbroken', word) : word));

/** Lets a textarea be as high as its text; newer browsers do that by themselves (field-sizing). */
export function grow(area) {
  if (CSS.supports('field-sizing', 'content')) return;
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight}px`;
}

/** Draws the red pencil loop once more, as a sign that `node` was just chosen. */
export function drawLoop(node) {
  node.classList.remove('just');
  void node.offsetWidth; // starts the animation again
  node.classList.add('just');
}

/** A row that goes on to the side follows the wheel of a mouse too. */
export function sideways(row) {
  row.addEventListener('wheel', e => {
    const was = row.scrollLeft;
    if (e.deltaX || e.ctrlKey) return;
    row.scrollLeft += e.deltaY * (e.deltaMode ? 24 : 1);
    if (row.scrollLeft !== was) e.preventDefault();
  }, {passive: false});
  return row;
}

export const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Narrow windows. */
export const narrow = matchMedia('(max-width: 767.98px)');
/** The tray under the person, as the css has it. A phone lying on its side has more room beside them. */
export const phone = matchMedia('(max-width: 559.98px), (max-width: 767.98px) and (min-height: 480.02px)');
/** Fingers rather than a mouse: whatever takes the focus here may bring up a keyboard on the screen. */
export const coarse = matchMedia('(pointer: coarse)');
export const isArabic = text => /\p{Script=Arabic}/u.test(text);
