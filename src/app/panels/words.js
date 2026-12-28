// The words, how they were read, and six people who fit them.
import {ARABIC, ENGLISH, noteInArabic, titleOf} from '../arabic.js';
import {findCode, taken} from '../character.js';
import {coarse, grow, h, icon, iconButton, isArabic, phone} from '../dom.js';
import {canvasOf, copyOf, keyOf} from '../likeness.js';

const lang = text => isArabic(text) ? 'ar' : '';
const MOST = 400; // characters in the box, as in a link
const KEEP = 48; // pictures of people, for stepping back to them
const plain = label => label.replace(/^Ancestry\b/, 'Origin').replace(/^T shirt\b/, 'T-shirt');
const upper = text => text.replace(/^./, c => c.toUpperCase());

/** The box for the words, here and on the first visit. go(text), bring(packed): somebody put a character code in it; photo(): they would rather use a photo. */
export function wordsBox({id, go, bring, photo, say}) {
  const input = h('textarea', {
    id, rows: 1, dir: 'auto', maxLength: MOST, spellcheck: false, autocapitalize: 'off', enterKeyHint: 'go', placeholder: ENGLISH.hint,
    oninput: () => fit(),
    onbeforeinput: e => { // pasted, dropped, or put in by the keyboard of a phone
      const text = e.data ?? e.dataTransfer?.getData('text') ?? '', packed = findCode(text);
      if (packed) {
        e.preventDefault();
        bring(packed);
      } else if (input.value.length - (input.selectionEnd - input.selectionStart) + text.length > MOST) say(`Only ${MOST} characters fit in here, so the end was left out.`);
    },
    onkeydown: e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      if (!e.repeat) send();
    }
  });
  const fit = () => {
    input.lang = lang(input.value);
    input.classList.toggle('long', input.value.length > 42);
    grow(input);
  };
  const send = () => {
    if (coarse.matches) input.blur(); // puts the keyboard away, so that the person can be seen
    go(input.value);
  };
  // Not a <form>: inside another page the browser may refuse to send one, even to nowhere.
  const button = h('button.button.solid', {type: 'button', onclick: send}, ENGLISH.go);
  const camera = h('button.button.camera', {type: 'button', onclick: photo}, icon('camera'), h('span', ENGLISH.photo));
  return {input, button, camera, fit};
}

export const panel = {
  id: 'words', name: 'Words', bare: true,
  create(app) {
    const {store, viewer, say} = app;
    const {input, button, camera, fit} = wordsBox({
      id: 'description', say, photo: app.photo, go: text => { node.scrollTop = 0; app.create(text); }, bring: packed => app.show({packed}).catch(() => say('That code is damaged or incomplete.', {bad: true}))
    });
    const ask = h('label', {htmlFor: 'description'}), box = h('section', ask, h('div.box', input, h('div.foot', camera, button)));
    const quick = h('ul.gloss.quick'), heading = h('h3'), gloss = h('ul.gloss'), notes = h('div.notes', {role: 'status'}), read = h('section', heading, gloss, notes);
    const title = h('h3'), more = h('button.link', {type: 'button', onclick: () => app.more()});
    const frames = Array.from({length: 6}, (_, i) => h('button.cell', {type: 'button', onclick: () => app.take(i)}, h('span.mark', h('span.shot.on-paper')), h('span', String(i + 1))));
    const sheet = h('section.contact.film.on-film', h('div.holes'), h('div.edge', title, more), h('div.six', frames), h('div.holes'));
    const stack = h('div.stack'), node = h('div.scroll', stack);
    let words = ENGLISH, state = null;

    /** On a phone the words with several meanings come first, and the rest below the pictures. */
    const arrange = () => {
      stack.replaceChildren(...(phone.matches ? [box, quick, sheet, read] : [box, read, sheet]));
      if (state) drawWords();
    };

    function row(chip) {
      const off = chip.chosen === 'off', word = chip.text, label = off ? words.use(word) : words.drop(word), arabic = words === ARABIC;
      let meaning;
      if (chip.options.length > 1 && !off) {
        const titles = chip.options.map(o => arabic ? titleOf(o) : plain(o.label).split(': ')[0]);
        meaning = h('fieldset', h('legend.sr', words.means(word)), h('div.seg', chip.options.map((option, i) => h('label.opt', {title: arabic ? '' : plain(option.label)},
          h('input', {type: 'radio', name: `chip-${chip.id}`, checked: i === chip.chosen, onchange: () => app.choose(chip.id, i)}),
          h('span.mark', titles.indexOf(titles[i]) === titles.lastIndexOf(titles[i]) ? titles[i] : plain(option.label))))));
      } else if (off) meaning = h('span.meaning', words.off);
      else if (arabic) meaning = h('span.meaning', titleOf(chip.options[0]));
      else {
        const [name, value] = plain(chip.label).split(': ');
        meaning = h('span.meaning', value ? [h('span.soft', `${name} `), upper(value)] : name);
      }
      return h(off ? 'li.off' : 'li', {'data-chip': chip.id}, h('span.big', {dir: 'auto', lang: lang(word)}, word), meaning,
        iconButton(label, off ? 'undo' : 'close', () => app.choose(chip.id, off ? null : 'off')));
    }

    function drawWords() {
      const {chips, notes: said} = state, first = phone.matches ? chips.filter(c => c.options.length > 1 && c.chosen !== 'off') : [];
      // Drawing the rows again must not drop the keyboard focus of the one just used.
      const at = document.activeElement?.closest?.('[data-chip]')?.dataset.chip, kind = document.activeElement?.type;
      quick.replaceChildren(...first.map(row));
      gloss.replaceChildren(...chips.filter(c => !first.includes(c)).map(row));
      if (at) {
        const li = [...stack.querySelectorAll('[data-chip]')].find(c => c.dataset.chip === at);
        (li?.querySelector(kind === 'radio' ? 'input:checked' : 'button') ?? li?.querySelector('button'))?.focus({preventScroll: true});
      }
      notes.replaceChildren(...said.map(({level, text}) => {
        const own = words === ARABIC && noteInArabic(text);
        return h('p', {'data-level': level, ...(words === ARABIC && !own && {dir: 'ltr', lang: 'en'})}, own || text);
      }));
      quick.hidden = !first.length;
      read.hidden = !gloss.childElementCount && !said.length;
      heading.hidden = !gloss.childElementCount;
    }

    // The contact sheet: pictures of the six, one after the other, once the person is on the stage.
    const pictures = new Map(); // what somebody looks like -> canvas
    let job = null, timer = 0, open = false;
    const specOf = ({seed, spec}) => {
      const {seed: now, spec: own, text, choices} = store.state;
      return seed === now ? own : spec ?? app.reader.read(text, seed, choices).spec;
    };
    const put = (i, canvas) => {
      const shot = frames[i].querySelector('.shot');
      if (shot.picture === canvas) return;
      shot.picture = canvas;
      shot.replaceChildren(...(canvas ? [copyOf(canvas)] : []));
    };
    const keep = (key, canvas) => {
      pictures.set(key, canvas);
      if (pictures.size > KEEP) pictures.delete(pictures.keys().next().value);
    };
    function drawSheet() {
      store.state.six.forEach((one, i) => {
        const on = one.seed === store.state.seed;
        frames[i].setAttribute('aria-pressed', on);
        frames[i].setAttribute('aria-label', `${words.person} ${i + 1}`);
        frames[i].querySelector('.mark').classList.toggle('on', on);
        const known = pictures.get(keyOf({spec: specOf(one), scene: store.state.scene}));
        // The last picture of the same person stays while a new one is on its way.
        if (known || frames[i].dataset.seed !== String(one.seed)) put(i, known);
        frames[i].classList.toggle('old', !known && !on);
        frames[i].dataset.seed = one.seed;
      });
    }
    function stop() {
      clearTimeout(timer);
      job?.abort();
      job = null;
    }
    function soon() {
      stop();
      if (open) timer = setTimeout(() => develop().catch(error => { if (error.name !== 'AbortError') console.warn(error); }), 700);
    }
    async function develop() {
      const {signal} = job = new AbortController(), k = Math.min(2, devicePixelRatio || 1);
      for (const [i, one] of store.state.six.entries()) {
        const spec = specOf(one), key = keyOf({spec, scene: store.state.scene});
        if (pictures.has(key)) continue;
        if (one.seed === store.state.seed) continue; // comes from the stage, below
        const bitmap = await app.portraits.of(spec, {width: 120 * k, height: 150 * k, view: 'body', signal});
        signal.throwIfAborted();
        keep(key, canvasOf(bitmap));
        put(i, pictures.get(key));
        frames[i].classList.remove('old');
        frames[i].classList.add('new');
      }
    }
    app.likeness.addEventListener('change', ({detail: {body}}) => {
      if (!body) return;
      keep(keyOf(store.state), body);
      drawSheet();
    });
    viewer.addEventListener('shown', soon);

    phone.addEventListener('change', arrange);
    arrange();
    return {
      node,
      sync(next, {live}) {
        stop(); // pictures on their way are of others
        if (live) return;
        const typed = state && next.text === state.text; // so what stands in the box since then is not lost
        state = next;
        words = isArabic(next.text) ? ARABIC : ENGLISH;
        node.parentElement.dir = words === ARABIC ? 'rtl' : 'ltr';
        node.lang = words === ARABIC ? 'ar' : 'en';
        ask.textContent = words.ask;
        button.textContent = words.go;
        heading.textContent = words.read;
        camera.lastChild.textContent = words.photo;
        title.textContent = taken(next.spec) ? words.outfits : words.six;
        more.textContent = words.more;
        input.placeholder = words.hint;
        if (!typed) input.value = next.text;
        fit();
        drawWords();
        drawSheet();
      },
      focus() { input.focus(); input.select(); },
      shown() { open = true; soon(); },
      hidden() { open = false; stop(); }
    };
  }
};
