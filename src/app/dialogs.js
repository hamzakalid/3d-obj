// Windows on top of the page. The browser's own <dialog> keeps the keyboard focus inside,
// closes on Escape and hands the focus back.
import {coarse, h, iconButton} from './dom.js';

const shown = node => { if (!node.open) node.showModal(); };

/** A small window. */
export function dialog(title, name) {
  const body = h('div.dialog-body');
  const node = h(`dialog.window.${name}`, {'aria-labelledby': `${name}-title`, onclick: e => { if (e.target === node) node.close(); }},
    h('div.dialog-head', h('h2', {id: `${name}-title`}, title), iconButton('Close', 'close', () => node.close())), body);
  document.body.append(node);
  return {node, body, open: () => shown(node), close: () => node.close()};
}

/** A room of its own, as large as the page, such as My people. */
export function room(title, name) {
  const body = h('div.room-body'), heading = h('h1', {id: `${name}-title`}, title);
  const back = h('button.button', {type: 'button', onclick: () => node.close()});
  const node = h(`dialog.room.${name}`, {'aria-labelledby': heading.id}, h('div.room-head', heading, back), body);
  document.body.append(node);
  return {node, body, heading, open: () => {
    back.replaceChildren(h('span', 'Back', document.documentElement.dataset.app === 'studio' && h('span.long', ' to the studio')));
    shown(node);
    node.scrollTop = 0;
  }, close: () => node.close()};
}

/**
 * Short messages at the edge of the page. bad: something went wrong; undo, retry: functions behind a button.
 * They are popovers inside the topmost open window, because everything outside of that is out of reach.
 */
export function messages() {
  const calm = h('div.toasts', {role: 'status', popover: 'manual'}), urgent = h('div.toasts', {role: 'alert', popover: 'manual'});
  const settle = () => {
    const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    for (const box of [calm, urgent]) if (box.parentElement !== host) {
      host.append(box);
      if (box.childElementCount) box.showPopover?.();
    }
  };
  settle();
  document.addEventListener('close', () => settle(), true); // a message outlives its window
  let timer = 0, from = null; // from: where the keyboard was before it came to a message
  const boxes = [calm, urgent], within = () => boxes.some(box => box.contains(document.activeElement));
  for (const box of boxes) box.addEventListener('focusin', ({relatedTarget: last}) => { if (last && !box.contains(last)) from = last; });
  const clear = () => {
    const back = within() && !coarse.matches;
    clearTimeout(timer);
    for (const box of boxes) { box.replaceChildren(); box.hidePopover?.(); }
    if (back && from?.isConnected) from.focus({preventScroll: true});
  };
  const fade = ms => { timer = setTimeout(() => (within() ? fade(ms) : clear()), ms); };
  const act = (label, job) => job && h('button.link', {type: 'button', onclick: () => { clear(); job(); }}, label);
  return (text, {bad = false, undo, retry} = {}) => {
    clear();
    settle();
    const box = bad ? urgent : calm;
    box.showPopover?.();
    box.append(h(bad ? 'div.toast.bad' : 'div.toast', h('span', text), act('Undo', undo), act('Try again', retry), iconButton('Close message', 'close', clear)));
    if (!retry) fade(undo ? 20000 : bad ? 12000 : 6000);
  };
}
