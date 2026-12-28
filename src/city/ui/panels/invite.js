// Bringing somebody else along: the address of the page to pass on, or the sharing of the page around this one.
import {copyText} from '../../../app/share.js';
import {h} from '../parts.js';
import {said, t} from '../words.js';
import {sheet} from './sheet.js';

const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
/** The address without what only this visit asked for. A page inside another one does not know the address that people see. */
const address = () => { const url = new URL(location.href), server = url.searchParams.get('server'); url.search = server ? `?${new URLSearchParams({server})}` : ''; url.hash = ''; return url.href; };

/** The page around this one may bring its own way of sharing: null where it does not. */
let surface;
const sharing = () => (surface ??= Promise.resolve(globalThis.claude?.use?.('ui')).catch(() => null));

export function invitePanel(ui) {
  const {party} = ui.city, {node, body} = sheet({title: t('invite'), kind: 'small'}), told = h('p.small', {role: 'status'}), alone = !party || party.kind === 'alone' || party.kind === 'windows';
  let first = null, share = null, open = false;
  body.append(h('p', t(alone ? 'inviteAlone' : 'inviteHow')));
  if (framed) {
    const button = h('button.button.enamel.wide', {type: 'button', hidden: true, onclick: () => share?.set({open: !open})}, t('shareHere')), other = h('p.soft', t('inviteFramed'));
    body.append(button, other); first = button;
    sharing().then(async own => { share = await own?.share?.({at: button, change: now => { button.hidden = !now; other.hidden = Boolean(now); open = Boolean(now?.open); }}) ?? null; }).catch(error => console.warn('city: sharing', error));
  } else {
    const field = h('input', {type: 'text', readOnly: true, dir: 'ltr', value: address(), 'aria-label': t('theAddress'), onfocus: () => field.select()});
    first = h('button.button', {type: 'button', onclick: async () => { const done = await copyText(field.value, field); told.textContent = t(done ? 'copied' : 'copyByHand'); if (!done) { field.focus(); field.select(); } }}, t('copy'));
    body.append(h('div.field', field, first), told);
  }
  if (!alone) body.append(h('p.small.soft', said(party.words)));
  return {node, ready: () => first.focus({preventScroll: true})};
}
