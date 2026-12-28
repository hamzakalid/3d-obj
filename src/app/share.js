// Getting people and files out of the page and back in: links, codes, saved files, and the last
// person on the stage. The page may run inside another one, which can forbid any of these.
import {findCode} from './character.js';
import {dialog} from './dialogs.js';
import {h} from './dom.js';
import {recall, retain} from './storage.js';

/** Inside another page the address bar shows that page's address, so a link from here would not work. */
export const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();

const LAST = 'person';

/** The code of the last person seen here, or null. */
export const lastSeen = () => findCode(recall(LAST) ?? '');

/** Remembers a code for the next visit and puts it in the address. */
export function remember(code) {
  retain(LAST, code);
  try { history.replaceState(null, '', `#${code}`); } catch { /* not every frame may do this */ }
}

/** Copies `text`. The old way works in closed frames too; it needs a field with the text, for the moment or for good. Call it straight from a click. */
export async function copyText(text, field) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const last = document.activeElement, own = field ?? h('textarea.sr', {value: text, readOnly: true});
    if (!field) (document.querySelector('dialog[open]') ?? document.body).append(own);
    own.select();
    try { return document.execCommand('copy'); } catch { return false; } finally {
      if (!field) { own.remove(); last?.focus({preventScroll: true}); }
    }
  }
}

// A page around this one may save files in its stead, and asks the viewer first.
let keeper = null;
const asked = (async () => { keeper = await window.claude?.use?.('downloads') ?? null; })().catch(() => {});

const REFUSED = {
  declined: 'Nothing was saved, as you chose. Press the button again if you change your mind.',
  rate_limited: 'Another file is still waiting for your answer. Answer that first, then save again.',
  too_large: 'This file is too large to be saved from here.',
  host_unavailable: 'This app cannot save files. Open the page in a browser or on a computer instead.'
};

/**
 * Saves a file. {saved: true}, or {saved: false, why}; {saved: null} when nobody can tell,
 * because the page around this one may have stopped it silently.
 */
export async function saveFile(data, filename) {
  await Promise.race([asked, new Promise(next => setTimeout(next, 1500))]);
  if (keeper) {
    try {
      await keeper.save({filename, data});
      return {saved: true};
    } catch (error) {
      console.warn(error);
      return {saved: false, why: REFUSED[error?.code] ?? 'The page around this one did not save the file. Try once more.'};
    }
  }
  const link = h('a', {href: URL.createObjectURL(data), download: filename});
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return {saved: framed ? null : true};
}

/** Whether files go through a page that only lets common kinds through. */
export const picky = () => keeper !== null;

/** The window with the code of this person and a place for other codes. bring(code) resolves true when it worked. */
export function codeWindow({code, bring}) {
  const {node, body, open} = dialog('Keep this person as a code', 'codes');
  const own = h('textarea.code', {readOnly: true, rows: 4, spellcheck: false, 'aria-label': 'Code of this person', onfocus: () => own.select()});
  const told = h('p.small', {role: 'status'}), other = h('textarea.code', {id: 'other-code', rows: 3, spellcheck: false, autocomplete: 'off', oninput: () => { wrong.textContent = ''; }});
  const wrong = h('p.small', {role: 'alert'});
  const copy = h('button.button.solid', {type: 'button', onclick: async () => {
    told.textContent = await copyText(own.value, own) ? 'Copied. Paste it here another time and exactly this person comes back.'
      : 'The browser did not allow copying. The code is selected: copy it with Ctrl+C, or press and hold it.';
  }}, 'Copy code');
  const take = async () => {
    const found = findCode(other.value) ?? findCode(`p-${other.value}`);
    if (found && await bring(found)) node.close();
    else wrong.textContent = 'That is not a whole code. It starts with “p-” and is a few hundred letters long: copy all of it.';
  };
  body.append(
    h('section', h('p', 'This code holds everything about the person on the stage. Put it in a note, or send it to somebody.'), own, copy, told),
    h('section', h('label', {htmlFor: 'other-code'}, 'Paste a code'), other, wrong, h('button.button', {type: 'button', onclick: take}, 'Bring this person back')));
  return () => {
    own.value = code();
    told.textContent = wrong.textContent = other.value = '';
    open();
  };
}
