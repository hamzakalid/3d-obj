// Windows on top of the page. The browser's own <dialog> keeps the keyboard focus inside,
// closes on Escape and hands the focus back.
import {h, icon} from './dom.js';

export function dialog(title, name) {
  const body = h('div.dialog-body');
  const close = h('button.icon-button', {type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => node.close()}, icon('close'));
  const node = h(`dialog.${name}`, {'aria-labelledby': `${name}-title`, onclick: e => { if (e.target === node) node.close(); }},
    h('div.dialog-head', h('h2', {id: `${name}-title`}, title), close), body);
  document.body.append(node);
  return {node, body, open: () => node.showModal()};
}

/** Short messages at the edge of the page. `retry` adds a way to try again. */
export function messages() {
  const calm = h('div.toasts', {role: 'status'}), urgent = h('div.toasts', {role: 'alert'});
  document.body.append(calm, urgent);
  return (text, {bad = false, retry} = {}) => {
    const stay = bad || retry ? 0 : 4000, note = h(bad ? 'div.toast.bad' : 'div.toast', h('span', text),
      retry && h('button.button', {type: 'button', onclick: () => { note.remove(); retry(); }}, 'Try again'),
      h('button.icon-button', {type: 'button', title: 'Close message', 'aria-label': 'Close message', onclick: () => note.remove()}, icon('close')));
    for (const old of urgent.children) old.remove();
    (bad ? urgent : calm).replaceChildren(note);
    if (stay) setTimeout(() => note.remove(), stay);
  };
}
