// A window over the city. The browser's own <dialog> keeps the focus inside, closes on Escape and hands the focus back.
import {closeButton, h, newId} from '../parts.js';

/** kind: css class; keys: codes that close it again, such as the one that opened it. */
export function sheet({title, kind, keys = []}) {
  const id = newId('sheet'), heading = h('h2', {id, tabIndex: -1}, title), body = h('div.sheet-body'), close = () => node.close();
  const node = h(`dialog.sheet.${kind}`, {'aria-labelledby': id,
    onclick: e => { if (e.target === node) close(); },
    onkeydown: e => { if (keys.includes(e.code) && !e.repeat && !e.target.closest('input:not([type=radio], [type=checkbox], [type=range]), textarea')) { e.preventDefault(); close(); } }},
  h('div.sheet-head', heading, closeButton(close)), body);
  return {node, body, heading, close};
}
